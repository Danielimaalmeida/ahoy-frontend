import type {
  Conversation,
  FeedbackBoard,
  FeedbackJiraDraft,
  FeedbackTopic,
} from '@core/api/types';
import { MOCK_FEEDBACK_DRAFT_MS } from './feedback';
import { call, testServer } from './spec-helpers';

const ME = { 'x-ahoy-actor': 'dev@example.com' };
const codeOf = (answer: { body: unknown }): string =>
  (answer.body as { code: string }).code;

describe('the mock stakeholder feedback', () => {
  function world() {
    const { server, clock } = testServer();
    const board = (headers = ME) =>
      call(server, 'GET', '/feedback', undefined, headers)
        .body as FeedbackBoard;
    const topic = (title: string, headers = ME): FeedbackTopic =>
      board(headers).topics.find((t) => t.title === title)!;
    return { server, clock, board, topic };
  }

  it('reads a topic’s conversations from the pins, so unpinning or deleting the conversation drops the link', () => {
    const { server, topic } = world();
    const title = 'Exported CSV drops leading zeros on German postal codes';
    expect(topic(title).conversations.map((c) => c.key)).toEqual(['CONV-1']);

    const created = call(
      server,
      'POST',
      '/conversations',
      { title: 'Postal codes' },
      ME
    ).body as Conversation;
    const pin = (items: unknown) =>
      call(
        server,
        'PUT',
        `/conversations/${created.id}/context`,
        { items },
        ME
      );
    expect(pin([{ kind: 'feedback_item', ref: topic(title).id }]).status).toBe(
      200
    );
    expect(topic(title).conversations.map((c) => c.key)).toEqual([
      created.key,
      'CONV-1',
    ]);

    expect(pin([]).status).toBe(200);
    expect(topic(title).conversations.map((c) => c.key)).toEqual(['CONV-1']);

    expect(pin([{ kind: 'feedback_item', ref: topic(title).id }]).status).toBe(
      200
    );
    expect(
      call(server, 'DELETE', `/conversations/${created.id}`, undefined, ME)
        .status
    ).toBe(204);
    expect(topic(title).conversations.map((c) => c.key)).toEqual(['CONV-1']);
  });

  it('creates one Jira issue per topic: a second one is 409 invalid_state', () => {
    const { server, board } = world();
    const open = board().topics.find((t) => t.bucket === 'to_look')!;
    const create = () =>
      call(
        server,
        'POST',
        `/feedback/topics/${open.id}/jira-issue`,
        {
          projectKey: 'PROJ',
          issueType: 'Bug',
          summary: open.title,
          description: '',
        },
        ME
      );
    const first = create();
    expect(first.status).toBe(201);
    expect((first.body as FeedbackTopic).outcome?.kind).toBe('jira');

    const second = create();
    expect(second.status).toBe(409);
    expect(codeOf(second)).toBe('invalid_state');
  });

  describe('Jira drafts', () => {
    const DEFECT = 'Exported CSV drops leading zeros on German postal codes';
    const SEEDED = 'Filter dealer invoices by VAT country before exporting';

    function drafts() {
      const w = world();
      const request = (
        topicId: string,
        body: unknown = { confirmSpend: true }
      ) =>
        call(
          w.server,
          'POST',
          `/feedback/topics/${topicId}/jira-draft`,
          body,
          ME
        );
      const get = (draftId: string) =>
        call(w.server, 'GET', `/feedback/drafts/${draftId}`, undefined, ME);
      const patch = (draftId: string, body: unknown) =>
        call(w.server, 'PATCH', `/feedback/drafts/${draftId}`, body, ME);
      const discard = (draftId: string) =>
        call(w.server, 'DELETE', `/feedback/drafts/${draftId}`, undefined, ME);
      const create = (draftId: string) =>
        call(
          w.server,
          'POST',
          `/feedback/drafts/${draftId}/jira-issue`,
          undefined,
          ME
        );
      return { ...w, request, get, patch, discard, create };
    }

    it('drafts a defect topic as a Bug, shows the open draft on the topic, and has it ready a moment later', () => {
      const { clock, topic, request, get } = drafts();
      const asked = request(topic(DEFECT).id);
      expect(asked.status).toBe(202);
      const draft = asked.body as FeedbackJiraDraft;
      expect(draft).toMatchObject({
        status: 'drafting',
        issueType: 'Bug',
        template: 'defect',
        projectKey: 'PROJ',
        defect: null,
      });
      expect(topic(DEFECT).jiraDraft).toEqual({
        id: draft.id,
        status: 'drafting',
        issueType: 'Bug',
      });
      expect(request(topic(DEFECT).id).status).toBe(409);

      clock.advance(MOCK_FEEDBACK_DRAFT_MS);
      const ready = get(draft.id).body as FeedbackJiraDraft;
      expect(ready.status).toBe('ready');
      expect(ready.defect?.screenshots).toEqual([
        { image: 1, shows: expect.any(String) },
      ]);
      expect(topic(DEFECT).jiraDraft?.status).toBe('ready');
    });

    it('keeps the template: a story is edited as a story, and a Story cannot become a Bug', () => {
      const { topic, patch } = drafts();
      const draftId = topic(SEEDED).jiraDraft!.id;
      expect(patch(draftId, { defect: { title: 'x' } }).status).toBe(400);
      expect(patch(draftId, { issueType: 'Bug' }).status).toBe(400);
      const edited = patch(draftId, { issueType: 'Task', projectKey: 'fin' });
      expect(edited.status).toBe(200);
      expect(edited.body).toMatchObject({
        issueType: 'Task',
        template: 'story',
        projectKey: 'FIN',
        editedBy: 'dev@example.com',
      });
    });

    it('refuses to edit or create a draft that is still being written', () => {
      const { topic, request, patch, create } = drafts();
      const draft = request(topic(DEFECT).id).body as FeedbackJiraDraft;
      expect(patch(draft.id, { projectKey: 'FIN' }).status).toBe(409);
      expect(create(draft.id).status).toBe(409);
    });

    it('creates a ready draft in Jira once, links the topic to it, and closes the draft', () => {
      const { topic, create, discard } = drafts();
      const draftId = topic(SEEDED).jiraDraft!.id;
      const first = create(draftId);
      expect(first.status).toBe(200);
      const created = first.body as FeedbackJiraDraft;
      expect(created.status).toBe('created');
      expect(created.jiraUrl).toBe(
        `https://jira.example.com/browse/${created.jiraKey}`
      );
      expect(topic(SEEDED)).toMatchObject({
        bucket: 'looked',
        outcome: { kind: 'jira', jiraKey: created.jiraKey },
        jiraDraft: null,
      });
      expect((create(draftId).body as FeedbackJiraDraft).jiraKey).toBe(
        created.jiraKey
      );
      expect(discard(draftId).status).toBe(409);
    });

    it('drafts again after a discard, and stops a draft still being written', () => {
      const { clock, topic, request, get, discard } = drafts();
      const first = request(topic(DEFECT).id).body as FeedbackJiraDraft;
      expect(discard(first.id).status).toBe(204);
      expect(get(first.id).status).toBe(404);
      expect(topic(DEFECT).jiraDraft).toBeNull();
      clock.advance(MOCK_FEEDBACK_DRAFT_MS);

      const second = request(topic(DEFECT).id, {
        confirmSpend: true,
        issueType: 'Story',
      });
      expect(second.status).toBe(202);
      expect((second.body as FeedbackJiraDraft).template).toBe('story');
    });

    it('answers 503 when drafts are off or Jira refuses, keeping the draft ready', () => {
      const { server, topic, request, create, get } = drafts();
      server.feedbackDesk.draftsOff = true;
      expect(request(topic(DEFECT).id).status).toBe(503);

      const draftId = topic(SEEDED).jiraDraft!.id;
      server.feedbackDesk.jiraRefuses = 'Jira is down';
      expect(create(draftId).status).toBe(503);
      expect((get(draftId).body as FeedbackJiraDraft).status).toBe('ready');
    });

    it('keeps drafts to the Product team: a stakeholder never sees one and cannot ask for one', () => {
      const { server, board } = drafts();
      const desk = server.feedbackDesk;
      const viewer = 'rita.silva@example.com';
      expect(
        desk.board(viewer, false).topics.every((t) => t.jiraDraft === null)
      ).toBe(true);
      const seeded = board().topics.find((t) => t.jiraDraft !== null)!;
      expect(() =>
        desk.requestDraft(viewer, false, seeded.id, { confirmSpend: true })
      ).toThrow();
      expect(() => desk.getDraft(false, seeded.jiraDraft!.id)).toThrow();
    });
  });
});

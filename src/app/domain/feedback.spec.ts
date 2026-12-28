import { describe, expect, it } from 'vitest';
import {
  authorInitials,
  feedbackSnippet,
  filterFeedbackTopics,
  firstNameOf,
  isValidFeedbackJiraKey,
  normalizeFeedbackJiraKey,
  outcomePillView,
  sectionBucketCounts,
  shortFeedbackDate,
  splitFeedbackSections,
  type FeedbackSectionLike,
  type FeedbackTopicLike,
} from './feedback';

function makeTopic(
  overrides: Partial<FeedbackTopicLike> = {}
): FeedbackTopicLike {
  return {
    id: 'fb-1',
    sectionId: 'sec-1',
    title: 'Checkout VAT total rounds up',
    description: 'Two decimals are rounded\nin Portugal checkout.',
    stakeholderType: 'defect',
    type: 'defect',
    labelId: null,
    bucket: 'to_look',
    outcome: null,
    images: [],
    conversations: [],
    meetings: [],
    createdBy: 'rita@example.com',
    createdByName: 'Rita Silva',
    createdAt: '2026-12-10T09:00:00Z',
    updatedAt: '2026-12-10T09:00:00Z',
    ...overrides,
  };
}

function makeSection(
  overrides: Partial<FeedbackSectionLike> = {}
): FeedbackSectionLike {
  return {
    id: 'sec-1',
    name: 'Q1 2027',
    position: 0,
    archivedAt: null,
    createdBy: 'dev@example.com',
    createdAt: '2026-12-01T09:00:00Z',
    toLookCount: 2,
    lookedCount: 1,
    ...overrides,
  };
}

describe('domain/feedback', () => {
  it('validates and normalizes Jira keys', () => {
    expect(isValidFeedbackJiraKey('PROJ-412')).toBe(true);
    expect(isValidFeedbackJiraKey('A-1')).toBe(true);
    expect(isValidFeedbackJiraKey('  proj_2-9 ')).toBe(true);
    expect(isValidFeedbackJiraKey('PROJ-0')).toBe(false);
    expect(isValidFeedbackJiraKey('not-a-key')).toBe(false);
    expect(normalizeFeedbackJiraKey('  proj-42 ')).toBe('PROJ-42');
  });

  it('derives first names, initials, dates and single-line snippets', () => {
    expect(firstNameOf('Rita Silva', 'rita@example.com')).toBe('Rita');
    expect(firstNameOf(null, 'marco.ferreira@example.com')).toBe('Marco');
    expect(authorInitials('Rita Silva', 'rita@example.com')).toBe('RS');
    expect(authorInitials(null, 'sam@example.com')).toBe('SA');
    expect(shortFeedbackDate('2026-12-10T09:00:00Z')).toBe('10 Dec');
    expect(shortFeedbackDate('invalid')).toBe('');
    expect(feedbackSnippet('Line one\n\n  line   two  ')).toBe(
      'Line one line two'
    );
  });

  it('formats live outcome pills for every outcome kind', () => {
    const base = {
      decidedAt: '2026-12-12T10:00:00Z',
      decidedBy: 'dev@example.com',
      decidedByName: 'Sam',
    };
    expect(
      outcomePillView({
        ...base,
        kind: 'jira',
        jiraKey: 'PROJ-412',
        jiraStatus: 'In Progress',
        jiraStatusDone: false,
      })
    ).toEqual({
      label: 'PROJ-412 · In Progress',
      monoPrefix: 'PROJ-412',
      rest: ' · In Progress',
      tone: 'progress',
      icon: null,
    });
    expect(
      outcomePillView({
        ...base,
        kind: 'jira',
        jiraKey: 'PROJ-388',
        jiraStatus: 'Done',
        jiraStatusDone: true,
      })
    ).toEqual({
      label: 'PROJ-388 · Done',
      monoPrefix: 'PROJ-388',
      rest: ' · Done',
      tone: 'done',
      icon: 'check',
    });
    expect(
      outcomePillView({
        ...base,
        kind: 'resolved',
        jiraKey: null,
        jiraStatus: null,
        jiraStatusDone: false,
      }).tone
    ).toBe('done');
    expect(
      outcomePillView({
        ...base,
        kind: 'looked_at',
        jiraKey: null,
        jiraStatus: null,
        jiraStatusDone: false,
      })
    ).toMatchObject({ tone: 'looked', icon: 'eye' });
    expect(
      outcomePillView({
        ...base,
        kind: 'not_now',
        jiraKey: null,
        jiraStatus: null,
        jiraStatusDone: false,
      })
    ).toMatchObject({ label: 'Not now', tone: 'neutral', icon: null });
  });

  it('tells a looked-at topic that is still open from a resolved one', () => {
    const outcome = (
      kind: 'looked_at' | 'resolved' | 'jira',
      done = false
    ) => ({
      kind,
      jiraKey: kind === 'jira' ? 'PROJ-1' : null,
      jiraStatus: null,
      jiraStatusDone: done,
      decidedAt: '2026-12-13T09:00:00Z',
      decidedBy: 'dev@example.com',
      decidedByName: 'Sam',
    });
    const topics = [
      makeTopic({ id: 'a', bucket: 'looked', outcome: outcome('looked_at') }),
      makeTopic({ id: 'b', bucket: 'looked', outcome: outcome('resolved') }),
      makeTopic({ id: 'c', bucket: 'looked', outcome: outcome('jira') }),
      makeTopic({ id: 'd', bucket: 'looked', outcome: outcome('jira', true) }),
      makeTopic({ id: 'e' }),
    ];
    const base = {
      sectionId: 'sec-1',
      bucket: 'all',
      type: 'all',
      label: 'all',
      query: '',
    } as const;

    expect(sectionBucketCounts(topics, 'sec-1')).toMatchObject({
      looked: 4,
      open: 2,
      resolved: 2,
    });
    const ids = (state: 'open' | 'resolved') =>
      filterFeedbackTopics(topics, { ...base, state })
        .map((t) => t.id)
        .sort();
    expect(ids('open')).toEqual(['a', 'c']);
    expect(ids('resolved')).toEqual(['b', 'd']);
  });

  it('counts and filters topics newest-first across section, bucket, type, label and search text', () => {
    const topics = [
      makeTopic({
        id: 'fb-old',
        title: 'Older defect',
        createdAt: '2026-12-01T09:00:00Z',
      }),
      makeTopic({
        id: 'fb-new',
        title: 'Newer feature',
        type: 'feature',
        stakeholderType: 'feature',
        labelId: 'lbl-invoicing',
        createdAt: '2026-12-12T09:00:00Z',
      }),
      makeTopic({
        id: 'fb-looked',
        title: 'Export CSV headers',
        bucket: 'looked',
        outcome: {
          kind: 'jira',
          jiraKey: 'PROJ-900',
          jiraStatus: 'Done',
          jiraStatusDone: true,
          decidedAt: '2026-12-13T09:00:00Z',
          decidedBy: 'dev@example.com',
          decidedByName: 'Sam',
        },
        createdAt: '2026-12-11T09:00:00Z',
      }),
      makeTopic({ id: 'fb-other', sectionId: 'sec-2' }),
    ];

    expect(sectionBucketCounts(topics, 'sec-1')).toEqual({
      toLook: 2,
      looked: 1,
      open: 0,
      resolved: 1,
      all: 3,
    });

    expect(
      filterFeedbackTopics(topics, {
        sectionId: 'sec-1',
        bucket: 'to_look',
        type: 'all',
        label: 'all',
        query: '',
      }).map((t) => t.id)
    ).toEqual(['fb-new', 'fb-old']);

    expect(
      filterFeedbackTopics(topics, {
        sectionId: 'sec-1',
        bucket: 'all',
        type: 'feature',
        label: 'all',
        query: '',
      }).map((t) => t.id)
    ).toEqual(['fb-new']);

    expect(
      filterFeedbackTopics(topics, {
        sectionId: 'sec-1',
        bucket: 'all',
        type: 'all',
        label: 'all',
        query: 'proj-900',
      }).map((t) => t.id)
    ).toEqual(['fb-looked']);

    expect(
      filterFeedbackTopics(topics, {
        sectionId: 'sec-1',
        bucket: 'all',
        type: 'all',
        label: 'lbl-invoicing',
        query: '',
      }).map((t) => t.id)
    ).toEqual(['fb-new']);

    expect(
      filterFeedbackTopics(topics, {
        sectionId: 'sec-1',
        bucket: 'all',
        type: 'all',
        label: 'none',
        query: '',
      }).map((t) => t.id)
    ).toEqual(['fb-looked', 'fb-old']);

    expect(
      filterFeedbackTopics(topics, {
        sectionId: 'sec-1',
        bucket: 'all',
        type: 'all',
        label: 'all',
        query: 'invoic',
        labelNames: new Map([['lbl-invoicing', 'Invoicing']]),
      }).map((t) => t.id)
    ).toEqual(['fb-new']);
  });

  it('splits active and archived sections ordered by position then createdAt', () => {
    const sections = [
      makeSection({ id: 'sec-b', name: 'B', position: 2 }),
      makeSection({
        id: 'sec-arch',
        name: 'Old',
        position: 0,
        archivedAt: '2026-11-01T00:00:00Z',
      }),
      makeSection({ id: 'sec-a', name: 'A', position: 1 }),
    ];
    const split = splitFeedbackSections(sections);
    expect(split.active.map((s) => s.id)).toEqual(['sec-a', 'sec-b']);
    expect(split.archived.map((s) => s.id)).toEqual(['sec-arch']);
  });
});

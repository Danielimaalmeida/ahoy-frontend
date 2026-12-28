/**
 * The mock's Product › Stakeholder feedback desk (`/feedback`): user-defined sections (active + archived), topics with
 * screenshots, triage outcomes (`to_look` / `looked`), Jira issue creation/linking, meeting agenda linking, and
 * Product conversation links. Fictional data, 0 AIU.
 */
import type {
  CreateFeedbackJiraIssueRequest,
  DefectTemplate,
  FeedbackJiraDraft,
  FeedbackJiraDraftRequest,
  FeedbackJiraDraftSummary,
  FeedbackJiraIssueType,
  StoryTemplate,
  UpdateFeedbackJiraDraftRequest,
  CreateFeedbackLabelRequest,
  CreateFeedbackSectionRequest,
  CreateFeedbackTopicRequest,
  FeedbackBoard,
  FeedbackConversationLink,
  FeedbackImage,
  FeedbackLabel,
  FeedbackMeetingLink,
  FeedbackOutcome,
  FeedbackSection,
  FeedbackTopic,
  SetFeedbackOutcomeRequest,
  UpdateFeedbackLabelRequest,
  UpdateFeedbackSectionRequest,
  UpdateFeedbackTopicRequest,
} from '@core/api/types';
import {
  FEEDBACK_IMAGE_MAX_BYTES,
  FEEDBACK_TOPIC_IMAGES_MAX,
} from '@domain/feedback';
import { sniffImageType } from '@domain/meetings';
import { iso, type Cancel, type MockClock } from './clock';
import { MockProblem } from './http';

const KNOWN_NAMES: ReadonlyMap<string, string> = new Map([
  ['rita.silva@example.com', 'Rita Silva'],
  ['marcus.weber@example.com', 'Marcus Weber'],
  ['claire.dupont@example.com', 'Claire Dupont'],
  ['alex@example.com', 'Alex Example'],
  ['dev@example.com', 'Dev Example'],
  ['sam@example.com', 'Sam Example'],
]);

/** A 96x60 PNG that looks like a tiny app screenshot, so seeded thumbnails read as screenshots in the browser. */
const SEED_PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAGAAAAA8CAIAAAAWtijjAAAAo0lEQVR42u3XoQ2AMBAF0M7BalgcGzAZAzAAigUwKCQhGDBoRENIS9/lT/DEv7swL6s8JCAABAgQIECAAJUKtO1HdM4CBhAgQIAAAQJ0T912PwsgQEkB6SBAgAABShioH8YsAghQpkA6CBAgQIDcQR9uN0CAkgLSQYAAAQLkDnrpUwcEKDsgHQQIECBACQNVzRQdQIAAAQIEyJoHBAgQIEDFAF3hIH6JZzHKRgAAAABJRU5ErkJggg=='
  ),
  (c) => c.charCodeAt(0)
);

interface SectionRecord {
  readonly id: string;
  name: string;
  position: number;
  archivedAt: string | null;
  readonly createdBy: string;
  readonly createdAt: string;
}

interface LabelRecord {
  readonly id: string;
  name: string;
  readonly createdAt: string;
}

/** As the backend: a label's name is at most 40 characters. */
const LABEL_NAME_MAX = 40;

interface ImageRecord {
  readonly id: string;
  readonly topicId: string;
  readonly mediaType: FeedbackImage['mediaType'];
  readonly bytes: Uint8Array;
  readonly createdAt: string;
}

interface TopicRecord {
  readonly id: string;
  sectionId: string;
  title: string;
  description: string;
  readonly stakeholderType: FeedbackTopic['stakeholderType'];
  type: FeedbackTopic['type'];
  labelId: string | null;
  bucket: FeedbackTopic['bucket'];
  outcome: FeedbackOutcome | null;
  readonly imageIds: string[];
  readonly meetings: FeedbackMeetingLink[];
  readonly createdBy: string;
  readonly createdByName: string | null;
  readonly createdAt: string;
  updatedAt: string;
}

/** A topic's Jira draft: what the simulated agent wrote, or a person's edit over it. */
interface DraftRecord {
  readonly id: string;
  readonly topicId: string;
  issueType: FeedbackJiraIssueType;
  projectKey: string | null;
  status: FeedbackJiraDraft['status'];
  story: StoryTemplate | null;
  defect: DefectTemplate | null;
  failure: string | null;
  editedBy: string | null;
  editedAt: string | null;
  spentNanoAiu: number;
  jiraKey: string | null;
  jiraCreatedBy: string | null;
  jiraCreatedAt: string | null;
  run: NonNullable<FeedbackJiraDraft['run']>;
  readonly createdBy: string;
  readonly createdAt: string;
  discarded: boolean;
  cancel: Cancel | null;
}

/** How long the simulated agent takes to write a feedback topic's draft. */
export const MOCK_FEEDBACK_DRAFT_MS = 1_500;
/** The cap a draft gets when the request names none (5 AIU), as the server's story draft configuration. */
const DEFAULT_FEEDBACK_DRAFT_BUDGET = 5_000_000_000;
/** What the simulated agent spends on a draft. */
const SIMULATED_DRAFT_SPEND = 1_200_000_000;

const templateOf = (issueType: FeedbackJiraIssueType) =>
  issueType === 'Bug' ? ('defect' as const) : ('story' as const);

const notFound = (what: string) => new MockProblem('not_found', what);
const forbidden = (why: string) => new MockProblem('forbidden', why);
const invalid = (why: string) => new MockProblem('invalid_state', why);
const refused = (path: string, message: string) =>
  new MockProblem('validation_failed', message, {
    errors: [{ path, message }],
  });

export interface FeedbackMeetingTarget {
  readonly topicId: string;
  readonly meetingTitle: string;
  readonly meetingStartsAt: string;
}

/** Deterministic in-memory Stakeholder Feedback desk for tests and mock mode. */
export class FeedbackDesk {
  private readonly sections = new Map<string, SectionRecord>();
  private readonly topics = new Map<string, TopicRecord>();
  private readonly images = new Map<string, ImageRecord>();
  private readonly labels = new Map<string, LabelRecord>();
  private nextLabelId = 1;
  private nextSectionId = 1;
  private nextTopicId = 1;
  private nextImageId = 1;
  private nextJiraNumber = 420;
  private readonly drafts = new Map<string, DraftRecord>();
  private nextDraftId = 1;

  defaultJiraProject: string | null = 'PROJ';
  /** A spec's switch: story drafts are off in Team settings › Agents (503). */
  draftsOff = false;
  /** A spec's switch: the pretend Jira refuses a create with this message (503). */
  jiraRefuses: string | null = null;

  constructor(
    private readonly clock: MockClock,
    private readonly addMeetingTopic: (
      actor: string,
      meetingId: string,
      title: string,
      note: string
    ) => FeedbackMeetingTarget = () => {
      throw invalid('This mock has no meetings');
    },
    /** The Product conversations `viewer` may see that pin this topic, as the backend reads them from the pins. */
    private readonly conversationLinks: (
      viewer: string,
      topicId: string
    ) => readonly FeedbackConversationLink[] = () => []
  ) {}

  private sectionUuid(): string {
    return `00000000-0000-4000-b000-${(this.nextSectionId++).toString(16).padStart(12, '0')}`;
  }

  private topicUuid(): string {
    return `00000000-0000-4000-b100-${(this.nextTopicId++).toString(16).padStart(12, '0')}`;
  }

  private imageUuid(): string {
    return `00000000-0000-4000-b200-${(this.nextImageId++).toString(16).padStart(12, '0')}`;
  }

  private labelUuid(): string {
    return `00000000-0000-4000-b400-${(this.nextLabelId++).toString(16).padStart(12, '0')}`;
  }

  private draftUuid(): string {
    return `00000000-0000-4000-b300-${(this.nextDraftId++).toString(16).padStart(12, '0')}`;
  }

  private now(): string {
    return iso(this.clock.now());
  }

  /**
   * Seeds sections and topics matching the locked Option B reference data. Returns the topic the seeded Product
   * conversation pins.
   */
  seed(
    at: number,
    options?: {
      readonly meetingId?: string;
      readonly meetingTitle?: string;
      readonly meetingStartsAt?: string;
      readonly meetingTopicId?: string;
    }
  ): { readonly pinnedTopicId: string } {
    const q1 = this.insertSection(
      'Q1 2027',
      0,
      null,
      'alex@example.com',
      iso(at - 14 * 86_400_000)
    );
    const ideas = this.insertSection(
      'Ideas for later',
      1,
      null,
      'alex@example.com',
      iso(at - 12 * 86_400_000)
    );
    const q4 = this.insertSection(
      'Q4 2026',
      2,
      iso(at - 30 * 86_400_000),
      'alex@example.com',
      iso(at - 90 * 86_400_000)
    );

    const [structures, , invoicing, reporting] = [
      'Estruturas',
      'Create facility',
      'Invoicing',
      'Reporting',
    ].map((name) => this.insertLabel(name, iso(at - 20 * 86_400_000)));

    const img1 = this.storeImage(
      this.topicUuidPreview(1),
      'image/png',
      SEED_PNG,
      iso(at - 3 * 86_400_000)
    );
    const img2 = this.storeImage(
      this.topicUuidPreview(1),
      'image/png',
      SEED_PNG,
      iso(at - 3 * 86_400_000)
    );

    // 1. To look at — Defect with 2 images, linked conversation, and linked meeting
    const t1 = this.insertTopic({
      sectionId: q1.id,
      title: 'Exported CSV drops leading zeros on German postal codes',
      description:
        'When operations exports the dealer list for Berlin or Dresden, Excel opens postal codes like 01067 as 1067. Happening every Monday morning during weekly batch reconciliation.',
      stakeholderType: 'defect',
      type: 'defect',
      labelId: reporting!.id,
      bucket: 'to_look',
      outcome: null,
      imageIds: [img1.id, img2.id],
      meetings:
        options?.meetingId !== undefined &&
        options.meetingTitle !== undefined &&
        options.meetingStartsAt !== undefined
          ? [
              {
                meetingId: options.meetingId,
                meetingTitle: options.meetingTitle,
                meetingStartsAt: options.meetingStartsAt,
                topicId:
                  options.meetingTopicId ??
                  '00000000-0000-4000-8000-00000000f001',
              },
            ]
          : [],
      createdBy: 'rita.silva@example.com',
      createdAt: iso(at - 3 * 86_400_000),
    });
    // Ensure image topicIds match t1.id
    this.rebindImages([img1.id, img2.id], t1.id);

    // 2. To look at — Feature reclassified from Not sure, with a story draft ready to review
    const t2 = this.insertTopic({
      sectionId: q1.id,
      title: 'Filter dealer invoices by VAT country before exporting',
      description:
        'Finance needs to isolate DE, AT and CH invoices separately each Friday without manually splitting the full export spreadsheet.',
      stakeholderType: 'unsure',
      type: 'feature',
      labelId: invoicing!.id,
      bucket: 'to_look',
      outcome: null,
      imageIds: [],
      meetings: [],
      createdBy: 'marcus.weber@example.com',
      createdAt: iso(at - 2 * 86_400_000),
    });

    // 3. To look at — Unsure
    this.insertTopic({
      sectionId: q1.id,
      title: 'Clarify cut-off time for end-of-month settlement notices',
      description:
        'Dealers in Portugal and Germany see different closing times on the last business day of the month. Not sure whether this is a timezone bug or expected policy.',
      stakeholderType: 'unsure',
      type: 'unsure',
      bucket: 'to_look',
      outcome: null,
      imageIds: [],
      meetings: [],
      createdBy: 'claire.dupont@example.com',
      createdAt: iso(at - 86_400_000),
    });

    // 4. Looked at — Jira In progress
    this.insertTopic({
      sectionId: q1.id,
      title: 'PDF credit note footer cuts off IBAN on A4 print',
      description:
        'The last four digits of the IBAN wrap off the bottom margin when printed from Chrome on Windows.',
      stakeholderType: 'defect',
      type: 'defect',
      labelId: invoicing!.id,
      bucket: 'looked',
      outcome: {
        kind: 'jira',
        jiraKey: 'PROJ-412',
        jiraStatus: 'In progress',
        jiraStatusDone: false,
        decidedAt: iso(at - 4 * 86_400_000),
        decidedBy: 'alex@example.com',
        decidedByName: 'Alex Example',
      },
      imageIds: [],
      meetings: [],
      createdBy: 'rita.silva@example.com',
      createdAt: iso(at - 6 * 86_400_000),
    });

    // 5. Looked at — Jira Done
    this.insertTopic({
      sectionId: q1.id,
      title: 'Remember last selected date range on billing overview',
      description:
        'Every refresh resets the table to the last 7 days, forcing controllers to pick last quarter repeatedly.',
      stakeholderType: 'feature',
      type: 'feature',
      labelId: reporting!.id,
      bucket: 'looked',
      outcome: {
        kind: 'jira',
        jiraKey: 'PROJ-388',
        jiraStatus: 'Done',
        jiraStatusDone: true,
        decidedAt: iso(at - 5 * 86_400_000),
        decidedBy: 'alex@example.com',
        decidedByName: 'Alex Example',
      },
      imageIds: [],
      meetings: [],
      createdBy: 'marcus.weber@example.com',
      createdAt: iso(at - 9 * 86_400_000),
    });

    // 6. Looked at — Resolved without Jira
    this.insertTopic({
      sectionId: q1.id,
      title: 'Dealer onboarding guide link in email footer returned 404',
      description:
        'Stakeholders noticed the handbook URL pointed to the old Confluence space.',
      stakeholderType: 'defect',
      type: 'defect',
      bucket: 'looked',
      outcome: {
        kind: 'resolved',
        jiraKey: null,
        jiraStatus: null,
        jiraStatusDone: true,
        decidedAt: iso(at - 2 * 86_400_000),
        decidedBy: 'dev@example.com',
        decidedByName: 'Dev Example',
      },
      imageIds: [],
      meetings: [],
      createdBy: 'claire.dupont@example.com',
      createdAt: iso(at - 7 * 86_400_000),
    });

    // 7. Ideas for later — 1 open topic
    this.insertTopic({
      sectionId: ideas.id,
      title: 'Bulk upload monthly dealer fee adjustments via Excel',
      description:
        'Would save roughly 2 hours per market each quarter once the standard template stabilizes.',
      stakeholderType: 'feature',
      type: 'feature',
      labelId: structures!.id,
      bucket: 'to_look',
      outcome: null,
      imageIds: [],
      meetings: [],
      createdBy: 'rita.silva@example.com',
      createdAt: iso(at - 5 * 86_400_000),
    });

    // 8. Archived Q4 2026 — 1 resolved topic
    this.insertTopic({
      sectionId: q4.id,
      title: 'Show currency symbol consistently on Austrian invoices',
      description:
        'EUR appeared before the amount on summary rows and after it on line items.',
      stakeholderType: 'defect',
      type: 'defect',
      bucket: 'looked',
      outcome: {
        kind: 'jira',
        jiraKey: 'PROJ-341',
        jiraStatus: 'Done',
        jiraStatusDone: true,
        decidedAt: iso(at - 35 * 86_400_000),
        decidedBy: 'alex@example.com',
        decidedByName: 'Alex Example',
      },
      imageIds: [],
      meetings: [],
      createdBy: 'marcus.weber@example.com',
      createdAt: iso(at - 45 * 86_400_000),
    });
    this.insertReadyDraft(t2, 'alex@example.com', iso(at - 86_400_000));
    return { pinnedTopicId: t1.id };
  }

  private insertReadyDraft(
    topic: TopicRecord,
    actor: string,
    createdAt: string
  ): DraftRecord {
    const draft = this.newDraft(topic, actor, createdAt, {
      confirmSpend: true,
    });
    this.writeDraft(draft, topic);
    return draft;
  }

  private topicUuidPreview(offset: number): string {
    return `00000000-0000-4000-b100-${(this.nextTopicId + offset - 1).toString(16).padStart(12, '0')}`;
  }

  private rebindImages(ids: readonly string[], topicId: string): void {
    for (const id of ids) {
      const existing = this.images.get(id);
      if (existing !== undefined) this.images.set(id, { ...existing, topicId });
    }
  }

  private storeImage(
    topicId: string,
    mediaType: FeedbackImage['mediaType'],
    bytes: Uint8Array,
    createdAt: string
  ): ImageRecord {
    const id = this.imageUuid();
    const record: ImageRecord = {
      id,
      topicId,
      mediaType,
      bytes: bytes.slice(),
      createdAt,
    };
    this.images.set(id, record);
    return record;
  }

  private insertSection(
    name: string,
    position: number,
    archivedAt: string | null,
    createdBy: string,
    createdAt: string
  ): SectionRecord {
    const record: SectionRecord = {
      id: this.sectionUuid(),
      name,
      position,
      archivedAt,
      createdBy,
      createdAt,
    };
    this.sections.set(record.id, record);
    return record;
  }

  private insertLabel(name: string, createdAt: string): LabelRecord {
    const record: LabelRecord = { id: this.labelUuid(), name, createdAt };
    this.labels.set(record.id, record);
    return record;
  }

  private insertTopic(input: {
    readonly sectionId: string;
    readonly title: string;
    readonly description: string;
    readonly stakeholderType: FeedbackTopic['stakeholderType'];
    readonly type: FeedbackTopic['type'];
    readonly labelId?: string | null;
    readonly bucket: FeedbackTopic['bucket'];
    readonly outcome: FeedbackOutcome | null;
    readonly imageIds: readonly string[];
    readonly meetings: readonly FeedbackMeetingLink[];
    readonly createdBy: string;
    readonly createdAt: string;
  }): TopicRecord {
    const record: TopicRecord = {
      id: this.topicUuid(),
      sectionId: input.sectionId,
      title: input.title,
      description: input.description,
      stakeholderType: input.stakeholderType,
      type: input.type,
      labelId: input.labelId ?? null,
      bucket: input.bucket,
      outcome: input.outcome,
      imageIds: [...input.imageIds],
      meetings: [...input.meetings],
      createdBy: input.createdBy,
      createdByName: KNOWN_NAMES.get(input.createdBy) ?? null,
      createdAt: input.createdAt,
      updatedAt: input.createdAt,
    };
    this.topics.set(record.id, record);
    return record;
  }

  /** Lookup helpers used by `ConversationDesk` when pinning `feedback_item` / `feedback_section`. */
  topicTitle(topicId: string): string | null {
    return this.topics.get(topicId)?.title ?? null;
  }

  sectionName(sectionId: string): string | null {
    return this.sections.get(sectionId)?.name ?? null;
  }

  /** Full board view; omits Product-only conversation links when `isAdmin` is false. */
  board(viewer: string, isAdmin: boolean): FeedbackBoard {
    const sections = [...this.sections.values()]
      .sort((a, b) => a.position - b.position)
      .map((s) => this.sectionDto(s));
    const topics = [...this.topics.values()]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((t) => this.topicDto(t, isAdmin, viewer));
    const totalToLookCount = sections
      .filter((s) => s.archivedAt === null)
      .reduce((sum, s) => sum + s.toLookCount, 0);
    const labels = [...this.labels.values()]
      .sort(
        (a, b) =>
          a.name.toLowerCase().localeCompare(b.name.toLowerCase()) ||
          a.id.localeCompare(b.id)
      )
      .map((l) => this.labelDto(l));
    return {
      sections,
      labels,
      topics,
      totalToLookCount,
      defaultJiraProject: this.defaultJiraProject,
    };
  }

  createSection(
    actor: string,
    isAdmin: boolean,
    body: CreateFeedbackSectionRequest
  ): FeedbackSection {
    if (!isAdmin)
      throw forbidden('Only the Product team can create feedback sections');
    const name = body.name.trim();
    if (name === '') throw refused('body/name', 'Section name is required');
    const activeCount = [...this.sections.values()].filter(
      (s) => s.archivedAt === null
    ).length;
    const section = this.insertSection(
      name,
      activeCount,
      null,
      actor,
      this.now()
    );
    return this.sectionDto(section);
  }

  updateSection(
    isAdmin: boolean,
    sectionId: string,
    body: UpdateFeedbackSectionRequest
  ): FeedbackSection {
    if (!isAdmin)
      throw forbidden('Only the Product team can change feedback sections');
    const section = this.sections.get(sectionId);
    if (section === undefined)
      throw notFound(`No feedback section ${sectionId}`);
    if (body.name !== undefined) {
      const name = body.name.trim();
      if (name === '') throw refused('body/name', 'Section name is required');
      section.name = name;
    }
    if (body.archived !== undefined) {
      section.archivedAt = body.archived ? this.now() : null;
    }
    return this.sectionDto(section);
  }

  deleteSection(isAdmin: boolean, sectionId: string): void {
    if (!isAdmin)
      throw forbidden('Only the Product team can delete feedback sections');
    const section = this.sections.get(sectionId);
    if (section === undefined)
      throw notFound(`No feedback section ${sectionId}`);
    const hasTopics = [...this.topics.values()].some(
      (t) => t.sectionId === sectionId
    );
    if (hasTopics)
      throw invalid(
        'Move or remove all topics before deleting this feedback section'
      );
    this.sections.delete(sectionId);
  }

  createLabel(
    isAdmin: boolean,
    body: CreateFeedbackLabelRequest
  ): FeedbackLabel {
    if (!isAdmin)
      throw forbidden('Only the Product team can create feedback labels');
    const name = this.labelName(body.name);
    this.refuseTakenName(name);
    return this.labelDto(this.insertLabel(name, this.now()));
  }

  updateLabel(
    isAdmin: boolean,
    labelId: string,
    body: UpdateFeedbackLabelRequest
  ): FeedbackLabel {
    if (!isAdmin)
      throw forbidden('Only the Product team can change feedback labels');
    const label = this.labels.get(labelId);
    if (label === undefined) throw notFound(`No feedback label ${labelId}`);
    const name = this.labelName(body.name);
    this.refuseTakenName(name, labelId);
    label.name = name;
    return this.labelDto(label);
  }

  deleteLabel(isAdmin: boolean, labelId: string): void {
    if (!isAdmin)
      throw forbidden('Only the Product team can delete feedback labels');
    if (!this.labels.delete(labelId))
      throw notFound(`No feedback label ${labelId}`);
    for (const topic of this.topics.values())
      if (topic.labelId === labelId) topic.labelId = null;
  }

  private labelName(raw: string): string {
    const name = raw.trim().replace(/\s+/g, ' ');
    if (name === '') throw refused('body/name', "The label's name is required");
    if (name.length > LABEL_NAME_MAX)
      throw refused(
        'body/name',
        `The label's name is at most ${LABEL_NAME_MAX} characters`
      );
    return name;
  }

  private refuseTakenName(name: string, except?: string): void {
    const taken = [...this.labels.values()].some(
      (l) => l.id !== except && l.name.toLowerCase() === name.toLowerCase()
    );
    if (taken) throw invalid(`There is already a label called ${name}`);
  }

  private labelRef(raw: string | null): string | null {
    if (raw === null) return null;
    if (!this.labels.has(raw))
      throw refused('body/labelId', 'There is no such label');
    return raw;
  }

  private labelDto(l: LabelRecord): FeedbackLabel {
    return { id: l.id, name: l.name, createdAt: l.createdAt };
  }

  createTopic(
    actor: string,
    isAdmin: boolean,
    sectionId: string,
    body: CreateFeedbackTopicRequest
  ): FeedbackTopic {
    const section = this.sections.get(sectionId);
    if (section === undefined)
      throw notFound(`No feedback section ${sectionId}`);
    if (section.archivedAt !== null)
      throw invalid('Archived sections are read-only');
    const title = body.title.trim();
    if (title === '') throw refused('body/title', 'Title is required');
    const labelId = this.labelRef(body.labelId ?? null);
    const topic = this.insertTopic({
      sectionId,
      title,
      description: (body.description ?? '').trim(),
      stakeholderType: body.type,
      type: body.type,
      labelId,
      bucket: 'to_look',
      outcome: null,
      imageIds: [],
      meetings: [],
      createdBy: actor,
      createdAt: this.now(),
    });
    return this.topicDto(topic, isAdmin, actor);
  }

  updateTopic(
    actor: string,
    isAdmin: boolean,
    topicId: string,
    body: UpdateFeedbackTopicRequest
  ): FeedbackTopic {
    const topic = this.topics.get(topicId);
    if (topic === undefined) throw notFound(`No feedback topic ${topicId}`);
    const section = this.sections.get(topic.sectionId);
    if (section?.archivedAt !== null)
      throw invalid('Archived sections are read-only');
    if (body.sectionId !== undefined && body.sectionId !== topic.sectionId) {
      const target = this.sections.get(body.sectionId);
      if (target === undefined)
        throw notFound(`No feedback section ${body.sectionId}`);
      if (target.archivedAt !== null)
        throw invalid('Cannot move a topic into an archived section');
      topic.sectionId = target.id;
    }
    if (body.title !== undefined) {
      const title = body.title.trim();
      if (title === '') throw refused('body/title', 'Title is required');
      topic.title = title;
    }
    if (body.description !== undefined) {
      topic.description = body.description.trim();
    }
    if (body.type !== undefined) {
      topic.type = body.type;
    }
    if (body.labelId !== undefined) {
      topic.labelId = this.labelRef(body.labelId);
    }
    topic.updatedAt = this.now();
    return this.topicDto(topic, isAdmin, actor);
  }

  deleteTopic(actor: string, isAdmin: boolean, topicId: string): void {
    const topic = this.topics.get(topicId);
    if (topic === undefined) throw notFound(`No feedback topic ${topicId}`);
    const section = this.sections.get(topic.sectionId);
    if (section?.archivedAt !== null)
      throw invalid('Archived sections are read-only');
    for (const imgId of topic.imageIds) this.images.delete(imgId);
    for (const draft of this.drafts.values())
      if (draft.topicId === topicId) {
        draft.cancel?.();
        this.drafts.delete(draft.id);
      }
    this.topics.delete(topicId);
  }

  setOutcome(
    actor: string,
    isAdmin: boolean,
    topicId: string,
    body: SetFeedbackOutcomeRequest
  ): FeedbackTopic {
    if (!isAdmin)
      throw forbidden('Only the Product team can triage feedback topics');
    const topic = this.topics.get(topicId);
    if (topic === undefined) throw notFound(`No feedback topic ${topicId}`);
    const section = this.sections.get(topic.sectionId);
    if (section?.archivedAt !== null)
      throw invalid('Archived sections are read-only');
    if (body.bucket === 'to_look') {
      topic.bucket = 'to_look';
      topic.outcome = null;
      topic.updatedAt = this.now();
      return this.topicDto(topic, isAdmin, actor);
    }
    const kind = body.kind ?? 'looked_at';
    if (
      kind === 'jira' &&
      (body.jiraKey === undefined || body.jiraKey.trim() === '')
    )
      throw refused('body/jiraKey', 'A Jira issue key is required');
    const now = this.now();
    topic.bucket = 'looked';
    topic.outcome = {
      kind,
      jiraKey: kind === 'jira' ? body.jiraKey!.trim().toUpperCase() : null,
      jiraStatus: kind === 'jira' ? 'In progress' : null,
      jiraStatusDone: kind === 'resolved',
      decidedAt: now,
      decidedBy: actor,
      decidedByName: KNOWN_NAMES.get(actor) ?? null,
    };
    topic.updatedAt = now;
    return this.topicDto(topic, isAdmin, actor);
  }

  createJiraIssue(
    actor: string,
    isAdmin: boolean,
    topicId: string,
    body: CreateFeedbackJiraIssueRequest
  ): FeedbackTopic {
    if (!isAdmin)
      throw forbidden('Only the Product team can create Jira issues');
    const topic = this.topics.get(topicId);
    if (topic === undefined) throw notFound(`No feedback topic ${topicId}`);
    const section = this.sections.get(topic.sectionId);
    if (section?.archivedAt !== null)
      throw invalid('Archived sections are read-only');
    // Once, as the backend: a second click never creates a second issue.
    if (topic.outcome?.kind === 'jira')
      throw invalid(`The topic is already linked to ${topic.outcome.jiraKey}`);
    const key = `${body.projectKey.trim().toUpperCase()}-${this.nextJiraNumber++}`;
    const now = this.now();
    topic.bucket = 'looked';
    topic.outcome = {
      kind: 'jira',
      jiraKey: key,
      jiraStatus: 'Open',
      jiraStatusDone: false,
      decidedAt: now,
      decidedBy: actor,
      decidedByName: KNOWN_NAMES.get(actor) ?? null,
    };
    topic.updatedAt = now;
    return this.topicDto(topic, isAdmin, actor);
  }

  addToMeeting(
    actor: string,
    isAdmin: boolean,
    topicId: string,
    meetingId: string
  ): FeedbackTopic {
    if (!isAdmin)
      throw forbidden('Only the Product team can add feedback to a meeting');
    const topic = this.topics.get(topicId);
    if (topic === undefined) throw notFound(`No feedback topic ${topicId}`);
    const section = this.sections.get(topic.sectionId);
    if (section?.archivedAt !== null)
      throw invalid('Archived sections are read-only');
    if (topic.meetings.some((m) => m.meetingId === meetingId))
      throw invalid('This topic is already on that meeting');
    const added = this.addMeetingTopic(
      actor,
      meetingId,
      topic.title,
      topic.description || topic.title
    );
    topic.meetings.push({
      meetingId,
      meetingTitle: added.meetingTitle,
      meetingStartsAt: added.meetingStartsAt,
      topicId: added.topicId,
    });
    topic.updatedAt = this.now();
    return this.topicDto(topic, isAdmin, actor);
  }

  addImage(
    actor: string,
    isAdmin: boolean,
    topicId: string,
    bytes: Uint8Array
  ): FeedbackTopic {
    const topic = this.topics.get(topicId);
    if (topic === undefined) throw notFound(`No feedback topic ${topicId}`);
    const section = this.sections.get(topic.sectionId);
    if (section?.archivedAt !== null)
      throw invalid('Archived sections are read-only');
    if (bytes.length > FEEDBACK_IMAGE_MAX_BYTES)
      throw refused(
        'body',
        `The image is larger than ${FEEDBACK_IMAGE_MAX_BYTES} bytes`
      );
    const mediaType = sniffImageType(bytes);
    if (mediaType === null)
      throw refused('body', 'The file is not a PNG, JPEG, WebP or GIF image');
    if (topic.imageIds.length >= FEEDBACK_TOPIC_IMAGES_MAX)
      throw invalid(
        `At most ${FEEDBACK_TOPIC_IMAGES_MAX} images can be attached to a topic`
      );
    const img = this.storeImage(topic.id, mediaType, bytes, this.now());
    topic.imageIds.push(img.id);
    topic.updatedAt = this.now();
    return this.topicDto(topic, isAdmin, actor);
  }

  image(imageId: string): {
    readonly mediaType: FeedbackImage['mediaType'];
    readonly bytes: Uint8Array;
  } {
    const img = this.images.get(imageId);
    if (img === undefined) throw notFound(`No feedback image ${imageId}`);
    return { mediaType: img.mediaType, bytes: img.bytes };
  }

  deleteImage(actor: string, isAdmin: boolean, imageId: string): void {
    const img = this.images.get(imageId);
    if (img === undefined) throw notFound(`No feedback image ${imageId}`);
    const topic = this.topics.get(img.topicId);
    if (topic !== undefined) {
      const section = this.sections.get(topic.sectionId);
      if (section?.archivedAt !== null)
        throw invalid('Archived sections are read-only');
      const idx = topic.imageIds.indexOf(imageId);
      if (idx >= 0) topic.imageIds.splice(idx, 1);
      topic.updatedAt = this.now();
    }
    this.images.delete(imageId);
  }

  /**
   * Asks the simulated agent for a topic's Jira draft (Product team only): a defect report for a Bug, a story for a
   * Story or a Task. The issue type defaults to Bug for a defect topic, Story otherwise; the project to the board's.
   */
  requestDraft(
    actor: string,
    isAdmin: boolean,
    topicId: string,
    body: FeedbackJiraDraftRequest
  ): FeedbackJiraDraft {
    if (!isAdmin)
      throw forbidden(
        'Only the Product team can draft Jira issues from feedback'
      );
    if (this.draftsOff)
      throw new MockProblem(
        'unavailable',
        'Story drafts are off: an admin turns them on in Team settings › Agents'
      );
    const topic = this.openTopic(topicId);
    if (topic.outcome?.kind === 'jira')
      throw invalid(`The topic is already linked to ${topic.outcome.jiraKey}`);
    if (this.openDraftOf(topic.id) !== undefined)
      throw invalid(
        'The topic already has a Jira draft; create it in Jira or discard it first'
      );
    const draft = this.newDraft(topic, actor, this.now(), body);
    draft.cancel = this.clock.schedule(MOCK_FEEDBACK_DRAFT_MS, () => {
      draft.cancel = null;
      this.writeDraft(draft, topic);
    });
    return this.draftDto(draft);
  }

  /** A spec's switch: the simulated agent's reply did not fit the template. */
  failDraft(id: string, failure: string): void {
    const draft = this.draft(id);
    draft.cancel?.();
    draft.cancel = null;
    draft.status = 'failed';
    draft.failure = failure;
    draft.run = { ...draft.run, status: 'failed' };
  }

  getDraft(isAdmin: boolean, id: string): FeedbackJiraDraft {
    if (!isAdmin)
      throw forbidden('Only the Product team can read Jira drafts of feedback');
    return this.draftDto(this.draft(id));
  }

  /** Saves a person's edit of a ready draft: its project, its issue type within the template, its story or defect. */
  updateDraft(
    actor: string,
    isAdmin: boolean,
    id: string,
    body: UpdateFeedbackJiraDraftRequest
  ): FeedbackJiraDraft {
    if (!isAdmin)
      throw forbidden('Only the Product team can edit Jira drafts of feedback');
    if (body.story !== undefined && body.defect !== undefined)
      throw refused('body', 'Send the story or the defect, not both');
    const draft = this.draft(id);
    this.openTopic(draft.topicId);
    if (draft.status !== 'ready')
      throw invalid(
        `The draft is ${draft.status}; only a ready draft can be edited`
      );
    const template = templateOf(draft.issueType);
    if (body.issueType !== undefined && templateOf(body.issueType) !== template)
      throw refused(
        'body/issueType',
        `A ${draft.issueType} draft cannot become a ${body.issueType}; draft it again`
      );
    const other = template === 'story' ? body.defect : body.story;
    if (other !== undefined)
      throw refused(
        `body/${template === 'story' ? 'defect' : 'story'}`,
        `The draft is a ${template}`
      );
    if (body.projectKey !== undefined)
      draft.projectKey = body.projectKey.trim().toUpperCase();
    if (body.issueType !== undefined) draft.issueType = body.issueType;
    if (template === 'story' && body.story !== undefined)
      draft.story = trimmedStory(body.story);
    if (template === 'defect' && body.defect !== undefined)
      draft.defect = trimmedDefect(body.defect);
    draft.editedBy = actor;
    draft.editedAt = this.now();
    return this.draftDto(draft);
  }

  /** Discards a draft not yet in Jira, so the topic can be drafted again; a draft still being written stops. */
  discardDraft(isAdmin: boolean, id: string): void {
    if (!isAdmin)
      throw forbidden(
        'Only the Product team can discard Jira drafts of feedback'
      );
    const draft = this.draft(id);
    if (draft.jiraKey !== null)
      throw invalid(`The draft was created in Jira as ${draft.jiraKey}`);
    if (draft.cancel !== null) {
      draft.cancel();
      draft.cancel = null;
      draft.run = { ...draft.run, status: 'cancelled', cancelRequested: true };
    }
    draft.discarded = true;
  }

  /**
   * "Creates" a ready draft in the pretend Jira, once, and links its topic to the issue (`looked`). A second call
   * answers the issue already created.
   */
  createDraftIssue(
    actor: string,
    isAdmin: boolean,
    id: string
  ): FeedbackJiraDraft {
    if (!isAdmin)
      throw forbidden(
        'Only the Product team can create Jira issues from feedback'
      );
    const draft = this.draft(id);
    const topic = this.openTopic(draft.topicId);
    if (draft.jiraKey !== null) return this.draftDto(draft);
    if (draft.status !== 'ready')
      throw invalid(
        `The draft is ${draft.status}; only a ready draft can be created in Jira`
      );
    if (draft.projectKey === null)
      throw invalid('The draft has no Jira project; set it first');
    if (topic.outcome?.kind === 'jira')
      throw invalid(`The topic is already linked to ${topic.outcome.jiraKey}`);
    if (this.jiraRefuses !== null)
      throw new MockProblem('unavailable', this.jiraRefuses);
    const key = `${draft.projectKey}-${this.nextJiraNumber++}`;
    const now = this.now();
    topic.bucket = 'looked';
    topic.outcome = {
      kind: 'jira',
      jiraKey: key,
      jiraStatus: 'Open',
      jiraStatusDone: false,
      decidedAt: now,
      decidedBy: actor,
      decidedByName: KNOWN_NAMES.get(actor) ?? null,
    };
    topic.updatedAt = now;
    draft.status = 'created';
    draft.jiraKey = key;
    draft.jiraCreatedBy = actor;
    draft.jiraCreatedAt = now;
    return this.draftDto(draft);
  }

  /** A topic in a section that is not archived, as every draft command needs it. */
  private openTopic(topicId: string): TopicRecord {
    const topic = this.topics.get(topicId);
    if (topic === undefined) throw notFound(`No feedback topic ${topicId}`);
    const section = this.sections.get(topic.sectionId);
    if (section?.archivedAt !== null)
      throw invalid('Archived sections are read-only');
    return topic;
  }

  private openDraftOf(topicId: string): DraftRecord | undefined {
    return [...this.drafts.values()].find(
      (d) => d.topicId === topicId && !d.discarded && d.jiraKey === null
    );
  }

  private draft(id: string): DraftRecord {
    const draft = this.drafts.get(id);
    if (draft === undefined || draft.discarded)
      throw notFound(`No feedback Jira draft ${id}`);
    return draft;
  }

  private newDraft(
    topic: TopicRecord,
    actor: string,
    createdAt: string,
    body: FeedbackJiraDraftRequest
  ): DraftRecord {
    const projectKey =
      body.projectKey?.trim().toUpperCase() ?? this.defaultJiraProject;
    const draft: DraftRecord = {
      id: this.draftUuid(),
      topicId: topic.id,
      issueType: body.issueType ?? (topic.type === 'defect' ? 'Bug' : 'Story'),
      projectKey:
        projectKey !== null && /^[A-Z][A-Z0-9_]{0,49}$/.test(projectKey)
          ? projectKey
          : null,
      status: 'drafting',
      story: null,
      defect: null,
      failure: null,
      editedBy: null,
      editedAt: null,
      spentNanoAiu: 0,
      jiraKey: null,
      jiraCreatedBy: null,
      jiraCreatedAt: null,
      run: {
        status: 'running',
        budgetNanoAiu: body.budgetNanoAiu ?? DEFAULT_FEEDBACK_DRAFT_BUDGET,
        nanoAiu: 0,
        cancelRequested: false,
      },
      createdBy: actor,
      createdAt,
      discarded: false,
      cancel: null,
    };
    this.drafts.set(draft.id, draft);
    return draft;
  }

  /** What the simulated agent writes from the topic, in the draft's template. */
  private writeDraft(draft: DraftRecord, topic: TopicRecord): void {
    const spent = Math.min(SIMULATED_DRAFT_SPEND, draft.run.budgetNanoAiu);
    draft.status = 'ready';
    draft.spentNanoAiu = spent;
    draft.run = { ...draft.run, status: 'succeeded', nanoAiu: spent };
    if (templateOf(draft.issueType) === 'defect')
      draft.defect = simulatedDefect(
        topic.title,
        topic.description,
        topic.imageIds.length
      );
    else draft.story = simulatedStory(topic.title, topic.description);
  }

  private draftDto(d: DraftRecord): FeedbackJiraDraft {
    const topic = this.topics.get(d.topicId);
    return {
      id: d.id,
      topicId: d.topicId,
      topicTitle: topic?.title ?? '',
      issueType: d.issueType,
      template: templateOf(d.issueType),
      projectKey: d.projectKey,
      status: d.status,
      story: d.story,
      defect: d.defect,
      failure: d.failure,
      editedBy: d.editedBy,
      editedAt: d.editedAt,
      spentNanoAiu: d.spentNanoAiu,
      jiraKey: d.jiraKey,
      jiraUrl:
        d.jiraKey === null
          ? null
          : `https://jira.example.com/browse/${d.jiraKey}`,
      jiraCreatedBy: d.jiraCreatedBy,
      jiraCreatedAt: d.jiraCreatedAt,
      run: { ...d.run },
      createdBy: d.createdBy,
      createdAt: d.createdAt,
    };
  }

  private draftSummary(topicId: string): FeedbackJiraDraftSummary | null {
    const draft = this.openDraftOf(topicId);
    return draft === undefined
      ? null
      : { id: draft.id, status: draft.status, issueType: draft.issueType };
  }

  private sectionDto(s: SectionRecord): FeedbackSection {
    let toLookCount = 0;
    let lookedCount = 0;
    for (const t of this.topics.values()) {
      if (t.sectionId !== s.id) continue;
      if (t.bucket === 'to_look') toLookCount += 1;
      else lookedCount += 1;
    }
    return {
      id: s.id,
      name: s.name,
      position: s.position,
      archivedAt: s.archivedAt,
      createdBy: s.createdBy,
      createdAt: s.createdAt,
      toLookCount,
      lookedCount,
    };
  }

  private topicDto(
    t: TopicRecord,
    isAdmin: boolean,
    viewer: string
  ): FeedbackTopic {
    const images: FeedbackImage[] = [];
    for (const id of t.imageIds) {
      const img = this.images.get(id);
      if (img !== undefined)
        images.push({
          id: img.id,
          mediaType: img.mediaType,
          byteSize: img.bytes.length,
          createdAt: img.createdAt,
        });
    }
    return {
      id: t.id,
      sectionId: t.sectionId,
      title: t.title,
      description: t.description,
      stakeholderType: t.stakeholderType,
      type: t.type,
      labelId: t.labelId,
      bucket: t.bucket,
      outcome: t.outcome,
      images,
      conversations: isAdmin ? [...this.conversationLinks(viewer, t.id)] : [],
      meetings: [...t.meetings],
      jiraDraft: isAdmin ? this.draftSummary(t.id) : null,
      createdBy: t.createdBy,
      createdByName: t.createdByName,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    };
  }
}

const firstSentence = (text: string): string => {
  const sentence = text.split(/(?<=[.!?])\s+/)[0]?.trim() ?? '';
  return sentence.slice(0, 1000);
};

/** The simulated agent's story for a feature topic: only what the topic says, the rest as open questions. */
function simulatedStory(title: string, description: string): StoryTemplate {
  const said = firstSentence(description);
  return {
    title: title.slice(0, 255),
    role: 'stakeholder who raised this feedback',
    want: title.charAt(0).toLowerCase() + title.slice(1, 1000),
    soThat: 'the work this feedback describes takes less effort',
    context: said === '' ? null : said,
    implementedFeature: null,
    acceptanceCriteria: [
      `${title.slice(0, 960)} works as the stakeholder describes`,
    ],
    outOfScope: [],
    dependencies: [],
    testNotes: [],
    openQuestions: ['Which markets and roles need this first?'],
  };
}

/** The simulated agent's defect report for a defect topic, with what the topic does not settle as open questions. */
function simulatedDefect(
  title: string,
  description: string,
  images: number
): DefectTemplate {
  const said = firstSentence(description);
  return {
    title: title.slice(0, 255),
    summary: (description.trim() || title).slice(0, 2000),
    stepsToReproduce: [
      'Open the page the stakeholder describes',
      said === '' ? `Do what leads to: ${title}`.slice(0, 1000) : said,
    ],
    expected: 'It works as the stakeholder expects.',
    actual: title.slice(0, 1000),
    environment: null,
    screenshots:
      images > 0
        ? [{ image: 1, shows: 'What the stakeholder saw when it went wrong.' }]
        : [],
    openQuestions: ['How often does it happen, and since when?'],
  };
}

const trim = (value: string, field: string): string => {
  const trimmed = value.trim();
  if (trimmed === '') throw refused(`/body/${field}`, `${field} is empty`);
  return trimmed;
};
const trimList = (items: readonly string[], field: string): string[] =>
  items.map((item, i) => trim(item, `${field}/${i}`));

/** A person's story as the API keeps it: trimmed, a text that is only spaces refused. */
function trimmedStory(story: StoryTemplate): StoryTemplate {
  return {
    title: trim(story.title, 'story/title'),
    role: trim(story.role, 'story/role'),
    want: trim(story.want, 'story/want'),
    soThat: trim(story.soThat, 'story/soThat'),
    context:
      story.context === null ? null : trim(story.context, 'story/context'),
    implementedFeature:
      story.implementedFeature === null
        ? null
        : trim(story.implementedFeature, 'story/implementedFeature'),
    acceptanceCriteria: trimList(
      story.acceptanceCriteria,
      'story/acceptanceCriteria'
    ),
    outOfScope: trimList(story.outOfScope, 'story/outOfScope'),
    dependencies: trimList(story.dependencies, 'story/dependencies'),
    testNotes: trimList(story.testNotes, 'story/testNotes'),
    openQuestions: trimList(story.openQuestions, 'story/openQuestions'),
  };
}

/** A person's defect report as the API keeps it: trimmed, a text that is only spaces refused. */
function trimmedDefect(defect: DefectTemplate): DefectTemplate {
  return {
    title: trim(defect.title, 'defect/title'),
    summary: trim(defect.summary, 'defect/summary'),
    stepsToReproduce: trimList(
      defect.stepsToReproduce,
      'defect/stepsToReproduce'
    ),
    expected: trim(defect.expected, 'defect/expected'),
    actual: trim(defect.actual, 'defect/actual'),
    environment:
      defect.environment === null
        ? null
        : trim(defect.environment, 'defect/environment'),
    screenshots: defect.screenshots.map((s, i) => ({
      image: s.image,
      shows: trim(s.shows, `defect/screenshots/${i}/shows`),
    })),
    openQuestions: trimList(defect.openQuestions, 'defect/openQuestions'),
  };
}

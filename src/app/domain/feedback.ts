/**
 * Pure rules for Product › Stakeholder feedback: topic types, triage buckets and outcomes, filtering, permissions, and
 * display helpers. Shapes mirror the API contract (`domain/` may not import `core/`); a real value always fits them.
 */

/** How a topic is classified (`FeedbackTopicType`). */
export type FeedbackTopicType = 'defect' | 'feature' | 'unsure';

/** Which side of triage a topic sits in (`FeedbackBucket`). */
export type FeedbackBucket = 'to_look' | 'looked';

/** How a topic reached `looked` (`FeedbackOutcomeKind`). */
export type FeedbackOutcomeKind = 'jira' | 'looked_at' | 'resolved' | 'not_now';

/** Jira issue types offered when creating a Jira ticket from a feedback topic. */
export type FeedbackJiraIssueType = 'Bug' | 'Story' | 'Task';

/** Filter value for the bucket segmented control. */
export type FeedbackBucketFilter = FeedbackBucket | 'all';

/** Filter value for the state of a `looked` topic: still open, or closed (`resolved`, or its Jira issue Done). */
export type FeedbackStateFilter = 'all' | 'open' | 'resolved';

/** Filter value for the type dropdown. */
export type FeedbackTypeFilter = FeedbackTopicType | 'all';

/** Which label the list shows: any, topics without one, or one label's id. */
export type FeedbackLabelFilter = 'all' | 'none' | (string & {});

/** An image attached to a stakeholder feedback topic. */
export interface FeedbackImageLike {
  readonly id: string;
  readonly mediaType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  readonly byteSize: number;
  readonly createdAt: string;
}

/** A Product conversation linked to a feedback topic (visible to Product team only). */
export interface FeedbackConversationLinkLike {
  readonly id: string;
  readonly key: string;
  readonly title: string;
  readonly summary: string | null;
  readonly updatedAt: string;
}

/** A meeting agenda item linked to a feedback topic. */
export interface FeedbackMeetingLinkLike {
  readonly meetingId: string;
  readonly meetingTitle: string;
  readonly meetingStartsAt: string;
  readonly topicId: string;
}

/** How a topic moved to `looked`, including live Jira status when linked. */
export interface FeedbackOutcomeLike {
  readonly kind: FeedbackOutcomeKind;
  readonly jiraKey: string | null;
  readonly jiraStatus: string | null;
  readonly jiraStatusDone: boolean;
  readonly decidedAt: string;
  readonly decidedBy: string;
  readonly decidedByName: string | null;
}

/** One stakeholder feedback topic, as far as these rules read it. */
export interface FeedbackTopicLike {
  readonly id: string;
  readonly sectionId: string;
  readonly title: string;
  readonly description: string;
  readonly stakeholderType: FeedbackTopicType;
  readonly type: FeedbackTopicType;
  /** The shared label it has, or null. */
  readonly labelId: string | null;
  readonly bucket: FeedbackBucket;
  readonly outcome: FeedbackOutcomeLike | null;
  readonly images: readonly FeedbackImageLike[];
  readonly conversations: readonly FeedbackConversationLinkLike[];
  readonly meetings: readonly FeedbackMeetingLinkLike[];
  readonly createdBy: string;
  readonly createdByName: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** One user-defined section (e.g. "Q1 2027", "Ideas for later"), active or archived. */
export interface FeedbackSectionLike {
  readonly id: string;
  readonly name: string;
  readonly position: number;
  readonly archivedAt: string | null;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly toLookCount: number;
  readonly lookedCount: number;
}

export const FEEDBACK_TOPIC_TYPES: readonly FeedbackTopicType[] = [
  'defect',
  'feature',
  'unsure',
];

export const FEEDBACK_BUCKETS: readonly FeedbackBucket[] = [
  'to_look',
  'looked',
];

export const FEEDBACK_OUTCOME_KINDS: readonly FeedbackOutcomeKind[] = [
  'jira',
  'looked_at',
  'resolved',
  'not_now',
];

export const FEEDBACK_JIRA_ISSUE_TYPES: readonly FeedbackJiraIssueType[] = [
  'Bug',
  'Story',
  'Task',
];

/** Maximum lengths matching the API contract. */
export const FEEDBACK_SECTION_NAME_MAX = 80;
export const FEEDBACK_LABEL_NAME_MAX = 40;
export const FEEDBACK_TOPIC_TITLE_MAX = 200;
export const FEEDBACK_TOPIC_DESCRIPTION_MAX = 4_000;
export const FEEDBACK_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const FEEDBACK_TOPIC_IMAGES_MAX = 10;

/** Display labels for each topic type. */
export const FEEDBACK_TYPE_LABELS: Readonly<Record<FeedbackTopicType, string>> =
  {
    defect: 'Defect',
    feature: 'Feature',
    unsure: 'Not sure',
  };

/** The row's primary action before any draft, by the topic's current type: the agent drafts, nothing goes to Jira yet. */
export const FEEDBACK_DRAFT_CTA_LABELS: Readonly<
  Record<FeedbackTopicType, string>
> = {
  defect: 'Draft defect with agent',
  feature: 'Draft story with agent',
  unsure: 'Draft with agent…',
};

/** Where an agent's Jira draft of a topic is (`FeedbackJiraDraftStatus`). */
export type FeedbackDraftStatusLike =
  'drafting' | 'ready' | 'failed' | 'created';

/** The open draft a topic carries (`FeedbackJiraDraftSummary`); null when it has none. */
export interface FeedbackDraftSummaryLike {
  readonly id: string;
  readonly status: FeedbackDraftStatusLike;
  readonly issueType: FeedbackJiraIssueType;
}

/** The row's primary action: ask the agent for a draft, or open the open one; `busy` while the agent is writing it. */
export interface FeedbackDraftCta {
  readonly kind: 'draft' | 'review';
  readonly label: string;
  readonly busy: boolean;
}

/** What the row's primary action says for a topic of `type` and its open draft, if any. */
export function feedbackDraftCta(
  type: FeedbackTopicType,
  draft: FeedbackDraftSummaryLike | null
): FeedbackDraftCta {
  if (draft === null)
    return {
      kind: 'draft',
      label: FEEDBACK_DRAFT_CTA_LABELS[type],
      busy: false,
    };
  switch (draft.status) {
    case 'drafting':
      return { kind: 'review', label: 'Drafting…', busy: true };
    case 'failed':
      return { kind: 'review', label: 'See why', busy: false };
    default:
      return { kind: 'review', label: 'Review draft', busy: false };
  }
}

/** What a Jira issue type is called in words: "defect", "story" or "task". */
export const FEEDBACK_ISSUE_NOUNS: Readonly<
  Record<FeedbackJiraIssueType, string>
> = { Bug: 'defect', Story: 'story', Task: 'task' };

/** The template the agent writes for an issue type: a defect report for a Bug, a user story otherwise. */
export function feedbackDraftTemplate(
  issueType: FeedbackJiraIssueType
): 'defect' | 'story' {
  return issueType === 'Bug' ? 'defect' : 'story';
}

/** The fields of a defect report, as the API's `DefectTemplate` has them. */
export interface DefectTemplateLike {
  readonly title: string;
  readonly summary: string;
  readonly stepsToReproduce: readonly string[];
  readonly expected: string;
  readonly actual: string;
  readonly environment: string | null;
  readonly screenshots: readonly {
    readonly image: number;
    readonly shows: string;
  }[];
  readonly openQuestions: readonly string[];
}

/** A field of a defect report edited as text; a screenshot's caption is `shot-<n>`, by its position in the list. */
export type DefectFieldKey =
  | 'title'
  | 'summary'
  | 'stepsToReproduce'
  | 'expected'
  | 'actual'
  | 'environment'
  | 'openQuestions';

/** The longest one-line text, prose and screenshot caption of a defect report the API takes. */
export const DEFECT_TITLE_MAX = 255;
export const DEFECT_SUMMARY_MAX = 2000;
export const DEFECT_TEXT_MAX = 1000;
export const DEFECT_SHOWS_MAX = 500;

/** The edit key of the `index`-th screenshot's caption (from 0). */
export function defectShotKey(index: number): string {
  return `shot-${index}`;
}

/** A field of a defect report as the text it is edited in: lists one item per line, no environment as empty text. */
export function defectFieldText(
  defect: DefectTemplateLike,
  key: DefectFieldKey
): string {
  const value = defect[key];
  return value === null
    ? ''
    : typeof value === 'string'
      ? value
      : value.join('\n');
}

/**
 * The report with the edited fields put back: text trimmed, an empty environment as null, lists one item per line
 * without blank lines, and each `shot-<n>` as that screenshot's caption. Fields not given keep their value.
 */
export function withDefectEdit(
  defect: DefectTemplateLike,
  edits: Readonly<Partial<Record<string, string>>>
): DefectTemplateLike {
  const text = (key: 'title' | 'summary' | 'expected' | 'actual'): string =>
    edits[key]?.trim() ?? defect[key];
  const lines = (
    key: 'stepsToReproduce' | 'openQuestions'
  ): readonly string[] => {
    const edit = edits[key];
    return edit === undefined
      ? defect[key]
      : edit
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line !== '');
  };
  const environment = edits['environment'];
  return {
    title: text('title'),
    summary: text('summary'),
    stepsToReproduce: lines('stepsToReproduce'),
    expected: text('expected'),
    actual: text('actual'),
    environment:
      environment === undefined
        ? defect.environment
        : environment.trim() === ''
          ? null
          : environment.trim(),
    screenshots: defect.screenshots.map((shot, i) => {
      const shows = edits[defectShotKey(i)];
      return shows === undefined ? shot : { ...shot, shows: shows.trim() };
    }),
    openQuestions: lines('openQuestions'),
  };
}

/** Default Jira issue type suggested when turning a feedback topic into a ticket. */
export const FEEDBACK_DEFAULT_JIRA_ISSUE_TYPE: Readonly<
  Record<FeedbackTopicType, FeedbackJiraIssueType>
> = {
  defect: 'Bug',
  feature: 'Story',
  unsure: 'Story',
};

const JIRA_KEY = /^[A-Z][A-Z0-9_]*-[1-9]\d*$/;

/** Whether `text` is a valid Jira key such as `PROJ-412`. */
export function isValidFeedbackJiraKey(text: string): boolean {
  return JIRA_KEY.test(text.trim().toUpperCase());
}

/** Normalizes a typed Jira key for submission. */
export function normalizeFeedbackJiraKey(text: string): string {
  return text.trim().toUpperCase();
}

/** First name of the topic author, for the `"{FirstName} said"` hint in the type picker. */
export function firstNameOf(name: string | null, actor: string): string {
  const source = (name ?? '').trim();
  if (source !== '') {
    const [first] = source.split(/\s+/);
    if (first !== undefined && first !== '') return first;
  }
  const local = actor.split('@')[0]?.trim() ?? '';
  if (local === '') return 'Stakeholder';
  const [part] = local.split(/[._-]+/);
  const word = part && part !== '' ? part : local;
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** Two-letter initials for compact author avatars. */
export function authorInitials(name: string | null, actor: string): string {
  const source = (name ?? '').trim() || actor.split('@')[0]?.trim() || '?';
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2)
    return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

/** Compact day and month ("12 Jan") for collapsed rows and meeting chips. */
export function shortFeedbackDate(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return '';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(parsed));
}

/** Presentation of a `looked` topic's outcome pill on the right edge of its row. */
export interface OutcomePillView {
  readonly label: string;
  readonly monoPrefix: string | null;
  readonly rest: string;
  readonly tone: 'done' | 'progress' | 'looked' | 'neutral';
  /** The leading mark: a check for closed outcomes, an eye for "looked at, still open", or none. */
  readonly icon: 'check' | 'eye' | null;
}

/** Whether a `looked` topic is closed: marked resolved, or its Jira issue is Done. */
export function isFeedbackOutcomeResolved(
  outcome: FeedbackOutcomeLike
): boolean {
  return (
    outcome.kind === 'resolved' ||
    (outcome.kind === 'jira' && outcome.jiraStatusDone)
  );
}

/** Computes the live outcome pill label and tone for a `looked` topic. */
export function outcomePillView(outcome: FeedbackOutcomeLike): OutcomePillView {
  switch (outcome.kind) {
    case 'jira': {
      const key = outcome.jiraKey ?? 'Jira';
      const status =
        outcome.jiraStatus ?? (outcome.jiraStatusDone ? 'Done' : 'In progress');
      return {
        label: `${key} · ${status}`,
        monoPrefix: key,
        rest: ` · ${status}`,
        tone: outcome.jiraStatusDone ? 'done' : 'progress',
        icon: outcome.jiraStatusDone ? 'check' : null,
      };
    }
    case 'resolved':
      return {
        label: 'Resolved',
        monoPrefix: null,
        rest: 'Resolved',
        tone: 'done',
        icon: 'check',
      };
    case 'looked_at':
      return {
        label: 'Looked at',
        monoPrefix: null,
        rest: 'Looked at',
        tone: 'looked',
        icon: 'eye',
      };
    case 'not_now':
      return {
        label: 'Not now',
        monoPrefix: null,
        rest: 'Not now',
        tone: 'neutral',
        icon: null,
      };
  }
}

/** Counts of `To look at`, `Looked at` and `All` topics inside one section. */
export interface SectionBucketCounts {
  readonly toLook: number;
  readonly looked: number;
  /** `looked` topics still open, and closed. */
  readonly open: number;
  readonly resolved: number;
  readonly all: number;
}

export function sectionBucketCounts(
  topics: readonly FeedbackTopicLike[],
  sectionId: string
): SectionBucketCounts {
  let toLook = 0;
  let looked = 0;
  let resolved = 0;
  for (const t of topics) {
    if (t.sectionId !== sectionId) continue;
    if (t.bucket === 'to_look') toLook += 1;
    else {
      looked += 1;
      if (t.outcome !== null && isFeedbackOutcomeResolved(t.outcome))
        resolved += 1;
    }
  }
  return {
    toLook,
    looked,
    open: looked - resolved,
    resolved,
    all: toLook + looked,
  };
}

/** Filter criteria for the main topic list. */
export interface FeedbackFilter {
  readonly sectionId: string;
  readonly bucket: FeedbackBucketFilter;
  readonly type: FeedbackTypeFilter;
  readonly label: FeedbackLabelFilter;
  /** Only for `looked` topics; defaults to `all`. */
  readonly state?: FeedbackStateFilter;
  readonly query: string;
  /** Label names by id, so the search text also matches a topic's label. */
  readonly labelNames?: ReadonlyMap<string, string>;
}

/** Filters topics for the selected section, bucket, type, label and search text, newest first. */
export function filterFeedbackTopics<T extends FeedbackTopicLike>(
  topics: readonly T[],
  filter: FeedbackFilter
): readonly T[] {
  const q = filter.query.trim().toLowerCase();
  return topics
    .filter((t) => {
      if (t.sectionId !== filter.sectionId) return false;
      if (filter.bucket !== 'all' && t.bucket !== filter.bucket) return false;
      if (filter.type !== 'all' && t.type !== filter.type) return false;
      if (filter.state === 'open' || filter.state === 'resolved') {
        if (t.bucket !== 'looked') return false;
        const resolved =
          t.outcome !== null && isFeedbackOutcomeResolved(t.outcome);
        if (resolved !== (filter.state === 'resolved')) return false;
      }
      if (filter.label === 'none' && t.labelId !== null) return false;
      if (
        filter.label !== 'all' &&
        filter.label !== 'none' &&
        t.labelId !== filter.label
      )
        return false;
      if (q !== '') {
        const haystack = [
          t.title,
          t.description,
          t.createdByName ?? '',
          t.createdBy,
          t.outcome?.jiraKey ?? '',
          t.labelId === null ? '' : (filter.labelNames?.get(t.labelId) ?? ''),
          ...t.meetings.map((m) => m.meetingTitle),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/** Splits sections into active and archived groups, ordered by `position` then creation date. */
export function splitFeedbackSections<S extends FeedbackSectionLike>(
  sections: readonly S[]
): { readonly active: readonly S[]; readonly archived: readonly S[] } {
  const ordered = [...sections].sort(
    (a, b) =>
      a.position - b.position ||
      Date.parse(a.createdAt) - Date.parse(b.createdAt)
  );
  return {
    active: ordered.filter((s) => s.archivedAt === null),
    archived: ordered.filter((s) => s.archivedAt !== null),
  };
}

/** One-line collapsed snippet of a description. */
export function feedbackSnippet(description: string): string {
  return description.replace(/\s+/g, ' ').trim();
}

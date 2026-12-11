/**
 * Meetings with stakeholders (the Meetings page): grouping meetings into now, next and past, the words for who raised a
 * topic and where it came from, which topics to suggest carrying over when a meeting ends, and what each note is (a
 * decision, an action with an owner and a due day, a question). Pure: no Angular, no clock (times come in as
 * parameters).
 */

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/** What the grouping reads of a meeting. */
export interface MeetingLike {
  readonly id: string;
  readonly status: 'planned' | 'in_progress' | 'ended' | 'cancelled';
  readonly startsAt: string;
}

/** What carry-over reads of a meeting: also its series. */
export interface SeriesMeetingLike extends MeetingLike {
  readonly seriesId: string | null;
}

/** Whether a meeting is over, ended or cancelled, and so read-only. */
export function isClosed(status: MeetingLike['status']): boolean {
  return status === 'ended' || status === 'cancelled';
}

/** What the topic helpers read of a topic. */
export interface TopicLike {
  readonly id: string;
  readonly status: 'open' | 'moved';
  readonly raisedBy: 'us' | 'them';
  readonly raisedByStakeholder: string | null;
  readonly origin: 'planned' | 'in_meeting';
  readonly priority?: boolean;
  readonly createdAt: string;
  readonly notes: readonly unknown[];
}

/**
 * The meetings of the left column: the ones running now, the planned ones soonest first, the ended and cancelled ones
 * latest first.
 */
export interface MeetingGroups<T extends MeetingLike> {
  readonly now: readonly T[];
  readonly next: readonly T[];
  readonly past: readonly T[];
}

const startOf = (m: MeetingLike): number => {
  const ms = Date.parse(m.startsAt);
  return Number.isNaN(ms) ? 0 : ms;
};

/** Splits meetings into now, next and past, each in the order the page lists them. */
export function groupMeetings<T extends MeetingLike>(
  meetings: readonly T[]
): MeetingGroups<T> {
  const byStart = (a: T, b: T) =>
    startOf(a) - startOf(b) || (a.id < b.id ? -1 : 1);
  return {
    now: meetings.filter((m) => m.status === 'in_progress').sort(byStart),
    next: meetings.filter((m) => m.status === 'planned').sort(byStart),
    past: meetings
      .filter((m) => isClosed(m.status))
      .sort((a, b) => byStart(b, a)),
  };
}

/**
 * The meeting to open when the page has none in its URL: the one running now, else the next planned one, else the
 * latest that ended or was cancelled; null when there is no meeting at all.
 */
export function defaultMeeting<T extends MeetingLike>(
  meetings: readonly T[]
): T | null {
  const groups = groupMeetings(meetings);
  return groups.now[0] ?? groups.next[0] ?? groups.past[0] ?? null;
}

/** The part of an e-mail before the `@`, with the `@` ("maria@"), so a tag stays short; the text itself otherwise. */
export function shortEmail(email: string): string {
  const at = email.indexOf('@');
  return at > 0 ? email.slice(0, at + 1) : email;
}

/**
 * Who wrote or edited something, for a byline: the person's name, or the shortened actor (`createdBy`, the q-number)
 * while the name is not known yet (`null`).
 */
export function authorLabel(actor: string, name: string | null): string {
  return name !== null && name.trim() !== '' ? name.trim() : shortEmail(actor);
}

/**
 * The names the pages show for the two sides of a meeting, from Team settings › Meetings. The API keeps `us` and `them`;
 * the pages never show those words.
 */
export interface MeetingLabels {
  /** Our side. */
  readonly us: string;
  /** The stakeholders' side. */
  readonly them: string;
}

/** The names before an admin saves any, as the API gives them then. */
export const DEFAULT_MEETING_LABELS: MeetingLabels = {
  us: 'Us',
  them: 'Stakeholders',
};

/**
 * A stakeholder, short enough for a tag: an e-mail as "maria@", a name with an e-mail ("Rui Costa <rui@acme.com>") as
 * the name, and a name as it is.
 */
export function stakeholderLabel(stakeholder: string): string {
  const named = /^([^<]*\S)\s*<[^>]*>$/.exec(stakeholder.trim());
  if (named?.[1] !== undefined) return named[1].trim();
  return /\s/.test(stakeholder.trim())
    ? stakeholder.trim()
    : shortEmail(stakeholder.trim());
}

/** Who raised a topic, for its tag: "Us", "Stakeholders", "Stakeholders · maria@" or "Stakeholders · Ana Silva". */
export function raisedByLabel(topic: TopicLike, labels: MeetingLabels): string {
  if (topic.raisedBy === 'us') return labels.us;
  return topic.raisedByStakeholder === null
    ? labels.them
    : `${labels.them} · ${stakeholderLabel(topic.raisedByStakeholder)}`;
}

/** A day as the page writes it: "Tue 13 Oct", in the browser's time zone; "—" for a date it cannot read. */
export function meetingDay(at: string): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return '—';
  return `${WEEKDAYS[date.getDay()] ?? ''} ${date.getDate()} ${MONTHS[date.getMonth()] ?? ''}`;
}

/** A time of day: "09:30", in the browser's time zone; "—" for a date it cannot read. */
export function meetingTime(at: string): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return '—';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** When a topic came up: "planned" before the meeting, "raised at 10:24" during it. */
export function topicWhen(topic: TopicLike): string {
  return topic.origin === 'planned'
    ? 'planned'
    : `raised at ${meetingTime(topic.createdAt)}`;
}

/**
 * The open topics to tick by default when a meeting ends: those with no notes, which most likely were not reached.
 * A person changes the choice before ending; moved topics are never offered.
 */
export function suggestedCarryOver(topics: readonly TopicLike[]): string[] {
  return topics
    .filter((t) => t.status === 'open' && t.notes.length === 0)
    .map((t) => t.id);
}

/** The open topics a person may carry over when the meeting ends, in their order. */
export function carryOverCandidates<T extends TopicLike>(
  topics: readonly T[]
): T[] {
  return topics.filter((t) => t.status === 'open');
}

/** The order of a meeting's topics with one moved `by` places (-1 up, +1 down); the same order when it cannot move. */
export function moveInOrder(
  ids: readonly string[],
  id: string,
  by: -1 | 1
): string[] {
  const from = ids.indexOf(id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= ids.length) return [...ids];
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

/** The order of a meeting's topics with `id` moved to the top (index 0); the same order when it is already first or absent. */
export function moveToTop(ids: readonly string[], id: string): string[] {
  const from = ids.indexOf(id);
  if (from <= 0) return [...ids];
  return [id, ...ids.slice(0, from), ...ids.slice(from + 1)];
}

/** A whole e-mail address, as the API tells one from a name. */
const EMAIL = /^[^\s@]+@[^\s@]+$/;

/**
 * A stakeholder as the API stores it (Python-parity note: ahoy-hosted's `stakeholderName`): a name ("Ana Silva",
 * inner spaces collapsed, its case kept) or an e-mail (lower-cased).
 */
export function stakeholderName(text: string): string {
  const value = text.trim().replace(/\s+/g, ' ');
  return EMAIL.test(value) ? value.toLowerCase() : value;
}

/** Stakeholders as the API stores them: each normalised, the empty ones and the repeats (ignoring case) dropped. */
export function normalizeStakeholders(names: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of names) {
    const name = stakeholderName(part);
    if (name !== '' && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      out.push(name);
    }
  }
  return out;
}

/** One part of a typed list: its words when every one is an e-mail ("a@x.com b@y.com"), else the part (a name). */
function spacedEmails(part: string): readonly string[] {
  const words = part.trim().split(/\s+/);
  return words.length > 1 && words.every((w) => EMAIL.test(w)) ? words : [part];
}

/**
 * The stakeholders in a typed list, in order: names or e-mails split on commas, semicolons and line breaks, and
 * e-mails also on spaces.
 */
export function parseStakeholders(text: string): string[] {
  return normalizeStakeholders(text.split(/[,;\n]+/).flatMap(spacedEmails));
}

/**
 * Whether topics carried over from `meeting` have somewhere to go, as ahoy-hosted's `nextPlannedMeeting` decides: a
 * later planned meeting of its series, or the series' cadence to plan one from.
 */
export function hasNextMeeting(
  meeting: SeriesMeetingLike,
  meetings: readonly SeriesMeetingLike[],
  cadenceDays: number | null
): boolean {
  if (meeting.seriesId === null) return false;
  if (cadenceDays !== null) return true;
  const after = Date.parse(meeting.startsAt);
  return meetings.some(
    (m) =>
      m.id !== meeting.id &&
      m.seriesId === meeting.seriesId &&
      m.status === 'planned' &&
      Date.parse(m.startsAt) > after
  );
}

/** When a meeting is planned: its start and, if it has one, its planned end. */
export interface MeetingSlot {
  readonly startsAt: string;
  readonly endsAt: string | null;
}

/**
 * When the next meeting of a series goes, from its last one: a cadence later (same time of day in the browser's time
 * zone), stepped on by the cadence until it starts after `now`, and as long as the last one was.
 */
export function nextSlot(
  last: MeetingSlot,
  cadenceDays: number,
  now: Date
): MeetingSlot {
  const step = Math.max(1, Math.round(cadenceDays));
  const start = new Date(last.startsAt);
  const length =
    last.endsAt === null ? null : Date.parse(last.endsAt) - start.getTime();
  do {
    start.setDate(start.getDate() + step);
  } while (start.getTime() <= now.getTime());
  return {
    startsAt: start.toISOString(),
    endsAt:
      length === null || !(length > 0)
        ? null
        : new Date(start.getTime() + length).toISOString(),
  };
}

/** A date as an `<input type="date">` takes it ("2026-10-22"), in the browser's time zone. */
export function dateInputValue(at: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

/**
 * The instant a meeting starts, from a date ("2026-10-22") and a time ("09:30") in the browser's time zone, as an ISO
 * timestamp; null when either cannot be read.
 */
export function startsAtFrom(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time))
    return null;
  const at = new Date(`${date}T${time}`);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}

/** What a note is (`MeetingNoteKind`): what was said, what was agreed, something to do next, or what is still open. */
export type NoteKind = 'note' | 'decision' | 'action' | 'question';

/** The word for each kind of note, as its tag and the composer's choice show it. */
export const NOTE_KIND_LABELS: Readonly<Record<NoteKind, string>> = {
  note: 'Note',
  decision: 'Decision',
  action: 'Action',
  question: 'Question',
};

/** A note's kind and, for an action, its owner and due day (`YYYY-MM-DD`). */
export interface NoteKindFields {
  readonly kind: NoteKind;
  readonly owner: string | null;
  readonly dueOn: string | null;
}

/** A change to a note's kind and action fields: absent keeps the current value, null clears it. */
export interface NoteKindChange {
  readonly kind?: NoteKind;
  readonly owner?: string | null;
  readonly dueOn?: string | null;
}

/**
 * A note's kind and action fields after `change`, or the reason it is refused, as the API decides it: only an action
 * has an owner or a due day, so naming either for another kind is refused, and a note that stops being an action loses
 * them. An owner is trimmed; a blank one is none.
 */
export function noteKindFields(
  current: NoteKindFields,
  change: NoteKindChange
): NoteKindFields | string {
  const kind = change.kind ?? current.kind;
  const owner =
    change.owner === undefined ? undefined : change.owner?.trim() || null;
  if (kind !== 'action') {
    if (owner || change.dueOn)
      return 'owner and dueOn are only for a note of kind action';
    return { kind, owner: null, dueOn: null };
  }
  const wasAction = current.kind === 'action';
  return {
    kind,
    owner: owner !== undefined ? owner : wasAction ? current.owner : null,
    dueOn:
      change.dueOn !== undefined
        ? change.dueOn
        : wasAction
          ? current.dueOn
          : null,
  };
}

/** How often an open meeting in progress is read again, so notes others take show up without a refresh. */
export const LIVE_POLL_MS = 5000;

/**
 * How long a meeting (or its drafts) read for the page stays fresh enough that asking for it again reads nothing: the
 * page asks once more when the address changes from `/meetings` to `/meetings/:id` for the meeting on screen. Opened
 * again later, it is read again, so what others changed meanwhile shows.
 */
export const REOPEN_FRESH_MS = 10_000;

const SHORTCUTS: Readonly<Record<string, NoteKind>> = {
  n: 'note',
  d: 'decision',
  a: 'action',
  q: 'question',
};

/**
 * A typed note that starts with a shortcut (`/d`, `/a`, `/q`, `/n`, then a space) as its kind and the rest of the text;
 * null when it does not start with one, so the kind chosen on screen stands.
 */
export function noteShortcut(
  typed: string
): { readonly kind: NoteKind; readonly text: string } | null {
  const [, letter, rest] =
    /^\/([ndaq])\s+([\s\S]*)$/i.exec(typed.trimStart()) ?? [];
  const kind =
    letter === undefined ? undefined : SHORTCUTS[letter.toLowerCase()];
  return kind === undefined || rest === undefined
    ? null
    : { kind, text: rest.trim() };
}

/**
 * When an action is due, from the day it is due and today (both `YYYY-MM-DD`, in the browser's time zone): "due Fri
 * 30 Oct", "due today" or "overdue since Fri 30 Oct"; null for no due day.
 */
export function dueLabel(
  dueOn: string | null,
  today: string
): { readonly text: string; readonly overdue: boolean } | null {
  if (dueOn === null) return null;
  const day = meetingDay(`${dueOn}T12:00:00`);
  if (dueOn === today) return { text: 'due today', overdue: false };
  return dueOn < today
    ? { text: `overdue since ${day}`, overdue: true }
    : { text: `due ${day}`, overdue: false };
}

/**
 * What the Confluence export reads of a note; a note without a kind is a plain note, and one with `answerTo` answers
 * the question with that `id`.
 */
export interface NoteDoc {
  readonly id?: string;
  readonly answerTo?: string | null;
  readonly text: string;
  readonly kind?: NoteKind;
  readonly owner?: string | null;
  readonly dueOn?: string | null;
  readonly doneAt?: string | null;
  readonly images?: readonly unknown[];
  readonly createdBy: string;
  readonly createdByName: string | null;
  readonly createdAt: string;
}

/** What the Confluence export reads of a topic. */
export interface TopicDoc extends TopicLike {
  readonly title: string;
  readonly notes: readonly NoteDoc[];
  readonly movedTo: { readonly meetingStartsAt: string } | null;
}

/** What the Confluence export reads of an open question; `from` names where it was asked when not in this meeting. */
export interface OpenQuestionDoc {
  readonly text: string;
  readonly from: {
    readonly topicTitle: string;
    readonly meetingStartsAt: string;
  } | null;
}

/** What the Confluence export reads of a meeting. */
export interface MeetingDoc extends MeetingLike {
  readonly title: string;
  readonly seriesName: string | null;
  readonly endsAt: string | null;
  readonly stakeholders: readonly string[];
  readonly topics: readonly TopicDoc[];
}

const STATUS_NAMES = {
  planned: 'Planned',
  in_progress: 'In progress',
  ended: 'Ended',
  cancelled: 'Cancelled',
} as const;

/** Escapes what Confluence wiki markup would read as formatting; line breaks become `\\`. */
function wiki(text: string): string {
  return text
    .trim()
    .replace(/[{}[\]|*_^~!+?#-]/g, (c) => `\\${c}`)
    .replace(/\s*\r?\n\s*/g, ' \\\\ ');
}

/** The most characters of a Confluence page's title. */
export const MAX_CONFLUENCE_TITLE_CHARS = 255;

/** A meeting's Confluence page title by default: its title and day, "Sprint review · Tue 13 Oct 2026". */
export function confluencePageTitle(meeting: {
  readonly title: string;
  readonly startsAt: string;
}): string {
  const date = new Date(meeting.startsAt);
  const day = Number.isNaN(date.getTime())
    ? ''
    : ` · ${meetingDay(meeting.startsAt)} ${date.getFullYear()}`;
  return `${meeting.title.trim()}${day}`.slice(0, MAX_CONFLUENCE_TITLE_CHARS);
}

/**
 * Where a Confluence page sits, for telling pages of the same title apart: its space, then the pages above it,
 * "Project space › Meetings". The space's home page, named like the space, is not said twice.
 */
export function confluencePagePath(page: {
  readonly spaceKey: string;
  readonly spaceName: string | null;
  readonly ancestors: readonly string[];
}): string {
  const space = page.spaceName ?? page.spaceKey;
  const above =
    page.ancestors[0] === space ? page.ancestors.slice(1) : page.ancestors;
  return [space, ...above].join(' › ');
}

/** Why a typed Confluence page title would be refused, or null when the API should take it. */
export function confluenceTitleProblem(typed: string): string | null {
  const title = typed.trim();
  if (title === '') return 'Give the page a title.';
  if (title.length > MAX_CONFLUENCE_TITLE_CHARS)
    return `A title has at most ${MAX_CONFLUENCE_TITLE_CHARS} characters.`;
  if (/\p{Cc}/u.test(title)) return 'A title is one line.';
  return null;
}

/**
 * A meeting as Confluence wiki markup (Insert → Markup → Confluence Wiki in the editor): its title, when, who, the open
 * questions of its series, and each topic with who raised it, where it went and its notes, a question's answers under it
 * (a note's images are counted, not copied). Text from people is escaped, so it never formats.
 */
export function meetingToConfluence(
  meeting: MeetingDoc,
  openQuestions: readonly OpenQuestionDoc[] = [],
  labels: MeetingLabels = DEFAULT_MEETING_LABELS
): string {
  const end = meeting.endsAt === null ? '' : `–${meetingTime(meeting.endsAt)}`;
  const lines = [
    `h1. ${wiki(meeting.title)}`,
    `*When:* ${meetingDay(meeting.startsAt)} · ${meetingTime(meeting.startsAt)}${end}`,
    `*Status:* ${STATUS_NAMES[meeting.status]}`,
  ];
  if (meeting.seriesName !== null)
    lines.push(`*Series:* ${wiki(meeting.seriesName)}`);
  if (meeting.stakeholders.length > 0)
    lines.push(`*With:* ${meeting.stakeholders.map(wiki).join(', ')}`);
  const { decisions, actions } = decisionsAndActions(meeting);
  if (decisions.length > 0)
    lines.push(
      '',
      'h2. Decisions',
      ...decisions.map((n) => `* ${wiki(n.text)}`)
    );
  if (actions.length > 0)
    lines.push(
      '',
      'h2. Actions',
      ...actions.map((n) => `* ${wiki(n.text)}${actionSuffix(n)}`)
    );
  if (openQuestions.length > 0)
    lines.push(
      '',
      'h2. Open questions',
      ...openQuestions.map(
        (q) =>
          `* ${wiki(q.text)}${q.from === null ? '' : ` _(${wiki(q.from.topicTitle)}, ${meetingDay(q.from.meetingStartsAt)})_`}`
      )
    );
  lines.push('', 'h2. Topics');
  if (meeting.topics.length === 0) lines.push('_No topics._');
  meeting.topics.forEach((topic, index) => {
    const priority = topic.priority === true ? 'Priority · ' : '';
    const moved =
      topic.movedTo === null
        ? ''
        : ` · moved to ${meetingDay(topic.movedTo.meetingStartsAt)}`;
    lines.push(
      '',
      `h3. ${index + 1}. ${wiki(topic.title)}`,
      `_${priority}${wiki(raisedByLabel(topic, labels))} · ${topicWhen(topic)}${moved}_`
    );
    const { notes, answers } = threadNotes(topic.notes);
    for (const note of notes) {
      lines.push(`* ${noteLine(note)}`);
      if (note.id !== undefined)
        for (const a of answers.get(note.id) ?? [])
          lines.push(`** ${noteLine(a)}`);
    }
  });
  return `${lines.join('\n')}\n`;
}

/** A note's text with its kind, action details, images and who wrote it when. */
function noteLine(note: NoteDoc): string {
  return `${notePrefix(note)}${wiki(note.text)}${actionSuffix(note)}${imagesSuffix(note)} _(${wiki(authorLabel(note.createdBy, note.createdByName))}, ${meetingTime(note.createdAt)})_`;
}

/**
 * A topic's notes in order without the answers, and each question's answers, oldest first; an answer whose question is
 * not among the notes stays with them.
 */
export function threadNotes<N extends NoteDoc>(
  notes: readonly N[]
): { readonly notes: N[]; readonly answers: ReadonlyMap<string, N[]> } {
  const ids = new Set(notes.flatMap((n) => (n.id === undefined ? [] : [n.id])));
  const answers = new Map<string, N[]>();
  const top: N[] = [];
  for (const n of notes) {
    const to = n.answerTo ?? null;
    if (to !== null && ids.has(to))
      answers.set(to, [...(answers.get(to) ?? []), n]);
    else top.push(n);
  }
  return { notes: top, answers };
}

/** " (2 images)" after a note with images: the export has no room for them, so it says they are on the page. */
function imagesSuffix(note: NoteDoc): string {
  const n = note.images?.length ?? 0;
  return n === 0 ? '' : ` (${n === 1 ? '1 image' : `${n} images`})`;
}

/** "*Decision:* " before a decision, action or question ("*Question (answered):* " once answered); nothing before a plain note. */
function notePrefix(note: NoteDoc): string {
  const kind = note.kind ?? 'note';
  if (kind === 'question' && note.doneAt)
    return `*${NOTE_KIND_LABELS[kind]} (answered):* `;
  return kind === 'note' ? '' : `*${NOTE_KIND_LABELS[kind]}:* `;
}

/** " — Ana, due Fri 30 Oct, done" after an action: whatever of its owner, due day and done mark it has. */
function actionSuffix(note: NoteDoc): string {
  if (note.kind !== 'action') return '';
  const parts = [
    ...(note.owner ? [wiki(note.owner)] : []),
    ...(note.dueOn ? [`due ${meetingDay(`${note.dueOn}T12:00:00`)}`] : []),
    ...(note.doneAt ? ['done'] : []),
  ];
  return parts.length === 0 ? '' : ` — ${parts.join(', ')}`;
}

/**
 * The decisions and the actions of a meeting, in topic order, for the summary above its topics: what a person who
 * missed the meeting reads first.
 */
export function decisionsAndActions<N extends NoteDoc>(meeting: {
  readonly topics: readonly { readonly notes: readonly N[] }[];
}): { readonly decisions: N[]; readonly actions: N[] } {
  const notes = meeting.topics.flatMap((t) => t.notes);
  return {
    decisions: notes.filter((n) => n.kind === 'decision'),
    actions: notes.filter((n) => n.kind === 'action'),
  };
}

/** The formats a note's image can have, as the API recognises them from the bytes (no SVG). */
export type NoteImageType =
  'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';

/** The largest image a note takes: 5 MiB. */
export const MAX_NOTE_IMAGE_BYTES = 5 * 1024 * 1024;

/** The most images one note shows. */
export const MAX_IMAGES_PER_NOTE = 10;

const startsWith = (
  bytes: Uint8Array,
  prefix: readonly number[],
  at = 0
): boolean =>
  bytes.length >= at + prefix.length &&
  prefix.every((b, i) => bytes[at + i] === b);

/**
 * The format of an image from its first bytes, as the API reads it (Python-parity note: ahoy-hosted's
 * `sniffImageType`); null when it is not a PNG, JPEG, WebP or GIF.
 */
export function sniffImageType(bytes: Uint8Array): NoteImageType | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return 'image/png';
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (
    startsWith(bytes, [0x47, 0x49, 0x46, 0x38]) &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  )
    return 'image/gif';
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  )
    return 'image/webp';
  return null;
}

/**
 * Why a file chosen, pasted or dropped cannot be a note's image, before it is sent: its declared type and size (the API
 * checks the bytes again); null when it can be sent.
 */
export function imageFileRefusal(file: {
  readonly type: string;
  readonly size: number;
}): string | null {
  if (
    !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)
  )
    return 'Only PNG, JPEG, WebP and GIF images can be added.';
  if (file.size === 0) return 'The image is empty.';
  if (file.size > MAX_NOTE_IMAGE_BYTES) return 'The image is larger than 5 MB.';
  return null;
}

/**
 * The files a note can take, in order, up to `room` more images, and why the first one left out cannot be added; the
 * refusal is null when every file was taken.
 */
export function acceptImages<
  F extends { readonly type: string; readonly size: number },
>(
  files: readonly F[],
  room: number
): { readonly images: readonly F[]; readonly refusal: string | null } {
  const images: F[] = [];
  let refusal: string | null = null;
  for (const file of files) {
    const why =
      imageFileRefusal(file) ??
      (images.length >= room
        ? `A note takes at most ${MAX_IMAGES_PER_NOTE} images.`
        : null);
    if (why === null) images.push(file);
    else refusal ??= why;
  }
  return { images, refusal };
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** A labelled run of meetings in the left column, in the order it lists them. */
export interface MeetingSection<T> {
  /** Tells sections apart where labels can repeat (two series of one name). */
  readonly key: string;
  readonly label: string;
  readonly meetings: readonly T[];
}

/** Midnight at the start of the Monday of `at`'s week, in the browser's time zone. */
function weekStart(at: Date): Date {
  const start = new Date(at.getFullYear(), at.getMonth(), at.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

/**
 * The planned meetings soonest first, by week from `now` (weeks start on Monday): "Earlier" for one whose day has
 * passed but was never held, then "This week", "Next week" and "Week of 16 Nov".
 */
export function upcomingByWeek<T extends MeetingLike>(
  meetings: readonly T[],
  now: Date
): MeetingSection<T>[] {
  const thisWeek = weekStart(now).getTime();
  const sections: { key: string; label: string; meetings: T[] }[] = [];
  for (const meeting of groupMeetings(meetings).next) {
    const at = new Date(meeting.startsAt);
    const week = weekStart(at);
    const weeks = Math.round((week.getTime() - thisWeek) / (7 * 86_400_000));
    const label =
      Number.isNaN(at.getTime()) || weeks < 0
        ? 'Earlier'
        : weeks === 0
          ? 'This week'
          : weeks === 1
            ? 'Next week'
            : `Week of ${week.getDate()} ${MONTHS[week.getMonth()] ?? ''}`;
    const last = sections.at(-1);
    if (last?.label === label) last.meetings.push(meeting);
    else sections.push({ key: label, label, meetings: [meeting] });
  }
  return sections;
}

/** The ended and cancelled meetings latest first, by month ("October 2026"). */
export function pastByMonth<T extends MeetingLike>(
  meetings: readonly T[]
): MeetingSection<T>[] {
  const sections: { key: string; label: string; meetings: T[] }[] = [];
  for (const meeting of groupMeetings(meetings).past) {
    const at = new Date(meeting.startsAt);
    const label = Number.isNaN(at.getTime())
      ? 'Unknown date'
      : `${MONTH_NAMES[at.getMonth()] ?? ''} ${at.getFullYear()}`;
    const last = sections.at(-1);
    if (last?.label === label) last.meetings.push(meeting);
    else sections.push({ key: label, label, meetings: [meeting] });
  }
  return sections;
}

/** What the series view reads of a meeting: its series, by id and name. */
export interface NamedSeriesMeetingLike extends SeriesMeetingLike {
  readonly seriesName: string | null;
}

/**
 * The meetings by series, series by name, then the one-off meetings: within each, the running and planned ones soonest
 * first, then the ended and cancelled ones latest first.
 */
export function bySeries<T extends NamedSeriesMeetingLike>(
  meetings: readonly T[]
): MeetingSection<T>[] {
  const groups = new Map<
    string,
    { key: string; label: string; meetings: T[] }
  >();
  for (const meeting of meetings) {
    const key = meeting.seriesId ?? '';
    const label =
      meeting.seriesId === null
        ? 'One-off meetings'
        : (meeting.seriesName ?? 'Series');
    const group = groups.get(key) ?? {
      key: meeting.seriesId ?? 'one-off',
      label,
      meetings: [],
    };
    group.meetings.push(meeting);
    groups.set(key, group);
  }
  const order = (group: { meetings: T[] }) => {
    const g = groupMeetings(group.meetings);
    return [...g.now, ...g.next, ...g.past];
  };
  const oneOff = groups.get('');
  const named = [...groups.entries()]
    .filter(([key]) => key !== '')
    .map(([, group]) => group)
    .sort((a, b) => a.label.localeCompare(b.label));
  return [...named, ...(oneOff === undefined ? [] : [oneOff])].map((group) => ({
    key: group.key,
    label: group.label,
    meetings: order(group),
  }));
}

/** A meeting a topic can move to, and whether it is the series' next one (the one a plain move takes). */
export interface MoveTarget<T> {
  readonly meeting: T;
  readonly nextOfSeries: boolean;
}

/**
 * The meetings a topic of `from` can move to: every other meeting running or planned, of any series or none. The
 * series' next planned meeting (the one Move to next takes) comes first, then the running ones, then the planned ones
 * soonest first.
 */
export function moveTargets<T extends SeriesMeetingLike>(
  from: SeriesMeetingLike,
  meetings: readonly T[]
): MoveTarget<T>[] {
  const groups = groupMeetings(meetings.filter((m) => m.id !== from.id));
  const after = Date.parse(from.startsAt);
  const next =
    from.seriesId === null
      ? undefined
      : groups.next.find(
          (m) => m.seriesId === from.seriesId && Date.parse(m.startsAt) > after
        );
  return [
    ...(next === undefined ? [] : [{ meeting: next, nextOfSeries: true }]),
    ...[...groups.now, ...groups.next]
      .filter((m) => m !== next)
      .map((meeting) => ({ meeting, nextOfSeries: false })),
  ];
}

/** The meetings just before and after `meeting` in its series, by start; null at either end or for a one-off. */
export function seriesNeighbours<T extends SeriesMeetingLike>(
  meeting: SeriesMeetingLike,
  meetings: readonly T[]
): { readonly previous: T | null; readonly next: T | null } {
  if (meeting.seriesId === null) return { previous: null, next: null };
  const inSeries = meetings
    .filter((m) => m.seriesId === meeting.seriesId)
    .sort(
      (a, b) =>
        startOf(a) - startOf(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    );
  const at = inSeries.findIndex((m) => m.id === meeting.id);
  if (at < 0) return { previous: null, next: null };
  return { previous: inSeries[at - 1] ?? null, next: inSeries[at + 1] ?? null };
}

/** How a meeting repeats, as the New meeting and Edit dialogs offer it: not, weekly, every two weeks, or every N days. */
export const REPEAT_CHOICES = ['none', 'week', 'two-weeks', 'other'] as const;
export type RepeatChoice = (typeof REPEAT_CHOICES)[number];

/** The labels of the repeat choices. */
export const REPEAT_LABELS: Readonly<Record<RepeatChoice, string>> = {
  none: 'Does not repeat',
  week: 'Every week',
  'two-weeks': 'Every 2 weeks',
  other: 'Other…',
};

/** The choice that shows a cadence: none, 7, 14, or other for any other number of days. */
export function repeatChoiceOf(cadenceDays: number | null): RepeatChoice {
  if (cadenceDays === null) return 'none';
  if (cadenceDays === 7) return 'week';
  if (cadenceDays === 14) return 'two-weeks';
  return 'other';
}

/**
 * The cadence a choice means, in days (null for none); with `other`, the typed number of days, which must be a whole
 * number from 1 to 366; undefined when it is not.
 */
export function cadenceOf(
  choice: RepeatChoice,
  otherDays: string
): number | null | undefined {
  switch (choice) {
    case 'none':
      return null;
    case 'week':
      return 7;
    case 'two-weeks':
      return 14;
    case 'other': {
      const text = otherDays.trim();
      if (!/^\d{1,3}$/.test(text)) return undefined;
      const days = Number(text);
      return days >= 1 && days <= 366 ? days : undefined;
    }
  }
}

/** "every week", "every 2 weeks", "every day", "every 10 days": a cadence in words, lower case. */
export function cadenceWords(cadenceDays: number): string {
  if (cadenceDays === 1) return 'every day';
  if (cadenceDays === 7) return 'every week';
  if (cadenceDays % 7 === 0) return `every ${cadenceDays / 7} weeks`;
  return `every ${cadenceDays} days`;
}

/** The short tag for a session of a series that repeats: "weekly", "every 2 weeks", "every 10 days". */
export function repeatTag(cadenceDays: number): string {
  return cadenceDays === 7 ? 'weekly' : cadenceWords(cadenceDays);
}

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/**
 * A series' rhythm in words, in the browser's time zone: "Every Thursday, 10:00–11:00" for a weekly one, "Every 2 weeks,
 * Tue 14:00" or "Every 10 days, 09:30" otherwise; "No fixed rhythm" without a cadence. The time comes from the
 * session the rhythm counts from, when there is one.
 */
export function rhythmLabel(
  cadenceDays: number | null,
  startsAt: string | null,
  endsAt: string | null = null
): string {
  if (cadenceDays === null) return 'No fixed rhythm';
  const at = startsAt === null ? null : new Date(startsAt);
  if (startsAt === null || at === null || Number.isNaN(at.getTime())) {
    const words = cadenceWords(cadenceDays);
    return words.charAt(0).toUpperCase() + words.slice(1);
  }
  const time =
    endsAt === null
      ? meetingTime(startsAt)
      : `${meetingTime(startsAt)}–${meetingTime(endsAt)}`;
  if (cadenceDays === 7)
    return `Every ${WEEKDAY_NAMES[at.getDay()] ?? ''}, ${time}`;
  if (cadenceDays % 7 === 0)
    return `Every ${cadenceDays / 7} weeks, ${WEEKDAYS[at.getDay()] ?? ''} ${time}`;
  const words = cadenceWords(cadenceDays);
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}, ${time}`;
}

/**
 * The first `count` sessions of a rhythm that starts at `startsAt` (that one included), every `cadenceDays`, at the
 * same time of day in the browser's time zone, as ISO timestamps.
 */
export function sessionStarts(
  startsAt: string,
  cadenceDays: number,
  count: number
): string[] {
  const start = new Date(startsAt);
  if (Number.isNaN(start.getTime())) return [];
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const at = new Date(start);
    at.setDate(at.getDate() + i * cadenceDays);
    out.push(at.toISOString());
  }
  return out;
}

/**
 * The next session of a rhythm that counts from `startsAt`/`endsAt` every `cadenceDays`: the first step that starts
 * after `after`, at the same time of day in the browser's time zone and as long as the anchor; undefined when the
 * anchor cannot be read.
 */
export function nextSessionAfter(
  startsAt: string,
  endsAt: string | null,
  cadenceDays: number,
  after: Date
): { startsAt: string; endsAt: string | null } | undefined {
  const anchor = new Date(startsAt);
  if (Number.isNaN(anchor.getTime()) || cadenceDays < 1) return undefined;
  const length = endsAt === null ? null : Date.parse(endsAt) - anchor.getTime();
  const at = new Date(anchor);
  do at.setDate(at.getDate() + cadenceDays);
  while (at.getTime() <= after.getTime());
  return {
    startsAt: at.toISOString(),
    endsAt:
      length === null || Number.isNaN(length)
        ? null
        : new Date(at.getTime() + length).toISOString(),
  };
}

/**
 * The instant a meeting ends, from its day, start and end time ("11:00"), read as `startsAtFrom` reads them: null when
 * no end time is given, undefined when it cannot be read or is not after the start.
 */
export function endsAtFrom(
  date: string,
  startTime: string,
  endTime: string
): string | null | undefined {
  if (endTime.trim() === '') return null;
  const start = startsAtFrom(date, startTime);
  const end = startsAtFrom(date, endTime);
  if (start === null || end === null) return undefined;
  return Date.parse(end) > Date.parse(start) ? end : undefined;
}

/** A time as an `<input type="time">` takes it ("09:30"), in the browser's time zone. */
export function timeInputValue(at: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

/** The browser's IANA time zone ("Europe/Lisbon"), or null when it cannot tell; passed in, since `domain` reads no env. */
export function timeZoneOf(resolved: string | undefined): string | null {
  return resolved !== undefined && /^[A-Za-z0-9_+/-]{1,64}$/.test(resolved)
    ? resolved
    : null;
}

/** What the series view reads of a series. */
export interface SeriesLike {
  readonly id: string;
  readonly name: string;
  readonly cadenceDays: number | null;
  readonly startsAt: string | null;
  readonly endsAt: string | null;
}

/** One series in the series view and on its page: its rhythm, its sessions, and the one running or planned next. */
export interface SeriesOverview<
  S extends SeriesLike,
  T extends SeriesMeetingLike,
> {
  readonly series: S;
  /** "Every Thursday, 10:00–11:00", or "No fixed rhythm". */
  readonly rhythm: string;
  /** The session running now, else the soonest planned one; null when nothing is planned. */
  readonly next: T | null;
  /** Every session, the running and planned ones soonest first, then the closed ones latest first. */
  readonly sessions: readonly T[];
  /** How many sessions took place or will: every one but the cancelled. */
  readonly held: number;
}

/** Each series with its sessions, by name (ignoring case). */
export function seriesOverviews<
  S extends SeriesLike,
  T extends SeriesMeetingLike,
>(series: readonly S[], meetings: readonly T[]): SeriesOverview<S, T>[] {
  return [...series]
    .sort(
      (a, b) =>
        a.name.toLowerCase().localeCompare(b.name.toLowerCase()) ||
        (a.id < b.id ? -1 : 1)
    )
    .map((s) => {
      const groups = groupMeetings(meetings.filter((m) => m.seriesId === s.id));
      const sessions = [...groups.now, ...groups.next, ...groups.past];
      return {
        series: s,
        rhythm: rhythmLabel(s.cadenceDays, s.startsAt, s.endsAt),
        next: groups.now[0] ?? groups.next[0] ?? null,
        sessions,
        held: sessions.filter((m) => m.status !== 'cancelled').length,
      };
    });
}

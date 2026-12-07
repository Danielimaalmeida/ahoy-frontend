/**
 * Deploys to slots in words (`ahoy-hosted` design §4 "Deploys"): how a slot stands for a story in the Deploy menu, what
 * a lease's state says, which commit a slot runs, and the Slots block's inputs and repository keys as a person types
 * them. Pure: times come in as values and are shown in the browser's time zone.
 */

/** Where a lease is, as the API names it: the first three hold the slot. */
export type LeaseState =
  'queued' | 'deploying' | 'ready' | 'failed' | 'released';

/** How a slot stands for a story, as the API sends it. */
export interface StandingWords {
  readonly kind: 'free' | 'this_story' | 'other_story' | 'unusable';
  readonly storyKey: string | null;
  readonly state: LeaseState | null;
  readonly endsAt: string | null;
  readonly reason: string | null;
}

/** A lease's states that hold its slot. */
export const HOLDING_STATES = [
  'queued',
  'deploying',
  'ready',
] as const satisfies readonly LeaseState[];

/** Whether a lease in `state` holds its slot. */
export function holdsSlot(state: LeaseState): boolean {
  return (HOLDING_STATES as readonly LeaseState[]).includes(state);
}

/** "11:40", in the browser's time zone; "—" for a time that cannot be read. */
export function clockTime(at: string | Date): string {
  const date = at instanceof Date ? at : new Date(at);
  if (Number.isNaN(date.getTime())) return '—';
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/** What a lease's state says, in words. */
export function leaseStateLabel(state: LeaseState): string {
  switch (state) {
    case 'queued':
      return 'Queued';
    case 'deploying':
      return 'Deploying';
    case 'ready':
      return 'Ready';
    case 'failed':
      return 'Failed';
    case 'released':
      return 'Released';
  }
}

/** A holding lease's state with its end: "ready until 11:40", or "deploying". */
function heldText(state: LeaseState | null, endsAt: string | null): string {
  const word = state === null ? 'held' : leaseStateLabel(state).toLowerCase();
  return endsAt === null ? word : `${word} until ${clockTime(endsAt)}`;
}

/** How the Deploy menu describes a slot: "Free", "This story · ready until 11:52", "PROJ-118 until 11:40". */
export function standingText(standing: StandingWords): string {
  switch (standing.kind) {
    case 'free':
      return 'Free';
    case 'this_story':
      return `This story · ${heldText(standing.state, standing.endsAt)}`;
    case 'other_story': {
      const who = standing.storyKey ?? 'Another story';
      return standing.endsAt === null
        ? `${who} · ${heldText(standing.state, null)}`
        : `${who} until ${clockTime(standing.endsAt)}`;
    }
    case 'unusable':
      return `Cannot be used: ${standing.reason ?? 'no reason given'}`;
  }
}

/** Whether a slot can be chosen in the Deploy menu: free, or the story's own (deployed again). */
export function standingChoosable(standing: StandingWords): boolean {
  return standing.kind === 'free' || standing.kind === 'this_story';
}

/** The short form of a commit: its first 7 characters. */
export function shortCommit(commit: string | null): string {
  return commit === null ? '—' : commit.slice(0, 7);
}

/** How many whole minutes have passed from `from` to `now`, never below 0. */
export function minutesSince(from: string, now: Date): number {
  const ms = now.getTime() - new Date(from).getTime();
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 60_000)) : 0;
}

/** How many whole minutes the deploy may take in all, from its dispatch to its deadline; null when unknown. */
export function deployWindowMinutes(
  dispatchedAt: string | null,
  deadline: string | null
): number | null {
  if (dispatchedAt === null || deadline === null) return null;
  const ms = new Date(deadline).getTime() - new Date(dispatchedAt).getTime();
  return Number.isFinite(ms) && ms > 0 ? Math.round(ms / 60_000) : null;
}

/** A repository key, as the API takes one (`fio-backend`): letters, digits, `.`, `-` and `_`, at most 100. */
const REPOSITORY_KEY = /^[A-Za-z\d][\w.-]{0,99}$/;
/** A slot key, as the API takes one (`slot-2`): letters, digits, `.`, `-` and `_`, at most 63. */
const SLOT_KEY = /^[A-Za-z\d][\w.-]{0,62}$/;
/** The most check URLs a slot has. */
export const MAX_CHECK_URLS = 10;

/** Whether `key` is a slot key the API takes. */
export function isSlotKey(key: string): boolean {
  return SLOT_KEY.test(key);
}

/** One line a person typed for a map: `key=value`. */
export interface MapLine {
  readonly key: string;
  readonly value: string;
}

/** What reading a map a person typed found: the map, or the first line it could not read. */
export type MapRead =
  | { readonly ok: true; readonly map: Readonly<Record<string, string>> }
  | { readonly ok: false; readonly error: string };

/**
 * Reads check URLs, one `repository-key=https://…` per line (blank lines skipped): each key once, each URL an https
 * URL, at most {@link MAX_CHECK_URLS}. The hosts are the API's to check.
 */
export function readCheckUrls(typed: string): MapRead {
  const map: Record<string, string> = {};
  const lines = typed.split('\n').map((l) => l.trim());
  for (const [i, line] of lines.entries()) {
    if (line === '') continue;
    const at = line.indexOf('=');
    const key = at < 0 ? line : line.slice(0, at).trim();
    const value = at < 0 ? '' : line.slice(at + 1).trim();
    if (!REPOSITORY_KEY.test(key))
      return {
        ok: false,
        error: `Line ${i + 1}: "${key}" is not a repository key.`,
      };
    if (Object.hasOwn(map, key))
      return { ok: false, error: `Line ${i + 1}: ${key} is there twice.` };
    if (!isHttpsUrl(value))
      return {
        ok: false,
        error: `Line ${i + 1}: the URL of ${key} must start with https://.`,
      };
    map[key] = value;
  }
  if (Object.keys(map).length > MAX_CHECK_URLS)
    return { ok: false, error: `At most ${MAX_CHECK_URLS} check URLs.` };
  return { ok: true, map };
}

/**
 * Reads repository keys, one `owner/name=key` per line (blank lines skipped): the key a repository has in the versions
 * input when it differs from its name.
 */
export function readRepositoryKeys(typed: string): MapRead {
  const map: Record<string, string> = {};
  const lines = typed.split('\n').map((l) => l.trim());
  for (const [i, line] of lines.entries()) {
    if (line === '') continue;
    const at = line.indexOf('=');
    const repository = at < 0 ? line : line.slice(0, at).trim();
    const key = at < 0 ? '' : line.slice(at + 1).trim();
    if (!repository.includes('/'))
      return {
        ok: false,
        error: `Line ${i + 1}: name the repository as owner/name.`,
      };
    if (!REPOSITORY_KEY.test(key))
      return {
        ok: false,
        error: `Line ${i + 1}: "${key}" is not a repository key.`,
      };
    map[repository] = key;
  }
  return { ok: true, map };
}

/** A map as a person edits it: one `key=value` per line, by key. */
export function mapText(map: Readonly<Record<string, string>>): string {
  return Object.keys(map)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((key) => `${key}=${map[key] ?? ''}`)
    .join('\n');
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** A daily end time, as the API takes one: "19:00". */
const DAILY_END = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Whether `time` is a daily end time the API takes (HH:MM, 24 hours). */
export function isDailyEndTime(time: string): boolean {
  return DAILY_END.test(time);
}

/** The person looking, as far as the lease rules need: their actor and whether they are an admin. */
export interface LeaseViewer {
  readonly actor: string;
  readonly admin: boolean;
}

/**
 * Whether `viewer` may release or extend a lease (`ahoy-hosted` design §4): who asked for it, the story's owner or an
 * admin. True while the viewer is not known yet, so that the API, which checks again, decides.
 */
export function mayChangeLease(
  requestedBy: string,
  owner: string | null,
  viewer: LeaseViewer | null
): boolean {
  if (viewer === null) return true;
  return viewer.admin || viewer.actor === requestedBy || viewer.actor === owner;
}

import { clockTime } from './slot-deploys';
import { absoluteDay } from './time';

/**
 * A browser run (a defect reproduction, `ahoy-hosted` design §5, or an acceptance evaluation, §4) in words: whether it
 * is under way, the screenshots and recordings it kept and what reading one gives, and what the browser reported.
 * Pure: the bytes are read by `core`.
 */

/** Whether a browser run is queued or running: it has no result yet, and no second one can be asked for. */
export function runInProgress(status: string): boolean {
  return status === 'queued' || status === 'running';
}

/** One screenshot or recording a browser run kept, as the API lists it. */
export interface EvidenceFile extends EvidenceFacts {
  readonly id: string;
  readonly mediaType: string;
}

/** What reading a file's bytes gave: the bytes, a file Ahoy no longer keeps, or why it could not be read. */
export type EvidenceRead =
  | { readonly kind: 'ready'; readonly bytes: Blob }
  | { readonly kind: 'gone' }
  | { readonly kind: 'failed'; readonly tech: string };

/** Reads a file's bytes; the page that shows them knows where (a defect's or a story's evidence). */
export type EvidenceReader = (file: EvidenceFile) => Promise<EvidenceRead>;

/** What the detail reads of one screenshot or recording a browser run kept. */
export interface EvidenceFacts {
  readonly kind: 'screenshot' | 'video';
  readonly sizeBytes: number;
  /** When Ahoy removes it. */
  readonly expiresAt: string;
}

const KIB = 1024;
const MIB = 1024 * KIB;

/** A file's size in words, counted as the limits are (1 MB = 1,048,576 bytes): "812 KB", "4.2 MB". */
export function evidenceSize(bytes: number): string {
  return bytes < MIB
    ? `${Math.max(1, Math.round(bytes / KIB))} KB`
    : `${(bytes / MIB).toFixed(1)} MB`;
}

/** What a browser run kept, for "Ahoy keeps … until": "the screenshots", "the recordings", or both. */
function keptWhat(screenshots: number, recordings: number): string {
  const videos = recordings === 1 ? 'the recording' : 'the recordings';
  if (recordings === 0) return 'the screenshots';
  return screenshots === 0 ? videos : `the screenshots and ${videos}`;
}

/**
 * A run's screenshots and recordings apart, each named by its place ("Screenshot 2 of 5", "Recording 1 of
 * 1"), a recording with its size, and the day Ahoy removes the first of them ("Sun 22 Nov"); null without any.
 */
export function evidenceView<T extends EvidenceFacts>(
  evidence: readonly T[],
  now: Date
): {
  readonly screenshots: readonly { readonly file: T; readonly label: string }[];
  readonly recordings: readonly {
    readonly file: T;
    readonly label: string;
    readonly size: string;
  }[];
  readonly keptUntil: string;
  /** "the screenshots", "the recording", "the screenshots and the recordings"… */
  readonly what: string;
} | null {
  if (evidence.length === 0) return null;
  const shots = evidence.filter((e) => e.kind === 'screenshot');
  const videos = evidence.filter((e) => e.kind === 'video');
  const first = evidence.reduce((a, b) =>
    Date.parse(b.expiresAt) < Date.parse(a.expiresAt) ? b : a
  );
  return {
    screenshots: shots.map((file, i) => ({
      file,
      label: `Screenshot ${i + 1} of ${shots.length}`,
    })),
    recordings: videos.map((file, i) => ({
      file,
      label: `Recording ${i + 1} of ${videos.length}`,
      size: evidenceSize(file.sizeBytes),
    })),
    keptUntil: absoluteDay(first.expiresAt, now),
    what: keptWhat(shots.length, videos.length),
  };
}

/** A request the browser saw fail, in one line: "GET https://test.example.com/api/orders · 500", or "· no answer". */
export function failedRequestLine(request: {
  readonly method: string;
  readonly url: string;
  readonly status: number | null;
}): string {
  return `${request.method} ${request.url} · ${request.status ?? 'no answer'}`;
}

/** What a line says of one API call a browser run sent. */
export interface ApiRequestFacts {
  readonly account: string;
  readonly method: string;
  readonly url: string;
  readonly status: number | null;
  readonly at: string;
  readonly withToken: boolean;
}

/**
 * "10:02 · admin · POST https://api.test.example.com/items · 201", then "without a token" when the app had sent the
 * account none yet: the status in words when no answer came.
 */
export function apiRequestLine(request: ApiRequestFacts): string {
  const line = `${clockTime(request.at)} · ${request.account} · ${request.method} ${request.url} · ${request.status ?? 'no answer'}`;
  return request.withToken ? line : `${line} · without a token`;
}

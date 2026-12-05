import type { EvidenceFacts } from './defects';

/**
 * The screenshots and recordings a browser run kept (a defect reproduction's or an acceptance evaluation's, `ahoy-hosted`
 * design §5 and §4), and what reading one gives. Pure: the bytes are read by `core`.
 */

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

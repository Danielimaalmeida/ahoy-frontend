/** The most screenshots a delivery send-back takes. */
export const MAX_DECISION_IMAGES = 10;

/** The largest screenshot a send-back takes: 5 MiB, as a meeting note's image. */
export const MAX_DECISION_IMAGE_BYTES = 5 * 1024 * 1024;

/** The most bytes of screenshots a send-back takes in all: 6 MiB, so the artifacts keep room for the plan. */
export const MAX_DECISION_IMAGES_TOTAL_BYTES = 6 * 1024 * 1024;

const DECISION_IMAGE_TYPES: readonly string[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
];

/** Why a file chosen, pasted or dropped cannot be a send-back's screenshot, before it is sent; null when it can. */
export function decisionImageRefusal(file: {
  readonly type: string;
  readonly size: number;
}): string | null {
  if (!DECISION_IMAGE_TYPES.includes(file.type))
    return 'Only PNG, JPEG, WebP and GIF images can be added.';
  if (file.size === 0) return 'The image is empty.';
  if (file.size > MAX_DECISION_IMAGE_BYTES)
    return 'The image is larger than 5 MiB.';
  return null;
}

/**
 * The files a send-back can take, in order, given the screenshots already staged (`count`, `bytes`), and why the first
 * one left out cannot be added; the refusal is null when every file was taken.
 */
export function acceptDecisionImages<
  F extends { readonly type: string; readonly size: number },
>(
  files: readonly F[],
  staged: { readonly count: number; readonly bytes: number }
): { readonly images: readonly F[]; readonly refusal: string | null } {
  const images: F[] = [];
  let count = staged.count;
  let bytes = staged.bytes;
  let refusal: string | null = null;
  for (const file of files) {
    const why =
      decisionImageRefusal(file) ??
      (count >= MAX_DECISION_IMAGES
        ? `A send-back takes at most ${MAX_DECISION_IMAGES} screenshots.`
        : bytes + file.size > MAX_DECISION_IMAGES_TOTAL_BYTES
          ? 'The screenshots may add up to 6 MB.'
          : null);
    if (why === null) {
      images.push(file);
      count += 1;
      bytes += file.size;
    } else refusal ??= why;
  }
  return { images, refusal };
}

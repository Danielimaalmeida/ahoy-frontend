/**
 * Team settings › Test files in words (`ahoy-hosted` design §4 "Acceptance evaluation", slice 2): one library of files
 * for the whole team, which every environment and slot uses; an agent uploads one into a page while it evaluates a
 * story. Sizes as people read them, what the upload form takes before it sends, and the limits an admin types in whole
 * MiB. The API checks every rule again (and the bytes against the type): these only say sooner. Pure.
 */

import { isRecord } from './records';

/** One MiB in bytes. */
export const MIB = 1024 * 1024;
/** The most an admin may allow per file (50 MiB) and for the library (1 GiB), as the API refuses more. */
export const MAX_FILE_MIB = 50;
export const MAX_LIBRARY_MIB = 1024;
/** The longest description the API keeps. */
export const MAX_DESCRIPTION_CHARS = 500;
/** The longest name the API keeps. */
export const MAX_NAME_CHARS = 100;

/** A name the library takes, before its extension is checked: letters, digits, `.`, `_` and `-` (`TestFileName`). */
export const TEST_FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

/** "84 KiB", "4.5 MiB", "200 MiB" or "12 B": whole numbers below 10, one decimal above, never a rounding up to a lie. */
export function bytesLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const [unit, size] = bytes < MIB ? ['KiB', 1024] : ['MiB', MIB];
  const tenths = Math.floor((bytes * 10) / size);
  const whole = Math.floor(tenths / 10);
  if (tenths % 10 === 0 || whole >= 10) return `${whole} ${unit}`;
  return `${whole}.${tenths % 10} ${unit}`;
}

/** The type a name says, in capitals for a badge: "CSV", "PDF"; "FILE" when it has no extension. */
export function fileKind(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toUpperCase() : 'FILE';
}

/** The side navigation's state: "3 files", "1 file" or "None". */
export function testFilesStateLabel(count: number): {
  label: string;
  off: boolean;
} {
  if (count === 0) return { label: 'None', off: true };
  return { label: count === 1 ? '1 file' : `${count} files`, off: false };
}

/** How full the library is, 0 to 100, for a meter; never more than 100. */
export function libraryPercent(usedBytes: number, limitBytes: number): number {
  if (limitBytes <= 0) return 100;
  return Math.min(100, Math.floor((usedBytes * 100) / limitBytes));
}

/**
 * The name a picked file is added under: as the computer names it, with what the library does not take (spaces,
 * accents, other marks) turned into `-`. Undefined when nothing usable is left.
 */
export function suggestedName(fileName: string): string | undefined {
  const cleaned = fileName
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[^A-Za-z0-9]+/, '')
    .slice(0, MAX_NAME_CHARS);
  return cleaned === '' ? undefined : cleaned;
}

/** Why a typed name is refused, or null: the characters, the length and one of the extensions the library takes. */
export function nameProblem(
  name: string,
  types: readonly string[]
): string | null {
  if (name === '') return 'Give the file a name.';
  if (!TEST_FILE_NAME.test(name) || name.includes('..'))
    return 'Use letters, digits, ".", "_" and "-" only, starting with a letter or digit, up to 100 characters.';
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
  if (!types.includes(ext))
    return `End the name in one of the types the library takes: .${types.join(', .')}.`;
  return null;
}

/** Why a picked file is refused before it is sent, or null: empty, or over the size per file. */
export function fileProblem(
  sizeBytes: number,
  limitBytes: number
): string | null {
  if (sizeBytes === 0) return 'The file is empty.';
  if (sizeBytes > limitBytes)
    return `The file has ${bytesLabel(sizeBytes)}; the library takes up to ${bytesLabel(limitBytes)} per file.`;
  return null;
}

/** The extension a name ends in, lower case, with `jpeg` read as `jpg`; '' without one. */
function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
  return ext === 'jpeg' ? 'jpg' : ext;
}

/** Why a picked file cannot go under a name of another type, or null: the API checks the bytes against the name. */
export function typeProblem(fileName: string, name: string): string | null {
  const wanted = extensionOf(name);
  return extensionOf(fileName) === wanted
    ? null
    : `${name} is a .${wanted} file: pick a .${wanted} file, or add yours under a name of its own type.`;
}

/** A size typed in whole MiB, from `min` to `max`, as bytes; or why it is refused. No float ever holds the amount. */
export function mibOf(
  typed: string,
  min: number,
  max: number
): { readonly bytes: number } | { readonly problem: string } {
  const text = typed.trim();
  if (!/^[0-9]{1,4}$/.test(text))
    return { problem: `Type a whole number of MiB, ${min} to ${max}.` };
  const mib = Number.parseInt(text, 10);
  if (mib < min || mib > max)
    return { problem: `Type a whole number of MiB, ${min} to ${max}.` };
  return { bytes: mib * MIB };
}

/** A limit shown in a field: whole MiB, rounded down, at least 1. */
export function mibText(bytes: number): string {
  return String(Math.max(1, Math.floor(bytes / MIB)));
}

/** What one change to the library says in the history, or null when it is not one. */
export function describeTestFileEvent(
  type: string,
  payload: unknown
): string | null {
  const p = isRecord(payload) ? payload : {};
  const name = typeof p['name'] === 'string' ? p['name'] : 'a file';
  const size =
    typeof p['sizeBytes'] === 'number' && Number.isSafeInteger(p['sizeBytes'])
      ? ` (${bytesLabel(p['sizeBytes'])})`
      : '';
  switch (type) {
    case 'test_file.added':
      return `Added test file ${name}${size}`;
    case 'test_file.replaced':
      return `Replaced test file ${name}${size}`;
    case 'test_file.removed':
      return `Removed test file ${name}`;
    case 'test_file_settings.updated': {
      const file = p['fileBytes'];
      const library = p['libraryBytes'];
      return typeof file === 'number' &&
        Number.isSafeInteger(file) &&
        typeof library === 'number' &&
        Number.isSafeInteger(library)
        ? `Set the limits: ${bytesLabel(file)} per file, ${bytesLabel(library)} for the library`
        : 'Changed the limits';
    }
    default:
      return null;
  }
}

/** Where a file an evaluation uploaded came from, in words. */
export function testFileSourceLabel(source: 'library' | 'agent'): string {
  return source === 'library' ? 'From the library' : 'Written by the agent';
}

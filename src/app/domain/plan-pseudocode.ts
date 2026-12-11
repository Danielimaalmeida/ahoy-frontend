/** What a piece of a pseudocode line represents for visual highlighting. */
export type PseudoTokenKind =
  | 'plain'
  | 'keyword'
  | 'danger'
  | 'string'
  | 'tag'
  | 'constant'
  | 'note'
  | 'comment';

/** One styled piece of a pseudocode line, rendered as plain text (never HTML). */
export interface PseudoToken {
  readonly kind: PseudoTokenKind;
  readonly text: string;
}

/** One line of a pseudocode block, with its indentation depth and structural cues. */
export interface PseudoLine {
  /** 1-based line number in the block. */
  readonly number: number;
  /** Number of indentation levels (0 for top-level lines). */
  readonly depth: number;
  /** Leading whitespace after removing any shared block indent, kept for copyable selection. */
  readonly indent: string;
  /** True when the line is empty or whitespace-only. */
  readonly blank: boolean;
  /** True when this top-level line opens a new stage after an earlier block or group. */
  readonly sectionBreak: boolean;
  /** True when this top-level line opens a nested block below it. */
  readonly opensBlock: boolean;
  /** The line's styled tokens after leading whitespace (empty for blank lines). */
  readonly tokens: readonly PseudoToken[];
}

/** A parsed pseudocode block ready to render. */
export interface ParsedPseudocode {
  /** Number of lines in the block after trimming leading/trailing blank lines. */
  readonly lineCount: number;
  readonly lines: readonly PseudoLine[];
}

const GENERIC_LANGUAGES = new Set([
  '',
  'text',
  'txt',
  'plain',
  'plaintext',
  'pseudo',
  'pseudocode',
]);

const CLOSING_DELIM = /^[}\])]+[,;]?$/;

const DANGER_RE = /^(?:fail|throw|abort|reject|panic)(?![A-Za-z0-9_-])/i;
const MULTI_KEYWORD_RE = /^(?:for\s+each|else\s+if)(?![A-Za-z0-9_-])/i;
const SINGLE_KEYWORD_RE =
  /^(?:if|else|elif|for|foreach|while|until|repeat|return|break|continue|stop|try|catch|finally|switch|case|match|when|then|end|emit|skip|await|async|yield)(?![A-Za-z0-9_-])/i;

const UPPER_SNAKE = /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/;

/** Human-readable header label for a fenced block's language hint. */
export function pseudocodeLabel(language: string | null | undefined): string {
  const raw = (language ?? '').trim();
  if (GENERIC_LANGUAGES.has(raw.toLowerCase())) return 'Pseudocode';
  return raw;
}

/** Counts leading spaces, expanding tabs to two spaces. */
function leadingSpaces(line: string): number {
  let count = 0;
  for (const ch of line) {
    if (ch === ' ') count += 1;
    else if (ch === '\t') count += 2;
    else break;
  }
  return count;
}

/** Greatest common divisor of two positive integers. */
function gcd(a: number, b: number): number {
  let x = a;
  let y = b;
  while (y !== 0) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x;
}

/** Returns contiguous spaces/tabs starting at `from`. */
function leadingWhitespaceSlice(line: string, from: number): string {
  let end = from;
  while (end < line.length && (line[end] === ' ' || line[end] === '\t')) {
    end += 1;
  }
  return line.slice(from, end);
}

/** Returns the line's leading whitespace after removing `commonColumns` shared indent columns. */
function relativeIndent(line: string, commonColumns: number): string {
  let i = 0;
  let skipped = 0;
  while (i < line.length && skipped < commonColumns) {
    const ch = line[i];
    if (ch === ' ') {
      skipped += 1;
      i += 1;
    } else if (ch === '\t') {
      skipped += 2;
      i += 1;
      if (skipped > commonColumns) {
        return ' ' + leadingWhitespaceSlice(line, i);
      }
    } else {
      break;
    }
  }
  return leadingWhitespaceSlice(line, i);
}

/** Infers the block's indentation step (clamped to 1–4 spaces). */
function detectIndentUnit(indents: readonly number[]): number {
  const positive = indents.filter((n) => n > 0);
  if (positive.length === 0) return 2;
  const step = positive.reduce((acc, n) => gcd(acc, n));
  if (step >= 2 && step <= 4) return step;
  return Math.min(4, Math.min(...positive));
}

/** Finds the start index of a `#` or `//` comment outside quotes and balanced angle-bracket tags, or -1. */
function findCommentStart(line: string): number {
  let inDouble = false;
  let inSingle = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const prev = i > 0 ? line[i - 1] : '';
    const next = i + 1 < line.length ? line[i + 1] : '';
    if (inDouble) {
      if (ch === '"' && prev !== '\\') inDouble = false;
      continue;
    }
    if (inSingle) {
      if (ch === "'" && prev !== '\\') inSingle = false;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === "'" && !/[A-Za-z0-9_]/.test(prev)) {
      inSingle = true;
      continue;
    }
    if (ch === '<') {
      const tagEnd = matchTagEnd(line, i);
      if (tagEnd > i) {
        i = tagEnd - 1;
        continue;
      }
    }
    if (i === 0 || /\s/.test(prev)) {
      if (ch === '#' || (ch === '/' && next === '/')) {
        let start = i;
        while (start > 0 && line[start - 1] === ' ') start -= 1;
        return start;
      }
    }
  }
  return -1;
}

/** Reads a balanced `<tag ...>` span starting at `from`, or returns -1 if not a tag. */
function matchTagEnd(line: string, from: number): number {
  const next = line[from + 1];
  if (next === undefined || !/[A-Za-z/?]/.test(next)) return -1;
  let depth = 0;
  let inDouble = false;
  let inSingle = false;
  for (let i = from; i < line.length; i++) {
    const ch = line[i];
    const prev = i > from ? (line[i - 1] ?? '') : '';
    if (inDouble) {
      if (ch === '"' && prev !== '\\') inDouble = false;
      continue;
    }
    if (inSingle) {
      if (ch === "'" && prev !== '\\') inSingle = false;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
    } else if (ch === "'" && !/[A-Za-z0-9_]/.test(prev)) {
      inSingle = true;
    } else if (ch === '<') {
      depth += 1;
    } else if (ch === '>') {
      depth -= 1;
      if (depth === 0) {
        const inner = line.slice(from + 1, i);
        if (/(?:&&|\|\||;)/.test(inner)) return -1;
        return i + 1;
      }
    }
  }
  return -1;
}

/** Reads a prose side-note `(...)` starting at `from`, or returns -1 when it holds code/parameters. */
function matchProseNoteEnd(line: string, from: number): number {
  const prev = from > 0 ? (line[from - 1] ?? '') : '';
  if (/[A-Za-z0-9_=]/.test(prev)) return -1;
  let depth = 0;
  for (let i = from; i < line.length; i++) {
    const ch = line[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) {
        const inner = line.slice(from + 1, i);
        if (
          !/\s/.test(inner.trim()) ||
          /[='"]/.test(inner) ||
          UPPER_SNAKE.test(inner)
        ) {
          return -1;
        }
        return i + 1;
      }
    }
  }
  return -1;
}

/** Matches a keyword or danger verb at `from` when on a word boundary. */
function matchWordToken(
  line: string,
  from: number
): { readonly kind: 'keyword' | 'danger'; readonly end: number } | null {
  if (from > 0 && /[A-Za-z0-9_-]/.test(line[from - 1] ?? '')) return null;
  const rest = line.slice(from);
  const atStart = from === 0;
  const check = (
    re: RegExp,
    kind: 'keyword' | 'danger'
  ): { readonly kind: 'keyword' | 'danger'; readonly end: number } | null => {
    const match = re.exec(rest);
    if (match === null) return null;
    if (!atStart) {
      const word = match[0];
      if (word !== word.toLowerCase() && word !== word.toUpperCase())
        return null;
    }
    return { kind, end: from + match[0].length };
  };
  return (
    check(DANGER_RE, 'danger') ??
    check(MULTI_KEYWORD_RE, 'keyword') ??
    check(SINGLE_KEYWORD_RE, 'keyword')
  );
}

/** Appends a token, merging adjacent `plain` spans so the DOM stays light. */
function pushToken(
  out: PseudoToken[],
  kind: PseudoTokenKind,
  text: string
): void {
  if (text === '') return;
  const last = out[out.length - 1];
  if (kind === 'plain' && last?.kind === 'plain') {
    out[out.length - 1] = { kind: 'plain', text: last.text + text };
  } else {
    out.push({ kind, text });
  }
}

/** Tokenizes a trimmed pseudocode line into plain-text spans with semantic kinds. */
export function tokenizePseudocodeLine(
  trimmed: string
): readonly PseudoToken[] {
  if (trimmed === '') return [];
  const commentAt = findCommentStart(trimmed);
  const code = commentAt < 0 ? trimmed : trimmed.slice(0, commentAt);
  const comment = commentAt < 0 ? '' : trimmed.slice(commentAt);

  const tokens: PseudoToken[] = [];
  let i = 0;
  while (i < code.length) {
    const ch = code[i] ?? '';
    const prev = i > 0 ? (code[i - 1] ?? '') : '';

    if (ch === '"') {
      let end = i + 1;
      while (
        end < code.length &&
        !(code[end] === '"' && code[end - 1] !== '\\')
      )
        end += 1;
      if (end < code.length) {
        pushToken(tokens, 'string', code.slice(i, end + 1));
        i = end + 1;
        continue;
      }
    }

    if (ch === "'" && !/[A-Za-z0-9_]/.test(prev)) {
      let end = i + 1;
      while (
        end < code.length &&
        !(code[end] === "'" && code[end - 1] !== '\\')
      )
        end += 1;
      if (end < code.length) {
        pushToken(tokens, 'string', code.slice(i, end + 1));
        i = end + 1;
        continue;
      }
    }

    if (ch === '<') {
      const end = matchTagEnd(code, i);
      if (end > i) {
        pushToken(tokens, 'tag', code.slice(i, end));
        i = end;
        continue;
      }
    }

    if (ch === '(') {
      const end = matchProseNoteEnd(code, i);
      if (end > i) {
        pushToken(tokens, 'note', code.slice(i, end));
        i = end;
        continue;
      }
    }

    if (/[A-Za-z]/.test(ch)) {
      const word = matchWordToken(code, i);
      if (word !== null) {
        pushToken(tokens, word.kind, code.slice(i, word.end));
        i = word.end;
        continue;
      }
      if (!/[A-Za-z0-9_]/.test(prev)) {
        const constant = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/.exec(code.slice(i));
        if (constant !== null) {
          pushToken(tokens, 'constant', constant[0]);
          i += constant[0].length;
          continue;
        }
      }
    }

    pushToken(tokens, 'plain', ch);
    i += 1;
  }

  if (comment !== '') pushToken(tokens, 'comment', comment);
  return tokens;
}

/**
 * Parses a fenced pseudocode block into numbered lines with indentation depth, stage breaks, and semantic tokens.
 * Leading and trailing blank lines are stripped, and any indentation shared by every non-blank line is removed.
 */
export function parsePseudocode(source: string): ParsedPseudocode {
  const raw = source.replace(/\r\n?/g, '\n').split('\n');
  let start = 0;
  while (start < raw.length && (raw[start] ?? '').trim() === '') start += 1;
  let end = raw.length;
  while (end > start && (raw[end - 1] ?? '').trim() === '') end -= 1;
  const trimmedLines = raw.slice(start, end);
  if (trimmedLines.length === 0) return { lineCount: 0, lines: [] };

  const rawIndents = trimmedLines.map((line) =>
    line.trim() === '' ? -1 : leadingSpaces(line)
  );
  const nonBlankIndents = rawIndents.filter((n) => n >= 0);
  const commonIndent =
    nonBlankIndents.length > 0 ? Math.min(...nonBlankIndents) : 0;
  const relIndents = rawIndents.map((n) => (n < 0 ? -1 : n - commonIndent));
  const unit = detectIndentUnit(relIndents);

  const depths = relIndents.map((spaces) =>
    spaces <= 0 ? 0 : Math.max(1, Math.round(spaces / unit))
  );

  const nextNonBlankDepth = (from: number): number => {
    for (let j = from + 1; j < trimmedLines.length; j++) {
      if ((trimmedLines[j] ?? '').trim() !== '') return depths[j] ?? 0;
    }
    return 0;
  };

  const lines: PseudoLine[] = trimmedLines.map((line, index) => {
    const trimmed = line.trim();
    const blank = trimmed === '';
    const depth = blank ? 0 : (depths[index] ?? 0);
    const opensBlock = !blank && depth === 0 && nextNonBlankDepth(index) > 0;
    const prevLine = index > 0 ? (trimmedLines[index - 1] ?? '') : '';
    const prevBlank = index === 0 || prevLine.trim() === '';
    const prevDepth = index > 0 ? (depths[index - 1] ?? 0) : 0;
    const sectionBreak =
      !blank &&
      !prevBlank &&
      depth === 0 &&
      !CLOSING_DELIM.test(trimmed) &&
      (prevDepth > 0 || opensBlock);

    return {
      number: index + 1,
      depth,
      indent: blank ? '' : relativeIndent(line, commonIndent),
      blank,
      sectionBreak,
      opensBlock,
      tokens: blank ? [] : tokenizePseudocodeLine(line.trimStart()),
    };
  });

  return { lineCount: lines.length, lines };
}

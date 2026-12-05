import { markdownBlocks } from '@domain/text-diff';
import type { RendererObject, Token, Tokens } from 'marked';
import { Marked, Renderer } from 'marked';

/** Options of `renderMarkdown`. */
export interface RenderMarkdownOptions {
  /**
   * Indices into `markdownBlocks(source)` (domain `text-diff`) of the top-level blocks to mark as changed: they are
   * wrapped in `ah-mark`. `changedBlocks(previous, source)` gives them.
   */
  readonly changedBlocks?: readonly number[];
  /**
   * Wrap the "In short" and "What changes" sections of a plan (a heading and what follows it, up to the next heading of
   * the same or a higher level) in `<section class="ah-md-card ah-md-card--short|changes">`, so they can be styled as cards.
   */
  readonly cards?: boolean;
}

/** The headings (by their text) that open a card, and the modifier of the card they get. */
const CARD_HEADINGS: readonly {
  readonly match: RegExp;
  readonly kind: string;
}[] = [
  { match: /^in short\b/i, kind: 'short' },
  { match: /^what changes\b/i, kind: 'changes' },
];

/** The card kind a heading token opens, or `null`. */
function cardKind(token: Token): string | null {
  if (token.type !== 'heading') return null;
  const text = (token as Tokens.Heading).text.trim();
  return CARD_HEADINGS.find((h) => h.match.test(text))?.kind ?? null;
}

/** The URL schemes a link may use; anything else (`javascript:`, `data:`, relative paths) renders as plain text. */
const LINK_PROTOCOLS: readonly string[] = ['http:', 'https:', 'mailto:'];

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escapes text for an HTML text node or a double-quoted attribute. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
}

/** The link target if it is an absolute `http(s)` or `mailto` URL, normalised by `URL`; otherwise `null`. */
export function safeHref(href: string): string | null {
  let url: URL;
  try {
    url = new URL(href.trim());
  } catch {
    return null;
  }
  return LINK_PROTOCOLS.includes(url.protocol) ? url.href : null;
}

/**
 * The renderer overrides that make agent markdown safe to show: raw HTML is escaped, images are replaced by their
 * alt text (nothing loads), links keep only `http(s)`/`mailto` targets and open in a new tab without an opener, and
 * task-list checkboxes become text (the sanitizer would drop an `<input>`).
 */
const SAFE_RENDERER: RendererObject = {
  html(token: Tokens.HTML | Tokens.Tag): string {
    const escaped = escapeHtml(token.text);
    return 'block' in token && token.block ? `<p>${escaped}</p>\n` : escaped;
  },
  image({ text }: Tokens.Image): string {
    return text.trim() === ''
      ? ''
      : `<span class="ah-markdown__image">[image: ${escapeHtml(text)}]</span>`;
  },
  link({ href, title, tokens }: Tokens.Link): string {
    const label = this.parser.parseInline(tokens);
    const safe = safeHref(href);
    if (safe === null) return label;
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
    return `<a href="${escapeHtml(safe)}"${titleAttr} target="_blank" rel="noopener noreferrer">${label}</a>`;
  },
  checkbox({ checked }: Tokens.Checkbox): string {
    return `<span class="ah-markdown__task">${checked ? '[x]' : '[ ]'}</span> `;
  },
  code({ text }: Tokens.Code): string | false {
    if (classifyChanges) return markedTree(text);
    return highlightPseudocode ? pseudocode(text) : false;
  },
  // The rows of a "What changes" card get a class by what happens to their file.
  listitem(this: Renderer, item: Tokens.ListItem): string {
    const html = Renderer.prototype.listitem.call(this, item);
    return markChange(html, '<li>', leadingChangeKind(item.text));
  },
  tablerow(this: Renderer, row: Tokens.TableRow): string {
    const html = Renderer.prototype.tablerow.call(this, row);
    return markChange(html, '<tr>', rowChangeKind(row.text));
  },
};

/** What a change does to its file. */
export type ChangeKind = 'added' | 'modified' | 'deleted';

const CHANGE_WORDS: readonly { kind: ChangeKind; words: string }[] = [
  { kind: 'added', words: 'add|adds|added|new|create|creates|created' },
  {
    kind: 'modified',
    words:
      'edit|edits|edited|modify|modifies|modified|change|changes|changed|update|updates|updated|rename|renames|renamed',
  },
  {
    kind: 'deleted',
    words: 'delete|deletes|deleted|remove|removes|removed|drop|drops|dropped',
  },
];

const CHANGE_LEADING = CHANGE_WORDS.map(
  ({ kind, words }) => [kind, new RegExp(`^(?:${words})\\b`, 'i')] as const
);
const CHANGE_CELL = CHANGE_WORDS.map(
  ({ kind, words }) =>
    [kind, new RegExp(`^(?:${words})(?:\\s+files?)?$`, 'i')] as const
);

/** Set while an "In short" card renders: only there do code blocks get their keywords highlighted. */
let highlightPseudocode = false;

const PSEUDO_WORDS =
  'if|else|elif|for|foreach|while|return|break|continue|throw|try|catch|finally|switch|case|then|end';
/** A keyword is written in lower case ("if") or in upper case ("IF"), not in mixed case ("If"). */
const PSEUDO_KEYWORD = new RegExp(
  `\\b(?:${PSEUDO_WORDS}|${PSEUDO_WORDS.toUpperCase()})\\b`,
  'g'
);

/** A code block of pseudocode with its control-flow keywords in `span.ah-kw` and its comments in `span.ah-cmt`. */
function pseudocode(text: string): string {
  const body = text
    .split('\n')
    .map((line) => {
      const at = line.search(/(?:^|\s)(?:#|\/\/)/);
      const code = at < 0 ? line : line.slice(0, at);
      const comment = at < 0 ? '' : line.slice(at);
      return (
        escapeHtml(code).replace(
          PSEUDO_KEYWORD,
          '<span class="ah-kw">$&</span>'
        ) +
        (comment === ''
          ? ''
          : `<span class="ah-cmt">${escapeHtml(comment)}</span>`)
      );
    })
    .join('\n');
  return `<pre><code>${body}</code></pre>\n`;
}

/** Set while a "What changes" card renders: only there do rows get a change class. */
let classifyChanges = false;

/** The kind of change an item starts with ("Add `a.ts`", "**Edit** `b.ts`"), or `null`. */
function leadingChangeKind(markdown: string): ChangeKind | null {
  const text = markdown.replace(/[*_`[\]()]/g, '').trim();
  return CHANGE_LEADING.find(([, re]) => re.test(text))?.[0] ?? null;
}

/** The kind of change a table row names in a cell that holds only the action ("Edit", "New file"), or `null`. */
function rowChangeKind(rowHtml: string): ChangeKind | null {
  if (rowHtml.includes('<th')) return null;
  for (const [, cell] of rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)) {
    const text = (cell ?? '').replace(/<[^>]*>/g, '').trim();
    const kind = CHANGE_CELL.find(([, re]) => re.test(text))?.[0];
    if (kind !== undefined) return kind;
  }
  return null;
}

/** `html` with the class of `kind` on its opening `tag`; unchanged when it is not a change card or no kind applies. */
function markChange(
  html: string,
  tag: string,
  kind: ChangeKind | null
): string {
  if (!classifyChanges || kind === null || !html.startsWith(tag)) return html;
  return `${tag.slice(0, -1)} class="ah-change ah-change--${kind}">${html.slice(tag.length)}`;
}

/** What the marker in the first column of a file tree line says: `+` added, `~` edited, `-` deleted, `=` unchanged. */
const TREE_MARKERS: Readonly<Record<string, ChangeKind | 'same'>> = {
  '+': 'added',
  '~': 'modified',
  '-': 'deleted',
  '=': 'same',
};

/**
 * A file tree of a "What changes" card ("+|  ├── a.ts") with each line in a `span.ah-line` that carries its change
 * kind, taken from the marker in the first column. `false` when no line has a marker: it is then no tree.
 */
function markedTree(text: string): string | false {
  const lines = text.split('\n');
  if (!lines.some((line) => TREE_MARKERS[line.charAt(0)] !== undefined))
    return false;
  const spans = lines.map((line) => {
    const kind = TREE_MARKERS[line.charAt(0)];
    const modifier = kind === undefined ? '' : ` ah-line--${kind}`;
    return `<span class="ah-line${modifier}">${escapeHtml(line) || ' '}</span>`;
  });
  return `<pre><code>${spans.join('')}</code></pre>\n`;
}

const MARKED = new Marked({
  async: false,
  gfm: true,
  breaks: false,
  renderer: SAFE_RENDERER,
});

/** Where each changed block sits in the source, as `[start, end)` offsets. Blocks not found are skipped. */
function changedRanges(
  source: string,
  changed: ReadonlySet<number>
): [number, number][] {
  const ranges: [number, number][] = [];
  let cursor = 0;
  markdownBlocks(source).forEach((block, index) => {
    const start = source.indexOf(block, cursor);
    if (start < 0) return;
    cursor = start + block.length;
    if (changed.has(index)) ranges.push([start, cursor]);
  });
  return ranges;
}

interface Group {
  marked: boolean;
  tokens: Token[];
}

/** A run of top-level tokens that render together: a card (with `kind`) or the text between cards. */
interface Segment {
  kind: string | null;
  groups: Group[];
}

/**
 * Renders untrusted markdown (plans, snapshots, agent output) to HTML for `[innerHTML]`, which Angular sanitizes
 * again. Raw HTML is shown as text, images never load, and links are limited to `http(s)` and `mailto`.
 * With `changedBlocks`, the top-level blocks they name are wrapped in `<div class="ah-mark">`; a block that
 * spans several of them (a loose list) is marked when any of them changed. With `cards`, the "In short" and
 * "What changes" sections are wrapped in `<section class="ah-md-card">`.
 */
export function renderMarkdown(
  source: string,
  options: RenderMarkdownOptions = {}
): string {
  const text = source.replace(/\r\n?/g, '\n');
  const changed = new Set(options.changedBlocks ?? []);
  const cards = options.cards === true;
  if (changed.size === 0 && !cards) return MARKED.parse(text, { async: false });

  const ranges = changed.size === 0 ? [] : changedRanges(text, changed);
  const segments: Segment[] = [{ kind: null, groups: [] }];
  let open: { kind: string; depth: number } | null = null;
  let offset = 0;
  for (const token of MARKED.lexer(text)) {
    const start = offset;
    offset += token.raw.length;
    if (token.type === 'space') continue;

    if (cards && token.type === 'heading') {
      const depth = (token as Tokens.Heading).depth;
      const kind = cardKind(token);
      const closes = open !== null && depth <= open.depth;
      if (closes) open = null;
      if (kind !== null) open = { kind, depth };
      if (closes || kind !== null)
        segments.push({ kind: open?.kind ?? null, groups: [] });
    }

    const segment = segments[segments.length - 1] as Segment;
    const marked = ranges.some(([from, to]) => from < offset && to > start);
    const last = segment.groups[segment.groups.length - 1];
    if (last !== undefined && last.marked === marked) last.tokens.push(token);
    else segment.groups.push({ marked, tokens: [token] });
  }

  return segments
    .map((segment) => {
      // Reference links were resolved by the lexer, so a group renders on its own.
      const html = segment.groups
        .map((group) => {
          classifyChanges = segment.kind === 'changes';
          highlightPseudocode = segment.kind === 'short';
          try {
            const body = MARKED.parser(group.tokens);
            return group.marked ? `<div class="ah-mark">${body}</div>\n` : body;
          } finally {
            classifyChanges = false;
            highlightPseudocode = false;
          }
        })
        .join('');
      return segment.kind === null || html === ''
        ? html
        : `<section class="ah-md-card ah-md-card--${segment.kind}">${html}</section>\n`;
    })
    .join('');
}

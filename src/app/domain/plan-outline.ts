/** What a line of "What changes" does to a file or component. */
export type PlanMark = '+' | '~' | '-' | '=';

/** One line of "What changes": a file or component, what happens to it and the ids it serves. */
export interface PlanRow {
  readonly mark: PlanMark;
  readonly name: string;
  readonly note: string;
  readonly refs: readonly string[];
}

/** One repository's block of "What changes". */
export interface PlanRepo {
  readonly alias: string;
  readonly branch: string | null;
  /** The work package, `WP1`. */
  readonly workPackage: string | null;
  readonly agent: string | null;
  /** What it waits for, `WP1`. */
  readonly after: string | null;
  readonly rows: readonly PlanRow[];
}

/** One thing the approver must notice, from "Before you approve, check". */
export interface PlanCheck {
  readonly text: string;
  readonly refs: readonly string[];
}

/** One decision, `D1 — …`, with its reasons. */
export interface PlanDecisionItem {
  readonly id: string;
  readonly title: string;
  /** The questions a person answered to settle it (`Q2`). */
  readonly questions: readonly string[];
  readonly why: string | null;
  readonly rejected: string | null;
  readonly notes: readonly string[];
}

/** One row of the acceptance-criteria table. */
export interface PlanCriterionRow {
  readonly id: string;
  readonly text: string;
  readonly workPackages: string | null;
  readonly tests: string | null;
}

/** One risk, `R1 — … → …`; the id is null for a line such as `Rollback: …`. */
export interface PlanRiskItem {
  readonly id: string | null;
  readonly text: string;
}

/** What a section of the plan is, when the app draws it itself. */
export type PlanSectionKind =
  'short' | 'changes' | 'decisions' | 'not-in' | 'criteria' | 'risks' | 'other';

/** One `##` section above the rule. */
export interface PlanSection {
  /** A stable id for anchors: `in-short`, `what-changes`. */
  readonly id: string;
  readonly heading: string;
  readonly kind: PlanSectionKind;
  /** The section's markdown without its heading. */
  readonly markdown: string;
}

/** The part below the rule: what implementers and the reviewer need. */
export interface PlanImplementer {
  readonly id: string;
  readonly heading: string;
  readonly markdown: string;
  /** How many tests the tables there name. */
  readonly tests: number;
}

/** One block of the "In short" prose: a paragraph, or a fenced block shown as it was written. */
export type PlanBlock =
  | { readonly kind: 'text'; readonly text: string }
  | {
      readonly kind: 'code';
      readonly text: string;
      readonly language?: string;
    };

/**
 * The plan the Cartographer writes (`implementation-plan.md`) read as the outline its brief defines: an approval part
 * above a rule (in short, what changes, decisions, not in this delivery, acceptance criteria, risks) and the
 * implementer's part below it. `structured` is false for a plan that does not follow it, which is then shown as plain
 * markdown.
 */
export interface PlanOutline {
  readonly structured: boolean;
  readonly title: string | null;
  readonly sections: readonly PlanSection[];
  readonly implementer: PlanImplementer | null;
  readonly summary: readonly PlanBlock[];
  readonly checks: readonly PlanCheck[];
  readonly repos: readonly PlanRepo[];
  readonly decisions: readonly PlanDecisionItem[];
  readonly notIn: readonly string[];
  readonly criteria: readonly PlanCriterionRow[];
  readonly risks: readonly PlanRiskItem[];
  /** The sections the plan says it considered and left empty, from its `None:` line. */
  readonly none: string | null;
  readonly workPackages: readonly string[];
}

const ID = '(?:AC|WP|[DRQF])\\d+';
const REF_GROUP = new RegExp(
  `\`?\\(\\s*(${ID}(?:\\s*,\\s*${ID})*)\\s*\\)\`?`,
  'g'
);
const TRAILING_REFS = new RegExp(
  `\\s*\`?\\(\\s*(${ID}(?:\\s*,\\s*${ID})*)\\s*\\)\`?[.]?\\s*$`
);
const RULE = /^\s*-{3,}\s*$/;
const FENCE = /^\s*(`{3,}|~{3,})[ \t]*([^\s`~]*)/;
const SECTION_HEADING = /^##\s+(.+?)\s*#*\s*$/;
const TITLE = /^#\s+(.+?)\s*#*\s*$/;
const CHECK_LEAD = /^\*\*\s*before you approve,?\s*check:?\s*\*\*:?\s*$/i;
const BULLET = /^[-*]\s+(.*)$/;
const DECISION_HEAD = /^\*\*\s*(D\d+)\s*[—–:-]+\s*(.+?)\s*\*\*\s*$/;
const RISK_ITEM = /^(R\d+)\s*[—–:-]+\s*(.*)$/;
const NONE_LINE = /^None:\s*(.*\S)\s*$/;
const ROW = /^\s*([+~=-])\s+(\S.*?)\s*$/;

const KINDS: Readonly<Record<string, PlanSectionKind>> = {
  'in short': 'short',
  'what changes': 'changes',
  decisions: 'decisions',
  'not in this delivery': 'not-in',
  'acceptance criteria': 'criteria',
  risks: 'risks',
};

/** An anchor id for a heading: lowercase words joined with hyphens. */
export function planSectionId(heading: string): string {
  const slug = heading
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug === '' ? 'section' : slug;
}

/** Splits the ids a trailing `(AC1, D2)` names off the end of a line of text. */
export function splitTrailingRefs(text: string): {
  readonly text: string;
  readonly refs: readonly string[];
} {
  const match = TRAILING_REFS.exec(text);
  if (match?.[1] === undefined) return { text: text.trim(), refs: [] };
  return {
    text: text.slice(0, match.index).trim(),
    refs: match[1].split(/\s*,\s*/),
  };
}

/** Joins the lines of a markdown block back into one paragraph. */
function joinLines(lines: readonly string[]): string {
  return lines
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join(' ');
}

/** Whether `fence` closes an open fence started with `opening`. */
function closesFence(opening: string, fence: RegExpExecArray): boolean {
  const run = fence[1] ?? '';
  const lang = fence[2] ?? '';
  return run[0] === opening[0] && run.length >= opening.length && lang === '';
}

/** The lines outside code fences that `isBreak` accepts, with their positions. */
function splitOutsideFences(
  lines: readonly string[],
  isBreak: (line: string) => boolean
): { readonly at: number; readonly line: string }[] {
  const found: { at: number; line: string }[] = [];
  let opening: string | null = null;
  lines.forEach((line, at) => {
    const fence = FENCE.exec(line);
    if (fence !== null) {
      if (opening === null) opening = fence[1] ?? '';
      else if (closesFence(opening, fence)) opening = null;
    } else if (opening === null && isBreak(line)) {
      found.push({ at, line });
    }
  });
  return found;
}

/** The bullets of a block, each with the indented lines that continue it. */
function bulletsOf(lines: readonly string[]): readonly string[] {
  const items: string[][] = [];
  for (const line of lines) {
    const bullet = BULLET.exec(line.trim());
    if (bullet?.[1] !== undefined && !/^\s{2,}/.test(line)) {
      items.push([bullet[1]]);
    } else if (line.trim() !== '') {
      const last = items[items.length - 1];
      if (last !== undefined) last.push(line);
    }
  }
  return items.map(joinLines);
}

function parseChecks(lines: readonly string[]): {
  readonly summary: readonly PlanBlock[];
  readonly checks: readonly PlanCheck[];
} {
  const lead = lines.findIndex((line) => CHECK_LEAD.test(line.trim()));
  const head = lead < 0 ? lines : lines.slice(0, lead);
  const summary: PlanBlock[] = [];
  let paragraph: string[] = [];
  let code: { lines: string[]; language: string; opening: string } | null =
    null;
  const flush = (): void => {
    if (paragraph.length > 0)
      summary.push({ kind: 'text', text: joinLines(paragraph) });
    paragraph = [];
  };
  const pushCode = (block: { lines: string[]; language: string }): void => {
    summary.push({
      kind: 'code',
      text: block.lines.join('\n'),
      ...(block.language !== '' ? { language: block.language } : {}),
    });
  };
  for (const line of head) {
    const fence = FENCE.exec(line);
    if (fence !== null && code === null) {
      flush();
      code = {
        lines: [],
        language: fence[2] ?? '',
        opening: fence[1] ?? '',
      };
    } else if (
      fence !== null &&
      code !== null &&
      closesFence(code.opening, fence)
    ) {
      pushCode(code);
      code = null;
    } else if (code !== null) code.lines.push(line);
    else if (line.trim() === '') flush();
    else paragraph.push(line);
  }
  if (code !== null) pushCode(code);
  flush();
  const checks =
    lead < 0
      ? []
      : bulletsOf(lines.slice(lead + 1)).map((item) => splitTrailingRefs(item));
  return { summary, checks };
}

function parseRepo(block: readonly string[]): PlanRepo | null {
  const lines = block.filter((line) => line.trim() !== '');
  const [head, ...rest] = lines;
  if (head === undefined || ROW.test(head)) return null;
  const parts = head.trim().split(/\s{2,}/);
  const alias = parts[0] ?? '';
  let branch: string | null = null;
  let workPackage: string | null = null;
  let agent: string | null = null;
  let after: string | null = null;
  for (const part of parts.slice(1)) {
    const branchMatch = /^branch\s+(.+)$/i.exec(part);
    if (branchMatch?.[1] !== undefined) {
      branch = branchMatch[1];
      continue;
    }
    const pieces = part.split(/\s*,\s*/);
    const first = pieces.shift();
    if (first !== undefined && /^WP\d+$/i.test(first)) {
      workPackage = first.toUpperCase();
      for (const piece of pieces) {
        const waits = /^after\s+(.+)$/i.exec(piece);
        if (waits?.[1] !== undefined) after = waits[1];
        else agent = piece;
      }
    }
  }
  const rows: PlanRow[] = [];
  for (const line of rest) {
    const match = ROW.exec(line);
    if (match?.[1] === undefined || match[2] === undefined) continue;
    const [name = '', ...noteParts] = match[2].split(/\s{2,}/);
    const { text, refs } = splitTrailingRefs(noteParts.join('  '));
    rows.push({
      mark: match[1] as PlanMark,
      name: name.trim(),
      note: text,
      refs,
    });
  }
  return { alias, branch, workPackage, agent, after, rows };
}

function parseChanges(lines: readonly string[]): readonly PlanRepo[] {
  const repos: PlanRepo[] = [];
  let block: string[] | null = null;
  for (const line of lines) {
    if (FENCE.test(line)) {
      if (block === null) {
        block = [];
      } else {
        const repo = parseRepo(block);
        if (repo !== null) repos.push(repo);
        block = null;
      }
    } else if (block !== null) {
      block.push(line);
    }
  }
  return repos;
}

function parseDecisions(lines: readonly string[]): readonly PlanDecisionItem[] {
  const items: PlanDecisionItem[] = [];
  let current: {
    id: string;
    title: string;
    questions: string[];
    why: string[];
    rejected: string[];
    notes: string[][];
    last: string[] | null;
  } | null = null;
  const close = (): void => {
    if (current === null) return;
    items.push({
      id: current.id,
      title: current.title,
      questions: current.questions,
      why: current.why.length > 0 ? joinLines(current.why) : null,
      rejected:
        current.rejected.length > 0 ? joinLines(current.rejected) : null,
      notes: current.notes.map(joinLines),
    });
    current = null;
  };
  for (const line of lines) {
    const head = DECISION_HEAD.exec(line.trim());
    if (head?.[1] !== undefined && head[2] !== undefined) {
      close();
      const questions: string[] = [];
      const title = head[2]
        .replace(REF_GROUP, (whole, group: string) => {
          const ids = group.split(/\s*,\s*/);
          if (!ids.every((id) => id.startsWith('Q'))) return whole;
          questions.push(...ids);
          return '';
        })
        .replace(/\s+/g, ' ')
        .replace(/[\s.]+$/, '')
        .trim();
      current = {
        id: head[1],
        title,
        questions,
        why: [],
        rejected: [],
        notes: [],
        last: null,
      };
      continue;
    }
    if (current === null || line.trim() === '') continue;
    const bullet = BULLET.exec(line.trim());
    if (bullet?.[1] !== undefined && !/^\s{2,}/.test(line)) {
      const why = /^why:\s*(.*)$/i.exec(bullet[1]);
      const rejected = /^rejected:\s*(.*)$/i.exec(bullet[1]);
      if (why?.[1] !== undefined) {
        current.why = [why[1]];
        current.last = current.why;
      } else if (rejected?.[1] !== undefined) {
        current.rejected = [rejected[1]];
        current.last = current.rejected;
      } else {
        const note = [bullet[1]];
        current.notes.push(note);
        current.last = note;
      }
    } else {
      current.last?.push(line);
    }
  }
  close();
  return items;
}

function cellsOf(line: string): string[] {
  return line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isTableRule(line: string): boolean {
  return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);
}

function parseCriteria(lines: readonly string[]): readonly PlanCriterionRow[] {
  const table = lines.filter((line) => line.trim().startsWith('|'));
  const [head, , ...body] = table;
  if (head === undefined || table[1] === undefined || !isTableRule(table[1]))
    return [];
  const names = cellsOf(head).map((cell) => cell.toLowerCase());
  const column = (name: string): number =>
    names.findIndex((cell) => cell === name);
  const idAt = column('ac');
  const textAt = column('criterion');
  const wpAt = column('wp');
  const testsAt = column('tests');
  if (idAt < 0 || textAt < 0) return [];
  return body.flatMap((line) => {
    const cells = cellsOf(line);
    const id = cells[idAt]?.replace(/[`*]/g, '').trim();
    if (id === undefined || id === '') return [];
    const wp = wpAt < 0 ? undefined : cells[wpAt];
    const tests = testsAt < 0 ? undefined : cells[testsAt];
    return [
      {
        id,
        text: cells[textAt] ?? '',
        workPackages: wp === undefined || wp === '' ? null : wp,
        tests: tests === undefined || tests === '' ? null : tests,
      },
    ];
  });
}

function parseRisks(lines: readonly string[]): readonly PlanRiskItem[] {
  return bulletsOf(lines).map((item) => {
    const match = RISK_ITEM.exec(item);
    return match?.[1] !== undefined && match[2] !== undefined
      ? { id: match[1], text: match[2] }
      : { id: null, text: item };
  });
}

/** How many tests the tables below the rule name: the backticked names in the rows that start with an `AC`. */
function countTests(lines: readonly string[]): number {
  let count = 0;
  for (const line of lines) {
    if (!/^\s*\|\s*AC\d+/i.test(line)) continue;
    const cells = cellsOf(line);
    count += (
      cells
        .slice(1)
        .join(' ')
        .match(/`[^`]+`/g) ?? []
    ).length;
  }
  return count;
}

const EMPTY: PlanOutline = {
  structured: false,
  title: null,
  sections: [],
  implementer: null,
  summary: [],
  checks: [],
  repos: [],
  decisions: [],
  notIn: [],
  criteria: [],
  risks: [],
  none: null,
  workPackages: [],
};

/**
 * Reads `text` as the outline of the Cartographer's plan. A plan without an "In short" section is not structured: the
 * rest of the outline is empty and the plan should be shown as it is.
 */
export function parsePlan(text: string | null): PlanOutline {
  if (text === null) return EMPTY;
  const lines = text.split(/\r?\n/);
  const rule = splitOutsideFences(lines, (line) => RULE.test(line))[0];
  const above = rule === undefined ? lines : lines.slice(0, rule.at);
  const below = rule === undefined ? [] : lines.slice(rule.at + 1);
  const title =
    above.map((line) => TITLE.exec(line)?.[1]).find(Boolean) ?? null;

  const breaks = splitOutsideFences(above, (line) =>
    SECTION_HEADING.test(line)
  );
  let none: string | null = null;
  const sections: PlanSection[] = [];
  breaks.forEach(({ at, line }, index) => {
    const heading = SECTION_HEADING.exec(line)?.[1] ?? '';
    const end = breaks[index + 1]?.at ?? above.length;
    const body = above.slice(at + 1, end).filter((row) => {
      const found = NONE_LINE.exec(row.trim());
      if (found?.[1] === undefined) return true;
      none = found[1];
      return false;
    });
    sections.push({
      id: planSectionId(heading),
      heading,
      kind: KINDS[heading.toLowerCase()] ?? 'other',
      markdown: body.join('\n').trim(),
    });
  });
  if (!sections.some((section) => section.kind === 'short')) return EMPTY;

  const bodyOf = (kind: PlanSectionKind): string[] =>
    (sections.find((section) => section.kind === kind)?.markdown ?? '').split(
      '\n'
    );
  const { summary, checks } = parseChecks(bodyOf('short'));
  const repos = parseChanges(bodyOf('changes'));

  const belowBreak = splitOutsideFences(below, (line) =>
    SECTION_HEADING.test(line)
  )[0];
  const belowBody =
    belowBreak === undefined ? below : below.slice(belowBreak.at + 1);
  const heading = SECTION_HEADING.exec(belowBreak?.line ?? '')?.[1];
  const implementerText = belowBody.join('\n').trim();
  const implementer: PlanImplementer | null =
    implementerText === ''
      ? null
      : {
          id: planSectionId(heading ?? 'For the implementer and the reviewer'),
          heading: heading ?? 'For the implementer and the reviewer',
          markdown: implementerText,
          tests: countTests(belowBody),
        };

  const packages = new Set<string>();
  for (const repo of repos)
    if (repo.workPackage !== null) packages.add(repo.workPackage);
  for (const line of belowBody) {
    const found = /^\*\*\s*(WP\d+)\b/.exec(line.trim());
    if (found?.[1] !== undefined) packages.add(found[1]);
  }

  return {
    structured: true,
    title,
    sections,
    implementer,
    summary,
    checks,
    repos,
    decisions: parseDecisions(bodyOf('decisions')),
    notIn: bulletsOf(bodyOf('not-in')),
    criteria: parseCriteria(bodyOf('criteria')),
    risks: parseRisks(bodyOf('risks')),
    none,
    workPackages: [...packages].sort(),
  };
}

/** What a revision did to one numbered item of the plan. */
export interface PlanChange {
  readonly kind: 'changed' | 'new' | 'removed';
  readonly id: string;
  readonly text: string;
}

/** What differs between two revisions of the plan. */
export interface PlanDelta {
  /** The decisions, criteria and risks that changed, are new or are gone. */
  readonly changes: readonly PlanChange[];
  /** The ids of the sections whose content changed. */
  readonly sections: ReadonlySet<string>;
  /** The ids of the numbered items (`D2`, `AC1`) that changed or are new. */
  readonly items: ReadonlySet<string>;
}

interface Numbered {
  readonly id: string;
  readonly text: string;
  readonly key: string;
}

function numbered(outline: PlanOutline): readonly Numbered[] {
  return [
    ...outline.decisions.map((d) => ({
      id: d.id,
      text: d.title,
      key: JSON.stringify([d.title, d.questions, d.why, d.rejected, d.notes]),
    })),
    ...outline.criteria.map((c) => ({
      id: c.id,
      text: c.text,
      key: JSON.stringify([c.text, c.workPackages, c.tests]),
    })),
    ...outline.risks.flatMap((r) =>
      r.id === null ? [] : [{ id: r.id, text: r.text, key: r.text }]
    ),
  ];
}

function normalised(markdown: string): string {
  return markdown.replace(/\s+/g, ' ').trim();
}

/**
 * What the plan `next` changed since `previous`: the numbered items (decisions, criteria, risks) that changed, are new
 * or are gone, and the sections whose text differs. Null when either plan is not structured: nothing is marked rather
 * than everything.
 */
export function planDelta(
  previous: PlanOutline,
  next: PlanOutline
): PlanDelta | null {
  if (!previous.structured || !next.structured) return null;
  const before = new Map(numbered(previous).map((item) => [item.id, item]));
  const after = numbered(next);
  const changes: PlanChange[] = [];
  const items = new Set<string>();
  for (const item of after) {
    const old = before.get(item.id);
    if (old === undefined) changes.push({ kind: 'new', ...pick(item) });
    else if (old.key !== item.key)
      changes.push({ kind: 'changed', ...pick(item) });
    else continue;
    items.add(item.id);
  }
  const kept = new Set(after.map((item) => item.id));
  for (const [id, item] of before)
    if (!kept.has(id)) changes.push({ kind: 'removed', ...pick(item) });

  const old = new Map(
    previous.sections.map((s) => [s.id, normalised(s.markdown)])
  );
  const sections = new Set<string>();
  for (const section of next.sections)
    if (old.get(section.id) !== normalised(section.markdown))
      sections.add(section.id);
  if (
    normalised(previous.implementer?.markdown ?? '') !==
      normalised(next.implementer?.markdown ?? '') &&
    next.implementer !== null
  )
    sections.add(next.implementer.id);
  return { changes, sections, items };
}

function pick(item: Numbered): Pick<PlanChange, 'id' | 'text'> {
  return { id: item.id, text: item.text };
}

/** One piece of a line of plan text. */
export type PlanInline =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'code'; readonly text: string }
  | { readonly kind: 'bold'; readonly text: string }
  | { readonly kind: 'ref'; readonly text: string };

const INLINE = new RegExp(
  `\`?\\(\\s*(${ID}(?:\\s*,\\s*${ID})*)\\s*\\)\`?|\`([^\`]+)\`|\\*\\*(.+?)\\*\\*`,
  'g'
);

/**
 * A line of plan text as pieces: plain text, `code`, **bold**, and the ids it cites (`(AC1, D2)` becomes two refs, with
 * the parentheses dropped). Nothing is HTML: the caller draws each piece as text.
 */
export function planInline(text: string): readonly PlanInline[] {
  const pieces: PlanInline[] = [];
  let from = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > from)
      pieces.push({ kind: 'text', text: text.slice(from, match.index) });
    if (match[1] !== undefined) {
      for (const id of match[1].split(/\s*,\s*/))
        pieces.push({ kind: 'ref', text: id });
    } else if (match[2] !== undefined) {
      pieces.push({ kind: 'code', text: match[2] });
    } else if (match[3] !== undefined) {
      pieces.push({ kind: 'bold', text: match[3] });
    }
    from = match.index + match[0].length;
  }
  if (from < text.length) pieces.push({ kind: 'text', text: text.slice(from) });
  return pieces;
}

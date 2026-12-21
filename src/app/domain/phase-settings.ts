/**
 * Team settings › Phases in words: the phases and their fields, reading what an admin types (AIU, minutes), which
 * changes raise a cap, and what one entry of the phases' history says. Pure.
 */

import { formatAiu, parseAiu } from './aiu';
import { isRecord } from './records';

/** A field of a phase the team settings can set, as the API names it. */
export type PhaseField =
  | 'model'
  | 'reasoningEffort'
  | 'budgetNanoAiu'
  | 'timeoutSeconds'
  | 'ciWaitMinutes';

/** The phases in words, in the order a story meets them; a phase the deployment adds keeps its own name. */
const PHASE_NAMES: Readonly<Record<string, string>> = {
  planning: 'Planning',
  design: 'Design intake',
  implementation: 'Implementation',
  pr_review: 'Review',
  refinement: 'Pre-refinement',
  diagnosis: 'Halt diagnosis',
  knowledge: 'Business-rule review',
  meeting_story: 'Story drafts',
  reproduce: 'Defect reproduction',
  acceptance: 'Acceptance evaluation',
};

/** The fields as a sentence of the history names them. */
const FIELD_WORDS: Readonly<Record<string, string>> = {
  model: 'model',
  reasoningEffort: 'effort',
  budgetNanoAiu: 'AIU cap per run',
  timeoutSeconds: 'timeout',
  ciWaitMinutes: 'wait for CI',
} satisfies Record<PhaseField, string>;

/** A phase's name, for the page. */
export function phaseName(phase: string): string {
  return PHASE_NAMES[phase] ?? phase;
}

/**
 * The AIU cap of one run of `phase`, in nano-AIU, as Team settings › Phases set it; null when the phases do not list
 * it. A dialog that spends AIU shows it before the person confirms.
 */
export function phaseCapNanoAiu(
  phases: readonly {
    readonly phase: string;
    readonly runsOn: { readonly budgetNanoAiu: number | null };
  }[],
  phase: string
): number | null {
  return phases.find((p) => p.phase === phase)?.runsOn.budgetNanoAiu ?? null;
}

/** The phases of a story, before the agents' jobs outside one. */
const STORY_PHASES = ['planning', 'design', 'implementation', 'pr_review'];

/** Whether a phase runs inside a story (its runs spend the story's budget), not as one of the agents' jobs. */
export function isStoryPhase(phase: string): boolean {
  return STORY_PHASES.includes(phase);
}

/** Where a phase's MCP servers come from, as the API says it. */
export type McpSourceLike = 'deployment' | 'built_in' | 'profile' | 'none';

/**
 * The MCP servers a phase's runs get, in words: those the deployment's phase configuration names (the chart, so read
 * only here), the built-in ones, the agent profile's own, or none.
 */
export function mcpServersLabel(mcp: {
  readonly from: McpSourceLike;
  readonly names: readonly string[];
}): string {
  switch (mcp.from) {
    case 'deployment':
      return `MCP servers: ${mcp.names.join(', ')} (set by the deployment)`;
    case 'built_in':
      return `MCP servers: ${mcp.names.join(', ')} (built in)`;
    case 'profile':
      return "MCP servers: the agent profile's own";
    case 'none':
      return 'MCP servers: none';
  }
}

/** "planner: Jira, Confluence": an agent profile's MCP servers. */
export function agentMcpLabel(agent: {
  readonly agent: string;
  readonly servers: readonly string[];
}): string {
  return `${agent.agent}: ${agent.servers.join(', ')}`;
}

/** The shortest and longest timeout the API takes, in minutes: one minute and one day. */
export const MIN_TIMEOUT_MINUTES = 1;
export const MAX_TIMEOUT_MINUTES = 24 * 60;
/** The longest wait for CI the API takes, in minutes: one week. */
export const MAX_CI_WAIT_MINUTES = 7 * 24 * 60;
/** The smallest AIU cap the API takes: 0.1 AIU. */
export const MIN_BUDGET_NANO_AIU = 100_000_000;

const WHOLE = /^\d{1,7}$/;

/** A whole number of minutes from `min` to `max` typed by an admin, or why it is refused. */
export function readMinutes(
  typed: string,
  min: number,
  max: number
): { readonly minutes: number } | { readonly problem: string } {
  const text = typed.trim();
  if (!WHOLE.test(text)) return { problem: 'Give a whole number of minutes.' };
  const minutes = Number(text);
  if (minutes < min || minutes > max)
    return { problem: `Give ${min} to ${max} minutes.` };
  return { minutes };
}

/** An AIU cap typed by an admin, in nano-AIU, or why it is refused: at least 0.1 AIU and at most `cap`. */
export function readBudget(
  typed: string,
  capNanoAiu: number
): { readonly nanoAiu: number } | { readonly problem: string } {
  const nanoAiu = parseAiu(typed);
  if (nanoAiu === null)
    return { problem: 'Give an amount of AIU, such as 25 or 2.5.' };
  if (nanoAiu < MIN_BUDGET_NANO_AIU)
    return { problem: `Give at least ${formatAiu(MIN_BUDGET_NANO_AIU)} AIU.` };
  if (nanoAiu > capNanoAiu)
    return { problem: `The most allowed is ${aiuLabel(capNanoAiu)}.` };
  return { nanoAiu };
}

/** "60", "2.5": an amount of AIU without trailing zeros, as an admin types it. */
export function aiuNumber(nanoAiu: number): string {
  const text = formatAiu(nanoAiu, 9);
  return text.includes('.') ? text.replace(/\.?0+$/, '') : text;
}

/** "60 AIU", "2.5 AIU": an amount without trailing zeros. */
export function aiuLabel(nanoAiu: number): string {
  return `${aiuNumber(nanoAiu)} AIU`;
}

/** "15 min", "1 h", "1 h 30 min". */
export function minutesLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** One phase's cap before and after a change, by phase. */
export interface CapChange {
  readonly phase: string;
  readonly from: number;
  readonly to: number;
}

/** The changes that raise a phase's cap: saving them asks the admin to confirm the AIU each run may then spend. */
export function capsRaised(changes: readonly CapChange[]): CapChange[] {
  return changes.filter((c) => c.to > c.from);
}

/** A value of a field in words, for the history: null is the deployment's. */
function valueWords(field: string, value: unknown): string {
  if (value === null || value === undefined) return 'the deployment’s';
  if (typeof value === 'object') return JSON.stringify(value);
  if (typeof value !== 'number') return String(value);
  if (field === 'budgetNanoAiu') return aiuLabel(value);
  if (field === 'timeoutSeconds') return minutesLabel(Math.round(value / 60));
  if (field === 'ciWaitMinutes') return minutesLabel(value);
  return String(value);
}

/** The ids of a catalogue in the history, or "the built-in list". */
function catalogWords(value: unknown): string {
  return Array.isArray(value)
    ? value.filter((id) => typeof id === 'string').join(', ')
    : 'the built-in list';
}

/** A model, with its reasoning effort when it has one: "gpt-5.6-luna (high)". */
function modelWithEffort(model: string, effort: unknown): string {
  return typeof effort === 'string' ? `${model} (${effort})` : model;
}

/** A plan panel of the history in words, as its planners and its judge; null when the value is not one. */
function panelParts(
  value: unknown
): { readonly planners: string; readonly judge: string } | null {
  if (!isRecord(value)) return null;
  const panelists = value['panelists'];
  const judge = value['judge'];
  if (!Array.isArray(panelists) || !isRecord(judge)) return null;
  const planners = panelists.flatMap((p: unknown) =>
    isRecord(p) && typeof p['model'] === 'string'
      ? [modelWithEffort(p['model'], p['reasoningEffort'])]
      : []
  );
  const judgeModels = Array.isArray(judge['models'])
    ? judge['models'].filter((m): m is string => typeof m === 'string')
    : [];
  if (planners.length === 0 || judgeModels.length === 0) return null;
  return {
    planners: planners.join(', '),
    judge: modelWithEffort(judgeModels.join(' or '), judge['reasoningEffort']),
  };
}

/** A whole plan panel in words: "2 planners (a, b (high)), judge c". */
function panelWords(value: unknown): string {
  if (value === null || value === undefined) return 'the default panel';
  const parts = panelParts(value);
  if (parts === null) return 'a panel this page cannot read';
  const count = parts.planners.split(', ').length;
  return `${count} planner${count === 1 ? '' : 's'} (${parts.planners}), judge ${parts.judge}`;
}

/**
 * A change of the plan panel in words. Between two saved panels it names only the part that changed, "Plan panel
 * planners: a, b → a, b, c"; to or from the default panel it names the whole panel.
 */
function planPanelWords(from: unknown, to: unknown): string[] {
  const before = panelParts(from);
  const after = panelParts(to);
  if (before === null || after === null)
    return [`Plan panel: ${panelWords(from)} → ${panelWords(to)}`];
  const words: string[] = [];
  if (before.planners !== after.planners)
    words.push(`Plan panel planners: ${before.planners} → ${after.planners}`);
  if (before.judge !== after.judge)
    words.push(`Plan panel judge: ${before.judge} → ${after.judge}`);
  return words.length === 0 ? ['Saved the plan panel'] : words;
}

/** What one Phases entry of the settings history says happened, or undefined for an entry of another section. */
export function describePhaseEvent(
  type: string,
  payload: unknown
): string | undefined {
  if (type === 'phase_settings.defaults_kept')
    return 'Kept the defaults (from Setup)';
  if (type !== 'phase_settings.updated') return undefined;
  const p = isRecord(payload) ? payload : {};
  const changes = p['changes'];
  const words = isRecord(changes)
    ? Object.entries(changes).flatMap(([key, change]) => {
        if (!isRecord(change)) return [];
        if (key === 'models')
          return [
            `Models: ${catalogWords(change['from'])} → ${catalogWords(change['to'])}`,
          ];
        if (key === 'planPanel')
          return planPanelWords(change['from'], change['to']);
        const [phase = key, field = ''] = key.split('.');
        const name = FIELD_WORDS[field] ?? field;
        const subject =
          name === '' ? phaseName(phase) : `${phaseName(phase)} ${name}`;
        return [
          `${subject}: ${valueWords(field, change['from'])} → ${valueWords(field, change['to'])}`,
        ];
      })
    : [];
  const text = words.length === 0 ? 'Saved the phases' : words.join('; ');
  return p['confirmSpend'] === true
    ? `${text} (confirmed the higher AIU cap)`
    : text;
}

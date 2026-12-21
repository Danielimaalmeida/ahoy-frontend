/**
 * The Flow tab's graph: the eight delivery phases in three lanes (Plan, Build, Deliver, the columns of In progress),
 * each phase a node with its crew, its state, its runs and what they spent, what it left, the send-backs of its gate
 * and, for implementation, its work packages with their steps and the order their dependencies set. Everything comes from what the voyage page already reads: the story,
 * its runs, its gate records and its state. Nothing here is fetched or decided.
 */
import type { StoryStateView } from '@core/api/story-state';
import type { GateRecord, Run, Story } from '@core/api/types';
import { actorLabel } from '@domain/identifiers';
import { crewLabel } from '@domain/models';
import { PHASES, phaseLabel } from '@domain/phases';
import {
  packageStatusView,
  type PackageRow,
} from '../../context/work-packages';

/** What a node is: an agent's phase, a person's decision, or the end. */
export type FlowNodeKind = 'agent' | 'gate' | 'end';

/**
 * Where a node stands: `done`, `active` (a run is on, or queued), `waiting` (on a person), `stopped` (halted, blocked or
 * cancelled there) or `next` (not reached).
 */
export type FlowNodeState = 'done' | 'active' | 'waiting' | 'stopped' | 'next';

/** Where one step of a package stands. */
export type PackageStepState = 'done' | 'on' | 'failed' | 'todo';

/** One step of a package: writing the code, Ahoy's checks of its report, its pull request. */
export interface PackageStep {
  readonly name: 'Code' | 'Checks' | 'PR';
  readonly state: PackageStepState;
}

/** One work package of the implementation node. */
export interface FlowPackage {
  readonly id: string;
  readonly repo: string;
  /** The badge: "Running", "Attempt 2", "Done", "Not started", ... */
  readonly label: string;
  readonly tone: 'neutral' | 'active' | 'ok' | 'warn' | 'bad';
  readonly active: boolean;
  /** Its pull request number, once the harness recorded one. */
  readonly pr: number | null;
  /** How many runs it had. */
  readonly attempts: number;
  /** It is being redone: a run's report or a reviewer sent it back (`rework_note`) and it is not done. */
  readonly rework: boolean;
  /** Its dependencies that are not done yet, while it is not running. */
  readonly waitingOn: readonly string[];
  readonly dependsOn: readonly string[];
  /** 0 for a package that depends on none of the others, else one more than the deepest it depends on. */
  readonly level: number;
  readonly steps: readonly PackageStep[];
  /** What it is doing or where it stands, in one line; empty before it starts. */
  readonly doing: string;
  readonly spentNanoAiu: number;
}

/** One phase of the graph. */
export interface FlowNode {
  /** The API phase (`plan_review`); also the element id suffix. */
  readonly phase: string;
  readonly label: string;
  readonly kind: FlowNodeKind;
  /** Who works or decides here: the crew member, the person who decided the gate, "You decide" or "Ahoy". */
  readonly who: string;
  readonly state: FlowNodeState;
  /** The state in words, as the badge shows it ("Done", "Needs decision", "Approved"). */
  readonly stateLabel: string;
  /** The runs of this phase, oldest first. */
  readonly runs: readonly Run[];
  readonly spentNanoAiu: number;
  /** For a gate: how many times it sent the work back. */
  readonly sendBacks: number;
  /** What the phase left or waits for, in one line ("4 packages in 3 repos"); null when there is nothing to say. */
  readonly outcome: string | null;
  /** For implementation: its packages, in plan order. */
  readonly packages: readonly FlowPackage[];
}

/** A lane: a group of phases in a row. */
export interface FlowLane {
  readonly id: 'plan' | 'build' | 'deliver';
  readonly label: string;
  /** "Intake → Design". */
  readonly route: string;
  readonly nodes: readonly FlowNode[];
  readonly spentNanoAiu: number;
}

/** A line between two nodes; `back` is a gate sending work back. */
export interface FlowLink {
  readonly from: string;
  readonly to: string;
  readonly kind: 'done' | 'next' | 'live' | 'you' | 'back';
  /** For `back`: "Sent back ×2". */
  readonly label?: string;
}

/** The whole graph. */
export interface FlowGraph {
  readonly lanes: readonly FlowLane[];
  readonly links: readonly FlowLink[];
  /** The node the voyage stands at; null when it is done or the phase is unknown. */
  readonly current: string | null;
}

const LANES: readonly {
  readonly id: FlowLane['id'];
  readonly label: string;
  readonly phases: readonly string[];
}[] = [
  {
    id: 'plan',
    label: 'Plan',
    phases: ['intake', 'planning', 'plan_review', 'design'],
  },
  { id: 'build', label: 'Build', phases: ['implementation', 'pr_review'] },
  { id: 'deliver', label: 'Deliver', phases: ['delivery_gate', 'done'] },
];

/** The human gates, the gate key each decides and the phase a send-back returns to. */
const GATES: Readonly<
  Record<string, { readonly key: string; readonly back: string }>
> = {
  plan_review: { key: 'plan_accepted', back: 'planning' },
  delivery_gate: { key: 'delivery_accepted', back: 'implementation' },
};

/** What the graph is drawn from. */
export interface FlowInput {
  readonly story: Story;
  readonly runs: readonly Run[];
  readonly gates: readonly GateRecord[];
  readonly state: StoryStateView | null;
  /** The work packages with their runs (`packageRows`); empty before the plan is approved. */
  readonly packages: readonly PackageRow[];
  /** For a blocked voyage, the phase it stopped in (G12). */
  readonly stoppedAt: string | null;
  /** How many questions wait for an answer. */
  readonly openQuestions: number;
}

/** The node's element id: stable, so links and the selection can name it. */
export function flowNodeId(phase: string): string {
  return `flow-${phase}`;
}

/** A package's element id; characters an id cannot hold become `-`. */
export function flowPackageId(id: string): string {
  return `flow-pkg-${id.replace(/[^A-Za-z0-9_-]/g, '-')}`;
}

/** "1 package", "3 packages". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** The phase the voyage stands at, as an index in {@link PHASES}; -1 when unknown. */
function positionOf(story: Story, stoppedAt: string | null): number {
  const phase = story.phase === 'blocked' ? (stoppedAt ?? '') : story.phase;
  return PHASES.findIndex((p) => p === phase);
}

/** The state of the node the voyage stands at, from the story's status. */
function currentState(story: Story): FlowNodeState {
  if (story.phase === 'blocked') return 'stopped';
  switch (story.status) {
    case 'running':
    case 'ready':
      return 'active';
    case 'awaiting_input':
    case 'awaiting_decision':
      return 'waiting';
    case 'halted':
    case 'cancelled':
      return 'stopped';
    case 'terminal':
      return 'done';
  }
}

/** The last person's decision recorded for a gate key, if any. */
function lastDecision(
  gates: readonly GateRecord[],
  key: string
): GateRecord | null {
  let last: GateRecord | null = null;
  for (const record of gates) {
    if (record.source !== 'human' || record.gate !== key) continue;
    if (last === null || record.createdAt >= last.createdAt) last = record;
  }
  return last;
}

function stateLabel(
  kind: FlowNodeKind,
  state: FlowNodeState,
  story: Story,
  decision: GateRecord | null
): string {
  switch (state) {
    case 'done':
      if (kind === 'gate') {
        return decision?.outcome === 'approve' || decision === null
          ? 'Approved'
          : 'Decided';
      }
      return 'Done';
    case 'active':
      return story.status === 'ready' ? 'Queued' : 'Running';
    case 'waiting':
      return story.status === 'awaiting_input'
        ? 'Needs answers'
        : 'Needs decision';
    case 'stopped':
      if (story.phase === 'blocked') return 'Blocked';
      return story.status === 'cancelled' ? 'Cancelled' : 'Halted';
    case 'next':
      return 'Not started';
  }
}

function whoOf(
  phase: string,
  kind: FlowNodeKind,
  state: FlowNodeState,
  decision: GateRecord | null,
  runs: readonly Run[]
): string {
  if (kind === 'end') return 'Ahoy';
  if (kind === 'gate') {
    if (state === 'done' && decision !== null)
      return actorLabel(decision.actor);
    return 'You decide';
  }
  const agent = runs.at(-1)?.agent;
  if (phase === 'pr_review') return crewLabel('review', agent);
  return crewLabel(phase, agent);
}

/** Report statuses that send a package back to its code: Ahoy's checks did not accept it. */
const FAILED_REPORTS: readonly string[] = [
  'blocked',
  'unverified',
  'failed',
  'stalled',
];

/** Each package's level: 0 without dependencies among the packages, else one more than the deepest it waits on. */
function levelsOf(rows: readonly PackageRow[]): Map<string, number> {
  const deps = new Map(rows.map((row) => [row.pkg.id, row.pkg.dependsOn]));
  const levels = new Map<string, number>();
  const visit = (id: string, seen: ReadonlySet<string>): number => {
    const known = levels.get(id);
    if (known !== undefined) return known;
    // A cycle, or a dependency outside the plan, adds no level.
    const own = (deps.get(id) ?? []).filter(
      (dep) => deps.has(dep) && !seen.has(dep)
    );
    const level =
      own.length === 0
        ? 0
        : 1 + Math.max(...own.map((dep) => visit(dep, new Set([...seen, id]))));
    levels.set(id, level);
    return level;
  };
  for (const row of rows) visit(row.pkg.id, new Set());
  return levels;
}

function stepsOf(row: PackageRow, pr: number | null): readonly PackageStep[] {
  const done = row.pkg.status === 'done';
  const report = row.lastReport?.status ?? null;
  const failed = report !== null && FAILED_REPORTS.includes(report);
  const code: PackageStepState = done
    ? 'done'
    : row.active
      ? 'on'
      : report !== null
        ? 'done'
        : 'todo';
  const checks: PackageStepState =
    done || report === 'ready' ? 'done' : failed ? 'failed' : 'todo';
  const steps: PackageStep[] = [
    { name: 'Code', state: code },
    { name: 'Checks', state: checks },
  ];
  if (row.pkg.openPr) {
    steps.push({ name: 'PR', state: pr !== null ? 'done' : 'todo' });
  }
  return steps;
}

function doingOf(
  row: PackageRow,
  pr: number | null,
  attempts: number,
  rework: boolean
): string {
  if (row.pkg.status === 'done') {
    return pr !== null ? `Done, pull request #${pr}` : 'Done';
  }
  if (row.active) {
    if (rework) return `Redoing it: ${row.pkg.reworkNote ?? ''}`.trim();
    return attempts > 1 ? `Attempt ${attempts} is running` : 'Writing the code';
  }
  if (row.waitingOn.length > 0) return `Waits on ${row.waitingOn.join(', ')}`;
  if (row.reason !== null) return row.reason;
  // Not started: the badge already says so.
  return row.pkg.status === 'pending' && attempts === 0 ? '' : row.status.label;
}

function packagesOf(
  rows: readonly PackageRow[],
  state: StoryStateView | null
): FlowPackage[] {
  const prs = new Map(
    (state?.pullRequests ?? []).map((pr) => [pr.repo, pr.number ?? null])
  );
  const levels = levelsOf(rows);
  return rows.map((row) => {
    const view = packageStatusView(row.pkg.status);
    const pr = row.pkg.openPr ? (prs.get(row.pkg.repo) ?? null) : null;
    const attempts = row.runs.length;
    const rework =
      row.pkg.status !== 'done' &&
      row.pkg.reworkNote !== undefined &&
      row.pkg.reworkNote.trim() !== '';
    const label = row.active
      ? attempts > 1
        ? `Attempt ${attempts}`
        : 'Running'
      : row.waitingOn.length > 0 && row.pkg.status !== 'done'
        ? 'Waiting'
        : view.label;
    return {
      id: row.pkg.id,
      repo: row.pkg.repo,
      label,
      tone: row.active ? 'active' : view.tone,
      active: row.active,
      pr,
      attempts,
      rework,
      waitingOn: row.active ? [] : row.waitingOn,
      dependsOn: row.pkg.dependsOn,
      level: levels.get(row.pkg.id) ?? 0,
      steps: stepsOf(row, pr),
      doing: doingOf(row, pr, attempts, rework),
      spentNanoAiu: row.runs.reduce(
        (sum, r) => sum + (r.run?.usage.nanoAiu ?? 0),
        0
      ),
    };
  });
}

/** What a phase left or waits for, in one line. */
function outcomeOf(
  phase: string,
  state: FlowNodeState,
  stateLabelText: string,
  sendBacks: number,
  input: FlowInput
): string | null {
  if (
    state === 'waiting' &&
    input.story.status === 'awaiting_input' &&
    input.openQuestions > 0
  ) {
    return `${plural(input.openQuestions, 'question')} for you`;
  }
  if (phase === 'planning' && state === 'done' && input.packages.length > 0) {
    const repos = new Set(input.packages.map((row) => row.pkg.repo)).size;
    return `${plural(input.packages.length, 'package')} in ${plural(repos, 'repo')}`;
  }
  if (stateLabelText === 'Approved' && sendBacks > 0) {
    return `Approved in round ${sendBacks + 1}`;
  }
  return null;
}

/** Builds the graph of a voyage. */
export function flowGraph(input: FlowInput): FlowGraph {
  const { story, state } = input;
  const at = positionOf(story, input.stoppedAt);
  const delivered = story.phase === 'done';
  const runsByPhase = new Map<string, Run[]>();
  for (const run of [...input.runs].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt)
  )) {
    const list = runsByPhase.get(run.phase) ?? [];
    list.push(run);
    runsByPhase.set(run.phase, list);
  }

  const nodeOf = (phase: string): FlowNode => {
    const index = PHASES.findIndex((p) => p === phase);
    const gate = Object.hasOwn(GATES, phase) ? GATES[phase] : undefined;
    const kind: FlowNodeKind =
      phase === 'done' ? 'end' : gate !== undefined ? 'gate' : 'agent';
    let nodeState: FlowNodeState;
    if (delivered) nodeState = 'done';
    else if (at === -1) nodeState = 'next';
    else if (index < at) nodeState = 'done';
    else if (index === at) nodeState = currentState(story);
    else nodeState = 'next';
    const runs = runsByPhase.get(phase) ?? [];
    const decision =
      gate !== undefined ? lastDecision(input.gates, gate.key) : null;
    const label = stateLabel(kind, nodeState, story, decision);
    const sendBacks =
      gate !== undefined ? (state?.revisions.get(gate.key) ?? 0) : 0;
    return {
      phase,
      label: phaseLabel(phase),
      kind,
      who: whoOf(phase, kind, nodeState, decision, runs),
      state: nodeState,
      stateLabel: label,
      runs,
      spentNanoAiu: runs.reduce((sum, run) => sum + run.usage.nanoAiu, 0),
      sendBacks,
      outcome: outcomeOf(phase, nodeState, label, sendBacks, input),
      packages:
        phase === 'implementation' ? packagesOf(input.packages, state) : [],
    };
  };

  const lanes: FlowLane[] = LANES.map((lane) => {
    const nodes = lane.phases.map(nodeOf);
    const first = lane.phases[0] ?? '';
    const last = lane.phases.at(-1) ?? '';
    return {
      id: lane.id,
      label: lane.label,
      route: `${phaseLabel(first)} → ${phaseLabel(last)}`,
      nodes,
      spentNanoAiu: nodes.reduce((sum, node) => sum + node.spentNanoAiu, 0),
    };
  });

  const nodes = lanes.flatMap((lane) => lane.nodes);
  const links: FlowLink[] = [];
  for (let i = 1; i < nodes.length; i++) {
    const from = nodes[i - 1];
    const to = nodes[i];
    if (from === undefined || to === undefined) continue;
    let kind: FlowLink['kind'] = 'next';
    if (to.state === 'done' || (from.state === 'done' && to.state !== 'next')) {
      kind =
        to.state === 'waiting'
          ? 'you'
          : to.state === 'active'
            ? 'live'
            : 'done';
    }
    links.push({
      from: flowNodeId(from.phase),
      to: flowNodeId(to.phase),
      kind,
    });
  }
  for (const node of nodes) {
    const gate = Object.hasOwn(GATES, node.phase)
      ? GATES[node.phase]
      : undefined;
    if (gate === undefined || node.sendBacks === 0) continue;
    links.push({
      from: flowNodeId(node.phase),
      to: flowNodeId(gate.back),
      kind: 'back',
      label: `Sent back ×${node.sendBacks}`,
    });
  }

  // Between packages, when there are two or more: a line from each dependency to the package that waits on it.
  const packages = nodes.find((n) => n.phase === 'implementation')?.packages;
  if (packages !== undefined && packages.length > 1) {
    const ids = new Set(packages.map((p) => p.id));
    const doneIds = new Set(
      packages.filter((p) => p.tone === 'ok').map((p) => p.id)
    );
    for (const pkg of packages) {
      for (const dep of pkg.dependsOn) {
        if (!ids.has(dep)) continue;
        links.push({
          from: flowPackageId(dep),
          to: flowPackageId(pkg.id),
          kind: doneIds.has(dep) ? 'done' : 'next',
        });
      }
    }
  }

  const current = delivered || at === -1 ? null : (PHASES[at] ?? null);
  return { lanes, links, current };
}

/**
 * The Flow tab's graph: the eight delivery phases in three lanes (Plan, Build, Deliver, the columns of In progress),
 * each phase a node with its crew, its state, its runs and what they spent, the send-backs of its gate and, for
 * implementation, one sub-node per work package. Everything comes from what the voyage page already reads: the story,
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

/** One work package under the implementation node. */
export interface FlowPackage {
  readonly id: string;
  readonly repo: string;
  readonly label: string;
  readonly tone: 'neutral' | 'active' | 'ok' | 'warn' | 'bad';
  readonly active: boolean;
  /** Its pull request number, once the harness recorded one. */
  readonly pr: number | null;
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
}

/** The node's element id: stable, so links and the selection can name it. */
export function flowNodeId(phase: string): string {
  return `flow-${phase}`;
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

function packagesOf(
  rows: readonly PackageRow[],
  state: StoryStateView | null
): FlowPackage[] {
  const prs = new Map(
    (state?.pullRequests ?? []).map((pr) => [pr.repo, pr.number ?? null])
  );
  return rows.map((row) => {
    const view = packageStatusView(row.pkg.status);
    return {
      id: row.pkg.id,
      repo: row.pkg.repo,
      label: row.active ? 'Running' : view.label,
      tone: row.active ? 'active' : view.tone,
      active: row.active,
      pr: row.pkg.openPr ? (prs.get(row.pkg.repo) ?? null) : null,
    };
  });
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
    return {
      phase,
      label: phaseLabel(phase),
      kind,
      who: whoOf(phase, kind, nodeState, decision, runs),
      state: nodeState,
      stateLabel: stateLabel(kind, nodeState, story, decision),
      runs,
      spentNanoAiu: runs.reduce((sum, run) => sum + run.usage.nanoAiu, 0),
      sendBacks: gate !== undefined ? (state?.revisions.get(gate.key) ?? 0) : 0,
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

  const current = delivered || at === -1 ? null : (PHASES[at] ?? null);
  return { lanes, links, current };
}

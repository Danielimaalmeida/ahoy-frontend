/**
 * The In progress page in words (`ahoy-hosted` design §5 "In progress"): which column a story goes in, whose turn it is,
 * what is happening inside its phase, and how its pull requests and environments stand. Pure: no clock, no I/O.
 */
import { explainHalt } from './halt';
import { readinessPresentation } from './harness-fit';
import type { PHASES } from './phases';
import { leaseStateLabel, type LeaseState } from './slot-deploys';
import type { BacklogReadiness, StoryStatus } from './types';

/** The board's columns, left to right. */
export const FLOW_COLUMNS = [
  'ready',
  'plan',
  'build',
  'deliver',
  'done',
] as const;
export type FlowColumn = (typeof FLOW_COLUMNS)[number];

/** Each column's heading and the line under it. */
export const FLOW_COLUMN_WORDS: Readonly<
  Record<FlowColumn, { readonly heading: string; readonly sub: string }>
> = {
  ready: { heading: 'Ready to start', sub: 'In Jira, not yet in Ahoy' },
  plan: { heading: 'Plan', sub: 'Intake → planning → plan review → design' },
  build: { heading: 'Build', sub: 'Implementation → PR review' },
  deliver: { heading: 'Deliver', sub: 'Acceptance test → delivery gate' },
  done: { heading: 'Done', sub: 'Delivered lately' },
};

/** The column of each phase; `blocked` is in Build, since only the rework and CI fix ceilings stop a story there. */
const COLUMN_OF_PHASE = {
  intake: 'plan',
  planning: 'plan',
  plan_review: 'plan',
  design: 'plan',
  implementation: 'build',
  pr_review: 'build',
  delivery_gate: 'deliver',
  done: 'done',
  blocked: 'build',
} as const satisfies Record<(typeof PHASES)[number] | 'blocked', FlowColumn>;

/** Whether a story is blocked at a ceiling: `terminal` at `blocked`, until a person unblocks it. */
export function isBlocked(story: {
  readonly phase: string;
  readonly status: StoryStatus;
}): boolean {
  return story.status === 'terminal' && story.phase === 'blocked';
}

/** The column of a voyage: its phase's, `done` once delivered; a phase the page does not know goes in Plan. */
export function flowColumn(story: {
  readonly phase: string;
  readonly status: StoryStatus;
}): FlowColumn {
  if (story.status === 'terminal' && story.phase === 'done') return 'done';
  const known: Readonly<Record<string, FlowColumn>> = COLUMN_OF_PHASE;
  return known[story.phase] ?? 'plan';
}

/** What the page reads of one voyage (`FlowItem`), so that a test can build one by hand. */
export interface FlowFacts {
  readonly story: {
    readonly phase: string;
    readonly status: StoryStatus;
    readonly haltReason: string | null;
  };
  readonly openQuestions: number;
  readonly workPackages: {
    readonly total: number;
    readonly done: number;
    readonly awaitingCi: number;
    readonly inProgress: number;
    readonly stuck: number;
  };
  readonly slot: { readonly state: string; readonly slotKey: string } | null;
  readonly acceptance: {
    readonly status: string;
    readonly passed: number;
    readonly total: number;
    readonly slotKey: string;
  } | null;
}

/** Whose turn it is: a person's, Ahoy's, nobody's while CI or a slot works, or nobody's because it is halted. */
export type FlowTurn = 'you' | 'ahoy' | 'wait' | 'halted' | 'done';

/** The voyage's turn, with the words the card shows for it. */
export interface TurnWords {
  readonly turn: FlowTurn;
  readonly label: string;
}

const busySlot = (facts: FlowFacts): boolean =>
  facts.acceptance?.status === 'queued' ||
  facts.acceptance?.status === 'running' ||
  facts.slot?.state === 'queued' ||
  facts.slot?.state === 'deploying';

/** Whose turn it is on a voyage, and in which words. */
export function flowTurn(facts: FlowFacts): TurnWords {
  const { story } = facts;
  if (isBlocked(story))
    return { turn: 'halted', label: 'Blocked: a person must unblock it' };
  if (story.status === 'terminal' || story.status === 'cancelled')
    return { turn: 'done', label: 'Delivered' };
  if (story.status === 'halted') return { turn: 'halted', label: 'Halted' };
  if (story.status === 'awaiting_input')
    return {
      turn: 'you',
      label: `Your turn: ${plural(facts.openQuestions, 'question')}`,
    };
  if (story.status === 'awaiting_decision')
    return {
      turn: 'you',
      label:
        story.phase === 'delivery_gate'
          ? 'Your turn: accept the delivery'
          : story.phase === 'plan_review'
            ? 'Your turn: approve the plan'
            : 'Your turn: decide',
    };
  if (busySlot(facts)) return { turn: 'wait', label: 'Waiting on a test slot' };
  if (
    story.status === 'ready' &&
    facts.workPackages.awaitingCi > 0 &&
    facts.workPackages.inProgress === 0
  )
    return { turn: 'wait', label: 'Waiting on CI' };
  return { turn: 'ahoy', label: 'Ahoy is working' };
}

/** "1 question", "2 questions". */
export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** What is happening inside the phase, in one line; null when there is nothing to add to the turn. */
export function flowNow(facts: FlowFacts): string | null {
  const { story, workPackages: wp } = facts;
  if (isBlocked(story)) return 'Stopped at the rework or CI fix ceiling';
  if (story.status === 'halted')
    return story.haltReason ? explainHalt(story.haltReason).short : null;
  if (story.status === 'awaiting_input')
    return facts.openQuestions > 0
      ? `${plural(facts.openQuestions, 'question')} waiting for an answer`
      : 'Waiting for answers';
  const acceptance = facts.acceptance;
  if (story.phase === 'delivery_gate' && acceptance) {
    if (acceptance.status === 'queued' || acceptance.status === 'running')
      return `Acceptance test running in ${acceptance.slotKey}`;
    return `Acceptance test ${ACCEPTANCE_WORDS[acceptance.status] ?? acceptance.status}: ${acceptance.passed} of ${acceptance.total} criteria passed`;
  }
  if (story.phase === 'plan_review' && story.status === 'awaiting_decision')
    return 'The plan is ready to review';
  if (wp.total > 0 && (story.phase === 'implementation' || wp.stuck > 0)) {
    const parts = [`Work packages ${wp.done} of ${wp.total} done`];
    if (wp.awaitingCi > 0) parts.push(`${wp.awaitingCi} waiting on CI`);
    if (wp.stuck > 0) parts.push(`${wp.stuck} need a person`);
    return parts.join(', ');
  }
  return null;
}

const ACCEPTANCE_WORDS: Readonly<Record<string, string>> = {
  passed: 'passed',
  failed: 'failed',
  not_testable: 'could not test everything',
  inconclusive: 'inconclusive',
};

/** A badge on a card: its words and its `ah-badge` modifier, so that a state is never shown by colour alone. */
export interface Tagged {
  readonly label: string;
  readonly badge: 'done' | 'running' | 'halted' | 'queued' | 'input';
}

/** A pull request's state as the gates last saw it (`FlowItem.pullRequests[].state`). */
export type PullRequestState = 'open' | 'merged' | 'closed' | 'unknown';

const PULL_REQUEST_WORDS: Readonly<Record<PullRequestState, Tagged | null>> = {
  open: { label: 'Open', badge: 'running' },
  merged: { label: 'Merged', badge: 'done' },
  closed: { label: 'Closed', badge: 'halted' },
  // No gate has read it yet: the card shows the pull request without a state.
  unknown: null,
};

/** A pull request's state in words, or null for `unknown`, which the card does not show. */
export function pullRequestWords(state: PullRequestState): Tagged | null {
  return PULL_REQUEST_WORDS[state];
}

const SLOT_BADGES: Readonly<Record<LeaseState, Tagged['badge']>> = {
  queued: 'queued',
  deploying: 'running',
  ready: 'done',
  failed: 'halted',
  released: 'queued',
};

/** A slot lease's state in words, as the voyage page says it. */
export function slotWords(state: LeaseState): Tagged {
  return { label: leaseStateLabel(state), badge: SLOT_BADGES[state] };
}

/** How a release to TEST stands (`BranchRelease.status`). */
export type ReleaseStatus = 'queued' | 'dispatched' | 'failed';

const RELEASE_WORDS: Readonly<Record<ReleaseStatus, Tagged>> = {
  // Ahoy knows it sent the workflow, not whether the deploy finished.
  dispatched: { label: 'Sent to TEST', badge: 'done' },
  queued: { label: 'Queued for TEST', badge: 'queued' },
  failed: { label: 'Release failed', badge: 'halted' },
};

/** A release to TEST in words. */
export function releaseWords(status: ReleaseStatus): Tagged {
  return RELEASE_WORDS[status];
}

const READINESS_BADGES = {
  good: 'done',
  warn: 'input',
  bad: 'halted',
} as const satisfies Record<string, Tagged['badge']>;

/** A Jira item's readiness for the harness as a badge ("Check fit"). */
export function readinessWords(verdict: BacklogReadiness['verdict']): Tagged {
  const { label, tone } = readinessPresentation(verdict);
  return { label, badge: READINESS_BADGES[tone] };
}

/** Whether a Jira status is one of the ready ones, case aside. */
export function isReadyStatus(
  status: string,
  readyStatuses: readonly string[]
): boolean {
  const name = status.trim().toLowerCase();
  return readyStatuses.some((s) => s.trim().toLowerCase() === name);
}

/** The median of some durations in milliseconds, or null for none. */
export function medianMs(durations: readonly number[]): number | null {
  const sorted = durations
    .filter((d) => Number.isFinite(d) && d >= 0)
    .sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const upper = sorted[mid];
  if (upper === undefined) return null;
  const lower = sorted[mid - 1];
  return sorted.length % 2 === 1 || lower === undefined
    ? upper
    : (lower + upper) / 2;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** A cycle time for the header: "5 h", "3.5 d". */
export function cycleTimeLabel(ms: number): string {
  if (ms < DAY_MS) return `${Math.max(1, Math.round(ms / HOUR_MS))} h`;
  const days = Math.round((ms / DAY_MS) * 10) / 10;
  return `${days} d`;
}

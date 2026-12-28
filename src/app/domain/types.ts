/**
 * The API resources the UI reads, with domain names. They have the shapes of `openapi/ahoy-v1.yaml`, which is sovereign:
 * a field, a name or an enum value is here because the contract has it. They are written out because `domain/` may not
 * import `core/`; `core/api/domain-types.spec.ts` fails when one stops being identical to the type generated from the
 * contract (`core/api/types.ts`), so a real value can always be passed to a domain function.
 *
 * Every field is `readonly`. AIU amounts are integer nano-AIU (1 AIU = 1_000_000_000).
 */
import type { ImplementationMode } from './implementation-mode';
import type { PlanningMode } from './planning-mode';

/** Lifecycle status of a voyage (`Story` in the API). */
export type StoryStatus =
  | 'ready'
  | 'running'
  | 'awaiting_input'
  | 'awaiting_decision'
  | 'halted'
  | 'terminal'
  | 'cancelled';

/**
 * A phase of the pinned `phases.tsv`, or `blocked` (G12). The API sends any string, so this is not a closed union: the
 * eight phases the UI knows are `PHASES` in `phases.ts`.
 */
export type Phase = string;

/** Status of a crew member's run. */
export type RunStatus =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'awaiting_input'
  | 'failed'
  | 'budget_exceeded'
  | 'timed_out'
  | 'cancelled'
  | 'output_violation'
  | 'auth_failed'
  | 'lost';

/** The latest runtime observation, independent of the run's lifecycle status. */
export interface RuntimeStatus {
  readonly state:
    | 'starting'
    | 'scheduling'
    | 'waiting_for_node'
    | 'blocked'
    | 'running'
    | 'unknown';
  readonly reason: string | null;
  readonly message: string | null;
  readonly observedAt: string;
}

/**
 * What a gate record says: an automated result or a person's decision. `waiting` is not one of them: the API has no
 * record for a human gate nobody has decided yet (see `outcomePresentation`).
 */
export type GateOutcome =
  | 'pass'
  | 'fail'
  | 'error'
  | 'branch'
  | 'halt'
  | 'reject'
  | 'approve'
  | 'send_back'
  | 'reopen';

/** Slot that holds the model for a phase. */
export type ModelSlot = 'planning' | 'implementation' | 'review';

/** Reasoning effort a model can be asked for; null means the model's own default. */
export type ReasoningEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

/** Where the model a phase will use comes from. */
export type ModelSource =
  'revision' | 'story' | 'configuration' | 'phase_table' | 'agent_profile';

/** Where the reasoning effort comes from. It has no `agent_profile`: an effort is never left to the agent's profile. */
export type EffortSource =
  'revision' | 'story' | 'configuration' | 'phase_table' | 'model_default';

/** Why a voyage anchored: the nine codes the UI explains. The API's `haltReason` is free text, so it is a `string`. */
export type HaltReason =
  | 'stopped_by_user'
  | 'gate_rejected'
  | 'budget_exhausted'
  | 'run_failed'
  | 'run_lost'
  | 'run_result_invalid'
  | 'dispatch_failed'
  | 'revision_ceiling_reached'
  | 'reconciler_error';

/** Where an agent run that is not a story phase stands: a refinement of a backlog item or an agent diagnosis of a story. */
export type RefinementStatus =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'budget_exceeded'
  | 'timed_out'
  | 'cancelled'
  | 'output_violation'
  | 'auth_failed'
  | 'lost';

/** The causes the diagnosis of a halted story knows; `other` is a halt no rule explains. */
export type DiagnosisKind =
  | 'copilot_auth'
  | 'gate_rejected'
  | 'configuration'
  | 'cluster_capacity'
  | 'pod_evicted'
  | 'out_of_memory'
  | 'image_pull'
  | 'runtime_deadline'
  | 'budget_exhausted'
  | 'run_timed_out'
  | 'output_violation'
  | 'run_lost'
  | 'agent_failed'
  | 'revision_ceiling'
  | 'package_stuck'
  | 'deferred_check'
  | 'reconciler_error'
  | 'stopped_by_user'
  | 'other';

/** Who a diagnosis finding asks to act: the story's owner, the operator or the maintainer of the agents' instructions. */
export type DiagnosisActor = 'story_owner' | 'operator' | 'agent_maintainer';

/** What a run or a story has used so far. */
export interface Usage {
  readonly requests: number;
  readonly nanoAiu: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
}

/** A voyage. `version` is what every command sends back as `expectedVersion`. */
export interface Story {
  readonly key: string;
  readonly title: string | null;
  readonly owner: string;
  /** The owner's name from the identity provider; null when none is known, and then the q-number is shown. */
  readonly ownerName: string | null;
  readonly phase: Phase;
  readonly status: StoryStatus;
  readonly haltReason: string | null;
  readonly budgetNanoAiu: number;
  readonly spentNanoAiu: number;
  readonly controlSha: string;
  readonly currentRunId: string | null;
  /** Every active run, oldest first (D16). Absent from a server older than parallel packages: `currentRunId` alone. */
  readonly activeRunIds?: readonly string[];
  /** How the story is planned. Absent from a server older than the plan panel, which plans by one planner. */
  readonly planningMode?: PlanningMode;
  /** Historical response field; retained so records from older servers remain readable. */
  readonly blindJudge?: boolean;
  /** How the story is implemented (D27). Absent from a server older than sessions, which runs one run per package. */
  readonly implementationMode?: ImplementationMode;
  /** Set when the story continues a done one (a follow-up voyage); absent or null for a root story. */
  readonly followUp?: StoryFollowUp | null;
  /** What Jira calls the story's issue ("Story", "Bug"); null before intake reads it, absent from an older server. */
  readonly issueType?: string | null;
  /** Whether `issueType` names a defect (Bug, Defect, Defeito), as the server reads it; absent from an older server. */
  readonly isDefect?: boolean;
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** What a follow-up voyage says of the one it continues: the root, its number there, where it came from and its route. */
export interface StoryFollowUp {
  readonly rootKey: string;
  readonly number: number;
  readonly source: 'jira' | 'ahoy';
  readonly route: 'planning' | 'fast_path';
}

/** The verdict of the gate that judged a run's output. */
export interface GateVerdict {
  readonly gate: string;
  readonly code: number;
  readonly result: 'pass' | 'fail' | 'error' | 'branch' | 'halt' | 'reject';
  readonly message: string;
}

/** A worker run of one agent. What it spent is `usage.nanoAiu`. */
export interface Run {
  readonly id: string;
  readonly storyKey: string;
  readonly phase: Phase;
  readonly agent: string;
  readonly model: string | null;
  readonly reasoningEffort: ReasoningEffort | null;
  readonly status: RunStatus;
  readonly runtime: string;
  readonly runtimeStatus?: RuntimeStatus | null;
  readonly controlSha: string;
  readonly budgetNanoAiu: number;
  readonly usage: Usage;
  readonly replayOf: string | null;
  readonly exitReason: string | null;
  readonly gate: GateVerdict | null;
  readonly startedBy: string;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly endedAt: string | null;
}

/** A question an agent asked. It is answered when `answer` is not null. */
export interface Question {
  readonly id: string;
  readonly round: number;
  readonly runId: string;
  readonly text: string;
  readonly recommendation: string | null;
  readonly answer: string | null;
  readonly answeredBy: string | null;
  readonly answeredAt: string | null;
  readonly consumed: boolean;
  /** Set when an intake refresh made the question history: shown, never answered, never counted as waiting. */
  readonly supersededAt: string | null;
}

/** A screenshot a delivery send-back carries; its bytes are read through the API. */
export interface DecisionImage {
  readonly id: string;
  readonly mediaType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  readonly sizeBytes: number;
  readonly createdAt: string;
}

/** An automated gate verdict or a person's decision. */
export interface GateRecord {
  readonly id: string;
  readonly source: 'gate' | 'human';
  readonly gate: string;
  readonly phase: Phase;
  readonly outcome: GateOutcome;
  readonly message: string | null;
  readonly actor: string;
  readonly runId: string | null;
  readonly createdAt: string;
  /** The screenshots a delivery send-back carried; absent when it had none. */
  readonly images?: readonly DecisionImage[];
}

/** A file an agent wrote, at one revision of the voyage's artifact set. */
export interface Artifact {
  readonly path: string;
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly mediaType: string;
  readonly revision: number;
  readonly runId: string | null;
  readonly createdAt: string;
}

/** An event of the voyage's log or of the live stream. `payload` is type-specific and untrusted. */
export interface AhoyEvent {
  readonly id: string;
  readonly storyKey: string;
  readonly type: string;
  readonly actor: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
}

/** A model, a reasoning effort, or both, as a person chose them. */
export interface ModelChoice {
  readonly model?: string;
  readonly reasoningEffort?: ReasoningEffort;
}

/** What one slot of the model plan will run on, and where each value comes from. */
export interface SlotModel {
  readonly slot: ModelSlot;
  readonly phase: Phase;
  readonly chosen: ModelChoice | null;
  readonly model: string | null;
  readonly reasoningEffort: ReasoningEffort | null;
  readonly modelSource: ModelSource;
  readonly effortSource: EffortSource;
}

/** The model and reasoning effort each slot of a voyage runs on. `slots` is a list, one entry per slot. */
export interface ModelPlan {
  readonly storyKey: string;
  readonly version: number;
  readonly slots: readonly SlotModel[];
}

/** One reason behind a harness-fit verdict: a stable code and an English message with the evidence. */
export interface FitReason {
  readonly code: string;
  readonly message: string;
}

/** A backlog item's readiness for the harness, by fixed rules over its Jira text. */
export interface BacklogReadiness {
  readonly verdict: 'ready' | 'attention' | 'missing';
  readonly reasons: readonly FitReason[];
}

/** A planned story's fit for the harness, by fixed rules over its work packages and criteria. */
export interface PlanFit {
  readonly verdict: 'fits' | 'attention' | 'poor';
  readonly reasons: readonly FitReason[];
  readonly repositories: number;
  readonly packages: number;
  readonly criteria: number;
  readonly longestChain: number;
}

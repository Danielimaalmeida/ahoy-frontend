/**
 * Wire types of the Ahoy API, as `openapi/ahoy-v1.yaml` (1.0.0-poc) describes them and as `guards.ts` checks them.
 *
 * Each type is an alias of what `openapi-typescript` generated into `schema.d.ts` (`npm run api:types`), so a new contract
 * changes them with no hand edit, and `guards.ts` stops compiling where a field was added, removed or renamed. This is the
 * only file that imports the generated one. Three things are not aliases, and say why where they are:
 *
 * - the lists of values (`STORY_STATUSES` and the others) are needed at run time, so they are written out and checked
 *   against the generated enums at compile time: a value the contract added or dropped fails `tsc` here;
 * - `Problem.code`, the `payload` of an event and the `state` of the story state are open on purpose (see each);
 * - client-side shapes that are not in the contract: `ItemList`, `ArtifactContent` and `ifNoneMatch`.
 *
 * Every field is `readonly`. AIU amounts are integer nano-AIU (1 AIU = 1_000_000_000).
 */
import type { components, operations } from './schema';

type Schemas = components['schemas'];

/** The latest worker observation, separate from the run lifecycle. */
export type RuntimeStatus = NonNullable<Schemas['RuntimeStatus']>;
export const RUNTIME_STATES = listOf<RuntimeStatus['state']>()([
  'starting',
  'scheduling',
  'waiting_for_node',
  'blocked',
  'running',
  'unknown',
]);

/** One model in the server's catalogue, not an account entitlement. */
export type CatalogModel = Schemas['CatalogModel'];
/** The effective default for a slot of a new story. */
export type SlotDefault = Schemas['SlotDefault'];
/** The server's model catalogue and defaults for a new story. */
export type ModelCatalog = Schemas['ModelCatalog'];
/**
 * The models a story planned by panel runs on: its planners (each with the percent of a panel run's cap it may spend),
 * and the judge's models, best first (`ModelCatalog.planPanel`). The guard also takes a planner without `sharePercent`,
 * as a server older than the editable shares sends it: read it with `typeof`, not as always there.
 */
export type PlanPanelConfig = Schemas['PlanPanelConfig'];
/** Where a plan panel comes from: the built-in one, Team settings › Phases, or the deployment's `AHOY_PHASE_CONFIG`. */
export type PlanPanelSource = Schemas['PlanPanelSource'];

/** One Jira issue from the configured read-only backlog search. */
export type JiraBacklogIssue = Schemas['JiraBacklogIssue'];
/** The complete Jira backlog returned by `listJiraBacklog`. */
export type JiraBacklog = Schemas['JiraBacklog'];

/** One reason behind a harness-fit verdict: a stable code to translate and an English message with the evidence. */
export type FitReason = Schemas['FitReason'];
/** A backlog item's readiness for the harness, by fixed rules over its Jira text (`ready`, `attention`, `missing`). */
export type BacklogReadiness = Schemas['BacklogReadiness'];
/** A planned story's fit for the harness, by fixed rules over its work packages and criteria. */
export type PlanFit = Schemas['PlanFit'];
/** Answer of `getStoryPlanFit`; `fit` is null until the planner has written work packages. */
export type StoryPlanFit = Schemas['StoryPlanFit'];

/** `List` itself when it holds exactly the members of the generated union `Union`; otherwise a type that says what differs. */
type Exactly<Union extends string, List extends readonly string[]> = [
  Exclude<Union, List[number]>,
  Exclude<List[number], Union>,
] extends [never, never]
  ? List
  : {
      readonly missingFromList: Exclude<Union, List[number]>;
      readonly notInContract: Exclude<List[number], Union>;
    };

/** Keeps a list as a tuple of literals and fails to compile unless it is exactly the members of the union `Union`. */
function listOf<Union extends string>() {
  return <const List extends readonly Union[]>(
    list: List & Exactly<Union, List>
  ): List => list;
}

/** The states a story can be in (`StoryStatus`). */
export type StoryStatus = Schemas['StoryStatus'];
export const STORY_STATUSES = listOf<StoryStatus>()([
  'ready',
  'running',
  'awaiting_input',
  'awaiting_decision',
  'halted',
  'terminal',
  'cancelled',
]);

/** How a story is planned (`PlanningMode`): by one planner, or by a panel of planners and a judge. */
export type PlanningMode = Schemas['PlanningMode'];
export const PLANNING_MODES = listOf<PlanningMode>()(['standard', 'panel']);
/** How a story is implemented (`ImplementationMode`, D27): one run per work package, or one session for all of them. */
export type ImplementationMode = Schemas['ImplementationMode'];
export const IMPLEMENTATION_MODES = listOf<ImplementationMode>()([
  'standard',
  'session',
]);
export const PLAN_PANEL_SOURCES = listOf<PlanPanelSource>()([
  'built_in',
  'settings',
  'deployment',
]);

/** How a panel planner's session ended (`PlanPanelMember.status`). Only `completed` leaves a draft for the judge. */
export type PanelistStatus = Schemas['PlanPanelMember']['status'];
export const PANELIST_STATUSES = listOf<PanelistStatus>()([
  'completed',
  'failed',
  'budget_exceeded',
  'timed_out',
  'output_violation',
]);

/** The states a run can be in (`RunStatus`). */
export type RunStatus = Schemas['RunStatus'];
export const RUN_STATUSES = listOf<RunStatus>()([
  'queued',
  'running',
  'succeeded',
  'awaiting_input',
  'failed',
  'budget_exceeded',
  'timed_out',
  'cancelled',
  'output_violation',
  'auth_failed',
  'lost',
]);

/** The states of a backlog item's refinement (`RefinementStatus`): queued, running, then how it ended. */
export type RefinementStatus = Schemas['RefinementStatus'];
export const REFINEMENT_STATUSES = listOf<RefinementStatus>()([
  'queued',
  'running',
  'succeeded',
  'failed',
  'budget_exceeded',
  'timed_out',
  'cancelled',
  'output_violation',
  'auth_failed',
  'lost',
]);

/** The readiness verdicts of a backlog item. */
export const READINESS_VERDICTS = listOf<BacklogReadiness['verdict']>()([
  'ready',
  'attention',
  'missing',
]);

/** The fit verdicts of a planned story. */
export const PLAN_FIT_VERDICTS = listOf<PlanFit['verdict']>()([
  'fits',
  'attention',
  'poor',
]);

/** The causes the diagnosis of a halted story knows (`DiagnosisKind`); `other` is a halt no rule explains. */
export type DiagnosisKind = Schemas['DiagnosisKind'];
export const DIAGNOSIS_KINDS = listOf<DiagnosisKind>()([
  'copilot_auth',
  'gate_rejected',
  'configuration',
  'cluster_capacity',
  'pod_evicted',
  'out_of_memory',
  'image_pull',
  'runtime_deadline',
  'budget_exhausted',
  'run_timed_out',
  'output_violation',
  'run_lost',
  'agent_failed',
  'revision_ceiling',
  'package_stuck',
  'deferred_check',
  'reconciler_error',
  'stopped_by_user',
  'other',
]);

/** Who can act on a diagnosis finding: the story's owner, the operator or the maintainer of the agents' instructions. */
export type DiagnosisActor = DiagnosisFinding['actor'];
export const DIAGNOSIS_ACTORS = listOf<DiagnosisActor>()([
  'story_owner',
  'operator',
  'agent_maintainer',
]);

/** The reasoning efforts of the Copilot SDK (`ReasoningEffort`). A model may take fewer, or none. */
export type ReasoningEffort = Schemas['ReasoningEffort'];
export const REASONING_EFFORTS = listOf<ReasoningEffort>()([
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
]);

/** The parts of a story that run on one model (`ModelSlot`). */
export type ModelSlot = Schemas['ModelSlot'];
export const MODEL_SLOTS = listOf<ModelSlot>()([
  'planning',
  'implementation',
  'review',
]);

/** Where a slot's model comes from (`SlotModel.modelSource`). */
export type ModelSource = Schemas['SlotModel']['modelSource'];
export const MODEL_SOURCES = listOf<ModelSource>()([
  'revision',
  'story',
  'configuration',
  'phase_table',
  'agent_profile',
]);

/** Where a slot's reasoning effort comes from (`SlotModel.effortSource`). */
export type EffortSource = Schemas['SlotModel']['effortSource'];
export const EFFORT_SOURCES = listOf<EffortSource>()([
  'revision',
  'story',
  'configuration',
  'phase_table',
  'model_default',
]);

/** What an automated gate said about a run (`GateVerdict.result`). */
export type GateResult = Schemas['GateVerdict']['result'];
export const GATE_RESULTS = listOf<GateResult>()([
  'pass',
  'fail',
  'error',
  'branch',
  'halt',
  'reject',
]);

/** Who made a gate record: an automated gate, or a person (`GateRecord.source`). */
export type GateSource = Schemas['GateRecord']['source'];
export const GATE_SOURCES = listOf<GateSource>()(['gate', 'human']);

/** What a gate record says: an automated result, or a person's decision (`GateRecord.outcome`). */
export type GateOutcome = Schemas['GateRecord']['outcome'];
export const GATE_OUTCOMES = listOf<GateOutcome>()([
  'pass',
  'fail',
  'error',
  'branch',
  'halt',
  'reject',
  'approve',
  'send_back',
  'reopen',
]);

/** What a person can decide at a human gate (`DecisionRequest.decision`). */
export type HumanDecision = Schemas['DecisionRequest']['decision'];
export const HUMAN_DECISIONS = listOf<HumanDecision>()([
  'approve',
  'send_back',
  'reject',
]);

/** The `code` of a problem, as the contract lists them. A newer API may send others: see {@link Problem.code}. */
export type ProblemCode = Schemas['Problem']['code'];
export const PROBLEM_CODES = listOf<ProblemCode>()([
  'bad_request',
  'validation_failed',
  'unauthenticated',
  'forbidden',
  'not_found',
  'story_exists',
  'stale_version',
  'invalid_state',
  'already_answered',
  'decision_already_recorded',
  'revision_ceiling_reached',
  'unsupported_gate',
  'legacy_story',
  'internal_error',
  'unavailable',
]);

/** Answer of `getHealth`. */
export type Health = Schemas['Health'];

/** What a run or a story has used so far. */
export type Usage = Schemas['Usage'];

/** A story (a voyage in the UI). `version` is what every command sends back as `expectedVersion`. */
export type Story = Schemas['Story'];

/** The envelope of the lists that are not paged: `listStoryRuns`, `listQuestions` and `listGateRecords`. */
export interface ItemList<T> {
  readonly items: readonly T[];
}

/** One page of `listStories`, most recently updated first. `nextCursor` is null on the last page. */
export type StoryPage = Schemas['StoryPage'];

/** Answer of `getFlow`: the In progress page's stories, each with where it is inside its phase. */
export type FlowBoard = Schemas['FlowBoard'];

/** One story of the In progress page. */
export type FlowItem = Schemas['FlowItem'];

/** A story's work packages counted by how they stand. */
export type FlowPackageCounts = FlowItem['workPackages'];

/** One pull request of a story, as the gates last saw it. */
export type FlowPullRequest = FlowItem['pullRequests'][number];
export type FlowPullRequestState = FlowPullRequest['state'];
export const FLOW_PULL_REQUEST_STATES = listOf<FlowPullRequestState>()([
  'open',
  'merged',
  'closed',
  'unknown',
]);

/** A story's newest acceptance evaluation, as the In progress page shows it. */
export type FlowAcceptance = Schemas['FlowAcceptance'];
export type FlowAcceptanceStatus = FlowAcceptance['status'];
export const FLOW_ACCEPTANCE_STATUSES = listOf<FlowAcceptanceStatus>()([
  'queued',
  'running',
  'passed',
  'failed',
  'not_testable',
  'inconclusive',
]);

/** The verdict of the gate that judged a run's output. */
export type GateVerdict = Schemas['GateVerdict'];

/** A worker run of one agent. */
export type Run = Schemas['Run'];

/**
 * A question an agent asked, and the answer if there is one. A non-null `supersededAt` means an intake refresh made it
 * history: it is shown, never answered, and never counts as waiting for an answer.
 */
export type Question = Schemas['Question'];

/** An automated gate verdict or a person's decision. */
export type GateRecord = Schemas['GateRecord'];

/** A screenshot a delivery send-back carries (`DecisionImage`); its bytes come from `getDecisionImage`. */
export type DecisionImage = Schemas['DecisionImage'];

/** A file an agent wrote, at one revision of the story's artifact set. */
export type Artifact = Schemas['Artifact'];

/** The current artifact set of a story. */
export type ArtifactList =
  operations['listArtifacts']['responses'][200]['content']['application/json'];

/** Answer of `getArtifactContent`: the text, or "unchanged" when the `If-None-Match` ETag still matches. */
export type ArtifactContent =
  | {
      readonly kind: 'content';
      readonly text: string;
      /** The quoted sha256 the API sent as `ETag`, to pass back as `ifNoneMatch`. */
      readonly etag: string | null;
      readonly mediaType: string | null;
    }
  | { readonly kind: 'not_modified' };

/**
 * An event of the story's log or of the live stream. `type` is open: new types may appear, and clients ignore them.
 * The contract's `payload` is an object with no properties, which the generator types as `Record<string, never>`: nothing
 * could be read from it. It is type-specific and untrusted, so it is `unknown` per key until its reader has checked it.
 */
export interface AhoyEvent extends Omit<Schemas['Event'], 'payload'> {
  readonly payload: Readonly<Record<string, unknown>>;
}

/** One page of `listStoryEvents`. Pass `lastEventId` as `after` to continue. */
export interface EventPage extends Omit<Schemas['EventPage'], 'items'> {
  readonly items: readonly AhoyEvent[];
}

/** A model, a reasoning effort, or both, as a person chose them. */
export type ModelChoice = Schemas['ModelChoice'];

/** What one slot of the model plan will run on, and where each value comes from. */
export type SlotModel = Schemas['SlotModel'];

/** The model and reasoning effort each phase of a story runs on. */
export type ModelPlan = Schemas['ModelPlan'];

/**
 * Answer of `getStoryState`. `state` is the worker's `state.json`: read it with `readStoryState`. The contract describes it
 * as an object whose fields the API does not fix (`Record<string, never>` once generated), so it is read per key as `unknown`.
 */
export interface StoryStateDocument extends Omit<
  Schemas['StoryState'],
  'state'
> {
  readonly state: Readonly<Record<string, unknown>>;
}

/** Answer of `answerQuestion`. */
export type AnswerAccepted = Schemas['AnswerAccepted'];

/** Answer of `decideHumanGate`. */
export type DecisionAccepted = Schemas['DecisionAccepted'];

/** One entry of a problem's `errors`: a message, and where in the request it applies (see `formControlPath`). */
export type ProblemFieldError = NonNullable<
  Schemas['Problem']['errors']
>[number];

/**
 * An RFC 9457 problem details body (`application/problem+json`). `code` is one of {@link PROBLEM_CODES}, or a code a newer
 * API added: errors must never fail on a code they do not know, so it is a `string` here, where the contract has the enum.
 */
export interface Problem extends Omit<Schemas['Problem'], 'code'> {
  readonly code: string;
}

/** A choice per slot for a new story (`ModelPlanRequest`). */
export type ModelPlanRequest = Schemas['ModelPlanRequest'];

/** A change per slot; `null` gives a slot back to the configured defaults (`ModelPlanChange`). */
export type ModelPlanChange = Schemas['ModelPlanChange'];

/** Body of `startStory`. */
export type StartStoryRequest = Schemas['StartStoryRequest'];

/** Body of `stopStory`. */
export type StopStoryRequest = Schemas['StopStoryRequest'];
/** Body of `cancelStory`. */
export type CancelStoryRequest = Schemas['CancelStoryRequest'];

/** Body of `restartStory`. */
export type RestartStoryRequest = Schemas['RestartStoryRequest'];

/** Body of `resumeStory`. */
export type ResumeStoryRequest = Schemas['ResumeStoryRequest'];

/** Body of `unblockStory`: more rework rounds, optional repository aliases and an audited reason. */
export type UnblockStoryRequest = Schemas['UnblockStoryRequest'];

/** Body of `decideWorkPackage`: retry or accept a stuck work package, with the reason and the version the user saw. */
export type WorkPackageDecisionRequest = Schemas['WorkPackageDecisionRequest'];

/** What a person decides about a stuck work package (`WorkPackageDecisionRequest.decision`). */
export type WorkPackageDecision = WorkPackageDecisionRequest['decision'];

/** One cause of a halt: the evidence (untrusted text), the action that fixes it and who takes it. */
export type DiagnosisFinding = Schemas['DiagnosisFinding'];

/** Answer of `getStoryDiagnosis`: why a story stands where it stands; no findings unless it is halted. */
export type Diagnosis = Schemas['Diagnosis'];

/** A follow-up voyage's link to the voyage it continues: the root, its number, where it came from and its route. */
export type StoryFollowUp = Schemas['StoryFollowUp'];

/** How a follow-up starts: through planning, or straight to implementation (`fast_path`). */
export type FollowUpRoute = Schemas['FollowUpRoute'];
export const FOLLOW_UP_ROUTES = listOf<FollowUpRoute>()([
  'planning',
  'fast_path',
]);

/** Where a follow-up came from: an existing Jira issue, or only Ahoy (key `<ROOT>-FU<n>`). */
export type FollowUpSource = Schemas['FollowUpSource'];
export const FOLLOW_UP_SOURCES = listOf<FollowUpSource>()(['jira', 'ahoy']);

/** The types of Jira issue Ahoy can create for a follow-up; the first is the usual one. */
export type FollowUpIssueType = Schemas['FollowUpIssueType'];
export const FOLLOW_UP_ISSUE_TYPES = listOf<FollowUpIssueType>()([
  'Bug',
  'Defect',
  'Task',
  'Story',
]);

/** An open Bug or Defect linked in Jira to the voyage, offered as the follow-up's issue. */
export type LinkedDefect = Schemas['LinkedDefect'];

/** What the person adds to a follow-up: what is new or missing, and the criteria that add to the earlier ones. */
export type FollowUpBrief = Schemas['FollowUpBrief'];

/** Body of `startFollowUp`. May spend AIU: `confirmSpend` must be true. */
export type StartFollowUpRequest = Schemas['StartFollowUpRequest'];

/** `working`, then `ready` with its questions, or `failed` (`FollowUpGrillStatus`). */
export type FollowUpGrillStatus = Schemas['FollowUpGrillStatus'];
export const FOLLOW_UP_GRILL_STATUSES = listOf<FollowUpGrillStatus>()([
  'working',
  'ready',
  'failed',
]);

/** An agent's questions about the brief of a follow-up, asked before it starts (`FollowUpGrill`). */
export type FollowUpGrill = Schemas['FollowUpGrill'];

/** Body of `requestFollowUpGrill`; it may spend AIU, so `confirmSpend` is required. */
export type FollowUpGrillRequest = Schemas['FollowUpGrillRequest'];

/** A screenshot staged for a follow-up's brief (`FollowUpImage`); `startFollowUp` claims it by its id. */
export type FollowUpImage = Schemas['FollowUpImage'];

/** Query of `previewFollowUp`: what the brief looks like, for Ahoy's suggestion of the route. */
export type FollowUpPreviewQuery = NonNullable<
  operations['previewFollowUp']['parameters']['query']
>;

/** Answer of `previewFollowUp`: whether a follow-up can start, the rounds left, the repositories and Ahoy's suggested route. */
export type FollowUpPreview = Schemas['FollowUpPreview'];

/** The revision rounds a voyage and its follow-ups used together, and the most they may use. */
export type RevisionRounds = Schemas['RevisionRounds'];

/** Answer of `getStoryLineage`: the root and its follow-ups, and the rounds they share. */
export type StoryLineage = Schemas['StoryLineage'];

/** Body of `raiseRevisionCeiling`. May spend AIU: `confirmSpend` must be true. */
export type RaiseRevisionCeilingRequest =
  Schemas['RaiseRevisionCeilingRequest'];

/** Answer of `raiseRevisionCeiling`: the story and the new ceiling. */
export type RevisionCeilingRaised = Schemas['RevisionCeilingRaised'];

/** Body of `refreshIntake`: sends a story in planning or plan review back to intake. `confirmSpend` must be true. */
export type RefreshIntakeRequest = Schemas['RefreshIntakeRequest'];

/**
 * Body of `refreshDesign`: replaces a story's Figma design with the frames of `figmaLinks` and sends its UI packages
 * round again. `confirmSpend` must be true.
 */
export type RefreshDesignRequest = Schemas['RefreshDesignRequest'];

/** An agent's pre-refinement of a Jira backlog item; `content` is its Markdown, non-null exactly when it succeeded. */
export type Refinement = Schemas['Refinement'];

/** A refinement without its content, as `listRefinements` lists the newest one of each issue. */
export type RefinementSummary = Schemas['RefinementSummary'];

/** Answer of `getRefinements`: every refinement of one issue, newest first. */
export type RefinementList = Schemas['RefinementList'];

/** Body of `requestRefinement`. May spend AIU: `confirmSpend` must be true. */
export type RefinementRequest = Schemas['RefinementRequest'];

/** Body of `cancelRefinement` and `cancelAgentDiagnosis`. */
export type CancelRefinementRequest = Schemas['CancelRefinementRequest'];

/** Answer of `listAgentDiagnoses`: every agent diagnosis of one story, newest first. Each has the shape of a refinement. */
export type AgentDiagnosisList = Schemas['AgentDiagnosisList'];

/** Body of `requestAgentDiagnosis`. May spend AIU: `confirmSpend` must be true; the cap is at most 100 AIU. */
export type AgentDiagnosisRequest = Schemas['AgentDiagnosisRequest'];

/**
 * A knowledge review: the shape of a refinement, plus the proposed `knowledge/business-context.md` (`proposal`), the
 * proposed `knowledge/lessons.md` (`lessons`) and one patch of both against `controlSha`.
 */
export type KnowledgeReview = Schemas['KnowledgeReview'];

/** Answer of `listKnowledgeReviews`: every knowledge review of one story, newest first. */
export type KnowledgeReviewList = Schemas['KnowledgeReviewList'];

/** Body of `requestKnowledgeReview`. May spend AIU: `confirmSpend` must be true; the cap is at most 100 AIU. */
export type KnowledgeReviewRequest = Schemas['KnowledgeReviewRequest'];

/**
 * The pull request comments of a story (`getStoryPrComments`): how many comments by people, and Copilot's after the
 * last round, wait for Assess comments, as the reconciler last counted them (null before the first count), and the
 * reviewer's rulings so far, newest first.
 */
export type StoryPrComments = Schemas['StoryPrComments'];

/** The reconciler's last count of a story's comments without a ruling (people's, Copilot's after the last round). */
export type PrCommentCount = Schemas['PrCommentCount'];

/** One ruling of the reviewer on a pull request comment, and where Ahoy's reply to it is. */
export type PrCommentRuling = Schemas['PrCommentRuling'];

/** Where a comment was written: a review thread, a review's own text, or the pull request's conversation. */
export type PrCommentKind = PrCommentRuling['kind'];
export const PR_COMMENT_KINDS = listOf<PrCommentKind>()([
  'thread',
  'review',
  'conversation',
]);

/** Who wrote a comment: a person, or Copilot's reviewer. */
export type PrCommentSource = PrCommentRuling['source'];
export const PR_COMMENT_SOURCES = listOf<PrCommentSource>()([
  'person',
  'copilot',
]);

/** How the reviewer ruled on a comment. */
export type PrCommentRulingKind = PrCommentRuling['ruling'];
export const PR_COMMENT_RULINGS = listOf<PrCommentRulingKind>()([
  'accepted',
  'declined',
  'question',
]);

/** Where Ahoy's reply to a ruled comment is. */
export type PrCommentReplyStatus = PrCommentRuling['status'];
export const PR_COMMENT_REPLY_STATUSES = listOf<PrCommentReplyStatus>()([
  'awaiting_fix',
  'reply_pending',
  'replied',
  'no_reply',
]);

/** Body of `assessComments`. May spend AIU: `confirmSpend` must be true. */
export type AssessCommentsRequest = Schemas['AssessCommentsRequest'];

/** Body of `setStoryBudget`. The new cap includes what is already spent. */
export type SetStoryBudgetRequest = Schemas['SetStoryBudgetRequest'];

/** Body of `setStoryModels`. */
export type SetStoryModelsRequest = Schemas['SetStoryModelsRequest'];

/** Body of `setStoryPlanningMode`. It applies from the next planning run. */
export type SetStoryPlanningModeRequest =
  Schemas['SetStoryPlanningModeRequest'];

/** Body of `setStoryImplementationMode`. It applies from the next implementation dispatch. */
export type SetStoryImplementationModeRequest =
  Schemas['SetStoryImplementationModeRequest'];

/**
 * One planner of a panel and what became of its draft. Free text (`rationale`, `adopted`, `leftOut`, `error`, the
 * questions, the gate's `message`, and `plan`) was written by agents: untrusted. `plan` is only in `getRunPlanPanel`.
 * A planner's `questions` are put to a person once: the cheapest available completed panel model merges them with the
 * other planners' questions, and the answers go to every planner, who then plan again and may not ask again.
 */
export type PlanPanelMember = Schemas['PlanPanelMember'];

/** One panel run; legacy `judgeFirstPlan` details are only in `getRunPlanPanel`. */
export type PlanPanel = Schemas['PlanPanel'];

/** Answer of `listStoryPlanPanels`: newest first, without draft plans or the judge's initial plan. */
export type PlanPanelList = Schemas['PlanPanelList'];

/** Body of `answerQuestion`. */
export type AnswerRequest = Schemas['AnswerRequest'];

/** Body of `decideHumanGate`. `send_back` and `reject` need a `reason`. */
export type DecisionRequest = Schemas['DecisionRequest'];

/** Query of `listStories`: `limit` is 1 to 500 (the API's default is 100), `cursor` the `nextCursor` of the previous page. */
export type ListStoriesQuery = NonNullable<
  operations['listStories']['parameters']['query']
>;

/** Query of `listStoryEvents`: `after` is the `lastEventId` of the previous page, `limit` is 1 to 500. */
export type ListEventsQuery = NonNullable<
  operations['listStoryEvents']['parameters']['query']
>;

/**
 * Query of `getArtifactContent`: `path` as `listArtifacts` lists it, and the artifact-set `revision` (the current one when
 * absent). `ifNoneMatch` is the contract's `If-None-Match` header: an ETag from an earlier answer, and a match answers
 * `{ kind: "not_modified" }` without the text.
 */
export type ArtifactContentQuery =
  operations['getArtifactContent']['parameters']['query'] & {
    readonly ifNoneMatch?: string;
  };

/**
 * Answer of `getMetrics`: where the harness spends AIU, where voyages halt, which errors repeat and how long people keep
 * voyages waiting, for one period. AIU in integer nano-AIU, durations in whole seconds; error signatures and gate
 * messages are untrusted text.
 */
export type MetricsReport = Schemas['MetricsReport'];

/** Why a run ran (`first`, `review_rework`, `ci_fix`, `repair`, ...), as `MetricsReport.runKinds` counts it. */
export type RunKind = MetricsReport['runKinds'][number]['kind'];
export const RUN_KINDS = listOf<RunKind>()([
  'first',
  'continue',
  'resume',
  'after_answers',
  're_review',
  'review_rework',
  'ci_fix',
  'revision',
  'retry',
  'design_refresh',
  'repair',
]);

/** One halt in the period, explained by the same rules as the voyage's diagnosis. */
export type MetricsHalt = Schemas['MetricsHalt'];

/** One error that repeats: runs, gates and halts grouped by kind and message. */
export type MetricsError = Schemas['MetricsError'];

/** Query of `getMetrics` and `exportMetrics`: the period `[from, to)` (30 days before now by default) and filters. */
export type MetricsQuery = NonNullable<
  operations['getMetrics']['parameters']['query']
>;

/** The counts and medians of one window of `getMetricsTrends`; the reader divides them into signals. */
export type TrendSignals = Schemas['TrendSignals'];

/** Answer of `getMetricsTrends`: the signals per week, the last 28 days against the 28 before, and per harness version. */
export type MetricsTrends = Schemas['MetricsTrends'];

/** Query of `getMetricsTrends`: how many weeks (8, 12 or 26) and the owner, repository and model filters. */
export type MetricsTrendsQuery = NonNullable<
  operations['getMetricsTrends']['parameters']['query']
>;

/** How the judges rated one model's plans over a period (`getPlanPanelMetrics`). */
export type PlanPanelModelRatings = Schemas['PlanPanelModelRatings'];

/** Answer of `getPlanPanelMetrics`: the ratings per model and the judges' panel counts, for one period. */
export type PlanPanelMetrics = Schemas['PlanPanelMetrics'];

/** Query of `getPlanPanelMetrics`: the period `[from, to)` (30 days before now by default). */
export type PlanPanelMetricsQuery = NonNullable<
  operations['getPlanPanelMetrics']['parameters']['query']
>;

/** The tables `exportMetrics` serves (`table`). */
export type MetricsTable =
  operations['exportMetrics']['parameters']['query']['table'];
export const METRICS_TABLES = listOf<MetricsTable>()([
  'runs',
  'halts',
  'gates',
  'errors',
  'waits',
  'implementation',
]);

/** The file formats `exportMetrics` serves (`format`). */
export type MetricsFormat = NonNullable<
  operations['exportMetrics']['parameters']['query']['format']
>;

/** What `exportMetrics` hands over: the file's text and the name the API gives it. Client-side, not in the contract. */
export interface MetricsExport {
  readonly text: string;
  readonly filename: string;
  readonly mediaType: string;
}

/**
 * Where a meeting stands (`MeetingStatus`): `planned`, `in_progress` once started, then `ended`; or ended straight from
 * planned, or `cancelled` while planned. Ended and cancelled are read-only.
 */
export type MeetingStatus = Schemas['MeetingStatus'];
export const MEETING_STATUSES = listOf<MeetingStatus>()([
  'planned',
  'in_progress',
  'ended',
  'cancelled',
]);

/** Who brought a topic up: our side or a stakeholder (`RaisedBy`). */
export type RaisedBy = Schemas['RaisedBy'];
export const RAISED_BY = listOf<RaisedBy>()(['us', 'them']);

/** Whether a topic was noted before the meeting started or raised during it (`TopicOrigin`). */
export type TopicOrigin = Schemas['TopicOrigin'];
export const TOPIC_ORIGINS = listOf<TopicOrigin>()(['planned', 'in_meeting']);

/** An `open` topic can change; a `moved` one went to the next meeting and is read-only where it was (`TopicStatus`). */
export type TopicStatus = Schemas['TopicStatus'];
export const TOPIC_STATUSES = listOf<TopicStatus>()(['open', 'moved']);

/** A recurring meeting (the weekly Finance sync); `cadenceDays` lets the API plan its next meeting itself. */
export type MeetingSeries = Schemas['MeetingSeries'];

/** Answer of `listMeetingSeries`. */
export type MeetingSeriesList = Schemas['MeetingSeriesList'];

/** A meeting without its topics, as `listMeetings` lists it. */
export type MeetingSummary = Schemas['MeetingSummary'];

/** Answer of `listMeetings`: latest start first. */
export type MeetingList = Schemas['MeetingList'];

/** A meeting with its topics in order, each with its notes oldest first. */
export type Meeting = Schemas['Meeting'];

/** One topic of a meeting, with who raised it, where it came from or went, and its notes. */
export type MeetingTopic = Schemas['MeetingTopic'];

/** Where a carried-over topic came from, or where a moved one went. */
export type MeetingTopicLink = Schemas['MeetingTopicLink'];

/** One note under a topic: plain text, untrusted. */
export type MeetingNote = Schemas['MeetingNote'];

/** Answer of `endMeeting`: the ended meeting and, when topics were carried over, the meeting that took them. */
export type EndMeetingResult = Schemas['EndMeetingResult'];

/** Answer of `moveMeetingTopic`: the moved topic and its copy in the meeting that took it. */
export type MoveMeetingTopicResult = Schemas['MoveMeetingTopicResult'];

/** Body of `moveMeetingTopic`: the meeting that takes the topic (else the series' next) and where in its list. */
export type MoveMeetingTopicRequest = Schemas['MoveMeetingTopicRequest'];

/** Body of `setMeetingJiraTarget`: where a one-off meeting's stories are created in Jira; a null key clears it. */
export type MeetingJiraTargetRequest = Schemas['MeetingJiraTargetRequest'];

/** The Confluence page a meeting became (`createMeetingConfluencePage`): its id, title, link, who and when. */
export type MeetingConfluencePage = Schemas['MeetingConfluencePage'];

/** The parent page a series' last Confluence page went under, offered first for its next meeting. */
export type ConfluenceParent = Schemas['ConfluenceParent'];

/** One Confluence page found by `searchConfluencePages`, with its space and the titles above it. */
export type ConfluencePage = Schemas['ConfluencePage'];

/** Answer of `searchConfluencePages`: at most 20 pages, latest changed first. */
export type ConfluencePageList = Schemas['ConfluencePageList'];

/** Body of `createMeetingConfluencePage`: the parent page, the title and the page in Confluence wiki markup. */
export type ConfluencePageRequest = Schemas['ConfluencePageRequest'];

/** An open topic found by `searchMeetings`, with the meeting it is in. */
export type MeetingTopicInContext = Schemas['MeetingTopicInContext'];

/** Answer of `searchMeetings`: meetings, open topics and notes that match, latest meeting first, at most 20 of each. */
export type MeetingSearchResult = Schemas['MeetingSearchResult'];
/** A question, answered, and its new answer (`addMeetingNoteAnswer`). */
export type MeetingNoteAnswerResult = Schemas['MeetingNoteAnswerResult'];

/** Body of `createMeeting`; with `seriesId`, the title and stakeholders default to the series'. */
export type CreateMeetingRequest = Schemas['CreateMeetingRequest'];

/** Body of `updateMeeting`. */
export type UpdateMeetingRequest = Schemas['UpdateMeetingRequest'];

/** Body of `repeatMeeting`: how often a one-off meeting repeats, and the time zone that is counted in. */
export type RepeatMeetingRequest = Schemas['RepeatMeetingRequest'];

/** Body of `endMeeting`: the open topics to carry over, and the meeting that takes them (else the series' next). */
export type EndMeetingRequest = Schemas['EndMeetingRequest'];

/** Body of `addMeetingTopic`. */
export type AddMeetingTopicRequest = Schemas['AddMeetingTopicRequest'];

/** Body of `updateMeetingTopic`. */
export type UpdateMeetingTopicRequest = Schemas['UpdateMeetingTopicRequest'];

/** Body of `setMeetingTopicOrder`: every topic of the meeting, once each. */
export type MeetingTopicOrderRequest = Schemas['MeetingTopicOrderRequest'];

/** Body of `addMeetingNote` and `updateMeetingNote`. */
export type MeetingNoteRequest = Schemas['MeetingNoteRequest'];

/** What a note is: what was said, what was agreed, something to do next, or what is still to answer (`MeetingNoteKind`). */
export type MeetingNoteKind = Schemas['MeetingNoteKind'];
export const MEETING_NOTE_KINDS = listOf<MeetingNoteKind>()([
  'note',
  'decision',
  'action',
  'question',
]);

/** Whether an action is still to do or done, when actions are listed (`MeetingActionStatus`). */
export type MeetingActionStatus = Schemas['MeetingActionStatus'];
export const MEETING_ACTION_STATUSES = listOf<MeetingActionStatus>()([
  'open',
  'done',
]);

/** An image on a note (`MeetingNoteImage`); its bytes come from `getMeetingNoteImage`. */
export type MeetingNoteImage = Schemas['MeetingNoteImage'];

/** The formats a note's image can have: rasters only, recognised by the API from the bytes. */
export type MeetingNoteImageType = MeetingNoteImage['mediaType'];
export const MEETING_NOTE_IMAGE_TYPES = listOf<MeetingNoteImageType>()([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

/** Body of `addMeetingNoteAnswer`. */
export type MeetingNoteAnswerRequest = Schemas['MeetingNoteAnswerRequest'];

/** Body of `setMeetingNoteDone`. */
export type MeetingNoteDoneRequest = Schemas['MeetingNoteDoneRequest'];

/** A note with the topic and meeting it was taken in, as `listMeetingNotes` lists it. */
export type MeetingNoteInContext = Schemas['MeetingNoteInContext'];

/** Answer of `listMeetingNotes`: latest meeting first. */
export type MeetingNoteList = Schemas['MeetingNoteList'];

/** Body of `createMeetingSeries`. */
export type CreateMeetingSeriesRequest = Schemas['CreateMeetingSeriesRequest'];

/** What a series' drafted stories are created as in Jira; `Story` by default (`JiraIssueType`). */
export type JiraIssueType = Schemas['JiraIssueType'];
export const JIRA_ISSUE_TYPES = listOf<JiraIssueType>()([
  'Story',
  'Task',
  'Bug',
]);

/** Body of `updateMeetingSeries`: where the series' stories are created in Jira; a null project turns it off. */
export type UpdateMeetingSeriesRequest = Schemas['UpdateMeetingSeriesRequest'];

/** A user story in Ahoy's fixed template, as the agent wrote it and the API checked it (`StoryTemplate`). */
export type StoryTemplate = Schemas['StoryTemplate'];

/**
 * `drafting`, then `ready` (or `failed`), then `created` in Jira (`MeetingStoryDraftStatus`); a grill is `asking` between
 * its questions and the story.
 */
export type MeetingStoryDraftStatus = Schemas['MeetingStoryDraftStatus'];
export const MEETING_STORY_DRAFT_STATUSES = listOf<MeetingStoryDraftStatus>()([
  'drafting',
  'asking',
  'ready',
  'failed',
  'created',
]);

/** A user story an agent drafted from a meeting topic, and where it stands. */
export type MeetingStoryDraft = Schemas['MeetingStoryDraft'];

/** Answer of `listMeetingStoryDrafts`: newest first, discarded ones left out. */
export type MeetingStoryDraftList = Schemas['MeetingStoryDraftList'];

/** Body of `requestMeetingStoryDraft`; it may spend AIU, so `confirmSpend` is required. */
export type MeetingStoryDraftRequest = Schemas['MeetingStoryDraftRequest'];

/** `draft`: the agent writes the story from the notes; `grill`: it asks the person questions first (`MeetingStoryMode`). */
export type MeetingStoryMode = Schemas['MeetingStoryMode'];
export const MEETING_STORY_MODES = listOf<MeetingStoryMode>()([
  'draft',
  'grill',
]);

/** One answer the agent offers to a grill's question; exactly one per question is recommended (`GrillOption`). */
export type GrillOption = Schemas['GrillOption'];

/** One of a grill's questions, numbered `Q1`.. (`GrillQuestion`). */
export type GrillQuestion = Schemas['GrillQuestion'];

/** How a question was answered: an option, left open for the story, or in the person's own words (`GrillChoice`). */
export type GrillChoice = Schemas['GrillChoice'];
export const GRILL_CHOICES = listOf<GrillChoice>()(['option', 'open', 'own']);

/** An answer as the API keeps it, with the question as it was asked (`GrillAnswer`). */
export type GrillAnswer = Schemas['GrillAnswer'];

/** Body of `answerMeetingStoryQuestions`; the run that writes the story may spend AIU, so `confirmSpend` is required. */
export type MeetingStoryAnswersRequest = Schemas['MeetingStoryAnswersRequest'];

/** One answer in `MeetingStoryAnswersRequest`. */
export type GrillAnswerInput = MeetingStoryAnswersRequest['answers'][number];

/** The duties that rotate each sprint: the sprint person (the devs) and the lunch and retro host (anyone) (`CrewRole`). */
export type CrewRole = Schemas['CrewRole'];
export const CREW_ROLES = listOf<CrewRole>()(['sprint_person', 'lunch_host']);

/** Where a sprint's days come from: Jira's sprint, or projected by Ahoy at the team's cadence. */
export type CrewSprintState = Schemas['CrewSprint']['state'];
export const CREW_SPRINT_STATES = listOf<CrewSprintState>()([
  'active',
  'future',
  'closed',
  'projected',
]);

/** How a person changes who is on for a sprint (`CrewChangeRequest.mode`). */
export type CrewChangeMode = NonNullable<Schemas['CrewChangeRequest']['mode']>;
export const CREW_CHANGE_MODES = listOf<CrewChangeMode>()([
  'swap',
  'skip',
  'restart',
]);

/** A recorded change's mode: `restart` moves the order's start instead, so it is never one. */
export type CrewRecordedMode = NonNullable<
  Schemas['CrewAssignment']['change']
>['mode'];
export const CREW_RECORDED_MODES = listOf<CrewRecordedMode>()(['swap', 'skip']);

/** Days a member is away, both included. */
export type CrewTimeOff = Schemas['CrewTimeOff'];

/** A member of the crew with the turns they take and their time off. */
export type CrewMember = Schemas['CrewMember'];

/** Who is on for one role in one sprint, who the order named, and whether they are away. */
export type CrewAssignment = Schemas['CrewAssignment'];

/** One sprint of the crew page with who is on for each role. */
export type CrewSprint = Schemas['CrewSprint'];

/** Answer of `getCrew`: the members and the current sprint with the next five. */
export type Crew = Schemas['Crew'];

/** Body of `addCrewMember`. */
export type CrewMemberRequest = Schemas['CrewMemberRequest'];

/** Body of `updateCrewMember`: absent fields keep their values. */
export type UpdateCrewMemberRequest = Schemas['UpdateCrewMemberRequest'];

/** Body of `addCrewTimeOff`. */
export type CrewTimeOffRequest = Schemas['CrewTimeOffRequest'];

/** Body of `changeCrewSprint`. */
export type CrewChangeRequest = Schemas['CrewChangeRequest'];

/** Answer of `getMe`: the signed-in person, whether they may change the team's settings, and their side of a meeting. */
export type Me = Schemas['Me'];

/** Answer of `getSonarSettings`: the servers and repositories, and whether the person may change them. */
export type SonarSettings = Schemas['SonarSettings'];

/** A SonarQube server; its token is never sent back, only its last four characters (`tokenHint`). */
export type SonarServer = Schemas['SonarServer'];

/** Body of `addSonarServer`. */
export type SonarServerRequest = Schemas['SonarServerRequest'];

/** Body of `updateSonarServer`: the server's `version`, and what changes. */
export type SonarServerChange = Schemas['SonarServerChange'];

/** A repository and the server its SonarQube project is on. */
export type SonarRepository = Schemas['SonarRepository'];

/** Body of `addSonarRepository`. */
export type SonarRepositoryRequest = Schemas['SonarRepositoryRequest'];

/** Body of `updateSonarRepository`: `projectKey: null` clears the key. */
export type SonarRepositoryChange = Schemas['SonarRepositoryChange'];

/** One change to a team setting: who, when, which row and what changed (a token only as its last four characters). */
export type SettingsEvent = Schemas['SettingsEvent'];

/** Answer of `listSettingsEvents`, newest first. */
export type SettingsEventPage = Schemas['SettingsEventPage'];

/** Which part of the team settings a history entry belongs to. */
export type SettingsSection = NonNullable<
  NonNullable<
    operations['listSettingsEvents']['parameters']['query']
  >['section']
>;

/** Answer of `getJiraSettings`: Jira as set (null while it is off), and what the person and the API can do. */
export type JiraSettingsPage = Schemas['JiraSettingsPage'];

/** Jira's settings: the connection (its token only as the last four characters), the backlog, board and story fields. */
export type JiraSettings = Schemas['JiraSettings'];

/** A field every story created from a meeting carries, with its value as Jira's create takes it. */
export type JiraFixedField = Schemas['JiraFixedField'];

/** What "Test connection" found, kept as the last test. */
export type JiraTest = Schemas['JiraTest'];

/** What a connection test can find. */
export type JiraTestResult = JiraTest['result'];
export const JIRA_TEST_RESULTS = listOf<JiraTestResult>()([
  'ok',
  'refused',
  'unreachable',
]);

/** The crew's board, as Jira named it when it was set. */
export type JiraBoard = NonNullable<JiraSettings['board']>;

/** The board's active sprint, or its next one. */
export type JiraCurrentSprint = NonNullable<JiraSettings['currentSprint']>;

/** Body of `putJiraConnection`: the base URL and, to connect or move, the token. */
export type JiraConnectionRequest = Schemas['JiraConnectionRequest'];

/** Body of `updateJiraSettings`: the version and what changes. */
export type JiraSettingsChange = Schemas['JiraSettingsChange'];

/** Answer of `previewJiraBacklog`: how many issues a query matches, and the first. */
export type JiraBacklogPreview = Schemas['JiraBacklogPreview'];

/** Answer of `listJiraFields`: the fields whose name or id holds the search. */
export type JiraFieldPage = Schemas['JiraFieldPage'];

/** One of Jira's fields, found by `listJiraFields`. */
export type JiraField = JiraFieldPage['items'][number];

/** Answer of `getConfluenceSettings`: Confluence as set (null while it is off), and what the person and the API can do. */
export type ConfluenceSettingsPage = Schemas['ConfluenceSettingsPage'];

/** Confluence's settings: the connection (its token only as the last four characters) and the space searched. */
export type ConfluenceSettings = Schemas['ConfluenceSettings'];

/** What Confluence's "Test connection" found, kept as the last test. */
export type ConfluenceTest = Schemas['ConfluenceTest'];

/** What a Confluence connection test can find. */
export type ConfluenceTestResult = ConfluenceTest['result'];
export const CONFLUENCE_TEST_RESULTS = listOf<ConfluenceTestResult>()([
  'ok',
  'refused',
  'unreachable',
]);

/** Body of `putConfluenceConnection`: the base URL and, to connect or move, the token. */
export type ConfluenceConnectionRequest =
  Schemas['ConfluenceConnectionRequest'];

/** Body of `updateConfluenceSettings`: the version and the space key, null for every space. */
export type ConfluenceSettingsChange = Schemas['ConfluenceSettingsChange'];

/** Answer of `getTeamsSettings`: the crew's channel (null while it is off), and what the person and the API can do. */
export type TeamsSettingsPage = Schemas['TeamsSettingsPage'];

/** The crew's Teams channel: the webhook only as its host, the UI's address and the last card posted. */
export type TeamsSettings = Schemas['TeamsSettings'];

/** The last card Ahoy posted to the channel, and whether Teams took it. */
export type TeamsLastCard = NonNullable<TeamsSettings['lastCard']>;

/** Whether Teams took a card. */
export type TeamsCardResult = TeamsLastCard['result'];
export const TEAMS_CARD_RESULTS = listOf<TeamsCardResult>()([
  'posted',
  'failed',
]);

/** Body of `putTeamsWebhook`: connect the channel, or give it a new webhook. */
export type TeamsWebhookRequest = Schemas['TeamsWebhookRequest'];

/** Body of `updateTeamsSettings`: the UI's address the cards' button opens; null drops it. */
export type TeamsSettingsChange = Schemas['TeamsSettingsChange'];

/** Answer of `sendTeamsTestCard`: whether Teams took the test card. */
export type TeamsCardOutcome = Schemas['TeamsCardOutcome'];

/** Answer of `getFigmaSettings`: Figma as saved, or the defaults, and what the person and the API can do. */
export type FigmaSettingsPage = Schemas['FigmaSettingsPage'];

/** Figma's settings: the token only as its last four characters, the UI builders and the design kit's prefix. */
export type FigmaSettings = Schemas['FigmaSettings'];

/** The saved Figma token, as the API shows it. */
export type FigmaToken = NonNullable<FigmaSettings['token']>;

/** The runner key the implementation workflow fetches node trees with, as the API shows it: never the key. */
export type RunnerKey = NonNullable<FigmaSettings['runnerKey']>;

/** Answer of `generateRunnerKey`: the key, shown this once, and Figma's settings with its last four characters. */
export type GeneratedRunnerKey = Schemas['GeneratedRunnerKey'];

/** What "Test token" found, kept as the last test. */
export type FigmaTest = Schemas['FigmaTest'];

/** What a token test can find. */
export type FigmaTestResult = FigmaTest['result'];
export const FIGMA_TEST_RESULTS = listOf<FigmaTestResult>()([
  'ok',
  'refused',
  'unreachable',
]);

/** Body of `putFigmaToken`. */
export type FigmaTokenRequest = Schemas['FigmaTokenRequest'];

/** Body of `updateFigmaSettings`: the UI builders or the design kit's prefix. */
export type FigmaSettingsChange = Schemas['FigmaSettingsChange'];

/** Answer of `getAgentSettings`: who runs each job, the profiles at the content repository's HEAD, and those gone. */
export type AgentSettingsPage = Schemas['AgentSettingsPage'];

/** Who runs each of the agents' jobs; a null profile turns Story drafts or Business-rule review off. */
export type AgentSettings = Schemas['AgentSettings'];

/** One of the agents' jobs whose profile is a setting. */
export type AgentJob = Schemas['AgentJob'];
export const AGENT_JOBS = listOf<AgentJob>()([
  'refinementAgent',
  'diagnosisAgent',
  'storyDraftAgent',
  'productAgent',
  'knowledgeAgent',
]);

/** A job whose profile the content repository's HEAD no longer has. */
export type AgentMissingProfile = AgentSettingsPage['missing'][number];

/** Body of `updateAgentSettings`; turning on a job that spends AIU needs `confirmSpend: true`. */
export type AgentSettingsChange = Schemas['AgentSettingsChange'];

/**
 * Answer of `getPrCommentSettings`: whether Ahoy posts its replies to pull request comments, the comments per review
 * round, and whether this deployment's reconciler can post at all.
 */
export type PrCommentSettingsPage = Schemas['PrCommentSettingsPage'];

/** Whether replies are on and how many comments a review round is given. */
export type PrCommentSettings = Schemas['PrCommentSettings'];

/** Body of `updatePrCommentSettings`; turning replies on needs `confirmReplies: true`. */
export type PrCommentSettingsChange = Schemas['PrCommentSettingsChange'];

/** Answer of `getPeopleSettings`, `putPerson` and `removePerson`: the deployment's people and the members added. */
export type PeoplePage = Schemas['PeoplePage'];

/** One of the deployment's own people (`AHOY_ALLOWED_QNUMBERS`, `AHOY_ADMIN_QNUMBERS`), read-only in the UI. */
export type DeploymentPerson = Schemas['DeploymentPerson'];

/** Someone an admin let into Ahoy from Team settings › People. */
export type Member = Schemas['Member'];

/** `member` uses Ahoy; `admin` also changes the team's settings (`MemberRole`). */
export type MemberRole = Schemas['MemberRole'];
export const MEMBER_ROLES = listOf<MemberRole>()(['member', 'admin']);

/** The side of a meeting a person is on (`MemberSide`): the topics they raise start on it. */
export type MemberSide = Schemas['MemberSide'];
export const MEMBER_SIDES = listOf<MemberSide>()(['us', 'them']);

/** Body of `putPerson`. */
export type PersonChange = Schemas['PersonChange'];

/** Answer of `getSetup` and `keepPhaseDefaults`: what the installation and the team still need before stories run. */
export type Setup = Schemas['Setup'];

/** One step of the Setup page: who fixes it, whether voyages need it, where it stands and the section that fixes it. */
export type SetupStep = Schemas['SetupStep'];
export const SETUP_STEP_STATES = listOf<SetupStep['state']>()([
  'done',
  'missing',
  'attention',
  'optional',
]);
export const SETUP_STEP_GROUPS = listOf<SetupStep['group']>()([
  'installation',
  'team',
  'you',
]);
export const SETUP_STEP_KEYS = listOf<SetupStep['key']>()([
  'database',
  'content',
  'secrets',
  'runs',
  'mcp',
  'jira',
  'people',
  'agents',
  'phases',
  'meetings',
  'teams',
  'sonar',
  'figma',
  'defects',
  'environments',
  'branch_releases',
  'copilot',
]);

/** Answer of `getMyCopilotToken`: the person's own Copilot token, only as its last four characters. */
export type MyCopilotToken = Schemas['MyCopilotToken'];

/** The saved Copilot token, as the API shows it. */
export type CopilotTokenSaved = NonNullable<MyCopilotToken['token']>;

/** What "Test" found: who GitHub says the token is, or why not. */
export type CopilotTokenTest = Schemas['CopilotTokenTest'];
export const COPILOT_TEST_RESULTS = listOf<CopilotTokenTest['result']>()([
  'works',
  'refused',
  'unreachable',
]);

/** Body of `putMyCopilotToken`. */
export type CopilotTokenRequest = Schemas['CopilotTokenRequest'];

/** Answer of `getMeetingSettings`: the names of the two sides of a meeting, and whether the person may change them. */
export type MeetingSettingsPage = Schemas['MeetingSettingsPage'];

/** The names shown for our side and the stakeholders' side of a meeting. */
export type MeetingSettings = Schemas['MeetingSettings'];

/** Body of `updateMeetingSettings`: either name or both. */
export type MeetingSettingsChange = Schemas['MeetingSettingsChange'];

/**
 * Answer of `getProductSettings`: the team's Product defaults, the Product conversations' model, and whether the person
 * may change them.
 */
export type ProductSettingsPage = Schemas['ProductSettingsPage'];

/** The Jira project, Confluence spaces and repositories every Product conversation starts with. */
export type ProductSettings = Schemas['ProductSettings'];

/** Body of `updateProductSettings`: any of the defaults. */
export type ProductSettingsChange = Schemas['ProductSettingsChange'];

/** Answer of `getDefectSettings`: the defect watch's settings and whether the person may change them. */
export type DefectSettingsPage = Schemas['DefectSettingsPage'];

/** Whether the watch is on, its query and the priorities tried. */
export type DefectSettings = Schemas['DefectSettings'];

/** Body of `updateDefectSettings`. */
export type DefectSettingsChange = Schemas['DefectSettingsChange'];

/** Answer of `listDefects`: the open defects as the watch last read them, and that pass. */
export type DefectList = Schemas['DefectList'];

/** One defect the watch saw, with its triage, whether someone ignored it, and its voyage if one was started. */
export type Defect = Schemas['Defect'];

/** What fixed rules say of a defect: whether Ahoy could try to fix it. */
export type DefectTriage = Defect['triage'];
export const DEFECT_TRIAGES = listOf<DefectTriage>()(['can_try', 'out']);

/** Whether a reproduction's verdict only shows (`advisory`) or decides what the watch starts by itself (`required`). */
export type ReproduceMode = DefectSettings['reproduceMode'];
export const REPRODUCE_MODES = listOf<ReproduceMode>()([
  'advisory',
  'required',
]);

/** A defect's latest reproduction: the run that tried it on an environment, and its verdict once it ended. */
export type DefectReproduction = Schemas['DefectReproduction'];
export const REPRODUCTION_STATUSES = listOf<DefectReproduction['status']>()([
  'queued',
  'running',
  'succeeded',
  'failed',
  'budget_exceeded',
  'timed_out',
  'cancelled',
  'output_violation',
  'auth_failed',
  'lost',
]);

/** What a reproduction found: the verdict, why, the steps it took and what the browser reported. */
export type Reproduction = Schemas['Reproduction'];

/** One call of `http_request` a browser run sent, as its results list it: never a header or a body. */
export type ApiRequest = Schemas['ApiRequest'];
export const REPRODUCTION_VERDICTS = listOf<Reproduction['verdict']>()([
  'reproduced',
  'not_reproduced',
  'inconclusive',
]);

/** One screenshot or recording a reproduction kept, without its bytes (`getDefectEvidence` reads them). */
export type ReproductionEvidence = Schemas['ReproductionEvidence'];
export const EVIDENCE_KINDS = listOf<ReproductionEvidence['kind']>()([
  'screenshot',
  'video',
]);
export const EVIDENCE_MEDIA_TYPES = listOf<ReproductionEvidence['mediaType']>()(
  ['image/png', 'image/jpeg', 'video/webm']
);

/** Body of `reproduceDefect`: the spend confirmed, and the environment when it is not the settings' one. */
export type ReproduceDefectRequest = Schemas['ReproduceDefectRequest'];

/** Answer of `getEnvironments`: the environments a defect may be reproduced in, and the hosts Team settings › Defects allows. */
export type EnvironmentsPage = Schemas['EnvironmentsPage'];

/** One environment, as adding, changing or testing it answers it. A password is never part of it. */
export type Environment = Schemas['Environment'];

/** One environment of the page: with whether its password opens, whether defects use it and whether a test runs. */
export type EnvironmentRow = EnvironmentsPage['environments'][number];

/** How a browser signs in to an environment: not at all, or by filling one form. */
export type EnvironmentSignIn = Environment['signIn'];

/** What the last Test sign-in of an environment found. */
export type EnvironmentTest = NonNullable<Environment['lastTest']>;
export const ENVIRONMENT_TEST_RESULTS = listOf<EnvironmentTest['result']>()([
  'signed_in',
  'refused',
  'unreachable',
  'failed',
]);

/** Body of `addEnvironment`. */
export type EnvironmentRequest = Schemas['EnvironmentRequest'];

/** Body of `updateEnvironment`: every field again, with the version read. */
export type EnvironmentChange = Schemas['EnvironmentChange'];

/** One step of a login over several pages: types the user or the password, picks an option, or clicks. */
export type SignInStep = Schemas['SignInStep'];
export const SIGN_IN_STEP_ACTIONS = listOf<SignInStep['action']>()([
  'fill_user',
  'fill_password',
  'select',
  'click',
]);

/** How an environment signs in, as a request names it; the password only when it is set or replaced. */
export type SignInRequest = Schemas['SignInRequest'];

/** A named account of an environment besides its own (`main`): who it is, its user and its last Test sign-in. */
export type EnvironmentAccount = Schemas['EnvironmentAccount'];

/** A named account as a request names it: `id` keeps an account it has, the password only when set or replaced. */
export type EnvironmentAccountRequest = Schemas['EnvironmentAccountRequest'];

/** How an environment receives a deploy: not at all, or as a slot leased to one story at a time (`deploy`). */
export type EnvironmentDeploy = Environment['deploy'];

/** The deploy kinds an environment can have. */
export type EnvironmentDeployKind = EnvironmentDeploy['kind'];
export const ENVIRONMENT_DEPLOY_KINDS = listOf<EnvironmentDeployKind>()([
  'none',
  'slot',
]);

/** Body of `setEnvironmentDeploy`: the kind, with the slot key and check URLs of a slot, and the version read. */
export type EnvironmentDeployRequest = Schemas['EnvironmentDeployRequest'];

/** When the slots switch off each day, in an IANA time zone. */
export type DailyEnd = Schemas['DailyEnd'];

/** The Slots block: the deploy workflow every slot shares, its inputs, the lease length and the daily end. */
export type SlotSettings = Schemas['SlotSettings'];

/** Body of `saveSlotSettings`; `version` is left out only for the first save. */
export type SlotSettingsRequest = Schemas['SlotSettingsRequest'];

/** Answer of `getSlotSettings`: the Slots block, its defaults, and the leases that hold a slot now. */
export type SlotSettingsPage = Schemas['SlotSettingsPage'];

/** A lease of a slot to a story: what it deploys, where it is, and when it ends. */
export type SlotLease = Schemas['SlotLease'];

/** Where a lease is: `queued`, `deploying` and `ready` hold the slot; `failed` and `released` have ended. */
export type SlotLeaseState = SlotLease['state'];
export const SLOT_LEASE_STATES = listOf<SlotLeaseState>()([
  'queued',
  'deploying',
  'ready',
  'failed',
  'released',
]);

/** One repository a lease deploys: its key in the versions input, its branch and the commits asked for and found. */
export type SlotLeaseRepository = SlotLease['repositories'][number];

/** Body of `requestDeploy`: a slot environment's id or `any`, and `confirm: true`. */
export type DeployRequest = Schemas['DeployRequest'];

/** How a slot stands for a story: free, the story's own, another story's, or unusable (a check URL is missing). */
export type SlotStanding = Schemas['SlotStanding'];
export type SlotStandingKind = SlotStanding['kind'];
export const SLOT_STANDING_KINDS = listOf<SlotStandingKind>()([
  'free',
  'this_story',
  'other_story',
  'unusable',
]);

/** Answer of `getStoryDeployTargets`: the Deploy menu's slots, Any free slot, and the story's own lease. */
export type StoryDeployTargets = Schemas['StoryDeployTargets'];

/** One slot of the Deploy menu. */
export type SlotTarget = StoryDeployTargets['slots'][number];

/** Answer of `getStoryDeploys`: the story's leases, newest first. */
export type StoryDeploys = Schemas['StoryDeploys'];

/** Body of `evaluateSlotLease`: the spend confirmed. */
export type EvaluateRequest = Schemas['EvaluateRequest'];

/** One acceptance evaluation of a story in the slot of a lease: what it tested, its run and its results once it ended. */
export type StoryEvaluation = Schemas['StoryEvaluation'];

/** Answer of `getStoryEvaluations`: the story's last 20 evaluations, newest first, and whether Evaluate would be taken. */
export type StoryEvaluations = Schemas['StoryEvaluations'];

/** Whether Evaluate would be taken now: the lease holding a slot for the story, and why not (null when it would). */
export type EvaluateAvailability = StoryEvaluations['evaluate'];

/** What an evaluation found: a verdict, why, one result per criterion with its steps, and what the browser reported. */
export type Acceptance = Schemas['Acceptance'];
/** An evaluation's verdict: failed when any criterion failed, else not_testable when any was, else passed. */
export type AcceptanceVerdict = Acceptance['verdict'];
/** Every verdict, as the guards accept them. */
export const ACCEPTANCE_VERDICTS = listOf<AcceptanceVerdict>()([
  'passed',
  'failed',
  'not_testable',
  'inconclusive',
]);

/** A file an evaluation chose from the library or wrote, as the harness lists it beside the results. */
export type UsedTestFile = NonNullable<Acceptance['testFiles']>[number];

/** A copy of a test file an evaluation uploaded, kept with its evidence until `expiresAt`. */
export type EvaluationFile = Schemas['EvaluationFile'];
/** Where a used file came from: the team's library, or written by the agent. */
export type TestFileSource = EvaluationFile['source'];
/** Every source, as the guards accept them. */
export const TEST_FILE_SOURCES = listOf<TestFileSource>()(['library', 'agent']);

/** Answer of `getTestFiles`: the team's library, what it takes, its limits and whether the reader may change them. */
export type TestFilesPage = Schemas['TestFilesPage'];
/** One file of the library: its name, what it holds, its type and size, and who changed it last. */
export type TestFile = Schemas['TestFile'];
/** The library's size limits, an admin's or the defaults (version 0). */
export type TestFileLimits = Schemas['TestFileLimits'];
/** Body of `updateTestFileLimits`: the size per file and of the library, with the version read. */
export type TestFileLimitsRequest =
  operations['updateTestFileLimits']['requestBody']['content']['application/json'];

/** One criterion's result. */
export type CriterionOutcome = Acceptance['criteria'][number];
/** A criterion's result. */
export type CriterionResult = CriterionOutcome['result'];
/** Every criterion result, as the guards accept them. */
export const CRITERION_RESULTS = listOf<CriterionResult>()([
  'passed',
  'failed',
  'not_testable',
]);

/**
 * Answer of `getBranchReleaseSettings`: each repository's branch release workflow and its inputs, and whether this
 * deployment's reconciler starts workflows at all.
 */
export type BranchReleaseSettingsPage = Schemas['BranchReleaseSettingsPage'];

/** A repository and the `workflow_dispatch` workflow its pull request branches are released to TEST with. */
export type BranchReleaseRepository = Schemas['BranchReleaseRepository'];

/** Body of `addBranchReleaseRepository`. */
export type BranchReleaseRepositoryRequest =
  Schemas['BranchReleaseRepositoryRequest'];

/** Body of `updateBranchReleaseRepository`: `inputs` replaces them all. */
export type BranchReleaseRepositoryChange =
  Schemas['BranchReleaseRepositoryChange'];

/** A workflow's inputs by name, each sent as text. */
export type BranchReleaseInputs = Schemas['BranchReleaseInputs'];

/** Answer of `getStoryBranchReleases`: what each work package with an open pull request can release, and the past. */
export type StoryBranchReleases = Schemas['StoryBranchReleases'];

/** A work package whose pull request branch can be released, with its repository's workflow (null: none set). */
export type BranchReleaseTarget = Schemas['BranchReleaseTarget'];

/** A release a person asked for, and where it is. */
export type BranchRelease = Schemas['BranchRelease'];

/** Body of `requestBranchRelease`; `confirm` must be true. */
export type BranchReleaseRequest = Schemas['BranchReleaseRequest'];

/** Body of `requestAllBranchReleases`; `confirm` must be true. */
export type BranchReleaseAllRequest = Schemas['BranchReleaseAllRequest'];

/** Answer of `requestAllBranchReleases`: the releases queued, one per repository, and the repositories left out. */
export type BranchReleaseBatch = Schemas['BranchReleaseBatch'];

/** A repository a release of the whole voyage left out, and why. */
export type BranchReleaseSkip = Schemas['BranchReleaseSkip'];

/** Why a repository was left out: no release workflow, or a release still queued. */
export type BranchReleaseSkipReason = BranchReleaseSkip['reason'];
export const BRANCH_RELEASE_SKIP_REASONS = listOf<BranchReleaseSkipReason>()([
  'no_workflow',
  'queued',
]);

/** Where a release is: queued for the reconciler, started on GitHub, or refused by it. */
export type BranchReleaseStatus = BranchRelease['status'];
export const BRANCH_RELEASE_STATUSES = listOf<BranchReleaseStatus>()([
  'queued',
  'dispatched',
  'failed',
]);

/**
 * Answer of `getPhaseSettings`: each phase as its runs use it now, what the deployment gives it, what an admin set, and
 * the model catalogue.
 */
export type PhaseSettingsPage = Schemas['PhaseSettingsPage'];

/** One phase on the Phases page. */
export type PhaseSettingsRow = PhaseSettingsPage['phases'][number];

/** A phase's model, effort, AIU cap per run, timeout and wait for CI; null where it has none. */
export type PhaseValues = Schemas['PhaseValues'];

/** A field of a phase the team settings can set. */
export type PhaseSettingField = Schemas['PhaseSettingField'];
export const PHASE_SETTING_FIELDS = listOf<PhaseSettingField>()([
  'model',
  'reasoningEffort',
  'budgetNanoAiu',
  'timeoutSeconds',
  'ciWaitMinutes',
]);

/** A phase's MCP servers and where they come from: the deployment, the code, the agent profile, or none (D23). */
export type PhaseMcpServers = PhaseSettingsRow['mcpServers'];
export type McpSource = PhaseMcpServers['from'];
export const MCP_SOURCES = listOf<McpSource>()([
  'deployment',
  'built_in',
  'profile',
  'none',
]);

/** An agent profile at HEAD that uses MCP servers, with its servers. */
export type AgentMcpServers = PhaseSettingsPage['agentMcpServers'][number];

/** Where the model catalogue comes from. */
export type CatalogSource = ModelCatalog['source'];
export const CATALOG_SOURCES = listOf<CatalogSource>()([
  'built_in',
  'file',
  'settings',
]);

/** The plan panel on the Phases page: what stories planned by panel run on, where it comes from, and what was saved. */
export type PhaseSettingsPlanPanel = NonNullable<
  PhaseSettingsPage['planPanel']
>;

/** A plan panel as `updatePhaseSettings` takes it; null in `PhaseSettingsChange.planPanel` is the built-in one. */
export type PlanPanelChange = NonNullable<PhaseSettingsChange['planPanel']>;

/** One phase's change: a value sets a field, null gives it back to the deployment. */
export type PhaseChange = Schemas['PhaseChange'];

/** Body of `updatePhaseSettings`; raising any phase's AIU cap needs `confirmSpend: true`. */
export type PhaseSettingsChange = Schemas['PhaseSettingsChange'];

/** Query of `listMeetingNotes`: one kind, optionally of one series or meeting, and open or done actions. */
export type ListMeetingNotesQuery =
  operations['listMeetingNotes']['parameters']['query'];

/** Query of `listMeetings`. */
export type ListMeetingsQuery = NonNullable<
  operations['listMeetings']['parameters']['query']
>;

/** A built-in recipe of a Product page conversation: what it adds to every question. */
export type ConversationRecipe = Schemas['ConversationRecipe'];
export const CONVERSATION_RECIPES = listOf<ConversationRecipe>()([
  'split-epic',
  'story-ready',
  'how-today',
]);

/** What may be pinned to a conversation for the agent to read. */
export type ConversationContextKind = Schemas['ConversationContextKind'];
export const CONVERSATION_CONTEXT_KINDS = listOf<ConversationContextKind>()([
  'jira',
  'meeting_topic',
  'defect',
  'figma',
  'repository',
  'feedback_item',
  'feedback_section',
]);

/** One pinned item, with what the page shows for it. */
export type ConversationContextItem = Schemas['ConversationContextItem'];

/** A story or a meeting topic the agent proposed in a turn. */
export type ConversationProposal = Schemas['ConversationProposal'];

/** What a proposal became (a Jira issue, or a meeting topic), who made it so and when. */
export type ProposalDone = Schemas['ProposalDone'];
export type JiraChange = Schemas['JiraChange'];

/** Body of `createProposalIssue`: the Jira project, and the issue type (Story when left out). */
export type ProposalIssueRequest = Schemas['ProposalIssueRequest'];

/** Body of `addProposalToMeeting`: the planned or running meeting. */
export type ProposalTopicRequest = Schemas['ProposalTopicRequest'];

/** Something the agent flagged about a proposal, with its evidence. */
export type ProposalFlag = Schemas['ProposalFlag'];

/** One question of a conversation and how it was answered. */
export type ConversationTurn = Schemas['ConversationTurn'];

/** Where a turn is: waiting, being answered, or done. */
export type ConversationTurnStatus = ConversationTurn['status'];
export const CONVERSATION_TURN_STATUSES = listOf<ConversationTurnStatus>()([
  'queued',
  'handed',
  'answered',
  'failed',
  'cancelled',
]);

/** A conversation as the list shows it. */
export type ConversationSummary = Schemas['ConversationSummary'];

/** Answer of `listConversations`. */
export type ConversationList = ItemList<ConversationSummary>;

/** A conversation with its context, turns and session. */
export type Conversation = Schemas['Conversation'];

/** Body of `createConversation`. */
export type NewConversation = Schemas['NewConversation'];

/** Body of `updateConversation`: a new title, or sharing. */
export type ConversationChange = Schemas['ConversationChange'];
export type ConversationLookUp = Schemas['ConversationLookUp'];
/** A model and effort a conversation runs on; null is the next default. */
export type ConversationModel = Schemas['ConversationModel'];

/** Body of `setConversationContext`: everything pinned, replacing what was. */
export type ConversationContextChange = Schemas['ConversationContextChange'];

/** Body of `askConversation`; it may start a session that spends AIU, so `confirmSpend` is required. */
export type ConversationTurnRequest = Schemas['ConversationTurnRequest'];

/** How a stakeholder feedback topic is classified. */
export type FeedbackTopicType = Schemas['FeedbackTopicType'];
export const FEEDBACK_TOPIC_TYPES = listOf<FeedbackTopicType>()([
  'defect',
  'feature',
  'unsure',
]);

/** Which triage bucket a stakeholder feedback topic is in. */
export type FeedbackBucket = Schemas['FeedbackBucket'];
export const FEEDBACK_BUCKETS = listOf<FeedbackBucket>()(['to_look', 'looked']);

/** How a stakeholder feedback topic reached `looked`. */
export type FeedbackOutcomeKind = Schemas['FeedbackOutcomeKind'];
export const FEEDBACK_OUTCOME_KINDS = listOf<FeedbackOutcomeKind>()([
  'jira',
  'looked_at',
  'resolved',
  'not_now',
]);

/** Jira issue type when creating a ticket from a feedback topic. */
export type FeedbackJiraIssueType = Schemas['FeedbackJiraIssueType'];
export const FEEDBACK_JIRA_ISSUE_TYPES = listOf<FeedbackJiraIssueType>()([
  'Bug',
  'Story',
  'Task',
]);

export type FeedbackImage = Schemas['FeedbackImage'];
export type FeedbackConversationLink = Schemas['FeedbackConversationLink'];
export type FeedbackMeetingLink = Schemas['FeedbackMeetingLink'];
export type FeedbackOutcome = Schemas['FeedbackOutcome'];
export type FeedbackTopic = Schemas['FeedbackTopic'];
export type FeedbackSection = Schemas['FeedbackSection'];
export type FeedbackLabel = Schemas['FeedbackLabel'];
export type CreateFeedbackLabelRequest = Schemas['CreateFeedbackLabelRequest'];
export type UpdateFeedbackLabelRequest = Schemas['UpdateFeedbackLabelRequest'];
export type FeedbackBoard = Schemas['FeedbackBoard'];
export type CreateFeedbackSectionRequest =
  Schemas['CreateFeedbackSectionRequest'];
export type UpdateFeedbackSectionRequest =
  Schemas['UpdateFeedbackSectionRequest'];
export type CreateFeedbackTopicRequest = Schemas['CreateFeedbackTopicRequest'];
export type UpdateFeedbackTopicRequest = Schemas['UpdateFeedbackTopicRequest'];
export type SetFeedbackOutcomeRequest = Schemas['SetFeedbackOutcomeRequest'];
export type CreateFeedbackJiraIssueRequest =
  Schemas['CreateFeedbackJiraIssueRequest'];
export type AddFeedbackToMeetingRequest =
  Schemas['AddFeedbackToMeetingRequest'];

/** Where an agent's Jira draft of a feedback topic is: being written, ready to review, failed, or in Jira. */
export type FeedbackJiraDraftStatus = Schemas['FeedbackJiraDraftStatus'];
export const FEEDBACK_JIRA_DRAFT_STATUSES = listOf<FeedbackJiraDraftStatus>()([
  'drafting',
  'ready',
  'failed',
  'created',
]);

/** Which template a draft is written in: `story` for a Story or Task, `defect` for a Bug. */
export type FeedbackJiraDraftTemplate = Schemas['FeedbackJiraDraftTemplate'];
export const FEEDBACK_JIRA_DRAFT_TEMPLATES =
  listOf<FeedbackJiraDraftTemplate>()(['story', 'defect']);

export type DefectScreenshot = Schemas['DefectScreenshot'];
export type DefectTemplate = Schemas['DefectTemplate'];
export type FeedbackJiraDraftSummary = Schemas['FeedbackJiraDraftSummary'];
export type FeedbackJiraDraft = Schemas['FeedbackJiraDraft'];
export type FeedbackJiraDraftRequest = Schemas['FeedbackJiraDraftRequest'];
export type UpdateFeedbackJiraDraftRequest =
  Schemas['UpdateFeedbackJiraDraftRequest'];

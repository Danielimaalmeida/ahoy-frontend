import {
  HttpClient,
  HttpErrorResponse,
  HttpHeaders,
  HttpParams,
  type HttpResponse,
} from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, type Observable } from 'rxjs';
import { API_BASE, trimBase } from './api-base';
import {
  fail,
  invalidResponse,
  mapResult,
  ok,
  problemToError,
  type ApiError,
  type ApiResult,
} from './api-error';
import type { Guard } from './guard-kit';
import {
  isAnswerAccepted,
  isFollowUpGrill,
  isDecisionImage,
  isFollowUpImage,
  isFollowUpPreview,
  isRevisionCeilingRaised,
  isStoryLineage,
  isArtifactList,
  isDecisionAccepted,
  isAgentDiagnosisList,
  isEventPage,
  isGateRecordList,
  isHealth,
  isFlowBoard,
  isJiraBacklog,
  isKnowledgeReview,
  isKnowledgeReviewList,
  isCrew,
  isCrewMember,
  isCrewTimeOff,
  isMe,
  isJiraBacklogPreview,
  isJiraFieldPage,
  isJiraSettings,
  isJiraSettingsPage,
  isJiraTest,
  isConfluencePageList,
  isConfluenceSettings,
  isConfluenceSettingsPage,
  isConfluenceTest,
  isAgentSettingsPage,
  isPrCommentSettingsPage,
  isMeetingSettingsPage,
  isProductSettingsPage,
  isPeoplePage,
  isSetup,
  isMyCopilotToken,
  isCopilotTokenTest,
  isBranchRelease,
  isBranchReleaseBatch,
  isBranchReleaseRepository,
  isBranchReleaseSettingsPage,
  isStoryBranchReleases,
  isSlotLease,
  isStoryEvaluation,
  isStoryEvaluations,
  isSlotSettings,
  isSlotSettingsPage,
  isStoryDeployTargets,
  isStoryDeploys,
  isDefect,
  isEnvironment,
  isTestFile,
  isTestFileLimits,
  isTestFilesPage,
  isEnvironmentsPage,
  isDefectList,
  isDefectSettingsPage,
  isPhaseSettingsPage,
  isFigmaSettings,
  isFigmaSettingsPage,
  isFigmaTest,
  isGeneratedRunnerKey,
  isTeamsCardOutcome,
  isTeamsSettings,
  isTeamsSettingsPage,
  isSettingsEventPage,
  isSonarRepository,
  isSonarServer,
  isSonarSettings,
  isEndMeetingResult,
  isMeeting,
  isMeetingList,
  isMeetingNote,
  isMeetingNoteList,
  isMeetingSeries,
  isMeetingSeriesList,
  isMeetingStoryDraft,
  isMeetingStoryDraftList,
  isMeetingTopic,
  isMetricsReport,
  isMetricsTrends,
  isMeetingNoteAnswerResult,
  isMoveMeetingTopicResult,
  isMeetingSearchResult,
  isNoContent,
  isModelPlan,
  isModelCatalog,
  isPlanPanel,
  isPlanPanelList,
  isPlanPanelMetrics,
  isProblem,
  isQuestionList,
  isDiagnosis,
  isRefinement,
  isRefinementList,
  isRefinementSummaryList,
  isRun,
  isRunList,
  isStory,
  isStoryPage,
  isStoryPlanFit,
  isStoryPrComments,
  isStoryStateDocument,
  isConversation,
  isConversationList,
  isFeedbackBoard,
  isFeedbackLabel,
  isFeedbackSection,
  isFeedbackJiraDraft,
  isFeedbackTopic,
} from './guards';
import type {
  DeployRequest,
  EnvironmentDeployRequest,
  SlotLease,
  StoryEvaluation,
  StoryEvaluations,
  SlotSettings,
  SlotSettingsPage,
  SlotSettingsRequest,
  StoryDeployTargets,
  StoryDeploys,
  AddMeetingTopicRequest,
  AgentDiagnosisList,
  AgentDiagnosisRequest,
  AssessCommentsRequest,
  AnswerAccepted,
  AnswerRequest,
  ArtifactContent,
  ArtifactContentQuery,
  ArtifactList,
  DecisionAccepted,
  CreateMeetingRequest,
  Crew,
  CrewChangeRequest,
  CrewMember,
  CrewMemberRequest,
  CrewRole,
  CrewTimeOff,
  CrewTimeOffRequest,
  Me,
  JiraBacklogPreview,
  JiraConnectionRequest,
  JiraFieldPage,
  JiraSettings,
  JiraSettingsChange,
  JiraSettingsPage,
  JiraTest,
  ConfluenceConnectionRequest,
  ConfluencePageList,
  ConfluencePageRequest,
  ConfluenceSettings,
  ConfluenceSettingsChange,
  ConfluenceSettingsPage,
  ConfluenceTest,
  AgentSettingsChange,
  AgentSettingsPage,
  PrCommentSettingsChange,
  PrCommentSettingsPage,
  MeetingSettingsChange,
  MeetingSettingsPage,
  ProductSettingsChange,
  ProductSettingsPage,
  PeoplePage,
  Setup,
  MyCopilotToken,
  CopilotTokenTest,
  CopilotTokenRequest,
  PersonChange,
  BranchRelease,
  BranchReleaseRepository,
  BranchReleaseRepositoryChange,
  BranchReleaseRepositoryRequest,
  BranchReleaseRequest,
  BranchReleaseAllRequest,
  BranchReleaseBatch,
  BranchReleaseSettingsPage,
  StoryBranchReleases,
  Defect,
  Environment,
  EnvironmentChange,
  EnvironmentRequest,
  EnvironmentsPage,
  EvaluationFile,
  TestFile,
  TestFileLimits,
  TestFileLimitsRequest,
  TestFilesPage,
  DefectList,
  DefectSettingsChange,
  DefectSettingsPage,
  PhaseSettingsChange,
  PhaseSettingsPage,
  FigmaSettings,
  FigmaSettingsChange,
  FigmaSettingsPage,
  FigmaTest,
  FigmaTokenRequest,
  GeneratedRunnerKey,
  TeamsCardOutcome,
  TeamsSettings,
  TeamsSettingsChange,
  TeamsSettingsPage,
  TeamsWebhookRequest,
  SettingsEventPage,
  SettingsSection,
  SonarRepository,
  SonarRepositoryChange,
  SonarRepositoryRequest,
  SonarServer,
  SonarServerChange,
  SonarServerRequest,
  SonarSettings,
  CreateMeetingSeriesRequest,
  DecisionImage,
  DecisionRequest,
  EndMeetingRequest,
  EndMeetingResult,
  EventPage,
  KnowledgeReview,
  KnowledgeReviewList,
  KnowledgeReviewRequest,
  GateRecord,
  Health,
  FollowUpGrill,
  FollowUpGrillRequest,
  FollowUpImage,
  FollowUpPreview,
  FollowUpPreviewQuery,
  ListEventsQuery,
  RaiseRevisionCeilingRequest,
  RevisionCeilingRaised,
  StartFollowUpRequest,
  StoryLineage,
  ListStoriesQuery,
  FlowBoard,
  JiraBacklog,
  ListMeetingNotesQuery,
  ListMeetingsQuery,
  Meeting,
  MeetingList,
  MeetingNote,
  MeetingNoteAnswerRequest,
  MeetingNoteAnswerResult,
  MeetingNoteDoneRequest,
  MeetingNoteList,
  MeetingNoteRequest,
  MeetingSeries,
  MeetingSeriesList,
  MeetingStoryDraft,
  MeetingStoryDraftList,
  MeetingStoryAnswersRequest,
  MeetingStoryDraftRequest,
  MeetingTopic,
  MeetingTopicOrderRequest,
  MetricsExport,
  MetricsFormat,
  MetricsQuery,
  MetricsReport,
  MetricsTrends,
  MetricsTrendsQuery,
  MetricsTable,
  ModelPlan,
  ModelCatalog,
  PlanPanel,
  PlanPanelMetrics,
  PlanPanelMetricsQuery,
  MoveMeetingTopicResult,
  MoveMeetingTopicRequest,
  MeetingJiraTargetRequest,
  MeetingSearchResult,
  Question,
  CancelRefinementRequest,
  Diagnosis,
  Refinement,
  RefinementList,
  RefinementRequest,
  RefinementSummary,
  RefreshDesignRequest,
  RefreshIntakeRequest,
  ResumeStoryRequest,
  Run,
  SetStoryBudgetRequest,
  SetStoryModelsRequest,
  SetStoryPlanningModeRequest,
  SetStoryImplementationModeRequest,
  StartStoryRequest,
  StopStoryRequest,
  CancelStoryRequest,
  RestartStoryRequest,
  Story,
  StoryTemplate,
  StoryPage,
  StoryPlanFit,
  StoryPrComments,
  StoryStateDocument,
  UpdateCrewMemberRequest,
  RepeatMeetingRequest,
  UpdateMeetingRequest,
  UpdateMeetingSeriesRequest,
  UpdateMeetingTopicRequest,
  WorkPackageDecisionRequest,
  UnblockStoryRequest,
  Conversation,
  ConversationChange,
  ConversationContextChange,
  ConversationList,
  ConversationTurnRequest,
  NewConversation,
  ProposalIssueRequest,
  ProposalTopicRequest,
  AddFeedbackToMeetingRequest,
  CreateFeedbackJiraIssueRequest,
  FeedbackJiraDraft,
  FeedbackJiraDraftRequest,
  UpdateFeedbackJiraDraftRequest,
  CreateFeedbackLabelRequest,
  CreateFeedbackSectionRequest,
  CreateFeedbackTopicRequest,
  FeedbackBoard,
  FeedbackLabel,
  FeedbackSection,
  FeedbackTopic,
  SetFeedbackOutcomeRequest,
  UpdateFeedbackLabelRequest,
  UpdateFeedbackSectionRequest,
  UpdateFeedbackTopicRequest,
} from './types';
import { MEETING_NOTE_IMAGE_TYPES } from './types';
import type { EvidenceFile } from '@domain/browser-runs';

/** How long a request may take before the call gives `{ kind: "network" }`: a hung request must not hang the screen. */
export const REQUEST_TIMEOUT_MS = 30_000;

/** How long an image upload or download may take: up to 5 MiB over a slow line. */
export const IMAGE_TIMEOUT_MS = 120_000;

/** How long reading a reproduction's screenshot or recording may take: a recording is up to 24 MiB. */
export const EVIDENCE_TIMEOUT_MS = 300_000;

/** How long a test file upload or download may take: up to 50 MiB over a slow line. */
export const TEST_FILE_TIMEOUT_MS = 600_000;

/** A kept screenshot or recording, as far as reading its bytes needs it: its id and the format it must come as. */
export type EvidenceFileRef = Pick<EvidenceFile, 'id' | 'mediaType'>;

/** What a gateway answers with when the API behind it is down. Without problem details, these mean "no usable answer". */
const GATEWAY_STATUSES: readonly number[] = [502, 503, 504];

/** A path segment, encoded. The API rejects values its patterns do not allow with `400 validation_failed`. */
const segment = encodeURIComponent;

/** The body of an error answer: a `text` request gives it as text, which is read as JSON when it is. */
function errorBody(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

/** The query parameters of the metrics operations (`getMetrics`, `getMetricsTrends`...), only those that are set. */
function metricsParams(query: MetricsQuery & MetricsTrendsQuery): HttpParams {
  let params = new HttpParams();
  for (const name of [
    'from',
    'to',
    'weeks',
    'owner',
    'repo',
    'model',
  ] as const) {
    const value = query[name];
    if (value !== undefined) params = params.set(name, value);
  }
  return params;
}

/**
 * The same error with its body as text when a `blob` request got one as a Blob, so its problem details can be read;
 * anything else as it was.
 */
async function withTextError(thrown: unknown): Promise<unknown> {
  if (!(thrown instanceof HttpErrorResponse) || !(thrown.error instanceof Blob))
    return thrown;
  const blob = thrown.error;
  const text = await (
    typeof blob.text === 'function'
      ? blob.text()
      : new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () =>
            resolve(typeof reader.result === 'string' ? reader.result : '');
          reader.onerror = () => resolve('');
          reader.readAsText(blob);
        })
  ).catch(() => '');
  return new HttpErrorResponse({
    error: text,
    headers: thrown.headers,
    status: thrown.status,
    statusText: thrown.statusText,
    ...(thrown.url !== null ? { url: thrown.url } : {}),
  });
}

/** Turns whatever a request threw into an `ApiError`. */
function toApiError(op: string, thrown: unknown): ApiError {
  if (!(thrown instanceof HttpErrorResponse)) {
    return invalidResponse(
      op,
      thrown instanceof Error ? thrown.message : String(thrown)
    );
  }
  // Status 0: the request never got an answer (offline, DNS, refused, aborted, timed out).
  if (thrown.status === 0) return { kind: 'network' };
  // A 2xx the HTTP client could not turn into a response: the body is not the JSON it was asked for.
  if (thrown.status >= 200 && thrown.status < 300)
    return invalidResponse(op, 'the body is not valid JSON');
  const body = errorBody(thrown.error);
  if (isProblem(body)) return problemToError(thrown.status, body);
  if (GATEWAY_STATUSES.includes(thrown.status))
    return { kind: 'network', status: thrown.status };
  return invalidResponse(op, `HTTP ${thrown.status} without problem details`);
}

/**
 * The client of the Ahoy API (`/api/v1`): one method per operation of phases 3 to 6, each giving `Promise<ApiResult<T>>`.
 *
 * Nothing here throws for an expected outcome. A `problem+json` answer, a failed request and an answer that is not what
 * the contract says all come back as `{ ok: false, error }`; see {@link ApiError}. Every value that comes back has passed
 * the guard of its type. The client never writes `Authorization`: who the user is comes from the dev proxy
 * (`X-Ahoy-Actor`) or, later, from `AuthStrategy` through `authInterceptor`.
 *
 * Of phase 7 `decideWorkPackage` and `unblockStory` are here; `resolveReview`, `reopenWork` and the event stream
 * (`streamEvents`, lane 2B) are not.
 */
@Injectable({ providedIn: 'root' })
export class ApiClient {
  private readonly http = inject(HttpClient);
  private readonly base = trimBase(inject(API_BASE));

  /** Liveness of the API and its database. */
  getHealth(): Promise<ApiResult<Health>> {
    return this.get('getHealth', '/health', isHealth);
  }

  /** Configured model choices and defaults, not the owner's Copilot entitlements. */
  listModels(): Promise<ApiResult<ModelCatalog>> {
    return this.get('listModels', '/models', isModelCatalog);
  }

  /** All Stories, Tasks and Bugs from the server's configured Jira backlog query, in Jira rank order. */
  listJiraBacklog(): Promise<ApiResult<JiraBacklog>> {
    return this.get('listJiraBacklog', '/jira/backlog', isJiraBacklog);
  }

  /** Where the harness spends AIU, where voyages halt and which errors repeat, for one period. Spends nothing. */
  getMetrics(query: MetricsQuery = {}): Promise<ApiResult<MetricsReport>> {
    return this.get(
      'getMetrics',
      '/metrics',
      isMetricsReport,
      metricsParams(query)
    );
  }

  /** Whether the harness is getting better: the signals per week, recent against before, per version. Spends nothing. */
  getMetricsTrends(
    query: MetricsTrendsQuery = {}
  ): Promise<ApiResult<MetricsTrends>> {
    return this.get(
      'getMetricsTrends',
      '/metrics/trends',
      isMetricsTrends,
      metricsParams(query)
    );
  }

  /** How the judges rated each model's plans, and how many panels each judge ran, for one period. Spends nothing. */
  getPlanPanelMetrics(
    query: PlanPanelMetricsQuery = {}
  ): Promise<ApiResult<PlanPanelMetrics>> {
    return this.get(
      'getPlanPanelMetrics',
      '/metrics/plan-panel',
      isPlanPanelMetrics,
      metricsParams(query)
    );
  }

  /** The rows behind the metrics, as a CSV or JSON file to save: its text and the name the API gives it. */
  async exportMetrics(
    table: MetricsTable,
    format: MetricsFormat,
    query: MetricsQuery = {}
  ): Promise<ApiResult<MetricsExport>> {
    const params = metricsParams(query)
      .set('table', table)
      .set('format', format);
    try {
      const response = await firstValueFrom(
        this.http.get(this.url('/metrics/export'), {
          observe: 'response',
          responseType: 'text',
          timeout: REQUEST_TIMEOUT_MS,
          params,
        })
      );
      const disposition = response.headers.get('Content-Disposition') ?? '';
      const named = /filename="([^"/\\]+)"/.exec(disposition)?.[1];
      return ok({
        text: response.body ?? '',
        filename: named ?? `ahoy-${table}.${format}`,
        mediaType:
          response.headers.get('Content-Type') ??
          (format === 'json' ? 'application/json' : 'text/csv'),
      });
    } catch (thrown: unknown) {
      return fail(toApiError('exportMetrics', thrown));
    }
  }

  /**
   * The In progress page: every story not over and the ones delivered in the last `doneDays` days (14 when left out),
   * each with where it is inside its phase. Read-only, 0 AIU.
   */
  getFlow(doneDays?: number): Promise<ApiResult<FlowBoard>> {
    const params =
      doneDays === undefined
        ? undefined
        : new HttpParams().set('doneDays', String(doneDays));
    return this.get('getFlow', '/flow', isFlowBoard, params);
  }

  /** One page of stories, most recently updated first. Follow `nextCursor` until it is null. */
  listStories(query: ListStoriesQuery = {}): Promise<ApiResult<StoryPage>> {
    let params = new HttpParams();
    if (query.status !== undefined) params = params.set('status', query.status);
    if (query.limit !== undefined)
      params = params.set('limit', String(query.limit));
    if (query.cursor !== undefined) params = params.set('cursor', query.cursor);
    return this.get('listStories', '/stories', isStoryPage, params);
  }

  /** Starts a story at intake. The answer (201) is the new story. */
  startStory(body: StartStoryRequest): Promise<ApiResult<Story>> {
    return this.post('startStory', '/stories', body, isStory);
  }

  /** One story. */
  getStory(key: string): Promise<ApiResult<Story>> {
    return this.get('getStory', `/stories/${segment(key)}`, isStory);
  }

  /** Halts a story and cancels its active run. The answer (202) is the story as it is now. */
  stopStory(key: string, body: StopStoryRequest): Promise<ApiResult<Story>> {
    return this.post(
      'stopStory',
      `/stories/${segment(key)}/stop`,
      body,
      isStory
    );
  }

  /**
   * Cancels a story for good, from any status but `terminal`: it is never stepped again and waits for nobody. An active
   * run is cancelled as Stop cancels it. It spends nothing; the story can only be started again from intake
   * (`restartStory`). The answer (202) is the story.
   */
  cancelStory(
    key: string,
    body: CancelStoryRequest
  ): Promise<ApiResult<Story>> {
    return this.post(
      'cancelStory',
      `/stories/${segment(key)}/cancel`,
      body,
      isStory
    );
  }

  /**
   * Starts a cancelled story again from intake, as a fresh attempt: nothing of the earlier attempt's questions, gates,
   * reviews or artifacts is carried over, and what it spent stays spent. May spend AIU. The answer (202) is the story.
   */
  restartStory(
    key: string,
    body: RestartStoryRequest
  ): Promise<ApiResult<Story>> {
    return this.post(
      'restartStory',
      `/stories/${segment(key)}/restart`,
      body,
      isStory
    );
  }

  /** Clears a halt so the reconciler retries the phase. May spend AIU. The answer (202) is the story. */
  resumeStory(
    key: string,
    body: ResumeStoryRequest
  ): Promise<ApiResult<Story>> {
    return this.post(
      'resumeStory',
      `/stories/${segment(key)}/resume`,
      body,
      isStory
    );
  }

  /**
   * Retries or accepts a work package nothing else will move (failed, stalled, blocked or unverified), only while the
   * story is halted in implementation. `retry` may spend AIU; `accept` does not pass the pull request's gates. The answer
   * (202) is the story.
   */
  decideWorkPackage(
    key: string,
    workPackageId: string,
    body: WorkPackageDecisionRequest
  ): Promise<ApiResult<Story>> {
    return this.post(
      'decideWorkPackage',
      `/stories/${segment(key)}/work-packages/${segment(workPackageId)}/decision`,
      body,
      isStory
    );
  }

  /** Changes the story's total AIU cap, which may not go below what is spent. The answer (202) is the story. */
  setStoryBudget(
    key: string,
    body: SetStoryBudgetRequest
  ): Promise<ApiResult<Story>> {
    return this.post(
      'setStoryBudget',
      `/stories/${segment(key)}/budget`,
      body,
      isStory
    );
  }

  /** Returns a blocked story to its previous phase with more rework rounds. May spend AIU; approves nothing. */
  unblockStory(
    key: string,
    body: UnblockStoryRequest
  ): Promise<ApiResult<Story>> {
    return this.post(
      'unblockStory',
      `/stories/${segment(key)}/unblock`,
      body,
      isStory
    );
  }

  /**
   * Sends a story in planning or plan review back to intake, after Jira was updated: the plan, its approvals and open
   * questions become history, and intake and planning run again. May spend AIU. The answer (202) is the story.
   */
  refreshIntake(
    key: string,
    body: RefreshIntakeRequest
  ): Promise<ApiResult<Story>> {
    return this.post(
      'refreshIntake',
      `/stories/${segment(key)}/refresh-intake`,
      body,
      isStory
    );
  }

  /**
   * What a follow-up of a done story would be: whether it can start, the revision rounds left, the repositories and
   * Ahoy's suggested route for the size of the brief. Spends nothing.
   */
  previewFollowUp(
    key: string,
    query: FollowUpPreviewQuery = {}
  ): Promise<ApiResult<FollowUpPreview>> {
    let params = new HttpParams();
    if (query.criteria !== undefined)
      params = params.set('criteria', String(query.criteria));
    if (query.briefChars !== undefined)
      params = params.set('briefChars', String(query.briefChars));
    if (query.repos !== undefined) params = params.set('repos', query.repos);
    return this.get(
      'previewFollowUp',
      `/stories/${segment(key)}/follow-up-preview`,
      isFollowUpPreview,
      params
    );
  }

  /**
   * Stages a screenshot (a PNG, JPEG, WebP or GIF of at most 2 MiB) for a follow-up of a done story; the body is the
   * image itself. The answer (201) is the staged image, which `startFollowUp` claims with its id.
   */
  addFollowUpImage(
    key: string,
    image: Blob
  ): Promise<ApiResult<FollowUpImage>> {
    return this.send(
      'addFollowUpImage',
      isFollowUpImage,
      this.http.post<unknown>(
        this.url(`/stories/${segment(key)}/follow-up-images`),
        image,
        {
          observe: 'response',
          timeout: IMAGE_TIMEOUT_MS,
          headers: new HttpHeaders({ 'Content-Type': image.type }),
        }
      )
    );
  }

  /** Removes a screenshot nobody has used yet. The answer (204) has no body. */
  deleteFollowUpImage(imageId: string): Promise<ApiResult<null>> {
    return this.delete(
      'deleteFollowUpImage',
      `/follow-up-images/${segment(imageId)}`
    );
  }

  /**
   * Asks an agent to question the brief of a follow-up before it starts ("Grill me"). May spend AIU: needs
   * `confirmSpend`. The answer (202) is the grill, `working`; poll `getFollowUpGrill`.
   */
  requestFollowUpGrill(
    key: string,
    body: FollowUpGrillRequest
  ): Promise<ApiResult<FollowUpGrill>> {
    return this.post(
      'requestFollowUpGrill',
      `/stories/${segment(key)}/follow-up-grills`,
      body,
      isFollowUpGrill
    );
  }

  /** One follow-up grill, with its questions once the agent has asked them. */
  getFollowUpGrill(grillId: string): Promise<ApiResult<FollowUpGrill>> {
    return this.get(
      'getFollowUpGrill',
      `/follow-up-grills/${segment(grillId)}`,
      isFollowUpGrill
    );
  }

  /** Discards a grill, stopping its run when the agent is still asking. The answer (204) has no body. */
  discardFollowUpGrill(grillId: string): Promise<ApiResult<null>> {
    return this.delete(
      'discardFollowUpGrill',
      `/follow-up-grills/${segment(grillId)}`
    );
  }

  /**
   * Starts a follow-up voyage of a done story, with what is new or missing. It costs one revision round of the root
   * and may spend AIU. The answer (201) is the new story, in intake.
   */
  startFollowUp(
    key: string,
    body: StartFollowUpRequest
  ): Promise<ApiResult<Story>> {
    return this.post(
      'startFollowUp',
      `/stories/${segment(key)}/follow-ups`,
      body,
      isStory
    );
  }

  /** The story's root and every follow-up, with the revision rounds they share. Spends nothing. */
  getStoryLineage(key: string): Promise<ApiResult<StoryLineage>> {
    return this.get(
      'getStoryLineage',
      `/stories/${segment(key)}/lineage`,
      isStoryLineage
    );
  }

  /** Lets the root's voyage and its follow-ups use more revision rounds, with the reason. */
  raiseRevisionCeiling(
    key: string,
    body: RaiseRevisionCeilingRequest
  ): Promise<ApiResult<RevisionCeilingRaised>> {
    return this.post(
      'raiseRevisionCeiling',
      `/stories/${segment(key)}/revision-ceiling`,
      body,
      isRevisionCeilingRaised
    );
  }

  /**
   * Replaces the story's design with new Figma frames, from a halted implementation or review or at the delivery gate:
   * the old design is archived, every UI package is reopened and the design phase reads the new frames. May spend AIU.
   * The answer (202) is the story.
   */
  refreshDesign(
    key: string,
    body: RefreshDesignRequest
  ): Promise<ApiResult<Story>> {
    return this.post(
      'refreshDesign',
      `/stories/${segment(key)}/refresh-design`,
      body,
      isStory
    );
  }

  /** Why the story stands where it stands, and what fixes it; no findings unless it is halted. Spends nothing. */
  getStoryDiagnosis(key: string): Promise<ApiResult<Diagnosis>> {
    return this.get(
      'getStoryDiagnosis',
      `/stories/${segment(key)}/diagnosis`,
      isDiagnosis
    );
  }

  /** Whether the story's plan suits the harness, by fixed rules; `fit` is null before the plan. Spends nothing. */
  getStoryPlanFit(key: string): Promise<ApiResult<StoryPlanFit>> {
    return this.get(
      'getStoryPlanFit',
      `/stories/${segment(key)}/plan-fit`,
      isStoryPlanFit
    );
  }

  /** The newest refinement of every refined backlog item, without content. */
  async listRefinements(): Promise<ApiResult<readonly RefinementSummary[]>> {
    const result = await this.get(
      'listRefinements',
      '/refinements',
      isRefinementSummaryList
    );
    return mapResult(result, (list) => list.items);
  }

  /** Every refinement of one backlog item, newest first, with the agent's Markdown. */
  getRefinements(key: string): Promise<ApiResult<RefinementList>> {
    return this.get(
      'getRefinements',
      `/refinements/${segment(key)}`,
      isRefinementList
    );
  }

  /** Asks an agent to pre-refine a backlog item. May spend AIU. The answer (202) is the queued refinement. */
  requestRefinement(
    key: string,
    body: RefinementRequest
  ): Promise<ApiResult<Refinement>> {
    return this.post(
      'requestRefinement',
      `/refinements/${segment(key)}`,
      body,
      isRefinement
    );
  }

  /** Stops the item's refinement in progress. The answer (202) is the refinement, cancelled or being cancelled. */
  cancelRefinement(
    key: string,
    body: CancelRefinementRequest
  ): Promise<ApiResult<Refinement>> {
    return this.post(
      'cancelRefinement',
      `/refinements/${segment(key)}/cancel`,
      body,
      isRefinement
    );
  }

  /** Every agent diagnosis of one halted story, newest first, with the agent's Markdown. */
  listAgentDiagnoses(key: string): Promise<ApiResult<AgentDiagnosisList>> {
    return this.get(
      'listAgentDiagnoses',
      `/stories/${segment(key)}/agent-diagnoses`,
      isAgentDiagnosisList
    );
  }

  /** Asks an agent to diagnose a halted story. May spend AIU. The answer (202) is the queued diagnosis. */
  requestAgentDiagnosis(
    key: string,
    body: AgentDiagnosisRequest
  ): Promise<ApiResult<Refinement>> {
    return this.post(
      'requestAgentDiagnosis',
      `/stories/${segment(key)}/agent-diagnoses`,
      body,
      isRefinement
    );
  }

  /** Stops the story's agent diagnosis in progress. The answer (202) is it, cancelled or being cancelled. */
  cancelAgentDiagnosis(
    key: string,
    body: CancelRefinementRequest
  ): Promise<ApiResult<Refinement>> {
    return this.post(
      'cancelAgentDiagnosis',
      `/stories/${segment(key)}/agent-diagnoses/cancel`,
      body,
      isRefinement
    );
  }

  /** Every knowledge review of a story, newest first, with the proposed rules, lessons and patch. */
  listKnowledgeReviews(key: string): Promise<ApiResult<KnowledgeReviewList>> {
    return this.get(
      'listKnowledgeReviews',
      `/stories/${segment(key)}/knowledge-reviews`,
      isKnowledgeReviewList
    );
  }

  /** Asks an agent for a done story's rules and lessons, or a halted story's lessons. May spend AIU. The answer (202) is the queued review. */
  requestKnowledgeReview(
    key: string,
    body: KnowledgeReviewRequest
  ): Promise<ApiResult<KnowledgeReview>> {
    return this.post(
      'requestKnowledgeReview',
      `/stories/${segment(key)}/knowledge-reviews`,
      body,
      isKnowledgeReview
    );
  }

  /** The work packages whose pull request branch can be released to TEST, and the story's releases. Spends nothing. */
  getStoryBranchReleases(key: string): Promise<ApiResult<StoryBranchReleases>> {
    return this.get(
      'getStoryBranchReleases',
      `/stories/${segment(key)}/branch-releases`,
      isStoryBranchReleases
    );
  }

  /**
   * Queues a release of a work package's pull request branch with its repository's workflow, which deploys it to TEST.
   * 0 AIU. The answer (202) is the release, queued for the reconciler.
   */
  requestBranchRelease(
    key: string,
    body: BranchReleaseRequest
  ): Promise<ApiResult<BranchRelease>> {
    return this.post(
      'requestBranchRelease',
      `/stories/${segment(key)}/branch-releases`,
      body,
      isBranchRelease
    );
  }

  /**
   * Asks for a release of every repository of the story with an open pull request, once each, confirmed by the
   * person. 0 AIU. The answer (202) is the releases queued and the repositories left out, with the reason.
   */
  requestAllBranchReleases(
    key: string,
    body: BranchReleaseAllRequest
  ): Promise<ApiResult<BranchReleaseBatch>> {
    return this.post(
      'requestAllBranchReleases',
      `/stories/${segment(key)}/branch-releases/all`,
      body,
      isBranchReleaseBatch
    );
  }

  /** The Deploy menu's slots, each with how it stands for the story, Any free slot and the story's lease. 0 AIU. */
  getStoryDeployTargets(key: string): Promise<ApiResult<StoryDeployTargets>> {
    return this.get(
      'getStoryDeployTargets',
      `/stories/${segment(key)}/deploy-targets`,
      isStoryDeployTargets
    );
  }

  /** The story's slot leases, newest first. 0 AIU. */
  getStoryDeploys(key: string): Promise<ApiResult<StoryDeploys>> {
    return this.get(
      'getStoryDeploys',
      `/stories/${segment(key)}/deploys`,
      isStoryDeploys
    );
  }

  /**
   * Leases a slot to the story (one named, or `any`) and deploys its pull request branches into it, confirmed by the
   * person. 0 AIU. The answer (202) is the lease, queued for the reconciler.
   */
  requestDeploy(
    key: string,
    body: DeployRequest
  ): Promise<ApiResult<SlotLease>> {
    return this.post(
      'requestDeploy',
      `/stories/${segment(key)}/deploys`,
      body,
      isSlotLease
    );
  }

  /** Release now: ends a lease that holds a slot; the slot is free at once. The answer is the lease. */
  releaseSlotLease(leaseId: string): Promise<ApiResult<SlotLease>> {
    return this.post(
      'releaseSlotLease',
      `/slot-leases/${segment(leaseId)}/release`,
      null,
      isSlotLease
    );
  }

  /**
   * Evaluate: tests the story's acceptance criteria in the slot of its ready lease (`ahoy-hosted` design §4
   * "Acceptance evaluation"), confirmed by the person since it spends AIU, capped at the `acceptance` phase's cap. The
   * answer (202) is the evaluation, queued.
   */
  evaluateSlotLease(leaseId: string): Promise<ApiResult<StoryEvaluation>> {
    return this.post(
      'evaluateSlotLease',
      `/slot-leases/${segment(leaseId)}/evaluate`,
      { confirmSpend: true },
      isStoryEvaluation
    );
  }

  /** The story's last 20 acceptance evaluations, newest first, with their results and evidence. 0 AIU. */
  getStoryEvaluations(key: string): Promise<ApiResult<StoryEvaluations>> {
    return this.get(
      'getStoryEvaluations',
      `/stories/${segment(key)}/evaluations`,
      isStoryEvaluations
    );
  }

  /** The bytes of a screenshot or a recording one of the story's evaluations kept, as `getDefectEvidence` reads one. */
  getEvaluationEvidence(
    key: string,
    evidence: EvidenceFileRef
  ): Promise<ApiResult<Blob>> {
    return this.evidence(
      'getEvaluationEvidence',
      `/stories/${segment(key)}/evaluation-evidence/${segment(evidence.id)}`,
      evidence.mediaType
    );
  }

  /**
   * The bytes of a copy of a test file one of the story's evaluations uploaded, to save as a download. Anything but the
   * type the evaluation listed for it is an invalid response; one Ahoy no longer keeps is `not_found`.
   */
  getEvaluationFile(
    key: string,
    file: Pick<EvaluationFile, 'id' | 'mediaType'>
  ): Promise<ApiResult<Blob>> {
    return this.evidence(
      'getEvaluationFile',
      `/stories/${segment(key)}/evaluation-files/${segment(file.id)}`,
      file.mediaType,
      TEST_FILE_TIMEOUT_MS
    );
  }

  /** Extend: adds one lease length to a ready lease, never past the slots' daily end. The answer is the lease. */
  extendSlotLease(leaseId: string): Promise<ApiResult<SlotLease>> {
    return this.post(
      'extendSlotLease',
      `/slot-leases/${segment(leaseId)}/extend`,
      null,
      isSlotLease
    );
  }

  /**
   * How many comments by people, and Copilot's after the last round, wait on the story's open pull requests, and the
   * rulings so far. Spends nothing.
   */
  getStoryPrComments(key: string): Promise<ApiResult<StoryPrComments>> {
    return this.get(
      'getStoryPrComments',
      `/stories/${segment(key)}/pr-comments`,
      isStoryPrComments
    );
  }

  /**
   * Asks the reviewer to rule on the pull requests' comments, people's among them, at the delivery gate or on a done
   * story with an open pull request. May spend AIU. The answer (202) is the story, queued for the review.
   */
  assessComments(
    key: string,
    body: AssessCommentsRequest
  ): Promise<ApiResult<Story>> {
    return this.post(
      'assessComments',
      `/stories/${segment(key)}/assess-comments`,
      body,
      isStory
    );
  }

  /** Stops the story's knowledge review in progress. The answer (202) is it, cancelled or being cancelled. */
  cancelKnowledgeReview(
    key: string,
    body: CancelRefinementRequest
  ): Promise<ApiResult<KnowledgeReview>> {
    return this.post(
      'cancelKnowledgeReview',
      `/stories/${segment(key)}/knowledge-reviews/cancel`,
      body,
      isKnowledgeReview
    );
  }

  /** The model and reasoning effort of each slot, and where each comes from. */
  getStoryModels(key: string): Promise<ApiResult<ModelPlan>> {
    return this.get(
      'getStoryModels',
      `/stories/${segment(key)}/models`,
      isModelPlan
    );
  }

  /** Chooses the model of some slots; `null` gives a slot back to the defaults. The answer (202) is the plan. */
  setStoryModels(
    key: string,
    body: SetStoryModelsRequest
  ): Promise<ApiResult<ModelPlan>> {
    return this.post(
      'setStoryModels',
      `/stories/${segment(key)}/models`,
      body,
      isModelPlan
    );
  }

  /** The runs of a story, oldest first. */
  async listStoryRuns(key: string): Promise<ApiResult<readonly Run[]>> {
    const result = await this.get(
      'listStoryRuns',
      `/stories/${segment(key)}/runs`,
      isRunList
    );
    return mapResult(result, (list) => list.items);
  }

  /**
   * Chooses how the story is planned: by one planner (`standard`) or by a panel of planners and a judge (`panel`). It
   * applies from the next planning run; the story's status and phase do not change. The answer (202) is the story.
   */
  setStoryPlanningMode(
    key: string,
    body: SetStoryPlanningModeRequest
  ): Promise<ApiResult<Story>> {
    return this.post(
      'setStoryPlanningMode',
      `/stories/${segment(key)}/planning-mode`,
      body,
      isStory
    );
  }

  /**
   * Chooses how the story is implemented (D27): one run per work package (`standard`) or one session for all of them
   * (`session`). It applies from the next implementation dispatch; the story's status and phase do not change. The
   * answer (202) is the story.
   */
  setStoryImplementationMode(
    key: string,
    body: SetStoryImplementationModeRequest
  ): Promise<ApiResult<Story>> {
    return this.post(
      'setStoryImplementationMode',
      `/stories/${segment(key)}/implementation-mode`,
      body,
      isStory
    );
  }

  /**
   * The panel runs of a story's planning, newest first, with the judge's rating of every draft but not the drafts' plans
   * (read one with `getRunPlanPanel`). Empty for a story planned by one planner.
   */
  async listStoryPlanPanels(
    key: string
  ): Promise<ApiResult<readonly PlanPanel[]>> {
    const result = await this.get(
      'listStoryPlanPanels',
      `/stories/${segment(key)}/plan-panels`,
      isPlanPanelList
    );
    return mapResult(result, (list) => list.items);
  }

  /** One panel run, with the plan each planner drafted (agent text, untrusted). `404` for a run planned by one planner. */
  getRunPlanPanel(runId: string): Promise<ApiResult<PlanPanel>> {
    return this.get(
      'getRunPlanPanel',
      `/runs/${segment(runId)}/plan-panel`,
      isPlanPanel
    );
  }

  /** One run. */
  getRun(runId: string): Promise<ApiResult<Run>> {
    return this.get('getRun', `/runs/${segment(runId)}`, isRun);
  }

  /** Every question asked for a story, in order. */
  async listQuestions(key: string): Promise<ApiResult<readonly Question[]>> {
    const result = await this.get(
      'listQuestions',
      `/stories/${segment(key)}/questions`,
      isQuestionList
    );
    return mapResult(result, (list) => list.items);
  }

  /** Records one answer. The answer (202) holds the story as it is now and the question. */
  answerQuestion(
    key: string,
    questionId: string,
    body: AnswerRequest
  ): Promise<ApiResult<AnswerAccepted>> {
    const path = `/stories/${segment(key)}/questions/${segment(questionId)}/answer`;
    return this.post('answerQuestion', path, body, isAnswerAccepted);
  }

  /** Automated gate verdicts and human decisions, oldest first. */
  async listGateRecords(
    key: string
  ): Promise<ApiResult<readonly GateRecord[]>> {
    const result = await this.get(
      'listGateRecords',
      `/stories/${segment(key)}/gates`,
      isGateRecordList
    );
    return mapResult(result, (list) => list.items);
  }

  /** Approves, sends back or rejects at a human gate. The answer (202) holds the story and the new record. */
  decideHumanGate(
    key: string,
    body: DecisionRequest
  ): Promise<ApiResult<DecisionAccepted>> {
    return this.post(
      'decideHumanGate',
      `/stories/${segment(key)}/decisions`,
      body,
      isDecisionAccepted
    );
  }

  /**
   * Stages a screenshot (a PNG, JPEG, WebP or GIF of at most 5 MiB) for the delivery send-back a person is writing; the
   * body is the image itself. The answer (201) is the staged image, which `decideHumanGate` claims with its id.
   */
  addDecisionImage(
    key: string,
    image: Blob
  ): Promise<ApiResult<DecisionImage>> {
    return this.send(
      'addDecisionImage',
      isDecisionImage,
      this.http.post<unknown>(
        this.url(`/stories/${segment(key)}/decision-images`),
        image,
        {
          observe: 'response',
          timeout: IMAGE_TIMEOUT_MS,
          headers: new HttpHeaders({ 'Content-Type': image.type }),
        }
      )
    );
  }

  /**
   * The bytes of a send-back's screenshot, to show through an object URL: an `<img>` cannot send the token, so the page
   * reads them here. Anything but one of the four image formats is an invalid response.
   */
  async getDecisionImage(imageId: string): Promise<ApiResult<Blob>> {
    const op = 'getDecisionImage';
    try {
      const response = await firstValueFrom(
        this.http.get(this.url(`/decision-images/${segment(imageId)}`), {
          observe: 'response',
          responseType: 'blob',
          timeout: IMAGE_TIMEOUT_MS,
        })
      );
      const [type = ''] = (response.headers.get('Content-Type') ?? '').split(
        ';'
      );
      const known = MEETING_NOTE_IMAGE_TYPES.find((t) => t === type.trim());
      if (response.body === null || known === undefined)
        return fail(
          invalidResponse(
            op,
            `the answer is not an image (${type || 'no type'})`
          )
        );
      return ok(new Blob([response.body], { type: known }));
    } catch (thrown: unknown) {
      return fail(toApiError(op, await withTextError(thrown)));
    }
  }

  /** Removes a screenshot no send-back has used yet. The answer (204) has no body. */
  deleteDecisionImage(imageId: string): Promise<ApiResult<null>> {
    return this.delete(
      'deleteDecisionImage',
      `/decision-images/${segment(imageId)}`
    );
  }

  /** The story's state document. Read `state` with `readStoryState`. */
  getStoryState(key: string): Promise<ApiResult<StoryStateDocument>> {
    return this.get(
      'getStoryState',
      `/stories/${segment(key)}/state`,
      isStoryStateDocument
    );
  }

  /** The story's current artifact set. Older revisions are reached with `getArtifactContent`'s `revision`. */
  listArtifacts(key: string): Promise<ApiResult<ArtifactList>> {
    return this.get(
      'listArtifacts',
      `/stories/${segment(key)}/artifacts`,
      isArtifactList
    );
  }

  /**
   * The text of one artifact. With `ifNoneMatch` (an ETag from an earlier answer) an unchanged artifact answers
   * `{ kind: "not_modified" }`. The text is always read as text, JSON artifacts included.
   */
  async getArtifactContent(
    key: string,
    query: ArtifactContentQuery
  ): Promise<ApiResult<ArtifactContent>> {
    const op = 'getArtifactContent';
    let params = new HttpParams().set('path', query.path);
    if (query.revision !== undefined)
      params = params.set('revision', String(query.revision));
    const headers =
      query.ifNoneMatch !== undefined
        ? new HttpHeaders({ 'If-None-Match': query.ifNoneMatch })
        : new HttpHeaders();
    try {
      const response = await firstValueFrom(
        this.http.get(this.url(`/stories/${segment(key)}/artifacts/content`), {
          observe: 'response',
          responseType: 'text',
          timeout: REQUEST_TIMEOUT_MS,
          params,
          headers,
        })
      );
      // An empty file has no body to read: it is the empty text.
      return ok({
        kind: 'content',
        text: response.body ?? '',
        etag: response.headers.get('ETag'),
        mediaType: response.headers.get('Content-Type'),
      });
    } catch (thrown: unknown) {
      // `fetch` hands a 304 over as an error status; here it is a success: the caller's copy is current.
      if (thrown instanceof HttpErrorResponse && thrown.status === 304)
        return ok({ kind: 'not_modified' });
      return fail(toApiError(op, thrown));
    }
  }

  /**
   * The bytes of one artifact, for a file the page shows as itself rather than as text (a design frame's PNG). Read as
   * text, an image comes back as mojibake; read as a Blob it can be shown with an object URL.
   */
  async getArtifactBlob(
    key: string,
    query: ArtifactContentQuery
  ): Promise<ApiResult<Blob>> {
    const op = 'getArtifactContent';
    let params = new HttpParams().set('path', query.path);
    if (query.revision !== undefined)
      params = params.set('revision', String(query.revision));
    try {
      const response = await firstValueFrom(
        this.http.get(this.url(`/stories/${segment(key)}/artifacts/content`), {
          observe: 'response',
          responseType: 'blob',
          timeout: REQUEST_TIMEOUT_MS,
          params,
        })
      );
      const body: unknown = response.body;
      const type = response.headers.get('Content-Type') ?? '';
      if (body instanceof Blob) return ok(body);
      // A transport that hands back text (the in-browser mock) still yields the same bytes.
      if (typeof body === 'string') return ok(new Blob([body], { type }));
      return ok(new Blob([], { type }));
    } catch (thrown: unknown) {
      // An error asked for as a Blob carries its problem details as a Blob: read them, so a 404 is still `not_found`.
      return fail(toApiError(op, await withTextError(thrown)));
    }
  }

  /** Events of a story after `after`, oldest first. Pass `lastEventId` as `after` to continue. */
  listStoryEvents(
    key: string,
    query: ListEventsQuery = {}
  ): Promise<ApiResult<EventPage>> {
    let params = new HttpParams();
    if (query.after !== undefined) params = params.set('after', query.after);
    if (query.limit !== undefined)
      params = params.set('limit', String(query.limit));
    return this.get(
      'listStoryEvents',
      `/stories/${segment(key)}/events`,
      isEventPage,
      params
    );
  }

  /** Every meeting with stakeholders, latest start first, optionally of one status. Spends nothing. */
  listMeetings(query: ListMeetingsQuery = {}): Promise<ApiResult<MeetingList>> {
    let params = new HttpParams();
    if (query.status !== undefined) params = params.set('status', query.status);
    return this.get('listMeetings', '/meetings', isMeetingList, params);
  }

  /** Plans a meeting, alone or in a series. The answer (201) is the meeting. */
  createMeeting(body: CreateMeetingRequest): Promise<ApiResult<Meeting>> {
    return this.post('createMeeting', '/meetings', body, isMeeting);
  }

  /** One meeting with its topics in order and their notes. */
  getMeeting(id: string): Promise<ApiResult<Meeting>> {
    return this.get('getMeeting', `/meetings/${segment(id)}`, isMeeting);
  }

  /** Changes a meeting's title, time or stakeholders; refused once it has ended. */
  updateMeeting(
    id: string,
    body: UpdateMeetingRequest
  ): Promise<ApiResult<Meeting>> {
    return this.send(
      'updateMeeting',
      isMeeting,
      this.http.patch<unknown>(this.url(`/meetings/${segment(id)}`), body, {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /** Makes a one-off meeting repeat, as the first session of a new series; refused once it has ended or has a series. */
  repeatMeeting(
    id: string,
    body: RepeatMeetingRequest
  ): Promise<ApiResult<Meeting>> {
    return this.post(
      'repeatMeeting',
      `/meetings/${segment(id)}/series`,
      body,
      isMeeting
    );
  }

  /** Starts a planned meeting: from now on, a topic added to it was raised in the meeting. */
  startMeeting(id: string): Promise<ApiResult<Meeting>> {
    return this.post(
      'startMeeting',
      `/meetings/${segment(id)}/start`,
      null,
      isMeeting
    );
  }

  /**
   * Cancels a planned meeting (it did not take place) and carries the chosen open topics, with their notes, to the
   * meeting `carryOverTo` names, else the series' next meeting.
   */
  cancelMeeting(
    id: string,
    body: EndMeetingRequest
  ): Promise<ApiResult<EndMeetingResult>> {
    return this.post(
      'cancelMeeting',
      `/meetings/${segment(id)}/cancel`,
      body,
      isEndMeetingResult
    );
  }

  /**
   * Ends (marks done) a meeting, planned or in progress, and carries the chosen open topics, with their notes, to the
   * meeting `carryOverTo` names, else the series' next meeting.
   */
  endMeeting(
    id: string,
    body: EndMeetingRequest
  ): Promise<ApiResult<EndMeetingResult>> {
    return this.post(
      'endMeeting',
      `/meetings/${segment(id)}/end`,
      body,
      isEndMeetingResult
    );
  }

  /** Adds a topic at the end of the meeting's list. The answer (201) is the topic. */
  addMeetingTopic(
    meetingId: string,
    body: AddMeetingTopicRequest
  ): Promise<ApiResult<MeetingTopic>> {
    return this.post(
      'addMeetingTopic',
      `/meetings/${segment(meetingId)}/topics`,
      body,
      isMeetingTopic
    );
  }

  /** Puts the meeting's topics in a new order; `topicIds` names each of them once. */
  setMeetingTopicOrder(
    meetingId: string,
    body: MeetingTopicOrderRequest
  ): Promise<ApiResult<Meeting>> {
    return this.send(
      'setMeetingTopicOrder',
      isMeeting,
      this.http.put<unknown>(
        this.url(`/meetings/${segment(meetingId)}/topic-order`),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** Renames a topic or changes who raised it. */
  updateMeetingTopic(
    topicId: string,
    body: UpdateMeetingTopicRequest
  ): Promise<ApiResult<MeetingTopic>> {
    return this.send(
      'updateMeetingTopic',
      isMeetingTopic,
      this.http.patch<unknown>(
        this.url(`/meeting-topics/${segment(topicId)}`),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** Removes a topic and its notes. The answer (204) has no body. */
  deleteMeetingTopic(topicId: string): Promise<ApiResult<null>> {
    return this.delete(
      'deleteMeetingTopic',
      `/meeting-topics/${segment(topicId)}`
    );
  }

  /**
   * Moves one topic, with its notes, without ending its meeting: to the meeting `toMeetingId` names, else the series'
   * next, at the end of its topics or with `position: 'first'` at their start.
   */
  moveMeetingTopic(
    topicId: string,
    body: MoveMeetingTopicRequest = {}
  ): Promise<ApiResult<MoveMeetingTopicResult>> {
    return this.post(
      'moveMeetingTopic',
      `/meeting-topics/${segment(topicId)}/move`,
      body,
      isMoveMeetingTopicResult
    );
  }

  /** Sets, or with a null key clears, where a one-off meeting's stories are created in Jira; also once it ended. */
  setMeetingJiraTarget(
    meetingId: string,
    body: MeetingJiraTargetRequest
  ): Promise<ApiResult<Meeting>> {
    return this.send(
      'setMeetingJiraTarget',
      isMeeting,
      this.http.put<unknown>(
        this.url(`/meetings/${segment(meetingId)}/jira-target`),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /**
   * Creates the meeting's page in Confluence under `parentId`, as the owner of the team's token; the series remembers
   * the parent. The answer (201) is the meeting with its page. Writes to Confluence; a meeting becomes one page.
   */
  createMeetingConfluencePage(
    meetingId: string,
    body: ConfluencePageRequest
  ): Promise<ApiResult<Meeting>> {
    return this.post(
      'createMeetingConfluencePage',
      `/meetings/${segment(meetingId)}/confluence-page`,
      body,
      isMeeting
    );
  }

  /** Confluence pages whose titles match `q`, at most 20, latest changed first, to pick a parent from. 0 AIU. */
  searchConfluencePages(q: string): Promise<ApiResult<ConfluencePageList>> {
    const params =
      q.trim() !== '' ? new HttpParams().set('q', q.trim()) : undefined;
    return this.get(
      'searchConfluencePages',
      '/confluence/pages',
      isConfluencePageList,
      params
    );
  }

  /** Meetings by title, open topics by title and notes by text that contain `q` (2 to 100 characters). Spends nothing. */
  searchMeetings(q: string): Promise<ApiResult<MeetingSearchResult>> {
    return this.get(
      'searchMeetings',
      '/meeting-search',
      isMeetingSearchResult,
      new HttpParams().set('q', q)
    );
  }

  /** Adds a note under a topic. The answer (201) is the note. */
  addMeetingNote(
    topicId: string,
    body: MeetingNoteRequest
  ): Promise<ApiResult<MeetingNote>> {
    return this.post(
      'addMeetingNote',
      `/meeting-topics/${segment(topicId)}/notes`,
      body,
      isMeetingNote
    );
  }

  /** Rewrites a note. */
  updateMeetingNote(
    noteId: string,
    body: MeetingNoteRequest
  ): Promise<ApiResult<MeetingNote>> {
    return this.send(
      'updateMeetingNote',
      isMeetingNote,
      this.http.patch<unknown>(
        this.url(`/meeting-notes/${segment(noteId)}`),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /**
   * Answers a question, marking it answered when it was open; also after its meeting ended. The answer (201) is the
   * question and the answer.
   */
  addMeetingNoteAnswer(
    noteId: string,
    body: MeetingNoteAnswerRequest
  ): Promise<ApiResult<MeetingNoteAnswerResult>> {
    return this.post(
      'addMeetingNoteAnswer',
      `/meeting-notes/${segment(noteId)}/answers`,
      body,
      isMeetingNoteAnswerResult
    );
  }

  /** Marks an action done or a question answered, or open again; also after its meeting ended. */
  setMeetingNoteDone(
    noteId: string,
    body: MeetingNoteDoneRequest
  ): Promise<ApiResult<MeetingNote>> {
    return this.post(
      'setMeetingNoteDone',
      `/meeting-notes/${segment(noteId)}/done`,
      body,
      isMeetingNote
    );
  }

  /** The notes of one kind across meetings (a series' open actions, a meeting's decisions), latest meeting first. */
  listMeetingNotes(
    query: ListMeetingNotesQuery
  ): Promise<ApiResult<MeetingNoteList>> {
    let params = new HttpParams().set('kind', query.kind);
    if (query.seriesId !== undefined)
      params = params.set('seriesId', query.seriesId);
    if (query.meetingId !== undefined)
      params = params.set('meetingId', query.meetingId);
    if (query.status !== undefined) params = params.set('status', query.status);
    return this.get(
      'listMeetingNotes',
      '/meeting-notes',
      isMeetingNoteList,
      params
    );
  }

  /**
   * Adds an image (a PNG, JPEG, WebP or GIF of at most 5 MiB) to a note; the body is the image itself. The answer (201)
   * is the note with the image last in `images`.
   */
  addMeetingNoteImage(
    noteId: string,
    image: Blob
  ): Promise<ApiResult<MeetingNote>> {
    return this.send(
      'addMeetingNoteImage',
      isMeetingNote,
      this.http.post<unknown>(
        this.url(`/meeting-notes/${segment(noteId)}/images`),
        image,
        {
          observe: 'response',
          timeout: IMAGE_TIMEOUT_MS,
          headers: new HttpHeaders({ 'Content-Type': image.type }),
        }
      )
    );
  }

  /**
   * The bytes of a note's image, to show through an object URL: an `<img>` cannot send the token, so the page reads
   * them here. Anything but one of the four image formats is an invalid response.
   */
  async getMeetingNoteImage(imageId: string): Promise<ApiResult<Blob>> {
    const op = 'getMeetingNoteImage';
    try {
      const response = await firstValueFrom(
        this.http.get(this.url(`/meeting-note-images/${segment(imageId)}`), {
          observe: 'response',
          responseType: 'blob',
          timeout: IMAGE_TIMEOUT_MS,
        })
      );
      const [type = ''] = (response.headers.get('Content-Type') ?? '').split(
        ';'
      );
      const known = MEETING_NOTE_IMAGE_TYPES.find((t) => t === type.trim());
      if (response.body === null || known === undefined)
        return fail(
          invalidResponse(
            op,
            `the answer is not an image (${type || 'no type'})`
          )
        );
      return ok(new Blob([response.body], { type: known }));
    } catch (thrown: unknown) {
      return fail(toApiError(op, await withTextError(thrown)));
    }
  }

  /** Removes an image from a note. The answer (204) has no body. */
  deleteMeetingNoteImage(imageId: string): Promise<ApiResult<null>> {
    return this.delete(
      'deleteMeetingNoteImage',
      `/meeting-note-images/${segment(imageId)}`
    );
  }

  /** Removes a note. The answer (204) has no body. */
  deleteMeetingNote(noteId: string): Promise<ApiResult<null>> {
    return this.delete(
      'deleteMeetingNote',
      `/meeting-notes/${segment(noteId)}`
    );
  }

  /** Sets where the series' drafted stories are created in Jira; a null project turns creating off. */
  updateMeetingSeries(
    seriesId: string,
    body: UpdateMeetingSeriesRequest
  ): Promise<ApiResult<MeetingSeries>> {
    return this.send(
      'updateMeetingSeries',
      isMeetingSeries,
      this.http.patch<unknown>(
        this.url(`/meeting-series/${segment(seriesId)}`),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** The meeting's story drafts that were not discarded, newest first. */
  listMeetingStoryDrafts(
    meetingId: string
  ): Promise<ApiResult<MeetingStoryDraftList>> {
    return this.get(
      'listMeetingStoryDrafts',
      `/meetings/${segment(meetingId)}/story-drafts`,
      isMeetingStoryDraftList
    );
  }

  /** Asks the agent to draft a user story from a topic. May spend AIU: needs `confirmSpend`. The answer is 202. */
  requestMeetingStoryDraft(
    topicId: string,
    body: MeetingStoryDraftRequest
  ): Promise<ApiResult<MeetingStoryDraft>> {
    return this.post(
      'requestMeetingStoryDraft',
      `/meeting-topics/${segment(topicId)}/story-drafts`,
      body,
      isMeetingStoryDraft
    );
  }

  /**
   * Sends the answers to a grill's questions, once, and queues the run that writes the story from them. May spend AIU:
   * needs `confirmSpend`. The answer is 202.
   */
  answerMeetingStoryQuestions(
    draftId: string,
    body: MeetingStoryAnswersRequest
  ): Promise<ApiResult<MeetingStoryDraft>> {
    return this.post(
      'answerMeetingStoryQuestions',
      `/meeting-story-drafts/${segment(draftId)}/answers`,
      body,
      isMeetingStoryDraft
    );
  }

  /** One story draft, with its story once the agent has written it. */
  getMeetingStoryDraft(draftId: string): Promise<ApiResult<MeetingStoryDraft>> {
    return this.get(
      'getMeetingStoryDraft',
      `/meeting-story-drafts/${segment(draftId)}`,
      isMeetingStoryDraft
    );
  }

  /** Discards a draft not yet created in Jira ("Write it again"). The answer (204) has no body. */
  discardMeetingStoryDraft(draftId: string): Promise<ApiResult<null>> {
    return this.delete(
      'discardMeetingStoryDraft',
      `/meeting-story-drafts/${segment(draftId)}`
    );
  }

  /** Saves a person's edit of a ready draft's story over the agent's; Create in Jira then sends it. 0 AIU. */
  editMeetingStory(
    draftId: string,
    story: StoryTemplate
  ): Promise<ApiResult<MeetingStoryDraft>> {
    return this.send(
      'editMeetingStory',
      isMeetingStoryDraft,
      this.http.put<unknown>(
        this.url(`/meeting-story-drafts/${segment(draftId)}/story`),
        story,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** Creates a ready draft's story in Jira, in its series' project. Writes to Jira; a second call creates nothing. */
  createMeetingStoryIssue(
    draftId: string
  ): Promise<ApiResult<MeetingStoryDraft>> {
    return this.post(
      'createMeetingStoryIssue',
      `/meeting-story-drafts/${segment(draftId)}/create-issue`,
      null,
      isMeetingStoryDraft
    );
  }

  /** The person's Product page conversations and the shared ones, latest first, without their turns. */
  listConversations(): Promise<ApiResult<ConversationList>> {
    return this.get('listConversations', '/conversations', isConversationList);
  }

  /** Starts an empty conversation, the person's own. 0 AIU. The answer is 201. */
  createConversation(body: NewConversation): Promise<ApiResult<Conversation>> {
    return this.post(
      'createConversation',
      '/conversations',
      body,
      isConversation
    );
  }

  /** One conversation, with its context, its turns (the one being answered with what it said so far) and its session. */
  getConversation(id: string): Promise<ApiResult<Conversation>> {
    return this.get(
      'getConversation',
      `/conversations/${segment(id)}`,
      isConversation
    );
  }

  /** Renames or shares a conversation, or turns a look-up on or off; its owner only. */
  updateConversation(
    id: string,
    body: ConversationChange
  ): Promise<ApiResult<Conversation>> {
    return this.send(
      'updateConversation',
      isConversation,
      this.http.patch<unknown>(
        this.url(`/conversations/${segment(id)}`),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** Deletes a conversation; its session in progress is stopped first. The answer (204) has no body. */
  deleteConversation(id: string): Promise<ApiResult<null>> {
    return this.delete('deleteConversation', `/conversations/${segment(id)}`);
  }

  /** Replaces what the agent reads; refused while a question is open. A warm session is stopped. 0 AIU. */
  setConversationContext(
    id: string,
    body: ConversationContextChange
  ): Promise<ApiResult<Conversation>> {
    return this.send(
      'setConversationContext',
      isConversation,
      this.http.put<unknown>(
        this.url(`/conversations/${segment(id)}/context`),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** Asks a question. May start a session that spends AIU: needs `confirmSpend`. The answer is 202. */
  askConversation(
    id: string,
    body: ConversationTurnRequest
  ): Promise<ApiResult<Conversation>> {
    return this.post(
      'askConversation',
      `/conversations/${segment(id)}/turns`,
      body,
      isConversation
    );
  }

  /** Cancels the question waiting or being answered; the session stops and what it spent is kept. */
  cancelConversationTurn(id: string): Promise<ApiResult<Conversation>> {
    return this.post(
      'cancelConversationTurn',
      `/conversations/${segment(id)}/cancel`,
      null,
      isConversation
    );
  }

  /** Creates a story proposal in Jira, once; its conversation's owner only. Writes to Jira, 0 AIU. */
  createProposalIssue(
    proposalId: string,
    body: ProposalIssueRequest
  ): Promise<ApiResult<Conversation>> {
    return this.post(
      'createProposalIssue',
      `/conversation-proposals/${segment(proposalId)}/create-issue`,
      body,
      isConversation
    );
  }

  /** Applies a Jira change proposal through the server's Jira, once; its owner only. Writes to Jira, 0 AIU. */
  applyJiraChange(proposalId: string): Promise<ApiResult<Conversation>> {
    return this.post(
      'applyJiraChange',
      `/conversation-proposals/${segment(proposalId)}/apply`,
      null,
      isConversation
    );
  }

  /** Adds a proposal to a planned or running meeting as a topic with a note, once; its owner only. 0 AIU. */
  addProposalToMeeting(
    proposalId: string,
    body: ProposalTopicRequest
  ): Promise<ApiResult<Conversation>> {
    return this.post(
      'addProposalToMeeting',
      `/conversation-proposals/${segment(proposalId)}/meeting-topic`,
      body,
      isConversation
    );
  }

  /** All stakeholder feedback sections and topics. 0 AIU. */
  getFeedbackBoard(): Promise<ApiResult<FeedbackBoard>> {
    return this.get('getFeedbackBoard', '/feedback', isFeedbackBoard);
  }

  /** Creates a new stakeholder feedback section (Product team only). 0 AIU. */
  createFeedbackSection(
    body: CreateFeedbackSectionRequest
  ): Promise<ApiResult<FeedbackSection>> {
    return this.post(
      'createFeedbackSection',
      '/feedback/sections',
      body,
      isFeedbackSection
    );
  }

  /** Renames or archives/unarchives a feedback section (Product team only). 0 AIU. */
  updateFeedbackSection(
    sectionId: string,
    body: UpdateFeedbackSectionRequest
  ): Promise<ApiResult<FeedbackSection>> {
    return this.send(
      'updateFeedbackSection',
      isFeedbackSection,
      this.http.patch<unknown>(
        this.url(`/feedback/sections/${segment(sectionId)}`),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** Deletes an empty feedback section (Product team only). 0 AIU. */
  deleteFeedbackSection(sectionId: string): Promise<ApiResult<null>> {
    return this.delete(
      'deleteFeedbackSection',
      `/feedback/sections/${segment(sectionId)}`
    );
  }

  /** Adds a label topics can be given (Product team only). 0 AIU. */
  createFeedbackLabel(
    body: CreateFeedbackLabelRequest
  ): Promise<ApiResult<FeedbackLabel>> {
    return this.post(
      'createFeedbackLabel',
      '/feedback/labels',
      body,
      isFeedbackLabel
    );
  }

  /** Renames a feedback label; its topics keep it (Product team only). 0 AIU. */
  updateFeedbackLabel(
    labelId: string,
    body: UpdateFeedbackLabelRequest
  ): Promise<ApiResult<FeedbackLabel>> {
    return this.send(
      'updateFeedbackLabel',
      isFeedbackLabel,
      this.http.patch<unknown>(
        this.url(`/feedback/labels/${segment(labelId)}`),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** Deletes a feedback label; its topics are left without one (Product team only). 0 AIU. */
  deleteFeedbackLabel(labelId: string): Promise<ApiResult<null>> {
    return this.delete(
      'deleteFeedbackLabel',
      `/feedback/labels/${segment(labelId)}`
    );
  }

  /** Adds a new stakeholder feedback topic inside an active section. 0 AIU. */
  createFeedbackTopic(
    sectionId: string,
    body: CreateFeedbackTopicRequest
  ): Promise<ApiResult<FeedbackTopic>> {
    return this.post(
      'createFeedbackTopic',
      `/feedback/sections/${segment(sectionId)}/topics`,
      body,
      isFeedbackTopic
    );
  }

  /** Edits a feedback topic, reclassifies its type, or moves it to another active section. 0 AIU. */
  updateFeedbackTopic(
    topicId: string,
    body: UpdateFeedbackTopicRequest
  ): Promise<ApiResult<FeedbackTopic>> {
    return this.send(
      'updateFeedbackTopic',
      isFeedbackTopic,
      this.http.patch<unknown>(
        this.url(`/feedback/topics/${segment(topicId)}`),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** Deletes a feedback topic. 0 AIU. */
  deleteFeedbackTopic(topicId: string): Promise<ApiResult<null>> {
    return this.delete(
      'deleteFeedbackTopic',
      `/feedback/topics/${segment(topicId)}`
    );
  }

  /** Moves a feedback topic between `to_look` and `looked` with an outcome (Product team only). 0 AIU. */
  setFeedbackTopicOutcome(
    topicId: string,
    body: SetFeedbackOutcomeRequest
  ): Promise<ApiResult<FeedbackTopic>> {
    return this.send(
      'setFeedbackTopicOutcome',
      isFeedbackTopic,
      this.http.put<unknown>(
        this.url(`/feedback/topics/${segment(topicId)}/outcome`),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** Creates a Jira issue from a feedback topic and moves the topic to `looked` (Product team only). 0 AIU. */
  createFeedbackJiraIssue(
    topicId: string,
    body: CreateFeedbackJiraIssueRequest
  ): Promise<ApiResult<FeedbackTopic>> {
    return this.post(
      'createFeedbackJiraIssue',
      `/feedback/topics/${segment(topicId)}/jira-issue`,
      body,
      isFeedbackTopic
    );
  }

  /**
   * Asks the agent to draft a feedback topic's Jira issue: a defect report for a Bug, a story for a Story or a Task
   * (Product team only). May spend AIU: needs `confirmSpend`. The answer is 202.
   */
  requestFeedbackJiraDraft(
    topicId: string,
    body: FeedbackJiraDraftRequest
  ): Promise<ApiResult<FeedbackJiraDraft>> {
    return this.post(
      'requestFeedbackJiraDraft',
      `/feedback/topics/${segment(topicId)}/jira-draft`,
      body,
      isFeedbackJiraDraft
    );
  }

  /** One feedback Jira draft, with its story or defect once the agent has written it. */
  getFeedbackJiraDraft(draftId: string): Promise<ApiResult<FeedbackJiraDraft>> {
    return this.get(
      'getFeedbackJiraDraft',
      `/feedback/drafts/${segment(draftId)}`,
      isFeedbackJiraDraft
    );
  }

  /** Saves a person's edit of a ready draft: its project, issue type, story or defect. 0 AIU. */
  updateFeedbackJiraDraft(
    draftId: string,
    body: UpdateFeedbackJiraDraftRequest
  ): Promise<ApiResult<FeedbackJiraDraft>> {
    return this.send(
      'updateFeedbackJiraDraft',
      isFeedbackJiraDraft,
      this.http.patch<unknown>(
        this.url(`/feedback/drafts/${segment(draftId)}`),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** Discards a draft not yet in Jira, stopping its run ("Write it again" then asks for a new one). The answer is 204. */
  discardFeedbackJiraDraft(draftId: string): Promise<ApiResult<null>> {
    return this.delete(
      'discardFeedbackJiraDraft',
      `/feedback/drafts/${segment(draftId)}`
    );
  }

  /** Creates a ready draft in Jira and moves its topic to `looked`. Writes to Jira; a second call creates nothing. */
  createFeedbackJiraDraftIssue(
    draftId: string
  ): Promise<ApiResult<FeedbackJiraDraft>> {
    return this.post(
      'createFeedbackJiraDraftIssue',
      `/feedback/drafts/${segment(draftId)}/jira-issue`,
      null,
      isFeedbackJiraDraft
    );
  }

  /** Adds a feedback topic to a planned or running meeting's agenda (stays in `to_look`). 0 AIU. */
  addFeedbackTopicToMeeting(
    topicId: string,
    body: AddFeedbackToMeetingRequest
  ): Promise<ApiResult<FeedbackTopic>> {
    return this.post(
      'addFeedbackTopicToMeeting',
      `/feedback/topics/${segment(topicId)}/meeting`,
      body,
      isFeedbackTopic
    );
  }

  /** Uploads a screenshot (PNG, JPEG, WebP or GIF, at most 5 MiB) onto a feedback topic. 0 AIU. */
  addFeedbackTopicImage(
    topicId: string,
    image: Blob
  ): Promise<ApiResult<FeedbackTopic>> {
    return this.send(
      'addFeedbackTopicImage',
      isFeedbackTopic,
      this.http.post<unknown>(
        this.url(`/feedback/topics/${segment(topicId)}/images`),
        image,
        {
          observe: 'response',
          timeout: IMAGE_TIMEOUT_MS,
          headers: new HttpHeaders({ 'Content-Type': image.type }),
        }
      )
    );
  }

  /** Reads the bytes of a feedback topic image, to display through an object URL. 0 AIU. */
  async getFeedbackImage(imageId: string): Promise<ApiResult<Blob>> {
    const op = 'getFeedbackImage';
    try {
      const response = await firstValueFrom(
        this.http.get(this.url(`/feedback/images/${segment(imageId)}`), {
          observe: 'response',
          responseType: 'blob',
          timeout: IMAGE_TIMEOUT_MS,
        })
      );
      const [type = ''] = (response.headers.get('Content-Type') ?? '').split(
        ';'
      );
      const known = MEETING_NOTE_IMAGE_TYPES.find((t) => t === type.trim());
      if (response.body === null || known === undefined)
        return fail(
          invalidResponse(
            op,
            `the answer is not an image (${type || 'no type'})`
          )
        );
      return ok(new Blob([response.body], { type: known }));
    } catch (thrown: unknown) {
      return fail(toApiError(op, await withTextError(thrown)));
    }
  }

  /** Removes an image from a feedback topic. 0 AIU. */
  deleteFeedbackImage(imageId: string): Promise<ApiResult<null>> {
    return this.delete(
      'deleteFeedbackImage',
      `/feedback/images/${segment(imageId)}`
    );
  }

  /** Every meeting series, by name. */
  listMeetingSeries(): Promise<ApiResult<MeetingSeriesList>> {
    return this.get(
      'listMeetingSeries',
      '/meeting-series',
      isMeetingSeriesList
    );
  }

  /** Adds a meeting series. The answer (201) is the series. */
  createMeetingSeries(
    body: CreateMeetingSeriesRequest
  ): Promise<ApiResult<MeetingSeries>> {
    return this.post(
      'createMeetingSeries',
      '/meeting-series',
      body,
      isMeetingSeries
    );
  }

  /** The crew page: members and their time off, and who is on in the current sprint and the next five. */
  getCrew(): Promise<ApiResult<Crew>> {
    return this.get('getCrew', '/crew', isCrew);
  }

  /** Adds a member to the crew. The answer (201) is the member. */
  addCrewMember(body: CrewMemberRequest): Promise<ApiResult<CrewMember>> {
    return this.post('addCrewMember', '/crew/members', body, isCrewMember);
  }

  /** Renames a member or changes the turns they take. */
  updateCrewMember(
    memberId: string,
    body: UpdateCrewMemberRequest
  ): Promise<ApiResult<CrewMember>> {
    return this.send(
      'updateCrewMember',
      isCrewMember,
      this.http.patch<unknown>(
        this.url(`/crew/members/${segment(memberId)}`),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** Removes a member with their time off and the changes that name them. The answer (204) has no body. */
  deleteCrewMember(memberId: string): Promise<ApiResult<null>> {
    return this.delete(
      'deleteCrewMember',
      `/crew/members/${segment(memberId)}`
    );
  }

  /** Records days a member is away. The answer (201) is the time off. */
  addCrewTimeOff(
    memberId: string,
    body: CrewTimeOffRequest
  ): Promise<ApiResult<CrewTimeOff>> {
    return this.post(
      'addCrewTimeOff',
      `/crew/members/${segment(memberId)}/time-off`,
      body,
      isCrewTimeOff
    );
  }

  /** Removes a time off. The answer (204) has no body. */
  deleteCrewTimeOff(timeOffId: string): Promise<ApiResult<null>> {
    return this.delete(
      'deleteCrewTimeOff',
      `/crew/time-off/${segment(timeOffId)}`
    );
  }

  /** Changes who is on for a role in a sprint, named by its first day. The answer (204) has no body. */
  changeCrewSprint(
    startsOn: string,
    role: CrewRole,
    body: CrewChangeRequest
  ): Promise<ApiResult<null>> {
    return this.send(
      'changeCrewSprint',
      isNoContent,
      this.http.put<unknown>(
        this.url(`/crew/sprints/${segment(startsOn)}/${segment(role)}`),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** Undoes a sprint's change for a role, so the order decides again. The answer (204) has no body. */
  clearCrewSprintChange(
    startsOn: string,
    role: CrewRole
  ): Promise<ApiResult<null>> {
    return this.delete(
      'clearCrewSprintChange',
      `/crew/sprints/${segment(startsOn)}/${segment(role)}`
    );
  }

  /** Who the signed-in person is, and whether they may change the team's settings. */
  getMe(): Promise<ApiResult<Me>> {
    return this.get('getMe', '/me', isMe);
  }

  /** The SonarQube servers CI fixes read and which repository is on which. No token comes back. */
  getSonarSettings(): Promise<ApiResult<SonarSettings>> {
    return this.get('getSonarSettings', '/settings/sonar', isSonarSettings);
  }

  /** Adds a SonarQube server with its token (admins only). The answer (201) is the server, without the token. */
  addSonarServer(body: SonarServerRequest): Promise<ApiResult<SonarServer>> {
    return this.post(
      'addSonarServer',
      '/settings/sonar/servers',
      body,
      isSonarServer
    );
  }

  /** Renames, moves, re-keys or makes a server the default (admins only); a new host needs the token again. */
  updateSonarServer(
    serverId: string,
    body: SonarServerChange
  ): Promise<ApiResult<SonarServer>> {
    return this.send(
      'updateSonarServer',
      isSonarServer,
      this.http.patch<unknown>(
        this.url(`/settings/sonar/servers/${segment(serverId)}`),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** Removes a server no repository is on (admins only). The answer (204) has no body. */
  deleteSonarServer(serverId: string): Promise<ApiResult<null>> {
    return this.delete(
      'deleteSonarServer',
      `/settings/sonar/servers/${segment(serverId)}`
    );
  }

  /** Puts a repository on a server (admins only). The answer (201) is the repository. */
  addSonarRepository(
    body: SonarRepositoryRequest
  ): Promise<ApiResult<SonarRepository>> {
    return this.post(
      'addSonarRepository',
      '/settings/sonar/repositories',
      body,
      isSonarRepository
    );
  }

  /** Moves a repository to another server or changes its project key (admins only). */
  updateSonarRepository(
    repositoryId: string,
    body: SonarRepositoryChange
  ): Promise<ApiResult<SonarRepository>> {
    return this.send(
      'updateSonarRepository',
      isSonarRepository,
      this.http.patch<unknown>(
        this.url(`/settings/sonar/repositories/${segment(repositoryId)}`),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** Takes a repository off its server (admins only). The answer (204) has no body. */
  deleteSonarRepository(repositoryId: string): Promise<ApiResult<null>> {
    return this.delete(
      'deleteSonarRepository',
      `/settings/sonar/repositories/${segment(repositoryId)}`
    );
  }

  /** Jira as the team set it (null while it is off), and whether the person may change it. No token comes back. */
  getJiraSettings(): Promise<ApiResult<JiraSettingsPage>> {
    return this.get('getJiraSettings', '/settings/jira', isJiraSettingsPage);
  }

  /** Connects Jira, or changes its base URL or token (admins only); moving to another URL needs the token again. */
  putJiraConnection(
    body: JiraConnectionRequest
  ): Promise<ApiResult<JiraSettings>> {
    return this.send(
      'putJiraConnection',
      isJiraSettings,
      this.http.put<unknown>(this.url('/settings/jira/connection'), body, {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /** Changes the backlog query, the crew's board or the meeting stories' prefix and fields (admins only). */
  updateJiraSettings(
    body: JiraSettingsChange
  ): Promise<ApiResult<JiraSettings>> {
    return this.send(
      'updateJiraSettings',
      isJiraSettings,
      this.http.patch<unknown>(this.url('/settings/jira'), body, {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /** Turns Jira off (admins only). The answer (204) has no body. */
  deleteJiraSettings(): Promise<ApiResult<null>> {
    return this.delete('deleteJiraSettings', '/settings/jira');
  }

  /** Asks Jira who the stored token is and keeps the answer as the last test (admins only). 0 AIU. */
  testJiraConnection(): Promise<ApiResult<JiraTest>> {
    return this.post(
      'testJiraConnection',
      '/settings/jira/test',
      null,
      isJiraTest
    );
  }

  /** How many issues a backlog query matches, and the first, before it is saved (admins only). 0 AIU. */
  previewJiraBacklog(jql: string): Promise<ApiResult<JiraBacklogPreview>> {
    return this.post(
      'previewJiraBacklog',
      '/settings/jira/backlog-preview',
      { jql },
      isJiraBacklogPreview
    );
  }

  /** Jira's fields whose name or id holds `q`, at most 25, for adding a fixed field (admins only). 0 AIU. */
  listJiraFields(q?: string): Promise<ApiResult<JiraFieldPage>> {
    const params =
      q !== undefined && q.trim() !== ''
        ? new HttpParams().set('q', q.trim())
        : undefined;
    return this.get(
      'listJiraFields',
      '/settings/jira/fields',
      isJiraFieldPage,
      params
    );
  }

  /** Confluence as the team set it (null while it is off), and whether the person may change it. No token comes back. */
  getConfluenceSettings(): Promise<ApiResult<ConfluenceSettingsPage>> {
    return this.get(
      'getConfluenceSettings',
      '/settings/confluence',
      isConfluenceSettingsPage
    );
  }

  /** Connects Confluence, or changes its base URL or token (admins only); moving to another URL needs the token again. */
  putConfluenceConnection(
    body: ConfluenceConnectionRequest
  ): Promise<ApiResult<ConfluenceSettings>> {
    return this.send(
      'putConfluenceConnection',
      isConfluenceSettings,
      this.http.put<unknown>(
        this.url('/settings/confluence/connection'),
        body,
        {
          observe: 'response',
          timeout: REQUEST_TIMEOUT_MS,
        }
      )
    );
  }

  /** Sets or clears the space the parent page search looks in (admins only). */
  updateConfluenceSettings(
    body: ConfluenceSettingsChange
  ): Promise<ApiResult<ConfluenceSettings>> {
    return this.send(
      'updateConfluenceSettings',
      isConfluenceSettings,
      this.http.patch<unknown>(this.url('/settings/confluence'), body, {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /** Turns Confluence off (admins only); pages already created stay. The answer (204) has no body. */
  deleteConfluenceSettings(): Promise<ApiResult<null>> {
    return this.delete('deleteConfluenceSettings', '/settings/confluence');
  }

  /** Asks Confluence who the stored token is and keeps the answer as the last test (admins only). 0 AIU. */
  testConfluenceConnection(): Promise<ApiResult<ConfluenceTest>> {
    return this.post(
      'testConfluenceConnection',
      '/settings/confluence/test',
      null,
      isConfluenceTest
    );
  }

  /** The crew's Teams channel as the team set it (null while it is off). The webhook comes back only as its host. */
  getTeamsSettings(): Promise<ApiResult<TeamsSettingsPage>> {
    return this.get('getTeamsSettings', '/settings/teams', isTeamsSettingsPage);
  }

  /** Connects the crew's channel, or gives it a new webhook (admins only); the address is sealed and never returned. */
  putTeamsWebhook(
    body: TeamsWebhookRequest
  ): Promise<ApiResult<TeamsSettings>> {
    return this.send(
      'putTeamsWebhook',
      isTeamsSettings,
      this.http.put<unknown>(this.url('/settings/teams/webhook'), body, {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /** Sets or clears the UI's address the cards' "Open Crew" button opens (admins only). */
  updateTeamsSettings(
    body: TeamsSettingsChange
  ): Promise<ApiResult<TeamsSettings>> {
    return this.send(
      'updateTeamsSettings',
      isTeamsSettings,
      this.http.patch<unknown>(this.url('/settings/teams'), body, {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /** Disconnects the crew's channel (admins only). The answer (204) has no body. */
  deleteTeamsSettings(): Promise<ApiResult<null>> {
    return this.delete('deleteTeamsSettings', '/settings/teams');
  }

  /** Posts a test card to the whole channel (admins only); Teams' refusal is an outcome, not an error. 0 AIU. */
  sendTeamsTestCard(): Promise<ApiResult<TeamsCardOutcome>> {
    return this.post(
      'sendTeamsTestCard',
      '/settings/teams/test',
      null,
      isTeamsCardOutcome
    );
  }

  /** Figma as the team saved it, or the defaults; the token comes back only as its last four characters. */
  getFigmaSettings(): Promise<ApiResult<FigmaSettingsPage>> {
    return this.get('getFigmaSettings', '/settings/figma', isFigmaSettingsPage);
  }

  /** Saves Figma's token, the first or a new one (admins only). */
  putFigmaToken(body: FigmaTokenRequest): Promise<ApiResult<FigmaSettings>> {
    return this.send(
      'putFigmaToken',
      isFigmaSettings,
      this.http.put<unknown>(this.url('/settings/figma/token'), body, {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /** Removes Figma's token (admins only), keeping the UI builders and the prefix. */
  deleteFigmaToken(): Promise<ApiResult<FigmaSettings>> {
    return this.send(
      'deleteFigmaToken',
      isFigmaSettings,
      this.http.delete<unknown>(this.url('/settings/figma/token'), {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /** Changes the UI builders or the design kit's prefix (admins only). */
  updateFigmaSettings(
    body: FigmaSettingsChange
  ): Promise<ApiResult<FigmaSettings>> {
    return this.send(
      'updateFigmaSettings',
      isFigmaSettings,
      this.http.patch<unknown>(this.url('/settings/figma'), body, {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /** Asks Figma who the stored token is and keeps the answer as the last test (admins only). 0 AIU. */
  testFigmaToken(): Promise<ApiResult<FigmaTest>> {
    return this.post(
      'testFigmaToken',
      '/settings/figma/test',
      null,
      isFigmaTest
    );
  }

  /**
   * Generates the runner key, the first or one that replaces it at once (admins only). The key is in this answer only:
   * the API keeps its digest and its last four characters.
   */
  generateRunnerKey(): Promise<ApiResult<GeneratedRunnerKey>> {
    return this.post(
      'generateRunnerKey',
      '/settings/figma/runner-key',
      null,
      isGeneratedRunnerKey
    );
  }

  /** Removes the runner key (admins only): the workflow then fetches no node trees. */
  deleteRunnerKey(): Promise<ApiResult<FigmaSettings>> {
    return this.send(
      'deleteRunnerKey',
      isFigmaSettings,
      this.http.delete<unknown>(this.url('/settings/figma/runner-key'), {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /** Who runs each of the agents' jobs, the profiles at the content repository's HEAD and the jobs whose profile is gone. */
  getAgentSettings(): Promise<ApiResult<AgentSettingsPage>> {
    return this.get(
      'getAgentSettings',
      '/settings/agents',
      isAgentSettingsPage
    );
  }

  /**
   * Changes who runs a job, turns Story drafts or Business-rule review on or off, or sets the knowledge repository
   * (admins only). Turning a job on spends AIU outside a story's budget from then on, so it needs `confirmSpend: true`.
   */
  updateAgentSettings(
    body: AgentSettingsChange
  ): Promise<ApiResult<AgentSettingsPage>> {
    return this.send(
      'updateAgentSettings',
      isAgentSettingsPage,
      this.http.patch<unknown>(this.url('/settings/agents'), body, {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /** Whether Ahoy posts its replies to pull request comments, the comments per review round, and whether it can post. */
  getPrCommentSettings(): Promise<ApiResult<PrCommentSettingsPage>> {
    return this.get(
      'getPrCommentSettings',
      '/settings/pr-comments',
      isPrCommentSettingsPage
    );
  }

  /**
   * Turns Ahoy's replies to pull request comments on or off, or sets the comments per review round (admins only).
   * Turning replies on posts on colleagues' pull requests from then on, so it needs `confirmReplies: true`.
   */
  updatePrCommentSettings(
    body: PrCommentSettingsChange
  ): Promise<ApiResult<PrCommentSettingsPage>> {
    return this.send(
      'updatePrCommentSettings',
      isPrCommentSettingsPage,
      this.http.patch<unknown>(this.url('/settings/pr-comments'), body, {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /** The team's Product defaults, which every Product conversation starts with. */
  getProductSettings(): Promise<ApiResult<ProductSettingsPage>> {
    return this.get(
      'getProductSettings',
      '/settings/product',
      isProductSettingsPage
    );
  }

  /** Changes the team's Product defaults (admins only). */
  updateProductSettings(
    body: ProductSettingsChange
  ): Promise<ApiResult<ProductSettingsPage>> {
    return this.send(
      'updateProductSettings',
      isProductSettingsPage,
      this.http.patch<unknown>(this.url('/settings/product'), body, {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /** The names the meeting pages show for the two sides of a meeting. */
  getMeetingSettings(): Promise<ApiResult<MeetingSettingsPage>> {
    return this.get(
      'getMeetingSettings',
      '/settings/meetings',
      isMeetingSettingsPage
    );
  }

  /** Renames one side of a meeting, or both (admins only). */
  updateMeetingSettings(
    body: MeetingSettingsChange
  ): Promise<ApiResult<MeetingSettingsPage>> {
    return this.send(
      'updateMeetingSettings',
      isMeetingSettingsPage,
      this.http.patch<unknown>(this.url('/settings/meetings'), body, {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /** What the installation and the team still need before stories run; it saves nothing. */
  getSetup(): Promise<ApiResult<Setup>> {
    return this.get('getSetup', '/setup', isSetup);
  }

  /** Says the phases run on the defaults, so their Setup step is done (admins only). */
  keepPhaseDefaults(): Promise<ApiResult<Setup>> {
    return this.post(
      'keepPhaseDefaults',
      '/setup/phases/keep-defaults',
      null,
      isSetup
    );
  }

  /** The person's own Copilot token, only as its last four characters; 409 for a sign-in without a qnumber. */
  getMyCopilotToken(): Promise<ApiResult<MyCopilotToken>> {
    return this.get('getMyCopilotToken', '/me/copilot-token', isMyCopilotToken);
  }

  /** Saves the person's Copilot token, the first or a new one; a new one clears the last test. */
  putMyCopilotToken(
    body: CopilotTokenRequest
  ): Promise<ApiResult<MyCopilotToken>> {
    return this.send(
      'putMyCopilotToken',
      isMyCopilotToken,
      this.http.put<unknown>(this.url('/me/copilot-token'), body, {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /** Removes the person's Copilot token; their runs read the cluster's Secret again, if there is one. */
  deleteMyCopilotToken(): Promise<ApiResult<MyCopilotToken>> {
    return this.send(
      'deleteMyCopilotToken',
      isMyCopilotToken,
      this.http.delete<unknown>(this.url('/me/copilot-token'), {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /** Asks GitHub who the person's token is (0 AIU), kept as the last test. */
  testMyCopilotToken(): Promise<ApiResult<CopilotTokenTest>> {
    return this.post(
      'testMyCopilotToken',
      '/me/copilot-token/test',
      null,
      isCopilotTokenTest
    );
  }

  /** Who may use Ahoy: the deployment's own people and the members the team added. */
  getPeopleSettings(): Promise<ApiResult<PeoplePage>> {
    return this.get('getPeopleSettings', '/settings/people', isPeoplePage);
  }

  /** Lets someone use Ahoy with a role, or changes their role (admins only). */
  putPerson(
    qnumber: string,
    body: PersonChange
  ): Promise<ApiResult<PeoplePage>> {
    return this.send(
      'putPerson',
      isPeoplePage,
      this.http.put<unknown>(
        this.url(`/settings/people/${segment(qnumber)}`),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** Stops someone using Ahoy (admins only). */
  removePerson(qnumber: string): Promise<ApiResult<PeoplePage>> {
    return this.send(
      'removePerson',
      isPeoplePage,
      this.http.delete<unknown>(
        this.url(`/settings/people/${segment(qnumber)}`),
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** The defect watch's settings: whether it is on, its query and the priorities tried. */
  getDefectSettings(): Promise<ApiResult<DefectSettingsPage>> {
    return this.get(
      'getDefectSettings',
      '/settings/defects',
      isDefectSettingsPage
    );
  }

  /** Turns the defect watch on or off, or changes its query or priorities (admins only). */
  updateDefectSettings(
    body: DefectSettingsChange
  ): Promise<ApiResult<DefectSettingsPage>> {
    return this.send(
      'updateDefectSettings',
      isDefectSettingsPage,
      this.http.patch<unknown>(this.url('/settings/defects'), body, {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /** The team's open defects as the watch last read them, each with its triage and voyage. 0 AIU. */
  listDefects(): Promise<ApiResult<DefectList>> {
    return this.get('listDefects', '/defects', isDefectList);
  }

  /** Marks a defect as one Ahoy should never try, until someone undoes it. Writes nothing to Jira. */
  ignoreDefect(key: string, reason: string | null): Promise<ApiResult<Defect>> {
    return this.send(
      'ignoreDefect',
      isDefect,
      this.http.post<unknown>(
        this.url(`/defects/${encodeURIComponent(key)}/ignore`),
        reason === null ? {} : { reason },
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /**
   * Try to fix: starts the defect's voyage now, owned by the person, with `budgetNanoAiu` as its AIU cap, else Team
   * settings › Defects' cap per defect. The plan and the delivery still wait for a person.
   */
  startDefect(key: string, budgetNanoAiu?: number): Promise<ApiResult<Story>> {
    return this.post(
      'startDefect',
      `/defects/${segment(key)}/start`,
      budgetNanoAiu === undefined ? {} : { budgetNanoAiu },
      isStory
    );
  }

  /** Undoes a defect's Ignore. */
  unignoreDefect(key: string): Promise<ApiResult<Defect>> {
    return this.send(
      'unignoreDefect',
      isDefect,
      this.http.post<unknown>(
        this.url(`/defects/${encodeURIComponent(key)}/unignore`),
        null,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /**
   * Reproduce: queues one run that tries the defect with a browser on `environmentId`, else Team settings › Defects'
   * environment, on the person's own Copilot token. It spends AIU, up to the `reproduce` phase's cap, so the spend is
   * confirmed here. The answer (202) is the defect with its reproduction queued.
   */
  reproduceDefect(
    key: string,
    environmentId?: string
  ): Promise<ApiResult<Defect>> {
    return this.post(
      'reproduceDefect',
      `/defects/${segment(key)}/reproduce`,
      {
        confirmSpend: true,
        ...(environmentId !== undefined ? { environmentId } : {}),
      },
      isDefect
    );
  }

  /**
   * The bytes of a screenshot or a recording a reproduction kept, to show through an object URL: an `<img>` or a
   * `<video>` cannot send the token, so the page reads them here. Anything but the format the defect listed for it is
   * an invalid response; one Ahoy no longer keeps is `not_found`.
   */
  getDefectEvidence(
    key: string,
    evidence: EvidenceFileRef
  ): Promise<ApiResult<Blob>> {
    return this.evidence(
      'getDefectEvidence',
      `/defects/${segment(key)}/evidence/${segment(evidence.id)}`,
      evidence.mediaType
    );
  }

  /** The bytes of one kept file at `path` (a screenshot, a recording, a test file), which must come as `mediaType`. */
  private async evidence(
    op: string,
    path: string,
    mediaType: string,
    timeout = EVIDENCE_TIMEOUT_MS
  ): Promise<ApiResult<Blob>> {
    try {
      const response = await firstValueFrom(
        this.http.get(this.url(path), {
          observe: 'response',
          responseType: 'blob',
          timeout,
        })
      );
      const [type = ''] = (response.headers.get('Content-Type') ?? '').split(
        ';'
      );
      if (response.body === null || type.trim() !== mediaType)
        return fail(
          invalidResponse(
            op,
            `the answer is not ${mediaType} (${type.trim() || 'no type'})`
          )
        );
      return ok(new Blob([response.body], { type: mediaType }));
    } catch (thrown: unknown) {
      return fail(toApiError(op, await withTextError(thrown)));
    }
  }

  /** The environments a defect may be reproduced in, how a browser signs in to each, and the hosts allowed. 0 AIU. */
  getEnvironments(): Promise<ApiResult<EnvironmentsPage>> {
    return this.get(
      'getEnvironments',
      '/settings/environments',
      isEnvironmentsPage
    );
  }

  /** Adds an environment (admins only). The answer (201) is the environment, never its password. */
  addEnvironment(body: EnvironmentRequest): Promise<ApiResult<Environment>> {
    return this.post(
      'addEnvironment',
      '/settings/environments',
      body,
      isEnvironment
    );
  }

  /** Changes an environment, every field sent again (admins only); a password left out is kept. */
  updateEnvironment(
    environmentId: string,
    body: EnvironmentChange
  ): Promise<ApiResult<Environment>> {
    return this.send(
      'updateEnvironment',
      isEnvironment,
      this.http.put<unknown>(
        this.url(`/settings/environments/${segment(environmentId)}`),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** Removes an environment defects are not reproduced in (admins only). The answer (204) has no body. */
  deleteEnvironment(environmentId: string): Promise<ApiResult<null>> {
    return this.delete(
      'deleteEnvironment',
      `/settings/environments/${segment(environmentId)}`
    );
  }

  /** The team's test file library: its files, what it takes and its limits. Anyone allowed into Ahoy. 0 AIU. */
  getTestFiles(): Promise<ApiResult<TestFilesPage>> {
    return this.get('getTestFiles', '/settings/test-files', isTestFilesPage);
  }

  /** The bytes of a file of the library, to save as a download; anything but the type the page listed is refused. */
  getTestFile(
    file: Pick<TestFile, 'name' | 'mediaType'>
  ): Promise<ApiResult<Blob>> {
    return this.evidence(
      'getTestFile',
      `/settings/test-files/${segment(file.name)}`,
      file.mediaType,
      TEST_FILE_TIMEOUT_MS
    );
  }

  /**
   * Adds a file to the library, or replaces the one of the same name (case ignored); the body is the file itself.
   * `fictional` is the person's word that it holds only fictional or anonymised data, without which it is refused. The
   * answer is the file: 201 when added, 200 when it replaced one.
   */
  putTestFile(
    name: string,
    description: string,
    fictional: boolean,
    file: Blob
  ): Promise<ApiResult<TestFile>> {
    const params = new HttpParams()
      .set('description', description)
      .set('fictional', fictional ? 'true' : 'false');
    return this.send(
      'putTestFile',
      isTestFile,
      this.http.put<unknown>(
        this.url(`/settings/test-files/${segment(name)}`),
        file,
        {
          observe: 'response',
          params,
          timeout: TEST_FILE_TIMEOUT_MS,
          headers: new HttpHeaders({
            'Content-Type': 'application/octet-stream',
          }),
        }
      )
    );
  }

  /** Removes a file from the library; evaluations keep their own copies. The answer (204) has no body. */
  deleteTestFile(name: string): Promise<ApiResult<null>> {
    return this.delete(
      'deleteTestFile',
      `/settings/test-files/${segment(name)}`
    );
  }

  /** Sets the library's size limits (admins only), with the version read (0 for the defaults). */
  updateTestFileLimits(
    body: TestFileLimitsRequest
  ): Promise<ApiResult<TestFileLimits>> {
    return this.send(
      'updateTestFileLimits',
      isTestFileLimits,
      this.http.put<unknown>(this.url('/settings/test-file-limits'), body, {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /**
   * Test sign-in: queues a run that signs in to the environment with a browser and stops (admins only, 0 AIU). The
   * answer (202) is the environment; its outcome shows as `lastTest` once `testing` is false again.
   */
  testEnvironment(environmentId: string): Promise<ApiResult<Environment>> {
    return this.send(
      'testEnvironment',
      isEnvironment,
      this.http.post<unknown>(
        this.url(`/settings/environments/${segment(environmentId)}/test`),
        null,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** Changes how an environment receives a deploy: not at all, or as a slot with its key and check URLs (admins only). */
  setEnvironmentDeploy(
    environmentId: string,
    body: EnvironmentDeployRequest
  ): Promise<ApiResult<Environment>> {
    return this.send(
      'setEnvironmentDeploy',
      isEnvironment,
      this.http.put<unknown>(
        this.url(`/settings/environments/${segment(environmentId)}/deploy`),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** The Slots block, its defaults, whether this deployment starts workflows, and the leases that hold a slot. */
  getSlotSettings(): Promise<ApiResult<SlotSettingsPage>> {
    return this.get('getSlotSettings', '/settings/slots', isSlotSettingsPage);
  }

  /** Saves the Slots block (admins only), with the version read; a change applies to the next lease. */
  saveSlotSettings(
    body: SlotSettingsRequest
  ): Promise<ApiResult<SlotSettings>> {
    return this.send(
      'saveSlotSettings',
      isSlotSettings,
      this.http.put<unknown>(this.url('/settings/slots'), body, {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /** Each repository's branch release workflow and inputs, and whether this deployment starts workflows. */
  getBranchReleaseSettings(): Promise<ApiResult<BranchReleaseSettingsPage>> {
    return this.get(
      'getBranchReleaseSettings',
      '/settings/branch-releases',
      isBranchReleaseSettingsPage
    );
  }

  /** Gives a repository its branch release workflow and inputs (admins only). The answer (201) is the row. */
  addBranchReleaseRepository(
    body: BranchReleaseRepositoryRequest
  ): Promise<ApiResult<BranchReleaseRepository>> {
    return this.post(
      'addBranchReleaseRepository',
      '/settings/branch-releases/repositories',
      body,
      isBranchReleaseRepository
    );
  }

  /** Changes a repository's branch release workflow or replaces its inputs (admins only). */
  updateBranchReleaseRepository(
    repositoryId: string,
    body: BranchReleaseRepositoryChange
  ): Promise<ApiResult<BranchReleaseRepository>> {
    return this.send(
      'updateBranchReleaseRepository',
      isBranchReleaseRepository,
      this.http.patch<unknown>(
        this.url(
          `/settings/branch-releases/repositories/${segment(repositoryId)}`
        ),
        body,
        { observe: 'response', timeout: REQUEST_TIMEOUT_MS }
      )
    );
  }

  /** Takes a repository's branch release workflow away (admins only). The answer (204) has no body. */
  deleteBranchReleaseRepository(
    repositoryId: string
  ): Promise<ApiResult<null>> {
    return this.delete(
      'deleteBranchReleaseRepository',
      `/settings/branch-releases/repositories/${segment(repositoryId)}`
    );
  }

  /** Each phase as its runs use it now, what the deployment gives it, what an admin set, and the model catalogue. */
  getPhaseSettings(): Promise<ApiResult<PhaseSettingsPage>> {
    return this.get(
      'getPhaseSettings',
      '/settings/phases',
      isPhaseSettingsPage
    );
  }

  /**
   * Changes a phase's model, effort, AIU cap per run, timeout or wait for CI, or the model catalogue (admins only).
   * Raising any phase's cap lets each of its runs spend more AIU, so it needs `confirmSpend: true`.
   */
  updatePhaseSettings(
    body: PhaseSettingsChange
  ): Promise<ApiResult<PhaseSettingsPage>> {
    return this.send(
      'updatePhaseSettings',
      isPhaseSettingsPage,
      this.http.patch<unknown>(this.url('/settings/phases'), body, {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
    );
  }

  /** Who changed which team setting and when, newest first; `section` keeps one part of the settings. */
  listSettingsEvents(
    limit?: number,
    section?: SettingsSection
  ): Promise<ApiResult<SettingsEventPage>> {
    let params = new HttpParams();
    if (limit !== undefined) params = params.set('limit', String(limit));
    if (section !== undefined) params = params.set('section', section);
    return this.get(
      'listSettingsEvents',
      '/settings/events',
      isSettingsEventPage,
      params.keys().length > 0 ? params : undefined
    );
  }

  private url(path: string): string {
    return `${this.base}${path}`;
  }

  private get<T>(
    op: string,
    path: string,
    accept: Guard<T>,
    params?: HttpParams
  ): Promise<ApiResult<T>> {
    // Options are spread only when set: an explicit `undefined` would override the HttpClient's own.
    const request = this.http.get<unknown>(this.url(path), {
      observe: 'response',
      timeout: REQUEST_TIMEOUT_MS,
      ...(params !== undefined ? { params } : {}),
    });
    return this.send(op, accept, request);
  }

  private post<T>(
    op: string,
    path: string,
    body: unknown,
    accept: Guard<T>
  ): Promise<ApiResult<T>> {
    const request = this.http.post<unknown>(this.url(path), body, {
      observe: 'response',
      timeout: REQUEST_TIMEOUT_MS,
    });
    return this.send(op, accept, request);
  }

  private delete(op: string, path: string): Promise<ApiResult<null>> {
    const request = this.http.delete<unknown>(this.url(path), {
      observe: 'response',
      timeout: REQUEST_TIMEOUT_MS,
    });
    return this.send(op, isNoContent, request);
  }

  /** Waits for the answer and turns it, or whatever went wrong, into an `ApiResult`. Never rejects. */
  private async send<T>(
    op: string,
    accept: Guard<T>,
    request: Observable<HttpResponse<unknown>>
  ): Promise<ApiResult<T>> {
    try {
      const { body } = await firstValueFrom(request);
      if (accept(body)) return ok(body);
      return fail(
        invalidResponse(
          op,
          accept.explain(body) ?? 'the body is not what the contract says'
        )
      );
    } catch (thrown: unknown) {
      return fail(toApiError(op, thrown));
    }
  }
}

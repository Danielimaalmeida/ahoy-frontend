/**
 * `MockAhoyServer`: an in-memory, deterministic double of the Ahoy API (`openapi/ahoy-v1.yaml`) for development and tests,
 * with no API, Docker or Postgres. It is a double of the contract, not the source of truth: it checks each of its own
 * answers against the contract before giving it (a `500` naming the difference otherwise), and its conformance specs
 * check every answer against the YAML with Ajv.
 *
 * Like the real server (`apps/api/src/server.ts` of `ahoy-hosted`) it routes by the contract's `paths`, checks every
 * parameter and body against the contract's schemas (`400 validation_failed` with `errors`), reads the actor from
 * `X-Ahoy-Actor` (`AHOY_AUTH=dev`), refuses stale `expectedVersion`s with `409 stale_version` and `currentVersion`, and
 * answers with the same problem shapes. A {@link Simulator} plays the reconciler on the mock's clock.
 *
 * Plain TypeScript with no Angular, so the same code runs in the browser (`npm run start:mock`), in specs, and in Node
 * (`npm run mock:api`): never two mocks.
 */
import type {
  CreateFeedbackJiraIssueRequest,
  FeedbackJiraDraftRequest,
  UpdateFeedbackJiraDraftRequest,
  CreateFeedbackLabelRequest,
  CreateFeedbackSectionRequest,
  CreateFeedbackTopicRequest,
  AddFeedbackToMeetingRequest,
  SetFeedbackOutcomeRequest,
  UpdateFeedbackLabelRequest,
  UpdateFeedbackSectionRequest,
  UpdateFeedbackTopicRequest,
  ConversationChange,
  ConversationContextChange,
  ConversationTurnRequest,
  NewConversation,
  ProposalIssueRequest,
  ProposalTopicRequest,
  AddMeetingTopicRequest,
  AgentDiagnosisRequest,
  CancelRefinementRequest,
  CreateMeetingRequest,
  CreateMeetingSeriesRequest,
  DecisionImage,
  DecisionRequest,
  EndMeetingRequest,
  KnowledgeReviewRequest,
  ListMeetingNotesQuery,
  MeetingNoteAnswerRequest,
  MeetingNoteDoneRequest,
  MeetingNoteKind,
  MeetingNoteRequest,
  MeetingStatus,
  MemberSide,
  MeetingStoryAnswersRequest,
  MeetingStoryDraftRequest,
  MeetingTopicOrderRequest,
  MeetingJiraTargetRequest,
  ConfluencePageRequest,
  MoveMeetingTopicRequest,
  ModelChoice,
  ModelSlot,
  PhaseSettingsChange,
  PlanPanel,
  PlanPanelConfig,
  MetricsTrends,
  PlanPanelMetrics,
  ProblemCode,
  RefinementRequest,
  RefreshDesignRequest,
  RaiseRevisionCeilingRequest,
  RefreshIntakeRequest,
  FollowUpGrillRequest,
  FlowBoard,
  FlowItem,
  StartFollowUpRequest,
  ResumeStoryRequest,
  SetStoryBudgetRequest,
  SetStoryModelsRequest,
  SetStoryPlanningModeRequest,
  SetStoryImplementationModeRequest,
  StartStoryRequest,
  StopStoryRequest,
  CancelStoryRequest,
  RestartStoryRequest,
  StoryPage,
  StoryTemplate,
  RepeatMeetingRequest,
  UpdateMeetingRequest,
  UpdateMeetingSeriesRequest,
  UpdateMeetingTopicRequest,
  AnswerRequest,
  JiraBacklog,
} from '@core/api/types';
import { figmaLinksInput } from '@domain/figma-links';
import { isOver } from '@domain/status';
import { realClock, type MockClock } from './clock';
import { agentDiagnosisMarkdown } from './content';
import { DecisionImages } from './decision-images';
import { sha256BytesHex } from './sha256';
import { diagnosisOf } from './diagnosis';
import {
  FOLLOW_UP_GATE,
  FollowUpGrills,
  FollowUpImages,
  followUpToStart,
  lineageOf,
  previewFollowUp,
  raiseCeiling,
  rootOf,
} from './follow-ups';
import { planFitOf } from './plan-fit';
import {
  PANEL_METRICS_MAX_DAYS,
  panelSharesProblem,
  panelWithShares,
  planPanelMetrics,
  withoutPlans,
} from './plan-panel';
import { KEEPALIVE_MS, StreamHub } from './event-stream';
import {
  isRecord,
  jsonResponse,
  MockProblem,
  problemResponse,
  type FieldError,
  type MockRequest,
  type MockResponse,
} from './http';
import { ConversationDesk } from './conversations';
import { FeedbackDesk } from './feedback';
import { KnowledgeDesk } from './knowledge';
import { MeetingDesk } from './meetings';
import { RefinementDesk } from './refinements';
import { SchemaChecker, unstorableText } from './schema';
import { seedVoyages } from './seeds';
import { LIVE_TIMING, Simulator, type SimulationTiming } from './simulator';
import {
  artifactFile,
  DEFAULT_CONTROL_SHA,
  DESIGN_INDEX_FILE,
  DESIGN_LINKS_FILE,
  eventDto,
  PHASE_TABLE,
  PLAN_FILE,
  SLOTS,
  UI_AGENTS,
  Voyage,
} from './voyage';
import { World } from './world';
import listModels from '@testing/fixtures/listModels.json';
import getPhaseSettings from '@testing/fixtures/getPhaseSettings.json';
import getMetrics from '@testing/fixtures/getMetrics.json';
import getMetricsTrends from '@testing/fixtures/getMetricsTrends.json';
import getSetup from '@testing/fixtures/getSetup.json';

const jiraBacklog: JiraBacklog = {
  items: [
    {
      key: 'PROJ-145',
      issueType: 'Story',
      summary: 'Show the VAT number on exported invoices',
      status: 'Open',
      priority: 'High',
      updatedAt: '2026-10-06T08:00:00.000Z',
      sprint: null,
      readiness: { verdict: 'ready', reasons: [] },
    },
    {
      key: 'PROJ-146',
      issueType: 'Bug',
      summary: 'Keep the voyage timeline readable on narrow screens',
      status: 'In Progress',
      priority: 'Medium',
      updatedAt: '2026-10-05T15:30:00.000Z',
      sprint: { id: 12, name: 'Sprint 12', state: 'active' },
      readiness: {
        verdict: 'missing',
        reasons: [
          {
            code: 'no_acceptance_criteria',
            message: 'The description has no acceptance criteria section.',
          },
        ],
      },
    },
    {
      key: 'PROJ-147',
      issueType: 'Task',
      summary: 'Document the Ahoy event stream reconnect behaviour',
      status: 'Open',
      priority: null,
      updatedAt: '2026-10-04T11:15:00.000Z',
      sprint: { id: 13, name: 'Sprint 13', state: 'future' },
      readiness: {
        verdict: 'attention',
        reasons: [
          {
            code: 'spike',
            message:
              'It reads as a spike or investigation; the harness delivers code, not findings.',
          },
        ],
      },
    },
  ],
  total: 3,
};

/** What a {@link MockAhoyServer} is made with. */
export interface MockServerOptions {
  /** The contract document (the parsed `openapi/ahoy-v1.yaml`, as in `src/testing/fixtures/openapi.json`). */
  readonly contract: unknown;
  /** The clock of the simulation; the real one by default. Specs pass a `ManualClock`. */
  readonly clock?: MockClock;
  /** How fast the simulated reconciler moves. */
  readonly timing?: SimulationTiming;
  /** Whether to load the eight voyages of the wireframes (default true). */
  readonly seed?: boolean;
  /** The instant the seeded history leads up to (default: the clock's now). */
  readonly seedAt?: number;
  /** How long an idle event stream waits before a `: keepalive` (default 15 s, as the real API). */
  readonly keepaliveMs?: number;
}

/** The interruptors of the mock (plan, lane 2D): set them to rehearse failures. */
export interface MockSwitches {
  /** Delay of every answer, applied by the adapters. */
  latencyMs: number;
  /** The next API request answers this HTTP status (a problem; 502 and 504 a gateway's HTML page). One-shot. */
  failNext: number | null;
  /** The next command (a POST that passed validation) answers 409 with this code. One-shot. */
  conflictNext: ProblemCode | null;
}

/** The codes `conflictNext` accepts. */
export const CONFLICT_CODES: readonly ProblemCode[] = [
  'stale_version',
  'decision_already_recorded',
  'already_answered',
  'invalid_state',
  'story_exists',
  'revision_ceiling_reached',
  'legacy_story',
];

interface Param {
  readonly name: string;
  readonly in: string;
  readonly required: boolean;
  readonly schema: unknown;
}

interface Route {
  readonly method: string;
  readonly template: string;
  readonly pattern: RegExp;
  readonly names: readonly string[];
  readonly operationId: string;
  readonly params: readonly Param[];
  readonly body: unknown;
  /** The JSON body may be left out (`requestBody.required: false`), as the API allows. */
  readonly optionalBody: boolean;
  /** The media types of a body that is bytes (an image upload), or undefined when the body is JSON or none. */
  readonly bytesBody: readonly string[] | undefined;
  /** The operation's `responses`, by status (`"200"`, `"409"`, `default`). */
  readonly responses: Readonly<Record<string, unknown>>;
  readonly anonymous: boolean;
}

/** A request after routing and validation. */
interface Call {
  readonly actor: string;
  readonly path: Readonly<Record<string, string>>;
  readonly query: Readonly<Record<string, string | number>>;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: unknown;
}

const BASE = '/api/v1';

/** The operations the mock does not simulate (phase 7). They answer `500 internal_error`, which any operation may. */
const NOT_SIMULATED = new Set([
  'amendAnchors',
  'resolveReview',
  'decideWorkPackage',
  'reopenWork',
  'unblockStory',
]);

/** The in-memory Ahoy API. */
export class MockAhoyServer {
  /** The interruptors; adapters read `latencyMs`, the server consumes the one-shots. */
  readonly switches: MockSwitches = {
    latencyMs: 0,
    failNext: null,
    conflictNext: null,
  };
  readonly clock: MockClock;
  private readonly checker: SchemaChecker;
  private readonly routes: readonly Route[];
  private readonly options: MockServerOptions;
  private world: World;
  private simulator: Simulator;
  private refinements: RefinementDesk;
  private agentDiagnoses: RefinementDesk;
  private knowledgeReviews: KnowledgeDesk;
  private meetings: MeetingDesk;
  private followUpImages: FollowUpImages;
  private decisionImages: DecisionImages;
  private followUpGrills: FollowUpGrills;
  private feedback: FeedbackDesk;
  private conversations: ConversationDesk;
  /** Team settings › Meetings: the names of the two sides, as saved. */
  private meetingLabels = { usLabel: 'Us', themLabel: 'Stakeholders' };
  private meetingLabelsVersion: number | null = null;
  /** The Product settings' version; null until saved. */
  private productVersion: number | null = null;
  /** The signed-in person's name, side, and admin role (Team settings › People). */
  private me: {
    readonly name: string | null;
    readonly side: MemberSide;
    readonly admin: boolean;
  } = {
    name: null,
    side: 'us',
    admin: true,
  };
  /**
   * Team settings › Phases, as far as the mock simulates them: the plan panel an admin saved (null: the built-in one)
   * and the settings' version. Null until the first change; the page is then `getPhaseSettings.json`.
   */
  private phasePanel: {
    readonly panel: PlanPanelConfig | null;
    readonly version: number;
    readonly actor: string;
    readonly at: string;
  } | null = null;

  constructor(options: MockServerOptions) {
    if (!isRecord(options.contract) || !isRecord(options.contract['paths']))
      throw new Error(
        'MockAhoyServer needs the contract document (src/testing/fixtures/openapi.json)'
      );
    this.options = options;
    this.clock = options.clock ?? realClock;
    this.checker = new SchemaChecker(options.contract);
    this.routes = buildRoutes(options.contract, this.checker);
    this.world = new World(
      this.clock,
      new StreamHub(this.clock, options.keepaliveMs ?? KEEPALIVE_MS)
    );
    this.simulator = new Simulator(this.world, options.timing ?? LIVE_TIMING);
    this.refinements = new RefinementDesk(
      this.clock,
      options.timing ?? LIVE_TIMING
    );
    this.agentDiagnoses = this.newAgentDiagnoses();
    this.knowledgeReviews = new KnowledgeDesk(
      this.clock,
      options.timing ?? LIVE_TIMING
    );
    this.meetings = new MeetingDesk(this.clock);
    this.followUpImages = new FollowUpImages(() => this.world.nowIso());
    this.decisionImages = new DecisionImages(() => this.world.nowIso());
    this.followUpGrills = new FollowUpGrills(this.clock);
    this.feedback = this.newFeedback();
    this.conversations = this.newConversations();
    this.load();
  }

  /** The state of the mock, for specs that look inside. */
  get state(): World {
    return this.world;
  }

  /** The reconciler of the mock, for specs that look inside. */
  get reconciler(): Simulator {
    return this.simulator;
  }

  /** The agent diagnoses of halted stories, for specs that look inside. */
  get agentDiagnosisDesk(): RefinementDesk {
    return this.agentDiagnoses;
  }

  /** The knowledge reviews of done and halted stories, for specs that look inside. */
  get knowledgeDesk(): KnowledgeDesk {
    return this.knowledgeReviews;
  }

  /** The meetings with stakeholders, for specs that look inside. */
  get meetingDesk(): MeetingDesk {
    return this.meetings;
  }

  /** The Product page's conversations, for specs that look inside. */
  get conversationDesk(): ConversationDesk {
    return this.conversations;
  }

  /** The Product page's stakeholder feedback board, for specs that look inside. */
  get feedbackDesk(): FeedbackDesk {
    return this.feedback;
  }

  /** A desk for stakeholder feedback, wired to add topics onto this world's meetings. */
  private newFeedback(): FeedbackDesk {
    return new FeedbackDesk(
      this.clock,
      (actor, meetingId, title, note) => {
        const topic = this.meetings.addTopic(actor, meetingId, {
          title,
          raisedBy: 'them',
        });
        this.meetings.addNote(actor, topic.id, { text: note });
        const meeting = this.meetings.get(meetingId);
        return {
          topicId: topic.id,
          meetingTitle: meeting.title,
          meetingStartsAt: meeting.startsAt,
        };
      },
      (viewer, topicId) => this.conversations.feedbackLinks(viewer, topicId)
    );
  }

  /** A desk for the conversations of this world, which pins the open topics of its meetings and feedback items. */
  private newConversations(): ConversationDesk {
    return new ConversationDesk(
      this.clock,
      (id) => this.meetings.openTopicTitle(id),
      (actor, meetingId, title, note) => {
        const topic = this.meetings.addTopic(actor, meetingId, {
          title,
          raisedBy: 'us',
        });
        this.meetings.addNote(actor, topic.id, { text: note });
        return {
          topicId: topic.id,
          meetingTitle: this.meetings.get(meetingId).title,
        };
      },
      (id) => this.feedback.topicTitle(id),
      (id) => this.feedback.sectionName(id)
    );
  }

  /** The refinements of backlog items, for specs that look inside. */
  get refinementDesk(): RefinementDesk {
    return this.refinements;
  }

  /** A desk for the agent diagnoses of this world's stories, which reads their halt reasons as they are. */
  private newAgentDiagnoses(): RefinementDesk {
    return new RefinementDesk(
      this.clock,
      this.options.timing ?? LIVE_TIMING,
      'diagnosis',
      (r) =>
        agentDiagnosisMarkdown(
          r.key,
          this.world.voyages.get(r.key)?.story.haltReason ?? null,
          r.notes
        )
    );
  }

  /** Throws away every change: the seeds again (or nothing), the switches cleared, open streams ended. */
  reset(): void {
    this.simulator.stopAll();
    this.refinements.stopAll();
    this.agentDiagnoses.stopAll();
    this.knowledgeReviews.stopAll();
    this.world.hub.closeAll();
    this.world = new World(
      this.clock,
      new StreamHub(this.clock, this.options.keepaliveMs ?? KEEPALIVE_MS)
    );
    this.simulator = new Simulator(
      this.world,
      this.options.timing ?? LIVE_TIMING
    );
    this.refinements = new RefinementDesk(
      this.clock,
      this.options.timing ?? LIVE_TIMING
    );
    this.agentDiagnoses = this.newAgentDiagnoses();
    this.knowledgeReviews = new KnowledgeDesk(
      this.clock,
      this.options.timing ?? LIVE_TIMING
    );
    this.conversations.stopAll();
    this.followUpGrills.stopAll();
    this.meetings = new MeetingDesk(this.clock);
    this.followUpImages = new FollowUpImages(() => this.world.nowIso());
    this.decisionImages = new DecisionImages(() => this.world.nowIso());
    this.followUpGrills = new FollowUpGrills(this.clock);
    this.feedback = this.newFeedback();
    this.conversations = this.newConversations();
    this.productVersion = null;
    this.phasePanel = null;
    Object.assign(this.switches, {
      latencyMs: 0,
      failNext: null,
      conflictNext: null,
    });
    this.load();
  }

  /** Stops the simulation and ends every open stream. */
  close(): void {
    this.simulator.stopAll();
    this.refinements.stopAll();
    this.agentDiagnoses.stopAll();
    this.knowledgeReviews.stopAll();
    this.conversations.stopAll();
    this.world.hub.closeAll();
  }

  /**
   * Breaks every open stream (the `dropStream` switch): event streams reconnect with `Last-Event-ID`, the Product page
   * reads its conversation again and polls.
   */
  dropStreams(): number {
    return this.world.hub.dropAll() + this.conversations.dropStreams();
  }

  /**
   * Answers one request. Never throws: everything that goes wrong is an answer, as over HTTP. Every answer of a routed
   * operation is checked against what the contract declares for it (status, media type, JSON schema); one that breaks the
   * contract becomes a `500 internal_error` naming each difference, so the mock never hands the app an answer the real API
   * could not give. The `failNext` answers are exempt: they rehearse failures on purpose.
   */
  handle(request: MockRequest): MockResponse {
    const failure = this.takeFailNext(request);
    if (failure) return failure;
    let route: Route | null = null;
    let response: MockResponse;
    try {
      route = this.match(request);
      response = this.answer(route, request);
    } catch (error: unknown) {
      response = toProblem(error);
    }
    if (route === null) return response;
    try {
      return this.conform(route, response);
    } catch (error: unknown) {
      return toProblem(error);
    }
  }

  private load(): void {
    if (this.options.seed === false) return;
    seedVoyages(
      this.world,
      this.simulator,
      this.options.seedAt ?? this.clock.now()
    );
    const seedAt = this.options.seedAt ?? this.clock.now();
    this.meetings.seed(seedAt);
    this.conversations.seed(seedAt);
    const firstConv = this.conversations.list('sam@example.com')[0];
    const firstMeeting =
      this.meetings.list('planned')[0] ?? this.meetings.list()[0];
    const firstMeetingDetail =
      firstMeeting === undefined
        ? undefined
        : this.meetings.get(firstMeeting.id);
    const { pinnedTopicId } = this.feedback.seed(seedAt, {
      meetingId: firstMeetingDetail?.id,
      meetingTitle: firstMeetingDetail?.title,
      meetingStartsAt: firstMeetingDetail?.startsAt,
      meetingTopicId: firstMeetingDetail?.topics[0]?.id,
    });
    if (firstConv !== undefined)
      this.conversations.pinFeedbackTopicForSeed(firstConv.id, pinnedTopicId);
  }

  private takeFailNext(request: MockRequest): MockResponse | null {
    const status = this.switches.failNext;
    if (status === null) return null;
    this.switches.failNext = null;
    if (status === 502 || status === 504) {
      const text = `<html><body><h1>${status} ${status === 502 ? 'Bad Gateway' : 'Gateway Timeout'}</h1></body></html>`;
      return {
        kind: 'text',
        status,
        headers: { 'Content-Type': 'text/html' },
        body: text,
      };
    }
    const code = FAIL_CODES[status] ?? 'unavailable';
    const detail = `The mock was told to fail this request (failNext=${status})`;
    if (code === 'stale_version')
      return problemResponse(
        new MockProblem(code, detail, this.currentVersionOf(request))
      );
    return problemResponse(new MockProblem(code, detail));
  }

  /** The `currentVersion` a `409 stale_version` carries: the version of the story the path names, else 1. */
  private currentVersionOf(request: MockRequest): {
    readonly currentVersion: number;
  } {
    const segment = /^\/stories\/([^/]+)/.exec(request.path)?.[1];
    const voyage =
      segment === undefined
        ? undefined
        : this.world.voyages.get(safeDecode(segment));
    return { currentVersion: voyage ? voyage.story.version : 1 };
  }

  /** The operation the method and path name: `404 not_found` for no route, `400 bad_request` with `Allow` for a method. */
  private match(request: MockRequest): Route {
    const path = request.path;
    const candidates = this.routes.filter((r) => r.pattern.test(path));
    if (candidates.length === 0)
      throw new MockProblem('not_found', `No route for ${BASE}${path}`);
    const route = candidates.find(
      (r) => r.method === request.method.toUpperCase()
    );
    if (!route)
      throw new MockProblem(
        'bad_request',
        `${request.method} is not allowed on ${BASE}${path}`,
        {
          headers: { Allow: candidates.map((r) => r.method).join(', ') },
        }
      );
    return route;
  }

  private answer(route: Route, request: MockRequest): MockResponse {
    let actor = '';
    if (!route.anonymous) {
      actor = (request.headers['x-ahoy-actor'] ?? '').trim();
      if (actor === '' || actor.length > 200)
        throw new MockProblem('unauthenticated', 'X-Ahoy-Actor is required');
    }

    const call = this.validate(route, request, actor);
    if (route.method === 'POST') this.takeConflictNext(call);
    if (NOT_SIMULATED.has(route.operationId))
      throw new MockProblem(
        'internal_error',
        `The mock backend does not simulate ${route.operationId}`
      );
    return this.dispatch(route.operationId, call);
  }

  /** The answer if the contract allows it for `route`, else a `500 internal_error` that names every difference. */
  private conform(route: Route, response: MockResponse): MockResponse {
    const differences = this.differences(route, response);
    if (differences.length === 0) return response;
    return problemResponse(
      new MockProblem(
        'internal_error',
        `The mock's ${response.status} answer to ${route.operationId} breaks the contract: ${differences.join('; ')}`
      )
    );
  }

  /** How an answer differs from what the contract declares for the operation (any operation may answer 500). */
  private differences(route: Route, response: MockResponse): string[] {
    const declared =
      route.responses[String(response.status)] ?? route.responses['default'];
    if (declared === undefined && response.status !== 500)
      return [`status ${response.status} is not declared`];
    if (response.kind !== 'json') return [];
    const mediaType =
      (response.headers['Content-Type'] ?? '').split(';')[0]?.trim() ?? '';
    let schema: unknown = PROBLEM_SCHEMA;
    if (declared !== undefined) {
      const resolved = this.checker.resolve(declared);
      const content =
        isRecord(resolved) && isRecord(resolved['content'])
          ? resolved['content']
          : {};
      const media = content[mediaType];
      if (!isRecord(media))
        return [
          `${mediaType || 'no media type'} is not declared for status ${response.status}`,
        ];
      schema = media['schema'];
    }
    return this.checker
      .check(schema, response.body, 'response')
      .map((e) => `${e.path} ${e.message}`);
  }

  /** Checks the path, query, header and body against the contract, as the real API does before any handler. */
  private validate(route: Route, request: MockRequest, actor: string): Call {
    const match = route.pattern.exec(request.path);
    const path: Record<string, string> = {};
    route.names.forEach((name, i) => {
      path[name] = safeDecode(match?.[i + 1] ?? '');
    });
    const errors: FieldError[] = [];
    const query: Record<string, string | number> = {};
    const known = new Set<string>();
    for (const param of route.params) {
      let raw: string | undefined;
      if (param.in === 'path') raw = path[param.name];
      else if (param.in === 'query') {
        known.add(param.name);
        const all = request.query.getAll(param.name);
        if (all.length > 1)
          errors.push({
            path: `query.${param.name}`,
            message: 'must be given once',
          });
        raw = all[0];
      } else raw = request.headers[param.name.toLowerCase()];
      if (raw === undefined) {
        if (param.required)
          errors.push({
            path: `${param.in}.${param.name}`,
            message: 'is required',
          });
        continue;
      }
      const schema = this.checker.resolve(param.schema);
      const integer = isRecord(schema) && schema['type'] === 'integer';
      const value: string | number =
        integer && /^(0|[1-9][0-9]{0,15})$/.test(raw) ? Number(raw) : raw;
      errors.push(
        ...this.checker.check(param.schema, value, `${param.in}.${param.name}`)
      );
      if (param.in === 'query') query[param.name] = value;
    }
    for (const name of new Set(request.query.keys()))
      if (!known.has(name))
        errors.push({
          path: `query.${name}`,
          message: 'is not a parameter of this operation',
        });
    if (route.bytesBody !== undefined) {
      const type = (request.headers['content-type'] ?? '')
        .split(';')[0]!
        .trim()
        .toLowerCase();
      if (!route.bytesBody.includes(type))
        errors.push({
          path: 'header.content-type',
          message: `must be one of ${route.bytesBody.join(', ')}`,
        });
      else if (
        !(request.body instanceof Uint8Array) ||
        request.body.length === 0
      )
        errors.push({ path: 'body', message: 'is required' });
    }
    if (route.body !== undefined) {
      if (request.bodyIsInvalidJson)
        throw new MockProblem('bad_request', 'Request body is not valid JSON');
      if (request.body === undefined) {
        if (!route.optionalBody)
          errors.push({ path: 'body', message: 'is required' });
      } else {
        const bodyErrors = this.checker.check(route.body, request.body, 'body');
        errors.push(...bodyErrors);
        const unstorable =
          bodyErrors.length === 0 ? unstorableText(request.body) : null;
        if (unstorable)
          errors.push({
            path: 'body',
            message: `${unstorable}, which Postgres cannot store`,
          });
      }
    }
    if (errors.length > 0)
      throw new MockProblem(
        'validation_failed',
        'The request does not match the API contract',
        { errors }
      );
    return { actor, path, query, headers: request.headers, body: request.body };
  }

  private takeConflictNext(call: Call): void {
    const code = this.switches.conflictNext;
    if (code === null) return;
    this.switches.conflictNext = null;
    const key = call.path['key'];
    const voyage = key === undefined ? undefined : this.world.voyages.get(key);
    const detail = `The mock was told to answer this command with ${code} (conflictNext)`;
    if (code === 'stale_version')
      throw new MockProblem(code, detail, {
        currentVersion: voyage ? voyage.story.version : 1,
      });
    throw new MockProblem(code, detail);
  }

  private dispatch(operationId: string, call: Call): MockResponse {
    switch (operationId) {
      case 'getHealth':
        return jsonResponse(200, { status: 'ok', database: 'ok' });
      case 'listModels': {
        const saved = this.phasePanel;
        if (saved === null) return jsonResponse(200, listModels);
        const builtIn = saved.panel === null;
        return jsonResponse(200, {
          ...listModels,
          planPanel: {
            ...(saved.panel ?? getPhaseSettings.planPanel.builtIn),
            source: builtIn ? 'built_in' : 'settings',
          },
        });
      }
      case 'getPhaseSettings':
        return jsonResponse(200, this.phaseSettingsPage(), {
          'Cache-Control': 'no-store',
        });
      case 'updatePhaseSettings':
        return jsonResponse(200, this.updatePhaseSettings(call));
      case 'listJiraBacklog':
        return jsonResponse(200, jiraBacklog);
      case 'listStories':
        return this.listStories(call);
      case 'getFlow':
        return this.getFlow(call);
      case 'startStory':
        return this.startStory(call);
      case 'getStory':
        return jsonResponse(200, this.voyage(call).storyDto());
      case 'stopStory':
        return this.stopStory(call);
      case 'cancelStory':
        return this.cancelStory(call);
      case 'restartStory':
        return this.restartStory(call);
      case 'resumeStory':
        return this.resumeStory(call);
      case 'refreshIntake':
        return this.refreshIntake(call);
      case 'refreshDesign':
        return this.refreshDesign(call);
      case 'previewFollowUp':
        return jsonResponse(
          200,
          previewFollowUp(this.world, this.voyage(call), call.query)
        );
      case 'startFollowUp':
        return this.startFollowUp(call);
      case 'addFollowUpImage':
        return jsonResponse(
          201,
          this.followUpImages.add(
            call.actor,
            this.voyage(call),
            call.body as Uint8Array // validated
          )
        );
      case 'getFollowUpImage':
        return this.followUpImage(call);
      case 'deleteFollowUpImage':
        this.followUpImages.remove(call.actor, call.path['imageId'] ?? '');
        return { kind: 'empty', status: 204, headers: {} };
      case 'addDecisionImage':
        return jsonResponse(
          201,
          this.decisionImages.add(
            call.actor,
            this.voyage(call),
            call.body as Uint8Array // validated
          )
        );
      case 'getDecisionImage': {
        // As the API does, its ETag is the SHA-256 of the bytes.
        const image = this.decisionImages.read(call.path['imageId'] ?? '');
        return this.imageResponse(call, image, sha256BytesHex(image.bytes));
      }
      case 'deleteDecisionImage':
        this.decisionImages.remove(call.actor, call.path['imageId'] ?? '');
        return { kind: 'empty', status: 204, headers: {} };
      case 'requestFollowUpGrill':
        return jsonResponse(
          202,
          this.followUpGrills.request(
            call.actor,
            this.voyage(call),
            call.body as FollowUpGrillRequest // validated
          )
        );
      case 'getFollowUpGrill':
        return jsonResponse(
          200,
          this.followUpGrills.get(call.path['grillId'] ?? '')
        );
      case 'discardFollowUpGrill':
        this.followUpGrills.discard(call.path['grillId'] ?? '');
        return { kind: 'empty', status: 204, headers: {} };
      case 'getStoryLineage':
        return jsonResponse(200, lineageOf(this.world, this.voyage(call)));
      case 'raiseRevisionCeiling':
        return this.raiseRevisionCeiling(call);
      case 'listRefinements':
        return jsonResponse(200, { items: this.refinements.latest() });
      case 'getRefinements': {
        const key = call.path['key'] ?? '';
        return jsonResponse(200, { key, items: this.refinements.of(key) });
      }
      case 'requestRefinement': {
        const body = call.body as RefinementRequest; // validated
        return jsonResponse(
          202,
          this.refinements.request(call.path['key'] ?? '', call.actor, body)
        );
      }
      case 'listAgentDiagnoses': {
        const key = this.voyage(call).story.key;
        return jsonResponse(200, { key, items: this.agentDiagnoses.of(key) });
      }
      case 'requestAgentDiagnosis': {
        const voyage = this.voyage(call);
        if (voyage.story.status !== 'halted')
          throw new MockProblem(
            'invalid_state',
            `Story ${voyage.story.key} is ${voyage.story.status}, not halted: there is nothing to diagnose`
          );
        const body = call.body as AgentDiagnosisRequest; // validated
        return jsonResponse(
          202,
          this.agentDiagnoses.request(voyage.story.key, call.actor, body)
        );
      }
      case 'cancelAgentDiagnosis': {
        const body = call.body as CancelRefinementRequest; // validated
        return jsonResponse(
          202,
          this.agentDiagnoses.cancel(
            this.voyage(call).story.key,
            call.actor,
            body.reason
          )
        );
      }
      case 'getStoryPrComments':
        // The mock has no pull requests: nothing counted, nothing ruled.
        return jsonResponse(200, {
          key: this.voyage(call).story.key,
          count: null,
          rulings: [],
        });
      case 'assessComments':
        this.voyage(call);
        throw new MockProblem(
          'invalid_state',
          'The mock backend has no pull request comments to assess'
        );
      case 'listKnowledgeReviews': {
        const key = this.voyage(call).story.key;
        return jsonResponse(200, {
          key,
          items: this.knowledgeReviews.of(key),
        });
      }
      case 'requestKnowledgeReview': {
        const { story } = this.voyage(call);
        const done = story.status === 'terminal' && story.phase === 'done';
        if (!done && story.status !== 'halted')
          throw new MockProblem(
            'invalid_state',
            `Story ${story.key} is ${story.status} in ${story.phase}: only a done or halted story has a knowledge review`
          );
        const body = call.body as KnowledgeReviewRequest; // validated
        return jsonResponse(
          202,
          this.knowledgeReviews.request(story.key, call.actor, body, done)
        );
      }
      case 'cancelKnowledgeReview': {
        const body = call.body as CancelRefinementRequest; // validated
        return jsonResponse(
          202,
          this.knowledgeReviews.cancel(
            this.voyage(call).story.key,
            call.actor,
            body.reason
          )
        );
      }
      case 'cancelRefinement': {
        const body = call.body as CancelRefinementRequest; // validated
        return jsonResponse(
          202,
          this.refinements.cancel(
            call.path['key'] ?? '',
            call.actor,
            body.reason
          )
        );
      }
      case 'setStoryBudget':
        return this.setStoryBudget(call);
      case 'getStoryModels':
        return jsonResponse(
          200,
          this.relational(this.voyage(call)).modelPlan()
        );
      case 'setStoryModels':
        return this.setStoryModels(call);
      case 'setStoryPlanningMode':
        return this.setStoryPlanningMode(call);
      case 'setStoryImplementationMode':
        return this.setStoryImplementationMode(call);
      case 'listStoryPlanPanels':
        return jsonResponse(200, {
          items: this.voyage(call).panels.map(withoutPlans).reverse(),
        });
      case 'getRunPlanPanel':
        return jsonResponse(200, this.runPlanPanel(call));
      case 'listStoryRuns':
        return jsonResponse(200, { items: this.voyage(call).runDtos() });
      case 'getRun': {
        const runId = call.path['runId'] ?? '';
        const run = this.world.findRun(runId);
        if (!run)
          throw new MockProblem('not_found', `Run ${runId} does not exist`);
        return jsonResponse(200, run);
      }
      case 'listQuestions':
        return jsonResponse(200, { items: this.voyage(call).questions });
      case 'answerQuestion':
        return this.answerQuestion(call);
      case 'listGateRecords':
        return jsonResponse(200, { items: this.voyage(call).gates });
      case 'decideHumanGate':
        return this.decide(call);
      case 'getStoryPlanFit': {
        const voyage = this.voyage(call);
        return jsonResponse(200, {
          key: voyage.story.key,
          phase: voyage.story.phase,
          fit: planFitOf(voyage.plan),
        });
      }
      case 'getStoryDiagnosis': {
        const voyage = this.voyage(call);
        const halted = this.world.events
          .filter(
            (e) => e.storyKey === voyage.story.key && e.type === 'story.halted'
          )
          .at(-1);
        return jsonResponse(200, diagnosisOf(voyage, halted));
      }
      case 'getStoryState': {
        const voyage = this.relational(this.voyage(call));
        return jsonResponse(200, {
          key: voyage.story.key,
          version: voyage.story.version,
          state: voyage.stateDocument(),
        });
      }
      case 'listArtifacts': {
        const voyage = this.voyage(call);
        return jsonResponse(200, {
          revision: voyage.current?.number ?? 0,
          items: voyage.artifactDtos(),
        });
      }
      case 'getArtifactContent':
        return this.artifactContent(call);
      case 'listStoryEvents':
        return this.listStoryEvents(call);
      case 'streamEvents':
        return this.streamEvents(call);
      case 'getMe':
        return jsonResponse(
          200,
          { actor: call.actor, ...this.me },
          { 'Cache-Control': 'no-store' }
        );
      case 'getProductSettings':
        return jsonResponse(200, this.productSettingsPage(), {
          'Cache-Control': 'no-store',
        });
      case 'updateProductSettings': {
        const body = call.body as {
          jiraProject?: string | null;
          confluenceSpaces?: string[];
          repositories?: string[];
        }; // validated
        const was = this.conversations.productDefaults;
        this.conversations.productDefaults = {
          jiraProject:
            body.jiraProject !== undefined
              ? (body.jiraProject?.trim().toUpperCase() ?? null)
              : was.jiraProject,
          confluenceSpaces: body.confluenceSpaces ?? was.confluenceSpaces,
          repositories: body.repositories ?? was.repositories,
        };
        this.productVersion = (this.productVersion ?? 0) + 1;
        return jsonResponse(200, this.productSettingsPage());
      }
      case 'getMeetingSettings':
        return jsonResponse(200, this.meetingSettingsPage(), {
          'Cache-Control': 'no-store',
        });
      case 'updateMeetingSettings': {
        const body = call.body as { usLabel?: string; themLabel?: string }; // validated
        this.meetingLabels = {
          usLabel: body.usLabel?.trim() ?? this.meetingLabels.usLabel,
          themLabel: body.themLabel?.trim() ?? this.meetingLabels.themLabel,
        };
        this.meetingLabelsVersion = (this.meetingLabelsVersion ?? 0) + 1;
        return jsonResponse(200, this.meetingSettingsPage());
      }
      case 'listMeetings': {
        const status = call.query['status'] as MeetingStatus | undefined; // validated
        return jsonResponse(200, { items: this.meetings.list(status) });
      }
      case 'createMeeting':
        return jsonResponse(
          201,
          this.meetings.create(call.actor, call.body as CreateMeetingRequest) // validated
        );
      case 'getMeeting':
        return jsonResponse(
          200,
          this.meetings.get(call.path['meetingId'] ?? '')
        );
      case 'repeatMeeting':
        return jsonResponse(
          200,
          this.meetings.repeat(
            call.actor,
            call.path['meetingId'] ?? '',
            call.body as RepeatMeetingRequest // validated
          )
        );
      case 'updateMeeting':
        return jsonResponse(
          200,
          this.meetings.update(
            call.actor,
            call.path['meetingId'] ?? '',
            call.body as UpdateMeetingRequest // validated
          )
        );
      case 'startMeeting':
        return jsonResponse(
          200,
          this.meetings.start(call.actor, call.path['meetingId'] ?? '')
        );
      case 'endMeeting':
        return jsonResponse(
          200,
          this.meetings.end(
            call.actor,
            call.path['meetingId'] ?? '',
            (call.body as EndMeetingRequest).carryOver, // validated
            (call.body as EndMeetingRequest).carryOverTo
          )
        );
      case 'cancelMeeting':
        return jsonResponse(
          200,
          this.meetings.cancel(
            call.actor,
            call.path['meetingId'] ?? '',
            (call.body as EndMeetingRequest).carryOver, // validated
            (call.body as EndMeetingRequest).carryOverTo
          )
        );
      case 'setMeetingJiraTarget':
        return jsonResponse(
          200,
          this.meetings.setJiraTarget(
            call.actor,
            call.path['meetingId'] ?? '',
            call.body as MeetingJiraTargetRequest // validated
          )
        );
      case 'createMeetingConfluencePage':
        return jsonResponse(
          201,
          this.meetings.createConfluencePage(
            call.actor,
            call.path['meetingId'] ?? '',
            call.body as ConfluencePageRequest // validated
          )
        );
      case 'searchConfluencePages':
        return jsonResponse(
          200,
          this.meetings.searchConfluencePages(String(call.query['q'] ?? '')) // validated
        );
      case 'searchMeetings':
        return jsonResponse(
          200,
          this.meetings.search(String(call.query['q'] ?? '')) // validated
        );
      case 'addMeetingTopic':
        return jsonResponse(
          201,
          this.meetings.addTopic(
            call.actor,
            call.path['meetingId'] ?? '',
            call.body as AddMeetingTopicRequest // validated
          )
        );
      case 'setMeetingTopicOrder':
        return jsonResponse(
          200,
          this.meetings.order(
            call.actor,
            call.path['meetingId'] ?? '',
            (call.body as MeetingTopicOrderRequest).topicIds // validated
          )
        );
      case 'updateMeetingTopic':
        return jsonResponse(
          200,
          this.meetings.updateTopic(
            call.actor,
            call.path['topicId'] ?? '',
            call.body as UpdateMeetingTopicRequest // validated
          )
        );
      case 'deleteMeetingTopic':
        this.meetings.deleteTopic(call.path['topicId'] ?? '');
        return { kind: 'empty', status: 204, headers: {} };
      case 'moveMeetingTopic':
        return jsonResponse(
          200,
          this.meetings.move(
            call.actor,
            call.path['topicId'] ?? '',
            (call.body ?? {}) as MoveMeetingTopicRequest // validated
          )
        );
      case 'addMeetingNote':
        return jsonResponse(
          201,
          this.meetings.addNote(
            call.actor,
            call.path['topicId'] ?? '',
            call.body as MeetingNoteRequest // validated
          )
        );
      case 'updateMeetingNote':
        return jsonResponse(
          200,
          this.meetings.updateNote(
            call.actor,
            call.path['noteId'] ?? '',
            call.body as MeetingNoteRequest // validated
          )
        );
      case 'addMeetingNoteAnswer':
        return jsonResponse(
          201,
          this.meetings.answer(
            call.actor,
            call.path['noteId'] ?? '',
            (call.body as MeetingNoteAnswerRequest).text // validated
          )
        );
      case 'setMeetingNoteDone':
        return jsonResponse(
          200,
          this.meetings.setNoteDone(
            call.actor,
            call.path['noteId'] ?? '',
            (call.body as MeetingNoteDoneRequest).done // validated
          )
        );
      case 'listMeetingNotes':
        return jsonResponse(200, {
          items: this.meetings.listNotes(notesQuery(call.query)),
        });
      case 'addMeetingNoteImage':
        return jsonResponse(
          201,
          this.meetings.addNoteImage(
            call.actor,
            call.path['noteId'] ?? '',
            call.body as Uint8Array // validated
          )
        );
      case 'getMeetingNoteImage':
        return this.noteImage(call);
      case 'deleteMeetingNoteImage':
        this.meetings.deleteNoteImage(call.path['imageId'] ?? '');
        return { kind: 'empty', status: 204, headers: {} };
      case 'deleteMeetingNote':
        this.meetings.deleteNote(call.path['noteId'] ?? '');
        return { kind: 'empty', status: 204, headers: {} };
      case 'listMeetingSeries':
        return jsonResponse(200, { items: this.meetings.listSeries() });
      case 'createMeetingSeries':
        return jsonResponse(
          201,
          this.meetings.createSeries(
            call.actor,
            call.body as CreateMeetingSeriesRequest // validated
          )
        );
      case 'updateMeetingSeries':
        return jsonResponse(
          200,
          this.meetings.updateSeries(
            call.path['seriesId'] ?? '',
            call.body as UpdateMeetingSeriesRequest, // validated
            call.actor
          )
        );
      case 'listMeetingStoryDrafts':
        return jsonResponse(200, {
          items: this.meetings.listDrafts(call.path['meetingId'] ?? ''),
        });
      case 'requestMeetingStoryDraft':
        return jsonResponse(
          202,
          this.meetings.requestDraft(
            call.actor,
            call.path['topicId'] ?? '',
            call.body as MeetingStoryDraftRequest // validated
          )
        );
      case 'answerMeetingStoryQuestions':
        return jsonResponse(
          202,
          this.meetings.answerQuestions(
            call.path['draftId'] ?? '',
            call.body as MeetingStoryAnswersRequest // validated
          )
        );
      case 'getMeetingStoryDraft':
        return jsonResponse(
          200,
          this.meetings.getDraft(call.path['draftId'] ?? '')
        );
      case 'discardMeetingStoryDraft':
        this.meetings.discardDraft(call.path['draftId'] ?? '');
        return { kind: 'empty', status: 204, headers: {} };
      case 'editMeetingStory':
        return jsonResponse(
          200,
          this.meetings.editStory(
            call.actor,
            call.path['draftId'] ?? '',
            call.body as StoryTemplate // validated
          )
        );
      case 'createMeetingStoryIssue':
        return jsonResponse(
          200,
          this.meetings.createIssue(call.actor, call.path['draftId'] ?? '')
        );
      // Setup as the fixture has it, respecting `this.me.admin` so specs can rehearse stakeholder view.
      case 'getSetup':
        return jsonResponse(
          200,
          { ...getSetup, canEdit: this.me.admin },
          { 'Cache-Control': 'no-store' }
        );
      case 'listConversations':
        return jsonResponse(200, {
          items: this.conversations.list(call.actor),
        });
      case 'createConversation':
        return jsonResponse(
          201,
          this.conversations.create(
            call.actor,
            call.body as NewConversation // validated
          )
        );
      case 'applyJiraChange':
        return jsonResponse(
          200,
          this.conversations.applyChange(
            call.actor,
            call.path['proposalId'] ?? ''
          )
        );
      case 'createProposalIssue':
        return jsonResponse(
          200,
          this.conversations.createIssue(
            call.actor,
            call.path['proposalId'] ?? '',
            call.body as ProposalIssueRequest // validated
          )
        );
      case 'addProposalToMeeting':
        return jsonResponse(
          200,
          this.conversations.addToMeeting(
            call.actor,
            call.path['proposalId'] ?? '',
            call.body as ProposalTopicRequest // validated
          )
        );
      case 'getConversation':
        return jsonResponse(
          200,
          this.conversations.get(call.actor, call.path['conversationId'] ?? '')
        );
      case 'updateConversation':
        return jsonResponse(
          200,
          this.conversations.update(
            call.actor,
            call.path['conversationId'] ?? '',
            call.body as ConversationChange // validated
          )
        );
      case 'deleteConversation':
        this.conversations.remove(
          call.actor,
          call.path['conversationId'] ?? ''
        );
        return { kind: 'empty', status: 204, headers: {} };
      case 'setConversationContext':
        return jsonResponse(
          200,
          this.conversations.setContext(
            call.actor,
            call.path['conversationId'] ?? '',
            call.body as ConversationContextChange // validated
          )
        );
      case 'askConversation':
        return jsonResponse(
          202,
          this.conversations.ask(
            call.actor,
            call.path['conversationId'] ?? '',
            call.body as ConversationTurnRequest // validated
          )
        );
      case 'streamConversation':
        return {
          kind: 'stream',
          status: 200,
          headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache',
            'X-Accel-Buffering': 'no',
          },
          stream: this.conversations.stream(
            call.actor,
            call.path['conversationId'] ?? ''
          ),
        };
      case 'cancelConversationTurn':
        return jsonResponse(
          200,
          this.conversations.cancel(
            call.actor,
            call.path['conversationId'] ?? ''
          )
        );
      case 'getFeedbackBoard':
        return jsonResponse(
          200,
          this.feedback.board(call.actor, this.me.admin),
          {
            'Cache-Control': 'no-store',
          }
        );
      case 'createFeedbackSection':
        return jsonResponse(
          201,
          this.feedback.createSection(
            call.actor,
            this.me.admin,
            call.body as CreateFeedbackSectionRequest // validated
          )
        );
      case 'updateFeedbackSection':
        return jsonResponse(
          200,
          this.feedback.updateSection(
            this.me.admin,
            call.path['sectionId'] ?? '',
            call.body as UpdateFeedbackSectionRequest // validated
          )
        );
      case 'deleteFeedbackSection':
        this.feedback.deleteSection(
          this.me.admin,
          call.path['sectionId'] ?? ''
        );
        return { kind: 'empty', status: 204, headers: {} };
      case 'createFeedbackLabel':
        return jsonResponse(
          201,
          this.feedback.createLabel(
            this.me.admin,
            call.body as CreateFeedbackLabelRequest // validated
          )
        );
      case 'updateFeedbackLabel':
        return jsonResponse(
          200,
          this.feedback.updateLabel(
            this.me.admin,
            call.path['labelId'] ?? '',
            call.body as UpdateFeedbackLabelRequest // validated
          )
        );
      case 'deleteFeedbackLabel':
        this.feedback.deleteLabel(this.me.admin, call.path['labelId'] ?? '');
        return { kind: 'empty', status: 204, headers: {} };
      case 'createFeedbackTopic':
        return jsonResponse(
          201,
          this.feedback.createTopic(
            call.actor,
            this.me.admin,
            call.path['sectionId'] ?? '',
            call.body as CreateFeedbackTopicRequest // validated
          )
        );
      case 'updateFeedbackTopic':
        return jsonResponse(
          200,
          this.feedback.updateTopic(
            call.actor,
            this.me.admin,
            call.path['topicId'] ?? '',
            call.body as UpdateFeedbackTopicRequest // validated
          )
        );
      case 'deleteFeedbackTopic':
        this.feedback.deleteTopic(
          call.actor,
          this.me.admin,
          call.path['topicId'] ?? ''
        );
        return { kind: 'empty', status: 204, headers: {} };
      case 'setFeedbackTopicOutcome':
        return jsonResponse(
          200,
          this.feedback.setOutcome(
            call.actor,
            this.me.admin,
            call.path['topicId'] ?? '',
            call.body as SetFeedbackOutcomeRequest // validated
          )
        );
      case 'createFeedbackJiraIssue':
        return jsonResponse(
          201,
          this.feedback.createJiraIssue(
            call.actor,
            this.me.admin,
            call.path['topicId'] ?? '',
            call.body as CreateFeedbackJiraIssueRequest // validated
          )
        );
      case 'requestFeedbackJiraDraft':
        return jsonResponse(
          202,
          this.feedback.requestDraft(
            call.actor,
            this.me.admin,
            call.path['topicId'] ?? '',
            call.body as FeedbackJiraDraftRequest // validated
          )
        );
      case 'getFeedbackJiraDraft':
        return jsonResponse(
          200,
          this.feedback.getDraft(this.me.admin, call.path['draftId'] ?? '')
        );
      case 'updateFeedbackJiraDraft':
        return jsonResponse(
          200,
          this.feedback.updateDraft(
            call.actor,
            this.me.admin,
            call.path['draftId'] ?? '',
            call.body as UpdateFeedbackJiraDraftRequest // validated
          )
        );
      case 'discardFeedbackJiraDraft':
        this.feedback.discardDraft(this.me.admin, call.path['draftId'] ?? '');
        return { kind: 'empty', status: 204, headers: {} };
      case 'createFeedbackJiraDraftIssue':
        return jsonResponse(
          200,
          this.feedback.createDraftIssue(
            call.actor,
            this.me.admin,
            call.path['draftId'] ?? ''
          )
        );
      case 'addFeedbackTopicToMeeting':
        return jsonResponse(
          201,
          this.feedback.addToMeeting(
            call.actor,
            this.me.admin,
            call.path['topicId'] ?? '',
            (call.body as AddFeedbackToMeetingRequest).meetingId // validated
          )
        );
      case 'addFeedbackTopicImage':
        return jsonResponse(
          201,
          this.feedback.addImage(
            call.actor,
            this.me.admin,
            call.path['topicId'] ?? '',
            call.body as Uint8Array // validated
          )
        );
      case 'getFeedbackImage':
        return this.feedbackImage(call);
      case 'deleteFeedbackImage':
        this.feedback.deleteImage(
          call.actor,
          this.me.admin,
          call.path['imageId'] ?? ''
        );
        return { kind: 'empty', status: 204, headers: {} };
      case 'getMetrics':
        return jsonResponse(200, this.metrics(call), {
          'Cache-Control': 'no-store',
        });
      case 'getPlanPanelMetrics':
        return jsonResponse(200, this.planPanelRatings(call), {
          'Cache-Control': 'no-store',
        });
      case 'getMetricsTrends':
        return jsonResponse(200, this.trends(call), {
          'Cache-Control': 'no-store',
        });
      case 'exportMetrics':
        return this.exportMetrics(call);
      default:
        throw new MockProblem(
          'internal_error',
          `The mock backend does not simulate ${operationId}`
        );
    }
  }

  /** Names the signed-in person and puts them on a side of a meeting (and admin role), as Team settings › People would. */
  setMe(name: string | null, side: MemberSide, admin = true): void {
    this.me = { name, side, admin };
  }

  /** The most a question may cap a conversation session at, as the API's `AHOY_MAX_PHASE_BUDGET_AIU` sets it. */
  setConversationBudgetCap(nanoAiu: number): void {
    this.conversations.budgetCapNanoAiu = nanoAiu;
  }

  /** Team settings › Phases, as `getPhaseSettings` answers it: the fixture's phases, with the plan panel as saved. */
  private phaseSettingsPage() {
    const saved = this.phasePanel;
    if (saved === null) return getPhaseSettings;
    return {
      ...getPhaseSettings,
      planPanel: {
        ...getPhaseSettings.planPanel,
        source: saved.panel === null ? 'built_in' : 'settings',
        runsOn: saved.panel ?? getPhaseSettings.planPanel.builtIn,
        saved: saved.panel,
      },
      version: saved.version,
      updatedBy: saved.actor,
      updatedByName: null,
      updatedAt: saved.at,
    };
  }

  /**
   * `updatePhaseSettings` for the plan panel only: the version is checked, and the planners' shares follow the real
   * API's rules (on every planner or on none, whole 1 to 80, together at most 80). A panel's shares are saved as
   * sent, or as an equal split of 60% when none was sent. A change to the phases or the catalogue is not simulated.
   */
  private updatePhaseSettings(call: Call) {
    const body = call.body as PhaseSettingsChange; // validated
    if (body.phases !== undefined || body.models !== undefined)
      throw new MockProblem(
        'internal_error',
        "The mock backend changes only the plan panel of the phases' settings"
      );
    const version = this.phasePanel?.version ?? getPhaseSettings.version;
    if (body.version !== version)
      throw new MockProblem(
        'stale_version',
        `The phases' settings are at version ${version}, not ${body.version ?? 0}`,
        { currentVersion: version }
      );
    const change = body.planPanel;
    if (change) {
      const problem = panelSharesProblem(change.panelists);
      if (problem !== null)
        throw new MockProblem('validation_failed', problem, {
          errors: [{ path: 'body/planPanel/panelists', message: problem }],
        });
    }
    this.phasePanel = {
      panel:
        change === undefined
          ? (this.phasePanel?.panel ?? null)
          : change === null
            ? null
            : panelWithShares(change),
      version: version + 1,
      actor: call.actor,
      at: new Date(this.clock.now()).toISOString(),
    };
    return this.phaseSettingsPage();
  }

  /** Names the two sides of a meeting, as an admin would in Team settings › Meetings. */
  setMeetingLabels(usLabel: string, themLabel: string): void {
    this.meetingLabels = { usLabel, themLabel };
    this.meetingLabelsVersion = (this.meetingLabelsVersion ?? 0) + 1;
  }

  /** Team settings › Product, as `getProductSettings` answers it: everyone may change it in the mock. */
  private productSettingsPage() {
    const saved = this.productVersion !== null;
    const d = this.conversations.productDefaults;
    return {
      canEdit: true,
      product: {
        jiraProject: d.jiraProject,
        confluenceSpaces: [...d.confluenceSpaces],
        repositories: [...d.repositories],
        version: this.productVersion,
        updatedBy: saved ? 'alex@example.com' : null,
        updatedByName: saved ? 'Alex Doe' : null,
        updatedAt: saved ? new Date(this.clock.now()).toISOString() : null,
      },
      model: { model: 'claude-sonnet-5', reasoningEffort: null },
    };
  }

  /** Team settings › Meetings, as `getMeetingSettings` answers it: everyone may change it in the mock. */
  private meetingSettingsPage() {
    const saved = this.meetingLabelsVersion !== null;
    return {
      canEdit: true,
      meetings: {
        ...this.meetingLabels,
        version: this.meetingLabelsVersion,
        updatedBy: saved ? 'alex@example.com' : null,
        updatedByName: saved ? 'Alex Doe' : null,
        updatedAt: saved ? new Date(this.clock.now()).toISOString() : null,
      },
    };
  }

  /** The story the path names, or `404 not_found`. */
  private voyage(call: Call): Voyage {
    const key = call.path['key'] ?? '';
    const voyage = this.world.voyages.get(key);
    if (!voyage)
      throw new MockProblem('not_found', `Story ${key} does not exist`);
    return voyage;
  }

  /** Refuses a story from before the relational state model, as the real API does for changes and its state. */
  private relational(voyage: Voyage): Voyage {
    if (voyage.legacy)
      throw new MockProblem(
        'legacy_story',
        `Story ${voyage.story.key} predates the relational state model (migration 0002); its state.json artifact is not read`
      );
    return voyage;
  }

  /** The story of a command, locked at `expectedVersion`: `404`, `409 legacy_story` or `409 stale_version`. */
  private lock(call: Call, expectedVersion: number): Voyage {
    const voyage = this.relational(this.voyage(call));
    const { version, key } = voyage.story;
    if (version !== expectedVersion)
      throw new MockProblem(
        'stale_version',
        `Story ${key} is at version ${version}, not ${expectedVersion}`,
        {
          currentVersion: version,
        }
      );
    return voyage;
  }

  private getFlow(call: Call): MockResponse {
    const doneDays =
      typeof call.query['doneDays'] === 'number' ? call.query['doneDays'] : 14;
    const cutoff = this.world.clock.now() - doneDays * 86_400_000;
    const items = [...this.world.voyages.values()]
      .map((voyage): FlowItem => {
        const story = voyage.storyDto();
        const phaseSince =
          this.world.events
            .filter(
              (event) =>
                event.storyKey === story.key &&
                event.type === 'story.phase_changed'
            )
            .at(-1)?.createdAt ?? story.createdAt;
        const packages = voyage.plan.packages;
        const count = (...statuses: readonly string[]) =>
          packages.filter(
            (wp) =>
              typeof wp['status'] === 'string' &&
              statuses.includes(wp['status'])
          ).length;
        const verified = voyage.gates.some(
          (gate) => gate.gate === 'child_ready' && gate.outcome === 'pass'
        );
        return {
          story,
          phaseSince,
          openQuestions: voyage.questions.filter(
            (question) =>
              question.answer === null && question.supersededAt === null
          ).length,
          workPackages: {
            total: packages.length,
            done: count('done'),
            awaitingCi: count('awaiting_ci'),
            inProgress: count('in_progress'),
            stuck: count('unverified', 'stalled', 'blocked', 'failed'),
          },
          pullRequests: verified
            ? voyage.plan.repos.map((repo, index) => ({
                repo,
                number: index + 1,
                url: `https://github.example.test/r3da/${repo}/pull/${index + 1}`,
                state: 'open',
              }))
            : [],
          slot: null,
          releases: [],
          acceptance: null,
        };
      })
      .filter(
        ({ story, phaseSince }) =>
          (story.status !== 'terminal' && story.status !== 'cancelled') ||
          (story.phase === 'done' &&
            doneDays > 0 &&
            Date.parse(phaseSince) >= cutoff)
      )
      .sort(
        (a, b) =>
          compareDesc(a.story.updatedAt, b.story.updatedAt) ||
          compareDesc(a.story.key, b.story.key)
      );
    const board: FlowBoard = {
      doneDays,
      truncated: items.length > 200,
      items: items.slice(0, 200),
    };
    return jsonResponse(200, board);
  }

  private listStories(call: Call): MockResponse {
    const limit =
      typeof call.query['limit'] === 'number' ? call.query['limit'] : 100;
    const status = call.query['status'];
    const cursor = call.query['cursor'];
    const after = typeof cursor === 'string' ? decodeCursor(cursor) : null;
    const sorted = [...this.world.voyages.values()]
      .map((v) => v.story)
      .filter((s) => status === undefined || s.status === status)
      .sort(
        (a, b) =>
          compareDesc(a.updatedAt, b.updatedAt) || compareDesc(a.key, b.key)
      )
      .filter(
        (s) =>
          after === null ||
          s.updatedAt < after.t ||
          (s.updatedAt === after.t && s.key < after.k)
      );
    const page = sorted.slice(0, limit);
    const last = page.at(-1);
    const body: StoryPage = {
      items: page.map((s) => ({ ...s })),
      nextCursor:
        sorted.length > limit && last
          ? encodeCursor(last.updatedAt, last.key)
          : null,
    };
    return jsonResponse(200, body);
  }

  private startStory(call: Call): MockResponse {
    const body = call.body as StartStoryRequest; // validated against StartStoryRequest above
    const chosen: Partial<Record<ModelSlot, ModelChoice>> = {};
    for (const slot of SLOTS) {
      const choice = body.models?.[slot];
      if (choice !== undefined) chosen[slot] = choice;
    }
    if (this.world.voyages.has(body.key))
      throw new MockProblem('story_exists', `Story ${body.key} already exists`);
    const now = this.world.nowIso();
    const voyage = new Voyage({
      key: body.key,
      title: body.title ?? null,
      owner: call.actor,
      ownerName: null,
      phase: 'intake',
      status: 'ready',
      haltReason: null,
      budgetNanoAiu: body.budgetNanoAiu,
      spentNanoAiu: 0,
      controlSha: body.controlRef ?? DEFAULT_CONTROL_SHA,
      currentRunId: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
    });
    voyage.chosen = chosen;
    if (body.planningMode !== undefined)
      voyage.story.planningMode = body.planningMode;
    if (body.implementationMode !== undefined)
      voyage.story.implementationMode = body.implementationMode;
    this.world.voyages.set(body.key, voyage);
    this.world.append(voyage, 'story.started', call.actor, {
      phase: 'intake',
      controlSha: voyage.story.controlSha,
      budgetNanoAiu: body.budgetNanoAiu,
      ...(body.models !== undefined ? { models: body.models } : {}),
      ...(body.planningMode !== undefined
        ? { planningMode: body.planningMode }
        : {}),
    });
    this.simulator.poke(voyage);
    return jsonResponse(201, voyage.storyDto(), {
      Location: `${BASE}/stories/${body.key}`,
    });
  }

  private stopStory(call: Call): MockResponse {
    const body = call.body as StopStoryRequest; // validated
    const voyage = this.lock(call, body.expectedVersion);
    const story = voyage.story;
    if (story.status === 'halted' || isOver(story.status))
      throw new MockProblem(
        'invalid_state',
        `Story ${story.key} is already ${story.status}`
      );
    const runId = story.currentRunId;
    this.simulator.cancelRun(voyage);
    story.status = 'halted';
    story.haltReason = 'stopped_by_user';
    this.world.touch(voyage);
    this.world.append(voyage, 'story.halted', call.actor, {
      reason: 'stopped_by_user',
      detail: body.reason,
      runId,
    });
    return jsonResponse(202, voyage.storyDto());
  }

  /** Cancels a story for good, as `cancelStory` of `ahoy-hosted` does: from any status but `terminal`, phase kept. */
  private cancelStory(call: Call): MockResponse {
    const body = call.body as CancelStoryRequest; // validated
    const voyage = this.lock(call, body.expectedVersion);
    const story = voyage.story;
    if (isOver(story.status))
      throw new MockProblem(
        'invalid_state',
        `Story ${story.key} is already ${story.status}`
      );
    const runId = story.currentRunId;
    const previousStatus = story.status;
    const previousHaltReason = story.haltReason;
    this.simulator.cancelRun(voyage);
    story.status = 'cancelled';
    story.haltReason = null;
    voyage.decisionLog.push({
      timestamp: this.world.nowIso().replace(/\.\d{3}Z$/, 'Z'),
      actor: 'human',
      type: 'cancellation',
      summary: `cancelled at phase ${story.phase} by ${call.actor}: ${body.reason.trim()}`,
    });
    this.world.touch(voyage);
    this.world.append(voyage, 'story.cancelled', call.actor, {
      detail: body.reason.trim(),
      phase: story.phase,
      previousStatus,
      ...(previousHaltReason !== null ? { previousHaltReason } : {}),
      runId,
    });
    return jsonResponse(202, voyage.storyDto());
  }

  /**
   * Starts a cancelled story again from intake, as `restartStory` of `ahoy-hosted` does: a fresh attempt with no
   * questions, gates, decision log, plan or artifacts from before, the spend kept, and the person restarting as owner.
   */
  private restartStory(call: Call): MockResponse {
    const body = call.body as RestartStoryRequest; // validated
    const voyage = this.lock(call, body.expectedVersion);
    const story = voyage.story;
    if (story.status !== 'cancelled')
      throw new MockProblem(
        'invalid_state',
        `Story ${story.key} is ${story.status}, not cancelled; only a cancelled story starts again`
      );
    if (story.currentRunId !== null)
      throw new MockProblem(
        'invalid_state',
        `Story ${story.key} still has run ${story.currentRunId} ending; start it again once it has`
      );
    const budget = body.budgetNanoAiu ?? story.budgetNanoAiu;
    if (budget <= story.spentNanoAiu)
      throw new MockProblem(
        'validation_failed',
        `Story ${story.key} has already spent ${story.spentNanoAiu} nano-AIU: give a budget above it to start it again`,
        {
          errors: [
            {
              path: '/budgetNanoAiu',
              message: 'must be more than what the story has already spent',
            },
          ],
        }
      );
    const reason = body.reason.trim();
    const from = story.phase;
    const previousOwner = story.owner;
    voyage.questions.length = 0;
    voyage.gates.length = 0;
    voyage.decisionLog.length = 0;
    voyage.humanGates = {};
    voyage.revisionRounds = {};
    voyage.revisionReason = null;
    voyage.plan = { criteria: [], packages: [], repos: [] };
    voyage.asked = false;
    if (voyage.current !== null)
      voyage.revisions.push({
        number: voyage.current.number + 1,
        createdAt: this.world.nowIso(),
        files: [],
      });
    voyage.decisionLog.push({
      timestamp: this.world.nowIso().replace(/\.\d{3}Z$/, 'Z'),
      actor: 'human',
      type: 'restart',
      summary: `started again from intake by ${call.actor}: ${reason}`,
    });
    story.phase = 'intake';
    story.status = 'ready';
    story.haltReason = null;
    story.owner = call.actor;
    story.budgetNanoAiu = budget;
    this.world.touch(voyage);
    this.world.append(voyage, 'story.restarted', call.actor, {
      detail: reason,
      from,
      previousOwner,
      controlSha: story.controlSha,
      budgetNanoAiu: budget,
      spentNanoAiu: story.spentNanoAiu,
    });
    this.simulator.poke(voyage);
    return jsonResponse(202, voyage.storyDto());
  }

  private resumeStory(call: Call): MockResponse {
    const body = call.body as ResumeStoryRequest; // validated
    const voyage = this.lock(call, body.expectedVersion);
    const story = voyage.story;
    if (story.status !== 'halted')
      throw new MockProblem(
        'invalid_state',
        `Story ${story.key} is ${story.status}, not halted`
      );
    if (story.currentRunId !== null)
      throw new MockProblem(
        'invalid_state',
        `Run ${story.currentRunId} is still stopping; resume once it has ended`
      );
    const previous = story.haltReason;
    story.status = 'ready';
    story.haltReason = null;
    this.world.touch(voyage);
    this.world.append(voyage, 'story.resumed', call.actor, {
      previousHaltReason: previous,
      ...(body.reason !== undefined && body.reason !== ''
        ? { detail: body.reason }
        : {}),
    });
    this.simulator.poke(voyage);
    return jsonResponse(202, voyage.storyDto());
  }

  /**
   * Sends a story in planning or plan review back to intake, as `refreshIntake` of `ahoy-hosted` does: its questions
   * become history (`supersededAt`), the planner asks afresh, and intake and planning run again.
   */
  private refreshIntake(call: Call): MockResponse {
    const body = call.body as RefreshIntakeRequest; // validated
    const voyage = this.lock(call, body.expectedVersion);
    const story = voyage.story;
    if (
      !['planning', 'plan_review'].includes(story.phase) ||
      isOver(story.status)
    )
      throw new MockProblem(
        'invalid_state',
        'Intake can only be refreshed during planning or plan review'
      );
    if (story.currentRunId !== null || story.status === 'running')
      throw new MockProblem(
        'invalid_state',
        'Stop the active run and wait for it to end before refreshing intake'
      );
    if (voyage.runs.some((run) => run.phase === 'implementation'))
      throw new MockProblem(
        'invalid_state',
        'Intake cannot be refreshed with an active run or after implementation started'
      );
    if (story.spentNanoAiu >= story.budgetNanoAiu)
      throw new MockProblem(
        'invalid_state',
        'Increase the story budget before refreshing intake'
      );
    const now = this.world.nowIso();
    const superseded: string[] = [];
    for (const question of voyage.questions)
      if (question.supersededAt === null) {
        question.supersededAt = now;
        superseded.push(question.id);
      }
    voyage.asked = false;
    const from = story.phase;
    story.phase = 'intake';
    story.status = 'ready';
    story.haltReason = null;
    this.world.touch(voyage);
    this.world.append(voyage, 'story.intake_refreshed', call.actor, {
      reason: body.reason.trim(),
      from,
      supersededQuestions: superseded,
      budgetNanoAiu: story.budgetNanoAiu,
      spentNanoAiu: story.spentNanoAiu,
      confirmSpend: true,
    });
    this.simulator.poke(voyage);
    return jsonResponse(202, voyage.storyDto());
  }

  /**
   * Starts a follow-up of a done story, as `startFollowUp` of `ahoy-hosted` does: a new story linked to the root, which
   * stays done and is charged one `delivery_accepted` round.
   */
  private startFollowUp(call: Call): MockResponse {
    const body = call.body as StartFollowUpRequest; // validated
    const from = this.lock(call, body.expectedVersion);
    const { key, root, number, source } = followUpToStart(
      this.world,
      from,
      body
    );
    this.followUpImages.claim(call.actor, from.story.key, body.imageIds ?? []);
    const now = this.world.nowIso();
    const round = (root.revisionRounds[FOLLOW_UP_GATE] ?? 0) + 1;
    root.revisionRounds[FOLLOW_UP_GATE] = round;
    const voyage = new Voyage({
      key,
      title: body.title ?? null,
      owner: call.actor,
      ownerName: null,
      phase: 'intake',
      status: 'ready',
      haltReason: null,
      budgetNanoAiu: body.budgetNanoAiu,
      spentNanoAiu: 0,
      controlSha: from.story.controlSha,
      currentRunId: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      followUp: {
        rootKey: root.story.key,
        number,
        source,
        route: body.route,
      },
    });
    for (const slot of SLOTS) {
      const choice = body.models?.[slot];
      if (choice !== undefined) voyage.chosen[slot] = choice;
    }
    if (body.planningMode !== undefined)
      voyage.story.planningMode = body.planningMode;
    if (body.implementationMode !== undefined)
      voyage.story.implementationMode = body.implementationMode;
    this.world.voyages.set(key, voyage);
    this.world.touch(root);
    this.world.addGateRecord(root, {
      source: 'human',
      gate: FOLLOW_UP_GATE,
      phase: 'done',
      outcome: 'reopen',
      message: body.brief.text.slice(0, 200),
      actor: call.actor,
      runId: null,
      createdAt: now,
    });
    this.world.append(root, 'story.follow_up_started', call.actor, {
      followUp: key,
      round,
      route: body.route,
    });
    this.world.append(voyage, 'story.started', call.actor, {
      phase: 'intake',
      controlSha: voyage.story.controlSha,
      budgetNanoAiu: body.budgetNanoAiu,
      followUp: { rootKey: root.story.key, number, source },
    });
    this.simulator.poke(voyage);
    return jsonResponse(201, voyage.storyDto(), {
      Location: `${BASE}/stories/${key}`,
    });
  }

  /** Lets a lineage use more revision rounds, as `raiseRevisionCeiling` of `ahoy-hosted` does. */
  private raiseRevisionCeiling(call: Call): MockResponse {
    const body = call.body as RaiseRevisionCeilingRequest; // validated
    const voyage = this.lock(call, body.expectedVersion);
    const root = rootOf(this.world, voyage);
    const ceiling = raiseCeiling(root, body.rounds);
    this.world.touch(voyage);
    this.world.append(root, 'story.revision_ceiling_raised', call.actor, {
      rounds: body.rounds,
      ceiling,
      reason: body.reason.trim(),
    });
    return jsonResponse(200, { story: voyage.storyDto(), ceiling });
  }

  /**
   * Replaces a story's Figma design, as `refreshDesign` of `ahoy-hosted` does: from a halted implementation or review or
   * at the delivery gate, with a design read, or halted in the design phase after an earlier refresh. The design files
   * move to `history/design-v<version>/`, the links go to `design/figma-links.md`, every UI package is reopened with a
   * note, and the design phase reads the new frames.
   */
  private refreshDesign(call: Call): MockResponse {
    const body = call.body as RefreshDesignRequest; // validated
    const links = figmaLinksInput(body.figmaLinks.join('\n'));
    if (!links.ok)
      throw new MockProblem(
        'validation_failed',
        'The Figma links cannot be read',
        {
          errors: [{ path: '/figmaLinks', message: links.message }],
        }
      );
    const voyage = this.lock(call, body.expectedVersion);
    const story = voyage.story;
    if (story.currentRunId !== null || story.status === 'running')
      throw new MockProblem(
        'invalid_state',
        `Run ${story.currentRunId ?? ''} is still active; wait until it has ended`
      );
    const atDelivery =
      story.status === 'awaiting_decision' && story.phase === 'delivery_gate';
    const files = voyage.current?.files ?? [];
    const refreshed = files.some((f) => f.path === DESIGN_LINKS_FILE);
    const halted =
      story.status === 'halted' &&
      (['implementation', 'pr_review'].includes(story.phase) ||
        (story.phase === 'design' && refreshed));
    if (!atDelivery && !halted)
      throw new MockProblem(
        'invalid_state',
        `Story ${story.key} is ${story.status} in ${story.phase}; a design is refreshed from a halted implementation or review, at the delivery gate, or from a halt in the design phase after an earlier refresh`
      );
    if (story.spentNanoAiu >= story.budgetNanoAiu)
      throw new MockProblem(
        'invalid_state',
        'Increase the story budget before refreshing the design'
      );
    if (!refreshed && !files.some((f) => f.path === DESIGN_INDEX_FILE))
      throw new MockProblem(
        'invalid_state',
        `Story ${story.key} has no design read from Figma to refresh`
      );
    const reason = body.reason.trim();
    const ui = voyage.plan.packages
      .filter((p) => UI_AGENTS.includes(String(p['agent'])))
      .map((p) => String(p['id']));
    if (ui.length === 0)
      throw new MockProblem(
        'invalid_state',
        `no work package is for a UI agent (${UI_AGENTS.join(', ')})`
      );
    const archive = `history/design-v${story.version}/`;
    const design = files.filter((f) => f.path.startsWith('design/'));
    const now = this.world.nowIso();
    const revision = voyage.addRevision(
      [
        ...design.map((f) =>
          artifactFile(
            `${archive}${f.path.slice('design/'.length)}`,
            f.text,
            f.runId
          )
        ),
        artifactFile(
          DESIGN_LINKS_FILE,
          `# Figma links of the design refresh\n\n${links.links.map((l) => `- ${l}\n`).join('')}`,
          null
        ),
      ],
      this.world.clock.now(),
      design.map((f) => f.path)
    );
    const note =
      `The design of this story was replaced (design refresh by ${call.actor}): ${reason}\n` +
      `The new Figma frames are in specs/${story.key}/design/, read from:\n${links.links.map((l) => `- ${l}`).join('\n')}`;
    voyage.plan = {
      ...voyage.plan,
      packages: voyage.plan.packages.map((p) =>
        ui.includes(String(p['id']))
          ? { ...p, status: 'pending', rework_note: note }
          : p
      ),
    };
    voyage.decisionLog.push({
      timestamp: now.replace(/\.\d{3}Z$/, 'Z'),
      actor: 'human',
      type: 'design',
      summary: `design refreshed by ${call.actor}: ${reason}`,
    });
    if (atDelivery) delete voyage.humanGates['delivery_accepted'];
    const from = story.phase;
    const previousStatus = story.status;
    story.phase = 'design';
    story.status = 'ready';
    story.haltReason = null;
    this.world.touch(voyage);
    this.world.append(voyage, 'design.refreshed', call.actor, {
      reason,
      figmaLinks: [...links.links],
      packages: ui,
      archive,
      from,
      previousStatus,
      revision,
      budgetNanoAiu: story.budgetNanoAiu,
      spentNanoAiu: story.spentNanoAiu,
      confirmSpend: true,
    });
    this.world.append(voyage, 'artifacts.updated', call.actor, { revision });
    if (from !== 'design')
      this.world.append(voyage, 'story.phase_changed', call.actor, {
        from,
        to: 'design',
      });
    this.simulator.poke(voyage);
    return jsonResponse(202, voyage.storyDto());
  }

  private setStoryBudget(call: Call): MockResponse {
    const body = call.body as SetStoryBudgetRequest; // validated
    const voyage = this.lock(call, body.expectedVersion);
    const story = voyage.story;
    if (isOver(story.status))
      throw new MockProblem(
        'invalid_state',
        `Story ${story.key} is ${story.status}`
      );
    if (body.budgetNanoAiu < story.spentNanoAiu)
      throw new MockProblem(
        'invalid_state',
        `Story ${story.key} has already spent ${story.spentNanoAiu} nano-AIU, more than ${body.budgetNanoAiu}`
      );
    const from = story.budgetNanoAiu;
    story.budgetNanoAiu = body.budgetNanoAiu;
    this.world.touch(voyage);
    this.world.append(voyage, 'story.budget_changed', call.actor, {
      from,
      to: body.budgetNanoAiu,
      spentNanoAiu: story.spentNanoAiu,
      detail: body.reason,
      runId: story.currentRunId,
    });
    return jsonResponse(202, voyage.storyDto());
  }

  private setStoryModels(call: Call): MockResponse {
    const body = call.body as SetStoryModelsRequest; // validated
    const voyage = this.lock(call, body.expectedVersion);
    const story = voyage.story;
    if (isOver(story.status))
      throw new MockProblem(
        'invalid_state',
        `Story ${story.key} is ${story.status}`
      );
    const changes = new Map(Object.entries(body.models));
    const next: Partial<Record<ModelSlot, ModelChoice>> = {};
    for (const slot of SLOTS) {
      const choice = changes.has(slot)
        ? changes.get(slot)
        : voyage.chosen[slot];
      if (choice !== null && choice !== undefined) next[slot] = choice;
    }
    voyage.chosen = next;
    this.world.touch(voyage);
    this.world.append(voyage, 'story.models_changed', call.actor, {
      models: body.models,
      runId: story.currentRunId,
      ...(body.reason !== undefined ? { detail: body.reason } : {}),
    });
    return jsonResponse(202, voyage.modelPlan());
  }

  /** `standard` or `panel`, from the next planning run on: an active run keeps what it started with. */
  private setStoryPlanningMode(call: Call): MockResponse {
    const body = call.body as SetStoryPlanningModeRequest; // validated
    const voyage = this.lock(call, body.expectedVersion);
    const story = voyage.story;
    if (story.status === 'terminal')
      throw new MockProblem('invalid_state', `Story ${story.key} is terminal`);
    const from = story.planningMode ?? 'standard';
    story.planningMode = body.planningMode;
    this.world.touch(voyage);
    this.world.append(voyage, 'story.planning_mode_changed', call.actor, {
      from,
      to: body.planningMode,
      runId: story.currentRunId,
      ...(body.reason !== undefined ? { detail: body.reason } : {}),
    });
    return jsonResponse(202, voyage.storyDto());
  }

  /** `standard` or `session` (D27), from the next implementation dispatch on: an active run keeps what it started with. */
  private setStoryImplementationMode(call: Call): MockResponse {
    const body = call.body as SetStoryImplementationModeRequest; // validated
    const voyage = this.lock(call, body.expectedVersion);
    const story = voyage.story;
    if (story.status === 'terminal')
      throw new MockProblem('invalid_state', `Story ${story.key} is terminal`);
    const from = story.implementationMode ?? 'standard';
    story.implementationMode = body.implementationMode;
    this.world.touch(voyage);
    this.world.append(voyage, 'story.implementation_mode_changed', call.actor, {
      from,
      to: body.implementationMode,
      runId: story.currentRunId,
      ...(body.reason !== undefined ? { detail: body.reason } : {}),
    });
    return jsonResponse(202, voyage.storyDto());
  }

  /** One panel run with the plan each planner drafted, or `404` for a run that does not exist or ran one planner. */
  private runPlanPanel(call: Call): PlanPanel {
    const runId = call.path['runId'] ?? '';
    const voyage = this.world.voyageOfRun(runId);
    if (voyage === null)
      throw new MockProblem('not_found', `Run ${runId} does not exist`);
    const panel = voyage.panels.find((p) => p.runId === runId);
    if (panel === undefined)
      throw new MockProblem(
        'not_found',
        `Run ${runId} was not planned by a panel`
      );
    return panel;
  }

  private answerQuestion(call: Call): MockResponse {
    const body = call.body as AnswerRequest; // validated
    const voyage = this.lock(call, body.expectedVersion);
    const story = voyage.story;
    const questionId = call.path['questionId'] ?? '';
    const question = voyage.questions.find((q) => q.id === questionId);
    if (!question)
      throw new MockProblem(
        'not_found',
        `Story ${story.key} has no question ${questionId}`
      );
    if (question.supersededAt !== null)
      throw new MockProblem(
        'invalid_state',
        `${questionId} was superseded by an intake refresh and cannot be answered`
      );
    if (question.answer !== null)
      throw new MockProblem(
        'already_answered',
        `${questionId} is already answered`
      );
    if (story.status !== 'awaiting_input')
      throw new MockProblem(
        'invalid_state',
        `Story ${story.key} is ${story.status}, not awaiting_input`
      );
    if (story.phase !== 'planning')
      throw new MockProblem(
        'invalid_state',
        'Human questions can only be answered during planning'
      );
    if (body.answer.trim() === '')
      throw new MockProblem('invalid_state', 'An answer cannot be empty');
    question.answer = body.answer;
    question.answeredBy = call.actor;
    question.answeredAt = this.world.nowIso();
    question.consumed = false;
    const pending = voyage.questions.filter(
      (q) => q.answer === null && q.supersededAt === null
    ).length;
    if (pending === 0) story.status = 'ready';
    this.world.touch(voyage);
    this.world.append(voyage, 'question.answered', call.actor, {
      questionId,
      pending,
    });
    if (pending === 0) this.simulator.poke(voyage);
    return jsonResponse(202, { story: voyage.storyDto(), question });
  }

  private decide(call: Call): MockResponse {
    const body = call.body as DecisionRequest; // validated
    const voyage = this.lock(call, body.expectedVersion);
    const story = voyage.story;
    if (story.status !== 'awaiting_decision')
      throw new MockProblem(
        'invalid_state',
        `Story ${story.key} is ${story.status}, not awaiting_decision`
      );
    const row = PHASE_TABLE[story.phase];
    if (!row || row.kind !== 'human' || row.gate !== body.gate)
      throw new MockProblem(
        'unsupported_gate',
        `Phase ${story.phase} has no human gate ${body.gate}`
      );
    const reason = body.reason?.trim() ?? '';
    if (body.decision !== 'approve' && reason === '')
      throw new MockProblem(
        'validation_failed',
        `${body.decision} needs a reason`,
        {
          errors: [
            { path: '/reason', message: 'required for send_back and reject' },
          ],
        }
      );
    if (voyage.humanGates[body.gate] !== undefined)
      throw new MockProblem(
        'decision_already_recorded',
        `human_gates.${body.gate} is already decided`
      );
    const imageIds = body.imageIds ?? [];
    if (
      imageIds.length > 0 &&
      (body.decision !== 'send_back' || body.gate !== FOLLOW_UP_GATE)
    )
      throw new MockProblem(
        'validation_failed',
        'Screenshots go only with a send-back of the delivery',
        {
          errors: [
            {
              path: '/imageIds',
              message: 'only with send_back at delivery_accepted',
            },
          ],
        }
      );

    const gate = body.gate;
    const round = (voyage.revisionRounds[gate] ?? 0) + 1;
    const now = this.world.nowIso();
    const fromPhase = story.phase;
    let phase: string;
    let revision: number | null = null;
    let images: readonly DecisionImage[] = [];
    if (body.decision === 'send_back') {
      if (round - 1 >= voyage.revisionCeiling)
        throw new MockProblem(
          'revision_ceiling_reached',
          `${gate} has already been revised ${round - 1} time(s), at the ceiling of ${voyage.revisionCeiling}`
        );
      images = this.decisionImages.claim(call.actor, story.key, imageIds);
      phase = row.producer ?? fromPhase;
      voyage.revisionRounds[gate] = round;
      voyage.revisionReason = reason;
      voyage.decisionLog.push({
        timestamp: now.replace(/\.\d{3}Z$/, 'Z'),
        actor: call.actor,
        type: 'revision',
        summary: `${gate} sent back to ${phase} for revision, round ${round} by ${call.actor}: ${reason}`,
      });
      const plan = voyage.current?.files.find((f) => f.path === PLAN_FILE);
      if (gate === 'plan_accepted' && plan)
        revision = voyage.addRevision(
          [
            artifactFile(
              `implementation-plan.round${round}.md`,
              plan.text,
              null
            ),
          ],
          this.clock.now()
        );
    } else {
      const approve = body.decision === 'approve';
      voyage.humanGates[gate] = {
        status: approve ? 'approved' : 'rejected',
        timestamp: now.replace(/\.\d{3}Z$/, 'Z'),
        ...(reason !== '' ? { reason } : {}),
      };
      voyage.decisionLog.push({
        timestamp: now.replace(/\.\d{3}Z$/, 'Z'),
        actor: call.actor,
        type: approve ? 'human_approval' : 'human_rejection',
        summary: `${gate} ${approve ? 'approved' : 'rejected'} at phase ${fromPhase} by ${call.actor}${reason !== '' ? `: ${reason}` : ''}`,
      });
      phase = approve ? (row.onPass ?? fromPhase) : 'blocked';
    }
    const record = this.world.addGateRecord(voyage, {
      source: 'human',
      gate,
      phase: fromPhase,
      outcome: body.decision,
      message: reason !== '' ? reason : null,
      actor: call.actor,
      runId: null,
      createdAt: now,
      ...(images.length > 0 ? { images } : {}),
    });
    const terminal = PHASE_TABLE[phase]?.kind === 'terminal';
    story.phase = phase;
    story.status = terminal ? 'terminal' : 'ready';
    this.world.touch(voyage);
    this.world.append(voyage, 'decision.recorded', call.actor, {
      gate,
      decision: body.decision,
      round,
      recordId: record.id,
    });
    if (revision !== null)
      this.world.append(voyage, 'artifacts.updated', call.actor, { revision });
    this.world.append(voyage, 'story.phase_changed', call.actor, {
      from: fromPhase,
      to: phase,
    });
    if (!terminal) this.simulator.poke(voyage);
    return jsonResponse(202, { story: voyage.storyDto(), record });
  }

  private artifactContent(call: Call): MockResponse {
    const voyage = this.voyage(call);
    const path = String(call.query['path'] ?? '');
    const current = voyage.current?.number ?? 0;
    const revision =
      typeof call.query['revision'] === 'number'
        ? call.query['revision']
        : current;
    const file = revision <= current ? voyage.file(path, revision) : null;
    if (!file)
      throw new MockProblem(
        'not_found',
        `No artifact ${path} at revision ${revision}`
      );
    if (voyage.legacy)
      throw new MockProblem(
        'legacy_story',
        `${path} predates the relational state model; its bytes are not in Postgres`
      );
    const etag = `"${file.sha256}"`;
    const headers = {
      'Content-Type': file.mediaType,
      ETag: etag,
      'Cache-Control': 'private, no-cache',
    };
    if (call.headers['if-none-match'] === etag)
      return { kind: 'empty', status: 304, headers };
    return { kind: 'text', status: 200, headers, body: file.text };
  }

  /** A staged follow-up screenshot, served as a note's image is. */
  private followUpImage(call: Call): MockResponse {
    return this.imageResponse(
      call,
      this.followUpImages.read(call.path['imageId'] ?? '')
    );
  }

  /** A staged image as the API serves it: its format, an ETag and no sniffing; 304 when the caller has it. */
  private imageResponse(
    call: Call,
    image: { readonly bytes: Uint8Array; readonly mediaType: string },
    etagOf: string = call.path['imageId'] ?? ''
  ): MockResponse {
    const etag = `"${etagOf}"`;
    const headers = {
      'Content-Type': image.mediaType,
      ETag: etag,
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    };
    if (call.headers['if-none-match'] === etag)
      return { kind: 'empty', status: 304, headers };
    return { kind: 'bytes', status: 200, headers, body: image.bytes };
  }

  /** A note's image, as the API serves it: its format, an ETag and no sniffing; 304 when the caller has it. */
  private noteImage(call: Call): MockResponse {
    const id = call.path['imageId'] ?? '';
    const image = this.meetings.noteImage(id);
    const etag = `"${id}"`;
    const headers = {
      'Content-Type': image.mediaType,
      ETag: etag,
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    };
    if (call.headers['if-none-match'] === etag)
      return { kind: 'empty', status: 304, headers };
    return { kind: 'bytes', status: 200, headers, body: image.bytes };
  }

  /** A stakeholder feedback screenshot, served identically to meeting note images. */
  private feedbackImage(call: Call): MockResponse {
    const id = call.path['imageId'] ?? '';
    const image = this.feedback.image(id);
    const etag = `"${id}"`;
    const headers = {
      'Content-Type': image.mediaType,
      ETag: etag,
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    };
    if (call.headers['if-none-match'] === etag)
      return { kind: 'empty', status: 304, headers };
    return { kind: 'bytes', status: 200, headers, body: image.bytes };
  }

  /** The metrics of the period: the design's fictional figures (the fixture), over the period the query names. */
  private metrics(call: Call): typeof getMetrics {
    const { from, to } = this.period(call);
    return { ...getMetrics, from, to };
  }

  /** The fixture's trend cut to the weeks asked for (8, 12 or 26), its last weeks kept. */
  private trends(call: Call): MetricsTrends {
    const weeks = Number(call.query['weeks'] ?? 12);
    if (weeks !== 8 && weeks !== 12 && weeks !== 26)
      throw new MockProblem(
        'validation_failed',
        'weeks must be one of 8, 12, 26'
      );
    const series = getMetricsTrends.series.slice(-weeks);
    return {
      ...(getMetricsTrends as MetricsTrends),
      weeks,
      from: `${series[0]?.weekStart ?? '2026-05-11'}T00:00:00.000Z`,
      series,
    };
  }

  /** The period `[from, to)` a metrics query names: the 30 days before now by default. */
  private period(call: Call): { readonly from: string; readonly to: string } {
    const to =
      typeof call.query['to'] === 'string'
        ? call.query['to']
        : new Date(this.clock.now()).toISOString();
    const from =
      typeof call.query['from'] === 'string'
        ? call.query['from']
        : new Date(
            Date.parse(to) - METRICS_DEFAULT_DAYS * DAY_MS
          ).toISOString();
    if (Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to)))
      throw new MockProblem(
        'validation_failed',
        'from and to must be date-times'
      );
    if (from >= to)
      throw new MockProblem('validation_failed', 'from must be before to');
    return { from, to };
  }

  /** The judges' ratings of the panels the mock's stories ran in the period, worked out from those panels. */
  private planPanelRatings(call: Call): PlanPanelMetrics {
    const { from, to } = this.period(call);
    if (Date.parse(to) - Date.parse(from) > PANEL_METRICS_MAX_DAYS * DAY_MS)
      throw new MockProblem(
        'validation_failed',
        `The period may span at most ${PANEL_METRICS_MAX_DAYS} days`
      );
    return planPanelMetrics(
      [...this.world.voyages.values()].flatMap((voyage) => voyage.panels),
      from,
      to
    );
  }

  /** One metrics table as a file to save: runs and gate records of this world, halts and errors of the fixture. */
  private exportMetrics(call: Call): MockResponse {
    const report = this.metrics(call);
    const table = String(call.query['table']);
    const format = call.query['format'] === 'json' ? 'json' : 'csv';
    const voyages = [...this.world.voyages.values()];
    const rows: readonly Readonly<Record<string, Cell>>[] =
      table === 'runs'
        ? voyages.flatMap((v) =>
            v.runDtos().map((r) => ({
              id: r.id,
              storyKey: r.storyKey,
              phase: r.phase,
              agent: r.agent,
              model: r.model,
              status: r.status,
              exitReason: r.exitReason,
              nanoAiu: r.usage.nanoAiu,
              budgetNanoAiu: r.budgetNanoAiu,
              inputTokens: r.usage.inputTokens,
              outputTokens: r.usage.outputTokens,
              createdAt: r.createdAt,
              startedAt: r.startedAt,
              endedAt: r.endedAt,
              gate: r.gate?.gate ?? null,
              gateResult: r.gate?.result ?? null,
            }))
          )
        : table === 'gates'
          ? voyages.flatMap((v) =>
              v.gates
                .filter((g) => g.source === 'gate')
                .map((g) => ({
                  storyKey: v.story.key,
                  gate: g.gate,
                  phase: g.phase,
                  outcome: g.outcome,
                  message: g.message,
                  runId: g.runId,
                  at: g.createdAt,
                }))
            )
          : table === 'halts'
            ? report.halts
            : report.errors;
    const date = report.to.slice(0, 10);
    const headers = {
      'Content-Type':
        format === 'json'
          ? 'application/json; charset=utf-8'
          : 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="ahoy-${table}-${date}.${format}"`,
      'Cache-Control': 'no-store',
    };
    return format === 'json'
      ? jsonResponse(200, rows, headers)
      : { kind: 'text', status: 200, headers, body: toCsv(rows) };
  }

  private listStoryEvents(call: Call): MockResponse {
    const voyage = this.voyage(call);
    const afterParam = call.query['after'];
    const after = afterParam === undefined ? 0 : Number(afterParam);
    const limit =
      typeof call.query['limit'] === 'number' ? call.query['limit'] : 100;
    const items = this.world
      .eventsAfter(after, voyage.story.key, limit)
      .map(eventDto);
    const last = items.at(-1);
    return jsonResponse(200, {
      items,
      lastEventId: last
        ? last.id
        : afterParam === undefined
          ? null
          : String(after),
    });
  }

  private streamEvents(call: Call): MockResponse {
    const resumeFrom = call.headers['last-event-id'] ?? call.query['after'];
    const storyParam = call.query['story'];
    const story = typeof storyParam === 'string' ? storyParam : null;
    // As on the real server: without a cursor, one story's stream replays it all, every story's the last two minutes.
    const after =
      resumeFrom === undefined && story === null
        ? this.world.eventIdBefore(STREAM_RECENT_MS)
        : Number(resumeFrom ?? 0);
    const stream = this.world.hub.connect(
      story,
      after,
      this.world.eventsAfter(after, story)
    );
    return {
      kind: 'stream',
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        'X-Accel-Buffering': 'no',
      },
      stream,
    };
  }
}

/** How far back a new stream of every story starts, as `STREAM_RECENT_MS` in `ahoy-hosted`. */
const STREAM_RECENT_MS = 2 * 60_000;

/** The schema of an undeclared `500`: the contract's `Problem`. */
const PROBLEM_SCHEMA = { $ref: '#/components/schemas/Problem' };

const DAY_MS = 86_400_000;
/** The period `GET /metrics` reads when the query names none, as on the real server. */
const METRICS_DEFAULT_DAYS = 30;

type Cell = string | number | boolean | null;

const csvCell = (value: Cell | undefined): string => {
  if (value === null || value === undefined) return '';
  const s = String(value);
  // As on the real server: a leading =, +, - or @ would run as a formula in a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/** Rows as RFC 4180 CSV with a header line, as `toCsv` in `ahoy-hosted` writes them. */
function toCsv(rows: readonly Readonly<Record<string, Cell>>[]): string {
  const header = rows[0] ? Object.keys(rows[0]) : [];
  const lines = [header.map(csvCell).join(',')];
  for (const row of rows)
    lines.push(header.map((c) => csvCell(row[c])).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

/** The answer for anything thrown while answering: its problem, or `500 internal_error`. */
function toProblem(error: unknown): MockResponse {
  if (error instanceof MockProblem) return problemResponse(error);
  const message = error instanceof Error ? error.message : String(error);
  return problemResponse(
    new MockProblem('internal_error', `Internal error in the mock: ${message}`)
  );
}

/** The problem code `failNext` answers each status with. */
const FAIL_CODES: Readonly<Record<number, ProblemCode>> = {
  400: 'bad_request',
  401: 'unauthenticated',
  403: 'forbidden',
  404: 'not_found',
  409: 'stale_version',
  422: 'unsupported_gate',
  500: 'internal_error',
  503: 'unavailable',
};

/** The routes of the contract's `paths`, as the real server builds them. */
function buildRoutes(
  contract: Readonly<Record<string, unknown>>,
  checker: SchemaChecker
): Route[] {
  const paths = isRecord(contract['paths']) ? contract['paths'] : {};
  const routes: Route[] = [];
  const readParams = (list: unknown): Param[] =>
    (Array.isArray(list) ? list : []).flatMap((raw) => {
      const p = checker.resolve(raw);
      if (
        !isRecord(p) ||
        typeof p['name'] !== 'string' ||
        typeof p['in'] !== 'string'
      )
        return [];
      return [
        {
          name: p['name'],
          in: p['in'],
          required: p['required'] === true,
          schema: p['schema'],
        },
      ];
    });
  for (const [template, item] of Object.entries(paths)) {
    if (!isRecord(item)) continue;
    const shared = readParams(item['parameters']);
    const names: string[] = [];
    const pattern = new RegExp(
      `^${template.replace(/\{([^}]+)\}/g, (_match, name: string) => {
        names.push(name);
        return '([^/]+)';
      })}$`
    );
    for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
      const op = item[method];
      if (!isRecord(op) || typeof op['operationId'] !== 'string') continue;
      const requestBody = checker.resolve(op['requestBody']);
      const content =
        isRecord(requestBody) && isRecord(requestBody['content'])
          ? requestBody['content']
          : {};
      const json = isRecord(content['application/json'])
        ? content['application/json']
        : null;
      const imageTypes = Object.keys(content).filter((type) =>
        type.startsWith('image/')
      );
      routes.push({
        method: method.toUpperCase(),
        template,
        pattern,
        names,
        operationId: op['operationId'],
        params: [...shared, ...readParams(op['parameters'])],
        body: json === null ? undefined : json['schema'],
        optionalBody:
          !isRecord(requestBody) || requestBody['required'] !== true,
        bytesBody: imageTypes.length > 0 ? imageTypes : undefined,
        responses: isRecord(op['responses']) ? op['responses'] : {},
        anonymous: Array.isArray(op['security']) && op['security'].length === 0,
      });
    }
  }
  return routes;
}

function compareDesc(a: string, b: string): number {
  return a < b ? 1 : a > b ? -1 : 0;
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** A cursor in the real API's form: base64url of `{"t": updatedAt, "k": key}`. */
export function encodeCursor(updatedAt: string, key: string): string {
  return btoa(JSON.stringify({ t: updatedAt, k: key }))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

/** Reads a cursor this server issued, or answers `400 bad_request`. */
function decodeCursor(cursor: string): {
  readonly t: string;
  readonly k: string;
} {
  try {
    const padded = cursor.replaceAll('-', '+').replaceAll('_', '/');
    const value: unknown = JSON.parse(
      atob(padded + '='.repeat((4 - (padded.length % 4)) % 4))
    );
    if (
      isRecord(value) &&
      typeof value['t'] === 'string' &&
      typeof value['k'] === 'string' &&
      Number.isFinite(Date.parse(value['t']))
    )
      return { t: value['t'], k: value['k'] };
  } catch {
    // Not base64 or not JSON: refused below.
  }
  throw new MockProblem('bad_request', 'cursor is not one this server issued');
}

/** The query of `listMeetingNotes`, already checked against the contract. */
function notesQuery(
  query: Readonly<Record<string, string | number>>
): ListMeetingNotesQuery {
  const text = (key: string): string | undefined => {
    const value = query[key];
    return typeof value === 'string' ? value : undefined;
  };
  const seriesId = text('seriesId');
  const meetingId = text('meetingId');
  const status = text('status');
  return {
    kind: query['kind'] as MeetingNoteKind, // validated
    ...(seriesId !== undefined ? { seriesId } : {}),
    ...(meetingId !== undefined ? { meetingId } : {}),
    ...(status === 'open' || status === 'done' ? { status } : {}),
  };
}

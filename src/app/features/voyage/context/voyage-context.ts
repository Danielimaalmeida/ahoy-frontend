import {
  DestroyRef,
  Injectable,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { ApiClient } from '@core/api/api-client';
import { isNotFound, mapResult, type ApiError } from '@core/api/api-error';
import { readStoryState, type StoryStateView } from '@core/api/story-state';
import type { ApiResult } from '@core/api/api-error';
import type {
  AhoyEvent,
  FollowUpBrief,
  FollowUpGrill,
  FollowUpImage,
  FollowUpPreview,
  FollowUpPreviewQuery,
  ImplementationMode,
  ModelPlan,
  PlanningMode,
  Run,
  StartFollowUpRequest,
  Story,
  StoryLineage,
  WorkPackageDecision,
} from '@core/api/types';
import { CurrentUser } from '@core/auth/current-user';
import {
  CommandRunner,
  type CommandOutcome,
} from '@core/commands/command-runner';
import type { StoryEventsHandle } from '@core/stores/story-events-feed';
import {
  StoryStore,
  type StoryHandle,
  type StoryResourceName,
} from '@core/stores/story-store';
import { remainingNano } from '@domain/aiu';
import { isStoryKey } from '@domain/identifiers';
import {
  blockedAt,
  lastHalt,
  openGateKey,
  revisingGateKey,
  type HaltRecord,
} from './voyage-events';

/** Where the voyage page stands: the story is being read, is there, does not exist, or could not be read. */
export type VoyageStatus = 'loading' | 'ready' | 'error' | 'notFound';

/** The numbers on the section tabs; null until the list is read. */
export interface VoyageCounts {
  readonly questions: number | null;
  readonly packages: number | null;
  readonly runs: number | null;
  readonly gates: number | null;
}

/** The resources the voyage page keeps fresh while it is open (the tabs watch more through {@link VoyageContext.handle}). */
export const CONTEXT_RESOURCES: readonly StoryResourceName[] = [
  'story',
  'state',
  'runs',
  'questions',
  'gates',
  'models',
  'artifacts',
];

/** The design spec's index, which the harness writes when it reads a story's Figma frames. */
const DESIGN_INDEX = 'design/index.json';

/** The links of a design refresh, which the design phase reads instead of the Jira snapshot's. */
const DESIGN_LINKS = 'design/figma-links.md';

/** The open voyage and its event history, held together. */
interface Held {
  readonly handle: StoryHandle;
  readonly events: StoryEventsHandle;
}

/**
 * Everything the voyage page and its tabs know about the voyage at `/voyages/:key` (plan, lane 4A). The shell provides
 * one per page and calls {@link open} with the key; the tabs inject it and never call the `ApiClient` for the story.
 *
 * It holds the voyage in the `StoryStore` (kept fresh by the event stream) and its event history, and derives what the
 * `Story` does not carry: the open gate (G11), the revision round and ceiling (G10), the phase a blocked voyage stopped in
 * (G12) and the last halt (G7). Every command goes through {@link commands}, with the version the user saw.
 */
@Injectable()
export class VoyageContext {
  private readonly store = inject(StoryStore);
  private readonly api = inject(ApiClient);
  private readonly user = inject(CurrentUser);
  private readonly held = signal<Held | null>(null);
  /** The key last given to {@link open}, valid or not. */
  private readonly opened = signal<string | null>(null);
  private readonly lineageState = signal<StoryLineage | null>(null);

  /** The voyage's commands, one at a time, with `expectedVersion` = {@link version} (plan §5.5). */
  readonly commands = new CommandRunner({
    version: () => this.version(),
    refresh: () => this.refresh(),
  });

  /** The Jira key of the open voyage; null before {@link open}. */
  readonly key = computed(() => this.held()?.handle.key ?? null);

  /** The story as last read or as the last command answered it; null until it is read. */
  readonly story = computed<Story | null>(
    () => this.held()?.handle.story.value() ?? null
  );

  /** The version the user sees, sent back as `expectedVersion`. */
  readonly version = computed(() => this.story()?.version ?? null);

  /** Why the story could not be read, while the page has no story to show. */
  readonly error = computed<ApiError | null>(() => {
    const held = this.held();
    return held !== null && held.handle.story.value() === undefined
      ? held.handle.story.error()
      : null;
  });

  /**
   * `loading`, `ready` (a story is there, even if a refresh failed since), `notFound` (404, or a key that is not a Jira
   * key, which is never sent) or `error`.
   */
  readonly status = computed<VoyageStatus>(() => {
    if (this.story() !== null) return 'ready';
    if (this.opened() !== null && this.held() === null) return 'notFound';
    const error = this.error();
    if (error === null) return 'loading';
    return isNotFound(error) ? 'notFound' : 'error';
  });

  /** What the UI reads of the state document; null until it is read. */
  readonly state = computed<StoryStateView | null>(() => {
    const doc = this.held()?.handle.state.value();
    return doc === undefined ? null : readStoryState(doc.state);
  });

  /** The model plan; null until it is read. */
  readonly models = computed<ModelPlan | null>(
    () => this.held()?.handle.models.value() ?? null
  );

  /** What is left of the budget (`cap − spent`, never below zero), in nano-AIU: what a resume may spend. */
  readonly remainingNanoAiu = computed(() => {
    const story = this.story();
    return story === null
      ? 0
      : remainingNano(story.budgetNanoAiu, story.spentNanoAiu);
  });

  /**
   * What the voyage's artifacts say about its design: `read` when a design was read from Figma (`design/index.json`),
   * `refreshed` when a design refresh gave it links (`design/figma-links.md`); both false until the artifacts are read.
   */
  readonly design = computed(() => {
    const paths = (this.held()?.handle.artifacts.value()?.items ?? []).map(
      (artifact) => artifact.path
    );
    return {
      read: paths.includes(DESIGN_INDEX),
      refreshed: paths.includes(DESIGN_LINKS),
    };
  });

  /** The voyage's runs, as the API lists them; empty until read. */
  readonly runs = computed<readonly Run[]>(
    () => this.held()?.handle.runs.value() ?? []
  );

  /** The event history without `run.progress`, oldest first. */
  readonly events = computed<readonly AhoyEvent[]>(
    () => this.held()?.events.events() ?? []
  );

  /** The key of the human gate the voyage waits on (G11), only while it is `awaiting_decision`. */
  readonly gateKey = computed(() => {
    const story = this.story();
    return story?.status === 'awaiting_decision'
      ? openGateKey(this.events(), story.phase)
      : null;
  });

  /** How many send-backs a gate takes (G10); 4 unless the state says otherwise. */
  readonly revisionCeiling = computed(
    () => this.state()?.revisionCeiling ?? null
  );

  /**
   * The revision round (G10): one more than the send-backs of the open gate, or of the gate whose rounds the voyage is
   * in (sent back to planning). "2 of 4" after one send-back. Null when the state is not read or no gate applies.
   */
  readonly revisionRound = computed(() => {
    const state = this.state();
    const phase = this.story()?.phase ?? '';
    const gate = this.gateKey() ?? revisingGateKey(this.events(), phase);
    if (state === null || gate === null) return null;
    return (state.revisions.get(gate) ?? 0) + 1;
  });

  /**
   * The voyage's lineage: its root, the follow-ups and the revision rounds they share. Read while the voyage is done or
   * is a follow-up (see {@link loadLineage}); null before it is read.
   */
  readonly lineage = this.lineageState.asReadonly();

  /** The link of a follow-up voyage to the voyage it continues; null for any other voyage. */
  readonly followUp = computed(() => this.story()?.followUp ?? null);

  /** Whether a follow-up can be started from this voyage: it is done (delivered, terminal). */
  readonly canStartFollowUp = computed(() => {
    const story = this.story();
    return (
      story !== null && story.phase === 'done' && story.status === 'terminal'
    );
  });

  /** Whether the user owns the voyage (and is billed for it). */
  readonly isOwner = computed(() => {
    const story = this.story();
    return story !== null && this.user.is(story.owner);
  });

  /** For a blocked voyage, the phase it was in when it ran aground (G12); null otherwise. */
  readonly stoppedAt = computed(() =>
    this.story()?.phase === 'blocked' ? blockedAt(this.events()) : null
  );

  /** The last `story.halted` of the voyage (G7), whatever its status now. */
  readonly lastHalt = computed<HaltRecord | null>(() =>
    lastHalt(this.events())
  );

  /** The counts on the Questions, Work packages, Runs and Gates tabs. */
  readonly counts = computed<VoyageCounts>(() => {
    const handle = this.held()?.handle;
    return {
      questions: handle?.questions.value()?.length ?? null,
      packages: this.state()?.packages.length ?? null,
      runs: handle?.runs.value()?.length ?? null,
      gates: handle?.gates.value()?.length ?? null,
    };
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.close());
    // The lineage is read for a done voyage (to start a follow-up) and for a follow-up, and again when the voyage moves.
    effect(() => {
      const story = this.story();
      if (story === null || (story.phase !== 'done' && !story.followUp)) return;
      void story.version;
      untracked(() => void this.loadLineage());
    });
  }

  /** The `StoryStore` handle of the open voyage, for a tab that needs a resource the context does not expose. */
  handle(): StoryHandle | null {
    return this.held()?.handle ?? null;
  }

  /**
   * Opens the voyage `key`, letting go of the one open before. Opening the same key again does nothing. A route param is
   * untrusted: a key that is not a Jira key (`PROJ-123`) is not sent, and the page says the voyage doesn't exist.
   */
  open(key: string): void {
    if (this.opened() === key) return;
    this.close();
    this.opened.set(key);
    if (!isStoryKey(key)) return;
    const handle = this.store.for(key, { watch: CONTEXT_RESOURCES });
    this.held.set({ handle, events: handle.events() });
  }

  /** Reads the voyage again: the story, what the context watches and the event history. */
  async refresh(): Promise<void> {
    const held = this.held();
    if (held === null) return;
    const { handle, events } = held;
    await Promise.all([
      ...CONTEXT_RESOURCES.map((name) => handle[name].refresh()),
      events.refresh(),
    ]);
  }

  /** Reads the lineage of the open voyage; a failed read leaves the last one. */
  async loadLineage(): Promise<void> {
    const key = this.key();
    if (key === null) return;
    const result = await this.api.getStoryLineage(key);
    if (result.ok && this.key() === key) this.lineageState.set(result.value);
  }

  /** What a follow-up with this brief would look like: whether it can start, the rounds left and the suggested route. */
  previewFollowUp(
    query: FollowUpPreviewQuery
  ): Promise<ApiResult<FollowUpPreview>> {
    const key = this.key();
    return key === null
      ? Promise.resolve({ ok: false, error: { kind: 'network' } })
      : this.api.previewFollowUp(key, query);
  }

  /** Stages a screenshot for a follow-up of this done voyage; `startFollowUp` claims it by its id. */
  attachFollowUpImage(image: Blob): Promise<ApiResult<FollowUpImage>> {
    const key = this.key();
    return key === null
      ? Promise.resolve({ ok: false, error: { kind: 'network' } })
      : this.api.addFollowUpImage(key, image);
  }

  /**
   * "Grill me": asks an agent to question the brief of a follow-up of this done voyage before it starts. May spend AIU
   * (the server's story draft cap), which no voyage's budget pays.
   */
  askFollowUpGrill(brief: FollowUpBrief): Promise<ApiResult<FollowUpGrill>> {
    const key = this.key();
    return key === null
      ? Promise.resolve({ ok: false, error: { kind: 'network' } })
      : this.api.requestFollowUpGrill(key, { confirmSpend: true, brief });
  }

  /** One grill, with its questions once the agent has asked them. */
  readFollowUpGrill(grillId: string): Promise<ApiResult<FollowUpGrill>> {
    return this.api.getFollowUpGrill(grillId);
  }

  /** Drops a grill; the agent stops if it is still asking. */
  discardFollowUpGrill(grillId: string): Promise<ApiResult<null>> {
    return this.api.discardFollowUpGrill(grillId);
  }

  /** Removes a staged screenshot nobody has used. */
  removeFollowUpImage(imageId: string): Promise<ApiResult<null>> {
    return this.api.deleteFollowUpImage(imageId);
  }

  /**
   * Starts a follow-up voyage of this done voyage (`startFollowUp`), confirming that it may spend AIU. The answer is the
   * NEW voyage: it goes to the store, and the lineage is read again, since a round of the root was used.
   */
  async startFollowUp(
    request: Omit<StartFollowUpRequest, 'expectedVersion' | 'confirmSpend'>
  ): Promise<CommandOutcome<Story>> {
    const outcome = await this.storyCommand((key, expectedVersion) =>
      this.api.startFollowUp(key, {
        ...request,
        expectedVersion,
        confirmSpend: true,
      })
    );
    if (outcome.kind === 'ok') void this.loadLineage();
    return outcome;
  }

  /** Lets the lineage use `rounds` more revision rounds (`raiseRevisionCeiling`), with why; the lineage is read again. */
  async raiseRevisionCeiling(
    rounds: number,
    reason: string
  ): Promise<CommandOutcome<Story>> {
    const outcome = await this.storyCommand(async (key, expectedVersion) =>
      mapResult(
        await this.api.raiseRevisionCeiling(key, {
          expectedVersion,
          rounds,
          reason,
          confirmSpend: true,
        }),
        (raised) => raised.story
      )
    );
    if (outcome.kind === 'ok') void this.loadLineage();
    return outcome;
  }

  /** Drops anchor: `stopStory` with the reason. The `202` story goes to the store. */
  stop(reason: string): Promise<CommandOutcome<Story>> {
    return this.storyCommand((key, expectedVersion) =>
      this.api.stopStory(key, { expectedVersion, reason })
    );
  }

  /** Scuttles the voyage for good: `cancelStory` with the reason. The `202` story goes to the store. */
  cancel(reason: string): Promise<CommandOutcome<Story>> {
    return this.storyCommand((key, expectedVersion) =>
      this.api.cancelStory(key, { expectedVersion, reason })
    );
  }

  /**
   * Sets sail again after a cancel: `restartStory` with the reason and the new total cap, from intake as a fresh
   * attempt. The `202` story goes to the store; the rest is read again, since nothing of the earlier attempt stays.
   */
  async restart(
    reason: string,
    budgetNanoAiu: number
  ): Promise<CommandOutcome<Story>> {
    const outcome = await this.storyCommand((key, expectedVersion) =>
      this.api.restartStory(key, { expectedVersion, reason, budgetNanoAiu })
    );
    if (outcome.kind === 'ok') await this.refresh();
    return outcome;
  }

  /** Weighs anchor: `resumeStory`, with the reason only when there is one. */
  resume(reason: string): Promise<CommandOutcome<Story>> {
    return this.storyCommand((key, expectedVersion) =>
      this.api.resumeStory(key, {
        expectedVersion,
        ...(reason !== '' ? { reason } : {}),
      })
    );
  }

  /** Unblocks with the current version, then refreshes the story, decision state, gates and activity history. */
  async unblock(
    reason: string,
    rounds: number,
    repos: readonly string[]
  ): Promise<CommandOutcome<Story>> {
    const outcome = await this.storyCommand((key, expectedVersion) =>
      this.api.unblockStory(key, {
        expectedVersion,
        reason,
        rounds,
        ...(repos.length > 0 ? { repos } : {}),
      })
    );
    if (outcome.kind === 'ok') await this.refresh();
    return outcome;
  }

  /**
   * Sends the voyage back to intake (`refreshIntake`) with what changed in Jira, confirming that it may spend AIU. The
   * `202` story goes to the store; the questions, gates and artifacts follow with the `story.intake_refreshed` event.
   */
  refreshIntake(reason: string): Promise<CommandOutcome<Story>> {
    return this.storyCommand((key, expectedVersion) =>
      this.api.refreshIntake(key, {
        expectedVersion,
        reason,
        confirmSpend: true,
      })
    );
  }

  /**
   * Replaces the voyage's design with new Figma frames (`refreshDesign`), with why it changed, confirming that it may
   * spend AIU. The `202` story goes to the store; the state and artifacts follow with the `design.refreshed` event.
   */
  refreshDesign(
    reason: string,
    figmaLinks: readonly string[]
  ): Promise<CommandOutcome<Story>> {
    return this.storyCommand((key, expectedVersion) =>
      this.api.refreshDesign(key, {
        expectedVersion,
        reason,
        figmaLinks: [...figmaLinks],
        confirmSpend: true,
      })
    );
  }

  /**
   * Retries or accepts a stuck work package (`decideWorkPackage`) with the reason, as one command with the version the
   * user saw. The `202` story goes to the store; then the story, the state (the packages) and the events are read again
   * in the background, so the page shows the decision without waiting for the event stream. A conflict is never sent again on its own: the
   * runner has read the voyage again, and the person confirms once more.
   */
  async decidePackage(
    workPackageId: string,
    decision: WorkPackageDecision,
    reason: string
  ): Promise<CommandOutcome<Story>> {
    const outcome = await this.storyCommand((key, expectedVersion) =>
      this.api.decideWorkPackage(key, workPackageId, {
        decision,
        reason,
        expectedVersion,
      })
    );
    // Not awaited: the dialog closes on the answer, and nothing can be sent twice meanwhile.
    if (outcome.kind === 'ok') void this.refresh();
    return outcome;
  }

  /**
   * Asks the reviewer to rule on the pull requests' comments, people's among them (`assessComments`), with an optional
   * note, confirming that it may spend AIU. The `202` story goes to the store; the voyage is read again in the
   * background, so the page shows the review queued without waiting for the event stream.
   */
  async assessComments(note: string): Promise<CommandOutcome<Story>> {
    const outcome = await this.storyCommand((key, expectedVersion) =>
      this.api.assessComments(key, {
        expectedVersion,
        ...(note !== '' ? { note } : {}),
        confirmSpend: true,
      })
    );
    if (outcome.kind === 'ok') void this.refresh();
    return outcome;
  }

  /**
   * Chooses how the voyage is planned (`setStoryPlanningMode`): by one planner or by a panel and a judge. It applies from
   * the next planning run; the status and phase do not change. The `202` story goes to the store.
   */
  setPlanningMode(
    planningMode: PlanningMode,
    reason: string,
    blindJudge = false
  ): Promise<CommandOutcome<Story>> {
    return this.storyCommand((key, expectedVersion) =>
      this.api.setStoryPlanningMode(key, {
        expectedVersion,
        planningMode,
        ...(planningMode === 'panel' ? { blindJudge } : {}),
        ...(reason !== '' ? { reason } : {}),
      })
    );
  }

  /**
   * Chooses how the voyage is implemented (`setStoryImplementationMode`, D27): one run per work package or one session
   * for all of them. It applies from the next implementation dispatch; the status and phase do not change. The `202`
   * story goes to the store.
   */
  setImplementationMode(
    implementationMode: ImplementationMode,
    reason: string
  ): Promise<CommandOutcome<Story>> {
    return this.storyCommand((key, expectedVersion) =>
      this.api.setStoryImplementationMode(key, {
        expectedVersion,
        implementationMode,
        ...(reason !== '' ? { reason } : {}),
      })
    );
  }

  /** Sets the total cap: `setStoryBudget` with the new cap in nano-AIU and the reason. */
  setBudget(
    budgetNanoAiu: number,
    reason: string
  ): Promise<CommandOutcome<Story>> {
    return this.storyCommand((key, expectedVersion) =>
      this.api.setStoryBudget(key, { expectedVersion, budgetNanoAiu, reason })
    );
  }

  /**
   * Runs a command of the open voyage that answers with the story, which then becomes the truth for the page and the
   * lists. Skipped while no voyage is open.
   */
  private storyCommand(
    send: (key: string, expectedVersion: number) => Promise<ApiResult<Story>>
  ): Promise<CommandOutcome<Story>> {
    const key = this.key();
    if (key === null) return Promise.resolve({ kind: 'skipped' });
    return this.commands.run((expectedVersion) => send(key, expectedVersion), {
      onOk: (story) => this.store.accept(story),
    });
  }

  private close(): void {
    this.opened.set(null);
    this.lineageState.set(null);
    const held = this.held();
    if (held === null) return;
    held.handle.release();
    this.held.set(null);
  }
}

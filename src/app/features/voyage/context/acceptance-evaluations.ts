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
import type {
  EvaluateAvailability,
  StoryEvaluation,
  StoryEvaluations,
} from '@core/api/types';
import type { CommandOutcome } from '@core/commands/command-runner';
import { runInProgress } from '@domain/browser-runs';
import { VoyageContext } from './voyage-context';

/** How often an evaluation that is queued or running is read again: its end sends no event on the story. */
export const EVALUATION_FOLLOW_MS = 15_000;
/** How many follow reads at most, about an hour; a later event, version or reload reads it again. */
export const EVALUATION_FOLLOW_READS = 240;

/**
 * The acceptance evaluations of the voyage on screen (`getStoryEvaluations`, `ahoy-hosted` design §4 "Acceptance
 * evaluation"): the newest first, with their results and evidence. Read when the voyage opens, when its version moves
 * and when an `evaluation.*` or `deploy.*` event arrives (a lease that ends stops its evaluation); while the newest is
 * queued or running, also read every few seconds, since its end sends no event. A failed read keeps what was read
 * before. Provided by the voyage's shell, so the lease card's Evaluate and the evaluation card share one read. Reading
 * is 0 AIU; {@link evaluate} spends AIU, confirmed by the person.
 */
@Injectable()
export class AcceptanceEvaluations {
  private readonly api = inject(ApiClient);
  private readonly context = inject(VoyageContext);

  private readonly read = signal<StoryEvaluations | null>(null);
  /** Counts the reads, so that an answer a later read replaced is dropped. */
  private sequence = 0;
  private follow: ReturnType<typeof setTimeout> | null = null;
  private followsLeft = 0;
  /** Set once the voyage closes: a read still in flight then starts no new follow. */
  private destroyed = false;

  /** The id of the voyage's newest `evaluation.*` or `deploy.*` event, or null before the first. */
  private readonly lastEvent = computed(() => {
    let last: string | null = null;
    for (const event of this.context.events())
      if (
        event.type.startsWith('evaluation.') ||
        event.type.startsWith('deploy.')
      )
        last = event.id;
    return last;
  });

  private readonly target = computed(
    () => {
      const story = this.context.story();
      return story === null
        ? null
        : { key: story.key, version: story.version, event: this.lastEvent() };
    },
    {
      equal: (a, b) =>
        a?.key === b?.key && a?.version === b?.version && a?.event === b?.event,
    }
  );

  /** The voyage's evaluations, newest first; empty until read, or when they were read for another voyage. */
  readonly evaluations = computed((): readonly StoryEvaluation[] => {
    const read = this.read();
    return read !== null && read.key === this.context.key()
      ? read.evaluations
      : [];
  });

  /**
   * Whether Evaluate would be taken now, as last read: the lease holding a slot for the story and why not (this server
   * has no acceptance phase, the slot's environment cannot be opened, the plan's criteria, one in progress); null
   * until read.
   */
  readonly availability = computed((): EvaluateAvailability | null => {
    const read = this.read();
    return read !== null && read.key === this.context.key()
      ? read.evaluate
      : null;
  });

  /** The newest evaluation, or null when the story has none. */
  readonly latest = computed(
    (): StoryEvaluation | null => this.evaluations()[0] ?? null
  );

  /** Whether the newest evaluation is queued or running: Evaluate waits for it to end. */
  readonly inProgress = computed(() => {
    const latest = this.latest();
    return latest !== null && runInProgress(latest.status);
  });

  /**
   * Why Evaluate on `leaseId` would be refused, as last read: an evaluation in progress, or the API's reason. A reason
   * read for another lease, or an empty one, is not this lease's: null, and the API decides on the click.
   */
  blockedReason(leaseId: string): string | null {
    if (this.inProgress()) return 'An evaluation is in progress.';
    const availability = this.availability();
    if (availability === null || availability.leaseId !== leaseId) return null;
    const reason = availability.reason?.trim() ?? '';
    return reason === '' ? null : reason;
  }

  /** A command of the voyage is being sent: no second one can be sent meanwhile. */
  readonly pending = this.context.commands.pending;

  constructor() {
    effect(() => {
      const target = this.target();
      if (target !== null) untracked(() => void this.load(target.key));
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.stopFollowing();
    });
  }

  /** Reads the evaluations again; a read that is not one of the follow's starts the follow over. */
  async load(key = this.context.key(), byTheFollow = false): Promise<void> {
    this.stopFollowing();
    if (key === null || key !== this.context.key() || this.destroyed) return;
    const mine = ++this.sequence;
    const result = await this.api.getStoryEvaluations(key);
    if (mine !== this.sequence || key !== this.context.key() || this.destroyed)
      return;
    if (result.ok) this.read.set(result.value);
    if (!byTheFollow) this.followsLeft = EVALUATION_FOLLOW_READS;
    this.followRunning(key);
  }

  /**
   * Evaluate: tests the story's acceptance criteria in the slot of its ready lease, spending AIU up to the `acceptance`
   * phase's cap, confirmed by the person. One command at a time with the voyage's others; read again whatever the
   * answer.
   */
  async evaluate(leaseId: string): Promise<CommandOutcome<StoryEvaluation>> {
    const key = this.context.key();
    if (key === null) return { kind: 'skipped' };
    return this.context.commands.run(async () => {
      const result = await this.api.evaluateSlotLease(leaseId);
      if (result.ok) this.put(key, result.value);
      await this.load(key);
      return result;
    });
  }

  /** Puts the evaluation just queued in front of the story's, so the card shows it before the next read. */
  private put(key: string, evaluation: StoryEvaluation): void {
    const read = this.read();
    const current = read?.key === key ? read : null;
    this.read.set({
      key,
      evaluate: current?.evaluate ?? {
        leaseId: evaluation.leaseId,
        reason: null,
      },
      evaluations: [
        evaluation,
        ...(current?.evaluations ?? []).filter(
          (e) => e.runId !== evaluation.runId
        ),
      ],
    });
  }

  /** Reads again after a while, as long as the newest evaluation is queued or running and reads are left. */
  private followRunning(key: string): void {
    this.stopFollowing();
    if (this.destroyed || !this.inProgress() || this.followsLeft <= 0) return;
    this.follow = setTimeout(() => {
      this.follow = null;
      this.followsLeft--;
      void this.load(key, true);
    }, EVALUATION_FOLLOW_MS);
  }

  private stopFollowing(): void {
    if (this.follow !== null) clearTimeout(this.follow);
    this.follow = null;
  }
}

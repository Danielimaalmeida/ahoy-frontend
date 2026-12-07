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
import type { ApiResult } from '@core/api/api-error';
import type { SlotLease, StoryDeployTargets } from '@core/api/types';
import type { CommandOutcome } from '@core/commands/command-runner';
import { MeStore } from '@core/stores/me-store';
import { holdsSlot, mayChangeLease } from '@domain/slot-deploys';
import { VoyageContext } from './voyage-context';

/** How often a lease that is queued or deploying is read again, and for how many reads at most (about 40 minutes). */
export const LEASE_FOLLOW_MS = 15_000;
export const LEASE_FOLLOW_READS = 160;

/**
 * The slot deploys of the voyage on screen (`getStoryDeployTargets`, `ahoy-hosted` design §4 "Deploys"): the Deploy
 * menu's slots with how each stands, Any free slot, and the story's newest lease for the lease card. Read when the
 * voyage opens, when its version moves and when a `deploy.*` event arrives (the reconciler's dispatch, readiness,
 * failure or release, none of which moves the version); while the lease is queued or deploying, also read every few
 * seconds, in case the event stream is down. A failed read keeps what was read before. Provided by the voyage's shell,
 * so the header's Deploy menu and the lease card share one read. 0 AIU.
 */
@Injectable()
export class SlotDeploys {
  private readonly api = inject(ApiClient);
  private readonly context = inject(VoyageContext);
  private readonly me = inject(MeStore);

  private readonly read = signal<StoryDeployTargets | null>(null);
  /** The newest lease the story has had, ended or not, as last read or answered. */
  private readonly newest = signal<SlotLease | null>(null);
  /** Counts the reads, so that an answer a later read replaced is dropped. */
  private sequence = 0;
  private follow: ReturnType<typeof setTimeout> | null = null;
  private followsLeft = 0;
  /** A command was answered and the reads that follow it are still going: no other command may start. */
  private readonly refreshing = signal(false);
  /** Set once the voyage closes: a read still in flight then starts no new follow. */
  private destroyed = false;

  /** The id of the voyage's newest `deploy.*` event, or null before the first. */
  private readonly lastDeployEvent = computed(() => {
    let last: string | null = null;
    for (const event of this.context.events())
      if (event.type.startsWith('deploy.')) last = event.id;
    return last;
  });

  private readonly target = computed(
    () => {
      const story = this.context.story();
      return story === null
        ? null
        : {
            key: story.key,
            version: story.version,
            event: this.lastDeployEvent(),
          };
    },
    {
      equal: (a, b) =>
        a?.key === b?.key && a?.version === b?.version && a?.event === b?.event,
    }
  );

  /** What was read for the voyage on screen; null until then, or when it was read for another voyage. */
  readonly targets = computed((): StoryDeployTargets | null => {
    const read = this.read();
    return read !== null && read.key === this.context.key() ? read : null;
  });

  /**
   * The lease the card shows: the one holding a slot, else the story's newest when it failed (so the person reads why);
   * null when there is none or the newest was released.
   */
  readonly lease = computed((): SlotLease | null => {
    const key = this.context.key();
    const current = this.targets()?.current ?? null;
    if (current !== null && current.storyKey === key) return current;
    const newest = this.newest();
    return newest !== null &&
      newest.storyKey === key &&
      (newest.state === 'failed' ||
        (this.targets() === null && holdsSlot(newest.state)))
      ? newest
      : null;
  });

  /**
   * Whether the person may release or extend the lease on the card: who asked for it, the story's owner or an admin.
   * True until the person is read, so that the API decides.
   */
  readonly canChange = computed((): boolean => {
    const lease = this.lease();
    if (lease === null) return false;
    const me = this.me.me();
    return mayChangeLease(
      lease.requestedBy,
      this.context.story()?.owner ?? null,
      me === null ? null : { actor: me.actor, admin: me.admin }
    );
  });

  /** A deploy, release or extension is being asked for: no second one can be sent meanwhile. */
  readonly pending = computed(
    () => this.context.commands.pending() || this.refreshing()
  );

  constructor() {
    effect(() => {
      const target = this.target();
      if (target !== null) untracked(() => void this.load(target.key));
    });
    void this.me.load();
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.stopFollowing();
    });
  }

  /**
   * Reads the menu and the newest lease again; a read that is not one of the follow's starts the follow over. Only the
   * voyage on screen is read: a key that is not the current one sends nothing, and an answer that arrives after the
   * voyage changed is dropped.
   */
  async load(key = this.context.key(), following = false): Promise<void> {
    if (key === null || key !== this.context.key()) return;
    this.stopFollowing();
    const mine = ++this.sequence;
    const [targets, deploys] = await Promise.all([
      this.api.getStoryDeployTargets(key),
      this.api.getStoryDeploys(key),
    ]);
    if (mine !== this.sequence || key !== this.context.key()) return;
    if (targets.ok) this.read.set(targets.value);
    if (deploys.ok) this.newest.set(deploys.value.leases[0] ?? null);
    if (!following) this.followsLeft = LEASE_FOLLOW_READS;
    this.followMoving(key);
  }

  /**
   * Leases a slot to the story (`any`, or a slot environment's id) and deploys its pull request branches into it,
   * confirmed by the person. One command at a time with the voyage's others; read again whatever the answer.
   */
  async request(target: string): Promise<CommandOutcome<SlotLease>> {
    return this.leaseCommand((key) =>
      this.api.requestDeploy(key, { target, confirm: true })
    );
  }

  /** Release now: ends the lease; its slot is free at once. */
  async release(leaseId: string): Promise<CommandOutcome<SlotLease>> {
    return this.leaseCommand(() => this.api.releaseSlotLease(leaseId));
  }

  /** Extend: adds one lease length to a ready lease, never past the slots' daily end. */
  async extend(leaseId: string): Promise<CommandOutcome<SlotLease>> {
    return this.leaseCommand(() => this.api.extendSlotLease(leaseId));
  }

  private async leaseCommand(
    send: (key: string) => Promise<ApiResult<SlotLease>>
  ): Promise<CommandOutcome<SlotLease>> {
    const key = this.context.key();
    if (key === null || this.refreshing()) return { kind: 'skipped' };
    const outcome = await this.context.commands.run(() => send(key));
    if (outcome.kind === 'skipped' || key !== this.context.key())
      return outcome;
    // The runner is free as soon as the request is answered; the lock holds until the reads below are in.
    this.refreshing.set(true);
    try {
      if (outcome.kind === 'ok') this.apply(outcome.value);
      await this.load(key);
    } finally {
      this.refreshing.set(false);
    }
    return outcome;
  }

  /** Takes a lease a command answered as the truth, so that a read that fails cannot undo it. */
  private apply(lease: SlotLease): void {
    // Drops any read still in flight: it began before the command and may show the lease as it was.
    this.sequence++;
    this.newest.set(lease);
    const read = this.read();
    if (read !== null && read.key === lease.storyKey)
      this.read.set({
        ...read,
        current: holdsSlot(lease.state) ? lease : null,
      });
  }

  /** Reads again after a while, as long as the lease is queued or deploying and reads are left. */
  private followMoving(key: string): void {
    this.stopFollowing();
    const lease = this.lease();
    const moving =
      lease !== null &&
      holdsSlot(lease.state) &&
      lease.state !== 'ready' &&
      this.targets()?.dispatchable === true;
    if (this.destroyed || !moving || this.followsLeft <= 0) return;
    this.follow = setTimeout(() => {
      this.follow = null;
      this.followsLeft--;
      void this.load(key, true);
    }, LEASE_FOLLOW_MS);
  }

  private stopFollowing(): void {
    if (this.follow !== null) clearTimeout(this.follow);
    this.follow = null;
  }
}

import { Component, computed, inject, signal } from '@angular/core';
import type { SlotLease, SlotLeaseState } from '@core/api/types';
import type { CommandOutcome } from '@core/commands/command-runner';
import {
  clockTime,
  deployWindowMinutes,
  leaseStateLabel,
  minutesSince,
  shortCommit,
} from '@domain/slot-deploys';
import { Button } from '@ui/button/button';
import { Panel, PanelBody, PanelHead } from '@ui/panel/panel';
import { CLOCK } from '@ui/pipes/clock';
import { Nowrap, Table } from '@ui/table/table';
import { ToastService } from '@ui/toast/toast';
import { commandErrorView } from '@core/commands/command-error';
import { AcceptanceEvaluations } from '../context/acceptance-evaluations';
import { SlotDeploys } from '../context/slot-deploys';
import { VoyageDialogs } from '../dialogs/voyage-dialogs';

/**
 * The story's slot lease as a card under the header (`ahoy-hosted` design §4 "Deploys"): where it is (queued,
 * deploying, ready or failed), the slot and its link, the run, the branches with the commit the slot runs, when it
 * ends, **Evaluate** on a ready lease for anyone (it tests the acceptance criteria in the slot, confirmed since it
 * spends AIU, one evaluation at a time; inactive with the reason when it would be refused), and **Extend** and **Release now**, offered only to who asked for the lease,
 * the story's owner or an admin (the API refuses anyone else). A failed lease says why and that the slot is free again. Shown while the story holds
 * a slot, or its newest lease failed. 0 AIU.
 */
@Component({
  selector: 'ah-lease-card',
  imports: [Button, Nowrap, Panel, PanelBody, PanelHead, Table],
  styles: `
    :host {
      display: contents;
    }
    .lease__url {
      margin: 0 0 var(--space-2);
      overflow-wrap: anywhere;
    }
    .lease__steps {
      margin: 0;
      padding-left: var(--space-4);
    }
    .lease__steps li {
      overflow-wrap: anywhere;
    }
    .lease__actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
    }
    .lease__error {
      margin: 0;
      overflow-wrap: anywhere;
    }
  `,
  template: `
    @if (view(); as v) {
      <ah-panel>
        <ah-panel-head [heading]="v.heading" [subtitle]="v.subtitle">
          <span [class]="'ah-badge ah-badge--' + v.badge"
            ><i class="ah-badge__dot"></i>{{ v.stateLabel }}</span
          >
        </ah-panel-head>
        <ah-panel-body>
          @if (v.lease.state !== 'failed') {
            <p class="lease__url">
              {{ v.lease.slotKey }}:
              <a [href]="v.lease.baseUrl" target="_blank" rel="noopener">{{
                v.lease.baseUrl
              }}</a>
              @if (v.lease.state !== 'ready') {
                <span class="ah-hint">
                  (it runs the new branches once the deploy is ready)</span
                >
              }
            </p>
          }
          @switch (v.lease.state) {
            @case ('queued') {
              <p class="ah-hint">
                @if (dispatchable()) {
                  {{ v.lease.slotKey }} is reserved. Ahoy starts
                  {{ v.lease.workflow }} on its next pass.
                } @else {
                  {{ v.lease.slotKey }} is reserved, but this deployment's
                  reconciler reads no real GitHub, so the deploy stays queued.
                }
              </p>
            }
            @case ('deploying') {
              <ol class="lease__steps" aria-label="Deploy steps">
                <li>Slot reserved: {{ v.lease.slotKey }}</li>
                <li>
                  Workflow started: {{ v.lease.workflow }}
                  @if (v.lease.runUrl; as run) {
                    · <a [href]="run" target="_blank" rel="noopener">its run</a>
                  }
                </li>
                <li>
                  Waiting for {{ v.lease.slotKey }} to show the lease and the
                  commits ({{ v.waited }})
                  @if (v.lease.lastCheck; as last) {
                    <div class="ah-hint">Last read: {{ last }}</div>
                  }
                </li>
              </ol>
            }
            @case ('failed') {
              <p class="lease__error">
                {{ v.lease.error ?? 'The deploy failed.' }}
              </p>
              @if (v.lease.runUrl; as run) {
                <a [href]="run" target="_blank" rel="noopener">See its run</a>
              }
              <p class="ah-hint">
                {{ v.lease.slotKey }} is free again. Deploy from the menu to try
                again.
              </p>
            }
          }
          @if (v.lease.state !== 'failed') {
            <table ahTable aria-label="Branches deployed">
              <thead>
                <tr>
                  <th scope="col">Repository</th>
                  <th scope="col">Branch</th>
                  <th scope="col" ahNowrap>Commit running</th>
                </tr>
              </thead>
              <tbody>
                @for (r of v.lease.repositories; track r.key) {
                  <tr>
                    <th scope="row">{{ r.key }}</th>
                    <td class="ah-mono">{{ r.branch }}</td>
                    <td ahNowrap class="ah-mono">
                      {{ commit(r.commitFound) }}
                    </td>
                  </tr>
                }
                <tr>
                  <th scope="row">Other services</th>
                  <td class="ah-mono">main</td>
                  <td ahNowrap class="ah-hint">not checked</td>
                </tr>
              </tbody>
            </table>
            <div class="lease__actions">
              @if (v.lease.state === 'ready') {
                <a
                  ahButton
                  [href]="v.lease.baseUrl"
                  target="_blank"
                  rel="noopener"
                  >Open {{ v.lease.slotKey }}</a
                >
                <button
                  type="button"
                  ahButton
                  [attr.aria-disabled]="
                    pending() || evaluateBlocked() !== null ? 'true' : null
                  "
                  [attr.aria-describedby]="
                    evaluateBlocked() !== null ? 'lease-evaluate-why' : null
                  "
                  [attr.title]="evaluateBlocked()"
                  (click)="evaluate(v.lease)"
                >
                  Evaluate
                </button>
                @if (evaluateBlocked(); as why) {
                  <span id="lease-evaluate-why" class="ah-hint">{{ why }}</span>
                }
                @if (canChange()) {
                  <button
                    type="button"
                    ahButton
                    [attr.aria-disabled]="pending() ? 'true' : null"
                    (click)="extend(v.lease)"
                  >
                    Extend
                  </button>
                }
              }
              @if (canChange()) {
                <button
                  type="button"
                  ahButton="danger-outline"
                  [attr.aria-disabled]="pending() ? 'true' : null"
                  (click)="release(v.lease)"
                >
                  {{
                    v.lease.state === 'ready'
                      ? 'Release now'
                      : 'Cancel and release'
                  }}
                </button>
              } @else {
                <span class="ah-hint"
                  >Only {{ v.requester }}, the story's owner or an admin can
                  extend or release it.</span
                >
              }
              @if (error(); as e) {
                <span class="ah-hint" role="alert">{{ e }}</span>
              }
            </div>
          }
        </ah-panel-body>
      </ah-panel>
    }
  `,
})
export class LeaseCard {
  private readonly deploys = inject(SlotDeploys);
  private readonly evaluations = inject(AcceptanceEvaluations);
  private readonly dialogs = inject(VoyageDialogs);
  private readonly toasts = inject(ToastService);
  private readonly clock = inject(CLOCK);
  private readonly lastError = signal<string | null>(null);

  protected readonly pending = this.deploys.pending;
  protected readonly canChange = this.deploys.canChange;
  /**
   * Why Evaluate is inactive on the card's lease, shown beside it and as its tooltip: an evaluation in progress, or the
   * API's reason it would be refused (this server or the slot's environment not set up for it, the plan's criteria);
   * null when it may be pressed. A reason the API gave for another lease is not this one's: the API decides then.
   */
  protected readonly evaluateBlocked = computed((): string | null => {
    if (this.evaluations.inProgress()) return 'An evaluation is in progress.';
    const lease = this.deploys.lease();
    const availability = this.evaluations.availability();
    if (lease === null || availability === null) return null;
    return availability.leaseId === lease.id ? availability.reason : null;
  });
  protected readonly dispatchable = computed(
    () => this.deploys.targets()?.dispatchable === true
  );
  protected readonly error = this.lastError.asReadonly();

  protected readonly view = computed(() => {
    const lease = this.deploys.lease();
    if (lease === null) return null;
    return {
      lease,
      stateLabel: leaseStateLabel(lease.state),
      badge: LEASE_BADGES[lease.state],
      requester: lease.requestedByName ?? lease.requestedBy,
      heading: headingOf(lease),
      subtitle: subtitleOf(lease),
      waited: waitedText(lease, this.clock()),
    };
  });

  protected commit(found: string | null): string {
    return found === null ? 'not yet' : shortCommit(found);
  }

  protected async extend(lease: SlotLease): Promise<void> {
    if (this.pending()) return;
    const outcome = await this.deploys.extend(lease.id);
    this.report(outcome, (l) =>
      l.endsAt === null
        ? `${l.slotKey} extended.`
        : `${l.slotKey} is yours until ${clockTime(l.endsAt)}.`
    );
  }

  /** Evaluate: confirms the spend in a dialog, which queues the evaluation; the evaluation card shows how it goes. */
  protected evaluate(lease: SlotLease): void {
    if (this.pending() || this.evaluateBlocked() !== null) return;
    this.dialogs.evaluate({
      evaluations: this.evaluations,
      storyKey: lease.storyKey,
      leaseId: lease.id,
      slotKey: lease.slotKey,
    });
  }

  protected async release(lease: SlotLease): Promise<void> {
    if (this.pending()) return;
    const outcome = await this.deploys.release(lease.id);
    this.report(outcome, (l) => `${l.slotKey} released.`);
  }

  private report(
    outcome: CommandOutcome<SlotLease>,
    done: (lease: SlotLease) => string
  ): void {
    if (outcome.kind === 'skipped') return;
    if (outcome.kind === 'ok') {
      this.lastError.set(null);
      this.toasts.show(done(outcome.value));
      return;
    }
    const view = commandErrorView(outcome);
    this.lastError.set(view === null ? null : (view.text ?? view.heading));
  }
}

/** The bundle's badge colour for each lease state; the state is always written beside it, never shown by colour alone. */
const LEASE_BADGES: Readonly<Record<SlotLeaseState, string>> = {
  queued: 'queued',
  deploying: 'running',
  ready: 'done',
  failed: 'halted',
  released: 'queued',
};

function headingOf(lease: SlotLease): string {
  switch (lease.state) {
    case 'queued':
    case 'deploying':
      return `Deploy to ${lease.slotKey}`;
    case 'ready':
      return lease.endsAt === null
        ? `Running on ${lease.slotKey}`
        : `Running on ${lease.slotKey} until ${clockTime(lease.endsAt)}`;
    case 'failed':
      return `Deploy to ${lease.slotKey} did not finish`;
    case 'released':
      return `${lease.slotKey} released`;
  }
}

function subtitleOf(lease: SlotLease): string {
  const who = lease.requestedByName ?? lease.requestedBy;
  return `Asked ${clockTime(lease.requestedAt)} by ${who}`;
}

function waitedText(lease: SlotLease, now: Date): string {
  const since = lease.dispatchedAt ?? lease.requestedAt;
  const waited = minutesSince(since, now);
  const window = deployWindowMinutes(lease.dispatchedAt, lease.deployDeadline);
  return window === null ? `${waited} min` : `${waited} of ${window} min`;
}

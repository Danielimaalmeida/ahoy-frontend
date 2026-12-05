import { Component, computed, inject, signal } from '@angular/core';
import type { SlotLease } from '@core/api/types';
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
import { SlotDeploys } from '../context/slot-deploys';

/**
 * The story's slot lease as a card under the header (`ahoy-hosted` design §4 "Deploys"): where it is (queued,
 * deploying, ready or failed), the slot and its link, the run, the branches with the commit the slot runs, when it
 * ends, and **Extend** and **Release now**. A failed lease says why and that the slot is free again. Shown while the
 * story holds a slot, or its newest lease failed. 0 AIU.
 */
@Component({
  selector: 'ah-lease-card',
  imports: [Button, Nowrap, Panel, PanelBody, PanelHead, Table],
  styles: `
    :host {
      display: contents;
    }
    .lease__state {
      display: inline-block;
      padding: 2px 8px;
      border-radius: var(--radius-pill);
      font-size: 13px;
      font-weight: 600;
    }
    .lease__state--queued {
      background: var(--status-queued-bg);
      color: var(--status-queued-fg);
    }
    .lease__state--deploying {
      background: var(--status-running-bg);
      color: var(--status-running-fg);
    }
    .lease__state--ready {
      background: var(--status-done-bg);
      color: var(--status-done-fg);
    }
    .lease__state--failed {
      background: var(--status-halted-bg);
      color: var(--status-halted-fg);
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
          <span
            class="lease__state"
            [class]="'lease__state lease__state--' + v.lease.state"
            >{{ v.stateLabel }}</span
          >
        </ah-panel-head>
        <ah-panel-body>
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
                  <th>Repository</th>
                  <th>Branch</th>
                  <th ahNowrap>Commit running</th>
                </tr>
              </thead>
              <tbody>
                @for (r of v.lease.repositories; track r.key) {
                  <tr>
                    <td>{{ r.key }}</td>
                    <td class="ah-mono">{{ r.branch }}</td>
                    <td ahNowrap class="ah-mono">
                      {{ commit(r.commitFound) }}
                    </td>
                  </tr>
                }
                <tr>
                  <td>Other services</td>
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
                  [disabled]="pending()"
                  (click)="extend(v.lease)"
                >
                  Extend
                </button>
              }
              <button
                type="button"
                ahButton="danger-outline"
                [disabled]="pending()"
                (click)="release(v.lease)"
              >
                {{
                  v.lease.state === 'ready'
                    ? 'Release now'
                    : 'Cancel and release'
                }}
              </button>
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
  private readonly toasts = inject(ToastService);
  private readonly clock = inject(CLOCK);
  private readonly lastError = signal<string | null>(null);

  protected readonly pending = this.deploys.pending;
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
      heading: headingOf(lease),
      subtitle: subtitleOf(lease),
      waited: waitedText(lease, this.clock()),
    };
  });

  protected commit(found: string | null): string {
    return found === null ? 'not yet' : shortCommit(found);
  }

  protected async extend(lease: SlotLease): Promise<void> {
    const outcome = await this.deploys.extend(lease.id);
    this.report(
      outcome,
      (l) => `${l.slotKey} is yours until ${clockTime(l.endsAt ?? '')}.`
    );
  }

  protected async release(lease: SlotLease): Promise<void> {
    const outcome = await this.deploys.release(lease.id);
    this.report(outcome, (l) => `${l.slotKey} released.`);
  }

  private report(
    outcome: Awaited<ReturnType<SlotDeploys['release']>>,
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

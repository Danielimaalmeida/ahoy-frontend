import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ApiError } from '@core/api/api-error';
import type { EnvironmentRow, SlotLease } from '@core/api/types';
import {
  environmentUseProgress,
  signInLabel,
  signInTestView,
} from '@domain/environments';
import { inputsSummary } from '@domain/branch-releases';
import { clockTime, leaseStateLabel } from '@domain/slot-deploys';
import { absoluteDayTime } from '@domain/time';
import { Banner } from '@ui/banner/banner';
import { Button } from '@ui/button/button';
import { DialogService } from '@ui/dialog/dialog';
import { EmptyState } from '@ui/empty-state/empty-state';
import { Icon } from '@ui/icon/icon';
import { Panel, PanelBody, PanelHead } from '@ui/panel/panel';
import { Skeleton } from '@ui/skeleton/skeleton';
import { Table } from '@ui/table/table';
import { ToastService } from '@ui/toast/toast';
import {
  EnvironmentDeployDialog,
  type EnvironmentDeployDialogData,
} from './environment-deploy-dialog';
import {
  EnvironmentDialog,
  type EnvironmentDialogData,
} from './environment-dialog';
import { EnvironmentsSettingsStore } from './environments-settings-store';
import { SECTION_STYLES } from './section-styles';
import { settingsErrorView } from './settings-errors';
import { SettingsHistory } from './settings-history';
import {
  SlotSettingsDialog,
  type SlotSettingsDialogData,
} from './slot-settings-dialog';

/**
 * Team settings › Environments (`ahoy-hosted` design §5 "Defect reproduction"): the deployed environments a browser
 * may open to reproduce a defect, the origins it may load in each, how it signs in and whether its account may change
 * data. Every origin must be on the hosts Team settings › Defects allows. "Test sign-in" starts a run in the cluster that
 * signs in and stops, at 0 AIU, and the row then says what it found. Which environment defects are reproduced in is
 * chosen in Team settings › Defects. Each environment also says how it receives a deploy (`ahoy-hosted` design §4
 * "Deploys"): not at all, or as a slot leased to one story at a time, with its key and check URLs; the Slots panel
 * holds what every slot shares (the deploy workflow, its inputs, the lease length and the daily end), and an admin can
 * release a story's lease here. Reading and changing these is 0 AIU.
 */
@Component({
  selector: 'ah-environments-settings-page',
  imports: [
    Banner,
    Button,
    EmptyState,
    Icon,
    Panel,
    PanelBody,
    PanelHead,
    RouterLink,
    SettingsHistory,
    Skeleton,
    Table,
  ],
  providers: [EnvironmentsSettingsStore],
  styles: [
    SECTION_STYLES,
    `
      /* Positioned, so the visually hidden "Actions" heading scrolls with the table instead of widening the page. */
      .scroll {
        position: relative;
        overflow-x: auto;
      }
      td,
      th[scope='row'] {
        vertical-align: top;
      }
      .url {
        min-width: 13rem;
        overflow-wrap: anywhere;
      }
      .said {
        min-width: 6rem;
      }
      .steps {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .step {
        display: flex;
        gap: 12px;
        align-items: flex-start;
      }
      .mark {
        flex: 0 0 auto;
        display: inline-grid;
        place-items: center;
        width: 22px;
        height: 22px;
        border-radius: 50%;
        font-size: 12px;
        font-weight: 700;
        background: var(--line-soft);
        color: var(--ink-muted);
      }
      .mark--done {
        background: var(--status-done-bg);
        color: var(--status-done-fg);
      }
      .what {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .title {
        font-weight: 600;
      }
      .actions {
        white-space: nowrap;
        text-align: right;
      }
      .actions > * + * {
        margin-left: 6px;
      }
      .slots {
        display: grid;
        grid-template-columns: max-content 1fr;
        gap: 6px 16px;
        margin: 0;
      }
      .slots dt {
        color: var(--ink-muted);
      }
      .slots dd {
        margin: 0;
        overflow-wrap: anywhere;
      }
    `,
  ],
  template: `
    <div class="head">
      <h2>Environments</h2>
      <span class="ah-muted"
        >An environment is a deployed copy of your app, such as your TEST, that
        Ahoy may open in a browser. Ahoy uses it to reproduce a defect before
        trying to fix it: it signs in, follows the steps written in the Jira
        defect and says whether it saw the problem, so no voyage is spent on
        something that is not a defect. Optional: without one, defects are
        listed and started as before.</span
      >
    </div>

    @if (failure(); as problem) {
      <ah-banner
        [variant]="problem.variant"
        [heading]="problem.heading"
        [tech]="problem.tech ?? ''"
      >
        {{ problem.text }}
        <button ahButton size="sm" type="button" (click)="store.load()">
          Try again
        </button>
      </ah-banner>
    }

    @if (store.loading() && !store.page()) {
      <div
        class="ah-panel loading"
        role="status"
        aria-label="Loading the environments"
      >
        <ah-skeleton width="40%" />
        <ah-skeleton width="70%" />
      </div>
    } @else if (store.page(); as page) {
      @if (!page.canEdit) {
        <ah-banner variant="info" heading="Only admins change these">
          You can read the team settings. Ask an admin to make you one in
          People.
        </ah-banner>
      }
      @if (page.allowedHosts.length === 0) {
        <ah-banner
          variant="notice"
          heading="No host is allowed for reproductions"
        >
          No environment can be saved until an admin names the hosts a
          reproduction may reach in
          <a routerLink="/settings/defects">Team settings › Defects</a>.
        </ah-banner>
      } @else if (!page.secretsConfigured) {
        <ah-banner
          variant="notice"
          heading="Passwords cannot be saved yet"
          tech="AHOY_SECRETS_KEY is not set"
        >
          An environment that signs in with a form needs the deployment's key to
          keep its password encrypted. One without a sign-in can be added.
        </ah-banner>
      }
      @if (actionFailure(); as problem) {
        <ah-banner
          [variant]="problem.variant"
          [heading]="problem.heading"
          [tech]="problem.tech ?? ''"
        >
          {{ problem.text }}
        </ah-banner>
      }

      <div class="layout">
        <div class="main">
          @if (steps(); as progress) {
            <ah-panel>
              <ah-panel-head
                heading="Before Ahoy can reproduce a defect"
                subtitle="Three steps, the first two here."
              />
              <ah-panel-body>
                <ol class="steps" aria-label="Steps to reproduce defects">
                  <li class="step" data-step="add">
                    <span
                      class="mark"
                      [class.mark--done]="progress.added"
                      role="img"
                      [attr.aria-label]="
                        progress.added ? 'Done' : 'Step 1, to do'
                      "
                      >{{ progress.added ? '✓' : '1' }}</span
                    >
                    <div class="what">
                      <span class="title">Add the environment</span>
                      <span class="ah-muted"
                        >Where the app opens and, if it has a login, an account
                        made for Ahoy with its password. The browser opens only
                        the origins listed for the environment.</span
                      >
                    </div>
                  </li>
                  <li class="step" data-step="test">
                    <span
                      class="mark"
                      [class.mark--done]="progress.signsIn"
                      role="img"
                      [attr.aria-label]="
                        progress.signsIn ? 'Done' : 'Step 2, to do'
                      "
                      >{{ progress.signsIn ? '✓' : '2' }}</span
                    >
                    <div class="what">
                      <span class="title">Test the sign-in</span>
                      <span class="ah-muted"
                        >Ahoy opens the login page in a browser and checks that
                        the account gets in. It spends no AIU, and an
                        environment without a sign-in needs no test.</span
                      >
                    </div>
                  </li>
                  <li class="step" data-step="choose">
                    <span
                      class="mark"
                      [class.mark--done]="progress.chosen"
                      role="img"
                      [attr.aria-label]="
                        progress.chosen ? 'Done' : 'Step 3, to do'
                      "
                      >{{ progress.chosen ? '✓' : '3' }}</span
                    >
                    <div class="what">
                      <span class="title"
                        >Choose where defects are reproduced</span
                      >
                      <span class="ah-muted"
                        >In
                        <a routerLink="/settings/defects"
                          >Team settings › Defects</a
                        >, under Reproduction: Ahoy then tries each defect it
                        could fix before starting it by itself. Reproduce on a
                        defect in the <a routerLink="/docks">Backlog</a> tries
                        one when you ask.</span
                      >
                    </div>
                  </li>
                </ol>
              </ah-panel-body>
            </ah-panel>
          }
          <ah-panel>
            <ah-panel-head heading="Environments" [subtitle]="hostsLine(page)">
              @if (store.canEdit() && page.allowedHosts.length > 0) {
                <button
                  ahButton
                  size="sm"
                  type="button"
                  ahPanelActions
                  (click)="edit(null)"
                >
                  Add environment
                </button>
              }
            </ah-panel-head>
            @if (page.environments.length === 0) {
              <ah-panel-body>
                <ah-empty-state heading="No environment yet" icon="compass">
                  A defect can be reproduced once an environment is listed here
                  and chosen in Team settings › Defects.
                </ah-empty-state>
              </ah-panel-body>
            } @else {
              <div class="scroll">
                <table ahTable aria-label="Environments">
                  <thead>
                    <tr>
                      <th scope="col">Environment</th>
                      <th scope="col">Sign-in</th>
                      <th scope="col">Sign-in test</th>
                      <th scope="col">Deploy</th>
                      @if (store.canEdit()) {
                        <th scope="col"><span class="ah-sr">Actions</span></th>
                      }
                    </tr>
                  </thead>
                  <tbody>
                    @for (e of page.environments; track e.id) {
                      <tr [attr.data-environment]="e.name">
                        <th scope="row" class="url">
                          {{ e.name }}
                          <span class="ah-cell-sub ah-mono">{{
                            e.baseUrl
                          }}</span>
                          @if (e.allowedOrigins.length > 1) {
                            <span class="ah-cell-sub">and {{ others(e) }}</span>
                          }
                          @if (e.inUse) {
                            <span class="ah-cell-sub"
                              >Defects are reproduced here</span
                            >
                          }
                        </th>
                        <td class="said">
                          {{ signIn(e) }}
                          <span class="ah-cell-sub">{{
                            e.writes ? 'May change data' : 'Reads only'
                          }}</span>
                          @if (passwordLost(e)) {
                            <span class="ah-cell-sub bad"
                              ><ah-icon name="aground" [size]="12" />Password
                              needed again</span
                            >
                          }
                        </td>
                        <td class="said">
                          @let outcome = testView(e);
                          @switch (outcome.tone) {
                            @case ('ok') {
                              <span class="ok" role="status"
                                ><ah-icon name="check" [size]="12" />{{
                                  outcome.label
                                }}</span
                              >
                            }
                            @case ('bad') {
                              <span class="bad" role="status"
                                ><ah-icon name="aground" [size]="12" />{{
                                  outcome.label
                                }}</span
                              >
                            }
                            @case ('busy') {
                              <span
                                class="ah-tag ah-tag--outline"
                                role="status"
                                >{{ outcome.label }}</span
                              >
                            }
                            @default {
                              <span class="ah-muted">{{ outcome.label }}</span>
                            }
                          }
                          @if (outcome.detail) {
                            <span class="ah-cell-sub">{{
                              outcome.detail
                            }}</span>
                          }
                          @if (testedLine(e); as line) {
                            <span class="ah-cell-sub">{{ line }}</span>
                          }
                        </td>
                        <td class="said">
                          @if (e.deploy.kind === 'slot') {
                            Slot
                            <span class="ah-mono">{{ e.deploy.slotKey }}</span>
                            @if (leaseOf(e); as lease) {
                              <span class="ah-cell-sub">{{
                                leaseLine(lease)
                              }}</span>
                              @if (store.canEdit()) {
                                <button
                                  ahButton="ghost"
                                  size="sm"
                                  type="button"
                                  [attr.aria-disabled]="
                                    releasing() !== null ? 'true' : null
                                  "
                                  [attr.aria-label]="
                                    'Release ' +
                                    e.deploy.slotKey +
                                    ' from ' +
                                    lease.storyKey
                                  "
                                  (click)="release(lease)"
                                >
                                  {{
                                    releasing() === lease.id
                                      ? 'Releasing…'
                                      : 'Release'
                                  }}
                                </button>
                              }
                            } @else {
                              <span class="ah-cell-sub">Free</span>
                            }
                          } @else {
                            <span class="ah-muted">None</span>
                          }
                        </td>
                        @if (store.canEdit()) {
                          <td class="actions">
                            <button
                              ahButton="soft"
                              size="sm"
                              type="button"
                              [disabled]="e.testing || testing() !== null"
                              [attr.aria-label]="'Test sign-in of ' + e.name"
                              (click)="test(e)"
                            >
                              {{
                                testing() === e.id
                                  ? 'Starting…'
                                  : 'Test sign-in'
                              }}
                            </button>
                            <button
                              ahButton="ghost"
                              size="sm"
                              type="button"
                              [attr.aria-label]="'Deploy settings of ' + e.name"
                              (click)="editDeploy(e)"
                            >
                              Deploy
                            </button>
                            <button
                              ahButton="ghost"
                              size="sm"
                              type="button"
                              [attr.aria-label]="'Edit ' + e.name"
                              (click)="edit(e)"
                            >
                              Edit
                            </button>
                          </td>
                        }
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </ah-panel>
          <ah-panel>
            <ah-panel-head
              heading="Slots"
              subtitle="Shared by every slot. A change applies to the next lease."
            >
              @if (store.canEdit() && store.slots(); as slots) {
                <button
                  ahButton
                  size="sm"
                  type="button"
                  ahPanelActions
                  (click)="editSlots()"
                >
                  {{ slots.settings ? 'Edit slots' : 'Set up slots' }}
                </button>
              }
            </ah-panel-head>
            <ah-panel-body>
              @if (slotsFailure(); as problem) {
                <ah-banner
                  [variant]="problem.variant"
                  [heading]="problem.heading"
                  [tech]="problem.tech ?? ''"
                  >{{ problem.text }}</ah-banner
                >
              } @else if (store.slots(); as slots) {
                @if (!slots.dispatchable) {
                  <ah-banner
                    variant="notice"
                    heading="This deployment cannot start workflows"
                    >Its reconciler reads no real GitHub, so a lease stays
                    queued.</ah-banner
                  >
                }
                @if (slots.settings; as set) {
                  <dl class="slots">
                    <dt>Workflow</dt>
                    <dd class="ah-mono">
                      {{ set.repository }} · {{ set.workflow }} on {{ set.ref }}
                    </dd>
                    <dt>Inputs</dt>
                    <dd class="ah-mono">{{ inputs(set.inputs) }}</dd>
                    <dt>Lease</dt>
                    <dd>
                      {{ set.leaseMinutes }} min; the deploy may take
                      {{ set.deployTimeoutMinutes }} min
                    </dd>
                    <dt>Daily end</dt>
                    <dd>
                      @if (set.dailyEnd; as end) {
                        {{ end.time }} ({{ end.zone }})
                      } @else {
                        None
                      }
                    </dd>
                  </dl>
                } @else {
                  <p class="ah-muted">
                    No deploy workflow yet. Once it is set and an environment is
                    a slot, a story can deploy its branches to a slot from its
                    Deploy menu.
                  </p>
                }
              }
            </ah-panel-body>
          </ah-panel>
        </div>

        <aside class="side">
          <ah-settings-history
            section="Environments"
            [events]="store.history()"
            [error]="store.historyError()"
            footnote="Kept for good. A password is never recorded, only that one was set."
          />
        </aside>
      </div>
    }
  `,
})
export class EnvironmentsSettingsPage {
  protected readonly store = inject(EnvironmentsSettingsStore);
  private readonly dialogs = inject(DialogService);
  private readonly toasts = inject(ToastService);
  /** When the page opened, so a date from another year shows its year. */
  private readonly now = new Date();

  protected readonly failure = computed(() => {
    const error = this.store.loadError();
    return error === null ? null : settingsErrorView(error, 'read');
  });
  /** The id of the environment whose Test sign-in is being asked for, if any: one at a time. */
  protected readonly testing = signal<string | null>(null);
  private readonly actionError = signal<ApiError | null>(null);
  protected readonly actionFailure = computed(() => {
    const error = this.actionError();
    return error === null ? null : settingsErrorView(error);
  });

  /**
   * How far the team is from reproducing a defect, for the three steps the page explains; null once all three are
   * done, when the steps have nothing left to say.
   */
  protected readonly steps = computed(() => {
    const page = this.store.page();
    if (page === null) return null;
    const progress = environmentUseProgress(page.environments);
    return progress.added && progress.signsIn && progress.chosen
      ? null
      : progress;
  });

  /** The id of the lease being released, if any: one at a time. */
  protected readonly releasing = signal<string | null>(null);
  protected readonly slotsFailure = computed(() => {
    const error = this.store.slotsError();
    return error === null ? null : settingsErrorView(error, 'read');
  });

  constructor() {
    void this.store.load();
  }

  /** The lease that holds an environment's slot, if any. */
  protected leaseOf(row: EnvironmentRow): SlotLease | null {
    if (row.deploy.kind !== 'slot') return null;
    const key = row.deploy.slotKey.toLowerCase();
    return (
      this.store
        .slots()
        ?.holding.find((l) => l.slotKey.toLowerCase() === key) ?? null
    );
  }

  /** "PROJ-118 · Ready until 11:40", or "PROJ-118 · Deploying". */
  protected leaseLine(lease: SlotLease): string {
    const state = leaseStateLabel(lease.state);
    return lease.endsAt === null
      ? `${lease.storyKey} · ${state}`
      : `${lease.storyKey} · ${state} until ${clockTime(lease.endsAt)}`;
  }

  /** "slot=… · lease=…", or "no inputs". */
  protected inputs(values: Readonly<Record<string, string>>): string {
    return inputsSummary(values);
  }

  /** Opens how an environment receives a deploy. */
  protected editDeploy(environment: EnvironmentRow): void {
    const page = this.store.page();
    if (page === null) return;
    this.dialogs.open<boolean, EnvironmentDeployDialogData>(
      EnvironmentDeployDialog,
      {
        data: {
          store: this.store,
          allowedHosts: page.allowedHosts,
          environment,
        },
        width: '560px',
      }
    );
  }

  /** Opens the Slots block. */
  protected editSlots(): void {
    const slots = this.store.slots();
    if (slots === null) return;
    this.dialogs.open<boolean, SlotSettingsDialogData>(SlotSettingsDialog, {
      data: { store: this.store, page: slots },
      width: '600px',
    });
  }

  /** Release: ends a story's lease of a slot, so the slot is free at once. A refusal shows why. */
  protected async release(lease: SlotLease): Promise<void> {
    if (this.releasing() !== null) return;
    this.releasing.set(lease.id);
    this.actionError.set(null);
    const result = await this.store.releaseLease(lease.id);
    this.releasing.set(null);
    if (!result.ok) {
      this.actionError.set(result.error);
      return;
    }
    this.toasts.show(`${lease.slotKey} released from ${lease.storyKey}.`);
  }

  /** "A browser opens only an environment's own origins. Team settings › Defects allows: test.example.com." */
  protected hostsLine(page: {
    readonly allowedHosts: readonly string[];
  }): string {
    const own = "A browser opens only an environment's own origins.";
    return page.allowedHosts.length === 0
      ? own
      : `${own} Team settings › Defects allows: ${page.allowedHosts.join(', ')}.`;
  }

  /** "No sign-in", or "Form, as ahoy-reader". */
  protected signIn(row: EnvironmentRow): string {
    return signInLabel(row.signIn);
  }

  /** The origins after the base URL's: "https://api.test.example.com". */
  protected others(row: EnvironmentRow): string {
    return row.allowedOrigins.slice(1).join(', ');
  }

  /** Whether the saved password no longer opens with the server's key and must be typed again. */
  protected passwordLost(row: EnvironmentRow): boolean {
    return row.signIn.kind === 'form' && !row.passwordReadable;
  }

  protected testView(row: EnvironmentRow) {
    return signInTestView(row.lastTest, row.testing);
  }

  /** "15 Nov, 14:02 · Alex" under the last test's outcome; null while one runs or before the first. */
  protected testedLine(row: EnvironmentRow): string | null {
    if (row.testing || row.lastTest === null) return null;
    const who = row.lastTest.byName ?? row.lastTest.by;
    const at = this.moment(row.lastTest.at);
    return who === null ? at : `${at} · ${who}`;
  }

  /** The day and time of a change. */
  protected moment(at: string): string {
    return absoluteDayTime(at, this.now);
  }

  /** Opens the environment dialog: a new one, or one to edit. */
  protected edit(environment: EnvironmentRow | null): void {
    const page = this.store.page();
    if (page === null) return;
    this.dialogs.open<boolean, EnvironmentDialogData>(EnvironmentDialog, {
      data: {
        store: this.store,
        allowedHosts: page.allowedHosts,
        environment,
      },
      width: '560px',
    });
  }

  /** Test sign-in: starts the run; the row says "Testing…" until its outcome is read. A refusal shows why. */
  protected async test(environment: EnvironmentRow): Promise<void> {
    if (this.testing() !== null) return;
    this.testing.set(environment.id);
    this.actionError.set(null);
    const result = await this.store.test(environment.id);
    this.testing.set(null);
    if (!result.ok) {
      this.actionError.set(result.error);
      return;
    }
    this.toasts.show(
      `Testing the sign-in of ${environment.name}. It takes a minute or two.`
    );
  }
}

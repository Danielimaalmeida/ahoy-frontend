import {
  Component,
  type ElementRef,
  booleanAttribute,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { EFFORT_SOURCE_LABELS, MODEL_SOURCE_LABELS } from '@domain/models';
import type { PlanCheck } from '@domain/plan-outline';
import { Banner } from '@ui/banner/banner';
import { Button } from '@ui/button/button';
import { ChoiceCardGroup } from '@ui/choice-card/choice-card';
import { Field, FieldControl } from '@ui/field/field';
import { Panel, PanelBody, PanelHead } from '@ui/panel/panel';
import { RelativePipe } from '@ui/pipes/relative.pipe';
import { pullRequestLabel } from '../../context/pull-requests';
import { VoyageContext } from '../../context/voyage-context';
import { DecisionPackages } from './decision-packages';
import { DecisionShots } from './decision-shots';
import {
  choiceOptions,
  confirmLabel,
  decidedRecord,
  outcomeWord,
  PLAN_GATE,
} from './decision-view';
import { DECISION_REASON_MESSAGES, PlanDecision } from './plan-decision';
import { PlanDialogs } from './plan-dialogs';
import { PlanText } from './plan-text';

/**
 * "Your decision" (wireframe `PlanReview`): Approve, Send back and Reject with what each does, the reason, the model the
 * revision runs on and what it may spend. Approve is sent from here; Send back and Reject open their dialog, once the
 * reason is written. When no decision is open the panel gives way to "No decision needed now" or to the result. The
 * delivery gate's panel ("Accept the delivery?") sits above the tabs, `wide`, with the pull requests to review and the
 * delivery's words; any other gate gets the same three choices and a note that its summary is not here yet.
 */
@Component({
  selector: 'ah-decision-panel',
  host: {
    '(keydown.escape)': 'onDrawerEscape($event)',
  },
  imports: [
    Banner,
    Button,
    ChoiceCardGroup,
    DecisionPackages,
    DecisionShots,
    Field,
    FieldControl,
    Panel,
    PanelBody,
    PanelHead,
    PlanText,
    ReactiveFormsModule,
    RelativePipe,
    RouterLink,
  ],
  styleUrl: './decision-panel.scss',
  template: `
    @if (gate(); as gateKey) {
      @if (wide()) {
        <section
          id="decide"
          class="decision-bar"
          [class.decision-bar--reject]="choice() === 'reject'"
          aria-labelledby="decision-bar-heading"
        >
          <div class="decision-bar__main">
            <div class="decision-bar__lead">
              <div class="decision-bar__title-row">
                <h2 id="decision-bar-heading" class="decision-bar__title">
                  {{ heading() }}
                </h2>
                <span class="ah-api" aria-label="Gate">{{ gateKey }}</span>
              </div>
              @if (decision.kind() === 'delivery') {
                @if (pullRequests().length > 0) {
                  <p class="decision__prs">
                    <span class="ah-muted">Review before deciding:</span>&ngsp;
                    @for (pr of pullRequests(); track pr.url) {
                      <span
                        ><a
                          [href]="pr.url"
                          target="_blank"
                          rel="noopener noreferrer"
                          >{{ pr.label }}</a
                        >
                        @if (pr.state) {
                          &ngsp;<span class="ah-muted">{{ pr.state }}</span>
                        }
                      </span>
                    }
                  </p>
                } @else {
                  <p class="decision-bar__hint ah-muted">
                    {{ approveDescription() }}
                  </p>
                }
              } @else if (!decision.isPlan()) {
                <p class="decision-bar__hint ah-muted">
                  The summary of this gate arrives in a later phase. You can
                  still decide it here.
                </p>
              }
            </div>
            <div class="decision-bar__actions">
              <button
                type="button"
                ahButton="primary"
                class="decision-bar__approve"
                [attr.aria-disabled]="decision.busy() ? 'true' : null"
                (click)="approveDirectly()"
              >
                {{ approveLabel() }}
              </button>
              <button
                #sendBackBtn
                type="button"
                [ahButton]="choice() === 'send_back' ? 'soft' : 'default'"
                class="decision-bar__toggle"
                [attr.aria-expanded]="choice() === 'send_back'"
                (click)="toggleDrawer('send_back')"
              >
                Send back
              </button>
              <button
                #rejectBtn
                type="button"
                [ahButton]="choice() === 'reject' ? 'danger-outline' : 'ghost'"
                class="decision-bar__reject-btn"
                [attr.aria-expanded]="choice() === 'reject'"
                (click)="toggleDrawer('reject')"
              >
                Reject
              </button>
            </div>
          </div>

          @if (panelError(); as e) {
            <div class="decision-bar__banner">
              <ah-banner
                [variant]="e.variant"
                [heading]="e.heading"
                [tech]="e.tech ?? ''"
                announce="alert"
                >{{ e.text ?? '' }}</ah-banner
              >
            </div>
          }

          @if (needsReason()) {
            <div
              #drawerEl
              class="decision-bar__drawer"
              [class.decision-bar__drawer--reject]="choice() === 'reject'"
            >
              <p
                class="decision-bar__consequence"
                [class.decision-bar__consequence--reject]="
                  choice() === 'reject'
                "
              >
                {{ activeDescription() }}
              </p>
              <ah-field
                [label]="'Reason for ' + decision.crew()"
                required
                [hint]="
                  'Required for send back and reject. Recorded as ' +
                  decision.actor() +
                  '.'
                "
                [errorMessages]="messages"
                [errorText]="decision.reasonError()"
              >
                <textarea
                  ahInput
                  rows="3"
                  [formControl]="decision.reason"
                  (paste)="pasteShots($event)"
                ></textarea>
              </ah-field>
              @if (choice() === 'send_back' && decision.choosesPackages()) {
                <ah-decision-packages [decision]="decision" />
              }
              @if (choice() === 'send_back' && decision.takesShots()) {
                <ah-decision-shots [decision]="decision" />
              }
              @if (choice() === 'send_back') {
                <div class="decision__quote">
                  <span class="ah-hint">The revision runs on</span>
                  <span>
                    @if (model(); as m) {
                      <b class="ah-mono">{{ m }}</b
                      >&ngsp;<span class="ah-hint"
                        >for {{ slot() }} · {{ origin() }}</span
                      >&ngsp;
                    } @else {
                      <span class="ah-hint"
                        >the models of this voyage, still being read</span
                      >&ngsp;
                    }
                    <a
                      [routerLink]="['/voyages', key(), 'models']"
                      [queryParams]="{ change: slot() }"
                      >Change</a
                    >
                  </span>
                  <span class="ah-hint"
                    >Spends from the remaining {{ remaining() }} AIU, billed to
                    {{ owner() }}.</span
                  >
                </div>
              }
              <div class="decision-bar__footer">
                <button type="button" ahButton="ghost" (click)="closeDrawer()">
                  Cancel
                </button>
                <button
                  type="button"
                  [ahButton]="choice() === 'reject' ? 'danger' : 'primary'"
                  class="decision__submit"
                  [attr.aria-disabled]="
                    decision.busy() || decision.shotBusy() ? 'true' : null
                  "
                  (click)="decide()"
                >
                  {{ label() }}
                </button>
              </div>
            </div>
          }
        </section>
      } @else {
        <ah-panel id="decide">
          <ah-panel-head [heading]="heading()"
            ><span class="ah-api" aria-label="Gate">{{
              gateKey
            }}</span></ah-panel-head
          >
          <ah-panel-body>
            @if (decision.kind() === 'delivery') {
              @if (pullRequests().length > 0) {
                <p class="decision__prs">
                  <span class="ah-muted">Review before deciding:</span>&ngsp;
                  @for (pr of pullRequests(); track pr.url) {
                    <span
                      ><a
                        [href]="pr.url"
                        target="_blank"
                        rel="noopener noreferrer"
                        >{{ pr.label }}</a
                      >
                      @if (pr.state) {
                        &ngsp;<span class="ah-muted">{{ pr.state }}</span>
                      }
                    </span>
                  }
                </p>
              }
            } @else if (!decision.isPlan()) {
              <p class="ah-hint">
                The summary of this gate arrives in a later phase. You can still
                decide it here.
              </p>
            }
            @if (panelError(); as e) {
              <ah-banner
                [variant]="e.variant"
                [heading]="e.heading"
                [tech]="e.tech ?? ''"
                announce="alert"
                >{{ e.text ?? '' }}</ah-banner
              >
            }
            @if (decision.isPlan() && checks().length > 0) {
              <fieldset class="decision__checks">
                <legend class="decision__checks-head">
                  <b>Before you approve, check</b>
                  <span class="ah-muted" aria-live="polite"
                    >{{ ticked().size }} of {{ checks().length }}</span
                  >
                </legend>
                @for (check of checks(); track $index) {
                  <label class="decision__check">
                    <input
                      type="checkbox"
                      [checked]="ticked().has($index)"
                      (change)="tick($index, $any($event.target).checked)"
                    />
                    <span><ah-plan-text [text]="check.text" /></span>
                  </label>
                }
                <p class="ah-hint">
                  The checks help you read; they never block the decision.
                </p>
              </fieldset>
            }
            <ah-choice-card-group
              label="Your decision"
              [options]="options()"
              [formControl]="decision.choice"
              [row]="false"
            />
            @if (needsReason()) {
              <ah-field
                [label]="'Reason for ' + decision.crew()"
                required
                [hint]="
                  'Required for send back and reject. Recorded as ' +
                  decision.actor() +
                  '.'
                "
                [errorMessages]="messages"
                [errorText]="decision.reasonError()"
              >
                <textarea
                  ahInput
                  rows="4"
                  [formControl]="decision.reason"
                  (paste)="pasteShots($event)"
                ></textarea>
              </ah-field>
              @if (choice() === 'send_back' && decision.choosesPackages()) {
                <ah-decision-packages [decision]="decision" />
              }
              @if (choice() === 'send_back' && decision.takesShots()) {
                <ah-decision-shots [decision]="decision" />
              }
            }
            @if (choice() === 'send_back') {
              <div class="decision__quote">
                <span class="ah-hint">The revision runs on</span>
                <span>
                  @if (model(); as m) {
                    <b class="ah-mono">{{ m }}</b
                    >&ngsp;<span class="ah-hint"
                      >for {{ slot() }} · {{ origin() }}</span
                    >&ngsp;
                  } @else {
                    <span class="ah-hint"
                      >the models of this voyage, still being read</span
                    >&ngsp;
                  }
                  <a
                    [routerLink]="['/voyages', key(), 'models']"
                    [queryParams]="{ change: slot() }"
                    >Change</a
                  >
                </span>
                <span class="ah-hint"
                  >Spends from the remaining {{ remaining() }} AIU, billed to
                  {{ owner() }}.</span
                >
              </div>
            }
            <button
              type="button"
              [ahButton]="choice() === 'reject' ? 'danger' : 'primary'"
              class="decision__submit"
              [disabled]="choice() === null"
              [attr.aria-disabled]="
                decision.busy() || decision.shotBusy() ? 'true' : null
              "
              (click)="decide()"
            >
              {{ label() }}
            </button>
          </ah-panel-body>
        </ah-panel>
      }
    } @else {
      <ah-panel>
        <ah-panel-head heading="Your decision" />
        <ah-panel-body>
          @if (settled(); as s) {
            <p class="decision__result">
              <b>{{ s.word }}</b> by {{ s.actor }} ·
              <span [title]="s.at">{{ s.at | ahRelative }}</span>
            </p>
            @if (s.reason !== null) {
              <p class="decision__quote">“{{ s.reason }}”</p>
            }
          } @else {
            <p class="ah-muted">No decision needed now.</p>
          }
        </ah-panel-body>
      </ah-panel>
    }
  `,
})
export class DecisionPanel {
  /** The delivery's layout above the tabs: the cards side by side and the button at the end, not full width. */
  readonly wide = input(false, { transform: booleanAttribute });

  /** What the plan asks the approver to check; ticking them is only a reading aid and decides nothing. */
  readonly checks = input<readonly PlanCheck[]>([]);

  private readonly context = inject(VoyageContext);
  private readonly dialogs = inject(PlanDialogs);
  private readonly drawerEl = viewChild<ElementRef<HTMLElement>>('drawerEl');
  private readonly sendBackBtn =
    viewChild<ElementRef<HTMLButtonElement>>('sendBackBtn');
  private readonly rejectBtn =
    viewChild<ElementRef<HTMLButtonElement>>('rejectBtn');

  protected readonly decision = inject(PlanDecision);
  protected readonly ticked = signal<ReadonlySet<number>>(new Set());
  protected readonly messages = DECISION_REASON_MESSAGES;
  protected readonly gate = this.context.gateKey;
  protected readonly choice = signal(this.decision.choice.value);
  protected readonly key = computed(() => this.context.key() ?? '');
  protected readonly owner = this.decision.owner;
  protected readonly remaining = this.decision.remaining;
  protected readonly needsReason = computed(
    () => this.choice() === 'send_back' || this.choice() === 'reject'
  );
  protected readonly panelError = computed(() =>
    this.decision.surface() === 'panel' ? this.decision.error() : null
  );

  protected readonly options = computed(() =>
    choiceOptions(
      this.decision.crew(),
      this.context.revisionRound(),
      this.context.revisionCeiling(),
      this.decision.kind()
    )
  );

  protected readonly label = computed(() => {
    const choice = this.choice();
    if (choice !== null && this.decision.shotBusy())
      return 'Waiting for the screenshot…';
    return choice === null
      ? 'Choose a decision'
      : confirmLabel(choice, this.decision.crew(), this.decision.kind());
  });

  /** The 1-click primary approval label for the compact bar ("Accept delivery" / "Approve"). */
  protected readonly approveLabel = computed(() =>
    confirmLabel('approve', this.decision.crew(), this.decision.kind())
  );

  /** Consequence copy for approving, shown when no PR links are present on the compact bar. */
  protected readonly approveDescription = computed(
    () => this.options().find((o) => o.value === 'approve')?.description ?? ''
  );

  /** Consequence copy for the currently expanded drawer (`send_back` or `reject`). */
  protected readonly activeDescription = computed(() => {
    const c = this.choice();
    return this.options().find((o) => o.value === c)?.description ?? '';
  });

  /** "Approve the plan?" at the plan gate, "Accept the delivery?" at the delivery's, "Your decision" elsewhere. */
  protected readonly heading = computed(() => {
    switch (this.decision.kind()) {
      case 'plan':
        return 'Approve the plan?';
      case 'delivery':
        return 'Accept the delivery?';
      default:
        return 'Your decision';
    }
  });

  /** The slot a send-back runs on, for "for planning" and the Change link. */
  protected readonly slot = computed(
    () => this.decision.revisionSlot() ?? 'planning'
  );

  /** The pull requests the delivery is made of, to review before deciding. */
  protected readonly pullRequests = computed(() =>
    (this.context.state()?.pullRequests ?? []).map((pr) => ({
      url: pr.url,
      label: pullRequestLabel(pr),
      state: pr.state?.toLowerCase() ?? null,
    }))
  );

  protected readonly model = this.decision.model;

  /** Where the planning model and effort come from: "Chosen for this voyage", or both sources when they differ. */
  protected readonly origin = computed(() => {
    const slot = this.decision.planningSlot();
    if (slot === null) return '';
    const model = MODEL_SOURCE_LABELS[slot.modelSource];
    const effort = EFFORT_SOURCE_LABELS[slot.effortSource];
    return model === effort ? model : `${model} · effort: ${effort}`;
  });

  /** What was decided at the plan gate, for when no decision is open. */
  protected readonly settled = computed(() => {
    const record = decidedRecord(this.decision.records(), PLAN_GATE);
    const word = record === null ? null : outcomeWord(record.outcome);
    if (record === null || word === null) return null;
    const label = word.charAt(0).toUpperCase() + word.slice(1);
    return {
      word: label,
      actor: record.actor,
      at: record.createdAt,
      reason: record.message,
    };
  });

  constructor() {
    this.decision.choice.valueChanges.subscribe((choice) =>
      this.choice.set(choice)
    );
  }

  /** Pasted images go to the screenshots only with Send back; with Reject they are not wanted, nor stopped. */
  protected pasteShots(event: ClipboardEvent): void {
    if (this.choice() === 'send_back') this.decision.paste(event);
  }

  protected tick(index: number, on: boolean): void {
    this.ticked.update((now) => {
      const next = new Set(now);
      if (on) next.add(index);
      else next.delete(index);
      return next;
    });
  }

  /** Toggles the inline Send back or Reject drawer on the compact delivery bar. */
  protected toggleDrawer(mode: 'send_back' | 'reject'): void {
    const next = this.decision.choice.value === mode ? null : mode;
    this.decision.clearOutcome();
    this.decision.choice.setValue(next);
  }

  /** Closes the inline drawer on the compact delivery bar. */
  protected closeDrawer(): void {
    this.decision.clearOutcome();
    this.decision.choice.setValue(null);
  }

  /** Dismisses the inline drawer on Escape and restores focus to the opening toggle button. */
  protected onDrawerEscape(event: Event): void {
    const drawer = this.drawerEl()?.nativeElement;
    if (
      !drawer ||
      !(event.target instanceof Node) ||
      !drawer.contains(event.target)
    ) {
      return;
    }
    event.stopPropagation();
    const was = this.choice();
    this.closeDrawer();
    const trigger = was === 'reject' ? this.rejectBtn() : this.sendBackBtn();
    trigger?.nativeElement.focus();
  }

  /** One-click approval from the compact delivery bar. */
  protected async approveDirectly(): Promise<void> {
    if (this.decision.busy()) return;
    await this.decision.submit('approve', 'panel');
  }

  /** Approve goes out from here; Send back and Reject open their dialog, once the reason is written. */
  protected async decide(): Promise<void> {
    const choice = this.decision.choice.value;
    if (choice === null || this.decision.busy() || this.decision.shotBusy())
      return;
    if (choice === 'approve') {
      await this.decision.submit('approve', 'panel');
      return;
    }
    if (!this.decision.reasonOk(choice)) return;
    this.decision.clearOutcome();
    if (choice === 'send_back')
      this.dialogs.sendBack(this.context, this.decision);
    else this.dialogs.reject(this.context, this.decision);
  }
}

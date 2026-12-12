import { Component, computed, inject, signal } from '@angular/core';
import type { SlotLease, StoryEvaluation } from '@core/api/types';
import {
  criteriaTally,
  criterionRows,
  evaluationView,
} from '@domain/evaluations';
import { Button } from '@ui/button/button';
import { RelativePipe } from '@ui/pipes/relative.pipe';
import { AcceptanceEvaluations } from '../context/acceptance-evaluations';
import { SlotDeploys } from '../context/slot-deploys';
import { VoyageContext } from '../context/voyage-context';
import { VoyageDialogs } from '../dialogs/voyage-dialogs';
import { EvaluationDetails, resultBadgeClass } from './evaluation-details';

/** "Alex Example", or the actor when the person's name is unknown. */
function askedBy(evaluation: StoryEvaluation): string {
  return evaluation.startedByName ?? evaluation.startedBy;
}

/**
 * The story's acceptance evaluations as a collapsible card in the voyage right rail (`ahoy-hosted` design §4
 * "Acceptance evaluation"): the newest in full (`ah-evaluation-details`), with card-level collapse/expand following the
 * native `ah-pr-comments-panel` chevron-left header pattern and an inline Re-evaluate action when a ready slot lease is
 * held, then the earlier ones the API lists (up to 19 more), each opened in place. An earlier one's screenshots are
 * read only once it is opened. Shown once the story has an evaluation. 0 AIU.
 */
@Component({
  selector: 'ah-evaluation-card',
  imports: [Button, EvaluationDetails, RelativePipe],
  styles: `
    :host {
      display: contents;
    }
    .evaluations__head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 8px;
    }
    .evaluations__head--closed {
      border-bottom: 0;
    }
    .evaluations__title {
      margin: 0;
    }
    .evaluations__toggle {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1\\.5);
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }
    .evaluations__toggle:focus-visible {
      outline: 2px solid var(--focus);
      outline-offset: 2px;
      border-radius: var(--radius-sm);
    }
    .evaluations__chevron {
      width: 16px;
      height: 16px;
      fill: none;
      stroke: var(--ink-muted);
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    [aria-expanded='true'] .evaluations__chevron {
      transform: rotate(90deg);
    }
    @media (prefers-reduced-motion: no-preference) {
      .evaluations__chevron {
        transition: transform 0.15s;
      }
    }
    .evaluations__tally-pill {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      border-radius: var(--radius-pill);
      background: var(--surface-sunken);
      color: var(--ink-soft);
      font-size: 11.5px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .evaluations__actions {
      margin-left: auto;
    }
    .evaluations__meta {
      margin: 0;
      color: var(--ink-muted);
      font-size: 12px;
    }
    .evaluations__earlier {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin: 8px 0 0;
      padding: 0;
      list-style: none;
    }
    .evaluations__section-title {
      margin: 14px 0 0;
      padding-top: 10px;
      border-top: 1px solid var(--line-soft);
      color: var(--ink-muted);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.03em;
      text-transform: uppercase;
    }
    .evaluations__summary {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      overflow-wrap: anywhere;
      cursor: pointer;
    }
    .evaluations__earlier ah-evaluation-details {
      padding: 10px 0 0 16px;
    }
  `,
  template: `
    @if (latest(); as e) {
      <section class="ah-panel" aria-labelledby="acceptance-evaluation-title">
        <div
          class="ah-panel__head evaluations__head"
          [class.evaluations__head--closed]="collapsed()"
        >
          <h2
            class="ah-panel__title evaluations__title"
            id="acceptance-evaluation-title"
          >
            <button
              type="button"
              class="evaluations__toggle"
              aria-controls="acceptance-evaluation-body"
              [attr.aria-expanded]="!collapsed()"
              (click)="toggleCollapsed()"
            >
              <svg
                class="evaluations__chevron"
                viewBox="0 0 24 24"
                aria-hidden="true"
                focusable="false"
              >
                <path d="M9 6l6 6-6 6" />
              </svg>
              Acceptance evaluation
            </button>
          </h2>
          <span [class]="badgeClass(view(e).tone)"
            ><i class="ah-badge__dot" aria-hidden="true"></i
            >{{ view(e).label }}</span
          >
          @if (collapsed() && latestTally()) {
            <span class="evaluations__tally-pill">{{ latestTally() }}</span>
          }
          @if (readyLease(); as lease) {
            <div class="evaluations__actions">
              <button
                type="button"
                ahButton
                size="sm"
                [attr.aria-disabled]="
                  pending() || reevaluateBlocked() !== null ? 'true' : null
                "
                [attr.title]="reevaluateBlocked()"
                (click)="reevaluate(lease)"
              >
                Re-evaluate
              </button>
            </div>
          }
        </div>
        @if (!collapsed()) {
          <div class="ah-panel__body" id="acceptance-evaluation-body">
            <p class="evaluations__meta">
              In <span class="ah-mono">{{ e.slotKey }}</span> · asked by
              {{ askedBy(e) }}
            </p>
            @for (latest of [e]; track latest.runId) {
              <ah-evaluation-details
                [storyKey]="storyKey()"
                [evaluation]="latest"
              />
            }
            @if (earlier().length > 0) {
              <h3 class="evaluations__section-title">Earlier evaluations</h3>
              <ul class="evaluations__earlier" aria-label="Earlier evaluations">
                @for (before of earlier(); track before.runId) {
                  <li>
                    <details (toggle)="toggled(before.runId, $event)">
                      <summary class="evaluations__summary">
                        <span [class]="badgeClass(view(before).tone)"
                          ><i class="ah-badge__dot" aria-hidden="true"></i
                          >{{ view(before).label }}</span
                        >
                        <span
                          >In {{ before.slotKey }} ·
                          {{ before.startedAt | ahRelative }} · asked by
                          {{ askedBy(before) }}</span
                        >
                      </summary>
                      @if (opened().has(before.runId)) {
                        <ah-evaluation-details
                          [storyKey]="storyKey()"
                          [evaluation]="before"
                        />
                      }
                    </details>
                  </li>
                }
              </ul>
            }
          </div>
        }
      </section>
    }
  `,
})
export class EvaluationCard {
  private readonly evaluations = inject(AcceptanceEvaluations);
  private readonly context = inject(VoyageContext);
  private readonly deploys = inject(SlotDeploys, { optional: true });
  private readonly dialogs = inject(VoyageDialogs, { optional: true });

  /** Whether the whole Acceptance evaluation card is collapsed to its header bar. */
  private readonly isCollapsed = signal(false);
  /** The earlier evaluations opened, by run id: only those are shown in full, so only their evidence is read. */
  private readonly open = signal<ReadonlySet<string>>(new Set());

  protected readonly collapsed = this.isCollapsed.asReadonly();
  protected readonly badgeClass = resultBadgeClass;
  protected readonly view = evaluationView;
  protected readonly askedBy = askedBy;
  protected readonly latest = this.evaluations.latest;
  protected readonly pending = this.evaluations.pending;
  protected readonly earlier = computed(() =>
    this.evaluations.evaluations().slice(1)
  );
  protected readonly opened = this.open.asReadonly();
  protected readonly storyKey = computed(() => this.context.key() ?? '');

  protected readonly latestTally = computed(() => {
    const e = this.latest();
    return e === null ? '' : criteriaTally(criterionRows(e));
  });

  protected readonly readyLease = computed((): SlotLease | null => {
    const lease = this.deploys?.lease() ?? null;
    return lease !== null && lease.state === 'ready' ? lease : null;
  });

  protected readonly reevaluateBlocked = computed((): string | null => {
    const lease = this.readyLease();
    return lease === null ? null : this.evaluations.blockedReason(lease.id);
  });

  protected toggleCollapsed(): void {
    this.isCollapsed.update((c) => !c);
  }

  protected async reevaluate(lease: SlotLease): Promise<void> {
    if (this.pending() || this.dialogs === null) return;
    if (this.reevaluateBlocked() !== null) {
      await this.evaluations.load();
      if (this.reevaluateBlocked() !== null) return;
    }
    this.dialogs.evaluate({
      evaluations: this.evaluations,
      storyKey: lease.storyKey,
      leaseId: lease.id,
      slotKey: lease.slotKey,
    });
  }

  /** Records an earlier evaluation opened or closed, so its details (and its evidence) show only while open. */
  protected toggled(runId: string, event: Event): void {
    if (!(event.target instanceof HTMLDetailsElement)) return;
    const isOpen = event.target.open;
    this.open.update((open) => {
      const next = new Set(open);
      if (isOpen) next.add(runId);
      else next.delete(runId);
      return next;
    });
  }
}

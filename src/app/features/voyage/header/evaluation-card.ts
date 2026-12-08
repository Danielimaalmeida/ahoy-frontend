import { Component, computed, inject, signal } from '@angular/core';
import type { StoryEvaluation } from '@core/api/types';
import { evaluationView } from '@domain/evaluations';
import { Panel, PanelBody, PanelHead } from '@ui/panel/panel';
import { RelativePipe } from '@ui/pipes/relative.pipe';
import { AcceptanceEvaluations } from '../context/acceptance-evaluations';
import { VoyageContext } from '../context/voyage-context';
import { EvaluationDetails, resultTagClass } from './evaluation-details';

/** "Alex Example", or the actor when the person's name is unknown. */
function askedBy(evaluation: StoryEvaluation): string {
  return evaluation.startedByName ?? evaluation.startedBy;
}

/**
 * The story's acceptance evaluations as a card under the lease card (`ahoy-hosted` design §4 "Acceptance
 * evaluation"): the newest in full (`ah-evaluation-details`), then the earlier ones the API lists (up to 19 more), each
 * a line with its verdict, slot, time and who asked, opened in place. An earlier one's screenshots are read only once
 * it is opened. Shown once the story has an evaluation. 0 AIU.
 */
@Component({
  selector: 'ah-evaluation-card',
  imports: [EvaluationDetails, Panel, PanelBody, PanelHead, RelativePipe],
  styles: `
    :host {
      display: contents;
    }
    .evaluations__earlier {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin: 8px 0 0;
      padding: 0;
      list-style: none;
    }
    .evaluations__title {
      margin: 16px 0 0;
      padding-top: 12px;
      border-top: 1px solid var(--line-soft);
      color: var(--ink-muted);
      font-size: 11px;
      font-weight: 600;
    }
    .evaluations__summary {
      overflow-wrap: anywhere;
    }
    .evaluations__earlier ah-evaluation-details {
      padding: 12px 0 0 20px;
    }
  `,
  template: `
    @if (latest(); as e) {
      <ah-panel>
        <ah-panel-head
          heading="Acceptance evaluation"
          [subtitle]="'In ' + e.slotKey + ', asked by ' + askedBy(e)"
        >
          <span [class]="tagClass(view(e).tone)">{{ view(e).label }}</span>
        </ah-panel-head>
        <ah-panel-body>
          <ah-evaluation-details [storyKey]="storyKey()" [evaluation]="e" />
          @if (earlier().length > 0) {
            <h3 class="evaluations__title">Earlier evaluations</h3>
            <ul class="evaluations__earlier" aria-label="Earlier evaluations">
              @for (before of earlier(); track before.runId) {
                <li>
                  <details (toggle)="toggled(before.runId, $event)">
                    <summary class="evaluations__summary">
                      <span [class]="tagClass(view(before).tone)">{{
                        view(before).label
                      }}</span>
                      In {{ before.slotKey }} ·
                      {{ before.startedAt | ahRelative }} · asked by
                      {{ askedBy(before) }}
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
        </ah-panel-body>
      </ah-panel>
    }
  `,
})
export class EvaluationCard {
  private readonly evaluations = inject(AcceptanceEvaluations);
  private readonly context = inject(VoyageContext);
  /** The earlier evaluations opened, by run id: only those are shown in full, so only their evidence is read. */
  private readonly open = signal<ReadonlySet<string>>(new Set());

  protected readonly tagClass = resultTagClass;
  protected readonly view = evaluationView;
  protected readonly askedBy = askedBy;
  protected readonly latest = this.evaluations.latest;
  protected readonly earlier = computed(() =>
    this.evaluations.evaluations().slice(1)
  );
  protected readonly opened = this.open.asReadonly();
  protected readonly storyKey = computed(() => this.context.key() ?? '');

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

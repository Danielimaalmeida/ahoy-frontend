import { Component, computed, inject } from '@angular/core';
import { ApiClient } from '@core/api/api-client';
import { evidenceRead } from '@core/api/evidence-read';
import { failedRequestLine } from '@domain/defects';
import {
  criteriaTally,
  criterionResultLabel,
  criterionRows,
  evaluationView,
  type CriterionResultWord,
  type EvaluationTone,
} from '@domain/evaluations';
import type { EvidenceReader } from '@domain/evidence';
import { shortCommit } from '@domain/slot-deploys';
import { EvidenceGallery } from '@ui/evidence/evidence-gallery';
import { Panel, PanelBody, PanelHead } from '@ui/panel/panel';
import { AiuPipe } from '@ui/pipes/aiu.pipe';
import { RelativePipe } from '@ui/pipes/relative.pipe';
import { AcceptanceEvaluations } from '../context/acceptance-evaluations';
import { VoyageContext } from '../context/voyage-context';

/** The bundle's badge colour for each verdict; the verdict is always written beside it, never shown by colour alone. */
const VERDICT_BADGES: Readonly<Record<EvaluationTone, string>> = {
  busy: 'running',
  passed: 'done',
  failed: 'halted',
  not_testable: 'blocked',
  inconclusive: 'queued',
};

/** The tag classes of a criterion's result: the accent for one that failed, an outline for no clear answer. */
export function criterionTagClass(result: CriterionResultWord | null): string {
  if (result === 'failed') return 'ah-tag ah-tag--accent';
  return result === 'passed' ? 'ah-tag' : 'ah-tag ah-tag--outline';
}

/**
 * The story's newest acceptance evaluation as a card under the lease card (`ahoy-hosted` design §4 "Acceptance
 * evaluation"): its verdict and why, the slot and the commits it tested, who asked and what it spent; then each
 * criterion of the plan with its result, why and the steps the agent took and what it saw after each; the screenshots
 * and recording it kept (`ah-evidence-gallery`); and what the browser reported. While the run is queued or running it
 * says so. Everything the agent wrote is untrusted text and shows as text. Shown once the story has an evaluation. 0 AIU.
 */
@Component({
  selector: 'ah-evaluation-card',
  imports: [
    AiuPipe,
    EvidenceGallery,
    Panel,
    PanelBody,
    PanelHead,
    RelativePipe,
  ],
  styles: `
    :host {
      display: contents;
    }
    .evaluation__body {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
    }
    .evaluation__why,
    .evaluation__commits {
      margin: 0;
      overflow-wrap: anywhere;
    }
    .evaluation__section {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
      padding-top: 12px;
      border-top: 1px solid var(--line-soft);
    }
    .evaluation__title {
      margin: 0;
      color: var(--ink-muted);
      font-size: 11px;
      font-weight: 600;
    }
    .evaluation__criteria,
    .evaluation__steps,
    .evaluation__list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin: 0;
      padding-left: 20px;
      overflow-wrap: anywhere;
    }
    .evaluation__criteria {
      gap: 12px;
    }
    .evaluation__criterion {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 8px;
      align-items: baseline;
    }
    .evaluation__saw {
      display: block;
      color: var(--ink-muted);
    }
    .evaluation__list {
      font-family: var(--font-mono);
      font-size: 12px;
    }
  `,
  template: `
    @if (card(); as c) {
      <ah-panel>
        <ah-panel-head heading="Acceptance evaluation" [subtitle]="c.subtitle">
          <span [class]="'ah-badge ah-badge--' + c.badge"
            ><i class="ah-badge__dot"></i>{{ c.view.label }}</span
          >
        </ah-panel-head>
        <ah-panel-body>
          <div class="evaluation__body">
            <p class="evaluation__why">
              {{ c.view.detail }}
              @if (c.tally) {
                <span class="ah-hint"> · {{ c.tally }}</span>
              }
            </p>
            @if (c.view.tone === 'busy') {
              <p class="ah-hint evaluation__why" role="status">
                Ahoy is trying each acceptance criterion in
                {{ c.evaluation.slotKey }}. The results show here when the run
                ends.
              </p>
            }
            <p class="ah-hint evaluation__commits">
              @if (c.commits) {
                Commits tested: <span class="ah-mono">{{ c.commits }}</span> ·
              }
              Started {{ c.evaluation.startedAt | ahRelative }} · Spent
              {{ c.evaluation.nanoAiu | ahAiu: 2 }} AIU
            </p>

            <section
              class="evaluation__section"
              [attr.aria-label]="
                'Acceptance criteria of ' + c.evaluation.slotKey
              "
            >
              <h3 class="evaluation__title">Acceptance criteria</h3>
              <ol class="evaluation__criteria">
                @for (row of c.rows; track row.id) {
                  <li>
                    <div class="evaluation__criterion">
                      <span class="ah-mono">{{ row.id }}</span>
                      @if (c.evaluation.result !== null) {
                        <span [class]="tagClass(row.outcome?.result ?? null)">{{
                          resultLabel(row.outcome?.result ?? null)
                        }}</span>
                      }
                      <span>{{ row.text ?? 'No longer in the plan' }}</span>
                    </div>
                    @if (row.outcome; as o) {
                      @if (o.why.trim()) {
                        <div>{{ o.why }}</div>
                      }
                      @if (o.steps.length > 0) {
                        <details>
                          <summary>
                            Steps ({{ o.steps.length }}) for {{ row.id }}
                          </summary>
                          <ol class="evaluation__steps">
                            @for (step of o.steps; track $index) {
                              <li>
                                {{ step.action }}
                                @if (step.saw) {
                                  <span class="evaluation__saw"
                                    >Saw: {{ step.saw }}</span
                                  >
                                }
                              </li>
                            }
                          </ol>
                        </details>
                      }
                    }
                  </li>
                }
              </ol>
            </section>

            @if (c.evaluation.evidence.length > 0) {
              <ah-evidence-gallery
                [files]="c.evaluation.evidence"
                [subject]="'the evaluation in ' + c.evaluation.slotKey"
                [reader]="reader"
              />
            } @else if (c.evaluation.result !== null) {
              <span class="ah-hint"
                >No screenshot or recording is kept for this evaluation.</span
              >
            }

            @if (c.consoleErrors.length > 0 || c.failedRequests.length > 0) {
              <section
                class="evaluation__section"
                aria-label="What the browser reported in the evaluation"
              >
                @if (c.consoleErrors.length > 0) {
                  <h3 class="evaluation__title">Console errors</h3>
                  <ul class="evaluation__list">
                    @for (line of c.consoleErrors; track $index) {
                      <li>{{ line }}</li>
                    }
                  </ul>
                }
                @if (c.failedRequests.length > 0) {
                  <h3 class="evaluation__title">Requests that failed</h3>
                  <ul class="evaluation__list">
                    @for (line of c.failedRequests; track $index) {
                      <li>{{ line }}</li>
                    }
                  </ul>
                }
              </section>
            }
          </div>
        </ah-panel-body>
      </ah-panel>
    }
  `,
})
export class EvaluationCard {
  private readonly api = inject(ApiClient);
  private readonly evaluations = inject(AcceptanceEvaluations);
  private readonly context = inject(VoyageContext);

  protected readonly card = computed(() => {
    const evaluation = this.evaluations.latest();
    if (evaluation === null) return null;
    const view = evaluationView(evaluation);
    const rows = criterionRows(evaluation);
    return {
      evaluation,
      view,
      rows,
      badge: VERDICT_BADGES[view.tone],
      subtitle: `In ${evaluation.slotKey}, asked by ${evaluation.startedByName ?? evaluation.startedBy}`,
      tally: criteriaTally(rows),
      commits: Object.entries(evaluation.commits)
        .map(([repo, commit]) => `${repo} ${shortCommit(commit)}`)
        .join(', '),
      consoleErrors: evaluation.result?.consoleErrors ?? [],
      failedRequests: (evaluation.result?.failedRequests ?? []).map(
        failedRequestLine
      ),
    };
  });

  protected tagClass(result: CriterionResultWord | null): string {
    return criterionTagClass(result);
  }

  protected resultLabel(result: CriterionResultWord | null): string {
    return criterionResultLabel(result);
  }

  /** Reads a screenshot's or a recording's bytes under the story. */
  protected readonly reader: EvidenceReader = async (file) =>
    evidenceRead(
      await this.api.getEvaluationEvidence(this.context.key() ?? '', file)
    );
}

import { Component, computed, inject, input } from '@angular/core';
import { ApiClient } from '@core/api/api-client';
import { evidenceRead } from '@core/api/evidence-read';
import type { StoryEvaluation } from '@core/api/types';
import type { EvidenceReader } from '@domain/browser-runs';
import {
  criteriaTally,
  criterionResultLabel,
  criterionRows,
  evaluationView,
  type EvaluationTone,
} from '@domain/evaluations';
import { shortCommit } from '@domain/slot-deploys';
import { BrowserReports } from '@ui/evidence/browser-reports';
import { EvidenceGallery } from '@ui/evidence/evidence-gallery';
import { AiuPipe } from '@ui/pipes/aiu.pipe';
import { RelativePipe } from '@ui/pipes/relative.pipe';

/**
 * The tag classes of a verdict or a criterion's result: the accent for a failure, plain for a pass, an outline for no
 * clear answer (not testable, inconclusive, in progress or none). The words are always on the tag.
 */
export function resultTagClass(result: EvaluationTone | null): string {
  if (result === 'failed') return 'ah-tag ah-tag--accent';
  return result === 'passed' ? 'ah-tag' : 'ah-tag ah-tag--outline';
}

/**
 * One acceptance evaluation in full (`ahoy-hosted` design §4 "Acceptance evaluation"): why and how the criteria came
 * out, the commits it tested, when and what it spent; each criterion of the plan with its result, why and the steps the
 * agent took with what it saw after each; the screenshots and recording it kept; and what the browser reported. While
 * the run is queued or running it says so. Everything the agent wrote is untrusted text and shows as text. 0 AIU.
 */
@Component({
  selector: 'ah-evaluation-details',
  imports: [AiuPipe, BrowserReports, EvidenceGallery, RelativePipe],
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
    }
    .evaluation__why,
    .evaluation__facts {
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
    .evaluation__steps {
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
  `,
  template: `
    @let e = evaluation();
    @let v = view();
    <p class="evaluation__why">
      {{ v.detail }}
      @if (tally()) {
        <span class="ah-hint"> · {{ tally() }}</span>
      }
    </p>
    @if (v.tone === 'busy') {
      <p class="ah-hint evaluation__why" role="status">
        Ahoy is trying each acceptance criterion in {{ e.slotKey }}. The results
        show here when the run ends.
      </p>
    }
    <p class="ah-hint evaluation__facts">
      @if (commits()) {
        Commits tested: <span class="ah-mono">{{ commits() }}</span> ·
      }
      Started {{ e.startedAt | ahRelative }} · Spent
      {{ e.nanoAiu | ahAiu: 2 }} AIU
    </p>

    <section
      class="evaluation__section"
      [attr.aria-label]="'Acceptance criteria tested in ' + e.slotKey"
    >
      <h3 class="evaluation__title">Acceptance criteria</h3>
      <ol class="evaluation__criteria">
        @for (row of rows(); track row.id) {
          <li>
            <div class="evaluation__criterion">
              <span class="ah-mono">{{ row.id }}</span>
              @if (e.result !== null) {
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

    @if (e.evidence.length > 0) {
      <ah-evidence-gallery
        [files]="e.evidence"
        [subject]="'the evaluation in ' + e.slotKey"
        [reader]="reader"
      />
    } @else if (e.result !== null) {
      <span class="ah-hint"
        >No screenshot or recording is kept for this evaluation.</span
      >
    }

    <ah-browser-reports
      [consoleErrors]="e.result?.consoleErrors ?? []"
      [failedRequests]="e.result?.failedRequests ?? []"
      [apiRequests]="e.result?.apiRequests ?? []"
      [subject]="'the evaluation in ' + e.slotKey"
    />
  `,
})
export class EvaluationDetails {
  private readonly api = inject(ApiClient);

  /** The story's Jira key: the evidence is read under it. */
  readonly storyKey = input.required<string>();
  readonly evaluation = input.required<StoryEvaluation>();

  protected readonly tagClass = resultTagClass;
  protected readonly resultLabel = criterionResultLabel;
  protected readonly view = computed(() => evaluationView(this.evaluation()));
  protected readonly rows = computed(() => criterionRows(this.evaluation()));
  protected readonly tally = computed(() => criteriaTally(this.rows()));
  /** "example-api 3f2a9c1, example-web 9c1d0e7": the commit each repository ran when the lease was ready. */
  protected readonly commits = computed(() =>
    Object.entries(this.evaluation().commits)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([repo, commit]) => `${repo} ${shortCommit(commit)}`)
      .join(', ')
  );

  /** Reads a screenshot's or a recording's bytes under the story. */
  protected readonly reader: EvidenceReader = async (file) =>
    evidenceRead(await this.api.getEvaluationEvidence(this.storyKey(), file));
}

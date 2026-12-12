import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { ApiClient } from '@core/api/api-client';
import { evidenceRead } from '@core/api/evidence-read';
import { isNotFound } from '@core/api/api-error';
import { saveBlob } from '@core/api/save-file';
import { techLine } from '@core/commands/command-error';
import type { EvaluationFile, StoryEvaluation } from '@core/api/types';
import { evidenceView, type EvidenceReader } from '@domain/browser-runs';
import {
  criteriaTally,
  criterionResultLabel,
  criterionRows,
  evaluationView,
  type CriterionResultWord,
  type EvaluationTone,
} from '@domain/evaluations';
import { shortCommit } from '@domain/slot-deploys';
import { bytesLabel, testFileSourceLabel } from '@domain/test-files';
import { Button } from '@ui/button/button';
import { BrowserReports } from '@ui/evidence/browser-reports';
import { EvidenceGallery } from '@ui/evidence/evidence-gallery';
import { AiuPipe } from '@ui/pipes/aiu.pipe';
import { CLOCK } from '@ui/pipes/clock';
import { RelativePipe } from '@ui/pipes/relative.pipe';

type CriterionFilter = 'all' | CriterionResultWord;

/**
 * The semantic badge classes of a verdict or a criterion's result: done (green) for passed, halted (red) for failed,
 * input (amber) for not testable or inconclusive, running (teal) while in progress, queued (neutral) when none.
 * Status is always paired with words and a dot, never colour alone.
 */
export function resultBadgeClass(result: EvaluationTone | null): string {
  switch (result) {
    case 'passed':
      return 'ah-badge ah-badge--done';
    case 'failed':
      return 'ah-badge ah-badge--halted';
    case 'not_testable':
    case 'inconclusive':
      return 'ah-badge ah-badge--input';
    case 'busy':
      return 'ah-badge ah-badge--running';
    default:
      return 'ah-badge ah-badge--queued';
  }
}

/**
 * One acceptance evaluation in full (`ahoy-hosted` design §4 "Acceptance evaluation"): why and how the criteria came
 * out, proportional tally bar, commits tested, when and what it spent; collapsible acceptance criteria rows (all
 * collapsed by default with Expand all / Collapse all and status filter chips); collapsible evidence disclosure
 * (collapsed by default with compact screenshot/recording counts); the test files it uploaded, each criterion's beside
 * its steps, to download; and browser reports. Everything the agent wrote is
 * untrusted text and shows as text. 0 AIU.
 */
@Component({
  selector: 'ah-evaluation-details',
  imports: [AiuPipe, BrowserReports, Button, EvidenceGallery, RelativePipe],
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
    }
    .evaluation__facts {
      margin: 0;
      overflow-wrap: anywhere;
    }
    .evaluation__why {
      margin: 0;
      font-size: 13px;
      line-height: 1.5;
      color: var(--ink);
      overflow-wrap: anywhere;
    }
    .eval-tally {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 9px 11px;
      border: 1px solid var(--line-soft);
      border-radius: var(--radius-md);
      background: var(--surface-raised);
    }
    .eval-tally__top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .eval-tally__counts {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      font-size: 12px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .eval-tally__item {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      color: var(--ink-soft);
    }
    .eval-tally__item--pass {
      color: var(--status-done-fg);
    }
    .eval-tally__item--fail {
      color: var(--status-halted-fg);
    }
    .eval-tally__item--warn {
      color: var(--status-input-fg);
    }
    .eval-tally__dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: currentColor;
    }
    .eval-bar {
      display: flex;
      height: 6px;
      gap: 2px;
      border-radius: var(--radius-pill);
      overflow: hidden;
      background: var(--surface-sunken);
    }
    .eval-bar__seg--pass {
      background: var(--status-done-fg);
    }
    .eval-bar__seg--fail {
      background: var(--status-halted-fg);
    }
    .eval-bar__seg--warn {
      background: var(--status-input-fg);
    }
    .eval-commits {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 5px;
      font-size: 11.5px;
      color: var(--ink-muted);
    }
    .eval-commit {
      padding: 1px 6px;
      border: 1px solid var(--line-soft);
      border-radius: var(--radius-xs);
      background: var(--surface-sunken);
      color: var(--ink-soft);
      font-size: 11px;
    }
    .evaluation__section {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
      padding-top: 10px;
      border-top: 1px solid var(--line-soft);
    }
    .eval-section__head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .evaluation__title {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin: 0;
      color: var(--ink-muted);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.03em;
      text-transform: uppercase;
    }
    .eval-count-pill {
      padding: 1px 6px;
      border-radius: var(--radius-pill);
      background: var(--surface-sunken);
      color: var(--ink-soft);
      font-size: 11px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0;
      text-transform: none;
    }
    .eval-filters {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .eval-chip {
      height: 24px;
      padding: 0 8px;
      border: 1px solid var(--line);
      border-radius: var(--radius-pill);
      background: var(--surface);
      color: var(--ink-soft);
      font: inherit;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .eval-chip:hover {
      background: var(--surface-hover);
      color: var(--ink);
    }
    .eval-chip[aria-pressed='true'] {
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent-text);
    }
    .eval-notice {
      padding: 7px 10px;
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      background: var(--status-input-bg);
      color: var(--status-input-fg);
      font-size: 12px;
      line-height: 1.45;
    }
    .evaluation__criteria {
      display: flex;
      flex-direction: column;
      gap: 5px;
      margin: 0;
      padding: 0;
      list-style: none;
      overflow-wrap: anywhere;
    }
    .ac-item {
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      background: var(--surface);
      overflow: hidden;
    }
    .ac-item__head {
      display: grid;
      grid-template-columns: 14px auto minmax(0, 1fr) auto;
      align-items: center;
      gap: 7px;
      width: 100%;
      padding: 7px 9px;
      border: 0;
      background: transparent;
      color: var(--ink);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .ac-item__head:hover {
      background: var(--surface-hover);
    }
    .ac-item__chev {
      display: inline-grid;
      place-items: center;
      color: var(--ink-muted);
      transition: transform 150ms ease;
    }
    .ac-item[data-open='true'] .ac-item__chev {
      transform: rotate(90deg);
    }
    .ac-item__id {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--ink-soft);
    }
    .ac-item__summary {
      font-size: 12.5px;
      font-weight: 500;
      color: var(--ink);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ac-item__body {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 8px 10px 10px 28px;
      border-top: 1px solid var(--line-soft);
    }
    .ac-item__full-text {
      margin: 0;
      font-size: 12px;
      color: var(--ink-soft);
      line-height: 1.45;
    }
    .ac-why {
      margin: 0;
      padding: 7px 9px;
      border: 1px solid var(--line-soft);
      border-radius: var(--radius-xs);
      background: var(--surface-raised);
      font-size: 12px;
      line-height: 1.45;
      color: var(--ink);
    }
    .ac-why--warn {
      border-color: var(--line);
      background: var(--status-input-bg);
      color: var(--status-input-fg);
    }
    .ac-why--fail {
      border-color: var(--line);
      background: var(--status-halted-bg);
      color: var(--status-halted-fg);
    }
    .ac-steps-details {
      border: 1px solid var(--line-soft);
      border-radius: var(--radius-xs);
      background: var(--surface-raised);
      font-size: 11.5px;
    }
    .ac-steps-details summary {
      padding: 6px 9px;
      font-weight: 600;
      color: var(--ink-soft);
      cursor: pointer;
    }
    .evaluation__steps {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin: 0;
      padding: 6px 9px 8px 24px;
      border-top: 1px solid var(--line-soft);
      overflow-wrap: anywhere;
    }
    .evaluation__saw {
      display: block;
      color: var(--ink-muted);
    }
    .eval-files {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: 12px;
    }
    .eval-file {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .eval-file__name {
      font-weight: 600;
    }
    .eval-file__error {
      margin: 0;
      color: var(--status-halted-fg);
      font-size: 12px;
    }
    .evidence-disclosure {
      border: 1px solid var(--line-soft);
      border-radius: var(--radius-md);
      background: var(--surface-raised);
      overflow: hidden;
    }
    .evidence-disclosure__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      width: 100%;
      padding: 8px 10px;
      border: 0;
      background: transparent;
      color: var(--ink);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .evidence-disclosure__head:hover {
      background: var(--surface-hover);
    }
    .evidence-disclosure__left {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 7px;
      min-width: 0;
    }
    .evidence-disclosure__chev {
      display: inline-grid;
      place-items: center;
      color: var(--ink-muted);
      transition: transform 150ms ease;
    }
    .evidence-disclosure[data-open='true'] .evidence-disclosure__chev {
      transform: rotate(90deg);
    }
    .evidence-disclosure__body {
      padding: 0 10px 10px;
      border-top: 1px solid var(--line-soft);
    }
  `,
  template: `
    @let e = evaluation();
    @let v = view();
    @let c = counts();

    <p class="ah-hint evaluation__facts">
      Started {{ e.startedAt | ahRelative }} · Spent
      {{ e.nanoAiu | ahAiu: 2 }} AIU
    </p>

    <p class="evaluation__why">{{ v.detail }}</p>

    @if (v.tone === 'busy') {
      <p class="ah-hint evaluation__why" role="status">
        Ahoy is trying each acceptance criterion in {{ e.slotKey }}. The results
        show here when the run ends.
      </p>
    }

    @if (c.hasResults) {
      <div class="eval-tally">
        <div class="eval-tally__top">
          <div class="eval-tally__counts">
            @if (c.passed > 0) {
              <span class="eval-tally__item eval-tally__item--pass"
                ><span class="eval-tally__dot" aria-hidden="true"></span
                >{{ c.passed }} passed</span
              >
            }
            @if (c.failed > 0) {
              <span class="eval-tally__item eval-tally__item--fail"
                ><span class="eval-tally__dot" aria-hidden="true"></span
                >{{ c.failed }} failed</span
              >
            }
            @if (c.notTestable > 0) {
              <span class="eval-tally__item eval-tally__item--warn"
                ><span class="eval-tally__dot" aria-hidden="true"></span
                >{{ c.notTestable }} not testable</span
              >
            }
          </div>
          <span class="ah-hint">{{ c.total }} criteria</span>
        </div>
        <div class="eval-bar" role="img" [attr.aria-label]="tally()">
          @if (c.passed > 0) {
            <div
              class="eval-bar__seg--pass"
              [style.width.%]="(c.passed / c.total) * 100"
            ></div>
          }
          @if (c.failed > 0) {
            <div
              class="eval-bar__seg--fail"
              [style.width.%]="(c.failed / c.total) * 100"
            ></div>
          }
          @if (c.notTestable > 0) {
            <div
              class="eval-bar__seg--warn"
              [style.width.%]="(c.notTestable / c.total) * 100"
            ></div>
          }
        </div>
      </div>
    }

    @if (commitsList().length > 0) {
      <div class="eval-commits">
        <span>Commits:</span>
        @for (commit of commitsList(); track commit) {
          <span class="eval-commit ah-mono">{{ commit }}</span>
        }
      </div>
    }

    <section
      class="evaluation__section"
      [attr.aria-label]="'Acceptance criteria tested in ' + e.slotKey"
    >
      <div class="eval-section__head">
        <h3 class="evaluation__title">
          Acceptance criteria
          <span class="eval-count-pill">{{ rows().length }}</span>
        </h3>
        @if (filteredRows().length > 0) {
          <button
            type="button"
            ahButton="ghost"
            size="sm"
            [attr.aria-expanded]="allVisibleOpen()"
            (click)="toggleAllCriteria()"
          >
            {{ anyVisibleOpen() ? 'Collapse all' : 'Expand all' }}
          </button>
        }
      </div>

      @if (c.hasResults) {
        <div class="eval-filters" role="group" aria-label="Filter criteria">
          <button
            type="button"
            class="eval-chip"
            [attr.aria-pressed]="activeFilter() === 'all'"
            (click)="setFilter('all')"
          >
            All
          </button>
          @if (c.failed > 0) {
            <button
              type="button"
              class="eval-chip"
              [attr.aria-pressed]="activeFilter() === 'failed'"
              (click)="setFilter('failed')"
            >
              Failed ({{ c.failed }})
            </button>
          }
          @if (c.notTestable > 0) {
            <button
              type="button"
              class="eval-chip"
              [attr.aria-pressed]="activeFilter() === 'not_testable'"
              (click)="setFilter('not_testable')"
            >
              Not testable ({{ c.notTestable }})
            </button>
          }
          @if (c.passed > 0) {
            <button
              type="button"
              class="eval-chip"
              [attr.aria-pressed]="activeFilter() === 'passed'"
              (click)="setFilter('passed')"
            >
              Passed ({{ c.passed }})
            </button>
          }
        </div>
      }

      @if (hasPlanDrift()) {
        <div class="eval-notice" role="note">
          <strong>Plan updated since this run.</strong> Some tested criteria are
          no longer in the current plan.
        </div>
      }

      <ol class="evaluation__criteria">
        @for (row of filteredRows(); track row.id) {
          @let isOpen = isCriterionOpen(row.id);
          <li class="ac-item" [attr.data-open]="isOpen">
            <button
              type="button"
              class="ac-item__head"
              [attr.aria-expanded]="isOpen"
              (click)="toggleCriterion(row.id)"
            >
              <span class="ac-item__chev" aria-hidden="true">
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <polyline points="6 4 10 8 6 12"></polyline>
                </svg>
              </span>
              <span class="ac-item__id ah-mono">{{ row.id }}</span>
              <span class="ac-item__summary">{{
                row.text ??
                  (row.outcome?.why?.trim() || 'No longer in the current plan')
              }}</span>
              @if (e.result !== null) {
                <span [class]="badgeClass(row.outcome?.result ?? null)"
                  ><i class="ah-badge__dot" aria-hidden="true"></i
                  >{{ resultLabel(row.outcome?.result ?? null) }}</span
                >
              }
            </button>

            @if (isOpen) {
              <div class="ac-item__body">
                @if (row.text) {
                  <p class="ac-item__full-text">{{ row.text }}</p>
                } @else {
                  <p class="ac-item__full-text ah-hint">
                    No longer in the current plan.
                  </p>
                }
                @if (row.outcome; as o) {
                  @if (o.why.trim()) {
                    <p
                      class="ac-why"
                      [class.ac-why--warn]="o.result === 'not_testable'"
                      [class.ac-why--fail]="o.result === 'failed'"
                    >
                      {{ o.why }}
                    </p>
                  }
                  @if (o.steps.length > 0) {
                    <details class="ac-steps-details">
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
                  @if (o.files?.length) {
                    <ul
                      class="eval-files"
                      [attr.aria-label]="'Files uploaded for ' + row.id"
                    >
                      @for (name of o.files; track name) {
                        @let kept = keptFile(name);
                        <li class="eval-file">
                          <span class="eval-file__name ah-mono">{{
                            name
                          }}</span>
                          @if (kept) {
                            <span class="ah-hint"
                              >{{ sourceLabel(kept.source) }} ·
                              {{ size(kept.sizeBytes) }}</span
                            >
                            <button
                              type="button"
                              ahButton="ghost"
                              size="sm"
                              [attr.aria-label]="'Download ' + name"
                              [disabled]="downloading()"
                              (click)="download(kept)"
                            >
                              Download
                            </button>
                          } @else {
                            <span class="ah-hint"
                              >Its copy is no longer kept.</span
                            >
                          }
                        </li>
                      }
                    </ul>
                  }
                }
              </div>
            }
          </li>
        }
      </ol>
    </section>

    @if (evidenceSummary(); as ev) {
      <section
        class="evaluation__section"
        [attr.aria-label]="'Evidence of the evaluation in ' + e.slotKey"
      >
        <div class="evidence-disclosure" [attr.data-open]="evidenceOpen()">
          <button
            type="button"
            class="evidence-disclosure__head"
            [attr.aria-expanded]="evidenceOpen()"
            (click)="toggleEvidence()"
          >
            <span class="evidence-disclosure__left">
              <span class="evidence-disclosure__chev" aria-hidden="true">
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <polyline points="6 4 10 8 6 12"></polyline>
                </svg>
              </span>
              <span class="evaluation__title">Evidence</span>
              <span class="eval-count-pill">{{ ev.summary }}</span>
            </span>
            <span class="ah-hint">Until {{ ev.keptUntil }}</span>
          </button>
          @if (evidenceOpen()) {
            <div class="evidence-disclosure__body">
              <ah-evidence-gallery
                [files]="e.evidence"
                [subject]="'the evaluation in ' + e.slotKey"
                [reader]="reader"
              />
            </div>
          }
        </div>
      </section>
    } @else if (e.result !== null) {
      <span class="ah-hint"
        >No screenshot or recording is kept for this evaluation.</span
      >
    }

    @if (e.files.length > 0) {
      <section
        class="evaluation__section"
        [attr.aria-label]="
          'Test files the evaluation in ' + e.slotKey + ' uploaded'
        "
      >
        <h3 class="evaluation__title">
          Test files
          <span class="eval-count-pill">{{ e.files.length }}</span>
        </h3>
        <ul class="eval-files">
          @for (f of e.files; track f.id) {
            <li class="eval-file">
              <span class="eval-file__name ah-mono">{{ f.name }}</span>
              <span class="ah-hint"
                >{{ sourceLabel(f.source) }} · {{ size(f.sizeBytes) }} · kept
                with the evidence</span
              >
              <button
                type="button"
                ahButton="ghost"
                size="sm"
                [attr.aria-label]="'Download ' + f.name"
                [disabled]="downloading()"
                (click)="download(f)"
              >
                Download
              </button>
            </li>
          }
        </ul>
        @if (downloadError(); as why) {
          <p class="eval-file__error" role="alert">{{ why }}</p>
        }
      </section>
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
  private readonly clock = inject(CLOCK);

  /** The story's Jira key: the evidence is read under it. */
  readonly storyKey = input.required<string>();
  readonly evaluation = input.required<StoryEvaluation>();

  private readonly filter = signal<CriterionFilter>('all');
  private readonly openCriteria = signal<ReadonlySet<string>>(new Set());
  private readonly evidenceExpanded = signal(false);

  protected readonly activeFilter = this.filter.asReadonly();
  protected readonly evidenceOpen = this.evidenceExpanded.asReadonly();
  protected readonly badgeClass = resultBadgeClass;
  protected readonly resultLabel = criterionResultLabel;
  protected readonly view = computed(() => evaluationView(this.evaluation()));
  protected readonly rows = computed(() => criterionRows(this.evaluation()));
  protected readonly tally = computed(() => criteriaTally(this.rows()));

  protected readonly counts = computed(() => {
    let passed = 0;
    let failed = 0;
    let notTestable = 0;
    for (const row of this.rows()) {
      switch (row.outcome?.result) {
        case 'passed':
          passed++;
          break;
        case 'failed':
          failed++;
          break;
        case 'not_testable':
          notTestable++;
          break;
      }
    }
    const total = this.rows().length;
    return {
      total,
      passed,
      failed,
      notTestable,
      hasResults: passed + failed + notTestable > 0,
    };
  });

  protected readonly hasPlanDrift = computed(() =>
    this.rows().some((row) => row.text === null)
  );

  protected readonly filteredRows = computed(() => {
    const f = this.filter();
    if (f === 'all') return this.rows();
    return this.rows().filter((row) => row.outcome?.result === f);
  });

  protected readonly anyVisibleOpen = computed(() => {
    const open = this.openCriteria();
    return this.filteredRows().some((row) => open.has(row.id));
  });

  protected readonly allVisibleOpen = computed(() => {
    const visible = this.filteredRows();
    const open = this.openCriteria();
    return visible.length > 0 && visible.every((row) => open.has(row.id));
  });

  /** Each repository commit tested, sorted by repository key ("example-api 3f2a9c1"). */
  protected readonly commitsList = computed(() =>
    Object.entries(this.evaluation().commits)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([repo, commit]) => `${repo} ${shortCommit(commit)}`)
  );

  /** Compact summary of kept evidence ("4 screenshots · 1 video") and retention date; null when empty. */
  protected readonly evidenceSummary = computed(() => {
    const ev = evidenceView(this.evaluation().evidence, this.clock());
    if (ev === null) return null;
    const parts: string[] = [];
    if (ev.screenshots.length > 0) {
      parts.push(
        `${ev.screenshots.length} ${ev.screenshots.length === 1 ? 'screenshot' : 'screenshots'}`
      );
    }
    if (ev.recordings.length > 0) {
      parts.push(
        `${ev.recordings.length} ${ev.recordings.length === 1 ? 'video' : 'videos'}`
      );
    }
    return { summary: parts.join(' · '), keptUntil: ev.keptUntil };
  });

  protected isCriterionOpen(id: string): boolean {
    return this.openCriteria().has(id);
  }

  protected setFilter(next: CriterionFilter): void {
    this.filter.set(next);
  }

  protected toggleCriterion(id: string): void {
    this.openCriteria.update((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected toggleAllCriteria(): void {
    const visible = this.filteredRows();
    const shouldOpen = !this.anyVisibleOpen();
    this.openCriteria.update((current) => {
      const next = new Set(current);
      for (const row of visible) {
        if (shouldOpen) next.add(row.id);
        else next.delete(row.id);
      }
      return next;
    });
  }

  protected toggleEvidence(): void {
    this.evidenceExpanded.update((open) => !open);
  }

  protected readonly sourceLabel = testFileSourceLabel;
  protected readonly size = bytesLabel;
  private readonly document = inject(DOCUMENT);
  protected readonly downloading = signal(false);
  /** Why the last download failed, in words. */
  protected readonly downloadError = signal<string | null>(null);

  /** The kept copy of a file a criterion names, or undefined once it expired. */
  protected keptFile(name: string): EvaluationFile | undefined {
    return this.evaluation().files.find((f) => f.name === name);
  }

  /** Saves a copy of a file the evaluation uploaded, under its name. */
  protected async download(file: EvaluationFile): Promise<void> {
    this.downloading.set(true);
    this.downloadError.set(null);
    const result = await this.api.getEvaluationFile(this.storyKey(), file);
    this.downloading.set(false);
    if (result.ok) {
      saveBlob(this.document, result.value, file.name);
      return;
    }
    this.downloadError.set(
      isNotFound(result.error)
        ? `Ahoy no longer keeps ${file.name}.`
        : `${file.name} could not be downloaded (${techLine(result.error)}).`
    );
  }

  /** Reads a screenshot's or a recording's bytes under the story. */
  protected readonly reader: EvidenceReader = async (file) =>
    evidenceRead(await this.api.getEvaluationEvidence(this.storyKey(), file));
}

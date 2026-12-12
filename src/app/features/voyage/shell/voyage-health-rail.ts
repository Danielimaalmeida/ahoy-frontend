import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { criterionRows, evaluationView } from '@domain/evaluations';
import { openQuestions } from '@domain/questions';
import { RelativePipe } from '@ui/pipes/relative.pipe';
import { Skeleton } from '@ui/skeleton/skeleton';
import { AcceptanceEvaluations } from '../context/acceptance-evaluations';
import { pullRequestLabel } from '../context/pull-requests';
import { SlotDeploys } from '../context/slot-deploys';
import { VoyageContext } from '../context/voyage-context';
import { resultBadgeClass } from '../header/evaluation-details';
import { knowledgeStateLabel } from '../header/knowledge-panel';
import { isReviewable, KnowledgeReviews } from '../header/knowledge-reviews';
import { PrComments } from '../header/pr-comments';

/**
 * Slim right-hand Voyage Health Rail (Model 2): gives scannable, at-a-glance status signals for verification
 * (Acceptance evaluation, PR comments, Lessons & rules, Questions) and delivery artifacts (Pull requests, last slot)
 * with 1-click links to the dedicated full-width tabs. Never embeds heavy tables or patches.
 */
@Component({
  selector: 'ah-voyage-health-rail',
  imports: [RelativePipe, RouterLink, Skeleton],
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-3\\.5);
      min-width: 0;
    }

    .rail__head {
      padding: var(--space-2\\.5) var(--space-3\\.5);
    }

    .rail__title {
      font-size: 13px;
    }

    .rail__body {
      padding: var(--space-2\\.5) var(--space-3\\.5);
      display: flex;
      flex-direction: column;
      gap: 0;
    }

    .rail__row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
      padding: var(--space-2) 0;
      border-bottom: 1px solid var(--line-soft);
      font-size: 12.5px;
    }

    .rail__row:first-child {
      padding-top: 0;
    }

    .rail__row:last-child {
      border-bottom: 0;
      padding-bottom: 0;
    }

    .rail__link {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1\\.5);
      color: var(--ink);
      font-weight: 600;
      text-decoration: none;
      min-width: 0;
    }

    .rail__link:hover {
      color: var(--accent-text);
    }

    .rail__dot {
      display: inline-block;
      flex: none;
      width: 7px;
      height: 7px;
      border-radius: 50%;
    }

    .rail__dot--ok {
      background: var(--status-done-fg);
    }

    .rail__dot--warn {
      background: var(--status-input-fg);
    }

    .rail__dot--err {
      background: var(--status-halted-fg);
    }

    .rail__dot--running {
      background: var(--status-running-fg);
    }

    .rail__dot--neutral {
      background: var(--ink-disabled);
    }

    .rail__value {
      color: var(--ink-muted);
      font-size: 12px;
      text-align: right;
      white-space: nowrap;
    }

    .rail__pr {
      color: var(--accent-text);
      font-weight: 600;
      text-decoration: none;
      overflow-wrap: anywhere;
    }

    .rail__pr:hover {
      text-decoration: underline;
    }

    .rail__foot {
      margin: var(--space-2) 0 0;
      padding-top: var(--space-2);
      border-top: 1px solid var(--line-soft);
      font-size: 12px;
      color: var(--ink-muted);
    }
  `,
  template: `
    <section class="ah-panel" aria-label="Voyage verification">
      <div class="ah-panel__head rail__head">
        <h2 class="ah-panel__title rail__title">Voyage verification</h2>
      </div>
      <div class="ah-panel__body rail__body">
        <div class="rail__row">
          <a
            class="rail__link"
            [routerLink]="['/voyages', key(), 'verification']"
          >
            <span
              [class]="'rail__dot rail__dot--' + acceptance().dot"
              aria-hidden="true"
            ></span>
            Acceptance
          </a>
          @if (acceptance().loading) {
            <ah-skeleton width="56px" [height]="14" />
          } @else if (acceptance().badgeClass; as cls) {
            <span [class]="cls">{{ acceptance().label }}</span>
          } @else {
            <span class="rail__value">{{ acceptance().label }}</span>
          }
        </div>

        <div class="rail__row">
          <a
            class="rail__link"
            [routerLink]="['/voyages', key(), 'verification']"
          >
            <span
              [class]="'rail__dot rail__dot--' + prComments().dot"
              aria-hidden="true"
            ></span>
            PR comments
          </a>
          @if (prComments().loading) {
            <ah-skeleton width="64px" [height]="14" />
          } @else if (prComments().badgeClass; as cls) {
            <span [class]="cls">{{ prComments().label }}</span>
          } @else {
            <span class="rail__value">{{ prComments().label }}</span>
          }
        </div>

        @if (lessons(); as l) {
          <div class="rail__row">
            <a class="rail__link" [routerLink]="['/voyages', key(), 'lessons']">
              <span
                [class]="'rail__dot rail__dot--' + l.dot"
                aria-hidden="true"
              ></span>
              Lessons &amp; rules
            </a>
            @if (l.loading) {
              <ah-skeleton width="60px" [height]="14" />
            } @else if (l.badgeClass; as cls) {
              <span [class]="cls">{{ l.label }}</span>
            } @else {
              <span class="rail__value">{{ l.label }}</span>
            }
          </div>
        }

        <div class="rail__row">
          <a class="rail__link" [routerLink]="['/voyages', key(), 'questions']">
            <span
              [class]="
                'rail__dot rail__dot--' +
                (openQuestions() > 0 ? 'warn' : 'neutral')
              "
              aria-hidden="true"
            ></span>
            Questions
          </a>
          @if (openQuestions() > 0) {
            <span class="ah-badge ah-badge--input"
              >{{ openQuestions() }} open</span
            >
          } @else {
            <span class="rail__value">0 open</span>
          }
        </div>
      </div>
    </section>

    @if (pullRequests().length > 0 || slotFoot() !== null) {
      <section class="ah-panel" aria-label="Delivery artifacts">
        <div class="ah-panel__head rail__head">
          <h2 class="ah-panel__title rail__title">Delivery artifacts</h2>
        </div>
        <div class="ah-panel__body rail__body">
          @for (pr of pullRequests(); track pr.url) {
            <div class="rail__row">
              <a
                class="rail__pr"
                [href]="pr.url"
                target="_blank"
                rel="noopener noreferrer"
                >{{ pr.label }}</a
              >
              @if (pr.state; as st) {
                <span [class]="prBadgeClass(st)">{{ st }}</span>
              }
            </div>
          }
          @if (slotFoot(); as foot) {
            <p class="rail__foot">
              {{ foot.prefix }} <strong>{{ foot.slotKey }}</strong>
              @if (foot.at; as at) {
                · {{ at | ahRelative }}
              }
            </p>
          }
        </div>
      </section>
    }
  `,
})
export class VoyageHealthRail {
  readonly key = input.required<string>();

  private readonly context = inject(VoyageContext);
  private readonly evaluations = inject(AcceptanceEvaluations);
  private readonly comments = inject(PrComments);
  private readonly knowledge = inject(KnowledgeReviews);
  private readonly deploys = inject(SlotDeploys);

  protected readonly openQuestions = computed(
    () => openQuestions(this.context.handle()?.questions.value() ?? []).length
  );

  protected readonly acceptance = computed(() => {
    const latest = this.evaluations.latest();
    if (latest === null) {
      return {
        dot: 'neutral',
        label: 'Not run',
        badgeClass: null,
        loading: this.evaluations.availability() === null,
      };
    }
    const view = evaluationView(latest);
    if (view.tone === 'busy') {
      return {
        dot: 'running',
        label: view.label,
        badgeClass: resultBadgeClass('busy'),
        loading: false,
      };
    }
    const rows = criterionRows(latest);
    const passed = rows.filter((r) => r.outcome?.result === 'passed').length;
    const text =
      rows.length > 0 ? `${view.label} · ${passed}/${rows.length}` : view.label;
    const dot =
      view.tone === 'passed' ? 'ok' : view.tone === 'failed' ? 'err' : 'warn';
    return {
      dot,
      label: text,
      badgeClass: resultBadgeClass(view.tone),
      loading: false,
    };
  });

  protected readonly prComments = computed(() => {
    const data = this.comments.comments();
    if (data === null && this.comments.state() === 'loading') {
      return { dot: 'neutral', label: '', badgeClass: null, loading: true };
    }
    const waiting = data?.count?.waiting ?? 0;
    const ruled = data?.rulings.length ?? 0;
    if (waiting > 0) {
      return {
        dot: 'warn',
        label: `${waiting} waiting`,
        badgeClass: 'ah-badge ah-badge--decision',
        loading: false,
      };
    }
    if (ruled > 0) {
      return {
        dot: 'ok',
        label: `0 waiting · ${ruled} ruled`,
        badgeClass: null,
        loading: false,
      };
    }
    if (data?.count !== null && data?.count !== undefined) {
      return {
        dot: 'neutral',
        label: '0 waiting',
        badgeClass: null,
        loading: false,
      };
    }
    return {
      dot: 'neutral',
      label: 'None yet',
      badgeClass: null,
      loading: false,
    };
  });

  protected readonly lessons = computed(() => {
    if (!isReviewable(this.context.story())) return null;
    const newest = this.knowledge.newest();
    if (newest === null) {
      return {
        dot: 'neutral',
        label: 'Not asked',
        badgeClass: null,
        loading: this.knowledge.state() === 'loading',
      };
    }
    const label = knowledgeStateLabel(newest);
    if (this.knowledge.active()) {
      return {
        dot: 'running',
        label,
        badgeClass: 'ah-badge ah-badge--running',
        loading: false,
      };
    }
    if (newest.status === 'succeeded') {
      return {
        dot: 'ok',
        label,
        badgeClass: 'ah-badge ah-badge--done',
        loading: false,
      };
    }
    return {
      dot: 'err',
      label,
      badgeClass: 'ah-badge ah-badge--halted',
      loading: false,
    };
  });

  protected readonly pullRequests = computed(() =>
    (this.context.state()?.pullRequests ?? []).map((pr) => ({
      url: pr.url,
      label: pullRequestLabel(pr),
      state: pr.state?.toLowerCase() ?? null,
    }))
  );

  protected readonly slotFoot = computed(() => {
    const lease = this.deploys.lease();
    if (lease !== null && lease.state !== 'released') {
      const prefix =
        lease.state === 'ready'
          ? 'Running in'
          : lease.state === 'failed'
            ? 'Deploy failed in'
            : 'Deploying to';
      return {
        prefix,
        slotKey: lease.slotKey,
        at: null as string | null,
      };
    }
    const latest = this.evaluations.latest();
    if (latest !== null) {
      return {
        prefix: 'Last evaluated in',
        slotKey: latest.slotKey,
        at: latest.endedAt ?? latest.startedAt,
      };
    }
    return null;
  });

  protected prBadgeClass(state: string): string {
    if (state === 'merged') return 'ah-badge ah-badge--done';
    if (state === 'open') return 'ah-badge ah-badge--input';
    return 'ah-badge ah-badge--queued';
  }
}

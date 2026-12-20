import {
  Component,
  ElementRef,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
} from '@angular/router';
import { filter, map } from 'rxjs';
import { evaluationView, type EvaluationTone } from '@domain/evaluations';
import { openQuestions } from '@domain/questions';
import { AcceptanceEvaluations } from '../context/acceptance-evaluations';
import { VOYAGE_TAB_LABELS, type VoyageTab } from '../context/default-tab';
import { VoyageContext } from '../context/voyage-context';
import { isReviewable, KnowledgeReviews } from '../header/knowledge-reviews';
import { PrComments } from '../header/pr-comments';

type NavStatusTone = 'ok' | 'warn' | 'err' | 'running';

interface NavStatus {
  readonly tone: NavStatusTone;
  readonly symbol: string;
  readonly sr: string;
}

interface NavItem {
  readonly id: VoyageTab;
  readonly label: string;
  readonly link: readonly string[];
  readonly count: number | null;
  readonly status?: NavStatus | null;
  readonly live?: string;
  readonly disabledReason?: string | null;
}

const TRACE_TABS: readonly VoyageTab[] = ['runs', 'gates', 'log'];
const SYSTEM_TABS: readonly VoyageTab[] = ['artifacts', 'models'];
const INSPECT_TABS: readonly VoyageTab[] = [...TRACE_TABS, ...SYSTEM_TABS];

/**
 * Tiered top navigation bar for a voyage (Model 2):
 * - Primary steering tabs on the left: Flow (the phases as a graph), Plan, Work packages, Verification, Lessons & rules (when done/halted), and
 *   Questions when open questions exist.
 * - Secondary / diagnostic navigation on the right: quiet Questions (when 0) and an Inspect disclosure grouping
 *   Trace (Runs, Gates, Activity) and System (Artifacts, Models).
 */
@Component({
  selector: 'ah-voyage-nav',
  imports: [RouterLink, RouterLinkActive],
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'onEscape()',
  },
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .vnav {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
      margin: 0 calc(var(--space-3) * -1);
    }

    .vnav__primary,
    .vnav__secondary {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-1);
      min-width: 0;
    }

    .vnav__item {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1\\.5);
      position: relative;
      min-height: var(--control-lg);
      padding: 0 var(--space-3);
      border: 0;
      border-radius: var(--radius-sm) var(--radius-sm) 0 0;
      background: transparent;
      color: var(--ink-soft);
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
      white-space: nowrap;
      cursor: pointer;
    }

    .vnav__item:hover {
      background: var(--surface-hover);
      color: var(--ink);
    }

    .vnav__item:focus-visible {
      outline: 2px solid var(--focus);
      outline-offset: 2px;
    }

    /* The page's tabs (docs/design-system.md, page pattern): underlined on the bottom edge of the page header. */
    .vnav__item[aria-current='page'],
    .vnav__item--active {
      background: none;
      color: var(--accent-text);
    }

    .vnav__item[aria-current='page']::after,
    .vnav__item--active::after {
      content: '';
      position: absolute;
      right: 8px;
      bottom: -1px;
      left: 8px;
      height: 2px;
      border-radius: 2px;
      background: var(--accent);
    }

    .vnav__item--quiet {
      color: var(--ink-muted);
      font-weight: 500;
    }

    .vnav__item--disabled {
      color: var(--ink-disabled);
      cursor: not-allowed;
    }

    .vnav__item--disabled:hover {
      background: transparent;
      color: var(--ink-disabled);
    }

    .vnav__item--disabled .vnav__count {
      color: var(--ink-disabled);
    }

    .vnav__count {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--ink-muted);
      font-variant-numeric: tabular-nums;
    }

    .vnav__item[aria-current='page'] .vnav__count,
    .vnav__item--active .vnav__count {
      color: var(--accent-text);
    }

    .vnav__status {
      display: inline-flex;
      flex: none;
      align-items: center;
      justify-content: center;
      width: 15px;
      height: 15px;
      border-radius: 50%;
      font-size: 10px;
      font-weight: 700;
      line-height: 1;
    }

    .vnav__status--ok {
      background: var(--status-done-bg);
      color: var(--status-done-fg);
    }

    .vnav__status--warn {
      background: var(--status-input-bg);
      color: var(--status-input-fg);
    }

    .vnav__status--err {
      background: var(--status-halted-bg);
      color: var(--status-halted-fg);
    }

    .vnav__status--running {
      background: var(--status-running-bg);
      color: var(--status-running-fg);
    }

    .vnav__live {
      display: inline-block;
      flex: none;
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--live);
      box-shadow: 0 0 0 3px var(--live-halo);
    }

    @media (prefers-reduced-motion: no-preference) {
      .vnav__live {
        animation: vnav-live 1.8s ease-in-out infinite;
      }
    }

    @keyframes vnav-live {
      50% {
        box-shadow: 0 0 0 5px transparent;
      }
    }

    .vnav__dropdown {
      position: relative;
    }

    .vnav__caret {
      width: 14px;
      height: 14px;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
      opacity: 0.75;
    }

    .vnav__menu {
      position: absolute;
      right: 0;
      top: calc(100% + var(--space-1\\.5));
      z-index: 30;
      min-width: 210px;
      padding: var(--space-1\\.5);
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-dialog);
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .vnav__group-label {
      padding: var(--space-1\\.5) var(--space-2\\.5) var(--space-1);
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--ink-muted);
    }

    .vnav__menu-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
      padding: var(--space-1\\.5) var(--space-2\\.5);
      border-radius: var(--radius-sm);
      color: var(--ink-soft);
      font-size: 13px;
      font-weight: 500;
      text-decoration: none;
    }

    .vnav__menu-item:hover {
      background: var(--surface-hover);
      color: var(--ink);
    }

    .vnav__menu-item[aria-current='page'] {
      background: var(--accent-soft);
      color: var(--accent-text);
      font-weight: 600;
    }

    .vnav__menu-left {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1\\.5);
    }
  `,
  template: `
    <nav class="vnav" aria-label="Voyage sections">
      <div class="vnav__primary">
        @for (item of primaryItems(); track item.id) {
          @if (item.disabledReason; as reason) {
            <span
              class="vnav__item vnav__item--disabled"
              aria-disabled="true"
              [title]="reason"
            >
              {{ item.label }}
              @if (item.count !== null) {
                <span class="vnav__count">{{ item.count }}</span>
              }
            </span>
          } @else {
            <a
              class="vnav__item"
              routerLinkActive
              ariaCurrentWhenActive="page"
              [routerLink]="item.link"
            >
              @if (item.status; as st) {
                <span
                  [class]="'vnav__status vnav__status--' + st.tone"
                  aria-hidden="true"
                  >{{ st.symbol }}</span
                >
                <span class="ah-sr">({{ st.sr }})</span>
              }
              {{ item.label }}
              @if (item.count !== null) {
                <span class="vnav__count">{{ item.count }}</span>
              }
            </a>
          }
        }
      </div>

      <div class="vnav__secondary">
        @if (quietQuestions(); as q) {
          <a
            class="vnav__item vnav__item--quiet"
            routerLinkActive
            ariaCurrentWhenActive="page"
            [routerLink]="q.link"
          >
            {{ q.label }}
            @if (q.count !== null) {
              <span class="vnav__count">{{ q.count }}</span>
            }
          </a>
        }

        <div class="vnav__dropdown">
          <button
            #inspectTrigger
            type="button"
            class="vnav__item vnav__item--quiet"
            [class.vnav__item--active]="activeInspectLabel() !== null"
            aria-controls="vnav-inspect-panel"
            [attr.aria-expanded]="menuOpen()"
            (click)="toggleMenu()"
          >
            @if (running()) {
              <span class="vnav__live" aria-hidden="true"></span>
              <span class="ah-sr">a run is on</span>
            }
            @if (activeInspectLabel(); as active) {
              Inspect: {{ active }}
            } @else {
              Inspect
            }
            <svg
              class="vnav__caret"
              viewBox="0 0 24 24"
              aria-hidden="true"
              focusable="false"
            >
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>

          @if (menuOpen()) {
            <div
              id="vnav-inspect-panel"
              class="vnav__menu"
              aria-label="Inspect voyage"
            >
              <div class="vnav__group-label">Trace</div>
              @for (item of traceItems(); track item.id) {
                <a
                  class="vnav__menu-item"
                  routerLinkActive
                  ariaCurrentWhenActive="page"
                  [routerLink]="item.link"
                  (click)="closeMenu()"
                >
                  <span class="vnav__menu-left">
                    {{ item.label }}
                    @if (item.live; as live) {
                      <span class="vnav__live" aria-hidden="true"></span>
                      <span class="ah-sr">{{ live }}</span>
                    }
                  </span>
                  @if (item.count !== null) {
                    <span class="vnav__count">{{ item.count }}</span>
                  }
                </a>
              }
              <div class="vnav__group-label">System</div>
              @for (item of systemItems(); track item.id) {
                <a
                  class="vnav__menu-item"
                  routerLinkActive
                  ariaCurrentWhenActive="page"
                  [routerLink]="item.link"
                  (click)="closeMenu()"
                >
                  <span class="vnav__menu-left">{{ item.label }}</span>
                  @if (item.count !== null) {
                    <span class="vnav__count">{{ item.count }}</span>
                  }
                </a>
              }
            </div>
          }
        </div>
      </div>
    </nav>
  `,
})
export class VoyageNav {
  readonly key = input.required<string>();

  private readonly context = inject(VoyageContext);
  private readonly evaluations = inject(AcceptanceEvaluations);
  private readonly comments = inject(PrComments);
  private readonly knowledge = inject(KnowledgeReviews);
  private readonly router = inject(Router);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly inspectTrigger =
    viewChild<ElementRef<HTMLButtonElement>>('inspectTrigger');

  protected readonly menuOpen = signal(false);

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects)
    ),
    { initialValue: this.router.url }
  );

  protected readonly running = computed(
    () => this.context.story()?.status === 'running'
  );

  private readonly openQuestions = computed(
    () => openQuestions(this.context.handle()?.questions.value() ?? []).length
  );

  private readonly verificationStatus = computed((): NavStatus | null => {
    const latest = this.evaluations.latest();
    if (latest !== null) {
      const view = evaluationView(latest);
      return toneStatus(view.tone, view.label.toLowerCase());
    }
    const waiting = this.comments.comments()?.count?.waiting ?? 0;
    if (waiting > 0) {
      return { tone: 'warn', symbol: '!', sr: `${waiting} comments waiting` };
    }
    const rulings = this.comments.comments()?.rulings.length ?? 0;
    if (rulings > 0) {
      return { tone: 'ok', symbol: '✓', sr: `${rulings} comments ruled` };
    }
    return null;
  });

  private readonly lessonsStatus = computed((): NavStatus | null => {
    if (this.knowledge.active()) {
      return { tone: 'running', symbol: '◌', sr: 'running' };
    }
    const newest = this.knowledge.newest();
    if (newest === null) return null;
    if (newest.status === 'succeeded') {
      return { tone: 'ok', symbol: '✓', sr: 'complete' };
    }
    return newest.status === 'cancelled'
      ? null
      : { tone: 'err', symbol: '✕', sr: 'failed' };
  });

  private readonly activeTab = computed((): VoyageTab | null => {
    const match = /\/voyages\/[^/]+\/([^/?#]+)/.exec(this.currentUrl());
    return (match?.[1] as VoyageTab | undefined) ?? null;
  });

  protected readonly primaryItems = computed((): readonly NavItem[] => {
    const key = this.key();
    const counts = this.context.counts();
    const phase = this.context.story()?.phase;
    const active = this.activeTab();
    const earlyPhase =
      phase === 'intake' || phase === 'planning' || phase === 'plan_review';
    const hasVerification =
      this.evaluations.latest() !== null ||
      (this.comments.comments()?.count?.waiting ?? 0) > 0 ||
      (this.comments.comments()?.rulings.length ?? 0) > 0;

    const items: NavItem[] = [
      {
        id: 'flow',
        label: VOYAGE_TAB_LABELS.flow,
        link: ['/voyages', key, 'flow'],
        count: null,
      },
      {
        id: 'plan',
        label: VOYAGE_TAB_LABELS.plan,
        link: ['/voyages', key, 'plan'],
        count: null,
      },
      {
        id: 'packages',
        label: VOYAGE_TAB_LABELS.packages,
        link: ['/voyages', key, 'packages'],
        count: counts.packages,
        disabledReason:
          counts.packages === 0 && active !== 'packages'
            ? 'Created after the plan is approved'
            : null,
      },
      {
        id: 'verification',
        label: VOYAGE_TAB_LABELS.verification,
        link: ['/voyages', key, 'verification'],
        count: null,
        status: this.verificationStatus(),
        disabledReason:
          earlyPhase && !hasVerification && active !== 'verification'
            ? 'Available once implementation begins'
            : null,
      },
    ];
    if (isReviewable(this.context.story())) {
      items.push({
        id: 'lessons',
        label: VOYAGE_TAB_LABELS.lessons,
        link: ['/voyages', key, 'lessons'],
        count: null,
        status: this.lessonsStatus(),
      });
    }
    const openCount = this.openQuestions();
    if (openCount > 0) {
      items.push({
        id: 'questions',
        label: VOYAGE_TAB_LABELS.questions,
        link: ['/voyages', key, 'questions'],
        count: openCount,
        status: { tone: 'warn', symbol: '!', sr: `${openCount} open` },
      });
    }
    return items;
  });

  protected readonly quietQuestions = computed((): NavItem | null => {
    if (this.openQuestions() > 0) return null;
    return {
      id: 'questions',
      label: VOYAGE_TAB_LABELS.questions,
      link: ['/voyages', this.key(), 'questions'],
      count: this.context.counts().questions,
    };
  });

  protected readonly traceItems = computed((): readonly NavItem[] => {
    const key = this.key();
    const counts = this.context.counts();
    const running = this.running();
    return TRACE_TABS.map((tab) => ({
      id: tab,
      label: VOYAGE_TAB_LABELS[tab],
      link: ['/voyages', key, tab],
      count:
        tab === 'runs' ? counts.runs : tab === 'gates' ? counts.gates : null,
      ...(tab === 'runs' && running ? { live: 'a run is on' } : {}),
    }));
  });

  protected readonly systemItems = computed((): readonly NavItem[] => {
    const key = this.key();
    return SYSTEM_TABS.map((tab) => ({
      id: tab,
      label: VOYAGE_TAB_LABELS[tab],
      link: ['/voyages', key, tab],
      count: null,
    }));
  });

  protected readonly activeInspectLabel = computed((): string | null => {
    const url = this.currentUrl();
    const match = /\/voyages\/[^/]+\/([^/?#]+)/.exec(url);
    const seg = match?.[1] as VoyageTab | undefined;
    if (seg === undefined || !INSPECT_TABS.includes(seg)) return null;
    return VOYAGE_TAB_LABELS[seg];
  });

  protected toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  protected closeMenu(): void {
    this.menuOpen.set(false);
  }

  protected onEscape(): void {
    if (!this.menuOpen()) return;
    this.menuOpen.set(false);
    this.inspectTrigger()?.nativeElement.focus();
  }

  protected onDocumentClick(event: MouseEvent): void {
    if (!this.menuOpen()) return;
    const target = event.target;
    if (target instanceof Node && !this.host.nativeElement.contains(target)) {
      this.menuOpen.set(false);
    }
  }
}

function toneStatus(tone: EvaluationTone, sr: string): NavStatus {
  switch (tone) {
    case 'passed':
      return { tone: 'ok', symbol: '✓', sr };
    case 'failed':
      return { tone: 'err', symbol: '✕', sr };
    case 'busy':
      return { tone: 'running', symbol: '◌', sr };
    case 'not_testable':
    case 'inconclusive':
      return { tone: 'warn', symbol: '!', sr };
  }
}

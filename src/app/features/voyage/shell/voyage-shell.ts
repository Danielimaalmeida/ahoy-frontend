import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import type { Crumb } from '@ui/breadcrumb/breadcrumb';
import { Breadcrumb } from '@ui/breadcrumb/breadcrumb';
import { Title } from '@angular/platform-browser';
import { filter } from 'rxjs';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterOutlet,
} from '@angular/router';
import { apiErrorView } from '@core/commands/command-error';
import { Banner } from '@ui/banner/banner';
import { Button } from '@ui/button/button';
import { EmptyState } from '@ui/empty-state/empty-state';
import { Panel } from '@ui/panel/panel';
import { Skeleton } from '@ui/skeleton/skeleton';
import { VoyageContext } from '../context/voyage-context';
import { AnchoredBanner } from '../header/anchored-banner';
import { CiWaitBanner } from '../header/ci-wait-banner';
import { KnowledgeReviews } from '../header/knowledge-reviews';
import { PrComments } from '../header/pr-comments';
import { UnderWayStrip } from '../header/under-way-strip';
import { VoyageHeader } from '../header/voyage-header';
import { BranchReleases } from '../context/branch-releases';
import { SlotDeploys } from '../context/slot-deploys';
import { LeaseCard } from '../header/lease-card';
import { AcceptanceEvaluations } from '../context/acceptance-evaluations';
import { DeliveryDecision } from '../tabs/plan/delivery-decision';
import { VoyageHealthRail } from './voyage-health-rail';
import { VoyageNav } from './voyage-nav';

/** What {@link runningTitle} puts before the page's title. */
const RUNNING_PREFIX = /^● Running · [^·]+?(?: · |$)/;

/**
 * The browser tab's title for a voyage: `title` with "● Running · PROJ-140 · " before it while `runningKey` names the
 * voyage, and without it otherwise. A prefix already there is replaced, never doubled.
 */
export function runningTitle(title: string, runningKey: string | null): string {
  const bare = title.replace(RUNNING_PREFIX, '');
  if (runningKey === null) return bare;
  return bare === ''
    ? `● Running · ${runningKey}`
    : `● Running · ${runningKey} · ${bare}`;
}

/**
 * The voyage page at `/voyages/:key` (plan, lane 4A): breadcrumb, header, the story's slot lease while it holds one or
 * its last deploy failed, its newest acceptance evaluation once it has one, the CI wait banner while Ahoy waits for a
 * pull request's checks, the Anchored banner when halted, the delivery decision while the delivery gate is open, the
 * Knowledge panel when done or halted, the Pull request comments panel at the delivery gate or done, the section tabs
 * (one URL each, with the counts) and the outlet the tabs render in. While the voyage runs, the Under way strip follows
 * the header, the Runs tab has a live dot and the browser tab's title starts with "● Running". It provides the page's
 * {@link VoyageContext}, which every tab injects. Until the story is read it shows the header's skeleton; a 404 shows
 * "This voyage doesn't exist" and any other failure "Can't reach Ahoy" with Try again.
 */
@Component({
  selector: 'ah-voyage-shell',
  imports: [
    AnchoredBanner,
    CiWaitBanner,
    DeliveryDecision,
    LeaseCard,
    Banner,
    Breadcrumb,
    Button,
    EmptyState,
    Panel,
    RouterLink,
    RouterOutlet,
    Skeleton,
    UnderWayStrip,
    VoyageHeader,
    VoyageHealthRail,
    VoyageNav,
  ],
  providers: [
    VoyageContext,
    BranchReleases,
    SlotDeploys,
    AcceptanceEvaluations,
    PrComments,
    KnowledgeReviews,
  ],
  styleUrl: './voyage-shell.scss',
  template: `
    <div class="voyage">
      @switch (context.status()) {
        @case ('ready') {
          <!-- The page header (page pattern): breadcrumb, the voyage's header and its tabs on one band. -->
          <div class="voyage__band ah-page-band">
            <ah-breadcrumb [items]="crumbs()" />
            <ah-voyage-header [stepper]="!onFlow()" />
            <ah-voyage-nav [key]="key()" />
          </div>
          <ah-lease-card />
          <ah-under-way-strip />
          <ah-ci-wait-banner />
          <ah-anchored-banner />
          <ah-delivery-decision />
          <div
            class="voyage__workspace"
            [class.voyage__workspace--with-rail]="showHealthRail()"
          >
            <div class="voyage__main">
              <router-outlet />
            </div>
            @if (showHealthRail()) {
              <aside class="voyage__rail" aria-label="Voyage overview">
                <ah-voyage-health-rail [key]="key()" />
              </aside>
            }
          </div>
        }
        @case ('notFound') {
          <ah-breadcrumb [items]="crumbs()" />
          <ah-panel>
            <ah-empty-state heading="This voyage doesn't exist"
              >There is no voyage {{ key() }}. It may have been mistyped.
              <a ahEmptyAction ahButton routerLink="/voyages">Go to Voyages</a>
            </ah-empty-state>
          </ah-panel>
        }
        @case ('error') {
          @if (errorView(); as e) {
            <ah-banner
              [variant]="e.variant"
              [heading]="e.heading"
              [tech]="e.tech ?? ''"
              icon="offline"
              announce="alert"
              >{{ e.text }}
              <span class="voyage__retry"
                ><button type="button" ahButton size="sm" (click)="retry()">
                  Try again
                </button></span
              ></ah-banner
            >
          }
        }
        @default {
          <ah-panel>
            <div class="ah-panel__body voyage__skeleton" aria-busy="true">
              <span class="ah-sr" role="status">Loading the voyage…</span>
              <ah-skeleton width="30%" [height]="20" />
              <ah-skeleton width="55%" [height]="22" />
              <ah-skeleton width="85%" [height]="28" />
              <ah-skeleton width="65%" />
            </div>
          </ah-panel>
        }
      }
    </div>
  `,
})
export class VoyageShell {
  /** The Jira key from `/voyages/:key`. */
  readonly key = input.required<string>();
  /** The path above the voyage's title: Voyages › its key. */
  protected readonly crumbs = computed((): readonly Crumb[] => [
    { label: 'Voyages', link: '/voyages' },
    { label: this.key() },
  ]);

  protected readonly context = inject(VoyageContext);
  private readonly router = inject(Router);
  private readonly navigated = toSignal(
    this.router.events.pipe(filter((event) => event instanceof NavigationEnd)),
    { initialValue: null }
  );

  /** Whether the Flow tab is open: its graph shows the phases, so the header leaves out the stepper there. */
  protected readonly onFlow = computed(() => {
    this.navigated();
    const cleanUrl = this.router.url.split(/[?#]/)[0] ?? '';
    return cleanUrl.split('/').filter(Boolean)[2] === 'flow';
  });

  /**
   * Show the slim Voyage Health Rail only on overview tabs (`plan`, `packages`) once the voyage has moved past
   * early planning / plan review — avoiding double-sidebar collisions on tabs that have their own right rail
   * (`questions`, `runs`, `artifacts`, `plan` before a structured plan exists) and redundancy on `verification`.
   */
  protected readonly showHealthRail = computed(() => {
    this.navigated();
    const story = this.context.story();
    if (story === null) return false;
    if (
      story.phase === 'intake' ||
      story.phase === 'planning' ||
      story.phase === 'plan_review'
    ) {
      return false;
    }
    const cleanUrl = this.router.url.split(/[?#]/)[0] ?? '';
    const segments = cleanUrl.split('/').filter(Boolean);
    const tab = segments[2] ?? 'plan';
    return tab === 'plan' || tab === 'packages';
  });

  protected readonly errorView = computed(() => {
    const error = this.context.error();
    return error === null ? null : apiErrorView(error);
  });

  constructor() {
    effect(() => this.context.open(this.key()));
    // "● Running · PROJ-140 · Models · Ahoy" in the browser tab while the voyage runs, so it shows from another tab too.
    // The tab routes set their own titles on navigation, so this runs again after each one and only adds or takes away
    // its prefix.
    const title = inject(Title);
    effect(() => {
      this.navigated();
      const story = this.context.story();
      title.setTitle(
        runningTitle(
          title.getTitle(),
          story?.status === 'running' ? story.key : null
        )
      );
    });
    inject(DestroyRef).onDestroy(() =>
      title.setTitle(runningTitle(title.getTitle(), null))
    );
  }

  protected retry(): void {
    void this.context.refresh();
  }
}

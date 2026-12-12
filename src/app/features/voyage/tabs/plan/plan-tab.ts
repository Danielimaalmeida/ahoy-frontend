import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { apiErrorView } from '@core/commands/command-error';
import { crewLabel } from '@domain/models';
import { parsePlan, planDelta } from '@domain/plan-outline';
import { currentQuestions } from '@domain/questions';
import { Banner } from '@ui/banner/banner';
import { Button } from '@ui/button/button';
import { EmptyState } from '@ui/empty-state/empty-state';
import { Markdown } from '@ui/markdown/markdown';
import { Panel, PanelBody, PanelHead } from '@ui/panel/panel';
import { RelativePipe } from '@ui/pipes/relative.pipe';
import { Skeleton } from '@ui/skeleton/skeleton';
import { runById, runCrew } from '../../context/crew';
import { VoyageContext } from '../../context/voyage-context';
import { DecisionConflictPanel } from './decision-conflict';
import { DecisionPanel } from './decision-panel';
import { PLAN_GATE, earlierSendBack } from './decision-view';
import { criteriaOf } from './plan-criteria';
import { PlanDecision } from './plan-decision';
import { PlanDocument } from './plan-document';
import { PlanFitPanel } from './plan-fit';
import { PlanNav, type PlanNavItem } from './plan-nav';
import { PlanPanelSection } from './plan-panel-section';
import { PlanReader, planAnchor } from './plan-reader';

/**
 * The Plan tab (plan, lane 4B): the plan the Cartographer wrote, read as its outline (in short, what changes, decisions,
 * not in this delivery, criteria, risks, the implementer's part) beside a nav of its sections, with what changed since
 * the last revision marked and the round that led to it; and "Approve the plan?" with the checks the plan asks for
 * (the plan's; another gate's sits above the tabs). A plan that does not follow the outline is shown as markdown. It
 * reads only: the decision goes through the `CommandRunner` of the voyage's context, one command at a time.
 */
@Component({
  selector: 'ah-plan-tab',
  imports: [
    Banner,
    Button,
    DecisionConflictPanel,
    DecisionPanel,
    EmptyState,
    Markdown,
    Panel,
    PanelBody,
    PanelHead,
    PlanFitPanel,
    PlanNav,
    PlanPanelSection,
    PlanReader,
    RelativePipe,
    RouterLink,
    Skeleton,
  ],
  providers: [PlanDecision, PlanDocument],
  styleUrl: './plan-tab.scss',
  template: `
    <div
      class="plan"
      [class.plan--outline]="outline().structured"
      [class.plan--aligned-side]="alignedSide()"
    >
      @if (outline().structured) {
        <ah-plan-nav class="plan__nav" [items]="navItems()" />
      }
      <article class="plan__main">
        <ah-panel>
          <ah-panel-head heading="Implementation plan">
            @if (revision(); as n) {
              <span class="ah-tag">revision {{ n }}</span>
            }
            @if (artifact(); as a) {
              <span class="ah-muted"
                >by {{ author() }}
                @if (a.runId; as runId) {
                  · run <span class="ah-mono">{{ runId }}</span>
                }
                · {{ a.createdAt | ahRelative }}</span
              >
            }
            @if (revision(); as n) {
              @if (n > 1) {
                <a
                  ahPanelActions
                  class="plan__compare"
                  [routerLink]="['/voyages', key(), 'artifacts']"
                  >Compare with revision {{ n - 1 }}</a
                >
              }
            }
          </ah-panel-head>
          <ah-panel-body>
            @switch (plan.status()) {
              @case ('ready') {
                @if (outline().structured) {
                  <p class="plan__stats">{{ stats() }}</p>
                  @if (since(); as s) {
                    <section
                      class="plan__since"
                      aria-label="Since the last revision"
                    >
                      <h3 class="plan__since-title">
                        Since revision {{ s.revision }}
                      </h3>
                      @if (s.record; as r) {
                        <p class="plan__quote">
                          <span
                            ><b>Sent back</b> by {{ r.actor }} ·
                            <span [title]="r.createdAt">{{
                              r.createdAt | ahRelative
                            }}</span></span
                          >
                          @if (r.message) {
                            <span>“{{ r.message }}”</span>
                          }
                        </p>
                      }
                      @if (s.changes.length > 0) {
                        <ul class="plan__changes">
                          @for (c of s.changes; track c.id) {
                            <li>
                              <span
                                class="plan__kind plan__kind--{{ c.kind }}"
                                >{{ c.kind }}</span
                              >
                              <b class="ah-mono">{{ c.id }}</b>
                              <span>{{ c.text }}</span>
                            </li>
                          }
                        </ul>
                      }
                      @if (s.answered > 0) {
                        <a
                          class="plan__more"
                          [routerLink]="['/voyages', key(), 'questions']"
                          >{{ s.answered }}
                          {{ s.answered === 1 ? 'question' : 'questions' }}
                          answered before this plan</a
                        >
                      }
                    </section>
                  }
                  <ah-plan-reader [outline]="outline()" [delta]="delta()" />
                } @else {
                  <ah-markdown
                    [source]="plan.text() ?? ''"
                    [changedBlocks]="plan.changed()"
                    [cards]="true"
                  />
                  @if (plan.changed().length > 0) {
                    <p class="ah-hint plan__legend">
                      <span class="ah-mark">Highlighted</span> blocks changed
                      since the last plan revision.
                    </p>
                  }
                }
              }
              @case ('none') {
                <ah-empty-state heading="No plan yet"
                  >{{ author() }} hasn't written one. It shows up here when a
                  planning run finishes.</ah-empty-state
                >
              }
              @case ('error') {
                @if (planError(); as e) {
                  <ah-banner
                    [variant]="e.variant"
                    [heading]="e.heading"
                    [tech]="e.tech ?? ''"
                    icon="offline"
                    >{{ e.text }}
                    <span class="plan__retry"
                      ><button
                        type="button"
                        ahButton
                        size="sm"
                        (click)="plan.retry()"
                      >
                        Try again
                      </button></span
                    ></ah-banner
                  >
                }
              }
              @default {
                <div aria-busy="true" class="plan__loading">
                  <span class="ah-sr" role="status">Loading the plan…</span>
                  <ah-skeleton width="40%" [height]="18" />
                  <ah-skeleton width="90%" />
                  <ah-skeleton width="75%" />
                  <ah-skeleton width="85%" />
                </div>
              }
            }
          </ah-panel-body>
        </ah-panel>
        <ah-plan-panel-section />
      </article>

      @if (plan.status() !== 'loading') {
        <aside class="plan__side" aria-label="Decision and criteria">
          @if (decidesHere()) {
            <ah-decision-conflict />
            <ah-decision-panel [checks]="outline().checks" />
          }
          <ah-plan-fit />

          @if (!outline().structured) {
            <ah-panel>
              <ah-panel-head
                heading="Acceptance criteria"
                [subtitle]="'' + criteria().length"
              />
              <ah-panel-body>
                <div class="plan__acs">
                  @for (c of criteria(); track c.id) {
                    <div class="plan__ac">
                      <b class="ah-mono">{{ c.id }}</b>
                      <span>{{ c.text }}</span>
                    </div>
                  } @empty {
                    <p class="ah-muted">
                      The plan has no acceptance criteria yet.
                    </p>
                  }
                </div>
              </ah-panel-body>
            </ah-panel>

            @if (earlier(); as e) {
              <ah-panel>
                <ah-panel-head heading="Earlier round" />
                <ah-panel-body>
                  @if (e.record; as r) {
                    <div class="plan__quote">
                      <span
                        ><b>Sent back</b> by {{ r.actor }} ·
                        <span [title]="r.createdAt">{{
                          r.createdAt | ahRelative
                        }}</span></span
                      >
                      @if (r.message) {
                        <span>“{{ r.message }}”</span>
                      }
                    </div>
                  }
                  @if (e.answered > 0) {
                    <a
                      class="plan__more"
                      [routerLink]="['/voyages', key(), 'questions']"
                      >{{ e.answered }}
                      {{ e.answered === 1 ? 'question' : 'questions' }} answered
                      before this plan</a
                    >
                  }
                </ah-panel-body>
              </ah-panel>
            }
          }
        </aside>
      }
    </div>
  `,
})
export class PlanTab {
  private readonly context = inject(VoyageContext);
  private readonly decision = inject(PlanDecision);

  protected readonly plan = inject(PlanDocument);
  protected readonly key = computed(() => this.context.key() ?? '');
  protected readonly artifact = this.plan.artifact;
  /** Aligns side cards under the plan column when the shell shows the Voyage Health Rail beside it. */
  protected readonly alignedSide = computed(() => {
    const phase = this.context.story()?.phase;
    return (
      phase !== undefined &&
      phase !== 'intake' &&
      phase !== 'planning' &&
      phase !== 'plan_review'
    );
  });
  protected readonly criteria = computed(() =>
    criteriaOf(this.context.state()?.criteria ?? [], this.plan.text())
  );

  /** The plan's revision number: the send-backs of the plan gate and one (G10), not the artifact set's revision. */
  protected readonly revision = computed(() => {
    const state = this.context.state();
    return state === null ? null : (state.revisions.get(PLAN_GATE) ?? 0) + 1;
  });

  /** Who wrote the plan: the crew member of its run, else the Cartographer. */
  protected readonly author = computed(() => {
    const run = runById(this.context.runs(), this.artifact()?.runId ?? null);
    return run === undefined ? crewLabel('planning') : runCrew(run);
  });

  /** The plan's decision is taken here; another open gate's (the delivery's) above the tabs. */
  protected readonly decidesHere = computed(() => {
    const gate = this.context.gateKey();
    return gate === null || gate === PLAN_GATE;
  });

  protected readonly planError = computed(() => {
    const error = this.plan.error();
    return error === null ? null : apiErrorView(error);
  });

  /** The plan read as its outline; not `structured` when it does not follow the Cartographer's brief. */
  protected readonly outline = computed(() => parsePlan(this.plan.text()));

  /** What differs from the revision before, when both follow the outline. */
  protected readonly delta = computed(() => {
    const before = this.plan.comparison();
    return before === null
      ? null
      : planDelta(parsePlan(before.text), this.outline());
  });

  /** The nav: each section of the plan and the implementer's part, with a dot on those that changed. */
  protected readonly navItems = computed<readonly PlanNavItem[]>(() => {
    const outline = this.outline();
    const changed = this.delta()?.sections ?? new Set<string>();
    const items = outline.sections.map((section) => ({
      anchor: planAnchor(section.id),
      label: section.heading,
      changed: changed.has(section.id),
    }));
    const impl = outline.implementer;
    return impl === null
      ? items
      : [
          ...items,
          {
            anchor: planAnchor(impl.id),
            label: 'For the implementer',
            changed: changed.has(impl.id),
          },
        ];
  });

  /** "2 repositories · 3 work packages · …": the size of the plan at a glance. */
  protected readonly stats = computed(() => {
    const plan = this.outline();
    const count = (n: number, one: string, many: string): string =>
      `${n} ${n === 1 ? one : many}`;
    return [
      count(plan.repos.length, 'repository', 'repositories'),
      count(plan.workPackages.length, 'work package', 'work packages'),
      count(plan.criteria.length, 'criterion', 'criteria'),
      count(plan.decisions.length, 'decision', 'decisions'),
      count(plan.risks.filter((r) => r.id !== null).length, 'risk', 'risks'),
    ].join(' · ');
  });

  /** What led to this revision and what it changed; null for the first revision, which has nothing before it. */
  protected readonly since = computed(() => {
    const revision = this.revision();
    const delta = this.delta();
    const earlier = this.earlier();
    if (revision === null || revision < 2) return null;
    const changes = delta?.changes ?? [];
    if (earlier === null && changes.length === 0) return null;
    return {
      revision: revision - 1,
      record: earlier?.record ?? null,
      answered: earlier?.answered ?? 0,
      changes,
    };
  });

  /** The last send-back and the answers before this plan, for "Earlier round"; null when there is neither. */
  protected readonly earlier = computed(() => {
    const record = earlierSendBack(this.decision.records(), PLAN_GATE);
    const answered = currentQuestions(
      this.context.handle()?.questions.value() ?? []
    ).filter((q) => q.answer !== null).length;
    return record === null && answered === 0 ? null : { record, answered };
  });
}

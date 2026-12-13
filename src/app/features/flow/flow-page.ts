import { Component, computed, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import type { FlowItem } from '@core/api/types';
import { CLOCK } from '@core/realtime/clock';
import { JiraLinks } from '@core/stores/jira-links';
import { formatAiu } from '@domain/aiu';
import {
  FLOW_COLUMN_WORDS,
  cycleTimeLabel,
  flowColumn,
  flowNow,
  flowTurn,
  medianMs,
  pullRequestWords,
  readinessWords,
  releaseWords,
  slotWords,
  type FlowColumn,
  type TurnWords,
} from '@domain/flow';
import { ownerLabel } from '@domain/identifiers';
import { readinessSummary } from '@domain/harness-fit';
import { PHASES, phaseIndex, phaseLabel } from '@domain/phases';
import { clockTime } from '@domain/slot-deploys';
import type { BacklogReadiness } from '@domain/types';
import { Banner } from '@ui/banner/banner';
import { Button } from '@ui/button/button';
import { RelativePipe } from '@ui/pipes/relative.pipe';
import { Skeleton } from '@ui/skeleton/skeleton';
import { StatusBadge } from '@ui/status-badge/status-badge';
import { Key } from '@ui/table/table';
import { FlowStore } from './flow-store';

/** One card of the board: the item and what the card says about it. */
interface Card {
  readonly item: FlowItem;
  readonly turn: TurnWords;
  readonly now: string | null;
  readonly step: string;
  readonly action: { readonly label: string; readonly primary: boolean };
}

/** The middle columns, which hold voyages. */
const VOYAGE_COLUMNS = ['plan', 'build', 'deliver'] as const;

/**
 * In progress (`/`): every story the team has committed to, from ready in Jira to delivered, on a board of five columns,
 * and whose turn it is on each (`ahoy-hosted` design §5 "In progress"). Each card names its exact phase, what is happening
 * inside it, its pull requests and the environments it is in. Read-only, 0 AIU: its buttons open the voyage or Set sail.
 */
@Component({
  selector: 'ah-flow-page',
  imports: [
    Banner,
    Button,
    Key,
    NgTemplateOutlet,
    RelativePipe,
    RouterLink,
    Skeleton,
    StatusBadge,
  ],
  providers: [FlowStore],
  styles: `
    :host {
      display: block;
    }
    .flow {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
    }
    .flow__head {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      gap: var(--space-3) var(--space-6);
    }
    .flow__title {
      margin: 0;
      font-size: 24px;
      font-weight: 700;
      letter-spacing: -0.01em;
      line-height: 1.2;
    }
    .flow__stats {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2) var(--space-5);
      margin: 0 0 0 auto;
      padding: 0;
      list-style: none;
      font-size: 12.5px;
      color: var(--ink-muted);
    }
    .flow__stats b {
      color: var(--ink);
    }
    .flow__stats .you,
    .flow__stats .you b {
      color: var(--status-decision-fg);
      font-weight: 600;
    }
    .board {
      display: grid;
      grid-template-columns:
        minmax(200px, 0.8fr) repeat(3, minmax(240px, 1.2fr))
        minmax(200px, 0.8fr);
      gap: var(--space-3);
      align-items: start;
    }
    @media (max-width: 1100px) {
      .board {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    @media (max-width: 640px) {
      .board {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .col {
      background: var(--surface-sunken);
      border-radius: var(--radius-lg);
      padding: var(--space-2);
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      min-width: 0;
      min-height: 160px;
    }
    .col__head {
      display: flex;
      align-items: baseline;
      gap: var(--space-1\\.5);
      padding: 0 var(--space-1);
      margin: 0;
      font-size: 13px;
      font-weight: 700;
    }
    .col__n {
      font-size: 11.5px;
      color: var(--ink-muted);
      font-weight: 600;
    }
    .col__sub {
      font-size: 11px;
      color: var(--ink-muted);
      padding: 0 var(--space-1);
      margin-top: calc(-1 * var(--space-1\\.5));
    }
    .col__empty {
      font-size: 12px;
      color: var(--ink-muted);
      padding: var(--space-2) var(--space-1);
    }
    .cards {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--radius-md);
      padding: var(--space-2\\.5);
      display: flex;
      flex-direction: column;
      gap: var(--space-1\\.5);
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .card--you {
      box-shadow: inset 3px 0 0 var(--status-decision-fg);
    }
    .card--halted {
      box-shadow: inset 3px 0 0 var(--status-halted-fg);
    }
    .card--ready {
      border-style: dashed;
    }
    .card__top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-1\\.5);
    }
    .card__top ah-status-badge,
    .card__top .ah-badge {
      margin-left: auto;
    }
    .card__title {
      font-weight: 600;
      color: var(--ink);
      text-decoration: none;
      line-height: 1.35;
    }
    .card__title:hover {
      text-decoration: underline;
    }
    .card__step {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--ink-muted);
    }
    .card__turn {
      font-size: 12px;
      font-weight: 600;
    }
    .card__turn--you {
      color: var(--status-decision-fg);
    }
    .card__turn--ahoy {
      color: var(--status-running-fg);
    }
    .card__turn--halted {
      color: var(--status-halted-fg);
    }
    .card__turn--wait {
      color: var(--ink-soft);
    }
    .card__now {
      font-size: 12px;
      color: var(--ink-soft);
    }
    .lines {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--space-1);
      font-size: 11.5px;
      color: var(--ink-soft);
    }
    .lines li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-1\\.5);
    }
    .lines a {
      font-family: var(--font-mono);
      color: var(--accent-text);
    }
    .card__foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
      border-top: 1px solid var(--line-soft);
      padding-top: var(--space-1\\.5);
      font-size: 11.5px;
      color: var(--ink-muted);
    }
    .card__foot .since {
      margin-left: auto;
    }
    .card__action {
      align-self: flex-start;
    }
  `,
  template: `
    <div class="flow">
      <div class="flow__head">
        <div>
          <h1 class="flow__title">In progress</h1>
          <div class="ah-muted">
            Every story the team has committed to, from ready to delivered, and
            whose turn it is.
          </div>
        </div>
        @if (store.board.value(); as board) {
          <ul class="flow__stats" aria-label="Summary">
            @if (waitingOnYou() > 0) {
              <li class="you">
                <b>{{ waitingOnYou() }}</b> wait on you
              </li>
            }
            <li>
              <b>{{ inAhoy() }}</b> in Ahoy
            </li>
            @if (readyItems(); as ready) {
              <li>
                <b>{{ ready.length }}</b> ready to start
              </li>
            }
            <li>
              <b>{{ delivered().length }}</b> delivered in
              {{ board.doneDays }} days
            </li>
            @if (cycleTime(); as time) {
              <li>
                cycle time <b>{{ time }}</b> median
              </li>
            }
          </ul>
        }
      </div>

      @if (store.board.status() === 'error') {
        <ah-banner variant="error" heading="Could not read the voyages">
          Nothing you did is lost.
          <button ahButton size="sm" type="button" (click)="retry()">
            Try again
          </button>
        </ah-banner>
      }
      @if (store.board.value()?.truncated) {
        <ah-banner variant="notice" icon="info" announce="off">
          Only the 200 most recently changed voyages are shown.
        </ah-banner>
      }

      <div class="board" [attr.aria-busy]="store.board.status() === 'loading'">
        <section class="col" aria-labelledby="flow-col-ready">
          <h2 class="col__head" id="flow-col-ready">
            {{ words.ready.heading }}
            @if (readyItems(); as ready) {
              <span class="col__n">{{ ready.length }}</span>
            }
          </h2>
          <div class="col__sub">{{ readySub() }}</div>
          @switch (store.ready().kind) {
            @case ('loading') {
              <ah-skeleton width="100%" [height]="80" />
            }
            @case ('jira_off') {
              <p class="col__empty">
                Connect Jira in
                <a routerLink="/settings/jira">Team settings › Jira</a> to see
                the stories ready to start.
              </p>
            }
            @case ('no_statuses') {
              <p class="col__empty">
                Choose which Jira statuses mean ready in
                <a routerLink="/settings/jira">Team settings › Jira</a>.
              </p>
            }
            @case ('error') {
              <p class="col__empty">
                Could not read the backlog.
                <button
                  ahButton="ghost"
                  size="sm"
                  type="button"
                  (click)="retryReady()"
                >
                  Try again
                </button>
              </p>
            }
            @case ('ready') {
              @if (readyItems()?.length === 0) {
                <p class="col__empty">Nothing waiting.</p>
              }
              <ul class="cards">
                @for (issue of readyItems(); track issue.key) {
                  <li class="card card--ready">
                    <div class="card__top">
                      <span ahKey>{{ issue.key }}</span>
                      <span class="ah-tag">{{ issue.status }}</span>
                    </div>
                    <span
                      class="ah-badge ah-badge--{{
                        readinessWords(issue.readiness.verdict).badge
                      }}"
                      [attr.title]="readinessText(issue.readiness)"
                      >Harness:
                      {{ readinessWords(issue.readiness.verdict).label }}</span
                    >
                    <span class="card__title">{{ issue.summary }}</span>
                    <div class="card__foot">
                      @if (jiraUrl(issue.key); as url) {
                        <a
                          [href]="url"
                          target="_blank"
                          rel="noopener noreferrer"
                          [attr.aria-label]="
                            'Open ' + issue.key + ' in Jira (new tab)'
                          "
                          >Jira ↗</a
                        >
                      }
                      <a
                        ahButton="primary"
                        size="sm"
                        class="since"
                        routerLink="/voyages/new"
                        [queryParams]="{ key: issue.key, title: issue.summary }"
                        [attr.aria-label]="'Start voyage for ' + issue.key"
                        >Start voyage</a
                      >
                    </div>
                  </li>
                }
              </ul>
            }
          }
        </section>

        @for (column of voyageColumns; track column) {
          <section class="col" [attr.aria-labelledby]="'flow-col-' + column">
            <h2 class="col__head" [id]="'flow-col-' + column">
              {{ words[column].heading }}
              @if (store.board.value()) {
                <span class="col__n">{{ cards()[column].length }}</span>
              }
            </h2>
            <div class="col__sub">{{ words[column].sub }}</div>
            @if (!store.board.value()) {
              @if (store.board.status() !== 'error') {
                <ah-skeleton width="100%" [height]="120" />
              }
            } @else if (cards()[column].length === 0) {
              <p class="col__empty">No voyage here.</p>
            }
            <ul class="cards">
              @for (card of cards()[column]; track card.item.story.key) {
                <li
                  class="card"
                  [class.card--you]="card.turn.turn === 'you'"
                  [class.card--halted]="card.turn.turn === 'halted'"
                >
                  <div class="card__top">
                    <a ahKey [routerLink]="['/voyages', card.item.story.key]">{{
                      card.item.story.key
                    }}</a>
                    @if (card.item.story.isDefect) {
                      <span class="ah-tag ah-tag--outline">Defect</span>
                    }
                    <ah-status-badge
                      [status]="card.item.story.status"
                      [phase]="card.item.story.phase"
                    />
                  </div>
                  <a
                    class="card__title"
                    [routerLink]="['/voyages', card.item.story.key]"
                    >{{ card.item.story.title ?? card.item.story.key }}</a
                  >
                  <span class="card__step">{{ card.step }}</span>
                  <span class="card__turn card__turn--{{ card.turn.turn }}">{{
                    card.turn.label
                  }}</span>
                  @if (card.now) {
                    <span class="card__now">{{ card.now }}</span>
                  }
                  <ng-container
                    *ngTemplateOutlet="lines; context: { $implicit: card.item }"
                  />
                  @if (card.action.primary) {
                    <a
                      ahButton="primary"
                      size="sm"
                      class="card__action"
                      [routerLink]="['/voyages', card.item.story.key]"
                      [attr.aria-label]="
                        card.action.label + ' for ' + card.item.story.key
                      "
                      >{{ card.action.label }}</a
                    >
                  }
                  <div class="card__foot">
                    <span>{{ owner(card.item) }}</span>
                    <span
                      >{{ aiu(card.item.story.spentNanoAiu) }} /
                      {{ aiu(card.item.story.budgetNanoAiu) }} AIU</span
                    >
                    <span class="since" title="Time in this phase">{{
                      card.item.phaseSince | ahRelative: 'waiting'
                    }}</span>
                  </div>
                </li>
              }
            </ul>
          </section>
        }

        <section class="col" aria-labelledby="flow-col-done">
          <h2 class="col__head" id="flow-col-done">
            {{ words.done.heading }}
            @if (store.board.value()) {
              <span class="col__n">{{ delivered().length }}</span>
            }
          </h2>
          <div class="col__sub">
            @if (store.board.value(); as board) {
              The last {{ board.doneDays }} days
            } @else {
              {{ words.done.sub }}
            }
          </div>
          @if (store.board.value() && delivered().length === 0) {
            <p class="col__empty">Nothing delivered lately.</p>
          }
          <ul class="cards">
            @for (item of delivered(); track item.story.key) {
              <li class="card">
                <div class="card__top">
                  <a ahKey [routerLink]="['/voyages', item.story.key]">{{
                    item.story.key
                  }}</a>
                  <ah-status-badge
                    [status]="item.story.status"
                    [phase]="item.story.phase"
                  />
                </div>
                <a
                  class="card__title"
                  [routerLink]="['/voyages', item.story.key]"
                  >{{ item.story.title ?? item.story.key }}</a
                >
                <ng-container
                  *ngTemplateOutlet="lines; context: { $implicit: item }"
                />
                <div class="card__foot">
                  <span>{{ item.story.updatedAt | ahRelative }}</span>
                  <span class="since"
                    >{{ aiu(item.story.spentNanoAiu) }} AIU</span
                  >
                </div>
              </li>
            }
          </ul>
        </section>
      </div>
    </div>

    <ng-template #lines let-item>
      @if (item.pullRequests.length + item.releases.length > 0 || item.slot) {
        <ul class="lines" aria-label="Pull requests and environments">
          @for (pr of item.pullRequests; track pr.repo) {
            <li>
              @if (pr.url) {
                <a
                  [href]="pr.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  [attr.aria-label]="
                    'Pull request ' + pr.repo + ' #' + pr.number + ' (new tab)'
                  "
                  >{{ pr.repo }} #{{ pr.number }}</a
                >
              } @else {
                <span class="ah-mono">{{ pr.repo }} #{{ pr.number }}</span>
              }
              @if (prWords(pr.state); as words) {
                <span class="ah-badge ah-badge--{{ words.badge }}">{{
                  words.label
                }}</span>
              }
            </li>
          }
          @if (item.slot; as slot) {
            <li>
              <a
                [href]="slot.baseUrl"
                target="_blank"
                rel="noopener noreferrer"
                [attr.aria-label]="'Open ' + slot.slotKey + ' (new tab)'"
                >{{ slot.slotKey }} ↗</a
              >
              <span
                class="ah-badge ah-badge--{{ slotWords(slot.state).badge }}"
                >{{ slotWords(slot.state).label }}</span
              >
              @if (slot.endsAt) {
                <span>until {{ until(slot.endsAt) }}</span>
              }
            </li>
          }
          @for (release of item.releases; track release.id) {
            <li>
              <span class="ah-mono">TEST</span>
              <span
                class="ah-badge ah-badge--{{
                  releaseWords(release.status).badge
                }}"
                >{{ releaseWords(release.status).label }}</span
              >
              <span>{{ release.repo }} #{{ release.prNumber }}</span>
            </li>
          }
        </ul>
      }
    </ng-template>
  `,
})
export class FlowPage {
  protected readonly store = inject(FlowStore);
  private readonly clock = inject(CLOCK);
  private readonly jira = inject(JiraLinks);

  protected readonly words = FLOW_COLUMN_WORDS;
  protected readonly voyageColumns = VOYAGE_COLUMNS;
  protected readonly prWords = pullRequestWords;
  protected readonly slotWords = slotWords;
  protected readonly releaseWords = releaseWords;
  protected readonly readinessWords = readinessWords;

  private readonly items = computed(
    () => this.store.board.value()?.items ?? []
  );

  /** The voyages on the board, by column, the ones waiting on a person first, then the longest in their phase. */
  protected readonly cards = computed(() => {
    const byColumn: Record<FlowColumn, Card[]> = {
      ready: [],
      plan: [],
      build: [],
      deliver: [],
      done: [],
    };
    for (const item of this.items()) {
      const column = flowColumn(item.story);
      if (column === 'done') continue;
      const turn = flowTurn(item);
      byColumn[column].push({
        item,
        turn,
        now: flowNow(item),
        step: stepOf(item.story.phase),
        action: actionOf(item, turn),
      });
    }
    for (const column of VOYAGE_COLUMNS)
      byColumn[column].sort(
        (a, b) =>
          Number(needsPerson(b.turn)) - Number(needsPerson(a.turn)) ||
          a.item.phaseSince.localeCompare(b.item.phaseSince)
      );
    return byColumn;
  });

  /** The voyages delivered lately, newest first. */
  protected readonly delivered = computed(() =>
    this.items()
      .filter((i) => flowColumn(i.story) === 'done')
      .sort((a, b) => b.phaseSince.localeCompare(a.phaseSince))
  );

  protected readonly inAhoy = computed(
    () => this.items().length - this.delivered().length
  );

  protected readonly waitingOnYou = computed(
    () =>
      VOYAGE_COLUMNS.flatMap((c) => this.cards()[c]).filter((c) =>
        needsPerson(c.turn)
      ).length
  );

  /** The median time from start (the voyage's creation) to delivery (its move to done), or null for none. */
  protected readonly cycleTime = computed(() => {
    const median = medianMs(
      this.delivered().map(
        (i) => Date.parse(i.phaseSince) - Date.parse(i.story.createdAt)
      )
    );
    return median === null ? null : cycleTimeLabel(median);
  });

  /** The ready Jira items, or null while the column says something else. */
  protected readonly readyItems = computed(() => {
    const ready = this.store.ready();
    return ready.kind === 'ready' ? ready.items : null;
  });

  /** Under "Ready to start": the statuses that count. */
  protected readonly readySub = computed(() => {
    const statuses = this.store.readyStatuses();
    return statuses.length > 0
      ? `Jira: ${statuses.join(', ')}`
      : FLOW_COLUMN_WORDS.ready.sub;
  });

  constructor() {
    void this.store.load();
    void this.jira.load();
  }

  protected retry(): void {
    void this.store.board.refresh();
  }

  protected retryReady(): void {
    void this.store.loadReady();
  }

  protected jiraUrl(key: string): string | null {
    return this.jira.issueUrl(key);
  }

  protected owner(item: FlowItem): string {
    return ownerLabel(item.story);
  }

  protected aiu(nanoAiu: number): string {
    return formatAiu(nanoAiu);
  }

  /** The time a slot ends, "17:45", or the day too when it is not today. */
  protected until(at: string): string {
    const date = new Date(at);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toDateString() === this.clock.now().toDateString()
      ? clockTime(date)
      : `${date.toLocaleDateString()} ${clockTime(date)}`;
  }

  protected readinessText(readiness: BacklogReadiness): string {
    return readinessSummary(readiness);
  }
}

/** Whether a person must act: answer, decide, or resume or unblock a stopped voyage. */
function needsPerson(turn: TurnWords): boolean {
  return turn.turn === 'you' || turn.turn === 'halted';
}

/** "Implementation · 5 of 8", or the phase alone when it has no position. */
function stepOf(phase: string): string {
  const index = phaseIndex(phase);
  const words = phaseLabel(phase);
  return index === null ? words : `${words} · ${index} of ${PHASES.length}`;
}

/** The card's button: what a person does on a voyage waiting on them; the others open it from the title. */
function actionOf(
  item: FlowItem,
  turn: TurnWords
): { readonly label: string; readonly primary: boolean } {
  if (turn.turn === 'halted') return { label: 'Open voyage', primary: true };
  if (turn.turn !== 'you') return { label: 'Open voyage', primary: false };
  if (item.story.status === 'awaiting_input')
    return { label: 'Answer', primary: true };
  if (item.story.phase === 'plan_review')
    return { label: 'Review plan', primary: true };
  return { label: 'Decide', primary: true };
}

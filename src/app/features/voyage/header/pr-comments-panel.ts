import { Component, computed, inject, input, signal } from '@angular/core';
import type { PrCommentRuling } from '@core/api/types';
import {
  assessBlock,
  commentPlace,
  replyLabel,
  RULING_LABELS,
  waitingLabel,
  type AssessBlock,
  type CommentReplyStatus,
  type CommentRuling,
} from '@domain/pr-comments';
import { Button } from '@ui/button/button';
import { RelativePipe } from '@ui/pipes/relative.pipe';
import { VoyageContext } from '../context/voyage-context';
import { VoyageDialogs } from '../dialogs/voyage-dialogs';
import { PrComments } from './pr-comments';

/** How many rulings an opened panel lists before "Show the other N". */
const FIRST_RULINGS = 4;

/** Why Assess comments is not offered, in words. */
const BLOCKED: Readonly<Record<AssessBlock, string>> = {
  not_at_delivery:
    'People’s comments can be assessed at the delivery gate, or once the voyage is done while a pull request is open.',
  running: 'A run is in progress; assess the comments once it has ended.',
  not_counted:
    'The pull requests have not been counted yet: Assess comments is offered once they are, within a few minutes.',
  no_open_pr:
    'Every pull request of this voyage is merged or closed: a change now is a new story.',
  no_budget: 'No budget left: raise the budget first.',
};

/**
 * The Pull request comments panel (`ahoy-hosted` design §4, "PR comments"). Copilot's comments are ruled on by the
 * reviewer in every review round by themselves; people's only when someone clicks Assess comments, which this panel
 * offers at the delivery gate or on a done voyage with an open pull request, with the count of people's comments the
 * reconciler last found without a ruling. It starts closed, as one line with how many comments wait and how many were
 * ruled; opened, it lists the newest rulings (all of them on "Show the other N") as conversational review-thread
 * cards, each with its semantic ruling pill, file chip, reason, and GitHub reply status. Comment text is untrusted and
 * shown as plain text. Hidden while there is nothing to assess and nothing ruled.
 */
@Component({
  selector: 'ah-pr-comments-panel',
  imports: [Button, RelativePipe],
  styles: `
    :host {
      display: contents;
    }
    .comments {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
      overflow-wrap: anywhere;
    }
    .comments p {
      margin: 0;
    }
    .comments__head--closed {
      border-bottom: 0;
    }
    .comments__title {
      margin: 0;
    }
    .comments__toggle {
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
    .comments__toggle:focus-visible {
      outline: 2px solid var(--focus);
      outline-offset: 2px;
      border-radius: var(--radius-sm);
    }
    .comments__chevron {
      width: 16px;
      height: 16px;
      fill: none;
      stroke: var(--ink-muted);
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    [aria-expanded='true'] .comments__chevron {
      transform: rotate(90deg);
    }
    @media (prefers-reduced-motion: no-preference) {
      .comments__chevron {
        transition: transform 0.15s;
      }
    }
    .comments__pill {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
      height: 20px;
      padding: 0 var(--space-2);
      border-radius: var(--radius-pill);
      background: var(--surface-hover);
      color: var(--ink-soft);
      font-size: 11.5px;
      font-weight: 600;
      white-space: nowrap;
    }
    .comments__pill--waiting {
      background: var(--status-decision-bg);
      color: var(--status-decision-fg);
    }
    .comments__pill--accepted {
      background: var(--status-done-bg);
      color: var(--status-done-fg);
    }
    .comments__pill--question {
      background: var(--status-input-bg);
      color: var(--status-input-fg);
    }
    .comments__assess {
      margin-left: auto;
    }
    .comments__status {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-1\\.5) var(--space-4);
      padding: var(--space-2\\.5) var(--space-3);
      border: 1px solid var(--line-soft);
      border-radius: var(--radius-md);
      background: var(--surface-raised);
      font-size: 12.5px;
    }
    .comments__status-main {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-1\\.5);
    }
    .comments__status-help {
      font-size: 12px;
    }
    .comments__threads {
      display: flex;
      flex-direction: column;
      gap: var(--space-2\\.5);
    }
    .comments__thread {
      border: 1px solid var(--line);
      border-radius: var(--radius-lg);
      background: var(--surface);
      overflow: hidden;
    }
    .comments__thread-top {
      display: flex;
      flex-direction: column;
      gap: var(--space-1\\.5);
      padding: var(--space-2\\.5) var(--space-3\\.5);
    }
    .comments__thread-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
    }
    .comments__thread-who {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-1\\.5);
      font-size: 12.5px;
    }
    .comments__file {
      display: inline-flex;
      align-items: center;
      padding: 1px var(--space-1\\.5);
      border-radius: var(--radius-sm);
      background: var(--surface-sunken);
      color: var(--ink-soft);
      font-family: var(--font-mono);
      font-size: 11.5px;
    }
    .comments__reply {
      display: inline-flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 2px;
      font-size: 11.5px;
      font-weight: 500;
      color: var(--ink-muted);
    }
    .comments__reply--replied {
      color: var(--status-done-fg);
    }
    .comments__reply--error {
      color: var(--danger-text);
    }
    .comments__excerpt {
      color: var(--ink);
      font-size: 13.5px;
      line-height: 1.5;
      white-space: pre-line;
    }
    .comments__ruling-box {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: var(--space-2\\.5) var(--space-3\\.5);
      border-top: 1px solid var(--line-soft);
      background: var(--surface-raised);
    }
    .comments__ruling-label {
      color: var(--ink-muted);
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .comments__reason {
      max-width: 78ch;
      color: var(--ink-soft);
      font-size: 13px;
      line-height: 1.5;
    }
    .comments__more {
      align-self: flex-start;
    }
  `,
  template: `
    @if (visible()) {
      <section class="ah-panel" aria-labelledby="pr-comments-title">
        <div class="ah-panel__head" [class.comments__head--closed]="!open()">
          <h2 class="ah-panel__title comments__title" id="pr-comments-title">
            <button
              type="button"
              class="comments__toggle"
              aria-controls="pr-comments-body"
              [attr.aria-expanded]="open()"
              (click)="toggle()"
            >
              <svg
                class="comments__chevron"
                viewBox="0 0 24 24"
                aria-hidden="true"
                focusable="false"
              >
                <path d="M9 6l6 6-6 6" />
              </svg>
              Pull request comments
            </button>
          </h2>
          @if (count(); as c) {
            <span
              class="comments__pill"
              [class.comments__pill--waiting]="c.waiting > 0"
              >{{ c.waiting }} waiting</span
            >
          }
          @if (rulings().length > 0) {
            <span class="comments__pill">{{ rulings().length }} ruled</span>
          }
          @if (count(); as c) {
            <span class="ah-muted comments__counted"
              >· counted {{ c.checkedAt | ahRelative }}</span
            >
          }
          @if (offered()) {
            <button
              type="button"
              ahButton="soft"
              size="sm"
              class="comments__assess"
              (click)="assess()"
            >
              Assess comments
            </button>
          }
        </div>
        @if (open()) {
          <div class="ah-panel__body" id="pr-comments-body">
            <div class="comments">
              <div class="comments__status">
                <div class="comments__status-main">
                  @if (count(); as c) {
                    <b>{{ waiting() }}</b>
                    <span class="ah-muted">
                      · on {{ c.openPrs }} open pull request{{
                        c.openPrs === 1 ? '' : 's'
                      }}</span
                    >
                    @if (c.error !== null) {
                      <span class="ah-muted">
                        · The last count could not read GitHub ({{ c.error }});
                        the number is the one before.</span
                      >
                    }
                  } @else if (comments.state() === 'error') {
                    <span class="ah-muted">
                      Could not read the pull request comments.
                    </span>
                    <button
                      type="button"
                      ahButton="ghost"
                      size="sm"
                      (click)="comments.load()"
                    >
                      Try again
                    </button>
                  } @else if (comments.state() === 'ready') {
                    <span class="ah-muted">
                      People’s comments are counted every few minutes while the
                      voyage waits at the delivery gate or is done.
                    </span>
                  }
                  @if (blocked(); as why) {
                    <span class="ah-muted">· {{ why }}</span>
                  }
                </div>
                <span class="ah-muted comments__status-help">
                  Copilot’s reviewed every round · people’s on request
                </span>
              </div>

              @if (shown().length > 0) {
                <div class="comments__threads">
                  @for (row of shown(); track row.id) {
                    <article class="comments__thread">
                      <div class="comments__thread-top">
                        <div class="comments__thread-meta">
                          <div class="comments__thread-who">
                            <span
                              class="comments__pill"
                              [class.comments__pill--accepted]="
                                row.rulingKind === 'accepted'
                              "
                              [class.comments__pill--question]="
                                row.rulingKind === 'question'
                              "
                            >
                              {{ row.ruling }}
                              @if (row.severity !== null) {
                                · {{ row.severity }}
                              }
                            </span>
                            <b>{{ row.author }}</b>
                            <span class="ah-muted">
                              {{ row.source }} · {{ row.repo }} #{{
                                row.prNumber
                              }}
                            </span>
                            <span class="comments__file" [title]="row.place">{{
                              row.shortPlace
                            }}</span>
                          </div>
                          <div
                            class="comments__reply"
                            [class.comments__reply--replied]="
                              row.replyStatus === 'replied'
                            "
                            [class.comments__reply--error]="
                              row.replyError !== null
                            "
                          >
                            <span>{{ row.reply }}</span>
                            @if (row.replyError !== null) {
                              <span>{{ row.replyError }}</span>
                            }
                          </div>
                        </div>
                        <p class="comments__excerpt">{{ row.excerpt }}</p>
                      </div>
                      <div class="comments__ruling-box">
                        <span class="comments__ruling-label"
                          >Ahoy’s ruling</span
                        >
                        <p class="comments__reason">{{ row.reason }}</p>
                      </div>
                    </article>
                  }
                </div>
                @if (hidden() > 0) {
                  <button
                    type="button"
                    ahButton="ghost"
                    size="sm"
                    class="comments__more"
                    (click)="showAll.set(true)"
                  >
                    Show the other {{ hidden() }}
                    {{ hidden() === 1 ? 'ruling' : 'rulings' }}
                  </button>
                }
              }
            </div>
          </div>
        }
      </section>
    }
  `,
})
export class PrCommentsPanel {
  private readonly context = inject(VoyageContext);
  private readonly dialogs = inject(VoyageDialogs);
  protected readonly comments = inject(PrComments);

  protected readonly count = computed(
    () => this.comments.comments()?.count ?? null
  );
  protected readonly waiting = computed(() => waitingLabel(this.count()));

  /** Why the button is not offered, or null when it is. */
  private readonly block = computed((): AssessBlock | null => {
    const story = this.context.story();
    if (story === null) return 'not_at_delivery';
    return assessBlock(
      story,
      this.context.gateKey(),
      this.count(),
      this.context.remainingNanoAiu()
    );
  });

  protected readonly offered = computed(() => this.block() === null);

  /** The reason the button is missing, shown only where the voyage could otherwise take it. */
  protected readonly blocked = computed(() => {
    const block = this.block();
    return block === null || block === 'not_at_delivery'
      ? null
      : BLOCKED[block];
  });

  /** Every ruling, newest first. */
  protected readonly rulings = computed(() =>
    [...(this.comments.comments()?.rulings ?? [])]
      .sort((a, b) => b.ruledAt.localeCompare(a.ruledAt))
      .map(rulingRow)
  );

  /** When true (e.g. inside the Verification tab), the panel starts expanded. */
  readonly defaultOpen = input(false);
  /** Explicit user toggle override; null falls back to {@link defaultOpen}. */
  private readonly openOverride = signal<boolean | null>(null);
  /** Whether the panel is open; starts closed unless `defaultOpen` is set. */
  protected readonly open = computed(
    () => this.openOverride() ?? this.defaultOpen()
  );
  /** Whether every ruling is listed, not only the newest {@link FIRST_RULINGS}. */
  protected readonly showAll = signal(false);
  /** The rulings listed: the newest few until "Show the other N". */
  protected readonly shown = computed(() =>
    this.showAll() ? this.rulings() : this.rulings().slice(0, FIRST_RULINGS)
  );
  /** How many rulings "Show the other N" would add. */
  protected readonly hidden = computed(
    () => this.rulings().length - this.shown().length
  );

  /** Shown at the delivery gate, once done, or as soon as anything was ruled. */
  protected readonly visible = computed(() => {
    const story = this.context.story();
    if (story === null) return false;
    const atDelivery = this.context.gateKey() === 'delivery_accepted';
    const done = story.status === 'terminal' && story.phase === 'done';
    return atDelivery || done || this.rulings().length > 0;
  });

  protected toggle(): void {
    this.openOverride.set(!this.open());
  }

  protected assess(): void {
    const waiting = this.count()?.waiting ?? null;
    this.dialogs
      .assessComments({ context: this.context, waiting })
      .closed.subscribe((story) => {
        // An accepted request moves the version, which reads the comments again; a refused one may mean the count
        // is out of date (a pull request merged since), so it is read again here.
        if (story === undefined) void this.comments.load();
      });
  }
}

/** One ruling as its thread card reads. */
function rulingRow(r: PrCommentRuling): {
  readonly id: string;
  readonly author: string;
  readonly source: string;
  readonly repo: string;
  readonly prNumber: number;
  readonly place: string;
  readonly shortPlace: string;
  readonly excerpt: string;
  readonly ruling: string;
  readonly rulingKind: CommentRuling;
  readonly severity: string | null;
  readonly reason: string;
  readonly reply: string;
  readonly replyStatus: CommentReplyStatus;
  readonly replyError: string | null;
} {
  const place = commentPlace(r);
  const slash = place.lastIndexOf('/');
  return {
    id: r.id,
    author: r.author,
    source: r.source === 'copilot' ? 'Copilot' : 'person',
    repo: r.repo,
    prNumber: r.prNumber,
    place,
    shortPlace: slash >= 0 ? place.slice(slash + 1) : place,
    excerpt: r.excerpt,
    ruling: RULING_LABELS[r.ruling],
    rulingKind: r.ruling,
    severity: r.ruling === 'accepted' ? r.severity : null,
    reason: r.reason,
    reply: replyLabel(r),
    replyStatus: r.status,
    replyError: r.status === 'reply_pending' ? r.replyError : null,
  };
}

import {
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { ConversationProposal, MeetingSummary } from '@core/api/types';
import { JiraLinks } from '@core/stores/jira-links';
import { ProposalCard } from './proposal-card';

/** Which proposals the list shows: all of them, or only those not done yet. */
export type ProposalFilter = 'all' | 'pending';

/** The last attempt to act on a proposal that failed, and why, in words for people. */
export interface ProposalFailure {
  readonly proposalId: string;
  readonly text: string;
}

/** How many proposals there are, how many are done (applied, created or added) and how many are still pending. */
export function proposalCounts(
  proposals: readonly { readonly done: unknown }[]
): { total: number; done: number; pending: number } {
  const done = proposals.filter((p) => p.done !== null).length;
  return { total: proposals.length, done, pending: proposals.length - done };
}

/**
 * The proposals of one answer, as cards numbered in the answer's order. Above two or more, a summary line says how
 * many are done and pending; once one is done, "All" and "Pending" chips (`aria-pressed`) hide the done ones. Reads
 * the Jira base URL (`JiraLinks`) once, so the cards' issue keys link to Jira. 0 AIU.
 */
@Component({
  selector: 'ah-proposal-list',
  imports: [ProposalCard],
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .summary {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 12px;
      align-items: center;
      justify-content: space-between;
    }
    .count {
      margin: 0;
      color: var(--ink-muted);
    }
    .count b {
      color: var(--ink);
    }
    .ah-chip {
      height: var(--control-sm);
    }
    .none {
      margin: 0;
    }
  `,
  template: `
    @let n = counts();
    @if (n.total > 1) {
      <div class="summary">
        <p class="count">
          <b>{{ n.total }} proposals</b>
          @if (n.done > 0) {
            · {{ n.done }} done
          }
          @if (n.pending > 0) {
            · {{ n.pending }} pending
          }
        </p>
        @if (n.done > 0) {
          <div class="ah-chips" role="group" aria-label="Show proposals">
            <button
              type="button"
              class="ah-chip"
              [attr.aria-pressed]="filter() === 'all'"
              (click)="filter.set('all')"
            >
              All <span class="ah-chip__count">{{ n.total }}</span>
            </button>
            <button
              type="button"
              class="ah-chip"
              [attr.aria-pressed]="filter() === 'pending'"
              (click)="filter.set('pending')"
            >
              Pending <span class="ah-chip__count">{{ n.pending }}</span>
            </button>
          </div>
        }
      </div>
    }
    @for (p of proposals(); track p.id) {
      @if (filter() === 'all' || p.done === null) {
        <ah-proposal-card
          [proposal]="p"
          [number]="$index + 1"
          [canAct]="canAct()"
          [busy]="busy()"
          [defaultProject]="defaultProject()"
          [meetings]="meetings()"
          [failure]="failureOf(p.id)"
          (createIssue)="
            createIssue.emit({ proposalId: p.id, projectKey: $event })
          "
          (addToMeeting)="
            addToMeeting.emit({ proposalId: p.id, meetingId: $event })
          "
          (meetingsWanted)="meetingsWanted.emit()"
          (apply)="apply.emit(p.id)"
        />
      }
    }
    @if (filter() === 'pending' && n.pending === 0) {
      <p class="none ah-hint">Nothing pending: every proposal is done.</p>
    }
  `,
})
export class ProposalList {
  /** The proposals of one answer, in its order. */
  readonly proposals = input.required<readonly ConversationProposal[]>();
  /** Whether the person may turn them into work: the conversation is theirs. */
  readonly canAct = input(false);
  /** Whether a command is in flight, so a second click waits. */
  readonly busy = input(false);
  /** The Jira project a story is offered in first. */
  readonly defaultProject = input('');
  /** The planned and running meetings, or null while they are read. */
  readonly meetings = input<readonly MeetingSummary[] | null>(null);
  /** The last attempt that failed, if it was on one of these proposals. */
  readonly failure = input<ProposalFailure | null>(null);
  /** Asks for a story in Jira, in the project named. */
  readonly createIssue = output<{ proposalId: string; projectKey: string }>();
  /** Asks for a proposal as a topic of the meeting named. */
  readonly addToMeeting = output<{ proposalId: string; meetingId: string }>();
  /** Asks for the meetings to be read. */
  readonly meetingsWanted = output();
  /** Asks for a Jira change to be applied, once confirmed. */
  readonly apply = output<string>();

  protected readonly filter = signal<ProposalFilter>('all');
  protected readonly counts = computed(() => proposalCounts(this.proposals()));

  constructor() {
    void inject(JiraLinks).load();
  }

  protected failureOf(proposalId: string): string | null {
    const failure = this.failure();
    return failure?.proposalId === proposalId ? failure.text : null;
  }
}

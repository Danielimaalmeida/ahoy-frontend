import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ConversationProposal, MeetingSummary } from '@core/api/types';
import { JiraLinks } from '@core/stores/jira-links';
import { isJiraProjectKey, jiraChangeTitle } from '@domain/conversations';
import { meetingDay, meetingTime } from '@domain/meetings';
import { storySentence } from '@domain/story-drafts';
import { Button } from '@ui/button/button';
import { FieldControl } from '@ui/field/field';
import { Icon } from '@ui/icon/icon';

/** What the card's actions show: the buttons, or the short form of one of them. */
type Acting = 'none' | 'jira' | 'meeting' | 'apply';

/** Where a proposal stands: not acted on yet, done (applied, created or added), or its last attempt failed. */
export type ProposalState = 'pending' | 'done' | 'failed';

/**
 * One story, meeting topic or change to Jira the agent proposed, numbered in its answer, with what it flagged and the
 * evidence. Its conversation's owner turns it into work with a click (D24, step 2): Create in Jira for a story, in a
 * project they name, or Add to a meeting that is planned or running; a change is applied in Jira after a confirmation.
 * Its state shows as a badge: Pending, Failed (the last attempt, with why) or done. Once done, the
 * card folds to one line that says what it became, with its link; "Show details" opens it again. Issue keys link to
 * Jira when its base URL is known (`JiraLinks`).
 */
@Component({
  selector: 'ah-proposal-card',
  imports: [Button, FieldControl, Icon, NgTemplateOutlet, RouterLink],
  styles: `
    :host {
      display: block;
    }
    article {
      border: 1px solid var(--line);
      border-radius: var(--radius-md);
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      background: var(--surface);
    }
    article.done {
      background: var(--surface-sunken);
      border-color: transparent;
      gap: 4px;
    }
    article.failed {
      border-color: var(--danger-line);
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 8px;
      align-items: baseline;
    }
    .n {
      font-weight: 700;
      color: var(--ink-soft);
    }
    h3 {
      margin: 0;
      font-size: 14px;
      overflow-wrap: anywhere;
      flex: 1 1 10rem;
      min-width: 0;
    }
    .state {
      flex-shrink: 0;
    }
    .details {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .details[hidden] {
      display: none;
    }
    .label {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--ink-soft);
    }
    ul {
      margin: 0;
      padding-left: 20px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .text {
      overflow-wrap: anywhere;
      white-space: pre-wrap;
    }
    .flags {
      list-style: none;
      padding: 0;
      gap: 6px;
    }
    .flag {
      display: flex;
      flex-direction: column;
      gap: 2px;
      border-left: 3px solid var(--notice-line);
      padding-left: 8px;
    }
    .actions,
    .act {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: end;
    }
    .act label {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12px;
      font-weight: 600;
      min-width: 0;
    }
    .act input {
      width: 9rem;
    }
    .act select {
      max-width: 100%;
    }
    .outcome {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 12px;
      align-items: center;
      justify-content: space-between;
    }
    .done-note {
      margin: 0;
      flex: 1;
      min-width: 12rem;
      overflow-wrap: anywhere;
    }
    .failure {
      margin: 0;
      color: var(--danger-text);
      overflow-wrap: anywhere;
    }
    .keys {
      flex-direction: row;
      flex-wrap: wrap;
      gap: 6px;
      list-style: none;
      padding: 0;
    }
    .key {
      height: 24px;
      font-family: var(--font-mono);
    }
    a.key {
      background: var(--accent-soft);
      color: var(--accent-text);
      text-decoration: none;
    }
    a.key:hover {
      text-decoration: underline;
    }
    a.key:focus-visible {
      outline: 2px solid var(--focus);
      outline-offset: 2px;
    }
  `,
  template: `
    @let p = proposal();
    <ng-template #key let-k>
      @if (issueUrl(k); as url) {
        <a
          class="ah-tag key"
          [href]="url"
          target="_blank"
          rel="noopener noreferrer"
          [attr.aria-label]="k + ' in Jira (opens in a new tab)'"
          >{{ k }}</a
        >
      } @else {
        <span class="ah-tag key">{{ k }}</span>
      }
    </ng-template>
    <article [attr.aria-label]="'Proposal ' + number()" [class]="state()">
      <div class="head">
        <span class="n">{{ number() }}</span>
        <span class="ah-tag">{{ kindLabel() }}</span>
        <h3>{{ title() }}</h3>
        <span class="state ah-badge" [class]="'ah-badge--' + badge()">
          @if (state() === 'done') {
            <ah-icon name="check" [size]="12" />
          } @else {
            <i class="ah-badge__dot"></i>
          }
          {{ stateLabel() }}
        </span>
      </div>
      @if (p.done; as d) {
        <div class="outcome">
          <p class="done-note">
            @if (p.kind === 'jira_change') {
              Applied in Jira: {{ d.note ?? 'done' }}
              @if (d.jiraKey !== null && d.jiraUrl !== null) {
                <a [href]="d.jiraUrl" target="_blank" rel="noopener noreferrer"
                  >Open {{ d.jiraKey }}</a
                >
              }
            } @else if (d.jiraKey !== null) {
              Created in Jira as
              @if (d.jiraUrl !== null) {
                <a
                  [href]="d.jiraUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  >{{ d.jiraKey }}</a
                >
              } @else {
                <b>{{ d.jiraKey }}</b>
              }
            } @else if (d.meetingId !== null) {
              Added to the meeting
              <a [routerLink]="['/meetings', d.meetingId]">{{
                d.meetingTitle ?? 'it was added to'
              }}</a>
            } @else {
              Added to a meeting that was deleted since
            }
            <span class="ah-hint"
              >&ngsp;by {{ d.byName ?? d.by }}, {{ when(d.at) }}.</span
            >
          </p>
          <button
            ahButton="ghost"
            size="sm"
            type="button"
            [attr.aria-expanded]="expanded()"
            [attr.aria-controls]="detailsId()"
            (click)="expanded.set(!expanded())"
          >
            {{ expanded() ? 'Hide details' : 'Show details' }}
          </button>
        </div>
      }
      <div class="details" [id]="detailsId()" [hidden]="!detailsShown()">
        @if (p.change; as change) {
          @if (p.reason) {
            <span class="text">{{ p.reason }}</span>
          }
          @switch (change.action) {
            @case ('create_epic') {
              <span class="label">Description</span>
              <span class="text">{{ change.description }}</span>
              @if (change.issueKeys.length > 0) {
                <span class="label">Moves into it</span>
                <ul class="keys" aria-label="Issues it moves in">
                  @for (k of change.issueKeys; track k) {
                    <li>
                      <ng-container
                        *ngTemplateOutlet="key; context: { $implicit: k }"
                      />
                    </li>
                  }
                </ul>
              }
            }
            @case ('move_to_epic') {
              <span class="label">Into epic</span>
              <ul class="keys" aria-label="Epic">
                <li>
                  <ng-container
                    *ngTemplateOutlet="
                      key;
                      context: { $implicit: change.epicKey }
                    "
                  />
                </li>
              </ul>
              <span class="label">Issues</span>
              <ul class="keys" aria-label="Issues it moves">
                @for (k of change.issueKeys; track k) {
                  <li>
                    <ng-container
                      *ngTemplateOutlet="key; context: { $implicit: k }"
                    />
                  </li>
                }
              </ul>
            }
            @case ('edit_issue') {
              <span class="label">Issue</span>
              <ul class="keys" aria-label="Issue it changes">
                <li>
                  <ng-container
                    *ngTemplateOutlet="
                      key;
                      context: { $implicit: change.issueKey }
                    "
                  />
                </li>
              </ul>
              @if (change.summary !== null) {
                <span class="label">New summary</span>
                <span class="text">{{ change.summary }}</span>
              }
              @if (change.description !== null) {
                <span class="label">New description</span>
                <span class="text">{{ change.description }}</span>
              }
              @if (change.addLabels.length > 0) {
                <span class="label">Adds labels</span>
                <ul class="keys" aria-label="Labels it adds">
                  @for (l of change.addLabels; track l) {
                    <li class="ah-tag">{{ l }}</li>
                  }
                </ul>
              }
              @if (change.removeLabels.length > 0) {
                <span class="label">Removes labels</span>
                <ul class="keys" aria-label="Labels it removes">
                  @for (l of change.removeLabels; track l) {
                    <li class="ah-tag">{{ l }}</li>
                  }
                </ul>
              }
            }
          }
        }
        @if (p.story; as s) {
          <span class="text">{{ sentence(s) }}</span>
          <span class="label">Acceptance criteria</span>
          <ul>
            @for (c of s.acceptanceCriteria; track $index) {
              <li class="text">{{ c }}</li>
            }
          </ul>
          @if (s.outOfScope.length > 0) {
            <span class="label">Out of scope</span>
            <ul>
              @for (c of s.outOfScope; track $index) {
                <li class="text">{{ c }}</li>
              }
            </ul>
          }
          @if (s.openQuestions.length > 0) {
            <span class="label">Open questions</span>
            <ul>
              @for (c of s.openQuestions; track $index) {
                <li class="text">{{ c }}</li>
              }
            </ul>
          }
        }
        @if (p.topic; as t) {
          <span class="text">{{ t.note }}</span>
        }
        @if (p.flags.length > 0) {
          <ul class="flags" aria-label="Flags">
            @for (f of p.flags; track $index) {
              <li class="flag">
                <b class="text">{{ f.label }}</b>
                <span class="ah-hint text">{{ f.evidence }}</span>
              </li>
            }
          </ul>
        }
      </div>
      @if (p.done === null && failure(); as why) {
        <p class="failure">
          <b>{{ failedWords() }}</b> {{ why }}
        </p>
      }
      @if (p.done === null && canAct()) {
        @switch (acting()) {
          @case ('none') {
            <div class="actions">
              @if (p.kind === 'jira_change') {
                <button
                  ahButton="primary"
                  size="sm"
                  type="button"
                  (click)="acting.set('apply')"
                >
                  Apply in Jira
                </button>
              } @else {
                @if (p.kind === 'story') {
                  <button
                    ahButton="primary"
                    size="sm"
                    type="button"
                    (click)="startJira()"
                  >
                    Create in Jira
                  </button>
                }
                <button
                  [ahButton]="p.kind === 'topic' ? 'primary' : 'default'"
                  size="sm"
                  type="button"
                  (click)="startMeeting()"
                >
                  Add to a meeting
                </button>
              }
            </div>
          }
          @case ('apply') {
            <span class="ah-hint"
              >Ahoy makes this change in Jira now, with the server’s Jira
              account. Undo it in Jira if you change your mind.</span
            >
            <div class="actions">
              <button
                ahButton="primary"
                size="sm"
                type="button"
                [attr.aria-disabled]="busy() ? 'true' : null"
                (click)="applyNow()"
              >
                Apply change
              </button>
              <button
                ahButton="ghost"
                size="sm"
                type="button"
                (click)="acting.set('none')"
              >
                Cancel
              </button>
            </div>
          }
          @case ('jira') {
            <form class="act" (submit)="$event.preventDefault(); create()">
              <label
                >Jira project
                <input
                  ahInput
                  autocomplete="off"
                  maxlength="50"
                  placeholder="PROJ"
                  [attr.aria-invalid]="projectProblem() ? 'true' : null"
                  [value]="project()"
                  (input)="project.set(text($event))"
                />
              </label>
              <button
                ahButton="primary"
                size="sm"
                type="submit"
                [disabled]="!projectOk()"
                [attr.aria-disabled]="busy() ? 'true' : null"
              >
                Create story
              </button>
              <button
                ahButton="ghost"
                size="sm"
                type="button"
                (click)="acting.set('none')"
              >
                Cancel
              </button>
            </form>
            <span class="ah-hint"
              >Creates the story in Jira as it is shown here, labelled
              ahoy-product.</span
            >
          }
          @case ('meeting') {
            @if (meetings(); as list) {
              @if (list.length === 0) {
                <span class="ah-hint"
                  >No meeting is planned or running. Plan one on the
                  <a routerLink="/meetings">Meetings</a> page first.</span
                >
                <button
                  ahButton="ghost"
                  size="sm"
                  type="button"
                  (click)="acting.set('none')"
                >
                  Cancel
                </button>
              } @else {
                <form class="act" (submit)="$event.preventDefault(); add()">
                  <label
                    >Meeting
                    <select
                      ahInput
                      [value]="chosenMeeting()"
                      (change)="meetingId.set(text($event))"
                    >
                      @for (m of list; track m.id) {
                        <option [value]="m.id">
                          {{ m.title }} · {{ when(m.startsAt)
                          }}{{ m.status === 'in_progress' ? ' · running' : '' }}
                        </option>
                      }
                    </select>
                  </label>
                  <button
                    ahButton="primary"
                    size="sm"
                    type="submit"
                    [disabled]="chosenMeeting() === ''"
                    [attr.aria-disabled]="busy() ? 'true' : null"
                  >
                    Add topic
                  </button>
                  <button
                    ahButton="ghost"
                    size="sm"
                    type="button"
                    (click)="acting.set('none')"
                  >
                    Cancel
                  </button>
                </form>
              }
            } @else {
              <span class="ah-hint" role="status">Reading the meetings…</span>
            }
          }
        }
      }
    </article>
  `,
})
export class ProposalCard {
  /** The proposal, as the agent handed it in. */
  readonly proposal = input.required<ConversationProposal>();
  /** Its number in the answer, from 1. */
  readonly number = input.required<number>();
  /** Whether the person may turn it into work: the conversation is theirs. */
  readonly canAct = input(false);
  /** Whether a command is in flight, so a second click waits. */
  readonly busy = input(false);
  /** The Jira project offered first: the project of the first pinned Jira issue, or empty. */
  readonly defaultProject = input('');
  /** The planned and running meetings, or null while they are read. */
  readonly meetings = input<readonly MeetingSummary[] | null>(null);
  /** Why the last attempt to act on it failed, or null. */
  readonly failure = input<string | null>(null);
  /** Asks for the story in Jira, in the project named. */
  readonly createIssue = output<string>();
  /** Asks for the proposal as a topic of the meeting named. */
  readonly addToMeeting = output<string>();
  /** Asks for the meetings to be read, when the person first wants to add to one. */
  readonly meetingsWanted = output();
  /** Asks for the Jira change to be applied, once the person confirmed it. */
  readonly apply = output();

  protected readonly kindLabel = computed(() => {
    const kind = this.proposal().kind;
    return kind === 'story'
      ? 'Story'
      : kind === 'topic'
        ? 'Meeting topic'
        : 'Jira change';
  });
  protected readonly title = computed(() => {
    const p = this.proposal();
    return p.change !== undefined
      ? jiraChangeTitle(p.change)
      : (p.story?.title ?? p.topic?.title ?? '');
  });

  private readonly jira = inject(JiraLinks);

  /** Where the proposal stands: done once the server says so, failed while the last attempt's error stands. */
  readonly state = computed((): ProposalState =>
    this.proposal().done !== null
      ? 'done'
      : this.failure() !== null
        ? 'failed'
        : 'pending'
  );
  protected readonly badge = computed(() => {
    const state = this.state();
    return state === 'done' ? 'done' : state === 'failed' ? 'halted' : 'queued';
  });
  protected readonly stateLabel = computed(() => {
    const p = this.proposal();
    if (p.done === null)
      return this.state() === 'failed' ? 'Failed' : 'Pending';
    if (p.kind === 'jira_change') return 'Applied';
    return p.done.jiraKey !== null ? 'Created in Jira' : 'Added to a meeting';
  });
  protected readonly failedWords = computed(() => {
    const kind = this.proposal().kind;
    return kind === 'jira_change'
      ? 'Not applied.'
      : kind === 'story'
        ? 'Not created.'
        : 'Not added.';
  });
  /** Whether a done card shows its details; a pending or failed one always does. */
  protected readonly expanded = signal(false);
  protected readonly detailsShown = computed(
    () => this.state() !== 'done' || this.expanded()
  );
  protected readonly detailsId = computed(
    () => `proposal-${this.proposal().id}-details`
  );
  protected readonly issueUrl = (key: string) => this.jira.issueUrl(key);

  protected readonly acting = signal<Acting>('none');
  protected readonly project = signal('');
  protected readonly meetingId = signal('');
  /** The meeting chosen, or the first one offered until the person picks another. */
  protected readonly chosenMeeting = computed(
    () => this.meetingId() || (this.meetings()?.[0]?.id ?? '')
  );
  protected readonly projectOk = computed(() =>
    isJiraProjectKey(this.project())
  );
  protected readonly projectProblem = computed(
    () => this.project().trim() !== '' && !this.projectOk()
  );
  protected readonly sentence = storySentence;
  protected readonly when = (iso: string) =>
    `${meetingDay(iso)} ${meetingTime(iso)}`;
  protected readonly text = (e: Event) =>
    (e.target as HTMLInputElement | HTMLSelectElement).value;

  protected startJira(): void {
    if (this.project() === '') this.project.set(this.defaultProject());
    this.acting.set('jira');
  }

  protected startMeeting(): void {
    this.meetingsWanted.emit();
    this.acting.set('meeting');
  }

  protected create(): void {
    if (!this.projectOk() || this.busy()) return;
    this.createIssue.emit(this.project().trim().toUpperCase());
  }

  protected applyNow(): void {
    if (!this.busy()) this.apply.emit();
  }

  protected add(): void {
    const chosen = this.chosenMeeting();
    if (chosen === '' || this.busy()) return;
    this.addToMeeting.emit(chosen);
  }
}

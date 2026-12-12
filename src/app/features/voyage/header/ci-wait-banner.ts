import { Component, computed, inject } from '@angular/core';
import { Icon } from '@ui/icon/icon';
import { Panel } from '@ui/panel/panel';
import { DateTimePipe } from '@ui/pipes/date-time.pipe';
import { RelativePipe } from '@ui/pipes/relative.pipe';
import { ciWait } from '../context/ci-wait';
import { VoyageContext } from '../context/voyage-context';
import { pullRequestLabel } from '../context/pull-requests';

interface WaitingCheck {
  readonly label: string;
  readonly rawName: string;
}

interface WaitingCheckGroup {
  readonly name: string;
  readonly checks: readonly WaitingCheck[];
}

function groupChecks(names: readonly string[]): readonly WaitingCheckGroup[] {
  const groups: { name: string; checks: WaitingCheck[] }[] = [];

  for (const rawName of names) {
    const separator = rawName.indexOf(' / ');
    const title = (
      separator < 0 ? rawName : rawName.slice(0, separator)
    ).trim();
    const workflow = separator < 0 ? '' : rawName.slice(separator + 3).trim();
    const e2e = /^(.*\(e2e\))\s+(.+)$/.exec(title);
    const name = e2e?.[1] ?? title;
    const label = e2e?.[2] ?? workflow;
    const group = groups.find((candidate) => candidate.name === name);
    const check = { label: label || title, rawName };

    if (group === undefined) groups.push({ name, checks: [check] });
    else group.checks.push(check);
  }

  return groups;
}

/**
 * Shows the pull-request checks Ahoy is waiting for after the implementer has finished. The event stream replaces or
 * removes the panel when the next gate verdict, run, halt, resume, decision or phase change arrives.
 */
@Component({
  selector: 'ah-ci-wait-banner',
  imports: [Icon, Panel, DateTimePipe, RelativePipe],
  styles: `
    :host {
      display: contents;
    }

    .ci-wait__header,
    .ci-wait__summary {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3) var(--space-4);
    }

    .ci-wait__header {
      padding: var(--space-4) var(--space-5);
      border-bottom: 1px solid var(--line-soft);
    }

    .ci-wait__heading {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-3);
      min-width: 0;
    }

    .ci-wait__heading h2 {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      margin: 0;
      font-size: 17px;
      line-height: 1.4;
    }

    .ci-wait__icon {
      display: inline-flex;
      flex: none;
      color: var(--ink-soft);
    }

    .ci-wait__status {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      min-height: var(--control-sm);
      padding: 0 var(--space-3);
      color: var(--status-running-fg);
      background: var(--status-running-bg);
      border-radius: var(--radius-pill);
      font-weight: 600;
      white-space: nowrap;
    }

    .ci-wait__dot {
      font-size: 12px;
      line-height: 1;
    }

    .ci-wait__time {
      color: var(--ink-muted);
      text-align: right;
    }

    .ci-wait__content {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
      padding: var(--space-4) var(--space-5) var(--space-5);
    }

    .ci-wait__summary strong {
      color: var(--status-running-fg);
    }

    .ci-wait__summary p {
      margin: 0;
    }

    .ci-wait__links {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2) var(--space-4);
    }

    .ci-wait__checks {
      border: 1px solid var(--line-soft);
      border-radius: var(--radius-lg);
      overflow: hidden;
    }

    .ci-wait__pr {
      padding: var(--space-3) var(--space-4);
    }

    .ci-wait__pr + .ci-wait__pr {
      border-top: 1px solid var(--line-soft);
    }

    .ci-wait__repo {
      margin: 0 0 var(--space-2);
      color: var(--ink-muted);
      font-size: 13px;
    }

    .ci-wait__group + .ci-wait__group {
      margin-top: var(--space-3);
      padding-top: var(--space-3);
      border-top: 1px solid var(--line-soft);
    }

    .ci-wait__group-title {
      margin: 0;
      font-weight: 600;
    }

    .ci-wait__group-title span {
      color: var(--ink-muted);
      font-weight: 400;
    }

    .ci-wait__chips {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      margin: var(--space-2) 0 0;
      padding: 0;
      list-style: none;
    }

    .ci-wait__chip {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      min-height: var(--control-sm);
      padding: 0 var(--space-3);
      color: var(--ink-soft);
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-pill);
      overflow-wrap: anywhere;
    }

    .ci-wait__chip::before {
      width: 8px;
      height: 8px;
      flex: none;
      background: var(--status-running-fg);
      border-radius: 50%;
      content: '';
    }

    .ci-wait__next {
      padding: var(--space-4);
      color: var(--ink-soft);
      background: var(--surface-sunken);
      border-radius: var(--radius-lg);
    }

    .ci-wait__next h3 {
      margin: 0 0 var(--space-3);
      color: var(--ink-muted);
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.02em;
      text-transform: uppercase;
    }

    .ci-wait__flow {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
      margin: 0 0 var(--space-3);
      padding: 0;
      list-style: none;
    }

    .ci-wait__step {
      display: inline-flex;
      align-items: center;
      min-height: var(--control-md);
      padding: 0 var(--space-3);
      color: var(--ink-soft);
      background: var(--surface);
      border: 1px solid var(--line-soft);
      border-radius: var(--radius-pill);
      white-space: nowrap;
    }

    .ci-wait__step--done {
      color: var(--status-done-fg);
      background: var(--status-done-bg);
    }

    .ci-wait__step--current {
      color: var(--status-running-fg);
      background: var(--status-running-bg);
      border-color: var(--status-running-fg);
      font-weight: 600;
    }

    .ci-wait__arrow {
      color: var(--ink-muted);
    }

    .ci-wait__explanation {
      display: flex;
      align-items: flex-start;
      gap: var(--space-2);
      margin: 0;
      line-height: 1.5;
    }

    .ci-wait__explanation strong {
      color: var(--ink);
    }

    .ci-wait__details {
      color: var(--ink-muted);
    }

    .ci-wait__details summary {
      width: fit-content;
      padding: var(--space-2) 0 0;
      cursor: pointer;
    }

    .ci-wait__technical {
      display: grid;
      gap: var(--space-2);
      margin: var(--space-3) 0 0;
      padding: 0;
      list-style: none;
      font-family: var(--font-mono);
      font-size: 12px;
    }

    .ci-wait__technical li {
      overflow-wrap: anywhere;
    }

    @media (max-width: 600px) {
      .ci-wait__header,
      .ci-wait__content {
        padding-right: var(--space-4);
        padding-left: var(--space-4);
      }

      .ci-wait__time {
        text-align: left;
      }

      .ci-wait__step {
        white-space: normal;
      }
    }
  `,
  template: `
    @if (view(); as v) {
      <ah-panel class="ci-wait" role="status" aria-labelledby="ci-wait-title">
        <header class="ci-wait__header">
          <div class="ci-wait__heading">
            <h2 id="ci-wait-title">
              <span class="ci-wait__icon"
                ><ah-icon name="refresh" [size]="18"
              /></span>
              @if (v.pullRequests.length === 1) {
                CI is running on the pull request
              } @else {
                CI is running on the pull requests
              }
            </h2>
            <span class="ci-wait__status">
              <span class="ci-wait__dot" aria-hidden="true">●</span>
              Waiting for CI
            </span>
          </div>
          <time class="ci-wait__time" [attr.datetime]="v.seenAt">
            Waiting since {{ v.seenAt | ahDateTime }} · seen
            {{ v.seenAt | ahRelative }}
          </time>
        </header>

        <div class="ci-wait__content">
          <div class="ci-wait__summary">
            <p>
              <strong>
                {{ v.pendingCount }}
                {{ v.pendingCount === 1 ? 'check' : 'checks' }}
              </strong>
              still running
            </p>
            <div class="ci-wait__links">
              @for (pr of v.pullRequests; track $index) {
                @if (pr.url; as url) {
                  <a [href]="url" target="_blank" rel="noopener noreferrer">
                    {{ pr.label }} ↗
                  </a>
                } @else {
                  <span>{{ pr.label }}</span>
                }
              }
            </div>
          </div>

          <div class="ci-wait__checks">
            @for (pr of v.pullRequests; track $index) {
              <section class="ci-wait__pr">
                @if (v.pullRequests.length > 1) {
                  <p class="ci-wait__repo">{{ pr.label }}</p>
                }
                @for (group of pr.checkGroups; track group.name) {
                  <div class="ci-wait__group">
                    <p class="ci-wait__group-title">
                      {{ group.name }}
                      <span>
                        @if (group.checks.length > 1) {
                          · {{ group.checks.length }} running
                        } @else if (group.checks[0]; as check) {
                          @if (check.label !== group.name) {
                            · {{ check.label }}
                          }
                        }
                      </span>
                    </p>
                    @if (group.checks.length > 1) {
                      <ul class="ci-wait__chips">
                        @for (check of group.checks; track check.rawName) {
                          <li class="ci-wait__chip">{{ check.label }}</li>
                        }
                      </ul>
                    }
                  </div>
                }
              </section>
            }
          </div>

          <section class="ci-wait__next" aria-labelledby="ci-wait-next-title">
            <h3 id="ci-wait-next-title">What happens next</h3>
            <ol class="ci-wait__flow">
              <li class="ci-wait__step ci-wait__step--done">
                ✓ Implementer finished
              </li>
              <li class="ci-wait__arrow" aria-hidden="true">→</li>
              <li
                class="ci-wait__step ci-wait__step--current"
                aria-current="step"
              >
                CI checks
              </li>
              <li class="ci-wait__arrow" aria-hidden="true">→</li>
              <li class="ci-wait__step">PR review · Lookout</li>
              <li class="ci-wait__arrow" aria-hidden="true">→</li>
              <li class="ci-wait__step">Delivery gate · you decide</li>
              <li class="ci-wait__arrow" aria-hidden="true">→</li>
              <li class="ci-wait__step">Deploy to a slot</li>
            </ol>
            <p class="ci-wait__explanation">
              <span aria-hidden="true">◷</span>
              <span>
                <strong>Nothing to do for now.</strong> No agent is running and
                no budget is being spent. Ahoy checks the pull request again on
                its own and moves on when every check is green. If a check
                fails, the story goes back to the Implementer.
              </span>
            </p>
          </section>

          <details class="ci-wait__details">
            <summary>Technical details</summary>
            <ul class="ci-wait__technical">
              @for (pr of v.pullRequests; track $index) {
                <li>child_ready · fail · {{ pr.message }}</li>
              }
            </ul>
          </details>
        </div>
      </ah-panel>
    }
  `,
})
export class CiWaitBanner {
  private readonly context = inject(VoyageContext);

  protected readonly view = computed(() => {
    const wait = ciWait(
      this.context.story(),
      this.context.events(),
      this.context.state()?.pullRequests ?? []
    );
    if (wait === null) return null;
    return {
      seenAt: wait.seenAt,
      pendingCount: wait.pullRequests.reduce(
        (sum, pending) => sum + pending.pendingCount,
        0
      ),
      pullRequests: wait.pullRequests.map((pending) => ({
        url: pending.pullRequest?.url ?? null,
        label:
          pending.pullRequest !== null
            ? pullRequestLabel(pending.pullRequest)
            : pending.candidateRepos.length > 0
              ? `PR #${pending.prNumber} in ${pending.candidateRepos.join(' or ')}`
              : `PR #${pending.prNumber}`,
        message: pending.message,
        checkGroups: groupChecks(pending.pendingChecks),
      })),
    };
  });
}

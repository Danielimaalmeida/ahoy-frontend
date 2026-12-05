import { Component, computed, input } from '@angular/core';
import { failedRequestLine } from '@domain/browser-runs';

/** A request the browser saw fail, as a browser run reports it. */
export interface FailedRequest {
  readonly method: string;
  readonly url: string;
  readonly status: number | null;
}

/**
 * What the browser reported in a browser run (a defect reproduction's, `ahoy-hosted` design §5, or an acceptance
 * evaluation's, §4): the console errors and the requests that failed, one per line, as text. Shows nothing when it
 * reported neither.
 */
@Component({
  selector: 'ah-browser-reports',
  styles: `
    :host {
      display: contents;
    }
    .reports {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
      padding-top: 12px;
      border-top: 1px solid var(--line-soft);
    }
    .reports__title {
      margin: 0;
      color: var(--ink-muted);
      font-size: 11px;
      font-weight: 600;
    }
    .reports__list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin: 0;
      padding-left: 20px;
      overflow-wrap: anywhere;
      font-family: var(--font-mono);
      font-size: 12px;
    }
  `,
  template: `
    @if (consoleErrors().length > 0 || lines().length > 0) {
      <section
        class="reports"
        [attr.aria-label]="'What the browser reported in ' + subject()"
      >
        @if (consoleErrors().length > 0) {
          <h3 class="reports__title">Console errors</h3>
          <ul class="reports__list">
            @for (line of consoleErrors(); track $index) {
              <li>{{ line }}</li>
            }
          </ul>
        }
        @if (lines().length > 0) {
          <h3 class="reports__title">Requests that failed</h3>
          <ul class="reports__list">
            @for (line of lines(); track $index) {
              <li>{{ line }}</li>
            }
          </ul>
        }
      </section>
    }
  `,
})
export class BrowserReports {
  readonly consoleErrors = input.required<readonly string[]>();
  readonly failedRequests = input.required<readonly FailedRequest[]>();
  /** What the run was, for the section's name: "the reproduction of PROJ-207". */
  readonly subject = input.required<string>();

  protected readonly lines = computed(() =>
    this.failedRequests().map(failedRequestLine)
  );
}

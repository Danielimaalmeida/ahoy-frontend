import { Component, input } from '@angular/core';

/**
 * The header of every page: a white band across the top of the page, under the setup banner. In order: the
 * breadcrumb (`[ahPageCrumbs]`, detail pages only), a line above the title (`[ahPageEyebrow]`: key, status, dates),
 * the `h1` and one line of description, and on the right the page's actions (`[ahPageActions]`: at most one primary
 * button). Under them, facts about the thing shown (`[ahPageMeta]`), anything else (default content, such as the
 * phase stepper) and the page's tabs (`[ahPageTabs]`, an `ah-section-tabs` with `variant="page"`), which sit on the
 * band's bottom edge.
 *
 * It spans the whole page width: it cancels the shell's `main` padding (`--page-pad-top`, `--page-pad-x`).
 *
 * ```html
 * <ah-page-header heading="Voyages" description="Every story in Ahoy, most recently updated first.">
 *   <button ahButton ahPageActions>Export CSV</button>
 *   <ah-section-tabs ahPageTabs variant="page" label="Voyage states" [items]="tabs()" />
 * </ah-page-header>
 * ```
 */
@Component({
  selector: 'ah-page-header',
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin: calc(var(--page-pad-top, 0px) * -1)
        calc(var(--page-pad-x, 0px) * -1) 0;
      padding: 12px var(--page-pad-x, 24px) 12px;
      background: var(--surface);
      border-bottom: 1px solid var(--line);
    }
    :host(.has-tabs) {
      padding-bottom: 0;
    }
    .crumbs:empty,
    .eyebrow:empty,
    .meta:empty {
      display: none;
    }
    .crumbs {
      font-size: 12.5px;
      color: var(--ink-muted);
    }
    .main {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--space-3) var(--space-6);
    }
    .titles {
      display: flex;
      flex: 1 1 420px;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .eyebrow {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
      font-size: 12px;
      color: var(--ink-muted);
    }
    h1 {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
      line-height: 1.25;
      letter-spacing: -0.01em;
      overflow-wrap: anywhere;
    }
    .description {
      margin: 0;
      max-width: 120ch;
      font-size: 13px;
      color: var(--ink-muted);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }
    .actions:empty {
      display: none;
    }
    .tabs {
      margin-top: 4px;
    }
    .tabs:empty {
      display: none;
    }
  `,
  host: { '[class.has-tabs]': 'tabs()' },
  template: `
    <div class="crumbs"><ng-content select="[ahPageCrumbs]" /></div>
    <div class="main">
      <div class="titles">
        <div class="eyebrow"><ng-content select="[ahPageEyebrow]" /></div>
        <h1 [attr.id]="headingId()">{{ heading() }}</h1>
        @if (description()) {
          <p class="description">{{ description() }}</p>
        }
        <ng-content select="[ahPageDescription]" />
      </div>
      <div class="actions"><ng-content select="[ahPageActions]" /></div>
    </div>
    <div class="meta"><ng-content select="[ahPageMeta]" /></div>
    <ng-content />
    <div class="tabs"><ng-content select="[ahPageTabs]" /></div>
  `,
})
export class PageHeader {
  /** The page's title, its `h1`. */
  readonly heading = input.required<string>();
  /** One line under the title saying what the page is for. */
  readonly description = input('');
  /** An `id` for the `h1`, for a region that `aria-labelledby` it. */
  readonly headingId = input<string | null>(null);
  /** Whether the page has tabs: they sit on the band's bottom edge, so it drops its bottom padding. */
  readonly tabs = input(false);
}

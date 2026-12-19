import { Component, input } from '@angular/core';

/**
 * The bar above a list: search and filters on the left, then on the right (`[ahToolbarEnd]`) the count and the view
 * switch. It wraps on a narrow page.
 *
 * ```html
 * <ah-toolbar label="Filter the backlog">
 *   <input ahInput type="search" … />
 *   <ah-filter label="Sprint"><select ahInput …></select></ah-filter>
 *   <span ahToolbarEnd class="ah-muted">3 stories</span>
 * </ah-toolbar>
 * ```
 */
@Component({
  selector: 'ah-toolbar',
  host: { role: 'group', '[attr.aria-label]': 'label()' },
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }
    .end {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      margin-left: auto;
      font-size: 12.5px;
      color: var(--ink-muted);
    }
    .end:empty {
      display: none;
    }
  `,
  template: `
    <ng-content />
    <div class="end"><ng-content select="[ahToolbarEnd]" /></div>
  `,
})
export class Toolbar {
  /** The accessible name of the group ("Filter the backlog"). */
  readonly label = input.required<string>();
}

/**
 * One filter of a toolbar: its name, then the `select` (or input) projected into it, drawn as one control,
 * "Sprint  all ▾". The name is visual only: the projected control keeps its own `aria-label`. Its look is in `styles/_ahoy-page.scss`, since it styles the projected
 * control.
 *
 * ```html
 * <ah-filter label="Sprint"><select ahInput aria-label="Sprint" [formControl]="sprint">…</select></ah-filter>
 * ```
 */
@Component({
  selector: 'ah-filter',
  host: { class: 'ah-filter' },
  template: `<span class="ah-filter__box"
    ><span class="ah-filter__name" aria-hidden="true">{{ label() }}</span
    ><ng-content
  /></span>`,
})
export class Filter {
  /** The filter's name, shown before its value. */
  readonly label = input.required<string>();
}

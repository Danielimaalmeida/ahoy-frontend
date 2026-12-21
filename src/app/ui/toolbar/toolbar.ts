import { Component, input } from '@angular/core';

/**
 * The bar above a list: search and filters on the left, then on the right (`[ahToolbarEnd]`) the count. A labelled
 * `role="group"`, not an ARIA `toolbar` (it has no arrow-key navigation): each control is its own Tab stop. It wraps on a
 * narrow page.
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
      gap: var(--space-3);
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
 * "Sprint  all ▾". The name is the control's `<label>`: `controlId` is the projected control's `id`. Its look is in
 * `styles/_ahoy-page.scss`, since it styles the projected control.
 *
 * ```html
 * <ah-filter label="Sprint" controlId="docks-sprint"><select ahInput id="docks-sprint" [formControl]="sprint">…</select></ah-filter>
 * ```
 */
@Component({
  selector: 'ah-filter',
  host: { class: 'ah-filter' },
  template: `<span class="ah-filter__box"
    ><label class="ah-filter__name" [for]="controlId()">{{ label() }}</label
    ><ng-content
  /></span>`,
})
export class Filter {
  /** The filter's name, shown before its value; the label of the control. */
  readonly label = input.required<string>();
  /** The `id` of the projected control that the name labels. */
  readonly controlId = input.required<string>();
}

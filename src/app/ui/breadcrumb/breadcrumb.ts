import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** One step of a breadcrumb: a link to a page above, or the current page when it has no `link`. */
export interface Crumb {
  readonly label: string;
  readonly link?: string;
}

/**
 * The path to a detail page, above its title in the page header ("Voyages › PROJ-123"). Every step but the last is a
 * link; the last is the current page (`aria-current="page"`). The `›` separators are hidden from screen readers.
 *
 * ```html
 * <ah-breadcrumb ahPageCrumbs [items]="[{ label: 'Voyages', link: '/voyages' }, { label: key() }]" />
 * ```
 */
@Component({
  selector: 'ah-breadcrumb',
  imports: [RouterLink],
  styles: `
    :host {
      display: block;
      font-size: 12.5px;
      color: var(--ink-muted);
    }
    ol {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-1);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    a {
      text-decoration: none;
    }
    a:hover {
      text-decoration: underline;
    }
  `,
  template: `
    <nav aria-label="Breadcrumb">
      <ol>
        @for (crumb of items(); track $index; let last = $last) {
          <li>
            @if (crumb.link !== undefined && !last) {
              <a [routerLink]="crumb.link">{{ crumb.label }}</a>
              <span aria-hidden="true"> › </span>
            } @else {
              <span aria-current="page">{{ crumb.label }}</span>
            }
          </li>
        }
      </ol>
    </nav>
  `,
})
export class Breadcrumb {
  /** The steps, from the top page down to the current one. */
  readonly items = input.required<readonly Crumb[]>();
}

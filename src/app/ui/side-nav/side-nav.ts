import { DOCUMENT } from '@angular/common';
import {
  Component,
  InjectionToken,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { Button } from '@ui/button/button';
import { ChristmasService, SNOWFLAKE_PATH } from '@ui/theme/christmas.service';

/** The `localStorage` key that remembers whether the side menu is collapsed to icons. */
export const SIDE_NAV_STORAGE_KEY = 'ahoy.sideNav';

/** Where the side menu's state is remembered: `localStorage`, or `null` when the browser refuses it. */
export const SIDE_NAV_STORAGE = new InjectionToken<Pick<
  Storage,
  'getItem' | 'setItem'
> | null>('SIDE_NAV_STORAGE', {
  providedIn: 'root',
  factory: () => {
    try {
      return inject(DOCUMENT).defaultView?.localStorage ?? null;
    } catch {
      return null;
    }
  },
});

/** Stroke icons of the side menu, as path data in a 24×24 box. */
const ICON = {
  inProgress:
    'M22 12h-6l-2 3h-4l-2-3H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z',
  voyages: 'M3 19h18M12 3v13M12 4l7 12h-7zM10 7l-5 9h5z',
  backlog: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  meetings:
    'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  product: 'M12 2l9 5v10l-9 5-9-5V7zM12 22V12M21 7l-9 5-9-5',
  crew: 'M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM20 20v-1.5a3.5 3.5 0 0 0-2.5-3.35M15.5 4.15a3.5 3.5 0 0 1 0 6.7',
  metrics: 'M3 3v18h18M7 15l4-4 3 3 5-6',
  start: 'M12 5v14M5 12h14',
  collapse: 'M11 17l-5-5 5-5M18 17l-5-5 5-5',
} as const;

/** One destination of the side menu. */
interface Destination {
  readonly path: string;
  readonly label: string;
  readonly icon: string;
  /** Only on the exact path (the home page), not on the pages under it. */
  readonly exact?: true;
  /** Shown only when the shell turns on the Product page. */
  readonly productOnly?: true;
}

/** A labelled group of destinations; the first group has no label. */
interface DestinationGroup {
  readonly label: string;
  readonly items: readonly Destination[];
}

const GROUPS: readonly DestinationGroup[] = [
  {
    label: '',
    items: [
      { path: '/', label: 'In progress', icon: ICON.inProgress, exact: true },
      { path: '/voyages', label: 'Voyages', icon: ICON.voyages },
      { path: '/docks', label: 'Backlog', icon: ICON.backlog },
    ],
  },
  {
    label: 'Team',
    items: [
      { path: '/meetings', label: 'Meetings', icon: ICON.meetings },
      {
        path: '/product',
        label: 'Product',
        icon: ICON.product,
        productOnly: true,
      },
      { path: '/crew', label: 'Crew', icon: ICON.crew },
    ],
  },
  {
    label: 'Insights',
    items: [{ path: '/metrics', label: 'Metrics', icon: ICON.metrics }],
  },
];

const EXACT = { exact: true } as const;
const PREFIX = { exact: false } as const;

/**
 * The app's destinations as a menu down the left side, under the app bar (`ah-app-bar`, which carries the logo, search,
 * theme, settings and account). From the top: **Start voyage** (the only primary button), then the destinations in
 * three groups (the work, Team, Insights) and, at the bottom, the button that collapses it. **In progress** shows how
 * many voyages need a person (hidden at 0).
 *
 * Collapsed to icons, each keeps its name for screen readers and as a tooltip; the choice is remembered in
 * `localStorage`. Below 900px it is always icons, so the page keeps its width.
 *
 * ```html
 * <ah-side-nav [needsYou]="count" [product]="isAdmin()" />
 * ```
 */
@Component({
  selector: 'ah-side-nav',
  imports: [Button, RouterLink, RouterLinkActive],
  styleUrl: './side-nav.scss',
  host: {
    '[class.collapsed]': 'collapsed()',
    '[class.christmas]': 'christmas.enabled()',
  },
  template: `
    <nav class="side" aria-label="Main">
      <a
        ahButton="primary"
        class="side__start"
        routerLink="/voyages/new"
        title="Start voyage"
        ><svg viewBox="0 0 24 24" aria-hidden="true">
          <path [attr.d]="icon.start" /></svg
        ><span class="side__text">Start voyage</span></a
      >
      @for (group of groups; track group.label) {
        <div class="side__group">
          @if (group.label) {
            <h2 class="side__label">{{ group.label }}</h2>
          }
          <ul class="side__list">
            @for (item of group.items; track item.path) {
              @if (!item.productOnly || product()) {
                <li>
                  <a
                    class="side__item"
                    [routerLink]="item.path"
                    routerLinkActive
                    ariaCurrentWhenActive="page"
                    [routerLinkActiveOptions]="item.exact ? exact : prefix"
                    [attr.title]="item.label"
                    ><svg viewBox="0 0 24 24" aria-hidden="true">
                      <path [attr.d]="item.icon" /></svg
                    ><span class="side__text">{{ item.label }}</span>
                    @if (item.exact && needsYou() > 0) {
                      <span class="ah-count">{{ needsYou() }}</span>
                    }
                  </a>
                </li>
              }
            }
          </ul>
        </div>
      }
      <div class="side__spacer">
        @if (christmas.enabled()) {
          <div class="festive" aria-hidden="true">
            @for (flake of snowflakes; track flake) {
              <svg
                class="festive__flake"
                [class]="'festive__flake--' + flake"
                viewBox="0 0 24 24"
              >
                <path [attr.d]="snowflakePath" />
              </svg>
            }
          </div>
        }
      </div>
      <div class="side__foot">
        <button
          type="button"
          class="side__item side__collapse"
          [attr.aria-label]="collapsed() ? 'Expand menu' : 'Collapse menu'"
          [attr.title]="collapsed() ? 'Expand menu' : 'Collapse menu'"
          [attr.aria-expanded]="!collapsed()"
          (click)="setCollapsed(!collapsed())"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path [attr.d]="icon.collapse" /></svg
          ><span class="side__text" aria-hidden="true">Collapse menu</span>
        </button>
      </div>
    </nav>
  `,
})
export class SideNav {
  /** How many voyages need a person: `awaiting_input`, `awaiting_decision` and `halted`. */
  readonly needsYou = input(0);
  /** Whether the Product destination shows: to admins only while the page is new. */
  readonly product = input(false);

  protected readonly christmas = inject(ChristmasService);
  protected readonly snowflakes = [1, 2, 3, 4, 5] as const;
  protected readonly snowflakePath = SNOWFLAKE_PATH;
  private readonly storage = inject(SIDE_NAV_STORAGE);

  /** Whether the menu shows icons only. */
  readonly collapsed = signal(this.storedCollapsed());

  protected readonly groups = GROUPS;
  protected readonly icon = ICON;
  protected readonly exact = EXACT;
  protected readonly prefix = PREFIX;

  /** Collapses the menu to icons, or expands it, and remembers the choice. */
  setCollapsed(collapsed: boolean): void {
    this.collapsed.set(collapsed);
    try {
      this.storage?.setItem(
        SIDE_NAV_STORAGE_KEY,
        collapsed ? 'collapsed' : 'expanded'
      );
    } catch {
      // Storage full or refused: the choice still applies until the page reloads.
    }
  }

  private storedCollapsed(): boolean {
    try {
      return this.storage?.getItem(SIDE_NAV_STORAGE_KEY) === 'collapsed';
    } catch {
      return false;
    }
  }
}

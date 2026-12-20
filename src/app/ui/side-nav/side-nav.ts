import { DOCUMENT } from '@angular/common';
import {
  Component,
  type ElementRef,
  InjectionToken,
  Injector,
  afterNextRender,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { Button } from '@ui/button/button';
import { Logo } from '@ui/logo/logo';
import { ChristmasService, SNOWFLAKE_PATH } from '@ui/theme/christmas.service';
import { ThemeService } from '@ui/theme/theme.service';
import type { LiveState, ShellUser } from '@ui/shell/shell-types';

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
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.3-4.3',
  start: 'M12 5v14M5 12h14',
  collapse: 'M11 17l-5-5 5-5M18 17l-5-5 5-5',
  moon: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41',
  logout: 'M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 7l-5 5 5 5M5 12h10',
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
 * The app's navigation as a menu down the left side, beside the page (it replaces the top bar in the shell). From the
 * top: the logo, **Start voyage** (the only primary button), the search that leads to `/voyages?q=`, the destinations
 * in three groups (the work, Team, Insights), and at the bottom Team settings, the Live indicator, the theme and the
 * signed-in person with Log out. **In progress** shows how many voyages need a person (hidden at 0).
 *
 * It collapses to icons (each keeps its name for screen readers and as a tooltip); the choice is remembered in
 * `localStorage`. Below 900px it is always icons, so the page keeps its width. Same inputs as `ah-top-bar`.
 *
 * ```html
 * <ah-side-nav [needsYou]="count" [live]="live()" [user]="user()" [(query)]="query" (logout)="signOut()" />
 * ```
 */
@Component({
  selector: 'ah-side-nav',
  imports: [Button, Logo, RouterLink, RouterLinkActive],
  styleUrl: './side-nav.scss',
  host: {
    '[class.collapsed]': 'collapsed()',
    '[class.christmas]': 'christmas.enabled()',
  },
  template: `
    <nav class="side" aria-label="Main">
      <div class="side__brand">
        <ah-logo />
        <!-- Temporary Christmas decorations: delete this, the toggle, the snowflakes and the "Christmas" section of side-nav.scss. -->
        @if (christmas.enabled()) {
          <span class="side__tree" aria-hidden="true">🎄</span>
        }
        <button
          type="button"
          class="side__icon-btn side__collapse"
          [attr.aria-label]="collapsed() ? 'Expand menu' : 'Collapse menu'"
          [attr.title]="collapsed() ? 'Expand menu' : 'Collapse menu'"
          [attr.aria-expanded]="!collapsed()"
          (click)="setCollapsed(!collapsed())"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path [attr.d]="icon.collapse" />
          </svg>
        </button>
      </div>
      <a
        ahButton="primary"
        class="side__start"
        routerLink="/voyages/new"
        title="Start voyage"
        ><svg viewBox="0 0 24 24" aria-hidden="true">
          <path [attr.d]="icon.start" /></svg
        ><span class="side__text">Start voyage</span></a
      >
      <div class="side__search">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path [attr.d]="icon.search" />
        </svg>
        <input
          #search
          type="search"
          placeholder="Search by key or title"
          aria-label="Search voyages"
          [value]="query()"
          (input)="onSearch($event)"
        />
        <button
          type="button"
          class="side__icon-btn side__search-open"
          aria-label="Search voyages"
          title="Search voyages"
          (click)="openSearch()"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path [attr.d]="icon.search" />
          </svg>
        </button>
      </div>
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
        <a
          class="side__item"
          routerLink="/settings"
          routerLinkActive
          ariaCurrentWhenActive="page"
          [routerLinkActiveOptions]="prefix"
          title="Team settings"
          ><svg viewBox="0 0 24 24" aria-hidden="true">
            <path [attr.d]="icon.settings" /></svg
          ><span class="side__text">Team settings</span></a
        >
        <div class="side__status">
          <span role="status" class="side__live">
            @switch (live()) {
              @case ('live') {
                <span class="ah-live" title="Live"
                  ><span class="side__text">Live</span></span
                >
              }
              @case ('reconnecting') {
                <span
                  class="ah-badge ah-badge--input"
                  title="Reconnecting to live updates…"
                  ><span class="side__text"
                    >Reconnecting to live updates…</span
                  ></span
                >
              }
              @case ('offline') {
                <span
                  class="ah-badge ah-badge--queued"
                  title="Live updates are off"
                  ><span class="side__text">Live updates are off</span></span
                >
              }
            }
          </span>
          <button
            type="button"
            class="side__icon-btn"
            aria-label="Dark theme"
            [attr.aria-pressed]="theme.theme() === 'dark'"
            [attr.title]="
              theme.theme() === 'dark'
                ? 'Switch to light theme'
                : 'Switch to dark theme'
            "
            (click)="theme.toggle()"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                [attr.d]="theme.theme() === 'dark' ? icon.sun : icon.moon"
              />
            </svg>
          </button>
          <button
            type="button"
            class="side__icon-btn side__christmas"
            aria-label="Christmas decorations"
            [attr.aria-pressed]="christmas.enabled()"
            [attr.title]="
              christmas.enabled()
                ? 'Turn off Christmas decorations'
                : 'Turn on Christmas decorations'
            "
            (click)="christmas.toggle()"
          >
            <span aria-hidden="true">🎄</span>
          </button>
        </div>
        @if (user(); as person) {
          <div class="side__me" [attr.title]="person.email">
            <span class="ah-avatar" aria-hidden="true">{{
              person.initials
            }}</span>
            <span class="side__who side__text">
              <strong>{{ person.name || person.email }}</strong>
              @if (person.name && person.email) {
                <span class="side__email">{{ person.email }}</span>
              }
            </span>
            <button
              type="button"
              class="side__icon-btn side__logout"
              aria-label="Log out"
              title="Log out"
              (click)="logout.emit(null)"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path [attr.d]="icon.logout" />
              </svg>
            </button>
          </div>
        }
      </div>
    </nav>
  `,
})
export class SideNav {
  /** How many voyages need a person: `awaiting_input`, `awaiting_decision` and `halted`. */
  readonly needsYou = input(0);
  /** Whether the Product destination shows: to admins only while the page is new. */
  readonly product = input(false);
  /** The state of the live event stream. */
  readonly live = input<LiveState>('live');
  /** The signed-in person; no account row when `null`. */
  readonly user = input<ShellUser | null>(null);
  /** The text in the search box. */
  readonly query = model('');
  /** Requests sign-out; the shell owns the authentication service. */
  readonly logout = output<null>();

  protected readonly theme = inject(ThemeService);
  protected readonly christmas = inject(ChristmasService);
  protected readonly snowflakes = [1, 2, 3, 4, 5] as const;
  protected readonly snowflakePath = SNOWFLAKE_PATH;
  private readonly storage = inject(SIDE_NAV_STORAGE);
  private readonly injector = inject(Injector);
  private readonly searchBox =
    viewChild.required<ElementRef<HTMLInputElement>>('search');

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

  /** From the collapsed menu: expands it and puts the cursor in the search box. */
  protected openSearch(): void {
    this.setCollapsed(false);
    afterNextRender(() => this.searchBox().nativeElement.focus(), {
      injector: this.injector,
    });
  }

  protected onSearch(event: Event): void {
    if (event.target instanceof HTMLInputElement)
      this.query.set(event.target.value);
  }

  private storedCollapsed(): boolean {
    try {
      return this.storage?.getItem(SIDE_NAV_STORAGE_KEY) === 'collapsed';
    } catch {
      return false;
    }
  }
}

import {
  Component,
  computed,
  inject,
  input,
  model,
  output,
} from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import {
  DsBadgeModule,
  DsButtonModule,
  DsFormFieldModule,
  DsHeaderModule,
  type DsHeaderUserInfo,
  DsIconModule,
  DsMenuModule,
} from '@acme-ds/components';
import { ChristmasService } from '@ui/theme/christmas.service';

/** The state of the live event stream: connected, trying again, or given up (the page is not updating itself). */
export type LiveState = 'live' | 'reconnecting' | 'offline';

/** The signed-in person shown in the avatar and account dropdown. */
export interface TopBarUser {
  readonly email: string;
  readonly initials: string;
  readonly name?: string;
}

const EXACT = { exact: true } as const;
const PREFIX = { exact: false } as const;
/** Temporary Christmas decoration: a six-armed snowflake in a 24×24 box, drawn with strokes. */
const SNOWFLAKE_PATH =
  'M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9.5 3.5 12 6l2.5-2.5M9.5 20.5 12 18l2.5 2.5M4.3 10.3 7.6 9 7 5.6M19.7 13.7 16.4 15l.6 3.4M4.3 13.7 7.6 15 7 18.4M19.7 10.3 16.4 9l.6-3.4';

/**
 * The app header on every screen: ACME Density's `ds-header` (ACME Group logos, the app name linking home, the imprint and
 * the user menu with Team settings and Log out) around the destinations (ghost `ds-button`s on links, with a `ds-badge`
 * for the count), search (`ds-form-field` with a `ds-input`), the Live indicator and **Start voyage** (the only primary
 * `ds-button`). `ds-header` is sticky. The current destination carries `aria-current="page"`; **Needs you** shows how
 * many voyages need a person (hidden at 0). When the stream drops, "Live" becomes a "Reconnecting to live updates…"
 * pill. The search text is two-way: `queryChange` emits as the person types, and `query` puts back the text of the
 * current `?q=`. The user menu shows the name and e-mail and emits `logout`; authentication remains the shell's
 * responsibility.
 *
 * ```html
 * <ah-top-bar [needsYou]="store.needsYou().length" [live]="bus.state()" [user]="user()" [(query)]="query" />
 * ```
 */
@Component({
  selector: 'ah-top-bar',
  imports: [
    DsBadgeModule,
    DsButtonModule,
    DsFormFieldModule,
    DsHeaderModule,
    DsIconModule,
    DsMenuModule,
    RouterLink,
    RouterLinkActive,
  ],
  styleUrl: './top-bar.scss',
  host: {
    '[class.christmas]': 'christmas.enabled()',
  },
  template: `
    <ds-header
      appName="Ahoy"
      homeLink="/"
      brandLogos="ACME"
      [userInfo]="headerUser()"
      [menuTemplate]="accountMenu"
      (requestLogout)="logout.emit(null)"
    >
      <div class="ah-topbar__content">
        <nav class="ah-nav" aria-label="Main">
          <a
            ds-button
            variant="ghost"
            class="ah-nav__link"
            routerLink="/"
            routerLinkActive
            ariaCurrentWhenActive="page"
            [routerLinkActiveOptions]="exact"
            >Needs you
            @if (needsYou() > 0) {
              <ds-badge
                class="ah-nav__count"
                tone="info"
                label="voyages need you"
                labelVisibility="invisible"
                [counter]="needsYou()"
              />
            }
          </a>
          <a
            ds-button
            variant="ghost"
            class="ah-nav__link"
            routerLink="/meetings"
            routerLinkActive
            ariaCurrentWhenActive="page"
            [routerLinkActiveOptions]="prefix"
            >Meetings</a
          >
          @if (product()) {
            <a
              ds-button
              variant="ghost"
              class="ah-nav__link"
              routerLink="/product"
              routerLinkActive
              ariaCurrentWhenActive="page"
              [routerLinkActiveOptions]="prefix"
              >Product</a
            >
          }
          <a
            ds-button
            variant="ghost"
            class="ah-nav__link"
            routerLink="/voyages"
            routerLinkActive
            ariaCurrentWhenActive="page"
            [routerLinkActiveOptions]="prefix"
            >Voyages</a
          >
          <a
            ds-button
            variant="ghost"
            class="ah-nav__link"
            routerLink="/docks"
            routerLinkActive
            ariaCurrentWhenActive="page"
            [routerLinkActiveOptions]="prefix"
            >Backlog</a
          >
          <a
            ds-button
            variant="ghost"
            class="ah-nav__link"
            routerLink="/metrics"
            routerLinkActive
            ariaCurrentWhenActive="page"
            [routerLinkActiveOptions]="prefix"
            >Metrics</a
          >
          <a
            ds-button
            variant="ghost"
            class="ah-nav__link"
            routerLink="/crew"
            routerLinkActive
            ariaCurrentWhenActive="page"
            [routerLinkActiveOptions]="prefix"
            >Crew</a
          >
        </nav>
        <ds-form-field class="ah-topbar__search">
          <ds-icon icon="search" tone="base" />
          <input
            ds-input
            class="ah-topbar__search-input"
            type="search"
            placeholder="Search by key or title"
            aria-label="Search voyages"
            [value]="query()"
            (input)="onSearch($event)"
          />
        </ds-form-field>
        <span role="status">
          @switch (live()) {
            @case ('live') {
              <span class="ah-live">Live</span>
            }
            @case ('reconnecting') {
              <span class="ah-badge ah-badge--input"
                >Reconnecting to live updates…</span
              >
            }
            @case ('offline') {
              <span class="ah-badge ah-badge--queued"
                >Live updates are off</span
              >
            }
          }
        </span>
        <button
          type="button"
          class="christmas-toggle"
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
        <a
          ds-button
          variant="primary"
          icon="ship"
          class="ah-topbar__start"
          routerLink="/voyages/new"
          >Start voyage</a
        >
      </div>
    </ds-header>
    <ng-template #accountMenu>
      <ds-menu-item icon="settings" isHoverable routerLink="/settings"
        >Team settings</ds-menu-item
      >
    </ng-template>
    <!-- Temporary Christmas decorations: delete this block, the toggle, ChristmasService and the "Christmas" section of top-bar.scss. -->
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
        <span class="festive__lights"></span>
        <span class="festive__ornament"
          ><span class="festive__thread"></span
          ><span class="festive__bauble"></span
        ></span>
      </div>
    }
  `,
})
export class TopBar {
  /** How many voyages need a person: `awaiting_input`, `awaiting_decision` and `halted`. */
  readonly needsYou = input(0);
  /** Whether the Product destination shows: to admins only while the page is new. */
  readonly product = input(false);
  /** The state of the live event stream. */
  readonly live = input<LiveState>('live');
  /** The signed-in person; no avatar when `null`. */
  readonly user = input<TopBarUser | null>(null);
  /** The text in the search box. */
  readonly query = model('');
  /** Requests sign-out; the shell owns the authentication service. */
  readonly logout = output<null>();

  protected readonly christmas = inject(ChristmasService);
  protected readonly snowflakes = [1, 2, 3, 4, 5] as const;
  protected readonly snowflakePath = SNOWFLAKE_PATH;
  protected readonly exact = EXACT;
  protected readonly prefix = PREFIX;
  protected readonly headerUser = computed<
    Partial<DsHeaderUserInfo> | undefined
  >(() => {
    const person = this.user();
    if (!person) return undefined;
    return {
      username: person.name || person.email,
      department: person.name ? person.email : undefined,
      strongAuth: false,
    };
  });

  protected onSearch(event: Event): void {
    if (event.target instanceof HTMLInputElement)
      this.query.set(event.target.value);
  }
}

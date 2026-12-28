import {
  Component,
  type ElementRef,
  inject,
  input,
  linkedSignal,
  model,
  output,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Logo } from '@ui/logo/logo';
import type { LiveState, ShellUser } from '@ui/shell/shell-types';
import { ChristmasService } from '@ui/theme/christmas.service';
import { ThemeService } from '@ui/theme/theme.service';

/** Stroke icons of the bar, as path data in a 24×24 box. */
const ICON = {
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.3-4.3',
  moon: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  chevron: 'm6 9 6 6 6-6',
  logout: 'M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 7l-5 5 5 5M5 12h10',
} as const;

let nextMenuId = 0;

/**
 * The slim bar across the top of the app, over the side menu and the page: the logo, the search that leads to
 * `/voyages?q=`, and on the right the Live indicator, the theme, the Christmas toggle, Team settings and the signed-in
 * person's menu (who they are, Team settings, Log out). The destinations are in the side menu.
 *
 * ```html
 * <ah-app-bar [live]="live()" [user]="user()" [(query)]="query" (logout)="signOut()" />
 * ```
 */
@Component({
  selector: 'ah-app-bar',
  imports: [Logo, RouterLink],
  styleUrl: './app-bar.scss',
  host: {
    role: 'banner',
    '(document:click)': 'dismissOutside($event)',
    '(document:keydown.escape)': 'closeMenu(true)',
  },
  template: `
    <div class="bar__brand">
      <ah-logo />
      <!-- Temporary Christmas decoration: delete with the toggle below and ChristmasService. -->
      @if (christmas.enabled()) {
        <span class="bar__tree" aria-hidden="true">🎄</span>
      }
    </div>
    <div class="bar__search" role="search">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path [attr.d]="icon.search" />
      </svg>
      <input
        type="search"
        placeholder="Search voyages by key or title"
        aria-label="Search voyages"
        [value]="query()"
        (input)="onSearch($event)"
      />
    </div>
    <div class="bar__end">
      <span role="status" class="bar__live">
        @switch (live()) {
          @case ('live') {
            <span class="ah-live" title="Live"
              ><span class="bar__live-text">Live</span></span
            >
          }
          @case ('reconnecting') {
            <span
              class="ah-badge ah-badge--input"
              title="Reconnecting to live updates…"
              ><span class="ah-badge__dot" aria-hidden="true"></span
              ><span class="bar__live-text"
                >Reconnecting to live updates…</span
              ></span
            >
          }
          @case ('offline') {
            <span class="ah-badge ah-badge--queued" title="Live updates are off"
              ><span class="ah-badge__dot" aria-hidden="true"></span
              ><span class="bar__live-text">Live updates are off</span></span
            >
          }
        }
      </span>
      <button
        type="button"
        class="bar__icon"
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
          <path [attr.d]="theme.theme() === 'dark' ? icon.sun : icon.moon" />
        </svg>
      </button>
      <button
        type="button"
        class="bar__icon bar__christmas"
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
        class="bar__icon bar__settings"
        routerLink="/settings"
        aria-label="Team settings"
        title="Team settings"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path [attr.d]="icon.settings" />
        </svg>
      </a>
      @if (user(); as person) {
        <span class="bar__sep" aria-hidden="true"></span>
        <div #account class="account" (focusout)="onFocusOut($event)">
          <button
            #trigger
            type="button"
            class="account__trigger"
            [attr.aria-label]="'Account for ' + (person.name || person.email)"
            [attr.aria-expanded]="menuOpen()"
            [attr.aria-controls]="menuOpen() ? menuId : null"
            [attr.title]="person.email"
            (click)="menuOpen.set(!menuOpen())"
          >
            <span class="ah-avatar" aria-hidden="true">{{
              person.initials
            }}</span>
            <svg
              class="account__chevron"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path [attr.d]="icon.chevron" />
            </svg>
          </button>
          @if (menuOpen()) {
            <section
              [id]="menuId"
              class="account__menu"
              aria-label="Your account"
            >
              <div class="account__identity">
                <span class="ah-avatar account__avatar" aria-hidden="true">{{
                  person.initials
                }}</span>
                <div class="account__details">
                  @if (person.name) {
                    <strong>{{ person.name }}</strong>
                  }
                  @if (person.email) {
                    <span class="account__email">{{ person.email }}</span>
                  }
                </div>
              </div>
              <a
                class="account__item"
                routerLink="/settings"
                (click)="closeMenu()"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path [attr.d]="icon.settings" />
                </svg>
                Team settings
              </a>
              <button type="button" class="account__item" (click)="logOut()">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path [attr.d]="icon.logout" />
                </svg>
                Log out
              </button>
            </section>
          }
        </div>
      }
    </div>
  `,
})
export class AppBar {
  /** The state of the live event stream. */
  readonly live = input<LiveState>('live');
  /** The signed-in person; no account menu when `null`. */
  readonly user = input<ShellUser | null>(null);
  /** The text in the search box. */
  readonly query = model('');
  /** Requests sign-out; the shell owns the authentication service. */
  readonly logout = output<null>();

  protected readonly theme = inject(ThemeService);
  protected readonly christmas = inject(ChristmasService);
  protected readonly icon = ICON;
  protected readonly menuId = `ah-account-menu-${nextMenuId++}`;
  protected readonly menuOpen = linkedSignal({
    source: this.user,
    computation: () => false,
  });
  private readonly account = viewChild<ElementRef<HTMLElement>>('account');
  private readonly trigger =
    viewChild<ElementRef<HTMLButtonElement>>('trigger');

  /** Closes the account menu; with `restoreFocus`, focus goes back to its button (Escape, Log out). */
  protected closeMenu(restoreFocus = false): void {
    if (!this.menuOpen()) return;
    this.menuOpen.set(false);
    if (restoreFocus) this.trigger()?.nativeElement.focus();
  }

  protected dismissOutside(event: Event): void {
    if (
      event.target instanceof Node &&
      !this.account()?.nativeElement.contains(event.target)
    )
      this.closeMenu();
  }

  protected onFocusOut(event: FocusEvent): void {
    if (
      !(event.relatedTarget instanceof Node) ||
      !this.account()?.nativeElement.contains(event.relatedTarget)
    )
      this.closeMenu();
  }

  protected logOut(): void {
    this.closeMenu(true);
    this.logout.emit(null);
  }

  protected onSearch(event: Event): void {
    if (event.target instanceof HTMLInputElement)
      this.query.set(event.target.value);
  }
}

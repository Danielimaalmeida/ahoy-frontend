import {
  Component,
  DestroyRef,
  type ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  Router,
  RouterOutlet,
  type UrlTree,
} from '@angular/router';
import { filter } from 'rxjs';
import { AccessControl } from '@core/auth/access-control';
import { initialsOf } from '@core/auth/current-user';
import { CLOCK as CORE_CLOCK, type Timer } from '@core/realtime/clock';
import { EventBus } from '@core/realtime/event-bus';
import type { StreamStatus } from '@core/realtime/event-stream-client';
import { SetupStore } from '@core/stores/setup-store';
import { StoriesStore } from '@core/stores/stories-store';
import { setupBannerText, setupPercent } from '@domain/setup';
import { AppBar } from '@ui/app-bar/app-bar';
import { AccessDenied } from '@ui/access-denied/access-denied';
import { Button } from '@ui/button/button';
import { CLOCK as UI_CLOCK, type Clock } from '@ui/pipes/clock';
import { SetupBanner } from '@ui/setup-banner/setup-banner';
import { ThemeService } from '@ui/theme/theme.service';
import { ToastHost } from '@ui/toast/toast';
import { SideNav } from '@ui/side-nav/side-nav';
import type { LiveState, ShellUser } from '@ui/shell/shell-types';
import { FedevAuthService } from '@acme-fedev/auth';

/** How often the relative times ("22 m ago", "Waiting 48 m") are read again. */
const CLOCK_TICK_MS = 30_000;

/** How long the search box waits for the next key before it leads to the voyages that match. */
export const SEARCH_DEBOUNCE_MS = 250;

/**
 * The clock the pipes read: the data layer's clock, moved on every {@link CLOCK_TICK_MS}. The pipes call it while the
 * page is drawn, so reading a signal there makes the page draw again as the minutes pass, with no event and no
 * navigation. It stops with the shell.
 */
function tickingClock(): Clock {
  const clock = inject(CORE_CLOCK);
  const now = signal(clock.now());
  let timer: Timer | undefined;
  const tick = (): void => {
    now.set(clock.now());
    timer = clock.schedule(CLOCK_TICK_MS, tick);
  };
  timer = clock.schedule(CLOCK_TICK_MS, tick);
  inject(DestroyRef).onDestroy(() => timer?.cancel());
  return () => now();
}

/**
 * Where the side menu's Live indicator stands for a stream status. The first connection shows as Live, so that the amber
 * "Reconnecting" pill (and what a screen reader says about it) is only for a stream that dropped, not for every
 * start-up; if the first attempt fails, the status becomes `reconnecting` within a second.
 */
function liveStateOf(status: StreamStatus): LiveState {
  switch (status) {
    case 'connecting':
    case 'live':
      return 'live';
    case 'reconnecting':
      return 'reconnecting';
    case 'offline':
      return 'offline';
  }
}

/** The one query parameter of a URL as text; anything but a single string reads as absent. */
function textParam(tree: UrlTree, name: string): string | undefined {
  const value: unknown = tree.queryParams[name];
  return typeof value === 'string' ? value : undefined;
}

/** Whether a URL is the voyages list. */
function isVoyagesList(tree: UrlTree): boolean {
  const segments = tree.root.children['primary']?.segments ?? [];
  return segments.length === 1 && segments[0]?.path === 'voyages';
}

/**
 * The shell: the side menu on every screen (the count of voyages that need a person, the Live indicator, who is signed
 * in, and the search that leads to `/voyages?q=`), and beside it the setup banner while Ahoy is not ready, the page in
 * one `main` that fills the rest of the screen, and the toasts. A "Skip to content" button, hidden until it has focus, is the first Tab stop and moves focus to `main`. It keeps the voyage list alive for the whole session, which holds the event stream open, so the count and
 * the pages follow the stream.
 *
 * A user who may not use Ahoy ({@link AccessControl}) sees only "Access denied": no menu, no page, and no call to the
 * API from the shell.
 */
@Component({
  selector: 'ah-root',
  imports: [
    AccessDenied,
    AppBar,
    Button,
    RouterOutlet,
    SetupBanner,
    SideNav,
    ToastHost,
  ],
  providers: [{ provide: UI_CLOCK, useFactory: tickingClock }],
  styles: `
    :host {
      display: block;
    }
    /* The side menu beside the page, which fills the rest of the screen. */
    /* Under the 56px app bar: the side menu, then the work. */
    .shell {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      min-height: calc(100vh - var(--app-bar-height));
    }
    .work {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    /* Pages lay out their columns on the width they get (container queries), not on the window's. */
    .page {
      display: flex;
      flex-direction: column;
      width: 100%;
      /* The page header (ah-page-header) cancels this padding to span the whole page. */
      --page-pad-top: 22px;
      --page-pad-x: 28px;
      padding: var(--page-pad-top) var(--page-pad-x) 36px;
      box-sizing: border-box;
      container-type: inline-size;
    }
    @media (max-width: 600px) {
      .page {
        --page-pad-x: 16px;
      }
    }
    .page:focus {
      outline: none;
    }
    /* Off screen until it has keyboard focus (docs/accessibility.md, Focus). */
    .skip-link {
      position: absolute;
      top: var(--space-2);
      left: var(--space-2);
      z-index: 1200;
    }
    .skip-link:not(:focus) {
      clip-path: inset(50%);
      width: 1px;
      height: 1px;
      overflow: hidden;
      white-space: nowrap;
    }
  `,
  template: `
    @if (access.denied()) {
      <main>
        <ah-access-denied
          [qnumber]="access.qnumber()"
          (signOut)="auth.logout()"
        />
      </main>
    } @else {
      <button
        ahButton
        type="button"
        class="skip-link"
        (click)="skipToContent()"
      >
        Skip to content
      </button>
      <ah-app-bar
        [live]="live()"
        [user]="user()"
        [query]="query()"
        (queryChange)="search($event)"
        (logout)="auth.logout()"
      />
      <div class="shell">
        <ah-side-nav [needsYou]="needsYou()" [product]="true" />
        <div class="work">
          @if (setupBanner(); as banner) {
            <ah-setup-banner
              [heading]="banner.heading"
              [text]="banner.text"
              [percent]="banner.percent"
            />
          }
          <main #content class="page" tabindex="-1"><router-outlet /></main>
        </div>
      </div>
      <ah-toast-host />
    }
  `,
})
export class App {
  private readonly stories = inject(StoriesStore);
  private readonly setup = inject(SetupStore);
  private readonly bus = inject(EventBus);
  private readonly router = inject(Router);
  private readonly clock = inject(CORE_CLOCK);
  private pendingSearch: Timer | undefined;
  protected readonly auth = inject(FedevAuthService);
  protected readonly access = inject(AccessControl);
  private readonly content = viewChild<ElementRef<HTMLElement>>('content');

  /** The text in the search box: that of the `?q=` of the page, if it has one. */
  protected readonly query = signal('');
  /** The setup banner's words while a required step is not done; null once Ahoy is ready or before the API answers. */
  protected readonly setupBanner = computed(() => {
    const setup = this.setup.setup();
    if (setup === null || !this.setup.notReady()) return null;
    return {
      ...setupBannerText(setup, setup.canEdit),
      percent: setupPercent(setup),
    };
  });
  protected readonly needsYou = computed(() => this.stories.needsYou().length);
  protected readonly live = computed(() => liveStateOf(this.bus.status()));
  protected readonly user = computed((): ShellUser | null => {
    const profile = this.auth.userProfile();
    if (profile === null) return null;
    const text = (key: string): string => {
      const value: unknown = profile[key];
      return typeof value === 'string' ? value.trim() : '';
    };
    const email = text('email');
    const name = [text('given_name'), text('family_name')]
      .filter(Boolean)
      .join(' ');
    return {
      email,
      name,
      initials: initialsOf(name || email || this.auth.currentUser() || ''),
    };
  });

  constructor() {
    // The theme chosen in the kit gallery applies from the first page, not only once the gallery is opened.
    inject(ThemeService);
    const destroyRef = inject(DestroyRef);
    // The voyage list (and its event stream) opens once the user is allowed, which the sign-in may only settle later.
    let using = false;
    effect(() => {
      if (using || this.access.denied()) return;
      using = true;
      untracked(() => {
        this.stories.use(destroyRef);
        // Setup is read here, once, when the app starts; no page reads it again on its own.
        void this.setup.load();
      });
    });
    destroyRef.onDestroy(() => this.pendingSearch?.cancel());
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe((event) => {
        // A person who went somewhere else must not be taken back to the list by a search they stopped typing.
        this.pendingSearch?.cancel();
        this.query.set(
          textParam(this.router.parseUrl(event.urlAfterRedirects), 'q') ?? ''
        );
      });
  }

  /** Moves focus past the side menu to the page, for keyboard and screen-reader users. */
  protected skipToContent(): void {
    this.content()?.nativeElement.focus();
  }

  /**
   * Leads to the voyages that match what was typed (deviation 3), once the person pauses for {@link SEARCH_DEBOUNCE_MS}.
   * On the list it keeps the status and replaces the address; from any other page it opens the list, as one step in the
   * history.
   */
  protected search(text: string): void {
    this.query.set(text);
    this.pendingSearch?.cancel();
    this.pendingSearch = this.clock.schedule(SEARCH_DEBOUNCE_MS, () =>
      this.goToVoyages(text)
    );
  }

  private goToVoyages(text: string): void {
    const current = this.router.parseUrl(this.router.url);
    const onList = isVoyagesList(current);
    const status = onList ? textParam(current, 'status') : undefined;
    const q = text.trim() === '' ? undefined : text;
    void this.router.navigate(['/voyages'], {
      queryParams: {
        ...(status !== undefined ? { status } : {}),
        ...(q !== undefined ? { q } : {}),
      },
      replaceUrl: onList,
    });
  }
}

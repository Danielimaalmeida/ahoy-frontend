import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { signal } from '@angular/core';
import { FedevAuthService } from '@acme-fedev/auth';
import {
  NavigationEnd,
  Router,
  provideRouter,
  withComponentInputBinding,
} from '@angular/router';
import { ok } from '@core/api/api-error';
import { AppConfigStore, DEFAULT_APP_CONFIG } from '@core/config/app-config';
import { parseAiu } from '@domain/aiu';
import type { Setup, Story } from '@core/api/types';
import { isFlowBoard, isSetup } from '@core/api/guards';
import getSetup from '@testing/fixtures/getSetup.json';
import getFlow from '@testing/fixtures/getFlow.json';
import { aStory, anEvent } from '@core/realtime/testing/events';
import { FakeApi } from '@core/realtime/testing/fake-api';
import { FakeClock, settle } from '@core/realtime/testing/fake-clock';
import { FakeFetch, type SseBody } from '@core/realtime/testing/fake-fetch';
import { provideFakes } from '@core/realtime/testing/providers';
import { THEME_STORAGE } from '@ui/theme/theme.service';
import { ToastService } from '@ui/toast/toast';
import { AccessControl } from '@core/auth/access-control';
import { App, SEARCH_DEBOUNCE_MS } from './app';
import { routes } from './app.routes';

const NOW = '2026-10-06T10:10:00.000Z';
const profile = signal<Record<string, unknown> | null>({
  given_name: 'Alex',
  family_name: 'Morgan',
  email: 'alex@example.com',
});
const logout = vi.fn();
/** An AIU amount in integer nano-AIU, read as text so that no float is involved (CLAUDE.md "Numbers"). */
const aiu = (text: string): number => parseAiu(text)!;

const STORIES: readonly Story[] = [
  aStory('PROJ-140', {
    status: 'running',
    phase: 'planning',
    updatedAt: '2026-10-06T10:09:00.000Z',
  }),
  aStory('PROJ-131', {
    status: 'awaiting_input',
    phase: 'planning',
    updatedAt: '2026-10-06T09:22:00.000Z',
  }),
  aStory('PROJ-123', {
    status: 'awaiting_decision',
    phase: 'plan_review',
    updatedAt: '2026-10-06T09:48:00.000Z',
  }),
  aStory('PROJ-118', {
    status: 'halted',
    haltReason: 'run_failed',
    updatedAt: '2026-10-06T08:00:00.000Z',
  }),
  aStory('PROJ-126', {
    status: 'halted',
    haltReason: 'stopped_by_user',
    updatedAt: '2026-10-06T10:01:00.000Z',
  }),
  aStory('PROJ-097', {
    status: 'terminal',
    phase: 'done',
    updatedAt: '2026-10-05T10:00:00.000Z',
  }),
].map((story) => ({
  ...story,
  budgetNanoAiu: aiu('30'),
  spentNanoAiu: aiu('3'),
}));

/** The Setup fixture, as its guard proves it. */
function proven(value: unknown): Setup {
  if (!isSetup(value))
    throw new Error('the Setup fixture does not pass its guard');
  return value;
}

const text = (node: Node | null | undefined): string =>
  (node?.textContent ?? '').replace(/\s+/g, ' ').trim();

interface Shell {
  readonly fixture: ComponentFixture<App>;
  readonly root: HTMLElement;
  readonly router: Router;
  readonly api: FakeApi;
  readonly clock: FakeClock;
  readonly stream: SseBody;
  readonly net: FakeFetch;
  go(url: string): Promise<void>;
  flush(): Promise<void>;
  /** Types into the search box, then pauses long enough for the search to go. */
  type(value: string): Promise<void>;
  /** Types into the search box and does not wait. */
  typeAndGo(value: string): Promise<void>;
}

/** How the shell starts: the theme the person chose before, and a stream that never answers. */
interface ShellOptions {
  readonly storedTheme?: string | null;
  readonly hang?: boolean;
  /** The `allowedQnumbers` of the configuration; without it the app does not check. */
  readonly allowedQnumbers?: readonly string[];
  /** What `GET /setup` answers; without it the API cannot be reached for it. */
  readonly setup?: Setup;
}

/** Renders the shell over fakes at `url`, with the real routes. */
async function shell(url = '/', options: ShellOptions = {}): Promise<Shell> {
  const clock = new FakeClock(NOW);
  const net = new FakeFetch();
  // The first request is the event stream: a hang leaves it connecting for the first time.
  if (options.hang === true)
    net.answer(() => new Promise<Response>(() => undefined));
  const stream = net.stream();
  const api = new FakeApi();
  api.on('listStories', () =>
    Promise.resolve(ok({ items: STORIES, nextCursor: null }))
  );
  api.on('getFlow', () => {
    if (!isFlowBoard(getFlow)) throw new Error('invalid flow fixture');
    return Promise.resolve(ok(getFlow));
  });
  api.on('listQuestions', () => Promise.resolve(ok([])));
  api.on('getStoryState', (key) =>
    Promise.resolve(ok({ key, version: 1, state: {} }))
  );
  api.on('listStoryEvents', () =>
    Promise.resolve(ok({ items: [], lastEventId: null }))
  );
  api.on('listStoryRuns', () => Promise.resolve(ok([])));
  const setup = options.setup;
  if (setup !== undefined) api.on('getSetup', () => Promise.resolve(ok(setup)));
  const storedTheme = options.storedTheme ?? null;
  TestBed.configureTestingModule({
    providers: [
      ...provideFakes({ api, clock, net }),
      provideRouter(routes, withComponentInputBinding()),
      {
        provide: THEME_STORAGE,
        useValue: { getItem: () => storedTheme, setItem: () => undefined },
      },
      {
        provide: FedevAuthService,
        useValue: { userProfile: profile, currentUser: signal('alex'), logout },
      },
    ],
  });
  if (options.allowedQnumbers !== undefined)
    TestBed.inject(AppConfigStore).set({
      ...DEFAULT_APP_CONFIG,
      allowedQnumbers: options.allowedQnumbers,
    });
  const fixture = TestBed.createComponent(App);
  const router = TestBed.inject(Router);
  const flush = async (): Promise<void> => {
    await settle();
    fixture.detectChanges();
    await fixture.whenStable();
    await settle();
    fixture.detectChanges();
  };
  const go = async (to: string): Promise<void> => {
    await router.navigateByUrl(to);
    await flush();
  };
  const root = fixture.nativeElement as HTMLElement;
  const typeAndGo = async (value: string): Promise<void> => {
    const input = root.querySelector<HTMLInputElement>('input[type=search]');
    if (input === null) throw new Error('no search box');
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await flush();
  };
  const type = async (value: string): Promise<void> => {
    await typeAndGo(value);
    await clock.advance(SEARCH_DEBOUNCE_MS);
    await flush();
  };
  fixture.detectChanges();
  await go(url);
  return {
    fixture,
    root,
    router,
    api,
    clock,
    stream,
    net,
    go,
    flush,
    type,
    typeAndGo,
  };
}

/** Opens the account menu of the app bar. */
async function openAccount(
  root: HTMLElement,
  flush: () => Promise<void>
): Promise<void> {
  root.querySelector<HTMLButtonElement>('.account__trigger')!.click();
  await flush();
}

describe('App shell', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme');
    profile.set({
      given_name: 'Alex',
      family_name: 'Morgan',
      email: 'alex@example.com',
    });
    logout.mockClear();
  });

  it('puts the skip button, the app bar, the side menu beside the page, and the toasts in that order, with the page in one main landmark', async () => {
    const { root } = await shell();
    expect(
      Array.from(root.children).map((child) => child.tagName.toLowerCase())
    ).toEqual(['button', 'ah-app-bar', 'div', 'ah-toast-host']);
    expect(
      Array.from(root.querySelector('.shell')!.children).map((child) =>
        child.tagName.toLowerCase()
      )
    ).toEqual(['ah-side-nav', 'div']);
    expect(root.querySelectorAll('main')).toHaveLength(1);
    expect(root.querySelector('main ah-flow-page')).not.toBeNull();
  });

  it('moves focus past the app bar and the side menu to the page with "Skip to content", the first Tab stop', async () => {
    const { root } = await shell();
    const skip = root.firstElementChild as HTMLButtonElement;
    expect(skip.textContent?.trim()).toBe('Skip to content');
    expect(skip.type).toBe('button');
    skip.click();
    expect(document.activeElement).toBe(root.querySelector('main'));
  });

  describe('access', () => {
    it('shows only "Access denied" to a user the API refused', async () => {
      profile.set({ sub: 'Q654321', email: 'alex@example.com' });
      const { root, flush } = await shell('/');
      TestBed.inject(AccessControl).refuseByApi();
      await flush();
      expect(
        Array.from(root.children).map((child) => child.tagName.toLowerCase())
      ).toEqual(['main']);
      expect(text(root.querySelector('h1'))).toBe('Access denied');
      expect(text(root)).toContain('You are signed in as q654321');
      expect(root.querySelector('ah-side-nav')).toBeNull();
    });

    it('signs out from the "Access denied" page', async () => {
      profile.set({ sub: 'q654321' });
      const { root, flush } = await shell('/');
      TestBed.inject(AccessControl).refuseByApi();
      await flush();
      root.querySelector<HTMLButtonElement>('ah-access-denied button')!.click();
      expect(logout).toHaveBeenCalledTimes(1);
    });

    it("opens the app for someone the configuration's old allowedQnumbers leaves out: the API decides", async () => {
      profile.set({ sub: 'Q654321', email: 'alex@example.com' });
      const { root, api } = await shell('/', {
        allowedQnumbers: ['q123456'],
      });
      expect(root.querySelector('ah-access-denied')).toBeNull();
      expect(root.querySelector('ah-side-nav')).not.toBeNull();
      expect(api.callsOf('listStories').length).toBeGreaterThan(0);
    });
  });

  describe('app bar and side menu', () => {
    it('counts the voyages that wait on a person on In progress: Needs answers, Needs decision and Halted', async () => {
      const { root } = await shell();
      const current = root.querySelector('.side__item[aria-current=page]');
      expect(text(current?.querySelector('.side__text'))).toBe('In progress');
      expect(text(current?.querySelector('.ah-count'))).toBe('4');
      expect(text(root.querySelector('.ah-count'))).toBe('4');
    });

    it('shows Live while the stream is open', async () => {
      const { root } = await shell();
      expect(text(root.querySelector('.ah-live'))).toBe('Live');
    });

    it('does not say the stream dropped while it connects for the first time', async () => {
      const { root } = await shell('/', { hang: true });
      expect(text(root.querySelector('.ah-live'))).toBe('Live');
      expect(text(root)).not.toContain('Reconnecting');
    });

    it('says it is reconnecting when the stream drops, and keeps the page on screen', async () => {
      const { root, stream, flush } = await shell();
      stream.fail();
      await flush();
      expect(text(root)).toContain('Reconnecting to live updates…');
      expect(root.querySelector('.ah-live')).toBeNull();
      expect(root.querySelector('ah-flow-page')).not.toBeNull();
      expect(
        root.querySelectorAll('ah-flow-page .card').length
      ).toBeGreaterThan(0);
    });

    it('shows who is signed in, in the account menu', async () => {
      const { root, flush } = await shell();
      expect(text(root.querySelector('.account__trigger .ah-avatar'))).toBe(
        'AM'
      );
      await openAccount(root, flush);
      expect(text(root.querySelector('.account__details strong'))).toBe(
        'Alex Morgan'
      );
      expect(text(root.querySelector('.account__email'))).toBe(
        'alex@example.com'
      );
    });

    it('follows the auth profile signal and logs out through the auth service', async () => {
      const { root, flush } = await shell();
      profile.set({
        name: 'Ignored display name',
        given_name: 'Sam',
        family_name: 'Rivera',
        email: 'sam@example.com',
      });
      await flush();
      expect(text(root.querySelector('.account__trigger .ah-avatar'))).toBe(
        'SR'
      );
      await openAccount(root, flush);
      expect(text(root.querySelector('.account__details strong'))).toBe(
        'Sam Rivera'
      );
      expect(text(root.querySelector('.account__email'))).toBe(
        'sam@example.com'
      );
      Array.from(root.querySelectorAll<HTMLButtonElement>('.account__item'))
        .find((item) => text(item) === 'Log out')!
        .click();
      expect(logout).toHaveBeenCalledOnce();
    });

    it('hides the account while signed out and tolerates malformed optional profile fields', async () => {
      const { root, flush } = await shell();
      profile.set({
        name: 'Ignored display name',
        email: ['not an email'],
        given_name: 'Sam',
        family_name: 42,
      });
      await flush();
      await openAccount(root, flush);
      expect(text(root.querySelector('.account__details strong'))).toBe('Sam');
      expect(root.querySelector('.account__email')).toBeNull();
      profile.set(null);
      await flush();
      expect(root.querySelector('.account')).toBeNull();
    });

    it('follows the count when the stream changes a voyage', async () => {
      const { root, api, stream, clock, flush } = await shell();
      api.on('getStory', () =>
        Promise.resolve(
          ok({ ...STORIES[1]!, status: 'running' as const, version: 2 })
        )
      );
      stream.sendEvent(anEvent(901, 'question.answered', {}, 'PROJ-131'));
      await settle();
      await clock.advance(300);
      await flush();
      expect(text(root.querySelector('.ah-count'))).toBe('3');
    });
  });

  describe('search', () => {
    it('goes to the voyages that match, from any page', async () => {
      const { router, type } = await shell('/');
      await type('invoice');
      expect(router.url).toBe('/voyages?q=invoice');
    });

    it('waits until the person pauses, then goes once with the text typed last', async () => {
      const { router, clock, flush, typeAndGo } = await shell('/');
      const arrivals: string[] = [];
      router.events.subscribe((event) => {
        if (event instanceof NavigationEnd)
          arrivals.push(event.urlAfterRedirects);
      });
      await typeAndGo('i');
      await clock.advance(SEARCH_DEBOUNCE_MS - 50);
      await typeAndGo('in');
      await clock.advance(SEARCH_DEBOUNCE_MS - 50);
      await typeAndGo('inv');
      expect(arrivals).toEqual([]);
      expect(router.url).toBe('/');
      await clock.advance(SEARCH_DEBOUNCE_MS);
      await flush();
      expect(arrivals).toEqual(['/voyages?q=inv']);
    });

    it('does not carry the query of the page it leaves', async () => {
      const { router, type } = await shell(
        '/voyages/new?key=PROJ-9&title=Nine'
      );
      await type('nine');
      expect(router.url).toBe('/voyages?q=nine');
    });

    it('keeps the status of the voyages page, and drops the query when the box is cleared', async () => {
      const { router, type } = await shell('/voyages?status=halted');
      await type('search');
      expect(router.url).toBe('/voyages?status=halted&q=search');
      await type('');
      expect(router.url).toBe('/voyages?status=halted');
    });

    it('treats a box with only spaces as empty', async () => {
      const { router, type } = await shell('/voyages?q=abc');
      await type('   ');
      expect(router.url).toBe('/voyages');
    });

    it('shows the text of the current ?q= in the box, and empties it on a page that has none', async () => {
      const { root, go } = await shell('/voyages?q=receipts');
      const box = () =>
        root.querySelector<HTMLInputElement>('input[type=search]');
      expect(box()?.value).toBe('receipts');
      await go('/');
      expect(box()?.value).toBe('');
      await go('/voyages?q=pdf');
      expect(box()?.value).toBe('pdf');
    });

    it('filters the table as the person types', async () => {
      const { root, type } = await shell('/voyages');
      expect(root.querySelectorAll('tbody tr')).toHaveLength(6);
      await type('PROJ-13');
      expect(root.querySelectorAll('tbody tr')).toHaveLength(1);
      expect(text(root.querySelector('tbody a.ah-key'))).toBe('PROJ-131');
    });
  });

  describe('theme', () => {
    it('applies the theme the person chose before, on the first page and not only in the kit gallery', async () => {
      await shell('/', { storedTheme: 'dark' });
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    });

    it('is light when none was chosen', async () => {
      await shell('/');
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    });
  });

  describe('titles', () => {
    it('names the page in the document title', async () => {
      const { go } = await shell('/');
      expect(document.title).toBe('In progress · Ahoy');
      await go('/voyages?status=halted');
      expect(document.title).toBe('Voyages · Ahoy');
    });
  });

  describe('the setup banner', () => {
    const NOT_READY: Setup = proven(getSetup);
    const READY: Setup = {
      ...NOT_READY,
      steps: NOT_READY.steps.map((s) =>
        s.required ? { ...s, state: 'done' } : s
      ),
      requiredDone: 8,
    };

    it('tells an admin what is left and the next step on every page, and leads to Setup', async () => {
      const { root, api } = await shell('/voyages', { setup: NOT_READY });
      expect(api.callsOf('getSetup')).toHaveLength(1);
      const banner = root.querySelector('ah-setup-banner');
      expect(text(banner?.querySelector('.words'))).toBe(
        'Ahoy is not ready yet: 6 of 8 required steps done. Voyages may fail until the rest are. ' +
          'Next: Agents, in Team settings.'
      );
      expect(banner?.querySelector('a')?.getAttribute('href')).toBe(
        '/settings/setup'
      );
      expect(
        Array.from(root.children).map((child) => child.tagName.toLowerCase())
      ).toEqual(['button', 'ah-app-bar', 'div', 'ah-toast-host']);
      expect(
        Array.from(root.querySelector('.work')!.children).map((child) =>
          child.tagName.toLowerCase()
        )
      ).toEqual(['ah-setup-banner', 'main']);
    });

    it('reads the setup once when the app opens, not again on each page', async () => {
      const { root, api, go } = await shell('/voyages', { setup: NOT_READY });
      api.on('getSetup', () => Promise.resolve(ok(READY)));
      // Other voyages filters: pages whose own reads the fake answers, so nothing is left unhandled.
      await go('/voyages?status=halted');
      await go('/voyages');
      expect(api.callsOf('getSetup')).toHaveLength(1);
      expect(root.querySelector('ah-setup-banner')).not.toBeNull();
    });

    it('tells a member only that the admins are setting Ahoy up', async () => {
      const { root } = await shell('/', {
        setup: { ...NOT_READY, canEdit: false },
      });
      expect(text(root.querySelector('ah-setup-banner'))).toContain(
        'Ahoy is being set up. Some features may not work until the admins finish (6 of 8 required steps).'
      );
    });

    it('shows nothing once every required step is done, or when the steps cannot be read', async () => {
      const ready = await shell('/', { setup: READY });
      expect(ready.root.querySelector('ah-setup-banner')).toBeNull();
      TestBed.resetTestingModule();
      const unread = await shell('/');
      expect(unread.root.querySelector('ah-setup-banner')).toBeNull();
    });
  });

  describe('toasts', () => {
    it('shows a confirmation above whatever page is open', async () => {
      const { root, flush } = await shell('/voyages');
      TestBed.inject(ToastService).show('Voyage PROJ-145 set sail.');
      await flush();
      expect(text(root.querySelector('ah-toast-host .ah-toast'))).toBe(
        'Voyage PROJ-145 set sail.'
      );
    });
  });

  describe('relative times', () => {
    it('move on as the minutes pass, with no event and no navigation', async () => {
      const { root, clock, flush } = await shell('/voyages?q=PROJ-140');
      const updated = () => text(root.querySelector('tbody tr td:last-child'));
      expect(updated()).toBe('1 m ago');
      await clock.advance(60_000);
      await flush();
      expect(updated()).toBe('2 m ago');
    });
  });
});

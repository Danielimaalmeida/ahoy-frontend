import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { LiveState, ShellUser } from '@ui/shell/shell-types';
import { THEME_STORAGE } from '@ui/theme/theme.service';
import { SIDE_NAV_STORAGE, SIDE_NAV_STORAGE_KEY, SideNav } from './side-nav';

@Component({ template: `` })
class Page {}

@Component({
  imports: [SideNav],
  template: `<ah-side-nav
    [needsYou]="needsYou()"
    [product]="product()"
    [live]="live()"
    [user]="user()"
    [(query)]="query"
    (logout)="logouts.update(increment)"
  />`,
})
class Host {
  readonly needsYou = signal(4);
  readonly product = signal(true);
  readonly live = signal<LiveState>('live');
  readonly user = signal<ShellUser | null>({
    email: 'alex@example.com',
    name: 'Alex Morgan',
    initials: 'AM',
  });
  readonly query = signal('');
  readonly logouts = signal(0);
  readonly increment = (count: number): number => count + 1;
}

/** A fake `localStorage` that keeps what is written in a map. */
function fakeStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key: string): string | null => values.get(key) ?? null,
    setItem: (key: string, value: string): void => {
      values.set(key, value);
    },
  };
}

async function render(
  url = '/',
  options: { product?: boolean; storage?: ReturnType<typeof fakeStorage> } = {}
) {
  const storage = options.storage ?? fakeStorage();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Page }]),
      { provide: THEME_STORAGE, useValue: null },
      { provide: SIDE_NAV_STORAGE, useValue: storage },
    ],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.product.set(options.product ?? true);
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  fixture.detectChanges();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const host = root.querySelector<HTMLElement>('ah-side-nav')!;
  const label = (a: Element): string =>
    a.querySelector('.side__text')?.textContent?.trim() ?? '';
  const items = () =>
    Array.from(root.querySelectorAll<HTMLAnchorElement>('a.side__item'));
  const current = () =>
    items()
      .filter((a) => a.getAttribute('aria-current') === 'page')
      .map(label);
  async function settle() {
    fixture.detectChanges();
    await fixture.whenStable();
  }
  async function go(to: string) {
    await router.navigateByUrl(to);
    await settle();
  }
  return { fixture, root, host, items, label, current, go, settle, storage };
}

describe('ah-side-nav', () => {
  afterEach(() => document.documentElement.removeAttribute('data-theme'));

  it('lists the destinations in three groups, then Team settings', async () => {
    const { root, items, label } = await render();
    expect(
      Array.from(root.querySelectorAll('.side__label')).map((h) =>
        h.textContent?.trim()
      )
    ).toEqual(['Team', 'Insights']);
    expect(items().map(label)).toEqual([
      'In progress',
      'Voyages',
      'Backlog',
      'Meetings',
      'Product',
      'Crew',
      'Metrics',
      'Team settings',
    ]);
    expect(items().map((a) => a.getAttribute('href'))).toEqual([
      '/',
      '/voyages',
      '/docks',
      '/meetings',
      '/product',
      '/crew',
      '/metrics',
      '/settings',
    ]);
    expect(root.querySelector('nav')?.getAttribute('aria-label')).toBe('Main');
  });

  it('leaves Product out when the shell does not turn it on', async () => {
    const { items, label } = await render('/', { product: false });
    expect(items().map(label)).not.toContain('Product');
  });

  it('marks the current destination, In progress only on the home page', async () => {
    const { current, go } = await render('/');
    expect(current()).toEqual(['In progress']);
    await go('/voyages/PROJ-123');
    expect(current()).toEqual(['Voyages']);
    await go('/settings/setup');
    expect(current()).toEqual(['Team settings']);
  });

  it('counts the voyages that need a person on In progress, and hides the count at 0', async () => {
    const { root, fixture, settle } = await render();
    expect(root.querySelector('.ah-count')?.textContent?.trim()).toBe('4');
    fixture.componentInstance.needsYou.set(0);
    await settle();
    expect(root.querySelector('.ah-count')).toBeNull();
  });

  it('leads to Start voyage', async () => {
    const { root } = await render();
    const start = root.querySelector<HTMLAnchorElement>('.side__start')!;
    expect(start.getAttribute('href')).toBe('/voyages/new');
    expect(start.textContent?.trim()).toBe('Start voyage');
  });

  it('emits the search text as the person types', async () => {
    const { root, fixture } = await render();
    const input = root.querySelector<HTMLInputElement>('input[type=search]')!;
    expect(input.getAttribute('aria-label')).toBe('Search voyages');
    input.value = 'PROJ-1';
    input.dispatchEvent(new Event('input'));
    expect(fixture.componentInstance.query()).toBe('PROJ-1');
  });

  it('says when live updates drop and when they are off', async () => {
    const { root, fixture, settle } = await render();
    expect(root.querySelector('.ah-live')?.textContent?.trim()).toBe('Live');
    fixture.componentInstance.live.set('reconnecting');
    await settle();
    expect(root.querySelector('[role=status]')?.textContent?.trim()).toBe(
      'Reconnecting to live updates…'
    );
    fixture.componentInstance.live.set('offline');
    await settle();
    expect(root.querySelector('[role=status]')?.textContent?.trim()).toBe(
      'Live updates are off'
    );
  });

  it('shows who is signed in and logs out', async () => {
    const { root, fixture, settle } = await render();
    expect(root.querySelector('.side__who strong')?.textContent).toBe(
      'Alex Morgan'
    );
    expect(root.querySelector('.side__email')?.textContent).toBe(
      'alex@example.com'
    );
    root.querySelector<HTMLButtonElement>('.side__logout')!.click();
    expect(fixture.componentInstance.logouts()).toBe(1);
    fixture.componentInstance.user.set(null);
    await settle();
    expect(root.querySelector('.side__me')).toBeNull();
  });

  it('toggles the theme', async () => {
    const { root, settle } = await render();
    const toggle = root.querySelector<HTMLButtonElement>(
      'button[aria-label="Dark theme"]'
    )!;
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    toggle.click();
    await settle();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
  });

  it('wears the Christmas decorations, hidden from screen readers, until its toggle turns them off', async () => {
    const { root, host, settle } = await render();
    const toggle = root.querySelector<HTMLButtonElement>(
      'button[aria-label="Christmas decorations"]'
    )!;
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(host.classList.contains('christmas')).toBe(true);
    expect(root.querySelectorAll('.festive__flake')).toHaveLength(5);
    expect(root.querySelector('.festive')!.getAttribute('aria-hidden')).toBe(
      'true'
    );
    toggle.click();
    await settle();
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(host.classList.contains('christmas')).toBe(false);
    expect(root.querySelector('.festive, .side__tree')).toBeNull();
  });

  it('collapses to icons, keeps every name for screen readers, and remembers the choice', async () => {
    const { root, host, items, label, settle, storage } = await render();
    const toggle = root.querySelector<HTMLButtonElement>('.side__collapse')!;
    expect(toggle.getAttribute('aria-label')).toBe('Collapse menu');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    toggle.click();
    await settle();
    expect(host.classList).toContain('collapsed');
    expect(toggle.getAttribute('aria-label')).toBe('Expand menu');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(storage.values.get(SIDE_NAV_STORAGE_KEY)).toBe('collapsed');
    expect(items().map(label)).toContain('Voyages');
    expect(items().every((a) => a.title === label(a))).toBe(true);
    toggle.click();
    await settle();
    expect(host.classList).not.toContain('collapsed');
    expect(storage.values.get(SIDE_NAV_STORAGE_KEY)).toBe('expanded');
  });

  it('opens collapsed when that was the last choice, and ignores anything else stored', async () => {
    const collapsed = await render('/', {
      storage: fakeStorage({ [SIDE_NAV_STORAGE_KEY]: 'collapsed' }),
    });
    expect(collapsed.host.classList).toContain('collapsed');
    TestBed.resetTestingModule();
    const odd = await render('/', {
      storage: fakeStorage({ [SIDE_NAV_STORAGE_KEY]: '{"x":1}' }),
    });
    expect(odd.host.classList).not.toContain('collapsed');
  });

  it('expands the collapsed menu and puts the cursor in the search box from its search button', async () => {
    const { root, host, settle } = await render('/', {
      storage: fakeStorage({ [SIDE_NAV_STORAGE_KEY]: 'collapsed' }),
    });
    root.querySelector<HTMLButtonElement>('.side__search-open')!.click();
    await settle();
    expect(host.classList).not.toContain('collapsed');
    expect(document.activeElement).toBe(
      root.querySelector('input[type=search]')
    );
  });
});

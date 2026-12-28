import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ChristmasService } from '@ui/theme/christmas.service';
import { THEME_STORAGE } from '@ui/theme/theme.service';
import { SIDE_NAV_STORAGE, SIDE_NAV_STORAGE_KEY, SideNav } from './side-nav';

@Component({ template: `` })
class Page {}

@Component({
  imports: [SideNav],
  template: `<ah-side-nav [needsYou]="needsYou()" [product]="product()" />`,
})
class Host {
  readonly needsYou = signal(4);
  readonly product = signal(true);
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

  it('lists the destinations in three groups', async () => {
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
    ]);
    expect(items().map((a) => a.getAttribute('href'))).toEqual([
      '/',
      '/voyages',
      '/docks',
      '/meetings',
      '/product',
      '/crew',
      '/metrics',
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
    expect(current()).toEqual([]);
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

  it('lets snowflakes drift, hidden from screen readers, while the Christmas decorations are on', async () => {
    const { root, host, settle } = await render();
    expect(host.classList.contains('christmas')).toBe(true);
    expect(root.querySelectorAll('.festive__flake')).toHaveLength(5);
    expect(root.querySelector('.festive')!.getAttribute('aria-hidden')).toBe(
      'true'
    );
    TestBed.inject(ChristmasService).set(false);
    await settle();
    expect(host.classList.contains('christmas')).toBe(false);
    expect(root.querySelector('.festive')).toBeNull();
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
});

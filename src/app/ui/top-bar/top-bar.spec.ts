import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { DsHeaderComponent } from '@acme-ds/components';
import type { LiveState, TopBarUser } from './top-bar';
import { IMPRINT_PROVIDER } from './imprint';
import { TopBar } from './top-bar';
import { THEME_STORAGE } from '@ui/theme/theme.service';

@Component({ template: `` })
class Page {}

@Component({
  imports: [TopBar],
  template: `<ah-top-bar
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
  readonly user = signal<TopBarUser | null>({
    email: 'alex@example.com',
    name: 'Alex Morgan',
    initials: 'AM',
  });
  readonly query = signal('');
  readonly logouts = signal(0);
  readonly increment = (count: number): number => count + 1;
}

async function render(url = '/', product = true) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Page }]),
      IMPRINT_PROVIDER,
      { provide: THEME_STORAGE, useValue: null },
    ],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.product.set(product);
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  fixture.detectChanges();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const nav = () =>
    Array.from(root.querySelectorAll<HTMLAnchorElement>('.ah-nav__link'));
  const current = () =>
    nav()
      .filter((a) => a.getAttribute('aria-current') === 'page')
      .map((a) => a.textContent!.replace(/\s+/g, ' ').trim());
  async function go(to: string) {
    await router.navigateByUrl(to);
    fixture.detectChanges();
    await fixture.whenStable();
  }
  const header = () =>
    fixture.debugElement.query(By.directive(DsHeaderComponent))
      .componentInstance as DsHeaderComponent;
  return {
    fixture,
    root,
    nav,
    current,
    go,
    header,
    bar: root.querySelector('ds-header')!,
    content: root.querySelector('.ah-topbar__content')!,
  };
}

describe('ah-top-bar', () => {
  it('lays out the destinations, search, Live, the Christmas toggle and Start voyage inside the Density header, in that order', async () => {
    const { content } = await render();
    expect(
      Array.from(content.children).map(
        (c) =>
          c.tagName.toLowerCase() +
          (c.className ? '.' + c.className.split(' ')[0] : '')
      )
    ).toEqual([
      'nav.ah-nav',
      'ds-form-field.ah-topbar__search',
      'span',
      'button.christmas-toggle',
      'a.ah-topbar__start',
    ]);
  });

  it('is a ds-header named Ahoy that links home, and the destinations go to Needs you, Meetings, Product, Voyages, Backlog, Metrics and Crew', async () => {
    const { root, nav, header } = await render();
    expect(header().appName()).toBe('Ahoy');
    expect(header().homeLink()).toBe('/');
    expect(root.querySelector('nav')!.getAttribute('aria-label')).toBe('Main');
    expect(nav().map((a) => a.getAttribute('href'))).toEqual([
      '/',
      '/meetings',
      '/product',
      '/voyages',
      '/docks',
      '/metrics',
      '/crew',
    ]);
  });

  it('shows Product to admins only', async () => {
    const { nav } = await render('/', false);
    expect(nav().map((a) => a.getAttribute('href'))).not.toContain('/product');
  });

  for (const [url, destination] of [
    ['/', 'Needs you 4'],
    ['/meetings', 'Meetings'],
    ['/meetings/0c1d2e3f-0000-4000-8000-000000000001', 'Meetings'],
    ['/product', 'Product'],
    ['/product/0c1d2e3f-0000-4000-8000-000000000002', 'Product'],
    ['/voyages', 'Voyages'],
    ['/voyages?status=halted', 'Voyages'],
    ['/voyages/new', 'Voyages'],
    ['/voyages/PROJ-123/plan', 'Voyages'],
    ['/docks', 'Backlog'],
    ['/metrics/halts', 'Metrics'],
    ['/crew', 'Crew'],
  ] as const)
    it(`marks only ${destination} as the current destination at ${url}`, async () => {
      const { current } = await render(url);
      expect(current()).toEqual([destination]);
    });

  it('marks no destination on a page that is none of them, and follows navigation', async () => {
    const { current, go } = await render('/somewhere/else');
    expect(current()).toEqual([]);
    await go('/docks');
    expect(current()).toEqual(['Backlog']);
    await go('/');
    expect(current()).toEqual(['Needs you 4']);
  });

  it('does not mark All hands on the other pages just because / is a prefix of every URL', async () => {
    const { current } = await render('/voyages/PROJ-123');
    expect(current()).not.toContain('Needs you 4');
  });

  it('shows how many voyages need you on All hands, and nothing at zero', async () => {
    const { fixture, nav } = await render();
    expect(nav()[0]!.querySelector('.ah-nav__count')!.textContent!.trim()).toBe(
      '4'
    );
    fixture.componentInstance.needsYou.set(0);
    fixture.detectChanges();
    expect(nav()[0]!.querySelector('.ah-nav__count')).toBeNull();
    expect(nav()[0]!.textContent!.trim()).toBe('Needs you');
  });

  it('does not mark Backlog as planned now that it reads Jira', async () => {
    const { nav } = await render();
    expect(
      nav().map((a) => a.querySelector('.ah-soon')?.textContent ?? null)
    ).toEqual([null, null, null, null, null, null, null]);
  });

  it('has Start voyage as its only primary button, a link to the form with an icon', async () => {
    const { bar } = await render();
    const primary = bar.querySelectorAll('[ds-button][variant=primary]');
    expect(primary.length).toBe(1);
    expect(primary[0]!.tagName).toBe('A');
    expect(primary[0]!.getAttribute('href')).toBe('/voyages/new');
    expect(primary[0]!.textContent!.trim()).toBe('Start voyage');
    expect(primary[0]!.querySelector('ds-icon')).not.toBeNull();
  });

  it('has no Ahoy-made header chrome of its own: no logo, no account button', async () => {
    const { root } = await render();
    expect(root.querySelector('ah-logo')).toBeNull();
    expect(root.querySelector('.account')).toBeNull();
  });
});

describe('ah-top-bar, live indicator', () => {
  const status = (root: HTMLElement) =>
    root.querySelector<HTMLElement>("span[role='status']")!;

  it('shows the green Live dot and the word Live while connected', async () => {
    const { root } = await render();
    expect(status(root).querySelector('.ah-live')!.textContent).toBe('Live');
    expect(status(root).querySelector('.ah-badge')).toBeNull();
    expect(status(root).textContent!.trim()).toBe('Live');
  });

  it('swaps Live for the Reconnecting pill when the stream drops, and back when it recovers', async () => {
    const { fixture, root } = await render();
    const region = status(root);
    fixture.componentInstance.live.set('reconnecting');
    fixture.detectChanges();
    expect(region.querySelector('.ah-live')).toBeNull();
    const pill = region.querySelector('.ah-badge')!;
    expect(pill.className).toBe('ah-badge ah-badge--input');
    expect(pill.textContent).toBe('Reconnecting to live updates…');
    fixture.componentInstance.live.set('live');
    fixture.detectChanges();
    expect(region.querySelector('.ah-badge')).toBeNull();
    expect(region.querySelector('.ah-live')!.textContent).toBe('Live');
    // The same live region the whole time, so a screen reader hears the change.
    expect(status(root)).toBe(region);
  });

  it('says plainly that live updates are off when the stream has given up', async () => {
    const { fixture, root } = await render();
    fixture.componentInstance.live.set('offline');
    fixture.detectChanges();
    expect(status(root).querySelector('.ah-live')).toBeNull();
    expect(status(root).querySelector('.ah-badge')!.textContent).toBe(
      'Live updates are off'
    );
  });

  it('never shows Live and a pill at once, in any state', async () => {
    const { fixture, root } = await render();
    for (const state of ['live', 'reconnecting', 'offline'] as const) {
      fixture.componentInstance.live.set(state);
      fixture.detectChanges();
      expect(status(root).children.length).toBe(1);
    }
  });
});

describe('ah-top-bar, person and search', () => {
  it('gives the Density user menu the name and the email', async () => {
    const { header } = await render();
    expect(header().userInfo()).toEqual({
      username: 'Alex Morgan',
      department: 'alex@example.com',
      strongAuth: false,
    });
  });

  it('falls back to the email when there is no name, and shows no user menu when there is no user', async () => {
    const { fixture, header } = await render();
    fixture.componentInstance.user.set({
      email: 'sam@example.com',
      initials: 'SA',
    });
    fixture.detectChanges();
    expect(header().userInfo()).toEqual({
      username: 'sam@example.com',
      department: undefined,
      strongAuth: false,
    });
    fixture.componentInstance.user.set(null);
    fixture.detectChanges();
    expect(header().userInfo()).toBeUndefined();
  });

  it('emits logout only when the header asks for it', async () => {
    const { fixture, header } = await render();
    expect(fixture.componentInstance.logouts()).toBe(0);
    header().requestLogout.emit();
    expect(fixture.componentInstance.logouts()).toBe(1);
  });

  it('shows the Christmas decorations by default and the toggle turns them, lights included, off and on', async () => {
    const { fixture, root } = await render();
    const host = root.querySelector('ah-top-bar')!;
    const toggle = root.querySelector<HTMLButtonElement>('.christmas-toggle')!;
    expect(toggle.getAttribute('aria-label')).toBe('Christmas decorations');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(host.classList).toContain('christmas');
    expect(root.querySelector('.festive')!.getAttribute('aria-hidden')).toBe(
      'true'
    );
    expect(root.querySelector('.festive__lights')).not.toBeNull();
    expect(root.querySelectorAll('.festive__flake')).toHaveLength(5);
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(host.classList).not.toContain('christmas');
    expect(root.querySelector('.festive')).toBeNull();
    expect(root.querySelector('.festive__lights')).toBeNull();
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelector('.festive__lights')).not.toBeNull();
  });

  it('has a labelled search box that reports what is typed', async () => {
    const { fixture, root } = await render();
    const search = root.querySelector<HTMLInputElement>(
      'input.ah-topbar__search-input'
    )!;
    expect(search.type).toBe('search');
    expect(search.getAttribute('aria-label')).toBe('Search voyages');
    expect(search.placeholder).toBe('Search by key or title');
    search.value = 'PROJ-12';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(fixture.componentInstance.query()).toBe('PROJ-12');
  });

  it('shows the query it is given, such as the one in the URL', async () => {
    const { fixture, root } = await render();
    fixture.componentInstance.query.set('invoice');
    fixture.detectChanges();
    expect(
      root.querySelector<HTMLInputElement>('input.ah-topbar__search-input')!
        .value
    ).toBe('invoice');
  });
});

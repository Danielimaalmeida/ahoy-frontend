import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { LiveState, ShellUser } from '@ui/shell/shell-types';
import { THEME_STORAGE } from '@ui/theme/theme.service';
import { AppBar } from './app-bar';

@Component({
  imports: [AppBar],
  template: `<ah-app-bar
      [live]="live()"
      [user]="user()"
      [(query)]="query"
      (logout)="logouts.update(increment)"
    />
    <button type="button" class="elsewhere">Elsewhere</button>`,
})
class Host {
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

async function render() {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: THEME_STORAGE, useValue: null }],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const bar = root.querySelector<HTMLElement>('ah-app-bar')!;
  const button = (label: string) =>
    bar.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  async function settle() {
    fixture.detectChanges();
    await fixture.whenStable();
  }
  const trigger = () =>
    bar.querySelector<HTMLButtonElement>('.account__trigger')!;
  const menu = () => bar.querySelector<HTMLElement>('.account__menu');
  return { fixture, root, bar, button, settle, trigger, menu };
}

const text = (el: Element | null): string =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('ah-app-bar', () => {
  afterEach(() => document.documentElement.removeAttribute('data-theme'));

  it('is the banner, with the logo, the search, Team settings and the account', async () => {
    const { bar } = await render();
    expect(bar.getAttribute('role')).toBe('banner');
    expect(bar.querySelector('ah-logo')).not.toBeNull();
    expect(bar.querySelector('[role=search] input')).not.toBeNull();
    expect(
      bar.querySelector('a[aria-label="Team settings"]')!.getAttribute('href')
    ).toBe('/settings');
    expect(text(bar.querySelector('.account__trigger .ah-avatar'))).toBe('AM');
  });

  it('emits the search text as the person types', async () => {
    const { fixture, bar } = await render();
    const input = bar.querySelector<HTMLInputElement>(
      'input[aria-label="Search voyages"]'
    )!;
    input.value = 'invoice';
    input.dispatchEvent(new Event('input'));
    expect(fixture.componentInstance.query()).toBe('invoice');
  });

  it('says when live updates drop and when they are off', async () => {
    const { fixture, bar, settle } = await render();
    expect(text(bar.querySelector('[role=status]'))).toBe('Live');
    fixture.componentInstance.live.set('reconnecting');
    await settle();
    expect(text(bar.querySelector('[role=status]'))).toBe(
      'Reconnecting to live updates…'
    );
    const reconnecting = bar.querySelector('[role=status] .ah-badge')!;
    expect(reconnecting.querySelector('.ah-badge__dot')).not.toBeNull();
    expect(reconnecting.getAttribute('title')).toBe(
      'Reconnecting to live updates…'
    );
    fixture.componentInstance.live.set('offline');
    await settle();
    expect(text(bar.querySelector('[role=status]'))).toBe(
      'Live updates are off'
    );
    const offline = bar.querySelector('[role=status] .ah-badge')!;
    expect(offline.querySelector('.ah-badge__dot')).not.toBeNull();
    expect(offline.getAttribute('title')).toBe('Live updates are off');
  });

  it('toggles the theme and the Christmas decorations, each a pressed button', async () => {
    const { button, settle } = await render();
    const theme = button('Dark theme');
    expect(theme.getAttribute('aria-pressed')).toBe('false');
    theme.click();
    await settle();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(theme.getAttribute('aria-pressed')).toBe('true');
    const christmas = button('Christmas decorations');
    expect(christmas.getAttribute('aria-pressed')).toBe('true');
    christmas.click();
    await settle();
    expect(christmas.getAttribute('aria-pressed')).toBe('false');
  });

  it('opens the account menu with who is signed in, Team settings and Log out', async () => {
    const { trigger, menu, settle } = await render();
    expect(trigger().getAttribute('aria-label')).toBe(
      'Account for Alex Morgan'
    );
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(menu()).toBeNull();
    trigger().click();
    await settle();
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(trigger().getAttribute('aria-controls')).toBe(menu()!.id);
    expect(text(menu()!.querySelector('.account__details'))).toBe(
      'Alex Morganalex@example.com'
    );
    expect(
      Array.from(menu()!.querySelectorAll('.account__item')).map(text)
    ).toEqual(['Team settings', 'Log out']);
  });

  it('closes the menu on Escape and gives focus back to its button', async () => {
    const { trigger, menu, settle } = await render();
    trigger().click();
    await settle();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle();
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it('closes the menu on a click elsewhere', async () => {
    const { root, trigger, menu, settle } = await render();
    trigger().click();
    await settle();
    root.querySelector<HTMLButtonElement>('.elsewhere')!.click();
    await settle();
    expect(menu()).toBeNull();
  });

  it('logs out from the menu', async () => {
    const { fixture, trigger, menu, settle } = await render();
    trigger().click();
    await settle();
    Array.from(menu()!.querySelectorAll<HTMLButtonElement>('button'))
      .find((b) => text(b) === 'Log out')!
      .click();
    await settle();
    expect(fixture.componentInstance.logouts()).toBe(1);
    expect(menu()).toBeNull();
  });

  it('shows no account while nobody is signed in', async () => {
    const { fixture, bar, settle } = await render();
    fixture.componentInstance.user.set(null);
    await settle();
    expect(bar.querySelector('.account')).toBeNull();
  });
});

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Crumb } from './breadcrumb';
import { Breadcrumb } from './breadcrumb';

@Component({
  imports: [Breadcrumb],
  template: `<ah-breadcrumb [items]="items()" />`,
})
class Host {
  readonly items = signal<readonly Crumb[]>([
    { label: 'Voyages', link: '/voyages' },
    { label: 'PROJ-123', link: '/voyages/PROJ-123' },
    { label: 'Run r-02' },
  ]);
}

function render() {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('ah-breadcrumb', () => {
  it('is a navigation named Breadcrumb that reads as the path, separators included for the eye', () => {
    const root = render();
    const nav = root.querySelector('nav')!;
    expect(nav.getAttribute('aria-label')).toBe('Breadcrumb');
    expect(nav.textContent!.replace(/\s+/g, ' ').trim()).toBe(
      'Voyages › PROJ-123 › Run r-02'
    );
  });

  it('links every step but the last, which is the current page', () => {
    const root = render();
    expect(
      Array.from(root.querySelectorAll('a')).map((a) => a.getAttribute('href'))
    ).toEqual(['/voyages', '/voyages/PROJ-123']);
    const current = root.querySelectorAll('[aria-current="page"]');
    expect(current.length).toBe(1);
    expect(current[0]!.textContent).toBe('Run r-02');
  });

  it('hides the separators from screen readers', () => {
    const root = render();
    const separators = Array.from(root.querySelectorAll('li > span')).filter(
      (s) => s.textContent!.includes('›')
    );
    expect(separators.length).toBe(2);
    expect(
      separators.every((s) => s.getAttribute('aria-hidden') === 'true')
    ).toBe(true);
  });
});

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Filter, Toolbar } from './toolbar';

@Component({
  imports: [Filter, Toolbar],
  template: `<ah-toolbar label="Filter the backlog">
    <input type="search" aria-label="Search by key or text" />
    <ah-filter label="Sprint">
      <select aria-label="Sprint">
        <option value="">all</option>
      </select>
    </ah-filter>
    <span ahToolbarEnd>3 stories</span>
  </ah-toolbar>`,
})
class Host {}

function render() {
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('ah-toolbar', () => {
  it('is a group named by its label', () => {
    const toolbar = render().querySelector('ah-toolbar')!;
    expect(toolbar.getAttribute('role')).toBe('group');
    expect(toolbar.getAttribute('aria-label')).toBe('Filter the backlog');
  });

  it('keeps the filters first and puts the end slot after them', () => {
    const toolbar = render().querySelector('ah-toolbar')!;
    const last = toolbar.lastElementChild!;
    expect(last.className).toBe('end');
    expect(last.textContent).toBe('3 stories');
    expect(toolbar.firstElementChild!.tagName).toBe('INPUT');
  });
});

describe('ah-filter', () => {
  it('shows its name before the control, hidden from screen readers since the control has its own name', () => {
    const filter = render().querySelector('ah-filter')!;
    expect(filter.classList.contains('ah-filter')).toBe(true);
    const name = filter.querySelector('.ah-filter__name')!;
    expect(name.textContent).toBe('Sprint');
    expect(name.getAttribute('aria-hidden')).toBe('true');
    expect(name.nextElementSibling!.tagName).toBe('SELECT');
    expect(filter.querySelector('select')!.getAttribute('aria-label')).toBe(
      'Sprint'
    );
  });
});

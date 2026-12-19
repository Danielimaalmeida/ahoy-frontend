import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PageHeader } from './page-header';

@Component({
  imports: [PageHeader],
  template: `<ah-page-header
    [heading]="heading()"
    [description]="description()"
    [headingId]="headingId()"
    [tabs]="tabs()"
  >
    @if (crumbs()) {
      <nav ahPageCrumbs aria-label="Breadcrumb">
        <a href="/voyages">Voyages</a>
      </nav>
    }
    <span ahPageEyebrow>PROJ-123</span>
    <button ahPageActions type="button">Export CSV</button>
    <p ahPageMeta>Owner alex&#64;example.com</p>
    <div class="stepper">Intake › Planning</div>
    <nav ahPageTabs aria-label="Sections">Plan</nav>
  </ah-page-header>`,
})
class Host {
  readonly heading = signal('Voyages');
  readonly description = signal('');
  readonly headingId = signal<string | null>(null);
  readonly tabs = signal(false);
  readonly crumbs = signal(false);
}

function render() {
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const header = root.querySelector('ah-page-header')!;
  const update = (change: (host: Host) => void) => {
    change(fixture.componentInstance);
    fixture.detectChanges();
  };
  return { root, header, update };
}

describe('ah-page-header', () => {
  it('shows the heading as the only h1, with an id only when one is given', () => {
    const { root, update } = render();
    const h1s = root.querySelectorAll('h1');
    expect(h1s.length).toBe(1);
    expect(h1s[0]!.textContent!.trim()).toBe('Voyages');
    expect(h1s[0]!.hasAttribute('id')).toBe(false);
    update((h) => h.headingId.set('voyages-heading'));
    expect(root.querySelector('h1')!.id).toBe('voyages-heading');
  });

  it('shows the description line only when there is one', () => {
    const { root, update } = render();
    expect(root.querySelector('.description')).toBeNull();
    update((h) => h.description.set('Every story in Ahoy.'));
    expect(root.querySelector('.description')!.textContent).toBe(
      'Every story in Ahoy.'
    );
  });

  it('puts each slot in its place: crumbs first, eyebrow above the title, actions beside it, tabs last', () => {
    const { header, update } = render();
    update((h) => h.crumbs.set(true));
    expect(header.querySelector('.crumbs nav')).not.toBeNull();
    expect(header.querySelector('.eyebrow')!.textContent).toBe('PROJ-123');
    expect(header.querySelector('.actions button')!.textContent).toBe(
      'Export CSV'
    );
    expect(header.querySelector('.meta p')).not.toBeNull();
    expect(header.querySelector('.tabs nav')!.textContent).toBe('Plan');
    const order = Array.from(
      header.querySelectorAll('.crumbs, h1, .actions, .meta, .stepper, .tabs')
    ).map((e) => (e.tagName === 'H1' ? 'h1' : e.className));
    expect(order).toEqual([
      'crumbs',
      'h1',
      'actions',
      'meta',
      'stepper',
      'tabs',
    ]);
  });

  it('drops its bottom padding when the page has tabs, so they sit on its edge', () => {
    const { header, update } = render();
    expect(header.classList.contains('has-tabs')).toBe(false);
    update((h) => h.tabs.set(true));
    expect(header.classList.contains('has-tabs')).toBe(true);
  });
});

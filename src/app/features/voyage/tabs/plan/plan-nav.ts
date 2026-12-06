import { DOCUMENT } from '@angular/common';
import {
  Component,
  DestroyRef,
  afterNextRender,
  inject,
  input,
  signal,
} from '@angular/core';

/** One entry of the plan's outline nav. */
export interface PlanNavItem {
  /** The id of the section element in the page (`plan-decisions`). */
  readonly anchor: string;
  readonly label: string;
  /** The section changed since the last revision. */
  readonly changed: boolean;
}

/**
 * The plan's table of contents: one link per section, the one in view marked as current, and a dot (with a hidden word)
 * on the sections that changed since the last revision. It follows the page with an `IntersectionObserver` where the
 * browser has one.
 */
@Component({
  selector: 'ah-plan-nav',
  styleUrl: './plan-nav.scss',
  template: `
    <nav aria-label="Sections of the plan">
      <ul class="plan-nav__list">
        @for (item of items(); track item.anchor) {
          <li>
            <a
              class="plan-nav__link"
              [href]="'#' + item.anchor"
              [attr.aria-current]="
                current() === item.anchor ? 'location' : null
              "
              (click)="go($event, item.anchor)"
            >
              <span>{{ item.label }}</span>
              @if (item.changed) {
                <span class="plan-nav__dot" aria-hidden="true"></span>
                <span class="ah-sr">(changed)</span>
              }
            </a>
          </li>
        }
      </ul>
    </nav>
  `,
})
export class PlanNav {
  readonly items = input.required<readonly PlanNavItem[]>();

  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly picked = signal<string | null>(null);
  private readonly seen = signal<string | null>(null);

  /** The section in view, else the one just picked, else the first. */
  protected readonly current = () =>
    this.picked() ?? this.seen() ?? this.items()[0]?.anchor ?? null;

  constructor() {
    afterNextRender(() => this.watch());
  }

  protected go(event: Event, anchor: string): void {
    event.preventDefault();
    const target = this.document.getElementById(anchor);
    if (target === null) return;
    this.picked.set(anchor);
    target.scrollIntoView?.({ block: 'start' });
  }

  private watch(): void {
    const view = this.document.defaultView;
    if (view === null || typeof view.IntersectionObserver !== 'function')
      return;
    const visible = new Set<string>();
    const observer = new view.IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const first = this.items().find((item) => visible.has(item.anchor));
        if (first !== undefined) {
          this.picked.set(null);
          this.seen.set(first.anchor);
        }
      },
      { rootMargin: '0px 0px -60% 0px' }
    );
    for (const item of this.items()) {
      const target = this.document.getElementById(item.anchor);
      if (target !== null) observer.observe(target);
    }
    this.destroyRef.onDestroy(() => observer.disconnect());
  }
}

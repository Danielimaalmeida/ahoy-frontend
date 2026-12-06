import { Component, computed, inject, input, signal } from '@angular/core';
import { PlanRefs } from './plan-refs';

let nextId = 0;

/**
 * A cited id (`R1`, `D2`) drawn as a chip. When the plan has a decision, criterion or risk by that id, hovering or
 * focusing the chip shows what it says; Escape closes it. The words are plain text, never markup.
 */
@Component({
  selector: 'ah-plan-ref',
  styleUrl: './plan-ref.scss',
  host: {
    '[class.plan-ref--open]': 'open()',
    '(mouseenter)': 'open.set(true)',
    '(mouseleave)': 'open.set(false)',
    '(keydown.escape)': 'open.set(false)',
  },
  template: `@if (detail(); as d) {
      <span
        class="plan-ref__chip plan-ref__chip--known"
        tabindex="0"
        [attr.aria-describedby]="popId"
        (focus)="open.set(true)"
        (blur)="open.set(false)"
        >{{ id() }}</span
      >
      @if (open()) {
        <span class="plan-ref__pop" role="tooltip" [id]="popId">
          <b class="plan-ref__heading">{{ d.heading }}</b>
          <span class="plan-ref__text">{{ d.text }}</span>
          @if (d.action) {
            <span class="plan-ref__action">→ {{ d.action }}</span>
          }
        </span>
      }
    } @else {
      <span class="plan-ref__chip">{{ id() }}</span>
    }`,
})
export class PlanRef {
  readonly id = input.required<string>();

  private readonly refs = inject(PlanRefs, { optional: true });

  protected readonly open = signal(false);
  protected readonly popId = `plan-ref-${nextId++}`;
  protected readonly detail = computed(
    () => this.refs?.find(this.id()) ?? null
  );
}

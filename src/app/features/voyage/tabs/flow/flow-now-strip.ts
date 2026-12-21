import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Button } from '@ui/button/button';
import type { FlowNow } from './flow-now';

/** The icon of the strip, by its tone, as path data in a 24×24 box. */
const NOW_ICON: Readonly<Record<FlowNow['tone'], string>> = {
  you: 'M21 12a8 8 0 0 1-11.8 7L3 21l2-6.2A8 8 0 1 1 21 12z',
  live: 'M16 18l6-6-6-6M8 6l-6 6 6 6',
  done: 'M4 21V4M4 4h13l-2 4 2 4H4',
};

/**
 * The "Now" strip above the Flow graph: where the voyage stands and what it needs from you, the first open questions
 * and a link to the tab where the work is. The header keeps the one primary action, so this link is a plain button.
 */
@Component({
  selector: 'ah-flow-now-strip',
  imports: [Button, RouterLink],
  styleUrl: './flow-now-strip.scss',
  template: `
    @let n = now();
    <section
      class="now"
      [class]="'now--' + n.tone"
      aria-labelledby="flow-now-title"
    >
      <span class="now__ic" aria-hidden="true"
        ><svg viewBox="0 0 24 24"><path [attr.d]="icon()" /></svg
      ></span>
      <div class="now__body">
        <p class="now__eyebrow">{{ n.eyebrow }}</p>
        <h2 class="now__title" id="flow-now-title">{{ n.title }}</h2>
        @if (n.questions.length > 0) {
          <ul class="now__qs" aria-label="Open questions">
            @for (q of n.questions; track $index) {
              <li>{{ q }}</li>
            }
            @if (n.more) {
              <li class="now__more">{{ n.more }}</li>
            }
          </ul>
        }
      </div>
      @if (n.action; as a) {
        <a ahButton [routerLink]="['/voyages', voyageKey(), a.tab]">{{
          a.label
        }}</a>
      }
    </section>
  `,
})
export class FlowNowStrip {
  readonly now = input.required<FlowNow>();
  readonly voyageKey = input.required<string>();

  protected readonly icon = computed(() => NOW_ICON[this.now().tone]);
}

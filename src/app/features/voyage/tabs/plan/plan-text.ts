import { Component, computed, input } from '@angular/core';
import { planInline } from '@domain/plan-outline';
import { PlanRef } from './plan-ref';

/**
 * A line of the plan with its `code`, **bold** and cited ids (`AC1`, `D2`) drawn as text, not as markup: the ids become
 * small chips so the eye finds them.
 */
@Component({
  selector: 'ah-plan-text',
  imports: [PlanRef],
  styleUrl: './plan-text.scss',
  template: `@for (piece of pieces(); track $index) {
    @switch (piece.kind) {
      @case ('code') {
        <code class="plan-text__code">{{ piece.text }}</code>
      }
      @case ('bold') {
        <b>{{ piece.text }}</b>
      }
      @case ('ref') {
        <ah-plan-ref [id]="piece.text" />
      }
      @default {
        <span>{{ piece.text }}</span>
      }
    }
  }`,
})
export class PlanText {
  readonly text = input.required<string>();

  protected readonly pieces = computed(() => planInline(this.text()));
}

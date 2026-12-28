import { Component, computed, input } from '@angular/core';
import type { PackageStep } from './flow-model';

/** The words of a step's state, for screen readers. */
const STEP_WORDS: Readonly<Record<PackageStep['state'], string>> = {
  done: 'done',
  on: 'in progress',
  failed: 'sent back',
  todo: 'not yet',
};

/** "Steps: Code done, Checks sent back, PR not yet". */
export function stepsLabel(steps: readonly PackageStep[]): string {
  return `Steps: ${steps.map((s) => `${s.name} ${STEP_WORDS[s.state]}`).join(', ')}`;
}

/** A work package's steps (Code, Checks, PR) as short bars with their names; read out as one sentence. */
@Component({
  selector: 'ah-flow-steps',
  styleUrl: './flow-steps.scss',
  template: `
    <span class="pipe" role="img" [attr.aria-label]="label()">
      @for (step of steps(); track step.name) {
        <span
          class="pipe__step"
          [class]="'pipe__step--' + step.state"
          aria-hidden="true"
          >{{ step.name }}</span
        >
      }
    </span>
  `,
})
export class FlowSteps {
  readonly steps = input.required<readonly PackageStep[]>();

  protected readonly label = computed(() => stepsLabel(this.steps()));
}

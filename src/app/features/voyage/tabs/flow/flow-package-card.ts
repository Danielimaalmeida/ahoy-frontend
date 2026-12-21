import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatAiu } from '@domain/aiu';
import type { FlowPackage } from './flow-model';
import { FlowSteps, stepsLabel } from './flow-steps';

/** The badge class for a package's tone. */
export const PACKAGE_BADGE: Readonly<Record<FlowPackage['tone'], string>> = {
  neutral: 'ah-badge ah-badge--queued',
  active: 'ah-badge ah-badge--running',
  ok: 'ah-badge ah-badge--done',
  warn: 'ah-badge ah-badge--input',
  bad: 'ah-badge ah-badge--halted',
};

/** "WP1 · #41". */
export function packageRef(pkg: FlowPackage): string {
  return pkg.pr !== null ? `${pkg.id} · #${pkg.pr}` : pkg.id;
}

/**
 * One work package in the Flow graph, when implementation has two or more: its repository and pull request, its steps,
 * what it is doing and its spend. It opens the Work packages tab.
 */
@Component({
  selector: 'ah-flow-package-card',
  imports: [FlowSteps, RouterLink],
  styleUrl: './flow-package-card.scss',
  template: `
    @let p = pkg();
    <a
      class="pk"
      data-node
      [class.pk--live]="p.active"
      [class.pk--rework]="p.active && p.rework"
      [class.pk--wait]="!p.active && p.waitingOn.length > 0"
      [routerLink]="['/voyages', voyageKey(), 'packages']"
      [attr.aria-label]="label()"
    >
      <span class="pk__top"
        ><b>{{ p.repo }}</b
        ><span class="ah-mono">{{ ref() }}</span></span
      >
      <ah-flow-steps [steps]="p.steps" />
      @if (p.doing) {
        <span class="pk__doing">{{ p.doing }}</span>
      }
      <span class="pk__foot">
        <span [class]="badge()"
          ><span class="ah-badge__dot"></span>{{ p.label }}</span
        >
        @if (p.spentNanoAiu > 0) {
          <span class="ah-mono">{{ spent() }} AIU</span>
        }
      </span>
    </a>
  `,
})
export class FlowPackageCard {
  readonly pkg = input.required<FlowPackage>();
  readonly voyageKey = input.required<string>();

  protected readonly ref = computed(() => packageRef(this.pkg()));
  protected readonly badge = computed(() => PACKAGE_BADGE[this.pkg().tone]);
  protected readonly spent = computed(() => formatAiu(this.pkg().spentNanoAiu));
  /** What a screen reader says for the card. */
  protected readonly label = computed(() => {
    const p = this.pkg();
    const doing = p.doing === '' ? '' : ` ${p.doing}.`;
    return `${p.repo} ${this.ref()}: ${p.label}.${doing} ${stepsLabel(p.steps)}`;
  });
}

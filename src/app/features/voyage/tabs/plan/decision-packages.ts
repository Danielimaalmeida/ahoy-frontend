import { Component, input } from '@angular/core';
import type { StoryPackage } from '@core/api/story-state';
import { packageStatusView } from '../../context/work-packages';
import { reopenedDependencies } from './decision-view';
import type { PlanDecision } from './plan-decision';

/**
 * The work packages a delivery send-back reopens, under its reason: one tick each, all ticked to begin with, so a person
 * who changes nothing reopens every delivered package as before. Only the ticked ones get the reason and run again; the
 * others stay delivered, and one that depends on a ticked package says so, for the person to tick it too if it needs the
 * work again.
 */
@Component({
  selector: 'ah-decision-packages',
  styles: `
    :host {
      display: block;
    }
    fieldset {
      margin: 0;
      padding: 0;
      border: 0;
      display: grid;
      gap: 6px;
    }
    legend {
      padding: 0;
      margin-bottom: 4px;
      font-weight: 600;
    }
    .list {
      display: flex;
      flex-direction: column;
      border: 1px solid var(--line);
      border-radius: var(--radius-md);
    }
    label {
      display: flex;
      gap: 10px;
      align-items: flex-start;
      padding: 8px 12px;
      border-bottom: 1px solid var(--line-soft);
    }
    label:last-child {
      border-bottom: 0;
    }
    input {
      margin-top: 3px;
      accent-color: var(--accent);
    }
    .wp {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .wp__head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 6px;
    }
  `,
  template: `
    @let d = decision();
    @let chosen = d.chosenPackages();
    <fieldset>
      <legend>Work packages to reopen</legend>
      <span class="ah-hint"
        >The ticked packages get your reason and run again. The others stay as
        delivered.</span
      >
      <div class="list">
        @for (wp of d.reopenable(); track wp.id) {
          @let after = dependsOnChosen(wp);
          <label>
            <input
              type="checkbox"
              [checked]="chosen.has(wp.id)"
              [disabled]="d.busy()"
              [attr.aria-describedby]="
                after.length > 0 ? 'wp-after-' + wp.id : null
              "
              (change)="d.togglePackage(wp.id)"
            />
            <span class="wp">
              <span class="wp__head">
                <b class="ah-mono">{{ wp.id }}</b>
                <span>{{ wp.repo }}</span>
                <span class="ah-hint">{{ statusLabel(wp.status) }}</span>
              </span>
              @if (after.length > 0) {
                <span class="ah-hint" [id]="'wp-after-' + wp.id"
                  >Depends on {{ after.join(', ') }}, which you reopen. It stays
                  as delivered unless you tick it.</span
                >
              }
            </span>
          </label>
        }
      </div>
      @if (d.packagesHint(); as hint) {
        <p class="ah-hint" role="status">{{ hint }}</p>
      }
    </fieldset>
  `,
})
export class DecisionPackages {
  /** The decision the packages belong to; the send-back dialog shares it with the panel. */
  readonly decision = input.required<PlanDecision>();

  /** The plain word for a package's status, as the Work packages tab says it. */
  protected statusLabel(status: string): string {
    return packageStatusView(status).label;
  }

  /** The ticked packages `wp` depends on, when it is not ticked itself. */
  protected dependsOnChosen(wp: StoryPackage): readonly string[] {
    return reopenedDependencies(wp, this.decision().chosenPackages());
  }
}

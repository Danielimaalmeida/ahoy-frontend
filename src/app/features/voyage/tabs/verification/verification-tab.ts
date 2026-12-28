import { Component, computed, inject } from '@angular/core';
import { EmptyState } from '@ui/empty-state/empty-state';
import { Panel } from '@ui/panel/panel';
import { AcceptanceEvaluations } from '../../context/acceptance-evaluations';
import { VoyageContext } from '../../context/voyage-context';
import { EvaluationCard } from '../../header/evaluation-card';
import { PrComments } from '../../header/pr-comments';
import { PrCommentsPanel } from '../../header/pr-comments-panel';

/**
 * The Verification tab (`/voyages/:key/verification`): gathers acceptance evaluations and pull request comment rulings
 * in one dedicated full-width workspace instead of stacking them above the Plan tab.
 */
@Component({
  selector: 'ah-verification-tab',
  imports: [EmptyState, EvaluationCard, Panel, PrCommentsPanel],
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .verification__grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-3\\.5);
      align-items: start;
      min-width: 0;
    }
    .verification__grid--two {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .verification__col {
      min-width: 0;
    }
    .verification__grid--two .verification__col--pr {
      position: sticky;
      top: calc(var(--app-bar-height) + var(--space-3\\.5));
    }
    @media (max-width: 1080px) {
      .verification__grid--two {
        grid-template-columns: minmax(0, 1fr);
      }
      .verification__grid--two .verification__col--pr {
        position: static;
      }
    }
  `,
  template: `
    @if (hasContent()) {
      <div
        class="verification__grid"
        [class.verification__grid--two]="twoColumns()"
      >
        @if (hasPrComments()) {
          <div class="verification__col verification__col--pr">
            <ah-pr-comments-panel [defaultOpen]="true" />
          </div>
        }
        @if (hasEvaluation()) {
          <div class="verification__col">
            <ah-evaluation-card />
          </div>
        }
      </div>
    } @else {
      <ah-panel>
        <ah-empty-state heading="Nothing verified yet">
          Acceptance evaluations and pull request comment rulings appear here
          once a slot is evaluated or the voyage reaches the delivery gate.
        </ah-empty-state>
      </ah-panel>
    }
  `,
})
export class VerificationTab {
  private readonly context = inject(VoyageContext);
  private readonly evaluations = inject(AcceptanceEvaluations);
  private readonly comments = inject(PrComments);

  protected readonly hasEvaluation = computed(
    () => this.evaluations.latest() !== null
  );

  protected readonly hasPrComments = computed(() => {
    const story = this.context.story();
    if (story === null) return false;
    const atDelivery = this.context.gateKey() === 'delivery_accepted';
    const done = story.status === 'terminal' && story.phase === 'done';
    const rulings = this.comments.comments()?.rulings.length ?? 0;
    return atDelivery || done || rulings > 0;
  });

  protected readonly hasContent = computed(
    () => this.hasEvaluation() || this.hasPrComments()
  );

  protected readonly twoColumns = computed(
    () => this.hasEvaluation() && this.hasPrComments()
  );
}

import { Component, computed, inject } from '@angular/core';
import { EmptyState } from '@ui/empty-state/empty-state';
import { Panel } from '@ui/panel/panel';
import { VoyageContext } from '../../context/voyage-context';
import { KnowledgePanel } from '../../header/knowledge-panel';
import { isReviewable } from '../../header/knowledge-reviews';

/**
 * The Lessons & rules tab (`/voyages/:key/lessons`): shows the voyage's post-flight knowledge review (proposed lessons,
 * business rules, and content repository patch) at full reading width.
 */
@Component({
  selector: 'ah-lessons-tab',
  imports: [EmptyState, KnowledgePanel, Panel],
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
  `,
  template: `
    @if (reviewable()) {
      <ah-knowledge-panel />
    } @else {
      <ah-panel>
        <ah-empty-state heading="Lessons and rules are not ready yet">
          Knowledge reviews become available once the voyage is done or halted,
          so an agent can propose lessons and business rules for future voyages.
        </ah-empty-state>
      </ah-panel>
    }
  `,
})
export class LessonsTab {
  private readonly context = inject(VoyageContext);

  protected readonly reviewable = computed(() =>
    isReviewable(this.context.story())
  );
}

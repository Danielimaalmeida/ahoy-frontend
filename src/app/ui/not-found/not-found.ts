import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Button } from '@ui/button/button';
import { EmptyState } from '@ui/empty-state/empty-state';
import { PageHeader } from '@ui/page-header/page-header';
import { Panel } from '@ui/panel/panel';

/** The page for an address Ahoy has no page for: the page header and a way back to In progress. */
@Component({
  selector: 'ah-not-found',
  imports: [Button, EmptyState, PageHeader, Panel, RouterLink],
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-5);
    }
  `,
  template: `
    <ah-page-header
      heading="Not found"
      description="There is no page at this address."
    />
    <ah-panel>
      <ah-empty-state heading="This page doesn't exist" icon="anchor">
        The link may be old or mistyped.
        <a ahEmptyAction ahButton routerLink="/">Go to In progress</a>
      </ah-empty-state>
    </ah-panel>
  `,
})
export class NotFound {}

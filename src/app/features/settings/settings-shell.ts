import { Component, afterNextRender, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { SetupStore } from '@core/stores/setup-store';
import { setupProgressLabel, setupReady } from '@domain/setup';
import { Icon } from '@ui/icon/icon';
import { SettingsSummary, type SectionState } from './settings-summary';

/** One section of the side navigation. */
interface Section {
  readonly path: string;
  readonly label: string;
  readonly state: () => SectionState | null;
}

/** A labelled group of sections in the side navigation, set apart from the one above it by a line. */
interface SectionGroup {
  readonly label: string;
  readonly sections: readonly Section[];
}

/**
 * The frame of Team settings: the title, whether the person is an admin, and the sections in a side navigation with
 * each one's state ("2 servers", "On"). The section itself is the routed page. 0 AIU.
 */
@Component({
  selector: 'ah-settings-shell',
  imports: [Icon, RouterLink, RouterLinkActive, RouterOutlet],
  providers: [SettingsSummary],
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
    }
    .head__text {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .head h1 {
      margin: 0;
      font-size: 30px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }
    .head p {
      margin: 0;
      max-width: 680px;
    }
    .crumbs {
      font-size: 12px;
    }
    .admin {
      display: inline-flex;
      gap: 6px;
      align-items: center;
    }
    .frame {
      display: flex;
      flex-wrap: wrap;
      gap: 20px;
      align-items: flex-start;
    }
    .nav {
      flex: 0 0 196px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .nav__group {
      padding: 10px 10px 4px;
      margin-top: 6px;
      border-top: 1px solid var(--line);
      padding-top: 14px;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--ink-muted);
    }
    .nav__group:first-child {
      margin-top: 0;
      border-top: 0;
      padding-top: 10px;
    }
    .nav__item {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 34px;
      padding: 0 10px;
      border-radius: 8px;
      color: var(--ink-soft);
      font-weight: 600;
      text-decoration: none;
    }
    .nav__item:hover {
      background: var(--surface-hover);
      color: var(--ink);
    }
    .nav__item--current {
      background: var(--surface);
      color: var(--accent-text);
      box-shadow: var(--shadow-selected);
    }
    /* The state stays on one line; a long section name wraps instead ("Pull request comments"). */
    .nav__state {
      margin-left: auto;
      white-space: nowrap;
      font-size: 11.5px;
      font-weight: 500;
      color: var(--ink-muted);
    }
    .nav__state--off {
      color: var(--ink-disabled);
    }
    .nav__state--todo {
      color: var(--status-input-fg);
      font-weight: 600;
    }
    .section {
      flex: 1 1 640px;
      min-width: 0;
    }
  `,
  template: `
    <div class="head">
      <div class="head__text">
        <span class="crumbs ah-muted">Account › Team settings</span>
        <h1>Team settings</h1>
        <p class="ah-muted">
          What the team's integrations use. Anyone in Ahoy can read them; admins
          change them, and every change is recorded with who made it.
        </p>
      </div>
      @if (summary.admin()) {
        <span class="ah-tag ah-tag--accent admin"
          ><ah-icon name="check" [size]="12" />You can change these ·
          admin</span
        >
      }
    </div>

    <div class="frame">
      <nav class="nav" aria-label="Settings sections">
        <span class="nav__group">Start here</span>
        <a
          class="nav__item"
          routerLink="setup"
          routerLinkActive="nav__item--current"
          ariaCurrentWhenActive="page"
          >Setup
          @if (setupState(); as state) {
            <span class="nav__state" [class.nav__state--todo]="!state.ready">{{
              state.label
            }}</span>
          }
        </a>
        @for (g of groups; track g.label) {
          <span class="nav__group">{{ g.label }}</span>
          @for (s of g.sections; track s.path) {
            <a
              class="nav__item"
              [routerLink]="s.path"
              routerLinkActive="nav__item--current"
              ariaCurrentWhenActive="page"
              >{{ s.label }}
              @if (s.state(); as state) {
                <span class="nav__state" [class.nav__state--off]="state.off">{{
                  state.label
                }}</span>
              }
            </a>
          }
        }
        <span class="nav__group">You</span>
        <a
          class="nav__item"
          routerLink="copilot-token"
          routerLinkActive="nav__item--current"
          ariaCurrentWhenActive="page"
          >My Copilot token
          @if (copilotState(); as state) {
            <span class="nav__state" [class.nav__state--todo]="state.todo">{{
              state.label
            }}</span>
          }
        </a>
      </nav>
      <div class="section">
        <router-outlet />
      </div>
    </div>
  `,
})
export class SettingsShell {
  protected readonly summary = inject(SettingsSummary);
  private readonly setup = inject(SetupStore);
  /** "6 of 8" beside Setup, once the API has answered. */
  protected readonly setupState = computed(() => {
    const setup = this.setup.setup();
    return setup === null
      ? null
      : { label: setupProgressLabel(setup), ready: setupReady(setup) };
  });
  /** "Saved" beside My Copilot token, from Setup's last step; nothing for a sign-in without a qnumber. */
  protected readonly copilotState = computed(() => {
    const step = this.setup.setup()?.steps.find((s) => s.key === 'copilot');
    if (step === undefined) return null;
    if (step.state === 'done') return { label: 'Saved', todo: false };
    if (step.state === 'attention') return { label: 'Check', todo: true };
    return null;
  });
  /** The sections between Setup and My Copilot token, grouped by what they set up. */
  protected readonly groups: readonly SectionGroup[] = [
    {
      label: 'Connections',
      sections: [
        { path: 'jira', label: 'Jira', state: () => this.summary.jira() },
        {
          path: 'confluence',
          label: 'Confluence',
          state: () => this.summary.confluence(),
        },
        {
          path: 'sonar',
          label: 'SonarQube',
          state: () => this.summary.sonar(),
        },
        { path: 'figma', label: 'Figma', state: () => this.summary.figma() },
        { path: 'teams', label: 'Teams', state: () => this.summary.teams() },
      ],
    },
    {
      label: 'Delivery',
      sections: [
        {
          path: 'agents',
          label: 'Agents',
          state: () => this.summary.agents(),
        },
        {
          path: 'phases',
          label: 'Phases',
          state: () => this.summary.phases(),
        },
        {
          path: 'pr-comments',
          label: 'Pull request comments',
          state: () => this.summary.prComments(),
        },
        {
          path: 'branch-releases',
          label: 'Branch releases',
          state: () => this.summary.branchReleases(),
        },
      ],
    },
    {
      label: 'Testing',
      sections: [
        {
          path: 'environments',
          label: 'Environments',
          state: () => this.summary.environments(),
        },
        {
          path: 'test-files',
          label: 'Test files',
          state: () => this.summary.testFiles(),
        },
        {
          path: 'defects',
          label: 'Defects',
          state: () => this.summary.defects(),
        },
      ],
    },
    {
      label: 'Team',
      sections: [
        {
          path: 'people',
          label: 'People',
          state: () => this.summary.people(),
        },
        {
          path: 'meetings',
          label: 'Meetings',
          state: () => this.summary.meetings(),
        },
        {
          path: 'product',
          label: 'Product',
          state: () => this.summary.product(),
        },
      ],
    },
  ];

  constructor() {
    // After the first render, which creates the routed section, so it has claimed the settings it reads itself.
    afterNextRender(() => {
      void this.summary.load();
    });
  }
}

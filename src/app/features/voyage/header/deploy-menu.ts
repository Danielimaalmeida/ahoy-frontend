import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import type { SlotTarget } from '@core/api/types';
import {
  holdsSlot,
  standingChoosable,
  standingText,
} from '@domain/slot-deploys';
import { Button } from '@ui/button/button';
import { clickedOutside, menuKey } from '@ui/menu/menu-keys';
import { BranchReleases } from '../context/branch-releases';
import { SlotDeploys } from '../context/slot-deploys';
import { VoyageContext } from '../context/voyage-context';
import type { SlotDeployRepository } from '../dialogs/slot-deploy-dialog';
import { VoyageDialogs } from '../dialogs/voyage-dialogs';

/** What Any free slot says: the slot it takes, or why none is free. */
function anyFreeHint(
  next: SlotTarget | undefined,
  reason: string | null
): string {
  if (next === undefined) return reason ?? 'No slot is free';
  if (next.standing.kind === 'this_story')
    return `Deploys again to ${next.slotKey}, this story's slot`;
  return `Ahoy picks one: ${next.slotKey} is next`;
}

/** One entry of the Deploy menu. */
interface DeployEntry {
  /** `any`, a slot environment's id, or `test`. */
  readonly id: string;
  readonly label: string;
  readonly hint: string;
  readonly disabled: boolean;
}

/**
 * Deploy, in the voyage header (`ahoy-hosted` design §4 "Deploys"): one menu for every environment the story's pull
 * request branches can go to. **Any free slot** first (the story's own slot when it holds one, else the first free
 * one; disabled with the reason when none is), then each slot with how it stands (free, the story's own, or who holds
 * it and until when: that one cannot be chosen), then **TEST**, which opens the branch releases' confirmation ("it
 * changes TEST for everyone"). While the story's own lease deploys, no slot can be chosen (the API refuses it). An
 * entry that cannot be chosen is `aria-disabled`, so the keyboard still reaches it and reads its reason. The count is
 * the story's active deploys: the slot it holds and its releases still queued. Shown while a repository of the story has an open pull request or the story holds a slot, never on a
 * cancelled voyage. 0 AIU.
 */
@Component({
  selector: 'ah-deploy-menu',
  host: { '(document:click)': 'closeOutside($event)' },
  imports: [Button],
  styles: `
    :host {
      position: relative;
      display: inline-block;
    }
    .deploy__count {
      display: inline-grid;
      place-items: center;
      min-width: 22px;
      height: 22px;
      padding: 0 6px;
      border-radius: var(--radius-pill);
      background: var(--status-done-bg);
      color: var(--status-done-fg);
      font-size: 13px;
      font-weight: 600;
    }
    .deploy__chevron {
      width: 14px;
      height: 14px;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .deploy__menu {
      position: absolute;
      right: 0;
      top: calc(100% + 4px);
      z-index: 5;
      width: min(360px, calc(100vw - 32px));
      display: flex;
      flex-direction: column;
      padding: var(--space-1);
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-toast);
    }
    .deploy__group {
      margin: var(--space-2) var(--space-2) var(--space-1);
      font-size: 12px;
      font-weight: 600;
      color: var(--ink-muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .deploy__note {
      margin: 0 var(--space-2) var(--space-1);
    }
    .deploy__menu button {
      justify-content: flex-start;
      width: 100%;
      height: auto;
      padding-block: var(--space-1);
      text-align: left;
    }
    .deploy__entry {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .deploy__entry-hint {
      font-weight: 400;
      overflow-wrap: anywhere;
      white-space: normal;
    }
  `,
  template: `
    @if (visible()) {
      <button
        type="button"
        ahButton
        aria-haspopup="menu"
        aria-controls="voyage-deploy"
        [attr.aria-expanded]="open()"
        [attr.aria-label]="label()"
        [attr.aria-disabled]="pending() ? 'true' : null"
        (click)="toggle()"
        (keydown.arrowdown)="openOnFirst($event)"
      >
        Deploy
        @if (count() > 0) {
          <span class="deploy__count" aria-hidden="true">{{ count() }}</span>
        }
        <svg
          class="deploy__chevron"
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      @if (open()) {
        <div
          class="deploy__menu"
          role="menu"
          id="voyage-deploy"
          aria-label="Deploy to"
        >
          @if (slots().length > 0) {
            <div role="group" aria-labelledby="voyage-deploy-slots">
              <p class="deploy__group" id="voyage-deploy-slots">
                Temporary slot
              </p>
              @if (slotNote(); as note) {
                <p class="deploy__note ah-hint">{{ note }}</p>
              }
              @for (entry of slotEntries(); track entry.id) {
                <button
                  type="button"
                  role="menuitem"
                  ahButton="ghost"
                  [attr.aria-disabled]="entry.disabled ? 'true' : null"
                  [attr.aria-label]="entry.label + ', ' + entry.hint"
                  (click)="choose(entry)"
                  (keydown)="menuKey($event)"
                >
                  <span class="deploy__entry">
                    <span>{{ entry.label }}</span>
                    <span class="deploy__entry-hint ah-hint">{{
                      entry.hint
                    }}</span>
                  </span>
                </button>
              }
            </div>
          }
          <div role="group" aria-labelledby="voyage-deploy-shared">
            <p class="deploy__group" id="voyage-deploy-shared">
              Shared environment
            </p>
            @if (testEntry(); as test) {
              <button
                type="button"
                role="menuitem"
                ahButton="ghost"
                [attr.aria-disabled]="test.disabled ? 'true' : null"
                [attr.aria-label]="test.label + ', ' + test.hint"
                (click)="choose(test)"
                (keydown)="menuKey($event)"
              >
                <span class="deploy__entry">
                  <span>{{ test.label }}</span>
                  <span class="deploy__entry-hint ah-hint">{{
                    test.hint
                  }}</span>
                </span>
              </button>
            }
          </div>
        </div>
      }
    }
  `,
})
export class DeployMenu {
  private readonly context = inject(VoyageContext);
  private readonly releases = inject(BranchReleases);
  private readonly deploys = inject(SlotDeploys);
  private readonly dialogs = inject(VoyageDialogs);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly open = signal(false);
  protected readonly pending = computed(
    () => this.releases.pending() || this.deploys.pending()
  );

  /** The repositories with an open pull request, once each, in plan order. */
  private readonly repositories = computed((): SlotDeployRepository[] => {
    const seen = new Set<string>();
    const found: SlotDeployRepository[] = [];
    for (const t of this.releases.releases()?.targets ?? []) {
      if (seen.has(t.repo)) continue;
      seen.add(t.repo);
      found.push({
        repo: t.repo,
        branch: t.branch,
        prNumber: t.prNumber,
        prUrl: t.prUrl,
      });
    }
    return found;
  });

  protected readonly slots = computed(
    (): readonly SlotTarget[] => this.deploys.targets()?.slots ?? []
  );
  /**
   * The story's own lease while it deploys: the API refuses any other deploy to a slot until it is ready or released
   * (`409 invalid_state`), so the slots wait for it.
   */
  private readonly deploying = computed(() => {
    const lease = this.deploys.lease();
    return lease?.state === 'deploying' ? lease : null;
  });

  /** Why no slot can be chosen now: slots are not set up, or the story's own lease is still deploying. */
  protected readonly slotNote = computed((): string | null => {
    const unavailable = this.deploys.targets()?.unavailable ?? null;
    if (unavailable !== null) return unavailable;
    const deploying = this.deploying();
    return deploying === null
      ? null
      : `${deploying.slotKey} is still deploying. Deploy again once it is ready, or release it from its card.`;
  });

  protected readonly visible = computed(() => {
    if (this.context.story()?.status === 'cancelled') return false;
    return this.repositories().length > 0 || this.deploys.lease() !== null;
  });

  /** The story's active deploys: the slot it holds, and its releases to TEST still queued. */
  protected readonly count = computed(() => {
    const lease = this.deploys.lease();
    const holding = lease !== null && holdsSlot(lease.state) ? 1 : 0;
    const queued = (this.releases.releases()?.releases ?? []).filter(
      (r) => r.status === 'queued'
    ).length;
    return holding + queued;
  });

  protected readonly label = computed(() => {
    const count = this.count();
    if (count === 0) return 'Deploy';
    return count === 1
      ? 'Deploy: 1 active deploy'
      : `Deploy: ${count} active deploys`;
  });

  protected readonly slotEntries = computed((): DeployEntry[] => {
    const targets = this.deploys.targets();
    if (targets === null) return [];
    const blocked = this.slotNote() !== null;
    const next = targets.slots.find((s) => s.environmentId === targets.anyFree);
    return [
      {
        id: 'any',
        label: 'Any free slot',
        hint: anyFreeHint(next, targets.anyFreeReason),
        disabled: blocked || next === undefined,
      },
      ...targets.slots.map((s) => ({
        id: s.environmentId,
        label: s.name === s.slotKey ? s.slotKey : `${s.name} (${s.slotKey})`,
        hint: standingText(s.standing),
        disabled: blocked || !standingChoosable(s.standing),
      })),
    ];
  });

  protected readonly testEntry = computed((): DeployEntry => {
    const releasable = this.releases.all().releasable.length;
    const repos =
      releasable === 1 ? '1 repository' : `${releasable} repositories`;
    return {
      id: 'test',
      label: 'TEST',
      hint:
        releasable === 0
          ? 'No repository has a release workflow in Team settings › Branch releases'
          : `Replaces what TEST runs for everyone · ${repos}`,
      disabled: releasable === 0,
    };
  });

  protected toggle(): void {
    if (this.pending()) return;
    if (this.open()) this.close(false);
    else this.show();
  }

  /** ArrowDown on Deploy opens the menu on its first item. */
  protected openOnFirst(event: Event): void {
    event.preventDefault();
    if (!this.pending()) this.show();
  }

  /** Opens the entry's confirmation; an entry that cannot be chosen keeps the menu open, its reason beside it. */
  protected choose(entry: DeployEntry): void {
    if (entry.disabled) return;
    this.close(true);
    if (entry.id === 'test') this.openTest();
    else this.openSlot(entry.id);
  }

  /** The menu's keys: arrows and Home/End move between items, Escape closes it back to Deploy, Tab closes it. */
  protected menuKey(event: KeyboardEvent): void {
    menuKey(event, this.items(), (refocus) => this.close(refocus));
  }

  /** Closes the menu on a click anywhere outside it. */
  protected closeOutside(event: Event): void {
    if (this.open() && clickedOutside(event, this.host.nativeElement))
      this.close(false);
  }

  private openTest(): void {
    const all = this.releases.all();
    if (all.releasable.length === 0) return;
    this.dialogs.branchReleaseAll({
      releases: this.releases,
      releasable: all.releasable,
      withoutWorkflow: all.withoutWorkflow,
      dispatchable: this.releases.releases()?.dispatchable === true,
    });
  }

  private openSlot(id: string): void {
    const targets = this.deploys.targets();
    const key = this.context.key();
    if (targets === null || key === null) return;
    const slot = targets.slots.find(
      (s) => s.environmentId === (id === 'any' ? targets.anyFree : id)
    );
    if (slot === undefined) return;
    this.dialogs.slotDeploy({
      deploys: this.deploys,
      storyKey: key,
      target: id,
      slotKey: slot.slotKey,
      own: slot.standing.kind === 'this_story',
      repositories: this.repositories(),
      dispatchable: targets.dispatchable,
    });
  }

  private show(): void {
    this.open.set(true);
    // Another voyage may have taken or freed a slot since this one last read.
    void this.deploys.load();
    afterNextRender(() => this.items()[0]?.focus(), {
      injector: this.injector,
    });
  }

  private close(refocus: boolean): void {
    this.open.set(false);
    if (refocus)
      this.host.nativeElement
        .querySelector<HTMLButtonElement>(':scope > button')
        ?.focus();
  }

  private items(): HTMLButtonElement[] {
    return [
      ...this.host.nativeElement.querySelectorAll<HTMLButtonElement>(
        '.deploy__menu [role="menuitem"]'
      ),
    ];
  }
}

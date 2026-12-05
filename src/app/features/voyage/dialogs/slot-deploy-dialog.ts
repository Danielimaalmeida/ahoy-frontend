import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, computed, inject } from '@angular/core';
import type { SlotLease } from '@core/api/types';
import { Banner } from '@ui/banner/banner';
import { DialogShell } from '@ui/dialog/dialog';
import { ToastService } from '@ui/toast/toast';
import type { SlotDeploys } from '../context/slot-deploys';
import { CommandState } from './dialog-support';

/** A repository the deploy sends, by its branch. */
export interface SlotDeployRepository {
  readonly repo: string;
  readonly branch: string;
  readonly prNumber: number;
  readonly prUrl: string;
}

/** What "Deploy PROJ-123 to slot-1?" is opened with. */
export interface SlotDeployDialogData {
  readonly deploys: SlotDeploys;
  readonly storyKey: string;
  /** `any`, or the slot environment's id. */
  readonly target: string;
  /** The slot's key, or the one Any free slot takes. */
  readonly slotKey: string;
  /** Whether the story holds this slot already: the deploy replaces its lease. */
  readonly own: boolean;
  readonly repositories: readonly SlotDeployRepository[];
  /** Whether the deployment's reconciler starts workflows; where it does not, the lease stays queued. */
  readonly dispatchable: boolean;
}

/**
 * "Deploy PROJ-123 to slot-1?": leases the slot to the story and deploys its open pull request branches there, by
 * name; every other service runs `main`. The slot is the story's alone until the lease ends. Choosing the story's own
 * slot again deploys its latest commits under a new lease. Spends no AIU.
 */
@Component({
  selector: 'ah-slot-deploy-dialog',
  imports: [Banner, DialogShell],
  styles: `
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    li {
      overflow-wrap: anywhere;
    }
    .repo {
      font-weight: 600;
    }
    .rest {
      margin: 12px 0 0;
    }
  `,
  template: `
    <ah-dialog
      icon="sail"
      [heading]="heading"
      confirmLabel="Deploy"
      busyLabel="Asking for the deploy…"
      [busy]="busy()"
      [error]="error()"
      (confirm)="submit()"
    >
      <span ahDialogLead>{{ lead }}</span>
      @if (!dispatchable) {
        <ah-banner
          ahDialogCost
          variant="notice"
          heading="This deployment cannot start workflows"
          announce="status"
          >The lease is recorded, but its reconciler reads no real GitHub, so it
          stays queued.</ah-banner
        >
      }
      <ul aria-label="Branches to deploy">
        @for (r of repositories; track r.repo) {
          <li>
            <span class="repo">{{ r.repo }}</span> ·
            <span class="ah-mono">{{ r.branch }}</span> ·
            <a [href]="r.prUrl" target="_blank" rel="noopener"
              >#{{ r.prNumber }}</a
            >
          </li>
        }
      </ul>
      <p class="rest ah-hint">Every other service runs main.</p>
    </ah-dialog>
  `,
})
export class SlotDeployDialog {
  private readonly data = inject<SlotDeployDialogData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<SlotLease>>(DialogRef);
  private readonly toasts = inject(ToastService);
  private readonly command = new CommandState<SlotLease>();

  protected readonly repositories = this.data.repositories;
  protected readonly dispatchable = this.data.dispatchable;
  protected readonly heading = `Deploy ${this.data.storyKey} to ${this.data.slotKey}?`;
  protected readonly lead = this.data.own
    ? `Deploys the latest commits of these branches to ${this.data.slotKey} again, under a new lease. The slot stays yours until the lease ends.`
    : `Leases ${this.data.slotKey} to ${this.data.storyKey} and deploys these branches there. Nobody else can deploy to it until the lease ends or you release it.`;
  protected readonly busy = computed(() => this.data.deploys.pending());
  protected readonly error = this.command.error;

  protected async submit(): Promise<void> {
    const lease = this.command.settle(
      await this.data.deploys.request(this.data.target)
    );
    if (lease === null) return;
    this.toasts.show(`Deploy to ${lease.slotKey} queued.`);
    this.ref.close(lease);
  }
}

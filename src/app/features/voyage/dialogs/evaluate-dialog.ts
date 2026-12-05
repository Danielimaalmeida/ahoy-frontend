import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, computed, inject, signal } from '@angular/core';
import { ApiClient } from '@core/api/api-client';
import {
  hasProblemCode,
  isInvalidState,
  isNotFound,
  type ApiError,
} from '@core/api/api-error';
import type { StoryEvaluation } from '@core/api/types';
import {
  commandErrorView,
  techLine,
  type CommandErrorView,
} from '@core/commands/command-error';
import type { CommandOutcome } from '@core/commands/command-runner';
import { Banner } from '@ui/banner/banner';
import { formatCap } from '@ui/budget-meter/budget-meter';
import { DialogShell } from '@ui/dialog/dialog';
import { ToastService } from '@ui/toast/toast';
import type { AcceptanceEvaluations } from '../context/acceptance-evaluations';

/** The phase an evaluation runs as (`ahoy-hosted`'s `ACCEPTANCE_PHASE`): its AIU cap is in Team settings › Phases. */
const ACCEPTANCE_PHASE = 'acceptance';

/** What "Evaluate PROJ-123 in slot-1?" is opened with. */
export interface EvaluateDialogData {
  readonly evaluations: AcceptanceEvaluations;
  readonly storyKey: string;
  readonly leaseId: string;
  readonly slotKey: string;
}

/** The API's own words for a refusal, when it sent them; otherwise `fallback`. */
function detailOr(error: ApiError, fallback: string): string {
  return error.kind === 'problem' && error.detail?.trim()
    ? error.detail.trim()
    : fallback;
}

/**
 * What the dialog says when the evaluation was not queued. A refusal about the lease or the story (the lease is no
 * longer ready, the plan has no criteria, one is in progress, the slot's environment was removed, evaluation is not set
 * up in this deployment) gets the API's own words; anything else reads as any command's error.
 */
export function evaluateErrorView(
  outcome: CommandOutcome<unknown>,
  key: string
): CommandErrorView | null {
  if (outcome.kind !== 'other') return commandErrorView(outcome);
  const error = outcome.error;
  const tech = techLine(error);
  if (hasProblemCode(error, 'unavailable'))
    return {
      variant: 'error',
      heading: "Ahoy can't evaluate stories here yet",
      text: detailOr(error, 'This deployment has no acceptance phase.'),
      tech,
    };
  if (isInvalidState(error))
    return {
      variant: 'notice',
      heading: `Ahoy can't evaluate ${key} now`,
      text: detailOr(
        error,
        'The lease is no longer ready, the plan has no acceptance criteria, or an evaluation is in progress.'
      ),
      tech,
    };
  if (isNotFound(error))
    return {
      variant: 'notice',
      heading: 'The lease or the story is no longer there',
      text: detailOr(error, 'Deploy again from the menu to evaluate.'),
      tech,
    };
  return commandErrorView(outcome);
}

/**
 * "Evaluate PROJ-123 in slot-1?": queues one run that opens the slot in a browser, signs in to its environment, tries
 * each acceptance criterion of the plan and says for each whether it passed, failed or could not be tested
 * (`evaluateSlotLease`). It spends AIU on the person's own Copilot token, up to the Acceptance evaluation cap of Team
 * settings › Phases, so the dialog says so before it is sent. It writes nothing to Jira or the pull requests, and
 * ending the lease stops it. Closes with the evaluation, queued.
 */
@Component({
  selector: 'ah-evaluate-dialog',
  imports: [Banner, DialogShell],
  template: `
    <ah-dialog
      icon="compass"
      [heading]="heading"
      [confirmLabel]="
        capText() === null
          ? 'Evaluate'
          : 'Evaluate · up to ' + capText() + ' AIU'
      "
      busyLabel="Queuing…"
      [busy]="busy()"
      [error]="error()"
      (confirm)="submit()"
    >
      <span ahDialogLead
        >Ahoy opens {{ slotKey }} in a browser, signs in, tries each acceptance
        criterion of the plan and says for each whether it passed, failed or
        could not be tested, with what it did and saw. It writes nothing to Jira
        or the pull requests. Releasing the slot, or its lease ending, stops
        it.</span
      >
      <ah-banner ahDialogCost variant="cost" [heading]="costHeading()"
        >It runs on your Copilot token and is charged to you. The cap is the
        Acceptance evaluation one of Team settings › Phases.</ah-banner
      >
    </ah-dialog>
  `,
})
export class EvaluateDialog {
  private readonly data = inject<EvaluateDialogData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<StoryEvaluation>>(DialogRef);
  private readonly api = inject(ApiClient);
  private readonly toasts = inject(ToastService);
  private readonly last = signal<CommandOutcome<StoryEvaluation> | null>(null);
  /** The AIU cap of one evaluation, in nano-AIU; null while it is read, or when the phases could not be read or set none. */
  private readonly capNanoAiu = signal<number | null>(null);

  protected readonly slotKey = this.data.slotKey;
  protected readonly heading = `Evaluate ${this.data.storyKey} in ${this.data.slotKey}?`;
  /** The cap of one evaluation as text ("5"), or null while it is unknown. */
  protected readonly capText = computed(() => {
    const cap = this.capNanoAiu();
    return cap === null ? null : formatCap(cap, 9);
  });
  protected readonly costHeading = computed(() => {
    const cap = this.capText();
    return cap === null
      ? 'This spends AIU, up to the cap of one evaluation'
      : `This may spend up to ${cap} AIU`;
  });
  protected readonly busy = computed(() => this.data.evaluations.pending());
  protected readonly error = computed(() => {
    const last = this.last();
    return last === null ? null : evaluateErrorView(last, this.data.storyKey);
  });

  constructor() {
    void this.readCap();
  }

  /** Reads the cap of one evaluation, which may stay unknown: the API holds the run to it either way. */
  private async readCap(): Promise<void> {
    const phases = await this.api.getPhaseSettings();
    if (!phases.ok) return;
    this.capNanoAiu.set(
      phases.value.phases.find((p) => p.phase === ACCEPTANCE_PHASE)?.runsOn
        .budgetNanoAiu ?? null
    );
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    const outcome = await this.data.evaluations.evaluate(this.data.leaseId);
    if (outcome.kind === 'skipped') return;
    this.last.set(outcome);
    if (outcome.kind !== 'ok') return;
    this.toasts.show(
      `Evaluating ${this.data.storyKey} in ${this.data.slotKey}. The results show here when the run ends.`
    );
    this.ref.close(outcome.value);
  }
}

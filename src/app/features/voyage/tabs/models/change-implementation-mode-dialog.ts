import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import type { Story } from '@core/api/types';
import {
  IMPLEMENTATION_MODE_CHOICES,
  IMPLEMENTATION_MODE_PHRASES,
  IMPLEMENTATION_SESSION_FALLBACKS,
  implementationModeOf,
  type ImplementationMode,
} from '@domain/implementation-mode';
import { ChoiceCardGroup } from '@ui/choice-card/choice-card';
import { DialogShell } from '@ui/dialog/dialog';
import { Field, FieldControl } from '@ui/field/field';
import { maxTrimmed } from '@ui/field/text-validators';
import { ToastService } from '@ui/toast/toast';
import {
  CommandState,
  REASON_MAX,
  REASON_MESSAGES,
  type VoyageDialogData,
} from '../../dialogs/dialog-support';

/**
 * "Implementation" (Models tab, `ahoy-hosted` D27): how the voyage is implemented, one run per work package or one
 * session for all of them, with an optional reason. Nothing is sent while the choice is the one the voyage has. A change
 * applies from the next implementation dispatch: a run under way keeps what it started with. On a conflict the dialog
 * stays open with the banner and the choice as it was.
 */
@Component({
  selector: 'ah-change-implementation-mode-dialog',
  imports: [
    ChoiceCardGroup,
    DialogShell,
    Field,
    FieldControl,
    ReactiveFormsModule,
  ],
  styles: `
    .implementation__form {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }
    .implementation__note {
      margin: 0;
    }
  `,
  template: `
    <ah-dialog
      heading="Implementation"
      icon="wheel"
      confirmLabel="Save implementation"
      busyLabel="Saving…"
      [busy]="busy()"
      [confirmDisabled]="!canSave()"
      [error]="error()"
      (confirm)="submit()"
    >
      <span ahDialogLead class="ah-hint"
        >How {{ key() }} is implemented. It applies from the next implementation
        run; a run under way keeps what it started with.</span
      >
      <form
        class="implementation__form"
        [formGroup]="form"
        (ngSubmit)="submit()"
      >
        <ah-choice-card-group
          label="Implementation"
          [options]="choices"
          formControlName="mode"
        />
        <ah-field
          label="Reason"
          optional
          [errorMessages]="reasonMessages"
          [errorText]="reasonServerError()"
        >
          <textarea ahInput rows="2" formControlName="reason"></textarea>
        </ah-field>
      </form>
      <p class="ah-hint implementation__note">
        A session needs its repositories set up for it (the session workflow,
        the caller's session job and the team's GitHub App); without that, the
        voyage runs one package at a time and its log says why.
        {{ fallbacks }}
      </p>
    </ah-dialog>
  `,
})
export class ChangeImplementationModeDialog {
  private readonly data = inject<VoyageDialogData>(DIALOG_DATA);
  private readonly context = this.data.context;
  private readonly ref = inject<DialogRef<Story>>(DialogRef);
  private readonly toasts = inject(ToastService);
  protected readonly fallbacks = IMPLEMENTATION_SESSION_FALLBACKS;
  private readonly command = new CommandState<Story>();

  /** What the voyage has now: the choice starts there. */
  private readonly current: ImplementationMode = implementationModeOf(
    this.context.story() ?? {}
  );

  protected readonly form = new FormGroup({
    mode: new FormControl<ImplementationMode>(this.current, {
      nonNullable: true,
    }),
    reason: new FormControl('', {
      nonNullable: true,
      validators: [maxTrimmed(REASON_MAX)],
    }),
  });
  protected readonly reasonMessages = REASON_MESSAGES;
  protected readonly choices = IMPLEMENTATION_MODE_CHOICES;
  protected readonly key = computed(() => this.context.key() ?? '');
  protected readonly busy = this.context.commands.pending;
  protected readonly error = this.command.error;
  protected readonly reasonServerError = computed(() =>
    this.command.fieldError('reason')
  );

  private readonly edited = toSignal(this.form.valueChanges, {
    initialValue: undefined,
  });
  protected readonly canSave = computed(() => {
    this.edited();
    const { mode, reason } = this.form.getRawValue();
    return mode !== this.current && reason.trim().length <= REASON_MAX;
  });

  protected async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (!this.canSave() || this.form.invalid) return;
    const { mode, reason } = this.form.getRawValue();
    const story = this.command.settle(
      await this.context.setImplementationMode(mode, reason.trim())
    );
    if (story === null) return;
    this.toasts.show(
      `Implementation is now ${IMPLEMENTATION_MODE_PHRASES[mode]}. Applies from the next implementation run.`
    );
    this.ref.close(story);
  }
}

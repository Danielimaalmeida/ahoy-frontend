import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { map } from 'rxjs';
import type {
  EnvironmentDeployKind,
  EnvironmentDeployRequest,
  EnvironmentRow,
} from '@core/api/types';
import {
  MAX_CHECK_URLS,
  isSlotKey,
  mapText,
  readCheckUrls,
} from '@domain/slot-deploys';
import { DialogShell } from '@ui/dialog/dialog';
import { Field, FieldControl } from '@ui/field/field';
import { ToastService } from '@ui/toast/toast';
import { DialogSend } from './dialog-send';
import type { EnvironmentsSettingsStore } from './environments-settings-store';

/** What the dialog is opened with: the page's store, the hosts Team settings › Defects allows, and the environment. */
export interface EnvironmentDeployDialogData {
  readonly store: EnvironmentsSettingsStore;
  readonly allowedHosts: readonly string[];
  readonly environment: EnvironmentRow;
}

/**
 * How an environment receives a deploy (`ahoy-hosted` design §5, Environments): not at all, or as a **slot** of the
 * pool, leased to one story at a time. A slot has its key (sent as the deploy workflow's slot input, such as `slot-2`)
 * and a check URL per repository, read without signing in: each must show the lease id and the commit the slot runs.
 * Each check URL must be on the hosts Team settings › Defects allows; the API checks it again, and refuses a change
 * while the slot is leased. Closes with true once saved.
 */
@Component({
  selector: 'ah-environment-deploy-dialog',
  imports: [DialogShell, Field, FieldControl, ReactiveFormsModule],
  template: `
    <ah-dialog
      icon="sail"
      [heading]="'Deploy to ' + environment.name"
      subtitle="Whether stories can deploy their branches here"
      confirmLabel="Save"
      busyLabel="Saving…"
      [busy]="send.busy()"
      [confirmDisabled]="problem() !== ''"
      [error]="send.error()"
      (confirm)="submit()"
    >
      <form [formGroup]="form" (submit)="$event.preventDefault(); submit()">
        <ah-field
          label="Deploy"
          hint="A slot is leased to one story at a time from the Deploy menu, and its deploy workflow is the Slots block's."
        >
          <select ahInput formControlName="kind">
            <option value="none">None: not in the Deploy menu</option>
            <option value="slot">Slot: leased to one story at a time</option>
          </select>
        </ah-field>
        @if (value().kind === 'slot') {
          <ah-field
            label="Slot key"
            required
            hint="Sent as the workflow's slot input, such as slot-2."
            [errorText]="keyProblem()"
          >
            <input
              ahInput
              mono
              formControlName="slotKey"
              autocomplete="off"
              spellcheck="false"
              maxlength="63"
            />
          </ah-field>
          <ah-field
            label="Check URLs"
            required
            [hint]="checkHint"
            [errorText]="urlsProblem()"
          >
            <textarea
              ahInput
              mono
              rows="3"
              formControlName="checkUrls"
              spellcheck="false"
            ></textarea>
          </ah-field>
        }
      </form>
    </ah-dialog>
  `,
})
export class EnvironmentDeployDialog {
  private readonly data = inject<EnvironmentDeployDialogData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<boolean>>(DialogRef);

  protected readonly send = new DialogSend(this.ref, inject(ToastService));
  protected readonly environment = this.data.environment;
  private readonly saved = this.environment.deploy;
  protected readonly checkHint = `One repository-key=https://… per line, at most ${MAX_CHECK_URLS}, read without signing in: each must show the lease id and the commit it runs.${
    this.data.allowedHosts.length === 0
      ? ''
      : ` Team settings › Defects allows: ${this.data.allowedHosts.join(', ')}.`
  }`;

  protected readonly form = new FormGroup({
    kind: new FormControl<EnvironmentDeployKind>(this.saved.kind, {
      nonNullable: true,
    }),
    slotKey: new FormControl(
      this.saved.kind === 'slot' ? this.saved.slotKey : this.environment.name,
      { nonNullable: true }
    ),
    checkUrls: new FormControl(
      this.saved.kind === 'slot' ? mapText(this.saved.checkUrls) : '',
      { nonNullable: true }
    ),
  });
  protected readonly value = toSignal(
    this.form.valueChanges.pipe(map(() => this.form.getRawValue())),
    { initialValue: this.form.getRawValue() }
  );

  protected readonly keyProblem = computed(() =>
    isSlotKey(this.value().slotKey.trim())
      ? ''
      : "Letters, digits, '.', '-' or '_', at most 63, such as slot-2."
  );
  private readonly urls = computed(() => readCheckUrls(this.value().checkUrls));
  protected readonly urlsProblem = computed(() => {
    const read = this.urls();
    if (!read.ok) return read.error;
    return Object.keys(read.map).length === 0
      ? 'A slot needs at least one check URL.'
      : '';
  });
  /** Why the form cannot be saved yet, or "". */
  protected readonly problem = computed(() => {
    if (this.value().kind === 'none') return '';
    return this.keyProblem() || this.urlsProblem();
  });

  protected async submit(): Promise<void> {
    if (this.problem() !== '') return;
    const body = this.body();
    if (body === null) return;
    await this.send.run(
      () => this.data.store.setDeploy(this.environment.id, body),
      body.kind === 'slot'
        ? `${this.environment.name} is slot ${body.slotKey ?? ''}.`
        : `${this.environment.name} is no longer in the Deploy menu.`
    );
  }

  private body(): EnvironmentDeployRequest | null {
    const version = this.environment.version;
    if (this.value().kind === 'none') return { version, kind: 'none' };
    const urls = this.urls();
    if (!urls.ok) return null;
    return {
      version,
      kind: 'slot',
      slotKey: this.value().slotKey.trim(),
      checkUrls: urls.map,
    };
  }
}

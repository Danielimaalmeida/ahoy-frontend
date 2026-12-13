import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, inject } from '@angular/core';
import {
  FormControl,
  ReactiveFormsModule,
  type ValidatorFn,
} from '@angular/forms';
import type { JiraSettings } from '@core/api/types';
import {
  MAX_READY_STATUSES,
  readyStatusesFromLines,
} from '@domain/jira-settings';
import { DialogShell } from '@ui/dialog/dialog';
import { Field, FieldControl } from '@ui/field/field';
import { ToastService } from '@ui/toast/toast';
import { DialogSend } from './dialog-send';
import type { JiraSettingsStore } from './jira-settings-store';

/** What the ready statuses dialog is opened with: the page's store and Jira as set. */
export interface JiraReadyData {
  readonly store: JiraSettingsStore;
  readonly jira: JiraSettings;
}

/** Refuses the lines the API would refuse, with the reason as the error text. */
const readyLines: ValidatorFn = (control) => {
  if (typeof control.value !== 'string') return null;
  const read = readyStatusesFromLines(control.value);
  return 'problem' in read ? { ready: read.problem } : null;
};

/** Whether two lists name the same statuses in the same order. */
function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((name, i) => name === b[i]);
}

/**
 * Sets the Jira statuses that mean a story is ready to start, one per line. The In progress page lists the stories of
 * the backlog in these statuses in its first column. Empty means the column asks for them.
 */
@Component({
  selector: 'ah-jira-ready-dialog',
  imports: [DialogShell, Field, FieldControl, ReactiveFormsModule],
  template: `
    <ah-dialog
      icon="compass"
      heading="Ready to start"
      subtitle="The In progress page lists backlog stories in these Jira statuses"
      confirmLabel="Save"
      busyLabel="Saving…"
      [busy]="send.busy()"
      [confirmDisabled]="statuses.invalid"
      [error]="send.error()"
      (confirm)="submit()"
    >
      <form (submit)="$event.preventDefault(); submit()">
        <ah-field label="Statuses" optional [hint]="hint">
          <textarea
            ahInput
            rows="4"
            [formControl]="statuses"
            spellcheck="false"
            placeholder="Selected for Development"
          ></textarea>
        </ah-field>
      </form>
    </ah-dialog>
  `,
})
export class JiraReadyDialog {
  private readonly data = inject<JiraReadyData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly send = new DialogSend(this.ref, inject(ToastService));
  protected readonly hint = `One Jira status per line, as Jira names it; at most ${MAX_READY_STATUSES}.`;
  protected readonly statuses = new FormControl(
    this.data.jira.readyStatuses.join('\n'),
    { nonNullable: true, validators: [readyLines] }
  );

  /** Saves the statuses as listed and closes. */
  async submit(): Promise<void> {
    this.statuses.markAsTouched();
    if (this.statuses.invalid || this.send.busy()) return;
    const read = readyStatusesFromLines(this.statuses.value);
    if ('problem' in read) return;
    const readyStatuses = read.statuses;
    if (sameList(readyStatuses, this.data.jira.readyStatuses)) {
      this.ref.close(false);
      return;
    }
    await this.send.run(
      () =>
        this.data.store.change({
          version: this.data.jira.version,
          readyStatuses,
        }),
      readyStatuses.length === 0
        ? 'No status means ready to start now.'
        : 'Ready to start statuses saved.'
    );
  }
}

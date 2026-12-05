import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { map } from 'rxjs';
import type { SlotSettingsPage, SlotSettingsRequest } from '@core/api/types';
import { inputsOf, inputsText, workflowFileOf } from '@domain/branch-releases';
import {
  isDailyEndTime,
  mapText,
  readRepositoryKeys,
} from '@domain/slot-deploys';
import { DialogShell } from '@ui/dialog/dialog';
import { Field, FieldControl } from '@ui/field/field';
import { ToastService } from '@ui/toast/toast';
import { DialogSend } from './dialog-send';
import type { EnvironmentsSettingsStore } from './environments-settings-store';

/** What the dialog is opened with: the page's store and the Slots block as read. */
export interface SlotSettingsDialogData {
  readonly store: EnvironmentsSettingsStore;
  readonly page: SlotSettingsPage;
}

/** The lease length and deploy timeout the API takes, in minutes. */
const LEASE_MINUTES = { min: 15, max: 480 } as const;
const TIMEOUT_MINUTES = { min: 5, max: 120 } as const;
/** `owner/name`, or a slug with its host. */
const REPOSITORY = /^[\w.-]+(\/[\w.-]+){1,2}$/;

/** The browser's time zone, the default for a first daily end. */
function browserZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** A whole number from `min` to `max` typed in a field, or null. */
function minutesOf(typed: string, min: number, max: number): number | null {
  const n = Number(typed.trim());
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : null;
}

/**
 * The Slots block (`ahoy-hosted` design §5, Environments; admins only): what every slot shares. The deploy workflow's
 * repository, file and ref; its inputs, with the placeholders `{{slot}}`, `{{lease}}`, `{{versions}}` (the branch
 * names as JSON) and `{{story}}`; the repository keys, when a repository's key in `{{versions}}` differs from its
 * name; the lease length, the deploy timeout and the time the slots switch off each day. A change applies to the next
 * lease. Closes with true once saved.
 */
@Component({
  selector: 'ah-slot-settings-dialog',
  imports: [DialogShell, Field, FieldControl, ReactiveFormsModule],
  styles: `
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
    }
    .row > * {
      flex: 1 1 10rem;
    }
  `,
  template: `
    <ah-dialog
      icon="sail"
      heading="Slots"
      subtitle="Shared by every slot. A change applies to the next lease."
      confirmLabel="Save"
      busyLabel="Saving…"
      [busy]="send.busy()"
      [confirmDisabled]="problem() !== ''"
      [error]="send.error()"
      (confirm)="submit()"
    >
      <form [formGroup]="form" (submit)="$event.preventDefault(); submit()">
        <ah-field
          label="Repository"
          required
          hint="The ops repository that holds the deploy workflow, as owner/name."
          [errorText]="repositoryProblem()"
        >
          <input
            ahInput
            mono
            formControlName="repository"
            autocomplete="off"
            spellcheck="false"
          />
        </ah-field>
        <div class="row">
          <ah-field
            label="Workflow"
            required
            hint="A file of .github/workflows/."
            [errorText]="workflowProblem()"
          >
            <input
              ahInput
              mono
              formControlName="workflow"
              autocomplete="off"
              spellcheck="false"
            />
          </ah-field>
          <ah-field label="Runs on" required hint="The workflow's ref.">
            <input
              ahInput
              mono
              formControlName="ref"
              autocomplete="off"
              spellcheck="false"
            />
          </ah-field>
        </div>
        <ah-field
          label="Inputs"
          [hint]="inputsHint"
          [errorText]="inputsProblem()"
        >
          <textarea
            ahInput
            mono
            rows="4"
            formControlName="inputs"
            spellcheck="false"
          ></textarea>
        </ah-field>
        <ah-field
          label="Repository keys"
          optional
          hint="One owner/name=key per line, when the key in {{
            versionsWord
          }} differs from the repository's name."
          [errorText]="keysProblem()"
        >
          <textarea
            ahInput
            mono
            rows="2"
            formControlName="repositoryKeys"
            spellcheck="false"
          ></textarea>
        </ah-field>
        <div class="row">
          <ah-field
            label="Lease length"
            unit="min"
            hint="15 to 480."
            [errorText]="leaseProblem()"
          >
            <input ahInput inputmode="numeric" formControlName="leaseMinutes" />
          </ah-field>
          <ah-field
            label="Deploy timeout"
            unit="min"
            hint="5 to 120."
            [errorText]="timeoutProblem()"
          >
            <input
              ahInput
              inputmode="numeric"
              formControlName="deployTimeoutMinutes"
            />
          </ah-field>
        </div>
        <div class="row">
          <ah-field
            label="Daily end"
            optional
            hint="When the slots switch off, such as 19:00. No lease starts within one lease length of it."
            [errorText]="endProblem()"
          >
            <input
              ahInput
              mono
              formControlName="dailyEnd"
              autocomplete="off"
              placeholder="19:00"
            />
          </ah-field>
          <ah-field
            label="Time zone"
            hint="An IANA zone, such as Europe/Lisbon."
          >
            <input
              ahInput
              mono
              formControlName="zone"
              autocomplete="off"
              spellcheck="false"
            />
          </ah-field>
        </div>
      </form>
    </ah-dialog>
  `,
})
export class SlotSettingsDialog {
  private readonly data = inject<SlotSettingsDialogData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<boolean>>(DialogRef);

  protected readonly send = new DialogSend(this.ref, inject(ToastService));
  private readonly settings = this.data.page.settings;
  private readonly defaults = this.data.page.defaults;
  protected readonly versionsWord = '{{versions}}';
  protected readonly inputsHint =
    'One name=value per line. Placeholders: {{slot}} the slot key, {{lease}} the lease id, {{versions}} the branches as JSON ({"example-api":"feature/x"}, never commits), {{story}} the story key.';

  protected readonly form = new FormGroup({
    repository: text(this.settings?.repository ?? ''),
    workflow: text(this.settings?.workflow ?? 'slot-deploy.yaml'),
    ref: text(this.settings?.ref ?? 'main'),
    inputs: text(inputsText(this.settings?.inputs ?? this.defaults.inputs)),
    repositoryKeys: text(mapText(this.settings?.repositoryKeys ?? {})),
    leaseMinutes: text(
      String(this.settings?.leaseMinutes ?? this.defaults.leaseMinutes)
    ),
    deployTimeoutMinutes: text(
      String(
        this.settings?.deployTimeoutMinutes ??
          this.defaults.deployTimeoutMinutes
      )
    ),
    dailyEnd: text(this.settings?.dailyEnd?.time ?? ''),
    zone: text(this.settings?.dailyEnd?.zone ?? browserZone()),
  });
  protected readonly value = toSignal(
    this.form.valueChanges.pipe(map(() => this.form.getRawValue())),
    { initialValue: this.form.getRawValue() }
  );

  protected readonly repositoryProblem = computed(() =>
    REPOSITORY.test(this.value().repository.trim())
      ? ''
      : 'Name the repository as owner/name.'
  );
  protected readonly workflowProblem = computed(() =>
    workflowFileOf(this.value().workflow) === undefined
      ? 'A .yml or .yaml file name, such as slot-deploy.yaml.'
      : ''
  );
  private readonly inputs = computed(() => inputsOf(this.value().inputs));
  protected readonly inputsProblem = computed(() => {
    const read = this.inputs();
    return 'problem' in read ? read.problem : '';
  });
  private readonly keys = computed(() =>
    readRepositoryKeys(this.value().repositoryKeys)
  );
  protected readonly keysProblem = computed(() => {
    const read = this.keys();
    return read.ok ? '' : read.error;
  });
  protected readonly leaseProblem = computed(() =>
    minutesOf(
      this.value().leaseMinutes,
      LEASE_MINUTES.min,
      LEASE_MINUTES.max
    ) === null
      ? `From ${LEASE_MINUTES.min} to ${LEASE_MINUTES.max} minutes.`
      : ''
  );
  protected readonly timeoutProblem = computed(() =>
    minutesOf(
      this.value().deployTimeoutMinutes,
      TIMEOUT_MINUTES.min,
      TIMEOUT_MINUTES.max
    ) === null
      ? `From ${TIMEOUT_MINUTES.min} to ${TIMEOUT_MINUTES.max} minutes.`
      : ''
  );
  protected readonly endProblem = computed(() => {
    const end = this.value().dailyEnd.trim();
    if (end === '') return '';
    if (!isDailyEndTime(end)) return 'HH:MM, 24 hours, such as 19:00.';
    return this.value().zone.trim() === '' ? 'Give the time zone too.' : '';
  });
  /** The first reason the form cannot be saved, or "". */
  protected readonly problem = computed(
    () =>
      this.repositoryProblem() ||
      this.workflowProblem() ||
      (this.value().ref.trim() === '' ? 'Give the ref.' : '') ||
      this.inputsProblem() ||
      this.keysProblem() ||
      this.leaseProblem() ||
      this.timeoutProblem() ||
      this.endProblem()
  );

  protected async submit(): Promise<void> {
    const body = this.body();
    if (body === null) return;
    await this.send.run(
      () => this.data.store.saveSlots(body),
      'Slots saved. The next lease uses them.'
    );
  }

  private body(): SlotSettingsRequest | null {
    if (this.problem() !== '') return null;
    const v = this.value();
    const inputs = this.inputs();
    const keys = this.keys();
    const workflow = workflowFileOf(v.workflow);
    const lease = minutesOf(
      v.leaseMinutes,
      LEASE_MINUTES.min,
      LEASE_MINUTES.max
    );
    const timeout = minutesOf(
      v.deployTimeoutMinutes,
      TIMEOUT_MINUTES.min,
      TIMEOUT_MINUTES.max
    );
    if (
      'problem' in inputs ||
      !keys.ok ||
      workflow === undefined ||
      lease === null ||
      timeout === null
    )
      return null;
    const end = v.dailyEnd.trim();
    return {
      ...(this.settings !== null ? { version: this.settings.version } : {}),
      repository: v.repository.trim(),
      workflow,
      ref: v.ref.trim(),
      inputs: inputs.inputs,
      repositoryKeys: keys.map,
      leaseMinutes: lease,
      deployTimeoutMinutes: timeout,
      dailyEnd: end === '' ? null : { time: end, zone: v.zone.trim() },
    };
  }
}

function text(value: string): FormControl<string> {
  return new FormControl(value, { nonNullable: true });
}

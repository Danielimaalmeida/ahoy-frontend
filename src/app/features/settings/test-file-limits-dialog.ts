import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import type { TestFileLimits } from '@core/api/types';
import {
  MAX_FILE_MIB,
  MAX_LIBRARY_MIB,
  mibOf,
  mibText,
} from '@domain/test-files';
import { DialogShell } from '@ui/dialog/dialog';
import { Field, FieldControl } from '@ui/field/field';
import { ToastService } from '@ui/toast/toast';
import { DialogSend } from './dialog-send';
import type { TestFilesStore } from './test-files-store';

/** Why a size is refused, or null. */
function problemOf(read: ReturnType<typeof mibOf>): string | null {
  return 'problem' in read ? read.problem : null;
}

/** What the limits dialog is opened with: the page's store and the limits as read. */
export interface TestFileLimitsData {
  readonly store: TestFilesStore;
  readonly limits: TestFileLimits;
}

/**
 * Sets the test file library's size limits (admins): the size per file, at most 50 MiB, and of the whole library, from
 * the size per file to 1 GiB, typed in whole MiB. Files already in the library stay. 0 AIU.
 */
@Component({
  selector: 'ah-test-file-limits-dialog',
  imports: [DialogShell, Field, FieldControl, ReactiveFormsModule],
  styles: `
    form {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    form > * {
      max-width: 260px;
    }
  `,
  template: `
    <ah-dialog
      icon="tool"
      heading="Test file limits"
      subtitle="Files already in the library stay"
      confirmLabel="Save"
      busyLabel="Saving…"
      [busy]="send.busy()"
      [confirmDisabled]="invalid()"
      [error]="send.error()"
      (confirm)="submit()"
    >
      <form [formGroup]="form" (submit)="$event.preventDefault(); submit()">
        <ah-field
          label="Size per file"
          unit="MiB"
          [hint]="'1 to ' + maxFile + ' MiB.'"
          [errorText]="fileError() ?? ''"
        >
          <input
            ahInput
            type="text"
            inputmode="numeric"
            autocomplete="off"
            formControlName="file"
          />
        </ah-field>
        <ah-field
          label="Size of the library"
          unit="MiB"
          [hint]="'From the size per file to ' + maxLibrary + ' MiB.'"
          [errorText]="libraryError() ?? ''"
        >
          <input
            ahInput
            type="text"
            inputmode="numeric"
            autocomplete="off"
            formControlName="library"
          />
        </ah-field>
      </form>
    </ah-dialog>
  `,
})
export class TestFileLimitsDialog {
  private readonly data = inject<TestFileLimitsData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly send = new DialogSend(this.ref, inject(ToastService));
  protected readonly maxFile = MAX_FILE_MIB;
  protected readonly maxLibrary = MAX_LIBRARY_MIB;

  protected readonly form = new FormGroup({
    file: new FormControl(mibText(this.data.limits.fileBytes), {
      nonNullable: true,
    }),
    library: new FormControl(mibText(this.data.limits.libraryBytes), {
      nonNullable: true,
    }),
  });
  private readonly value = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  /** Keeps the exact bytes only while the field is untouched; edited text is always parsed as MiB. */
  private sizeOf(
    typed: string | undefined,
    read: number,
    pristine: boolean,
    min: number,
    max: number
  ): ReturnType<typeof mibOf> {
    const text = (typed ?? '').trim();
    return pristine ? { bytes: read } : mibOf(text, min, max);
  }

  private readonly file = computed(() =>
    this.sizeOf(
      this.value().file,
      this.data.limits.fileBytes,
      this.form.controls.file.pristine,
      1,
      MAX_FILE_MIB
    )
  );
  private readonly library = computed(() => {
    const library = this.sizeOf(
      this.value().library,
      this.data.limits.libraryBytes,
      this.form.controls.library.pristine,
      1,
      MAX_LIBRARY_MIB
    );
    const file = this.file();
    return 'bytes' in library && 'bytes' in file && library.bytes < file.bytes
      ? { problem: 'At least the size per file.' }
      : library;
  });

  protected readonly fileError = computed(() => problemOf(this.file()));
  protected readonly libraryError = computed(() => problemOf(this.library()));

  protected readonly invalid = computed(
    () => this.fileError() !== null || this.libraryError() !== null
  );

  /** Saves the limits, with the version read, and closes. */
  async submit(): Promise<void> {
    const file = this.file();
    const library = this.library();
    if (!('bytes' in file) || !('bytes' in library) || this.send.busy()) return;
    await this.send.run(
      () =>
        this.data.store.setLimits({
          fileBytes: file.bytes,
          libraryBytes: library.bytes,
          version: this.data.limits.version,
        }),
      'Test file limits saved.'
    );
  }
}

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import type { TestFile } from '@core/api/types';
import {
  bytesLabel,
  fileProblem,
  MAX_DESCRIPTION_CHARS,
  MAX_NAME_CHARS,
  nameProblem,
  suggestedName,
  typeProblem,
} from '@domain/test-files';
import { Button } from '@ui/button/button';
import { DialogShell } from '@ui/dialog/dialog';
import { Field, FieldControl } from '@ui/field/field';
import { ToastService } from '@ui/toast/toast';
import { DialogSend } from './dialog-send';
import { FileKind } from './file-kind';
import type { TestFilesStore, TestFilesView } from './test-files-store';

/** What the dialog is opened with: the page's store and page, and the file to replace when it replaces one. */
export interface TestFileData {
  readonly store: TestFilesStore;
  readonly page: TestFilesView;
  readonly replacing: TestFile | null;
}

/**
 * Adds a file to the team's test file library, or replaces one: the file, the name the agent asks for, what it holds
 * (the agent chooses a file by it) and the person's word that its data is fictional or anonymised, without which Ahoy
 * refuses it. A name the library holds, case ignored, is replaced: no earlier version is kept. 0 AIU.
 */
@Component({
  selector: 'ah-test-file-dialog',
  imports: [
    Button,
    DialogShell,
    Field,
    FieldControl,
    FileKind,
    ReactiveFormsModule,
  ],
  styles: `
    form {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .picked {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      background: var(--surface-raised);
      min-width: 0;
    }
    .picked__text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      flex: 1 1 auto;
      overflow-wrap: anywhere;
    }
    .problem {
      margin: 0;
      color: var(--danger-text);
      font-size: 12.5px;
    }
    .confirm {
      display: flex;
      gap: 8px;
      align-items: flex-start;
      line-height: 1.45;
    }
    .confirm input {
      margin-top: 3px;
    }
  `,
  template: `
    <ah-dialog
      icon="document"
      [heading]="
        data.replacing ? 'Replace ' + data.replacing.name : 'Add a test file'
      "
      subtitle="Every environment and slot can use it."
      [confirmLabel]="
        data.replacing || existing() ? 'Replace file' : 'Add file'
      "
      busyLabel="Uploading…"
      [busy]="send.busy()"
      [confirmDisabled]="invalid()"
      [error]="send.error()"
      (confirm)="submit()"
    >
      <form [formGroup]="form" (submit)="$event.preventDefault(); submit()">
        <div>
          <input
            #picker
            type="file"
            hidden
            [accept]="accept()"
            (change)="pick($event)"
          />
          @if (file(); as f) {
            <div class="picked">
              <ah-file-kind [name]="f.name" />
              <span class="picked__text">
                <span class="ah-mono">{{ f.name }}</span>
                <span class="ah-hint">{{ sizeOf(f.size) }}</span>
              </span>
              <button
                ahButton="ghost"
                size="sm"
                type="button"
                (click)="picker.click()"
              >
                Choose another
              </button>
            </div>
          } @else {
            <button ahButton type="button" (click)="picker.click()">
              Choose a file
            </button>
          }
          <p class="ah-hint">
            {{ typesLine() }} Up to {{ sizeOf(data.page.limits.fileBytes) }}.
          </p>
          @if (fileProblem(); as problem) {
            <p class="problem" role="status">{{ problem }}</p>
          }
        </div>

        @if (!data.replacing) {
          <ah-field
            label="Name"
            hint="The name the agent asks for. Adding a file under a name the library has replaces that file."
            [errorText]="nameError() ?? ''"
          >
            <input
              ahInput
              mono
              type="text"
              autocomplete="off"
              spellcheck="false"
              [attr.maxlength]="maxName"
              formControlName="name"
            />
          </ah-field>
          <p class="ah-hint" role="status">
            @if (existing(); as e) {
              The library has {{ e.name }}: adding replaces it{{
                e.name === name() ? '' : ', and it takes the name ' + name()
              }}.
            }
          </p>
        }

        <ah-field
          label="Description"
          hint="Required. What it holds and what it is good for testing. The agent chooses a file by this text, so say what makes it different."
          [errorText]="descriptionError() ?? ''"
        >
          <textarea
            ahInput
            rows="3"
            [attr.maxlength]="maxDescription"
            formControlName="description"
          ></textarea>
        </ah-field>

        <label class="confirm">
          <input type="checkbox" formControlName="fictional" />
          <span>
            This file holds only fictional or anonymised data: no real customer,
            person or company. Ahoy keeps it and shows it to agents and people.
          </span>
        </label>
        @if (missing(); as what) {
          <p class="ah-hint">{{ what }}</p>
        }
        <p class="ah-hint">
          Agents see the name and description of every file. They get a file
          only when they choose it, and each evaluation keeps a copy of the
          files it used with its evidence.
        </p>
      </form>
    </ah-dialog>
  `,
})
export class TestFileDialog {
  protected readonly data = inject<TestFileData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly send = new DialogSend(this.ref, inject(ToastService));
  protected readonly maxName = MAX_NAME_CHARS;
  protected readonly maxDescription = MAX_DESCRIPTION_CHARS;
  protected readonly sizeOf = bytesLabel;

  /** The file picked, if any. */
  protected readonly file = signal<File | null>(null);
  protected readonly form = new FormGroup({
    name: new FormControl(this.data.replacing?.name ?? '', {
      nonNullable: true,
    }),
    description: new FormControl(this.data.replacing?.description ?? '', {
      nonNullable: true,
    }),
    fictional: new FormControl(false, { nonNullable: true }),
  });
  private readonly value = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  /** What the file chooser offers: the library's extensions. */
  protected readonly accept = computed(() =>
    this.data.page.types.map((t) => `.${t}`).join(',')
  );
  /** "CSV, JSON, XML, … or ZIP." */
  protected readonly typesLine = computed(() => {
    const types = this.data.page.types.map((t) => t.toUpperCase());
    const last = types.at(-1);
    return last === undefined || types.length < 2
      ? `${types.join('')}.`
      : `${types.slice(0, -1).join(', ')} or ${last}.`;
  });

  private readonly name = computed(() => (this.value().name ?? '').trim());

  protected readonly fileProblem = computed(() => {
    const f = this.file();
    if (f === null) return null;
    const size = fileProblem(f.size, this.data.page.limits.fileBytes);
    if (size !== null) return size;
    const target = this.data.replacing?.name ?? this.name();
    return target === '' || this.nameError() !== null
      ? null
      : typeProblem(f.name, target);
  });

  protected readonly nameError = computed(() => {
    if (this.data.replacing !== null || this.file() === null) return null;
    return nameProblem(this.name(), this.data.page.types);
  });
  /** The file of the library this name replaces, case ignored, when adding. */
  protected readonly existing = computed(() => {
    if (this.data.replacing !== null) return null;
    const name = this.name().toLowerCase();
    return (
      this.data.page.files.find((f) => f.name.toLowerCase() === name) ?? null
    );
  });
  private readonly description = computed(() =>
    (this.value().description ?? '').trim()
  );
  protected readonly descriptionError = computed(() =>
    this.description().length > MAX_DESCRIPTION_CHARS
      ? `At most ${MAX_DESCRIPTION_CHARS} characters.`
      : null
  );

  /** What is still missing before the file can be sent, in words, so a greyed-out button has a reason beside it. */
  protected readonly missing = computed(() => {
    const steps = [
      ...(this.file() === null ? ['choose a file'] : []),
      ...(this.description() === '' ? ['say what it holds'] : []),
      ...(this.value().fictional === true
        ? []
        : ['confirm its data is fictional or anonymised']),
    ];
    if (steps.length === 0) return null;
    const last = steps.pop();
    return `To send it, ${steps.length ? steps.join(', ') + ' and ' : ''}${last}.`;
  });

  protected readonly invalid = computed(
    () =>
      this.missing() !== null ||
      this.fileProblem() !== null ||
      this.nameError() !== null ||
      this.descriptionError() !== null
  );

  constructor() {
    // Adding under a name the library has replaces that file: start from its description, as Replace does.
    effect(() => {
      const existing = this.existing();
      const description = this.form.controls.description;
      if (this.data.replacing === null && description.pristine)
        description.setValue(existing?.description ?? '');
    });
  }

  /** Takes the picked file and, when adding, names it after it unless a name was typed. */
  protected pick(event: Event): void {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    const picked = target.files?.[0] ?? null;
    target.value = '';
    if (picked === null) return;
    this.file.set(picked);
    if (this.data.replacing === null && this.form.controls.name.value === '')
      this.form.controls.name.setValue(suggestedName(picked.name) ?? '');
  }

  /** Uploads the file, then closes. */
  async submit(): Promise<void> {
    const file = this.file();
    if (file === null || this.invalid() || this.send.busy()) return;
    const name = this.data.replacing?.name ?? this.name();
    const replaces = this.data.replacing !== null || this.existing() !== null;
    await this.send.run(
      () =>
        this.data.store.put(
          name,
          this.description(),
          this.form.controls.fictional.value,
          file
        ),
      replaces ? `${name} replaced.` : `${name} added.`
    );
  }
}

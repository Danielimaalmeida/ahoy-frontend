import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import type { ApiError } from '@core/api/api-error';
import { saveBlob } from '@core/api/save-file';
import type { TestFile } from '@core/api/types';
import { absoluteDayTime } from '@domain/time';
import { bytesLabel, fileKind, libraryPercent } from '@domain/test-files';
import { Banner } from '@ui/banner/banner';
import { Button } from '@ui/button/button';
import { DialogService } from '@ui/dialog/dialog';
import { EmptyState } from '@ui/empty-state/empty-state';
import { Panel, PanelBody, PanelHead } from '@ui/panel/panel';
import { Skeleton } from '@ui/skeleton/skeleton';
import { Table } from '@ui/table/table';
import { ToastService } from '@ui/toast/toast';
import { SECTION_STYLES } from './section-styles';
import { settingsErrorView } from './settings-errors';
import { SettingsHistory } from './settings-history';
import { TestFileDialog, type TestFileData } from './test-file-dialog';
import {
  TestFileLimitsDialog,
  type TestFileLimitsData,
} from './test-file-limits-dialog';
import { TestFilesStore } from './test-files-store';

/**
 * Team settings › Test files (`ahoy-hosted` design §4 "Acceptance evaluation", slice 2): one library of files for the
 * whole team, which every environment and slot uses. An agent that evaluates a story sees each file's name and
 * description, and uploads the one a criterion needs. Anyone allowed into Ahoy adds, replaces, downloads or removes a
 * file; only an admin changes the size limits. 0 AIU.
 */
@Component({
  selector: 'ah-test-files-settings-page',
  imports: [
    Banner,
    Button,
    EmptyState,
    Panel,
    PanelBody,
    PanelHead,
    SettingsHistory,
    Skeleton,
    Table,
  ],
  providers: [TestFilesStore],
  styles: [
    SECTION_STYLES,
    `
      .scroll {
        overflow-x: auto;
      }
      .usage {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .usage__bar {
        height: 6px;
        border-radius: var(--radius-pill);
        background: var(--surface-sunken);
        overflow: hidden;
      }
      .usage__fill {
        height: 100%;
        background: var(--accent);
      }
      .file {
        display: flex;
        gap: 10px;
        align-items: flex-start;
        min-width: 0;
      }
      .file__kind {
        flex: 0 0 auto;
        min-width: 40px;
        padding: 2px 6px;
        border-radius: var(--radius-xs);
        background: var(--surface-sunken);
        color: var(--ink-soft);
        font-size: 11px;
        font-weight: 700;
        text-align: center;
      }
      .file__text {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .actions {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
      }
      .dl {
        grid-template-columns: 120px minmax(0, 1fr);
      }
    `,
  ],
  template: `
    <div class="head">
      <h2>Test files</h2>
      <span class="ah-muted"
        >Files an agent may upload into a page while it evaluates a story's
        acceptance criteria. Every environment and every slot uses this one
        library. Only fictional or anonymised data.</span
      >
    </div>

    @if (failure(); as problem) {
      <ah-banner
        [variant]="problem.variant"
        [heading]="problem.heading"
        [tech]="problem.tech ?? ''"
      >
        {{ problem.text }}
        <button ahButton size="sm" type="button" (click)="store.load()">
          Try again
        </button>
      </ah-banner>
    }

    @if (store.loading() && !store.page()) {
      <div
        class="ah-panel loading"
        role="status"
        aria-label="Loading the test files"
      >
        <ah-skeleton width="40%" />
        <ah-skeleton width="70%" />
      </div>
    } @else if (store.page(); as page) {
      @if (actionFailure(); as problem) {
        <ah-banner
          [variant]="problem.variant"
          [heading]="problem.heading"
          [tech]="problem.tech ?? ''"
        >
          {{ problem.text }}
        </ah-banner>
      }

      <div class="layout">
        <div class="main">
          <ah-panel>
            <ah-panel-head
              heading="Library"
              [subtitle]="
                page.files.length +
                ' of ' +
                page.maxFiles +
                ' files · ' +
                size(page.usedBytes) +
                ' of ' +
                size(page.limits.libraryBytes)
              "
            >
              <button
                ahButton="primary"
                size="sm"
                type="button"
                ahPanelActions
                [disabled]="page.files.length >= page.maxFiles"
                (click)="open(null)"
              >
                Add test file
              </button>
            </ah-panel-head>
            <ah-panel-body>
              <div class="usage">
                <div class="usage__bar" aria-hidden="true">
                  <div class="usage__fill" [style.width.%]="percent()"></div>
                </div>
                <span class="ah-hint"
                  >{{ percent() }}% of the library's size is used.</span
                >
              </div>
            </ah-panel-body>
            @if (page.files.length === 0) {
              <ah-panel-body>
                <ah-empty-state heading="No test file yet" icon="document">
                  An evaluation can still write a small CSV, JSON, XML or TXT
                  file of its own. Add a file when a criterion needs one it
                  cannot write: a PDF, a picture, a spreadsheet.
                </ah-empty-state>
              </ah-panel-body>
            } @else {
              <div class="scroll">
                <table ahTable aria-label="Test files">
                  <thead>
                    <tr>
                      <th scope="col">File</th>
                      <th scope="col">Size</th>
                      <th scope="col">Last change</th>
                      <th scope="col"><span class="ah-sr">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (f of page.files; track f.name) {
                      <tr>
                        <th scope="row">
                          <span class="file">
                            <span class="file__kind" aria-hidden="true">{{
                              kind(f.name)
                            }}</span>
                            <span class="file__text">
                              <span class="ah-mono">{{ f.name }}</span>
                              @if (f.description) {
                                <span class="ah-cell-sub">{{
                                  f.description
                                }}</span>
                              } @else {
                                <span class="ah-cell-sub">No description.</span>
                              }
                            </span>
                          </span>
                        </th>
                        <td>{{ size(f.sizeBytes) }}</td>
                        <td>
                          {{ f.updatedByName ?? f.updatedBy }}
                          <span class="ah-cell-sub">{{
                            moment(f.updatedAt)
                          }}</span>
                        </td>
                        <td>
                          @if (removing() === f.name) {
                            <span class="actions">
                              <button
                                ahButton="danger-outline"
                                size="sm"
                                type="button"
                                [disabled]="busy()"
                                (click)="remove(f)"
                              >
                                Remove {{ f.name }}
                              </button>
                              <button
                                ahButton="ghost"
                                size="sm"
                                type="button"
                                [disabled]="busy()"
                                (click)="removing.set(null)"
                              >
                                Keep
                              </button>
                            </span>
                          } @else {
                            <span class="actions">
                              <button
                                ahButton="ghost"
                                size="sm"
                                type="button"
                                [disabled]="busy()"
                                [attr.aria-label]="'Download ' + f.name"
                                (click)="download(f)"
                              >
                                Download
                              </button>
                              <button
                                ahButton="ghost"
                                size="sm"
                                type="button"
                                [disabled]="busy()"
                                [attr.aria-label]="'Replace ' + f.name"
                                (click)="open(f)"
                              >
                                Replace
                              </button>
                              <button
                                ahButton="ghost"
                                size="sm"
                                type="button"
                                [disabled]="busy()"
                                [attr.aria-label]="'Remove ' + f.name"
                                (click)="removing.set(f.name)"
                              >
                                Remove
                              </button>
                            </span>
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </ah-panel>

          <ah-panel>
            <ah-panel-head
              heading="Limits"
              [subtitle]="
                page.limits.version === 0
                  ? 'The defaults. Only admins change them.'
                  : 'Only admins change them.'
              "
            >
              @if (store.canEdit()) {
                <button
                  ahButton
                  size="sm"
                  type="button"
                  ahPanelActions
                  (click)="limits()"
                >
                  Edit limits
                </button>
              }
            </ah-panel-head>
            <dl class="dl">
              <dt>Per file</dt>
              <dd>{{ size(page.limits.fileBytes) }}</dd>
              <dt>Library</dt>
              <dd>
                {{ size(page.limits.libraryBytes) }} and
                {{ page.maxFiles }} files
              </dd>
              <dt>Types</dt>
              <dd>{{ types() }} (fixed)</dd>
            </dl>
          </ah-panel>
        </div>

        <aside class="side">
          <ah-settings-history
            section="Test files"
            [events]="store.history()"
            [error]="store.historyError()"
            footnote="Kept for good. A replaced or removed file is not kept here; each evaluation keeps a copy of the files it used with its evidence."
          />
        </aside>
      </div>
    }
  `,
})
export class TestFilesSettingsPage {
  protected readonly store = inject(TestFilesStore);
  private readonly dialogs = inject(DialogService);
  private readonly toasts = inject(ToastService);
  private readonly document = inject(DOCUMENT);
  /** When the page opened, so a date from another year shows its year. */
  private readonly now = new Date();

  /** The name of the file whose removal waits for a second click. */
  protected readonly removing = signal<string | null>(null);
  protected readonly busy = signal(false);
  private readonly actionError = signal<ApiError | null>(null);

  protected readonly size = bytesLabel;
  protected readonly kind = fileKind;

  protected readonly failure = computed(() => {
    const error = this.store.loadError();
    return error === null ? null : settingsErrorView(error, 'read');
  });
  protected readonly actionFailure = computed(() => {
    const error = this.actionError();
    return error === null ? null : settingsErrorView(error);
  });
  protected readonly percent = computed(() => {
    const page = this.store.page();
    return page === null
      ? 0
      : libraryPercent(page.usedBytes, page.limits.libraryBytes);
  });
  protected readonly types = computed(() =>
    (this.store.page()?.types ?? []).map((t) => t.toUpperCase()).join(', ')
  );

  constructor() {
    void this.store.load();
  }

  /** The day and time of a change. */
  protected moment(at: string): string {
    return absoluteDayTime(at, this.now);
  }

  /** Opens the file dialog: a new file, or one to replace. */
  protected open(replacing: TestFile | null): void {
    const page = this.store.page();
    if (page === null) return;
    this.actionError.set(null);
    this.dialogs.open<boolean, TestFileData>(TestFileDialog, {
      data: { store: this.store, page, replacing },
      width: '560px',
    });
  }

  /** Opens the limits dialog (admins). */
  protected limits(): void {
    const page = this.store.page();
    if (page === null) return;
    this.dialogs.open<boolean, TestFileLimitsData>(TestFileLimitsDialog, {
      data: { store: this.store, limits: page.limits },
      width: '420px',
    });
  }

  /** Removes a file, after the second click. */
  protected async remove(file: TestFile): Promise<void> {
    this.busy.set(true);
    this.actionError.set(null);
    const result = await this.store.remove(file.name);
    this.busy.set(false);
    if (!result.ok) {
      this.actionError.set(result.error);
      return;
    }
    this.removing.set(null);
    this.toasts.show(`${file.name} removed.`);
  }

  /** Saves a copy of the file under its name. */
  protected async download(file: TestFile): Promise<void> {
    this.busy.set(true);
    this.actionError.set(null);
    const result = await this.store.download(file);
    this.busy.set(false);
    if (!result.ok) {
      this.actionError.set(result.error);
      return;
    }
    saveBlob(this.document, result.value, file.name);
  }
}

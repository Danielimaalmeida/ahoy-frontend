import { Component, input, output } from '@angular/core';
import type { EvaluationFile, UsedTestFile } from '@core/api/types';
import { bytesLabel, testFileSourceLabel } from '@domain/test-files';
import { Button } from '@ui/button/button';

/** A file an evaluation used, with its kept copy while there is one; `source` is null when only its name is known. */
export interface UsedFileRow {
  readonly name: string;
  readonly source: UsedTestFile['source'] | null;
  readonly mediaType: string;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly kept: EvaluationFile | null;
}

/**
 * One test file an evaluation used, inside a list item: its name, where it came from, its type, size and the start of its
 * sha256, and Download while its copy is kept with the evidence. A failed download says why beside it.
 */
@Component({
  selector: 'ah-evaluation-file',
  imports: [Button],
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .name {
      font-weight: 600;
    }
    .error {
      flex: 1 0 100%;
      margin: 0;
      color: var(--danger-text);
      font-size: 12px;
    }
  `,
  template: `
    @let f = file();
    <span class="name ah-mono">{{ f.name }}</span>
    @if (f.source !== null) {
      <span class="ah-hint"
        >{{ sourceLabel(f.source) }} · {{ f.mediaType }} ·
        {{ size(f.sizeBytes) }} ·
        <span class="ah-mono"
          ><span aria-hidden="true">SHA-256 {{ f.sha256.slice(0, 12) }}…</span
          ><span class="ah-sr">SHA-256 {{ f.sha256 }}</span></span
        ></span
      >
    }
    @if (f.kept; as kept) {
      <button
        type="button"
        ahButton="ghost"
        size="sm"
        [attr.aria-label]="'Download ' + f.name"
        [attr.aria-disabled]="busy() ? 'true' : null"
        (click)="busy() || download.emit(kept)"
      >
        Download
      </button>
    } @else {
      <span class="ah-hint">Its copy is no longer kept.</span>
    }
    @if (error(); as why) {
      <p class="error" role="alert">{{ why }}</p>
    }
  `,
})
export class EvaluationFileItem {
  /** The file and its kept copy. */
  readonly file = input.required<UsedFileRow>();
  /** Whether a download is under way, which keeps Download focusable but inert. */
  readonly busy = input(false);
  /** Why the last download of this file failed, or null. */
  readonly error = input<string | null>(null);
  /** Asks for a copy of the kept file. */
  readonly download = output<EvaluationFile>();

  protected readonly sourceLabel = testFileSourceLabel;
  protected readonly size = bytesLabel;
}

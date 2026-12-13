import { Component, computed, input } from '@angular/core';
import { fileKind } from '@domain/test-files';

/** The type a test file's name says, as a small badge ("CSV", "PDF"); decorative, as the name beside it says it too. */
@Component({
  selector: 'ah-file-kind',
  host: { 'aria-hidden': 'true' },
  styles: `
    :host {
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
  `,
  template: `{{ kind() }}`,
})
export class FileKind {
  /** The file's name. */
  readonly name = input.required<string>();
  protected readonly kind = computed(() => fileKind(this.name()));
}

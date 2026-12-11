import {
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { parsePseudocode, pseudocodeLabel } from '@domain/plan-pseudocode';
import { Button } from '@ui/button/button';
import { Icon } from '@ui/icon/icon';

/** How a copy to the clipboard went. */
type CopyState = 'idle' | 'copied' | 'failed';

/** Maximum number of visual indent-guide columns so deep nesting stays readable on narrow screens. */
const MAX_GUIDES = 8;

const COPIED_RESET_MS = 2000;

/**
 * A fenced pseudocode or code block inside a plan's "In short" section: framed with a compact header and copy action,
 * numbered lines, vertical indentation guides that preserve hanging indents on wrapped lines, subtle stage dividers
 * between top-level blocks, and restrained semantic highlighting rendered as plain text (never HTML).
 */
@Component({
  selector: 'ah-plan-code',
  imports: [Button, Icon],
  styleUrl: './plan-code.scss',
  template: `
    <div class="plan-code" role="group" [attr.aria-label]="ariaLabel()">
      <div class="plan-code__head">
        <div class="plan-code__meta">
          <span class="plan-code__label">{{ label() }}</span>
          @if (parsed().lineCount > 0) {
            <span class="plan-code__count ah-muted">{{ lineSummary() }}</span>
          }
        </div>
        <div class="plan-code__actions">
          @if (copyState() === 'failed') {
            <span class="plan-code__error" role="status"
              >Couldn't copy — select text to copy</span
            >
          }
          <button
            type="button"
            ahButton="ghost"
            size="sm"
            class="plan-code__copy"
            [attr.aria-label]="copyAriaLabel()"
            (click)="copy()"
          >
            @if (copyState() === 'copied') {
              <ah-icon name="check" [size]="12" />
              <span>Copied</span>
            } @else {
              <span>Copy</span>
            }
          </button>
          <span class="ah-sr" role="status">
            @if (copyState() === 'copied') {
              Copied to clipboard.
            }
          </span>
        </div>
      </div>
      <div class="plan-code__body ah-mono">
        @for (line of parsed().lines; track line.number) {
          <div
            class="plan-code__line"
            [class.plan-code__line--break]="line.sectionBreak"
            [class.plan-code__line--blank]="line.blank"
          >
            <span class="plan-code__ln" aria-hidden="true">{{
              line.number
            }}</span>
            <span class="plan-code__cell">
              @for (guide of guidesFor(line.depth); track guide) {
                <span class="plan-code__guide" aria-hidden="true"></span>
              }
              <span
                class="plan-code__text"
                [class.plan-code__text--head]="
                  line.opensBlock && line.depth === 0
                "
              >
                @if (line.blank) {
                  <span class="plan-code__indent" aria-hidden="true">{{
                    newline
                  }}</span>
                } @else {
                  @if (line.indent) {
                    <span class="plan-code__indent" aria-hidden="true">{{
                      line.indent
                    }}</span>
                  }
                  @for (token of line.tokens; track $index) {
                    @if (token.kind === 'plain') {
                      <span>{{ token.text }}</span>
                    } @else {
                      <span class="plan-code__tok--{{ token.kind }}">{{
                        token.text
                      }}</span>
                    }
                  }
                }
              </span>
            </span>
          </div>
        }
      </div>
    </div>
  `,
})
export class PlanCode {
  /** The raw fenced block text, as the planner wrote it. */
  readonly source = input.required<string>();
  /** Optional fence language hint (`pseudo`, `sql`, `text`, …). */
  readonly language = input<string | null>(null);

  private readonly destroyRef = inject(DestroyRef);
  private resetTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly newline = '\n';
  protected readonly copyState = signal<CopyState>('idle');
  protected readonly parsed = computed(() => parsePseudocode(this.source()));
  protected readonly label = computed(() => pseudocodeLabel(this.language()));

  protected readonly lineSummary = computed(() => {
    const n = this.parsed().lineCount;
    return `${n} ${n === 1 ? 'line' : 'lines'}`;
  });

  protected readonly ariaLabel = computed(
    () => `${this.label()}, ${this.lineSummary()}`
  );

  protected readonly copyAriaLabel = computed(() =>
    this.copyState() === 'copied'
      ? `${this.label()} copied`
      : `Copy ${this.label().toLowerCase()}`
  );

  constructor() {
    this.destroyRef.onDestroy(() => {
      if (this.resetTimer !== null) clearTimeout(this.resetTimer);
    });
  }

  /** Indices for the indent-guide columns of a line, capped for narrow viewports. */
  protected guidesFor(depth: number): readonly number[] {
    const clamped = Math.min(Math.max(0, depth), MAX_GUIDES);
    return Array.from({ length: clamped }, (_, i) => i);
  }

  /** Copies the raw source text to the clipboard; falls back to an inline status if refused. */
  protected async copy(): Promise<void> {
    if (this.resetTimer !== null) {
      clearTimeout(this.resetTimer);
      this.resetTimer = null;
    }
    try {
      await navigator.clipboard.writeText(this.source());
      this.copyState.set('copied');
      this.resetTimer = setTimeout(() => {
        this.copyState.set('idle');
        this.resetTimer = null;
      }, COPIED_RESET_MS);
    } catch {
      this.copyState.set('failed');
    }
  }
}

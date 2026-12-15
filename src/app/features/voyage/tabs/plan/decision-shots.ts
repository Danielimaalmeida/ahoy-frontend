import { Component, input, signal } from '@angular/core';
import { MAX_DECISION_IMAGES } from '@domain/decision-images';
import { Button } from '@ui/button/button';
import type { PlanDecision } from './plan-decision';

/**
 * The screenshots of a delivery send-back, under its reason: "Add screenshot" (or paste into the reason, or drop files
 * here) stages each at once as a pending upload, and the thumbnails can be removed until the send-back goes out. The
 * implementer is told to look at each one before changing anything, so a UI problem can be shown instead of described.
 */
@Component({
  selector: 'ah-decision-shots',
  imports: [Button],
  styles: `
    :host {
      display: block;
    }
    .shots {
      display: grid;
      gap: 8px;
      padding: 8px;
      border: 1px dashed var(--line);
      border-radius: var(--radius-md);
    }
    .shots--over {
      border-color: var(--accent);
    }
    .shots__bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .shots__list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .shots__item {
      position: relative;
      display: grid;
      place-items: center;
      width: 96px;
      height: 72px;
      overflow: hidden;
      background: var(--surface-raised);
      border: 1px solid var(--line);
      border-radius: var(--radius-md);
    }
    .shots__item img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .shots__remove {
      position: absolute;
      top: 2px;
      right: 2px;
    }
  `,
  template: `
    @let d = decision();
    <div
      class="shots"
      [class.shots--over]="over()"
      (dragover)="dragOver($event)"
      (dragleave)="over.set(false)"
      (drop)="drop($event)"
    >
      <div class="shots__bar">
        <input
          #picker
          type="file"
          multiple
          hidden
          accept="image/png,image/jpeg,image/webp,image/gif"
          (change)="choose($event)"
        />
        <button
          ahButton="ghost"
          size="sm"
          type="button"
          [disabled]="d.shots().length >= max"
          [attr.aria-disabled]="d.shotBusy() || d.busy() ? 'true' : null"
          (click)="pick(picker)"
        >
          Add screenshot
        </button>
        <span class="ah-hint"
          >Optional. PNG, JPEG, WebP or GIF, up to 5 MiB each, {{ max }} in all
          and 6 MiB together. Paste or drop them here; the implementer looks at
          each one before changing anything.</span
        >
      </div>
      @if (d.shots().length > 0) {
        <ul class="shots__list" aria-label="Screenshots added">
          @for (shot of d.shots(); track shot.id) {
            <li class="shots__item">
              @if (shot.previewUrl; as url) {
                <img [src]="url" [alt]="shot.name" />
              } @else {
                <span class="ah-hint">{{ shot.name }}</span>
              }
              <button
                ahButton="ghost"
                size="sm"
                type="button"
                class="shots__remove"
                [attr.aria-label]="'Remove ' + shot.name"
                [attr.aria-disabled]="d.shotBusy() || d.busy() ? 'true' : null"
                (click)="d.removeImage(shot.id)"
              >
                ×
              </button>
            </li>
          }
        </ul>
      }
      @if (d.shotHint(); as hint) {
        <p class="ah-hint" role="status">{{ hint }}</p>
      }
    </div>
  `,
})
export class DecisionShots {
  /** The decision the screenshots belong to; the panel and the send-back dialog share it. */
  readonly decision = input.required<PlanDecision>();

  protected readonly max = MAX_DECISION_IMAGES;
  /** Files are being dragged over the area. */
  protected readonly over = signal(false);

  /** Opens the file chooser, unless a screenshot or the decision is still being sent (the button stays focusable). */
  protected pick(picker: HTMLInputElement): void {
    const d = this.decision();
    if (!d.shotBusy() && !d.busy()) picker.click();
  }

  /** Stages the files chosen with Add screenshot; the input is cleared so the same file can be chosen again. */
  protected choose(event: Event): void {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    const files = Array.from(input.files ?? []);
    input.value = '';
    void this.decision().addImages(files);
  }

  protected dragOver(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    this.over.set(true);
  }

  protected drop(event: DragEvent): void {
    event.preventDefault();
    this.over.set(false);
    void this.decision().addImages(Array.from(event.dataTransfer?.files ?? []));
  }
}

import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { evidenceView } from '@domain/browser-runs';
import type { EvidenceFile, EvidenceReader } from '@domain/browser-runs';
import { Button } from '@ui/button/button';
import { CLOCK } from '@ui/pipes/clock';
import { Skeleton } from '@ui/skeleton/skeleton';

/** What the gallery holds of one screenshot or recording: being read, its object URL, or why it does not show. */
type FileState =
  | { readonly kind: 'reading' }
  | { readonly kind: 'ready'; readonly url: string }
  | { readonly kind: 'gone' }
  | { readonly kind: 'failed'; readonly tech: string };

/**
 * The screenshots and recordings a browser run kept (a defect reproduction's, `ahoy-hosted` design §5, or an
 * acceptance evaluation's, §4), with the day Ahoy removes them. The screenshots are read when the gallery shows; a
 * recording, which may be large, when the person asks for it. Their bytes show through object URLs, revoked when the
 * gallery goes. Shows nothing when the run kept none.
 */
@Component({
  selector: 'ah-evidence-gallery',
  imports: [Button, Skeleton],
  styles: `
    :host {
      display: contents;
    }
    .evidence__section {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
      padding-top: 12px;
      border-top: 1px solid var(--line-soft);
    }
    .evidence__title {
      margin: 0;
      color: var(--ink-muted);
      font-size: 11px;
      font-weight: 600;
    }
    .evidence__shots {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
      gap: 12px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .evidence__shot {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin: 0;
      min-width: 0;
    }
    .evidence__frame {
      display: grid;
      place-items: center;
      min-height: 120px;
      padding: 8px;
      border: 1px solid var(--line-soft);
      border-radius: var(--radius-md);
      background: var(--surface-sunken);
      text-align: center;
    }
    a.evidence__frame {
      position: relative;
      padding: 0;
      overflow: hidden;
    }
    .evidence__frame img {
      display: block;
      width: 100%;
      height: auto;
    }
    .evidence__recordings {
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .evidence__recordings li {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
      min-width: 0;
    }
    .evidence__recordings video {
      display: block;
      width: 100%;
      max-width: 960px;
      height: auto;
      border: 1px solid var(--line-soft);
      border-radius: var(--radius-md);
      background: var(--surface-sunken);
    }
  `,
  template: `
    @if (evidence(); as kept) {
      @if (kept.screenshots.length > 0) {
        <section
          class="evidence__section"
          [attr.aria-label]="'Screenshots of ' + subject()"
        >
          <h3 class="evidence__title">Screenshots</h3>
          <ul class="evidence__shots" [attr.aria-busy]="readingShots()">
            @for (shot of kept.screenshots; track shot.file.id) {
              <li>
                <figure class="evidence__shot">
                  @let state = fileState(shot.file.id);
                  @switch (state.kind) {
                    @case ('ready') {
                      @if (urlOf(shot.file.id); as url) {
                        <a
                          class="evidence__frame"
                          [href]="url"
                          target="_blank"
                          rel="noopener"
                        >
                          <img [src]="url" [alt]="shot.label" />
                          <span class="ah-sr">, opens in a new tab</span>
                        </a>
                      }
                    }
                    @case ('reading') {
                      <div class="evidence__frame">
                        <ah-skeleton width="60%" />
                      </div>
                    }
                    @case ('gone') {
                      <div class="evidence__frame ah-hint">
                        Ahoy no longer keeps it.
                      </div>
                    }
                    @case ('failed') {
                      <div class="evidence__frame ah-hint">
                        <span>
                          Could not be read ({{ techOf(shot.file.id) }}).
                          <button
                            ahButton
                            size="sm"
                            type="button"
                            [attr.aria-label]="
                              'Try reading ' + shot.label + ' again'
                            "
                            (click)="read(shot.file)"
                          >
                            Try again
                          </button>
                        </span>
                      </div>
                    }
                  }
                  <!-- The image is named by its alt; the caption is for the eye. -->
                  <figcaption class="ah-hint" aria-hidden="true">
                    {{ shot.label }}
                  </figcaption>
                </figure>
              </li>
            }
          </ul>
        </section>
      }
      @if (kept.recordings.length > 0) {
        <section
          class="evidence__section"
          [attr.aria-label]="'Recording of ' + subject()"
        >
          <h3 class="evidence__title">
            {{ kept.recordings.length === 1 ? 'Recording' : 'Recordings' }}
          </h3>
          <span class="ah-hint"
            >The browser as Ahoy drove it, without sound. The steps above say
            what it shows.</span
          >
          <ul class="evidence__recordings">
            @for (recording of kept.recordings; track recording.file.id) {
              <li>
                @let state = fileState(recording.file.id);
                @switch (state.kind) {
                  @case ('ready') {
                    @if (urlOf(recording.file.id); as url) {
                      <video
                        controls
                        preload="metadata"
                        [src]="url"
                        [attr.aria-label]="recording.label + ' of ' + subject()"
                      ></video>
                    }
                  }
                  @case ('reading') {
                    <span class="ah-muted" role="status"
                      >Reading {{ recording.label.toLowerCase() }},
                      {{ recording.size }}…</span
                    >
                  }
                  @case ('gone') {
                    <span class="ah-hint">Ahoy no longer keeps it.</span>
                  }
                  @default {
                    @if (techOf(recording.file.id); as tech) {
                      <span class="ah-hint" role="status"
                        >Could not be read ({{ tech }}).</span
                      >
                    }
                    <button
                      ahButton="soft"
                      size="sm"
                      type="button"
                      (click)="read(recording.file)"
                    >
                      Show {{ recording.label.toLowerCase() }} ·
                      {{ recording.size }}
                    </button>
                  }
                }
                <span class="ah-hint">{{ recording.label }}</span>
              </li>
            }
          </ul>
        </section>
      }
      <span class="ah-hint"
        >Ahoy keeps {{ kept.what }} until {{ kept.keptUntil }}, then removes
        them.</span
      >
    }
  `,
})
export class EvidenceGallery {
  private readonly clock = inject(CLOCK);
  /** The object URLs made, to revoke when the gallery goes. */
  private readonly urls: string[] = [];
  private closed = false;

  /** The files the run kept. */
  readonly files = input.required<readonly EvidenceFile[]>();
  /** What the files are of, for their names: "the reproduction of PROJ-123". */
  readonly subject = input.required<string>();
  /** Reads a file's bytes. */
  readonly reader = input.required<EvidenceReader>();

  private readonly states = signal<ReadonlyMap<string, FileState>>(new Map());

  /** The screenshots and recordings by name, with the day they go; null when none is kept. */
  protected readonly evidence = computed(() =>
    evidenceView(this.files(), this.clock())
  );

  /** Whether a screenshot is being read, so that the list says it is busy. */
  protected readonly readingShots = computed(() =>
    [...this.states().values()].some((f) => f.kind === 'reading')
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.closed = true;
      for (const url of this.urls) URL.revokeObjectURL(url);
    });
    // The screenshots show as soon as the gallery does; one already read, or being read, is not read again when the
    // list is refreshed under it.
    effect(() => {
      const shots = this.evidence()?.screenshots ?? [];
      untracked(() => {
        for (const shot of shots)
          if (!this.states().has(shot.file.id)) void this.read(shot.file);
      });
    });
  }

  /** What the gallery holds of a file; one never asked for is `idle`. */
  protected fileState(id: string): FileState | { readonly kind: 'idle' } {
    return this.states().get(id) ?? { kind: 'idle' };
  }

  /** The object URL of a file that was read, or null. */
  protected urlOf(id: string): string | null {
    const state = this.states().get(id);
    return state?.kind === 'ready' ? state.url : null;
  }

  /** Why a file could not be read, as the technical line, or null. */
  protected techOf(id: string): string | null {
    const state = this.states().get(id);
    return state?.kind === 'failed' ? state.tech : null;
  }

  /** Reads a screenshot's or a recording's bytes, once at a time, and shows them through an object URL. */
  protected async read(file: EvidenceFile): Promise<void> {
    if (this.states().get(file.id)?.kind === 'reading') return;
    this.set(file.id, { kind: 'reading' });
    const read = await this.reader()(file);
    if (this.closed) return;
    if (read.kind !== 'ready') {
      this.set(file.id, read);
      return;
    }
    const url = URL.createObjectURL(read.bytes);
    this.urls.push(url);
    this.set(file.id, { kind: 'ready', url });
  }

  private set(id: string, state: FileState): void {
    const states = new Map(this.states());
    states.set(id, state);
    this.states.set(states);
  }
}

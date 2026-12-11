import { Component, computed, inject, input } from '@angular/core';
import { ApiClient } from '@core/api/api-client';
import { evidenceRead } from '@core/api/evidence-read';
import type { DefectReproduction } from '@core/api/types';
import {
  DEFECT_WATCH_ACTOR,
  reproductionView,
  type ReproductionTone,
} from '@domain/defects';
import type { EvidenceReader } from '@domain/browser-runs';
import { BrowserReports } from '@ui/evidence/browser-reports';
import { EvidenceGallery } from '@ui/evidence/evidence-gallery';
import { AiuPipe } from '@ui/pipes/aiu.pipe';
import { RelativePipe } from '@ui/pipes/relative.pipe';

/** The tag classes of a reproduction's verdict: the accent for one that reproduced, an outline for no clear answer. */
export function reproductionTagClass(tone: ReproductionTone): string {
  if (tone === 'reproduced') return 'ah-tag ah-tag--accent';
  return tone === 'not_reproduced' ? 'ah-tag' : 'ah-tag ah-tag--outline';
}

/**
 * The detail row of a defect's latest reproduction (`ahoy-hosted` design §5 "Defect reproduction"): the verdict and
 * why, the steps the agent took and what it saw after each, what the browser reported, and the screenshots it took
 * and, when the defect was reproduced, the recording of the browser (`ah-evidence-gallery`). Everything the agent wrote
 * is untrusted text and shows as text.
 */
@Component({
  selector: 'ah-reproduction-details',
  imports: [AiuPipe, BrowserReports, EvidenceGallery, RelativePipe],
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
      padding: 6px 0 10px;
      white-space: normal;
    }
    .reproduction__facts {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 24px;
      margin: 0;
    }
    .reproduction__facts dt,
    .reproduction__title {
      margin: 0;
      color: var(--ink-muted);
      font-size: 11px;
      font-weight: 600;
    }
    .reproduction__facts dd {
      margin: 2px 0 0;
      overflow-wrap: anywhere;
    }
    .reproduction__wide {
      flex-basis: 100%;
    }
    .reproduction__note {
      margin: -8px 0 0;
    }
    .reproduction__section {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
      padding-top: 12px;
      border-top: 1px solid var(--line-soft);
    }
    .reproduction__steps {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin: 0;
      padding-left: 20px;
      overflow-wrap: anywhere;
    }
    .reproduction__saw {
      display: block;
      color: var(--ink-muted);
    }
  `,
  template: `
    <dl class="reproduction__facts">
      <div>
        <dt>Verdict</dt>
        <dd>
          <span [class]="tagClass()">{{ view().label }}</span>
        </dd>
      </div>
      <div>
        <dt>Environment</dt>
        <dd>{{ reproduction().environment }}</dd>
      </div>
      <div>
        <dt>Asked by</dt>
        <dd>{{ askedBy() }} · {{ reproduction().startedAt | ahRelative }}</dd>
      </div>
      <div>
        <dt>Spent</dt>
        <dd>{{ reproduction().nanoAiu | ahAiu: 2 }} AIU</dd>
      </div>
      @if (why(); as text) {
        <div class="reproduction__wide">
          <dt>Why</dt>
          <dd>{{ text }}</dd>
        </div>
      }
    </dl>
    @if (!reproduction().current) {
      <p class="ah-hint reproduction__note">
        The defect changed in Jira since: this is what Ahoy saw for the version
        before.
      </p>
    }

    @if (steps().length > 0) {
      <section
        class="reproduction__section"
        [attr.aria-label]="'Steps of the reproduction of ' + defectKey()"
      >
        <h3 class="reproduction__title">Steps</h3>
        <ol class="reproduction__steps">
          @for (step of steps(); track $index) {
            <li>
              {{ step.action }}
              @if (step.saw) {
                <span class="reproduction__saw">Saw: {{ step.saw }}</span>
              }
            </li>
          }
        </ol>
      </section>
    }

    @if (reproduction().evidence.length > 0) {
      <ah-evidence-gallery
        [files]="reproduction().evidence"
        [subject]="'the reproduction of ' + defectKey()"
        [reader]="reader"
      />
    } @else if (reproduction().result !== null) {
      <span class="ah-hint"
        >No screenshot or recording is kept for this reproduction.</span
      >
    }

    <ah-browser-reports
      [consoleErrors]="reproduction().result?.consoleErrors ?? []"
      [failedRequests]="reproduction().result?.failedRequests ?? []"
      [apiRequests]="reproduction().result?.apiRequests ?? []"
      [subject]="'the reproduction of ' + defectKey()"
    />
  `,
})
export class ReproductionDetails {
  private readonly api = inject(ApiClient);

  /** The defect's Jira key: the evidence is read under it. */
  readonly defectKey = input.required<string>();
  /** The defect's latest reproduction, as the list has it. */
  readonly reproduction = input.required<DefectReproduction>();

  protected readonly view = computed(
    () =>
      reproductionView(this.reproduction()) ?? {
        label: '—',
        tone: 'inconclusive' as const,
        detail: '',
      }
  );
  protected readonly tagClass = computed(() =>
    reproductionTagClass(this.view().tone)
  );
  /** Who asked for it: "Ahoy" for the watch, else the person's name or id. */
  protected readonly askedBy = computed(() => {
    const { startedBy, startedByName } = this.reproduction();
    return startedBy === DEFECT_WATCH_ACTOR
      ? 'Ahoy'
      : (startedByName ?? startedBy);
  });
  protected readonly why = computed(
    () => this.reproduction().result?.why.trim() ?? ''
  );
  protected readonly steps = computed(
    () => this.reproduction().result?.steps ?? []
  );
  /** Reads a screenshot's or a recording's bytes under the defect. */
  protected readonly reader: EvidenceReader = async (file) =>
    evidenceRead(await this.api.getDefectEvidence(this.defectKey(), file));
}

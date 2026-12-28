import { Component, computed, inject } from '@angular/core';
import { formatMetricsAiu, formatSeconds } from '@domain/metrics';
import { IMPLEMENTATION_MODE_LABELS } from '@domain/implementation-mode';
import { EmptyState } from '@ui/empty-state/empty-state';
import { Panel, PanelBody, PanelHead } from '@ui/panel/panel';
import { Table } from '@ui/table/table';
import { MetricsStore } from './metrics-store';

/**
 * "Implementation modes" (`ahoy-hosted` D27, the trial): the period's stories implemented one run per work package
 * beside those a session implemented, each measured from its first implementation run to its first arrival at the
 * delivery gate. The session is kept only if it wins on at least two of these, so they are shown side by side and
 * never as one score. Read from the report the page already has; absent from a server older than sessions, when the
 * panel is not shown. Read-only, 0 AIU.
 */
@Component({
  selector: 'ah-metrics-implementation-modes',
  imports: [EmptyState, Panel, PanelBody, PanelHead, Table],
  styleUrl: './metrics.scss',
  template: `
    @if (modes(); as rows) {
      <ah-panel>
        <ah-panel-head
          heading="Implementation modes"
          subtitle="Stories whose implementation started in the period, from their first implementation run to the delivery gate."
        />
        @if (empty()) {
          <ah-panel-body>
            <ah-empty-state
              heading="No implementation started in this period"
            />
            <p class="note">
              Choose Session on Set sail, or on a voyage's Models tab, to
              compare it with one run per work package.
            </p>
          </ah-panel-body>
        } @else {
          <div class="scroll">
            <table ahTable aria-label="Implementation modes side by side">
              <thead>
                <tr>
                  <th scope="col">Mode</th>
                  <th scope="col" class="num">Stories</th>
                  <th scope="col" class="num">At the delivery gate</th>
                  <th scope="col" class="num">Median time to the gate</th>
                  <th scope="col" class="num">AIU</th>
                  <th scope="col" class="num">Median AIU per story</th>
                  <th scope="col" class="num">CI fixes</th>
                  <th scope="col" class="num">Rework rounds</th>
                  <th scope="col" class="num">Review findings</th>
                </tr>
              </thead>
              <tbody>
                @for (m of rows; track m.mode) {
                  <tr>
                    <th scope="row">{{ m.label }}</th>
                    <td class="num">{{ m.stories }}</td>
                    <td class="num">{{ m.atDeliveryGate }}</td>
                    <td class="num">{{ m.time }}</td>
                    <td class="num">{{ m.aiu }}</td>
                    <td class="num">{{ m.medianAiu }}</td>
                    <td class="num">{{ m.ciFixes }}</td>
                    <td class="num">{{ m.reworkRounds }}</td>
                    <td class="num">{{ m.findings }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <ah-panel-body>
            <p class="note">
              A story counts as Session when at least one session implemented
              it; one in session mode that always ran one package at a time
              counts as Standard. AIU is its implementation and review runs'.
              The session is kept only if it does better on at least two of
              time, AIU, CI fixes, rework rounds and findings.
            </p>
          </ah-panel-body>
        }
      </ah-panel>
    }
  `,
})
export class MetricsImplementationModes {
  private readonly store = inject(MetricsStore);

  /** Each mode's row in words; null while the report is not read, or when the server sends no modes. */
  protected readonly modes = computed(() => {
    const modes = this.store.report()?.implementationModes;
    if (modes === undefined) return null;
    return modes.map((m) => ({
      mode: m.mode,
      label: IMPLEMENTATION_MODE_LABELS[m.mode],
      stories: m.stories,
      atDeliveryGate: m.atDeliveryGate,
      time: formatSeconds(m.medianSecondsToDeliveryGate),
      aiu: formatMetricsAiu(m.nanoAiu),
      medianAiu:
        m.medianNanoAiu === null ? '—' : formatMetricsAiu(m.medianNanoAiu),
      ciFixes: m.ciFixes,
      reworkRounds: m.reworkRounds,
      findings: m.findings,
    }));
  });

  /** No story of either mode started its implementation in the period. */
  protected readonly empty = computed(() =>
    (this.modes() ?? []).every((m) => m.stories === 0)
  );
}

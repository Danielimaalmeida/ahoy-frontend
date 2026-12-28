import { Component, computed, effect, inject, untracked } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { isUnreachable, type ApiError } from '@core/api/api-error';
import {
  METRICS_TABLES,
  type MetricsFormat,
  type MetricsTable,
} from '@core/api/types';
import { isMetricsPeriod, METRICS_PERIODS } from '@domain/metrics';
import { Banner } from '@ui/banner/banner';
import { Button } from '@ui/button/button';
import { PageHeader } from '@ui/page-header/page-header';
import { SectionTabs, type SectionTab } from '@ui/section-tabs/section-tabs';
import { Filter } from '@ui/toolbar/toolbar';
import { Skeleton } from '@ui/skeleton/skeleton';
import { MetricsStore } from './metrics-store';

/** The sections of the Metrics page, one route each. */
export const METRICS_SECTIONS: readonly SectionTab[] = [
  { id: 'overview', label: 'Overview', link: '/metrics', exact: true },
  { id: 'trends', label: 'Trends', link: '/metrics/trends' },
  { id: 'cost', label: 'Cost', link: '/metrics/cost' },
  { id: 'halts', label: 'Halts & errors', link: '/metrics/halts' },
  { id: 'gates', label: 'Gates & human wait', link: '/metrics/gates' },
];

const PERIOD_TABS: readonly SectionTab[] = METRICS_PERIODS.map((days) => ({
  id: String(days),
  label: `Last ${days} days`,
}));

/** The words of each export table in the select. */
const TABLE_LABELS: Readonly<Record<MetricsTable, string>> = {
  runs: 'Runs',
  halts: 'Halts',
  gates: 'Gate verdicts',
  errors: 'Errors',
  waits: 'Waits on people',
  implementation: 'Implementation modes',
};

/** Why the metrics could not be read, in words. A tooling failure is never a verdict about the harness. */
export function metricsFailure(error: ApiError): {
  readonly heading: string;
  readonly tech: string;
} {
  switch (error.kind) {
    case 'invalid_response':
      return {
        heading:
          'Ahoy sent metrics this page cannot read, so it shows none rather than guess',
        tech: `invalid_response · ${error.what}`,
      };
    case 'network':
      return {
        heading: "Can't reach Ahoy",
        tech:
          error.status === undefined ? 'network' : `${error.status} · network`,
      };
    case 'problem':
      return {
        heading:
          error.status === 401
            ? 'Sign-in needed'
            : isUnreachable(error)
              ? "Can't reach Ahoy"
              : (error.detail ?? error.title),
        tech: `${error.status} · ${error.code}`,
      };
  }
}

/**
 * Metrics: where the harness spends AIU, where voyages stop and which errors repeat. The shell holds the period, the
 * filters and the export, and provides the `MetricsStore` its five sections read. Read-only, 0 AIU.
 */
@Component({
  selector: 'ah-metrics-shell',
  imports: [
    ReactiveFormsModule,
    RouterOutlet,
    Banner,
    Button,
    Filter,
    PageHeader,
    SectionTabs,
    Skeleton,
  ],
  providers: [MetricsStore],
  styleUrl: './metrics.scss',
  template: `
    <div class="metrics">
      <ah-page-header
        heading="Metrics"
        description="Where the harness spends AIU, where voyages stop and which errors repeat. Read-only, built from runs, gates and events."
        [tabs]="true"
      >
        <!-- The export is of the period, which the Trends section does not show. -->
        @if (!onTrends()) {
          <div
            ahPageActions
            class="metrics__export"
            role="group"
            aria-label="Export"
          >
            <ah-filter label="Table" controlId="metrics-table">
              <select
                id="metrics-table"
                class="ah-input"
                aria-label="Table to export"
                [formControl]="table"
              >
                @for (t of tables; track t) {
                  <option [value]="t">{{ tableLabels[t] }}</option>
                }
              </select>
            </ah-filter>
            <button
              ahButton
              type="button"
              [disabled]="saving()"
              (click)="exportAs('csv')"
            >
              Export CSV
            </button>
            <button
              ahButton
              type="button"
              [disabled]="saving()"
              (click)="exportAs('json')"
            >
              Export JSON
            </button>
          </div>
        }
        <ah-section-tabs
          ahPageTabs
          variant="page"
          label="Metrics sections"
          [items]="sections"
        />
      </ah-page-header>

      <div
        class="metrics__filters"
        role="group"
        aria-label="Filter the metrics"
      >
        @if (!onTrends()) {
          <ah-section-tabs
            variant="pill"
            label="Period"
            [items]="periodTabs"
            [selected]="period()"
            (selectedChange)="choosePeriod($event)"
          />
        }
        <form
          class="metrics__form"
          [formGroup]="filters"
          (change)="applyFilters()"
          (ngSubmit)="applyFilters()"
        >
          <ah-filter label="Owner" controlId="metrics-owner">
            <input
              id="metrics-owner"
              class="ah-input metrics__text"
              type="text"
              aria-label="Owner"
              placeholder="everyone"
              formControlName="owner"
              (keydown.enter)="$event.preventDefault(); applyFilters()"
            />
          </ah-filter>
          <ah-filter label="Repository" controlId="metrics-repo">
            <input
              id="metrics-repo"
              class="ah-input metrics__text"
              type="text"
              aria-label="Repository"
              placeholder="all"
              formControlName="repo"
              (keydown.enter)="$event.preventDefault(); applyFilters()"
            />
          </ah-filter>
          <ah-filter label="Model" controlId="metrics-model">
            <select
              id="metrics-model"
              class="ah-input"
              aria-label="Model"
              formControlName="model"
            >
              <option value="">all</option>
              @for (m of store.models(); track m) {
                <option [value]="m">{{ m }}</option>
              }
            </select>
          </ah-filter>
        </form>
      </div>

      <p class="metrics__status" role="status">{{ exportLine() }}</p>

      @if (!onTrends()) {
        @if (failure(); as f) {
          <ah-banner variant="error" [heading]="f.heading" [tech]="f.tech">
            Nothing changed in Ahoy.
            <button ahButton size="sm" type="button" (click)="store.load()">
              Try again
            </button>
          </ah-banner>
        } @else if (store.report() === null) {
          <div
            class="metrics__loading"
            aria-busy="true"
            aria-label="Loading metrics"
          >
            <ah-skeleton [height]="88" />
            <ah-skeleton [height]="240" />
          </div>
        }
      }
      <!-- One outlet, always there, so a section is not created twice when the URL settles. Trends reads its own answer
           and says itself when it cannot; the other sections are hidden while their report fails or is read. -->
      <div
        [hidden]="
          !onTrends() && (failure() !== null || store.report() === null)
        "
      >
        <router-outlet />
      </div>
    </div>
  `,
})
export class MetricsShell {
  protected readonly store = inject(MetricsStore);
  private readonly router = inject(Router);
  protected readonly sections = METRICS_SECTIONS;
  protected readonly periodTabs = PERIOD_TABS;
  protected readonly tables = METRICS_TABLES;
  protected readonly tableLabels = TABLE_LABELS;

  protected readonly table = new FormControl<MetricsTable>('runs', {
    nonNullable: true,
  });
  protected readonly filters = new FormGroup({
    owner: new FormControl('', { nonNullable: true }),
    repo: new FormControl('', { nonNullable: true }),
    model: new FormControl('', { nonNullable: true }),
  });

  protected readonly period = computed(() => String(this.store.period()));
  /** Whether the Trends section is open: its weeks replace the period, so the period's tabs are hidden. */
  protected readonly onTrends = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.isTrends())
    ),
    { initialValue: this.isTrends() }
  );
  protected readonly failure = computed(() => {
    const error = this.store.error();
    return error === null ? null : metricsFailure(error);
  });
  protected readonly saving = computed(
    () => this.store.exported().kind === 'saving'
  );
  protected readonly exportLine = computed(() => {
    const state = this.store.exported();
    switch (state.kind) {
      case 'idle':
        return '';
      case 'saving':
        return `Exporting ${TABLE_LABELS[state.table].toLowerCase()}…`;
      case 'saved':
        return `Saved ${state.filename}. Story text and agent output are not included.`;
      case 'failed':
        return `The export failed: ${metricsFailure(state.error).heading}.`;
    }
  });

  constructor() {
    // The period's report is read for the sections that show it, not for Trends.
    effect(() => {
      if (!this.onTrends()) untracked(() => void this.store.ensureReport());
    });
  }

  private isTrends(): boolean {
    return (
      this.router.url.split(/[?#]/)[0]?.endsWith('/metrics/trends') ?? false
    );
  }

  protected choosePeriod(id: string | null): void {
    const days = Number(id);
    if (isMetricsPeriod(days)) void this.store.setPeriod(days);
  }

  /** Applies the filters as soon as one changes: a select at once, a text field when it is left or Enter is pressed. */
  protected applyFilters(): void {
    void this.store.setFilters(
      this.filters.getRawValue(),
      this.onTrends() ? 'trends' : 'report'
    );
  }

  protected exportAs(format: MetricsFormat): void {
    void this.store.export(this.table.value, format);
  }
}

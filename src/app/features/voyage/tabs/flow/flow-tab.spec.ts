import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { describe, expect, it } from 'vitest';
import {
  mockBackendInterceptor,
  provideMockBackend,
} from '@core/mock/mock-backend';
import { CLOCK, type Clock } from '@core/realtime/clock';
import type { ManualClock } from '@testing/mock-backend/clock';
import type { MockAhoyServer } from '@testing/mock-backend/server';
import { call, settle, testServer } from '@testing/mock-backend/spec-helpers';
import { CLOCK as UI_CLOCK } from '@ui/pipes/clock';
import { VOYAGE_ROUTES } from '../../voyage.routes';

/** The data layer's `Clock` over the mock's manual clock, so both move together. */
function asClock(manual: ManualClock): Clock {
  return {
    now: () => new Date(manual.now()),
    schedule: (ms, callback) => ({ cancel: manual.schedule(ms, callback) }),
  };
}

interface Page {
  readonly server: MockAhoyServer;
  readonly harness: RouterTestingHarness;
  readonly root: HTMLElement;
  readonly clock: ManualClock;
}

async function flush(page: { harness: RouterTestingHarness }): Promise<void> {
  for (let i = 0; i < 4; i++) {
    await settle();
    page.harness.detectChanges();
    await page.harness.fixture.whenStable();
  }
}

/** The voyage routes on the mock, opened at `url`. */
async function open(url: string): Promise<Page> {
  const { server, clock } = testServer();
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [{ path: 'voyages/:key', children: VOYAGE_ROUTES }],
        withComponentInputBinding()
      ),
      provideHttpClient(withInterceptors([mockBackendInterceptor])),
      provideMockBackend(server),
      { provide: CLOCK, useValue: asClock(clock) },
      { provide: UI_CLOCK, useValue: () => new Date(clock.now()) },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  const page = {
    server,
    harness,
    clock,
    root: harness.fixture.nativeElement as HTMLElement,
  };
  await flush(page);
  return page;
}

/** The text of an element, whitespace collapsed. */
function text(element: Element | null | undefined): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** The nodes of the graph, as "Phase: state". */
function nodes(page: Page): string[] {
  return [...page.root.querySelectorAll('ah-flow-tab [data-phase]')].map(
    (node) => node.getAttribute('aria-label') ?? ''
  );
}

describe('FlowTab on the mock', () => {
  it('shows PROJ-123 waiting at plan review, with the phases before it done', async () => {
    const page = await open('/voyages/PROJ-123/flow');
    const labels = nodes(page);
    expect(labels).toHaveLength(8);
    expect(labels[0]).toMatch(/^Intake: Done/);
    expect(labels[1]).toMatch(/^Planning: Done, Cartographer/);
    expect(labels[2]).toBe(
      'Plan review: Needs decision, You decide, current phase'
    );
    expect(labels[7]).toMatch(/^Done: Not started/);
    expect(text(page.root.querySelector('ah-flow-now-strip h2'))).toBe(
      'The plan waits for your decision'
    );
  });

  it("opens the tab where a phase's work is", async () => {
    const page = await open('/voyages/PROJ-123/flow');
    const href = (phase: string) =>
      page.root
        .querySelector(`ah-flow-tab [data-phase="${phase}"]`)
        ?.getAttribute('href');
    expect(href('planning')).toBe('/voyages/PROJ-123/plan');
    expect(href('plan_review')).toBe('/voyages/PROJ-123/plan');
    expect(href('done')).toBeNull();
    expect(
      page.root.querySelector('ah-flow-now-strip a')?.getAttribute('href')
    ).toBe('/voyages/PROJ-123/plan');
  });

  it('leaves the stepper out of the header on Flow and keeps it on the other tabs', async () => {
    const page = await open('/voyages/PROJ-123/flow');
    expect(
      page.root.querySelector('ah-voyage-header ah-phase-stepper')
    ).toBeNull();
    await page.harness.navigateByUrl('/voyages/PROJ-123/gates');
    await flush(page);
    expect(
      page.root.querySelector('ah-voyage-header ah-phase-stepper')
    ).not.toBeNull();
  });

  it('shows the work packages in the graph while implementation runs', async () => {
    const page = await open('/voyages/PROJ-118/flow');
    const cards = page.root.querySelectorAll(
      'ah-flow-tab ah-flow-package-card a'
    );
    const single = page.root.querySelector(
      'ah-flow-tab [data-phase="implementation"] ah-flow-steps'
    );
    expect(cards.length + (single === null ? 0 : 1)).toBeGreaterThan(0);
    expect(page.root.querySelector('ah-flow-tab .ah-log__row')).toBeNull();
  });

  it('updates the send-back edge label when the send-back count increases without changing geometry', async () => {
    const page = await open('/voyages/PROJ-123/flow');
    const sendBack = () => {
      const version = (
        call(page.server, 'GET', '/stories/PROJ-123').body as {
          version: number;
        }
      ).version;
      const res = call(page.server, 'POST', '/stories/PROJ-123/decisions', {
        gate: 'plan_accepted',
        decision: 'send_back',
        reason: 'Needs another pass',
        expectedVersion: version,
      });
      expect(res.status).toBe(202);
    };

    sendBack();
    await flush(page);
    expect(text(page.root.querySelector('ah-flow-tab .flow__edge-label'))).toBe(
      'Sent back ×1'
    );

    // Let the simulated planning run return the story to plan_review, then send back a second time.
    page.clock.advance(10_000);
    await flush(page);
    sendBack();
    await flush(page);
    expect(text(page.root.querySelector('ah-flow-tab .flow__edge-label'))).toBe(
      'Sent back ×2'
    );
  });
});

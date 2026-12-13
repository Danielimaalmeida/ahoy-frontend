import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ok } from '@core/api/api-error';
import type { Story, StoryEvaluation } from '@core/api/types';
import { aStory } from '@core/realtime/testing/events';
import { FakeApi } from '@core/realtime/testing/fake-api';
import { FakeClock, settle } from '@core/realtime/testing/fake-clock';
import { FakeFetch } from '@core/realtime/testing/fake-fetch';
import { provideFakes } from '@core/realtime/testing/providers';
import evaluateSlotLease from '@testing/fixtures/evaluateSlotLease.json';
import getStoryEvaluations from '@testing/fixtures/getStoryEvaluations.json';
import { CLOCK } from '@ui/pipes/clock';
import { beforeEach, describe, expect, it } from 'vitest';
import { AcceptanceEvaluations } from '../context/acceptance-evaluations';
import { VoyageContext } from '../context/voyage-context';
import { EvaluationCard } from './evaluation-card';
import { resultBadgeClass } from './evaluation-details';

const ENDED = getStoryEvaluations.evaluations[0] as StoryEvaluation;
const INCONCLUSIVE = getStoryEvaluations.evaluations[1] as StoryEvaluation;
const QUEUED = evaluateSlotLease as StoryEvaluation;

describe('resultBadgeClass', () => {
  it('maps each evaluation tone to its semantic ah-badge class', () => {
    expect(resultBadgeClass('passed')).toBe('ah-badge ah-badge--done');
    expect(resultBadgeClass('failed')).toBe('ah-badge ah-badge--halted');
    expect(resultBadgeClass('not_testable')).toBe('ah-badge ah-badge--input');
    expect(resultBadgeClass('inconclusive')).toBe('ah-badge ah-badge--input');
    expect(resultBadgeClass('busy')).toBe('ah-badge ah-badge--running');
    expect(resultBadgeClass(null)).toBe('ah-badge ah-badge--queued');
  });
});

describe('EvaluationCard', () => {
  let api: FakeApi;
  let story: Story;
  let evaluations: StoryEvaluation[];
  let fixture: ComponentFixture<EvaluationCard>;

  beforeEach(() => {
    api = new FakeApi();
    story = aStory('PROJ-123', {
      phase: 'delivery_gate',
      status: 'awaiting_decision',
    });
    evaluations = [ENDED, INCONCLUSIVE];
    const net = new FakeFetch();
    net.stream();
    api
      .on('getStory', () => Promise.resolve(ok(story)))
      .on('getStoryState', (key) =>
        Promise.resolve(ok({ key, version: story.version, state: {} }))
      )
      .on('listStoryRuns', () => Promise.resolve(ok([])))
      .on('listQuestions', () => Promise.resolve(ok([])))
      .on('listGateRecords', () => Promise.resolve(ok([])))
      .on('getStoryModels', (key) =>
        Promise.resolve(
          ok({ storyKey: key, version: story.version, slots: [] })
        )
      )
      .on('listStoryEvents', () =>
        Promise.resolve(ok({ items: [], lastEventId: null }))
      )
      .on('getStoryEvaluations', (key) =>
        Promise.resolve(
          ok({ key, evaluate: { leaseId: null, reason: null }, evaluations })
        )
      )
      .on('getEvaluationEvidence', () =>
        Promise.resolve(ok(new Blob(['png'], { type: 'image/png' })))
      )
      .on('getEvaluationFile', () =>
        Promise.resolve(ok(new Blob(['[]'], { type: 'application/json' })))
      );
    TestBed.configureTestingModule({
      providers: [
        ...provideFakes({ api, clock: new FakeClock(), net }),
        provideRouter([]),
        { provide: CLOCK, useValue: () => new Date('2026-12-05T10:35:05Z') },
        VoyageContext,
        AcceptanceEvaluations,
      ],
    });
  });

  async function render(): Promise<HTMLElement> {
    TestBed.inject(VoyageContext).open('PROJ-123');
    fixture = TestBed.createComponent(EvaluationCard);
    for (let i = 0; i < 4; i++) {
      await settle();
      await fixture.whenStable();
    }
    return fixture.nativeElement as HTMLElement;
  }

  const text = (element: Element | null | undefined): string =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

  /** The non-empty text of each child element, joined by a space. */
  const parts = (element: Element | null): string =>
    [...(element?.children ?? [])]
      .map((child) => text(child))
      .filter((part) => part !== '')
      .join(' ');

  it('shows the newest evaluation with collapsed criteria by default, expand/collapse all, and filter chips', async () => {
    evaluations = [
      {
        ...ENDED,
        commits: Object.fromEntries(Object.entries(ENDED.commits).reverse()),
      },
    ];
    const root = await render();
    expect(text(root.querySelector('h2'))).toBe('Acceptance evaluation');
    expect(text(root.querySelector('.evaluations__head .ah-badge'))).toBe(
      'Failed'
    );
    expect(text(root.querySelector('.evaluation__why'))).toBe(
      'In slot-1: AC-2 failed: the filter was saved without a name.'
    );
    expect(text(root.querySelector('.eval-tally'))).toContain('1 passed');
    expect(text(root.querySelector('.eval-tally'))).toContain('1 failed');
    expect(text(root.querySelector('.eval-tally'))).toContain('1 not testable');
    expect(
      [...root.querySelectorAll('.eval-commit')].map((el) => text(el))
    ).toEqual(['example-api 3f2a9c1', 'example-web 9c1d0e7']);

    // All criteria start collapsed on compact rows.
    const heads = [
      ...root.querySelectorAll<HTMLButtonElement>('.ac-item__head'),
    ];
    expect(heads).toHaveLength(3);
    expect(
      heads.every((h) => h.getAttribute('aria-expanded') === 'false')
    ).toBe(true);
    expect(root.querySelector('.ac-item__body')).toBeNull();
    expect(heads.map((h) => parts(h))).toEqual([
      'AC-1 A signed-in person sees their saved filters on the orders page. Passed',
      'AC-2 Saving a filter with an empty name shows a message under the name field. Failed',
      'AC-3 The filters can be exported as a CSV file. Not testable',
    ]);

    // Expanding all criteria reveals explanations and steps.
    const expandAll = [
      ...root.querySelectorAll<HTMLButtonElement>('.eval-section__head button'),
    ].find((b) => text(b) === 'Expand all')!;
    expandAll.click();
    fixture.detectChanges();
    expect(text(expandAll)).toBe('Collapse all');
    expect(text(root)).toContain(
      'No message was shown and a filter without a name appeared in the list.'
    );
    const steps = root.querySelectorAll('.evaluation__criteria details');
    expect(steps).toHaveLength(2);
    expect(text(steps[1]?.querySelector('summary'))).toBe('Steps (2) for AC-2');
    expect(text(steps[1])).toContain('Saw: A third filter with no name');

    // Filter chip narrows visible criteria.
    const failedChip = [
      ...root.querySelectorAll<HTMLButtonElement>('.eval-chip'),
    ].find((c) => text(c) === 'Failed (1)')!;
    failedChip.click();
    fixture.detectChanges();
    expect(root.querySelectorAll('.ac-item')).toHaveLength(1);
    expect(text(root.querySelector('.ac-item__id'))).toBe('AC-2');
  });

  it('collapses evidence by default with a compact summary and reads evidence only once expanded', async () => {
    const root = await render();
    expect(text(root)).toContain('TypeError: name is undefined');
    expect(text(root)).toContain(
      'POST https://slot-1.example.com/api/filters · 500'
    );
    const calls = [
      ...root.querySelectorAll('.reports__list:last-of-type li'),
    ].map((li) => text(li).replace(/^\d\d:\d\d · /u, ''));
    expect(calls).toEqual([
      'admin · GET https://slot-1.example.com/api/filters · 200',
      'no-roles · DELETE https://slot-1.example.com/api/filters/7 · no answer · without a token',
    ]);
    const evBtn = root.querySelector<HTMLButtonElement>(
      '.evidence-disclosure__head'
    )!;
    expect(evBtn.getAttribute('aria-expanded')).toBe('false');
    expect(text(evBtn)).toContain('1 screenshot');
    expect(api.callsOf('getEvaluationEvidence')).toHaveLength(0);

    evBtn.click();
    for (let i = 0; i < 4; i++) {
      await settle();
      await fixture.whenStable();
    }
    expect(evBtn.getAttribute('aria-expanded')).toBe('true');
    expect(
      api.callsOf('getEvaluationEvidence').map((c) => c.args)
    ).toContainEqual(['PROJ-123', ENDED.evidence[0]!.id]);
  });

  it('lists the test files the evaluation uploaded, beside the criterion that used them, and downloads a kept copy', async () => {
    const saved: string[] = [];
    const create = URL.createObjectURL;
    const revoke = URL.revokeObjectURL;
    URL.createObjectURL = () => 'blob:file';
    URL.revokeObjectURL = () => undefined;
    const listener = (event: Event) => {
      if (event.target instanceof HTMLAnchorElement) {
        saved.push(event.target.download);
        event.preventDefault();
      }
    };
    document.addEventListener('click', listener, true);
    try {
      evaluations = [ENDED];
      const root = await render();
      const section = root.querySelector(
        '[aria-label="Test files the evaluation in slot-1 used"]'
      );
      const row = section?.querySelector('ah-evaluation-file') ?? null;
      expect(parts(row)).toBe(
        `saved-filters.json From the library · application/json · 64 B · SHA-256 a3f1c2d4e5b6…SHA-256 ${ENDED.files[0]!.sha256} Download`
      );
      expect(text(row?.querySelector('.ah-sr') ?? null)).toBe(
        `SHA-256 ${ENDED.files[0]!.sha256}`
      );
      root.querySelector<HTMLButtonElement>('.ac-item__head')!.click();
      fixture.detectChanges();
      const used = root.querySelector('[aria-label="Files uploaded for AC-1"]');
      expect(parts(used?.querySelector('ah-evaluation-file') ?? null)).toBe(
        `saved-filters.json From the library · application/json · 64 B · SHA-256 a3f1c2d4e5b6…SHA-256 ${ENDED.files[0]!.sha256} Download`
      );
      [...(used?.querySelectorAll('button') ?? [])][0]!.click();
      for (let i = 0; i < 3; i++) {
        await settle();
        await fixture.whenStable();
      }
      expect(api.callsOf('getEvaluationFile').map((c) => c.args)).toEqual([
        ['PROJ-123', ENDED.files[0]!.id],
      ]);
      expect(saved).toEqual(['saved-filters.json']);
    } finally {
      document.removeEventListener('click', listener, true);
      URL.createObjectURL = create;
      URL.revokeObjectURL = revoke;
    }
  });

  it('collapses the whole card to a compact header bar with an inline tally', async () => {
    evaluations = [ENDED];
    const root = await render();
    const toggle = root.querySelector<HTMLButtonElement>(
      '.evaluations__toggle'
    )!;
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(root.querySelector('ah-evaluation-details')).not.toBeNull();

    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(root.querySelector('ah-evaluation-details')).toBeNull();
    expect(text(root.querySelector('.evaluations__tally-pill'))).toBe(
      '1 passed, 1 failed, 1 not testable'
    );
  });

  it('says an evaluation in progress is under way, with no results yet', async () => {
    evaluations = [QUEUED, ENDED];
    const root = await render();
    expect(text(root.querySelector('.evaluations__head .ah-badge'))).toBe(
      'Evaluating…'
    );
    expect(text(root.querySelector('[role="status"]'))).toContain(
      'Ahoy is trying each acceptance criterion in slot-1.'
    );
    expect(
      root.querySelectorAll('.evaluation__criteria .ah-badge')
    ).toHaveLength(0);
    expect(text(root)).not.toContain('No screenshot or recording');
  });

  it('says an evaluation stopped with the lease is inconclusive, and that it kept nothing', async () => {
    evaluations = [INCONCLUSIVE];
    const root = await render();
    expect(text(root.querySelector('.evaluations__head .ah-badge'))).toBe(
      'Inconclusive'
    );
    expect(text(root.querySelector('.evaluation__why'))).toBe(
      'In slot-2: The lease on slot-2 ended: it was released.'
    );
    expect(text(root.querySelector('.ac-item__head'))).toContain('No result');
    expect(text(root)).toContain(
      'No screenshot or recording is kept for this evaluation.'
    );
  });

  it('lists the earlier evaluations and shows one in full, reading its evidence only when opened and expanded', async () => {
    evaluations = [QUEUED, ENDED];
    const root = await render();
    const earlier = [
      ...root.querySelectorAll('[aria-label="Earlier evaluations"] > li'),
    ];
    expect(earlier).toHaveLength(1);
    expect(parts(earlier[0]!.querySelector('summary'))).toMatch(
      /^Failed In slot-1 · .+ · asked by Alex Example$/
    );
    expect(earlier[0]!.querySelector('ah-evaluation-details')).toBeNull();
    expect(api.callsOf('getEvaluationEvidence')).toHaveLength(0);

    const details = earlier[0]!.querySelector('details')!;
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    for (let i = 0; i < 4; i++) {
      await settle();
      await fixture.whenStable();
    }
    expect(earlier[0]!.querySelector('ah-evaluation-details')).not.toBeNull();
    expect(api.callsOf('getEvaluationEvidence')).toHaveLength(0);

    earlier[0]!
      .querySelector<HTMLButtonElement>('.evidence-disclosure__head')!
      .click();
    for (let i = 0; i < 4; i++) {
      await settle();
      await fixture.whenStable();
    }
    expect(
      api.callsOf('getEvaluationEvidence').map((c) => c.args)
    ).toContainEqual(['PROJ-123', ENDED.evidence[0]!.id]);
  });

  it('shows nothing while the story has no evaluation', async () => {
    evaluations = [];
    const root = await render();
    expect(root.querySelector('h2')).toBeNull();
  });

  it('resets local criteria filter state when a newer evaluation run replaces the latest one', async () => {
    evaluations = [ENDED];
    const root = await render();
    const pills = [...root.querySelectorAll<HTMLButtonElement>('.eval-chip')];
    const failedPill = pills.find((p) => text(p).startsWith('Failed'));
    expect(failedPill).toBeDefined();
    failedPill!.click();
    fixture.detectChanges();
    expect(failedPill!.getAttribute('aria-pressed')).toBe('true');

    const nextRun: StoryEvaluation = { ...ENDED, runId: 'eval-run-next' };
    evaluations = [nextRun, ENDED];
    await TestBed.inject(AcceptanceEvaluations).load();
    for (let i = 0; i < 4; i++) {
      await settle();
      await fixture.whenStable();
    }
    const allPill = [
      ...root.querySelectorAll<HTMLButtonElement>('.eval-chip'),
    ].find((p) => text(p).startsWith('All'));
    expect(allPill?.getAttribute('aria-pressed')).toBe('true');
  });
});

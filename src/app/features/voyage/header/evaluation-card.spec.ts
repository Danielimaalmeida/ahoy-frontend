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
import { resultTagClass } from './evaluation-details';

const ENDED = getStoryEvaluations.evaluations[0] as StoryEvaluation;
const INCONCLUSIVE = getStoryEvaluations.evaluations[1] as StoryEvaluation;
const QUEUED = evaluateSlotLease as StoryEvaluation;

describe('resultTagClass', () => {
  it('accents a failure and outlines a result without a clear answer', () => {
    expect(resultTagClass('failed')).toBe('ah-tag ah-tag--accent');
    expect(resultTagClass('passed')).toBe('ah-tag');
    expect(resultTagClass('not_testable')).toBe('ah-tag ah-tag--outline');
    expect(resultTagClass(null)).toBe('ah-tag ah-tag--outline');
    expect(resultTagClass('inconclusive')).toBe('ah-tag ah-tag--outline');
    expect(resultTagClass('busy')).toBe('ah-tag ah-tag--outline');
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

  /** The text of each child element, joined by a space. */
  const parts = (element: Element | null): string =>
    [...(element?.children ?? [])].map((child) => text(child)).join(' ');

  it('shows the newest evaluation: its verdict and why, the commits it tested and each criterion with its result', async () => {
    evaluations = [
      {
        ...ENDED,
        commits: Object.fromEntries(Object.entries(ENDED.commits).reverse()),
      },
    ];
    const root = await render();
    expect(text(root.querySelector('h2'))).toBe('Acceptance evaluation');
    expect(text(root.querySelector('ah-panel-head .ah-tag'))).toBe('Failed');
    expect(text(root.querySelector('.evaluation__why'))).toBe(
      'In slot-1: AC-2 failed: the filter was saved without a name. · 1 passed, 1 failed, 1 not testable'
    );
    expect(text(root.querySelector('.evaluation__facts'))).toContain(
      'example-api 3f2a9c1, example-web 9c1d0e7'
    );
    const criteria = [
      ...root.querySelectorAll('.evaluation__criteria > li'),
    ].map((li) => parts(li.querySelector('.evaluation__criterion')));
    expect(criteria).toEqual([
      'AC-1 Passed A signed-in person sees their saved filters on the orders page.',
      'AC-2 Failed Saving a filter with an empty name shows a message under the name field.',
      'AC-3 Not testable The filters can be exported as a CSV file.',
    ]);
    expect(text(root)).toContain(
      'No message was shown and a filter without a name appeared in the list.'
    );
    const steps = root.querySelectorAll('.evaluation__criteria details');
    expect(steps).toHaveLength(2);
    expect(text(steps[1]?.querySelector('summary'))).toBe('Steps (2) for AC-2');
    expect(text(steps[1])).toContain('Saw: A third filter with no name');
  });

  it("shows the browser's reports and reads the evidence under the story", async () => {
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
    expect(
      api.callsOf('getEvaluationEvidence').map((c) => c.args)
    ).toContainEqual(['PROJ-123', ENDED.evidence[0]!.id]);
  });

  it('says an evaluation in progress is under way, with no results yet', async () => {
    evaluations = [QUEUED, ENDED];
    const root = await render();
    expect(text(root.querySelector('ah-panel-head .ah-tag'))).toBe(
      'Evaluating…'
    );
    expect(text(root.querySelector('[role="status"]'))).toContain(
      'Ahoy is trying each acceptance criterion in slot-1.'
    );
    expect(root.querySelectorAll('.evaluation__criteria .ah-tag')).toHaveLength(
      0
    );
    expect(text(root)).not.toContain('No screenshot or recording');
  });

  it('says an evaluation stopped with the lease is inconclusive, and that it kept nothing', async () => {
    evaluations = [INCONCLUSIVE];
    const root = await render();
    expect(text(root.querySelector('ah-panel-head .ah-tag'))).toBe(
      'Inconclusive'
    );
    expect(text(root.querySelector('.evaluation__why'))).toBe(
      'In slot-2: The lease on slot-2 ended: it was released.'
    );
    expect(parts(root.querySelector('.evaluation__criterion'))).toMatch(
      /^AC-1 No result /
    );
    expect(text(root)).toContain(
      'No screenshot or recording is kept for this evaluation.'
    );
  });

  it('lists the earlier evaluations and shows one in full, reading its evidence, only once it is opened', async () => {
    evaluations = [QUEUED, ENDED];
    const root = await render();
    const earlier = [
      ...root.querySelectorAll('[aria-label="Earlier evaluations"] > li'),
    ];
    expect(earlier).toHaveLength(1);
    expect(text(earlier[0]!.querySelector('summary'))).toMatch(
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
    expect(
      api.callsOf('getEvaluationEvidence').map((c) => c.args)
    ).toContainEqual(['PROJ-123', ENDED.evidence[0]!.id]);
  });

  it('shows nothing while the story has no evaluation', async () => {
    evaluations = [];
    const root = await render();
    expect(root.querySelector('h2')).toBeNull();
  });
});

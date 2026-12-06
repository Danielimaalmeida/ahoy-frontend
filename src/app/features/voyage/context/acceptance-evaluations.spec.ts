import { TestBed } from '@angular/core/testing';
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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AcceptanceEvaluations,
  EVALUATION_FOLLOW_MS,
} from './acceptance-evaluations';
import { VoyageContext } from './voyage-context';

const ENDED = getStoryEvaluations.evaluations[0] as StoryEvaluation;
const QUEUED = evaluateSlotLease as StoryEvaluation;

describe('AcceptanceEvaluations', () => {
  let api: FakeApi;
  let story: Story;
  let evaluations: StoryEvaluation[];

  beforeEach(() => {
    api = new FakeApi();
    story = aStory('PROJ-123', {
      phase: 'delivery_gate',
      status: 'awaiting_decision',
    });
    evaluations = [ENDED];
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
      .on('evaluateSlotLease', () => {
        evaluations = [QUEUED, ENDED];
        return Promise.resolve(ok(QUEUED));
      });
    TestBed.configureTestingModule({
      providers: [
        ...provideFakes({ api, clock: new FakeClock(), net }),
        provideRouter([]),
        VoyageContext,
        AcceptanceEvaluations,
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  /** Lets the reads settle; under fake timers, without running the follow's (it is due only after 15 s). */
  async function flush(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      TestBed.tick();
      if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(10);
      else await settle();
    }
  }

  async function open(): Promise<AcceptanceEvaluations> {
    TestBed.inject(VoyageContext).open('PROJ-123');
    const store = TestBed.inject(AcceptanceEvaluations);
    await flush();
    return store;
  }

  it('reads the evaluations when the voyage opens, newest first', async () => {
    const store = await open();
    expect(store.latest()?.runId).toBe(ENDED.runId);
    expect(store.inProgress()).toBe(false);
  });

  it('evaluates through the voyage commands and shows the evaluation queued at once', async () => {
    const store = await open();
    const outcome = await store.evaluate(QUEUED.leaseId);
    expect(outcome.kind).toBe('ok');
    expect(api.callsOf('evaluateSlotLease').map((c) => c.args)).toEqual([
      [QUEUED.leaseId],
    ]);
    expect(store.evaluations().map((e) => e.runId)).toEqual([
      QUEUED.runId,
      ENDED.runId,
    ]);
    expect(store.inProgress()).toBe(true);
  });

  it('reads again while the newest evaluation runs, and stops once it ended', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    evaluations = [QUEUED];
    const store = await open();
    const reads = api.callsOf('getStoryEvaluations').length;
    expect(store.inProgress()).toBe(true);

    evaluations = [ENDED];
    await vi.advanceTimersByTimeAsync(EVALUATION_FOLLOW_MS);
    await flush();
    expect(api.callsOf('getStoryEvaluations')).toHaveLength(reads + 1);
    expect(store.inProgress()).toBe(false);

    await vi.advanceTimersByTimeAsync(EVALUATION_FOLLOW_MS * 2);
    expect(api.callsOf('getStoryEvaluations')).toHaveLength(reads + 1);
  });
});

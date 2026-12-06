import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { requestViolations } from '@testing/fixtures/contract';
import evaluateSlotLease from '@testing/fixtures/evaluateSlotLease.json';
import getStoryEvaluations from '@testing/fixtures/getStoryEvaluations.json';
import { withField, withoutField } from '@testing/fixtures/mutate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { API_BASE } from './api-base';
import { ApiClient } from './api-client';
import { isStoryEvaluation, isStoryEvaluations } from './guards';

const BASE = '/api/v1';
const ENDED = getStoryEvaluations.evaluations[0]!;

describe("the evaluations' guards", () => {
  it('accept every fixture', () => {
    expect(isStoryEvaluations(getStoryEvaluations)).toBe(true);
    expect(isStoryEvaluation(evaluateSlotLease)).toBe(true);
    expect(
      isStoryEvaluations(withField(getStoryEvaluations, 'evaluations', []))
    ).toBe(true);
  });

  it('accept a reason Evaluate would be refused, and refuse an answer without it', () => {
    expect(
      isStoryEvaluations(
        withField(getStoryEvaluations, 'evaluate', {
          leaseId: null,
          reason: 'PROJ-123 holds no slot: deploy it to a slot first',
        })
      )
    ).toBe(true);
    expect(
      isStoryEvaluations(withoutField(getStoryEvaluations, 'evaluate'))
    ).toBe(false);
  });

  it('refuse results for a run in progress and none for a run that ended', () => {
    expect(
      isStoryEvaluation(withField(evaluateSlotLease, 'result', ENDED.result))
    ).toBe(false);
    expect(isStoryEvaluation(withField(ENDED, 'result', null))).toBe(false);
    expect(isStoryEvaluation(withField(ENDED, 'status', 'running'))).toBe(
      false
    );
  });

  it('refuse an unknown verdict, an unknown criterion result and an evaluation without its criteria', () => {
    expect(
      isStoryEvaluation(
        withField(ENDED, 'result', { ...ENDED.result, verdict: 'maybe' })
      )
    ).toBe(false);
    expect(
      isStoryEvaluation(
        withField(ENDED, 'result', {
          ...ENDED.result,
          criteria: [{ ...ENDED.result.criteria[0]!, result: 'skipped' }],
        })
      )
    ).toBe(false);
    expect(isStoryEvaluation(withoutField(ENDED, 'criteria'))).toBe(false);
  });
});

describe("ApiClient's evaluations", () => {
  let http: HttpTestingController;
  let api: ApiClient;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE, useValue: BASE },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiClient);
  });

  afterEach(() => http.verify());

  it('evaluates a lease with the spend confirmed, as the contract takes it, and reads the 202 evaluation', async () => {
    const evaluate = api.evaluateSlotLease(evaluateSlotLease.leaseId);
    const post = http.expectOne({
      method: 'POST',
      url: `${BASE}/slot-leases/${evaluateSlotLease.leaseId}/evaluate`,
    });
    expect(post.request.body).toEqual({ confirmSpend: true });
    expect(requestViolations('evaluateSlotLease', post.request.body)).toEqual(
      []
    );
    post.flush(evaluateSlotLease, { status: 202, statusText: 'Accepted' });
    expect(await evaluate).toEqual({ ok: true, value: evaluateSlotLease });
  });

  it("reads a story's evaluations on its own path, and refuses an answer that breaks the contract", async () => {
    const read = api.getStoryEvaluations('PROJ-123');
    http
      .expectOne({
        method: 'GET',
        url: `${BASE}/stories/PROJ-123/evaluations`,
      })
      .flush(getStoryEvaluations);
    expect(await read).toEqual({ ok: true, value: getStoryEvaluations });

    const broken = api.getStoryEvaluations('PROJ-123');
    http
      .expectOne({ method: 'GET', url: `${BASE}/stories/PROJ-123/evaluations` })
      .flush({ ...getStoryEvaluations, evaluations: [{ runId: 'x' }] });
    const result = await broken;
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('invalid_response');
  });
});

import { describe, expect, it } from 'vitest';
import {
  criteriaTally,
  criterionResultLabel,
  criterionRows,
  evaluationInProgress,
  evaluationView,
  verdictLabel,
  type EvaluationFacts,
} from './evaluations';

const QUEUED: EvaluationFacts = {
  status: 'queued',
  slotKey: 'slot-1',
  criteria: [
    { id: 'AC-1', text: 'Shows the saved filters.' },
    { id: 'AC-2', text: 'Refuses a filter without a name.' },
    { id: 'AC-3', text: 'Exports the filters.' },
  ],
  result: null,
};

const ENDED: EvaluationFacts = {
  ...QUEUED,
  status: 'succeeded',
  result: {
    verdict: 'failed',
    why: ' AC-2 failed. ',
    criteria: [
      { id: 'AC-2', result: 'failed', why: 'Saved anyway.', steps: [] },
      { id: 'AC-1', result: 'passed', why: '', steps: [] },
      { id: 'AC-9', result: 'not_testable', why: 'Unknown.', steps: [] },
    ],
  },
};

describe('evaluationInProgress', () => {
  it('is true only while the run is queued or running', () => {
    expect(evaluationInProgress({ status: 'queued' })).toBe(true);
    expect(evaluationInProgress({ status: 'running' })).toBe(true);
    expect(evaluationInProgress({ status: 'succeeded' })).toBe(false);
    expect(evaluationInProgress({ status: 'cancelled' })).toBe(false);
    expect(evaluationInProgress(null)).toBe(false);
  });
});

describe('verdictLabel and criterionResultLabel', () => {
  it('say each verdict and result in plain words, and "No result" for none', () => {
    expect(verdictLabel('passed')).toBe('Passed');
    expect(verdictLabel('failed')).toBe('Failed');
    expect(verdictLabel('not_testable')).toBe('Not testable');
    expect(verdictLabel('inconclusive')).toBe('Inconclusive');
    expect(criterionResultLabel('not_testable')).toBe('Not testable');
    expect(criterionResultLabel(null)).toBe('No result');
  });
});

describe('evaluationView', () => {
  it('says "Evaluating…" with the slot while the run is queued or running', () => {
    expect(evaluationView(QUEUED)).toEqual({
      label: 'Evaluating…',
      tone: 'busy',
      detail: 'In slot-1, queued',
    });
    expect(evaluationView({ ...QUEUED, status: 'running' }).detail).toBe(
      'In slot-1'
    );
  });

  it('gives the verdict with the slot and why, trimmed', () => {
    expect(evaluationView(ENDED)).toEqual({
      label: 'Failed',
      tone: 'failed',
      detail: 'In slot-1: AC-2 failed.',
    });
  });
});

describe('criterionRows', () => {
  it("lists the criteria in the plan's order with their results, a criterion without one, then a result the evaluation did not list", () => {
    expect(
      criterionRows(ENDED).map((r) => [r.id, r.outcome?.result ?? null])
    ).toEqual([
      ['AC-1', 'passed'],
      ['AC-2', 'failed'],
      ['AC-3', null],
      ['AC-9', 'not_testable'],
    ]);
    expect(criterionRows(ENDED)[3]!.text).toBeNull();
  });

  it('gives no results before the run ends', () => {
    expect(criterionRows(QUEUED).every((r) => r.outcome === null)).toBe(true);
  });
});

describe('criteriaTally', () => {
  it('counts the results in a fixed order and leaves out the criteria without one', () => {
    expect(criteriaTally(criterionRows(ENDED))).toBe(
      '1 passed, 1 failed, 1 not testable'
    );
    expect(criteriaTally(criterionRows(QUEUED))).toBe('');
  });
});

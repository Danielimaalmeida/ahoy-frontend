import { describe, expect, it } from 'vitest';
import {
  cycleTimeLabel,
  flowColumn,
  flowNow,
  flowTurn,
  isReadyStatus,
  medianMs,
  pullRequestWords,
  readinessWords,
  releaseWords,
  slotWords,
  type FlowFacts,
} from './flow';
import type { StoryStatus } from './types';

/** A voyage in `phase` and `status` with no questions, packages, slot or acceptance test; fictional. */
function facts(
  phase: string,
  status: StoryStatus,
  more: Partial<FlowFacts> = {}
): FlowFacts {
  return {
    story: { phase, status, haltReason: null },
    openQuestions: 0,
    workPackages: { total: 0, done: 0, awaitingCi: 0, inProgress: 0, stuck: 0 },
    slot: null,
    acceptance: null,
    ...more,
  };
}

describe('the column of a voyage', () => {
  it('follows the phase: plan, build, deliver, and done only once delivered', () => {
    expect(flowColumn({ phase: 'intake', status: 'running' })).toBe('plan');
    expect(flowColumn({ phase: 'design', status: 'ready' })).toBe('plan');
    expect(flowColumn({ phase: 'pr_review', status: 'running' })).toBe('build');
    expect(flowColumn({ phase: 'delivery_gate', status: 'halted' })).toBe(
      'deliver'
    );
    expect(flowColumn({ phase: 'done', status: 'terminal' })).toBe('done');
  });

  it('puts a voyage blocked at a ceiling in Build, waiting on a person, never in Done', () => {
    expect(flowColumn({ phase: 'blocked', status: 'terminal' })).toBe('build');
    const blocked = facts('blocked', 'terminal');
    expect(flowTurn(blocked)).toEqual({
      turn: 'halted',
      label: 'Blocked: a person must unblock it',
    });
    expect(flowNow(blocked)).toBe('Stopped at the rework or CI fix ceiling');
  });

  it('puts a phase the page does not know in Plan', () => {
    expect(flowColumn({ phase: 'triage', status: 'running' })).toBe('plan');
  });
});

describe('whose turn it is', () => {
  it("is a person's while the crew asks or a gate waits, in the words of the gate", () => {
    expect(
      flowTurn(facts('planning', 'awaiting_input', { openQuestions: 2 }))
    ).toEqual({ turn: 'you', label: 'Your turn: 2 questions' });
    expect(flowTurn(facts('plan_review', 'awaiting_decision')).label).toBe(
      'Your turn: approve the plan'
    );
    expect(flowTurn(facts('delivery_gate', 'awaiting_decision')).label).toBe(
      'Your turn: accept the delivery'
    );
  });

  it("waits on a slot or on CI, and is otherwise Ahoy's", () => {
    expect(
      flowTurn(
        facts('delivery_gate', 'running', {
          acceptance: {
            status: 'running',
            passed: 0,
            total: 5,
            slotKey: 'test-01',
          },
        })
      )
    ).toEqual({ turn: 'wait', label: 'Waiting on a test slot' });
    const ci = facts('implementation', 'ready', {
      workPackages: {
        total: 3,
        done: 2,
        awaitingCi: 1,
        inProgress: 0,
        stuck: 0,
      },
    });
    expect(flowTurn(ci)).toEqual({ turn: 'wait', label: 'Waiting on CI' });
    expect(flowTurn(facts('implementation', 'running')).turn).toBe('ahoy');
    expect(flowTurn(facts('design', 'halted')).turn).toBe('halted');
  });
});

describe('what is happening inside the phase', () => {
  it('counts work packages while building, with those on CI and those that need a person', () => {
    expect(
      flowNow(
        facts('implementation', 'running', {
          workPackages: {
            total: 8,
            done: 4,
            awaitingCi: 2,
            inProgress: 1,
            stuck: 1,
          },
        })
      )
    ).toBe('Work packages 4 of 8 done, 2 waiting on CI, 1 need a person');
  });

  it('gives the acceptance test result at the delivery gate, and the halt in short', () => {
    expect(
      flowNow(
        facts('delivery_gate', 'awaiting_decision', {
          acceptance: {
            status: 'passed',
            passed: 5,
            total: 5,
            slotKey: 'test-01',
          },
        })
      )
    ).toBe('Acceptance test passed: 5 of 5 criteria passed');
    const halted = facts('design', 'halted');
    expect(
      flowNow({
        ...halted,
        story: { ...halted.story, haltReason: 'stopped_by_user' },
      })
    ).toBe('Someone on the crew stopped it.');
    expect(flowNow(facts('intake', 'running'))).toBeNull();
  });
});

describe('pull requests, slots and releases in words', () => {
  it('says open, merged, closed, and not checked yet for a state no gate read', () => {
    expect(pullRequestWords('open')).toEqual({
      label: 'Open',
      badge: 'running',
    });
    expect(pullRequestWords('merged').label).toBe('Merged');
    expect(pullRequestWords('closed').label).toBe('Closed');
    expect(pullRequestWords('unknown').label).toBe('Not checked yet');
    expect(slotWords('ready').label).toBe('Ready');
    expect(slotWords('deploying').label).toBe('Deploying');
    expect(releaseWords('dispatched').label).toBe('Sent to TEST');
    expect(releaseWords('failed').label).toBe('Release failed');
    expect(slotWords('released')).toEqual({
      label: 'Released',
      badge: 'queued',
    });
    expect(readinessWords('attention')).toEqual({
      label: 'Check fit',
      badge: 'input',
    });
  });
});

describe('the header figures', () => {
  it('matches a ready status case aside, and gives the median cycle time in hours or days', () => {
    expect(
      isReadyStatus(' selected for development', ['Selected for Development'])
    ).toBe(true);
    expect(isReadyStatus('In Progress', ['To Do'])).toBe(false);
    expect(medianMs([])).toBeNull();
    expect(medianMs([3, 1, 2])).toBe(2);
    expect(medianMs([4, 1, 3, 2])).toBe(2.5);
    expect(cycleTimeLabel(5 * 3_600_000)).toBe('5 h');
    expect(cycleTimeLabel(3.5 * 86_400_000)).toBe('3.5 d');
  });
});

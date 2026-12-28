import { describe, expect, it } from 'vitest';
import type { Question, Story } from '@core/api/types';
import type { FlowGraph, FlowNode, FlowPackage } from './flow-model';
import { flowNow, packageSentence } from './flow-now';

function story(overrides: Partial<Story> = {}): Story {
  return {
    key: 'PROJ-123',
    title: 'Show invoice due date on the billing page',
    owner: 'alex@example.com',
    ownerName: null,
    phase: 'planning',
    status: 'awaiting_input',
    haltReason: null,
    budgetNanoAiu: 30e9,
    spentNanoAiu: 9e9,
    controlSha: 'a41f9c2',
    currentRunId: null,
    version: 7,
    createdAt: '2026-11-05T10:00:00Z',
    updatedAt: '2026-11-05T10:44:00Z',
    ...overrides,
  };
}

function node(overrides: Partial<FlowNode> = {}): FlowNode {
  return {
    phase: 'planning',
    label: 'Planning',
    kind: 'agent',
    who: 'Cartographer',
    state: 'waiting',
    stateLabel: 'Needs answers',
    runs: [],
    spentNanoAiu: 0,
    sendBacks: 0,
    outcome: null,
    packages: [],
    ...overrides,
  };
}

function graph(current: FlowNode | null): FlowGraph {
  return {
    lanes: [
      {
        id: 'plan',
        label: 'Plan',
        route: '',
        nodes: current ? [current] : [],
        spentNanoAiu: 0,
      },
    ],
    links: [],
    current: current?.phase ?? null,
  };
}

function question(id: string, text: string): Question {
  return {
    id,
    round: 1,
    runId: 'r-01',
    text,
    recommendation: null,
    answer: null,
    answeredBy: null,
    answeredAt: null,
    consumed: false,
    supersededAt: null,
  };
}

function pkg(overrides: Partial<FlowPackage> = {}): FlowPackage {
  return {
    id: 'WP1',
    repo: 'billing-api',
    label: 'Running',
    tone: 'active',
    active: true,
    pr: null,
    attempts: 1,
    rework: false,
    waitingOn: [],
    dependsOn: [],
    level: 0,
    steps: [],
    doing: 'Writing the code',
    spentNanoAiu: 0,
    ...overrides,
  };
}

describe('flowNow', () => {
  it('quotes the first open questions and links to the Questions tab', () => {
    const now = flowNow(graph(node()), story(), [
      question('q1', 'Beside the table or instead of it?'),
      question('q2', 'Which fields first?'),
      question('q3', 'What when empty?'),
    ]);
    expect(now).toEqual({
      tone: 'you',
      eyebrow: 'Now · waiting on you',
      title: 'The Cartographer needs 3 answers to go on',
      questions: ['Beside the table or instead of it?', 'Which fields first?'],
      more: 'and 1 more',
      action: { label: 'Answer questions', tab: 'questions' },
    });
  });

  it('sends a waiting plan to the Plan tab', () => {
    const now = flowNow(
      graph(node({ phase: 'plan_review', label: 'Plan review', kind: 'gate' })),
      story({ phase: 'plan_review', status: 'awaiting_decision' }),
      []
    );
    expect(now?.title).toBe('The plan waits for your decision');
    expect(now?.action).toEqual({ label: 'Open the plan', tab: 'plan' });
  });

  it('tells the packages in one sentence while implementation runs', () => {
    const now = flowNow(
      graph(
        node({
          phase: 'implementation',
          label: 'Implementation',
          state: 'active',
          stateLabel: 'Running',
          packages: [
            pkg(),
            pkg({ id: 'WP2', active: false, tone: 'ok', label: 'Done' }),
          ],
        })
      ),
      story({ phase: 'implementation', status: 'running' }),
      []
    );
    expect(now).toMatchObject({
      tone: 'live',
      title: '1 of 2 packages done, 1 running',
      action: { label: 'Work packages', tab: 'packages' },
    });
  });

  it('leaves a stopped voyage to the banner above the tabs', () => {
    expect(
      flowNow(
        graph(node({ state: 'stopped', stateLabel: 'Halted' })),
        story({ status: 'halted' }),
        []
      )
    ).toBeNull();
  });

  it('says a delivered voyage is delivered, with nothing to do', () => {
    expect(
      flowNow(graph(null), story({ phase: 'done', status: 'terminal' }), [])
    ).toMatchObject({ tone: 'done', title: 'Delivered', action: null });
  });

  it('returns null when the current node is unknown and the story is not done', () => {
    expect(
      flowNow(graph(null), story({ phase: 'blocked', status: 'halted' }), [])
    ).toBeNull();
    expect(
      flowNow(
        graph(null),
        story({ phase: 'mystery_phase', status: 'running' }),
        []
      )
    ).toBeNull();
  });
});

describe('packageSentence', () => {
  it('names the repository and what the one package is doing', () => {
    expect(packageSentence([pkg({ doing: 'Attempt 2 is running' })])).toBe(
      'billing-api: Attempt 2 is running'
    );
  });

  it('falls back to the package label when a single pending package has no doing text', () => {
    expect(
      packageSentence([
        pkg({
          active: false,
          tone: 'neutral',
          label: 'Not started',
          doing: '',
        }),
      ])
    ).toBe('billing-api: Not started');
  });

  it('counts the packages waiting and those that need a look', () => {
    expect(
      packageSentence([
        pkg({ active: false, tone: 'neutral', waitingOn: ['WP3'] }),
        pkg({ id: 'WP3', active: false, tone: 'bad', label: 'Failed' }),
      ])
    ).toBe('0 of 2 packages done, 1 waiting, 1 needs a look');
  });
});

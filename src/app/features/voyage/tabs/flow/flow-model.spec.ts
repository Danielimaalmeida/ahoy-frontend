import { describe, expect, it } from 'vitest';
import type { StoryStateView } from '@core/api/story-state';
import type { GateRecord, Run, Story } from '@core/api/types';
import { flowGraph, flowNodeId, type FlowInput } from './flow-model';

function story(overrides: Partial<Story> = {}): Story {
  return {
    key: 'PROJ-123',
    title: 'Show invoice due date on the billing page',
    owner: 'alex@example.com',
    ownerName: null,
    phase: 'implementation',
    status: 'running',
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

function run(overrides: Partial<Run> = {}): Run {
  return {
    id: 'r-01',
    storyKey: 'PROJ-123',
    phase: 'planning',
    agent: 'cartographer',
    model: null,
    reasoningEffort: null,
    status: 'succeeded',
    runtime: 'fake',
    controlSha: 'a41f9c2',
    budgetNanoAiu: 10e9,
    usage: { requests: 3, nanoAiu: 2e9, inputTokens: 0, outputTokens: 0 },
    replayOf: null,
    exitReason: null,
    gate: null,
    startedBy: 'ahoy-reconciler',
    createdAt: '2026-11-05T10:10:00Z',
    startedAt: null,
    endedAt: null,
    ...overrides,
  };
}

function state(revisions: Record<string, number> = {}): StoryStateView {
  return {
    repositoryAliases: [],
    criteria: [],
    packages: [],
    pullRequests: [],
    humanGates: new Map(),
    revisions: new Map(Object.entries(revisions)),
    revisionCeiling: 4,
  };
}

function input(overrides: Partial<FlowInput> = {}): FlowInput {
  return {
    story: story(),
    runs: [],
    gates: [],
    state: state(),
    packages: [],
    stoppedAt: null,
    ...overrides,
  };
}

const nodes = (graph: ReturnType<typeof flowGraph>) =>
  graph.lanes.flatMap((lane) => lane.nodes);

describe('flowGraph', () => {
  it('lays the eight phases out in the Plan, Build and Deliver lanes', () => {
    const graph = flowGraph(input());
    expect(
      graph.lanes.map((l) => [l.label, l.nodes.map((n) => n.phase)])
    ).toEqual([
      ['Plan', ['intake', 'planning', 'plan_review', 'design']],
      ['Build', ['implementation', 'pr_review']],
      ['Deliver', ['delivery_gate', 'done']],
    ]);
    expect(graph.lanes[0]?.route).toBe('Intake → Design intake');
  });

  it('marks the phases before the current one done, the current one running and the rest not started', () => {
    const graph = flowGraph(input());
    expect(nodes(graph).map((n) => n.stateLabel)).toEqual([
      'Done',
      'Done',
      'Approved',
      'Done',
      'Running',
      'Not started',
      'Not started',
      'Not started',
    ]);
    expect(graph.current).toBe('implementation');
  });

  it('shows a decision waiting at the open gate, and who decided an earlier one', () => {
    const gates: GateRecord[] = [
      {
        id: 'g1',
        source: 'human',
        gate: 'plan_accepted',
        phase: 'plan_review',
        outcome: 'approve',
        message: null,
        actor: 'jordan@example.com',
        runId: null,
        createdAt: '2026-11-05T11:00:00Z',
      },
    ];
    const graph = flowGraph(
      input({
        story: story({ phase: 'delivery_gate', status: 'awaiting_decision' }),
        gates,
      })
    );
    const byPhase = new Map(nodes(graph).map((n) => [n.phase, n]));
    expect(byPhase.get('plan_review')?.who).toBe('jordan@example.com');
    expect(byPhase.get('delivery_gate')).toMatchObject({
      state: 'waiting',
      stateLabel: 'Needs decision',
      who: 'You decide',
    });
  });

  it('adds up the runs and the spend of each phase and of each lane', () => {
    const graph = flowGraph(
      input({
        runs: [
          run({ id: 'r-02', createdAt: '2026-11-05T10:20:00Z' }),
          run({ id: 'r-01' }),
          run({
            id: 'r-03',
            phase: 'implementation',
            agent: 'implementer',
            status: 'running',
            usage: {
              requests: 1,
              nanoAiu: 1e9,
              inputTokens: 0,
              outputTokens: 0,
            },
          }),
        ],
      })
    );
    const planning = nodes(graph).find((n) => n.phase === 'planning');
    expect(planning?.runs.map((r) => r.id)).toEqual(['r-01', 'r-02']);
    expect(planning?.spentNanoAiu).toBe(4e9);
    expect(planning?.who).toBe('Cartographer');
    expect(graph.lanes.map((l) => l.spentNanoAiu)).toEqual([4e9, 1e9, 0]);
  });

  it('draws a send-back from a gate to the phase it returns to', () => {
    const graph = flowGraph(input({ state: state({ plan_accepted: 1 }) }));
    expect(graph.links).toContainEqual({
      from: flowNodeId('plan_review'),
      to: flowNodeId('planning'),
      kind: 'back',
      label: 'Sent back ×1',
    });
  });

  it('colours the line into the current phase: live while it runs, yours while it waits', () => {
    const running = flowGraph(input());
    expect(
      running.links.find((l) => l.to === flowNodeId('implementation'))?.kind
    ).toBe('live');
    expect(
      running.links.find((l) => l.to === flowNodeId('pr_review'))?.kind
    ).toBe('next');
    const waiting = flowGraph(
      input({
        story: story({ phase: 'plan_review', status: 'awaiting_decision' }),
      })
    );
    expect(
      waiting.links.find((l) => l.to === flowNodeId('plan_review'))?.kind
    ).toBe('you');
  });

  it('stops a blocked voyage at the phase it ran aground in', () => {
    const graph = flowGraph(
      input({
        story: story({ phase: 'blocked', status: 'terminal' }),
        stoppedAt: 'pr_review',
      })
    );
    const review = nodes(graph).find((n) => n.phase === 'pr_review');
    expect(review).toMatchObject({ state: 'stopped', stateLabel: 'Blocked' });
    expect(graph.current).toBe('pr_review');
  });

  it('shows every phase done once the voyage is delivered', () => {
    const graph = flowGraph(
      input({ story: story({ phase: 'done', status: 'terminal' }) })
    );
    expect(nodes(graph).every((n) => n.state === 'done')).toBe(true);
    expect(graph.current).toBeNull();
  });

  it('shows a halted voyage stopped where it halted', () => {
    const graph = flowGraph(input({ story: story({ status: 'halted' }) }));
    expect(
      nodes(graph).find((n) => n.phase === 'implementation')?.stateLabel
    ).toBe('Halted');
  });
});

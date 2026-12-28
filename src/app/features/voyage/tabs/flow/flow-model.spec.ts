import { describe, expect, it } from 'vitest';
import type { StoryStateView } from '@core/api/story-state';
import type { GateRecord, Run, Story } from '@core/api/types';
import type { StoryPackage } from '@core/api/story-state';
import {
  packageStatusView,
  type PackageRow,
  type PackageRunRow,
} from '../../context/work-packages';
import {
  flowGraph,
  flowNodeId,
  flowPackageId,
  type FlowInput,
} from './flow-model';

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
    openQuestions: 0,
    ...overrides,
  };
}

/** A package row as `packageRows` builds it, with `attempts` runs and the last one's report. */
function pkgRow(
  pkg: Partial<StoryPackage> & { id: string },
  extra: {
    active?: boolean;
    attempts?: number;
    report?: string;
    waitingOn?: string[];
  } = {}
): PackageRow {
  const full: StoryPackage = {
    repo: 'billing-api',
    agent: 'implementer',
    status: 'pending',
    openPr: true,
    dependsOn: [],
    ...pkg,
  };
  const runs = Array.from({ length: extra.attempts ?? 0 }, (_, i) => {
    const runId = `${full.id}-r${i + 1}`;
    const row: PackageRunRow = {
      runId,
      label: `${full.id} — implementation`,
      run: run({ id: runId, phase: 'implementation' }),
      queued: {
        runId,
        workPackageId: full.id,
        phase: 'implementation',
        queuedAt: '2026-11-05T10:20:00Z',
      },
      report: null,
    };
    return row;
  });
  const lastReport =
    extra.report === undefined
      ? null
      : {
          runId: 'x',
          workPackageId: full.id,
          status: extra.report,
          notes: [],
          at: '2026-11-05T10:30:00Z',
        };
  return {
    pkg: full,
    status: packageStatusView(full.status),
    runs,
    active: extra.active ?? false,
    lastReport,
    reason: null,
    decisions: [],
    waitingOn: extra.waitingOn ?? [],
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

  it('puts each package at the level its dependencies set and draws a line from each dependency', () => {
    const graph = flowGraph(
      input({
        packages: [
          pkgRow({ id: 'WP1' }, { active: true, attempts: 1 }),
          pkgRow(
            { id: 'WP2', repo: 'billing-web', dependsOn: ['WP1'] },
            { waitingOn: ['WP1'] }
          ),
          pkgRow({ id: 'WP3', repo: 'notifications' }),
        ],
      })
    );
    const packages =
      nodes(graph).find((n) => n.phase === 'implementation')?.packages ?? [];
    expect(packages.map((p) => [p.id, p.level])).toEqual([
      ['WP1', 0],
      ['WP2', 1],
      ['WP3', 0],
    ]);
    expect(graph.links).toContainEqual({
      from: flowPackageId('WP1'),
      to: flowPackageId('WP2'),
      kind: 'next',
    });
    expect(packages[1]).toMatchObject({
      label: 'Waiting',
      doing: 'Waits on WP1',
    });
  });

  it("shows a package's steps, its attempt and what it is redoing", () => {
    const graph = flowGraph(
      input({
        state: {
          ...state(),
          pullRequests: [
            {
              repo: 'billing-web',
              url: 'https://github.com/example/billing-web/pull/24',
              number: 24,
            },
          ],
        },
        packages: [
          pkgRow(
            {
              id: 'WP1',
              status: 'in_progress',
              reworkNote: 'Fix the failing due date test.',
            },
            { active: true, attempts: 2, report: 'unverified' }
          ),
          pkgRow(
            { id: 'WP2', repo: 'billing-web', status: 'done' },
            { attempts: 1, report: 'ready' }
          ),
        ],
      })
    );
    const [redo, done] =
      nodes(graph).find((n) => n.phase === 'implementation')?.packages ?? [];
    expect(redo).toMatchObject({
      label: 'Attempt 2',
      rework: true,
      doing: 'Redoing it: Fix the failing due date test.',
      steps: [
        { name: 'Code', state: 'on' },
        { name: 'Checks', state: 'failed' },
        { name: 'PR', state: 'todo' },
      ],
    });
    expect(done).toMatchObject({
      label: 'Done',
      pr: 24,
      doing: 'Done, pull request #24',
    });
    expect(done?.steps.every((step) => step.state === 'done')).toBe(true);
  });

  it('says what a phase left or waits for in one line', () => {
    const planned = flowGraph(
      input({
        state: state({ plan_accepted: 1 }),
        packages: [
          pkgRow({ id: 'WP1' }),
          pkgRow({ id: 'WP2', repo: 'billing-web' }),
        ],
      })
    );
    const byPhase = new Map(nodes(planned).map((n) => [n.phase, n]));
    expect(byPhase.get('planning')?.outcome).toBe('2 packages in 2 repos');
    expect(byPhase.get('plan_review')?.outcome).toBe('Approved in round 2');
    const asking = flowGraph(
      input({
        story: story({ phase: 'planning', status: 'awaiting_input' }),
        openQuestions: 3,
      })
    );
    expect(nodes(asking).find((n) => n.phase === 'planning')?.outcome).toBe(
      '3 questions for you'
    );
  });
});

import {
  Component,
  DestroyRef,
  type ElementRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatAiu } from '@domain/aiu';
import { Panel, PanelBody, PanelHead } from '@ui/panel/panel';
import { ShipsLog } from '@ui/ships-log/ships-log';
import { VoyageContext } from '../../context/voyage-context';
import { packageRows } from '../../context/work-packages';
import { logEntries } from '../log/log-entries';
import { edgePath, type Box } from './flow-edges';
import {
  flowGraph,
  flowNodeId,
  type FlowLink,
  type FlowNode,
  type FlowNodeState,
} from './flow-model';

/** How many of the newest events the log beside the graph shows; the Activity tab has them all. */
export const FLOW_LOG_SIZE = 8;

/** Stroke icons of the nodes, as path data in a 24×24 box. */
const ICON: Readonly<Record<string, string>> = {
  intake: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5z',
  planning: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
  plan_review: 'M12 3l9 9-9 9-9-9zM9 12l2 2 4-4',
  design: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  implementation: 'M16 18l6-6-6-6M8 6l-6 6 6 6',
  pr_review:
    'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  delivery_gate: 'M12 3l9 9-9 9-9-9zM9 12l2 2 4-4',
  done: 'M4 21V4M4 4h13l-2 4 2 4H4',
};

/** The badge class for a node's state. */
const BADGE: Readonly<Record<FlowNodeState, string>> = {
  done: 'ah-badge--done',
  active: 'ah-badge--running',
  waiting: 'ah-badge--decision',
  stopped: 'ah-badge--halted',
  next: 'ah-badge--queued',
};

/** The badge class for a package's tone. */
const PACKAGE_BADGE: Readonly<Record<string, string>> = {
  neutral: 'ah-badge--queued',
  active: 'ah-badge--running',
  ok: 'ah-badge--done',
  warn: 'ah-badge--input',
  bad: 'ah-badge--halted',
};

/** A drawn line. */
interface DrawnEdge {
  readonly id: string;
  readonly d: string;
  readonly kind: FlowLink['kind'];
  readonly label: string | null;
  readonly x: number;
  readonly y: number;
}

/**
 * The Flow tab: the voyage's phases as a graph in three lanes (Plan, Build, Deliver), with the crew, state, runs and
 * spend of each phase, its work packages and the gates' send-backs; beside it, the chosen phase's details and the
 * newest lines of the ship's log. It reads what the voyage page already holds and decides nothing: decisions stay where
 * they are (the header's primary action, the Plan tab and the delivery decision).
 */
@Component({
  selector: 'ah-flow-tab',
  imports: [Panel, PanelBody, PanelHead, RouterLink, ShipsLog],
  styleUrl: './flow-tab.scss',
  template: `
    <div class="flow-ws">
      <section class="gp" aria-labelledby="flow-title">
        <div class="gp__head">
          <h2 id="flow-title">Flow</h2>
          @if (where(); as w) {
            <span class="ah-badge" [class]="w.badge"
              ><span class="ah-badge__dot"></span>{{ w.text }}</span
            >
          }
          <span class="ah-mono ah-muted gp__api">{{ apiLine() }}</span>
        </div>
        <div class="gp__canvas">
          <div class="flow" #canvas>
            <svg class="flow__edges" aria-hidden="true" focusable="false">
              <defs>
                @for (kind of arrowKinds; track kind) {
                  <marker
                    [id]="arrowId(kind)"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="7"
                    markerHeight="7"
                    orient="auto-start-reverse"
                  >
                    <path
                      d="M1,1 L9,5 L1,9 z"
                      [class]="'flow__arrow flow__arrow--' + kind"
                    />
                  </marker>
                }
              </defs>
              @for (edge of edges(); track edge.id) {
                <path
                  [class]="'flow__edge flow__edge--' + edge.kind"
                  [attr.d]="edge.d"
                  [attr.marker-end]="'url(#' + arrowId(edge.kind) + ')'"
                />
              }
            </svg>
            @for (edge of edges(); track edge.id) {
              @if (edge.label) {
                <span
                  class="flow__edge-label"
                  aria-hidden="true"
                  [style.left.px]="edge.x"
                  [style.top.px]="edge.y"
                  >{{ edge.label }}</span
                >
              }
            }
            @for (lane of graph()?.lanes ?? []; track lane.id) {
              <section
                class="lane"
                [class.lane--back]="laneHasBack(lane.id)"
                [attr.aria-label]="lane.label"
                data-lane
              >
                <h3 class="lane__name">
                  {{ lane.label }} <span>{{ lane.route }}</span>
                  @if (lane.spentNanoAiu > 0) {
                    <span class="ah-mono ah-muted"
                      >· {{ aiu(lane.spentNanoAiu) }} AIU</span
                    >
                  }
                </h3>
                <ul class="lane__row">
                  @for (node of lane.nodes; track node.phase) {
                    <li [id]="nodeId(node.phase)" class="lane__cell">
                      <button
                        type="button"
                        class="node"
                        [class.node--gate]="node.kind === 'gate'"
                        [class.node--next]="node.state === 'next'"
                        [class.node--you]="node.state === 'waiting'"
                        [class.node--live]="node.state === 'active'"
                        [class.node--stopped]="node.state === 'stopped'"
                        [attr.aria-pressed]="selected()?.phase === node.phase"
                        [attr.aria-label]="nodeLabel(node)"
                        (click)="select(node.phase)"
                      >
                        @if (node.phase === graph()?.current) {
                          <span class="node__here" aria-hidden="true">{{
                            hereLabel(node)
                          }}</span>
                        }
                        <span class="node__top">
                          <span class="node__ic" aria-hidden="true"
                            ><svg viewBox="0 0 24 24">
                              <path [attr.d]="icon(node.phase)" /></svg
                          ></span>
                          <span class="node__t"
                            ><b>{{ node.label }}</b
                            ><span>{{ node.who }}</span></span
                          >
                        </span>
                        @if (node.packages.length > 0) {
                          <span class="node__pkgs">{{
                            packageSummary(node)
                          }}</span>
                        }
                        <span class="node__foot">
                          <span class="ah-badge" [class]="badge(node.state)"
                            ><span class="ah-badge__dot"></span
                            >{{ node.stateLabel }}</span
                          >
                          <span class="ah-mono">{{ footNote(node) }}</span>
                        </span>
                      </button>
                    </li>
                  }
                </ul>
              </section>
            }
          </div>
        </div>
        <div class="gp__foot" aria-label="Legend">
          <span class="lg"><i class="lg__ic"></i>Agent</span>
          <span class="lg"
            ><i class="lg__ic lg__ic--gate"></i>Your decision</span
          >
          <span class="lg"><span class="lg__line"></span>Done</span>
          <span class="lg"
            ><span class="lg__line lg__line--next"></span>Not yet</span
          >
          <span class="lg"
            ><span class="lg__line lg__line--back"></span>Sent back</span
          >
        </div>
      </section>

      <div class="flow-col">
        @if (selected(); as node) {
          <ah-panel>
            <ah-panel-head [heading]="node.label">
              <span class="ah-badge" [class]="badge(node.state)"
                ><span class="ah-badge__dot"></span>{{ node.stateLabel }}</span
              >
              <span class="ah-mono ah-muted">{{ node.phase }}</span>
            </ah-panel-head>
            <ah-panel-body>
              <dl class="facts">
                <dt>{{ node.kind === 'gate' ? 'Decides' : 'Crew' }}</dt>
                <dd>{{ node.who }}</dd>
                @if (node.kind !== 'gate') {
                  <dt>Runs</dt>
                  <dd>{{ node.runs.length }}</dd>
                  <dt>Spent</dt>
                  <dd class="ah-mono">{{ aiu(node.spentNanoAiu, 2) }} AIU</dd>
                }
                @if (node.kind === 'gate') {
                  <dt>Sent back</dt>
                  <dd>
                    {{ node.sendBacks }}
                    {{ node.sendBacks === 1 ? 'time' : 'times' }}
                  </dd>
                }
              </dl>
              @if (node.state === 'waiting' && node.kind === 'gate') {
                <p class="flow-note">
                  @if (node.phase === 'plan_review') {
                    The plan waits for your decision.
                    <a [routerLink]="['/voyages', key(), 'plan']"
                      >Open the plan</a
                    >
                  } @else {
                    The delivery waits for your decision, above the tabs.
                  }
                </p>
              }
              @if (node.packages.length > 0) {
                <ul class="pkgs" aria-label="Work packages">
                  @for (pkg of node.packages; track pkg.id) {
                    <li class="pkg" [class.pkg--live]="pkg.active">
                      <b [title]="pkg.repo">{{ pkg.repo }}</b>
                      <span class="ah-mono ah-muted"
                        >{{ pkg.id }}
                        @if (pkg.pr !== null) {
                          · #{{ pkg.pr }}
                        }
                      </span>
                      <span class="ah-badge" [class]="packageBadge(pkg.tone)"
                        ><span class="ah-badge__dot"></span
                        >{{ pkg.label }}</span
                      >
                    </li>
                  }
                </ul>
              }
              @if (node.runs.length > 0) {
                <ul class="runs">
                  @for (run of node.runs; track run.id) {
                    <li>
                      <a
                        class="ah-key"
                        [routerLink]="['/voyages', key(), 'runs', run.id]"
                        >{{ run.id }}</a
                      >
                      <span class="ah-muted">{{ run.status }}</span>
                      <span class="ah-mono"
                        >{{ aiu(run.usage.nanoAiu, 2) }} AIU</span
                      >
                    </li>
                  }
                </ul>
              }
            </ah-panel-body>
          </ah-panel>
        }
        <ah-panel>
          <ah-panel-head heading="Ship's log">
            <a ahPanelActions [routerLink]="['/voyages', key(), 'log']"
              >All activity</a
            >
          </ah-panel-head>
          <ah-ships-log [entries]="log()" label="Newest events" />
        </ah-panel>
      </div>
    </div>
  `,
})
export class FlowTab {
  private readonly context = inject(VoyageContext);
  private readonly canvas = viewChild<ElementRef<HTMLElement>>('canvas');
  private readonly destroyRef = inject(DestroyRef);

  protected readonly key = computed(() => this.context.key() ?? '');

  /** The graph of the voyage; null until the story is read. */
  protected readonly graph = computed(() => {
    const story = this.context.story();
    if (story === null) return null;
    const state = this.context.state();
    const runs = this.context.runs();
    return flowGraph({
      story,
      runs,
      gates: this.context.handle()?.gates.value() ?? [],
      state,
      packages: packageRows(state?.packages ?? [], this.context.events(), runs),
      stoppedAt: this.context.stoppedAt(),
    });
  });

  private readonly chosen = signal<string | null>(null);

  /** The node whose details show: the one picked, else where the voyage stands, else the last. */
  protected readonly selected = computed((): FlowNode | null => {
    const nodes = this.graph()?.lanes.flatMap((lane) => lane.nodes) ?? [];
    const pick = this.chosen() ?? this.graph()?.current ?? null;
    return nodes.find((node) => node.phase === pick) ?? nodes.at(-1) ?? null;
  });

  /** The badge above the graph: where the voyage stands, in words. */
  protected readonly where = computed(() => {
    const graph = this.graph();
    const node = graph?.lanes
      .flatMap((lane) => lane.nodes)
      .find((n) => n.phase === graph.current);
    if (node === undefined) {
      return graph === null ? null : { badge: BADGE.done, text: 'Delivered' };
    }
    const text =
      node.state === 'waiting'
        ? `Waiting on you at ${node.label.toLowerCase()}`
        : node.state === 'active'
          ? `${node.who} is working on ${node.label.toLowerCase()}`
          : `${node.stateLabel} at ${node.label.toLowerCase()}`;
    return { badge: BADGE[node.state], text };
  });

  protected readonly apiLine = computed(() => {
    const story = this.context.story();
    return story === null ? '' : `${story.status} · ${story.phase}`;
  });

  protected readonly log = computed(() =>
    logEntries(
      this.context.events(),
      (runId) => `/voyages/${this.key()}/runs/${runId}`
    ).slice(0, FLOW_LOG_SIZE)
  );

  protected readonly edges = signal<readonly DrawnEdge[]>([]);

  constructor() {
    afterRenderEffect(() => {
      this.graph();
      this.layout();
    });
    afterNextRender(() => {
      const host = this.canvas()?.nativeElement;
      if (host === undefined || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => this.layout());
      observer.observe(host);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  protected readonly arrowKinds: readonly FlowLink['kind'][] = [
    'done',
    'next',
    'live',
    'you',
    'back',
  ];

  /** The id of an arrowhead marker; one per page, as the tab shows one graph. */
  protected arrowId(kind: FlowLink['kind']): string {
    return `flow-arrow-${kind}`;
  }

  protected select(phase: string): void {
    this.chosen.set(phase);
  }

  protected nodeId(phase: string): string {
    return flowNodeId(phase);
  }

  protected icon(phase: string): string {
    return ICON[phase] ?? ICON['intake'] ?? '';
  }

  protected badge(state: FlowNodeState): string {
    return `ah-badge ${BADGE[state]}`;
  }

  protected packageBadge(tone: string): string {
    return `ah-badge ${PACKAGE_BADGE[tone] ?? PACKAGE_BADGE['neutral'] ?? ''}`;
  }

  protected aiu(nanoAiu: number, decimals = 1): string {
    return formatAiu(nanoAiu, decimals);
  }

  protected laneHasBack(laneId: string): boolean {
    const lane = this.graph()?.lanes.find((l) => l.id === laneId);
    return lane?.nodes.some((n) => n.sendBacks > 0) ?? false;
  }

  /** The small mono text at the foot of a node: runs or spend for an agent, the round for a gate. */
  protected footNote(node: FlowNode): string {
    if (node.kind === 'gate') {
      return node.sendBacks > 0 ? `sent back ×${node.sendBacks}` : '';
    }
    if (node.spentNanoAiu > 0) return `${formatAiu(node.spentNanoAiu)} AIU`;
    return node.runs.length > 1 ? `${node.runs.length} runs` : '';
  }

  /** "2 packages · 1 done", or "· 1 running" while one runs: the packages in one line, listed beside the graph. */
  protected packageSummary(node: FlowNode): string {
    const total = node.packages.length;
    const running = node.packages.filter((p) => p.active).length;
    const done = node.packages.filter(
      (p) => !p.active && p.tone === 'ok'
    ).length;
    const parts = [`${total} ${total === 1 ? 'package' : 'packages'}`];
    if (running > 0) parts.push(`${running} running`);
    if (done > 0) parts.push(`${done} done`);
    return parts.join(' · ');
  }

  protected hereLabel(node: FlowNode): string {
    if (node.state === 'waiting') return 'YOU';
    if (node.state === 'active') return 'NOW';
    return 'HERE';
  }

  /** What a screen reader says for a node: its phase, its state, who, and whether the voyage stands there. */
  protected nodeLabel(node: FlowNode): string {
    const here = node.phase === this.graph()?.current ? ', current phase' : '';
    return `${node.label}: ${node.stateLabel}, ${node.who}${here}`;
  }

  /** Measures the laid-out nodes and redraws the lines; writes only when they changed. */
  private layout(): void {
    const host = this.canvas()?.nativeElement;
    const graph = this.graph();
    if (host === undefined || graph === null) return;
    const origin = host.getBoundingClientRect();
    const boxOf = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      return {
        left: r.left - origin.left,
        top: r.top - origin.top,
        right: r.right - origin.left,
        bottom: r.bottom - origin.top,
      };
    };
    const drawn: DrawnEdge[] = [];
    for (const link of graph.links) {
      const from = host.querySelector(`#${link.from} > .node`);
      const to = host.querySelector(`#${link.to} > .node`);
      const fromCell = host.querySelector(`#${link.from}`);
      const toCell = host.querySelector(`#${link.to}`);
      if (!from || !to || !fromCell || !toCell) continue;
      const laneA = fromCell.closest('[data-lane]');
      const laneB = toCell.closest('[data-lane]');
      let gapY: number | null = null;
      if (laneA !== null && laneB !== null && laneA !== laneB) {
        gapY = (boxOf(laneA).bottom + boxOf(laneB).top) / 2;
      }
      // A line leaves a cell from its bottom (packages included) and enters a node at its top.
      const a = link.kind === 'back' ? boxOf(from) : boxOf(fromCell);
      const fromNode = boxOf(from);
      const source: Box = { ...a, top: fromNode.top, right: fromNode.right };
      const path = edgePath(source, boxOf(to), link.kind === 'back', gapY);
      if (path === null) continue;
      drawn.push({
        id: `${link.from}-${link.to}-${link.kind}`,
        d: path.d,
        kind: link.kind,
        label: link.label ?? null,
        x: path.labelAt?.x ?? 0,
        y: path.labelAt?.y ?? 0,
      });
    }
    const before = this.edges();
    const same =
      before.length === drawn.length &&
      before.every((e, i) => e.d === drawn[i]?.d && e.kind === drawn[i]?.kind);
    if (!same) this.edges.set(drawn);
  }
}

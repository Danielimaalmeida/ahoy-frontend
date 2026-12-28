import { NgTemplateOutlet } from '@angular/common';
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
import { VoyageContext } from '../../context/voyage-context';
import { packageRows } from '../../context/work-packages';
import { unanswered } from '../questions/question-rounds';
import { edgePath, type Box } from './flow-edges';
import {
  flowGraph,
  flowNodeId,
  flowPackageId,
  type FlowLink,
  type FlowNode,
  type FlowNodeState,
  type FlowPackage,
} from './flow-model';
import { flowNow } from './flow-now';
import { keyZoom, wheelZoom } from './flow-zoom';
import { FlowNowStrip } from './flow-now-strip';
import {
  FlowPackageCard,
  PACKAGE_BADGE,
  packageRef,
} from './flow-package-card';
import { FlowSteps } from './flow-steps';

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
 * The Flow tab: a "Now" strip that says where the voyage stands and what it needs from you, then the voyage's phases as
 * a graph in three lanes (Plan, Build, Deliver), each phase with its crew, state, spend and what it left, the gates'
 * send-backs and the work packages: one package inside the implementation node, two or more as cards in the order their
 * dependencies set. A phase or package opens the tab where its work is. It decides nothing: decisions stay where they
 * are (the header's primary action, the Questions and Plan tabs and the delivery decision).
 */
@Component({
  selector: 'ah-flow-tab',
  imports: [
    FlowNowStrip,
    FlowPackageCard,
    FlowSteps,
    NgTemplateOutlet,
    RouterLink,
  ],
  styleUrl: './flow-tab.scss',
  template: `
    @if (now(); as n) {
      <ah-flow-now-strip [now]="n" [voyageKey]="key()" />
    }

    <section class="gp" aria-labelledby="flow-title">
      <div class="gp__head">
        <h2 id="flow-title">Flow</h2>
        <span class="ah-mono ah-muted gp__api">{{ apiLine() }}</span>
        @if (zoomPercent() !== 100) {
          <span class="ah-mono ah-muted gp__zoom" aria-live="polite"
            >{{ zoomPercent() }}% · 0 to reset</span
          >
        }
      </div>
      <div
        class="gp__canvas"
        tabindex="0"
        role="group"
        aria-label="Flow graph. To zoom, scroll with Ctrl or Cmd held, or press plus and minus; 0 resets."
        (wheel)="onWheel($event)"
        (keydown)="onKey($event)"
      >
        <div class="flow" #canvas [style.zoom]="zoom()">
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
                  <li
                    [id]="nodeId(node.phase)"
                    class="lane__cell"
                    [class.lane__cell--span-2]="span(node) === 2"
                    [class.lane__cell--span-3]="span(node) === 3"
                  >
                    @if (node.packages.length > 1) {
                      <div
                        class="pk-group"
                        [class.pk-group--live]="node.state === 'active'"
                        [class.pk-group--next]="node.state === 'next'"
                        role="group"
                        data-node
                        [attr.data-phase]="node.phase"
                        [attr.aria-label]="nodeLabel(node)"
                      >
                        @if (node.phase === graph()?.current) {
                          <span class="node__here" aria-hidden="true">{{
                            hereLabel(node)
                          }}</span>
                        }
                        <div class="pk-group__head">
                          <ng-container
                            *ngTemplateOutlet="
                              title;
                              context: { $implicit: node }
                            "
                          />
                          <span class="pk-group__sum">{{
                            packageSummary(node)
                          }}</span>
                        </div>
                        <div
                          class="pk-cols"
                          [style.--pk-cols]="columns(node).length"
                        >
                          @for (col of columns(node); track $index) {
                            <div class="pk-col">
                              @if (columns(node).length > 1) {
                                <p class="pk-col__h">{{ col.heading }}</p>
                              }
                              <ul
                                class="pk-list"
                                [style.--pk-per-row]="
                                  columns(node).length > 1
                                    ? 1
                                    : perRow(node.packages.length)
                                "
                              >
                                @for (pkg of col.packages; track pkg.id) {
                                  <li [id]="packageId(pkg.id)">
                                    <ah-flow-package-card
                                      [pkg]="pkg"
                                      [voyageKey]="key()"
                                    />
                                  </li>
                                }
                              </ul>
                            </div>
                          }
                        </div>
                      </div>
                    } @else if (linkOf(node); as link) {
                      <a
                        [class]="nodeClass(node)"
                        data-node
                        [attr.data-phase]="node.phase"
                        [routerLink]="link"
                        [attr.aria-label]="nodeLabel(node)"
                      >
                        <ng-container
                          *ngTemplateOutlet="body; context: { $implicit: node }"
                        />
                      </a>
                    } @else {
                      <div
                        [class]="nodeClass(node)"
                        role="group"
                        data-node
                        [attr.data-phase]="node.phase"
                        [attr.aria-label]="nodeLabel(node)"
                      >
                        <ng-container
                          *ngTemplateOutlet="body; context: { $implicit: node }"
                        />
                      </div>
                    }
                  </li>
                }
              </ul>
            </section>
          }
        </div>
      </div>
      <div class="gp__foot" aria-label="Legend">
        <span class="lg"><i class="lg__ic"></i>Agent</span>
        <span class="lg"><i class="lg__ic lg__ic--gate"></i>Your decision</span>
        <span class="lg"><span class="lg__line"></span>Done</span>
        <span class="lg"
          ><span class="lg__line lg__line--next"></span>Not yet</span
        >
        <span class="lg"
          ><span class="lg__line lg__line--back"></span>Sent back</span
        >
      </div>
    </section>

    <ng-template #title let-node>
      <span class="node__ic" aria-hidden="true"
        ><svg viewBox="0 0 24 24"><path [attr.d]="icon(node.phase)" /></svg
      ></span>
      <span class="node__t"
        ><b>{{ node.label }}</b
        ><span>{{ subtitle(node) }}</span></span
      >
    </ng-template>

    <ng-template #body let-node>
      @if (node.phase === graph()?.current) {
        <span class="node__here" aria-hidden="true">{{ hereLabel(node) }}</span>
      }
      <span class="node__top">
        <ng-container *ngTemplateOutlet="title; context: { $implicit: node }" />
      </span>
      @if (onlyPackage(node); as pkg) {
        <ah-flow-steps [steps]="pkg.steps" />
        @if (pkg.doing) {
          <span class="node__out">{{ pkg.doing }}</span>
        }
      } @else if (node.outcome) {
        <span class="node__out">{{ node.outcome }}</span>
      }
      <span class="node__foot">
        @if (onlyPackage(node); as pkg) {
          <span class="ah-badge" [class]="packageBadge(pkg.tone)"
            ><span class="ah-badge__dot"></span>{{ pkg.label }}</span
          >
        } @else {
          <span class="ah-badge" [class]="badge(node.state)"
            ><span class="ah-badge__dot"></span>{{ node.stateLabel }}</span
          >
        }
        <span class="ah-mono">{{ footNote(node) }}</span>
      </span>
    </ng-template>
  `,
})
export class FlowTab {
  private readonly context = inject(VoyageContext);
  private readonly canvas = viewChild<ElementRef<HTMLElement>>('canvas');
  private readonly destroyRef = inject(DestroyRef);

  protected readonly key = computed(() => this.context.key() ?? '');

  private readonly openQuestions = computed(() =>
    unanswered(this.context.handle()?.questions.value() ?? [])
  );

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
      openQuestions: this.openQuestions().length,
    });
  });

  /** The strip above the graph. */
  protected readonly now = computed(() =>
    flowNow(this.graph(), this.context.story(), this.openQuestions())
  );

  protected readonly apiLine = computed(() => {
    const story = this.context.story();
    return story === null ? '' : `${story.status} · ${story.phase}`;
  });

  protected readonly edges = signal<readonly DrawnEdge[]>([]);

  /** The graph's zoom, 1 at 100%; it lasts while the page is open. */
  protected readonly zoom = signal(1);
  protected readonly zoomPercent = computed(() =>
    Math.round(this.zoom() * 100)
  );

  /** Ctrl or Cmd with the wheel (or a pinch) zooms the graph; plain scrolling is left to the page. */
  protected onWheel(event: WheelEvent): void {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    this.zoom.set(wheelZoom(this.zoom(), event.deltaY));
  }

  /** +, − and 0 while the graph has focus. */
  protected onKey(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const next = keyZoom(this.zoom(), event.key);
    if (next === null) return;
    event.preventDefault();
    this.zoom.set(next);
  }

  constructor() {
    afterRenderEffect(() => {
      this.graph();
      this.zoom();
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

  protected nodeId(phase: string): string {
    return flowNodeId(phase);
  }

  protected icon(phase: string): string {
    return ICON[phase] ?? ICON['intake'] ?? '';
  }

  protected badge(state: FlowNodeState): string {
    return `ah-badge ${BADGE[state]}`;
  }

  protected packageBadge(tone: FlowPackage['tone']): string {
    return PACKAGE_BADGE[tone];
  }

  protected packageId(id: string): string {
    return flowPackageId(id);
  }

  /** How many packages a row holds when none waits on another. */
  protected perRow(count: number): number {
    return Math.min(count, 3);
  }

  protected aiu(nanoAiu: number, decimals = 1): string {
    return formatAiu(nanoAiu, decimals);
  }

  /** The classes of a phase node. */
  protected nodeClass(node: FlowNode): string {
    const only = this.onlyPackage(node);
    return [
      'node',
      node.kind === 'gate' ? 'node--gate' : '',
      node.state === 'next' ? 'node--next' : '',
      node.state === 'waiting' ? 'node--you' : '',
      node.state === 'active' ? 'node--live' : '',
      node.state === 'stopped' ? 'node--stopped' : '',
      only?.active === true && only.rework ? 'node--rework' : '',
    ]
      .filter((c) => c !== '')
      .join(' ');
  }

  /** The one package of implementation, shown inside its node; null with none or several. */
  protected onlyPackage(node: FlowNode): FlowPackage | null {
    return node.packages.length === 1 ? (node.packages[0] ?? null) : null;
  }

  /** Under a phase's name: who works there, or the one package's repository and pull request. */
  protected subtitle(node: FlowNode): string {
    const only = this.onlyPackage(node);
    return only === null ? node.who : `${only.repo} · ${packageRef(only)}`;
  }

  /** How many cells of the lane a phase takes: two or three for several packages, else one. */
  protected span(node: FlowNode): 1 | 2 | 3 {
    const n = node.packages.length;
    if (n < 2) return 1;
    return n > 2 || this.columns(node).length > 1 ? 3 : 2;
  }

  /** The packages by level: what starts first, then what waits on those, each column headed by what it waits on. */
  protected columns(
    node: FlowNode
  ): readonly { heading: string; packages: readonly FlowPackage[] }[] {
    const byLevel = new Map<number, FlowPackage[]>();
    for (const pkg of node.packages) {
      const list = byLevel.get(pkg.level) ?? [];
      list.push(pkg);
      byLevel.set(pkg.level, list);
    }
    return [...byLevel.entries()]
      .sort(([a], [b]) => a - b)
      .map(([level, packages]) => ({
        heading:
          level === 0
            ? 'Starts first'
            : `After ${[...new Set(packages.flatMap((p) => p.dependsOn))].join(', ')}`,
        packages,
      }));
  }

  /** Where a phase opens: its questions or decision, its packages, or its last run; null when there is nothing yet. */
  protected linkOf(node: FlowNode): readonly string[] | null {
    const base = ['/voyages', this.key()];
    if (
      node.state === 'waiting' &&
      this.context.story()?.status === 'awaiting_input'
    ) {
      return [...base, 'questions'];
    }
    switch (node.phase) {
      case 'planning':
      case 'plan_review':
        if (node.state !== 'next') return [...base, 'plan'];
        break;
      case 'implementation':
        if (node.packages.length > 0) return [...base, 'packages'];
        break;
      case 'delivery_gate':
        if (node.state !== 'next') return [...base, 'verification'];
        break;
    }
    const last = node.runs.at(-1);
    return last === undefined ? null : [...base, 'runs', last.id];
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

  /** "2 packages · 1 running · 1 done": the packages in one line, at the head of their group. */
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
    const only = this.onlyPackage(node);
    const what =
      only !== null
        ? `, ${only.repo} ${only.id}: ${only.doing || only.label}`
        : node.packages.length > 1
          ? `, ${this.packageSummary(node)}`
          : node.outcome !== null
            ? `, ${node.outcome}`
            : '';
    return `${node.label}: ${node.stateLabel}, ${node.who}${here}${what}`;
  }

  /** Measures the laid-out nodes and redraws the lines; writes only when they changed. */
  private layout(): void {
    const host = this.canvas()?.nativeElement;
    const graph = this.graph();
    if (host === undefined || graph === null) return;
    const origin = host.getBoundingClientRect();
    // Measured on screen, zoomed; the lines are drawn inside the zoomed graph, so in its own units.
    const scale = this.zoom();
    const boxOf = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      return {
        left: (r.left - origin.left) / scale,
        top: (r.top - origin.top) / scale,
        right: (r.right - origin.left) / scale,
        bottom: (r.bottom - origin.top) / scale,
      };
    };
    const singleColumn = this.isSingleColumn(host, boxOf);
    const drawn: DrawnEdge[] = [];
    for (const link of graph.links) {
      const from = host.querySelector(`#${link.from} [data-node]`);
      const to = host.querySelector(`#${link.to} [data-node]`);
      const fromCell = host.querySelector(`#${link.from}`);
      const toCell = host.querySelector(`#${link.to}`);
      if (!from || !to || !fromCell || !toCell) continue;
      const laneA = fromCell.closest('[data-lane]');
      const laneB = toCell.closest('[data-lane]');
      let gapY: number | null = null;
      if (laneA !== null && laneB !== null && laneA !== laneB) {
        const boxA = boxOf(laneA);
        const boxB = boxOf(laneB);
        gapY =
          boxA.top > boxB.bottom
            ? (boxB.bottom + boxA.top) / 2
            : (boxA.bottom + boxB.top) / 2;
      }
      // A line leaves a cell from its bottom and enters a node at its top.
      const a = link.kind === 'back' ? boxOf(from) : boxOf(fromCell);
      const fromNode = boxOf(from);
      const source: Box = { ...a, top: fromNode.top, right: fromNode.right };
      const path = edgePath(
        source,
        boxOf(to),
        link.kind === 'back',
        gapY,
        singleColumn
      );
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
      before.every((e, i) => {
        const next = drawn[i];
        return (
          next !== undefined &&
          e.id === next.id &&
          e.d === next.d &&
          e.kind === next.kind &&
          e.label === next.label &&
          e.x === next.x &&
          e.y === next.y
        );
      });
    if (!same) this.edges.set(drawn);
  }

  /** Whether the lanes have collapsed into one vertical column (narrow viewport). */
  private isSingleColumn(
    host: HTMLElement,
    boxOf: (el: Element) => Box
  ): boolean {
    for (const row of host.querySelectorAll('.lane__row')) {
      const cells = row.querySelectorAll(':scope > .lane__cell');
      if (cells.length < 2) continue;
      const firstCell = cells[0];
      const secondCell = cells[1];
      if (firstCell === undefined || secondCell === undefined) continue;
      const first = boxOf(firstCell);
      const second = boxOf(secondCell);
      return first.bottom > first.top && second.top >= first.bottom;
    }
    return false;
  }
}

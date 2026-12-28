/**
 * The "Now" strip above the Flow graph: where the voyage stands and what it needs from a person, in one sentence, with
 * the first open questions and a link to the tab where the work is. It replaces a column of facts beside the graph.
 * Pure: it reads the graph, the story and the questions.
 */
import type { Question, Story } from '@core/api/types';
import type { VoyageTab } from '../../context/default-tab';
import { plural, type FlowGraph, type FlowPackage } from './flow-model';

/** How many open questions the strip quotes; the Questions tab has them all. */
export const NOW_QUESTIONS = 2;

/** The strip. */
export interface FlowNow {
  /** `you` waits on a person, `live` works, `done` delivered. */
  readonly tone: 'you' | 'live' | 'done';
  readonly eyebrow: string;
  readonly title: string;
  /** Questions quoted under the title, plain text from the API. */
  readonly questions: readonly string[];
  /** "and 2 more", when more questions wait than are quoted. */
  readonly more: string | null;
  readonly action: { readonly label: string; readonly tab: VoyageTab } | null;
}

/** The packages in one sentence: "billing-api: Attempt 2 is running", "1 of 2 packages done, 1 running". */
export function packageSentence(packages: readonly FlowPackage[]): string {
  const [only] = packages;
  if (packages.length === 1 && only !== undefined) {
    return `${only.repo}: ${only.doing || only.label}`;
  }
  const done = packages.filter((p) => p.tone === 'ok' && !p.active).length;
  const running = packages.filter((p) => p.active).length;
  const waiting = packages.filter(
    (p) => !p.active && p.waitingOn.length > 0 && p.tone !== 'ok'
  ).length;
  const stuck = packages.filter(
    (p) => !p.active && (p.tone === 'bad' || p.tone === 'warn')
  ).length;
  const parts = [`${done} of ${plural(packages.length, 'package')} done`];
  if (running > 0) parts.push(`${running} running`);
  if (waiting > 0) parts.push(`${waiting} waiting`);
  if (stuck > 0)
    parts.push(`${stuck} ${stuck === 1 ? 'needs' : 'need'} a look`);
  return parts.join(', ');
}

/** The strip for a voyage; null until its graph is drawn, and for a stopped voyage, whose banner says it all. */
export function flowNow(
  graph: FlowGraph | null,
  story: Story | null,
  openQuestions: readonly Question[]
): FlowNow | null {
  if (graph === null || story === null) return null;
  const node = graph.lanes
    .flatMap((lane) => lane.nodes)
    .find((n) => n.phase === graph.current);
  const none = { questions: [], more: null } as const;
  if (node === undefined) {
    if (story.phase !== 'done') return null;
    return {
      tone: 'done',
      eyebrow: 'Now',
      title: 'Delivered',
      ...none,
      action: null,
    };
  }
  const phase = node.label.toLowerCase();
  switch (node.state) {
    case 'waiting': {
      if (story.status === 'awaiting_input') {
        const n = openQuestions.length;
        const quoted = openQuestions.slice(0, NOW_QUESTIONS).map((q) => q.text);
        return {
          tone: 'you',
          eyebrow: 'Now · waiting on you',
          title:
            n > 0
              ? `The ${node.who} needs ${plural(n, 'answer')} to go on`
              : `The ${node.who} is waiting for answers`,
          questions: quoted,
          more: n > quoted.length ? `and ${n - quoted.length} more` : null,
          action: { label: 'Answer questions', tab: 'questions' },
        };
      }
      if (node.phase === 'plan_review') {
        return {
          tone: 'you',
          eyebrow: 'Now · waiting on you',
          title: 'The plan waits for your decision',
          ...none,
          action: { label: 'Open the plan', tab: 'plan' },
        };
      }
      return {
        tone: 'you',
        eyebrow: 'Now · waiting on you',
        title: `The ${phase} waits for your decision`,
        ...none,
        action: { label: 'Open verification', tab: 'verification' },
      };
    }
    case 'active': {
      if (node.packages.length > 0) {
        return {
          tone: 'live',
          eyebrow: `Now · ${phase}`,
          title: packageSentence(node.packages),
          ...none,
          action: { label: 'Work packages', tab: 'packages' },
        };
      }
      return {
        tone: 'live',
        eyebrow: `Now · ${phase}`,
        title:
          node.stateLabel === 'Queued'
            ? `${node.label} is queued`
            : `The ${node.who} is working on ${phase}`,
        ...none,
        action: { label: 'Runs', tab: 'runs' },
      };
    }
    case 'stopped':
      // The halt or block banner above the tabs already says why and what to do.
      return null;
    case 'done':
    case 'next':
      return {
        tone: 'done',
        eyebrow: 'Now',
        title: `${node.stateLabel} at ${phase}`,
        ...none,
        action: null,
      };
  }
}

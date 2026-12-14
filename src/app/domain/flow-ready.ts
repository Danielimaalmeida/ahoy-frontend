/**
 * The In progress page's "Ready to start" column: the Jira items ready to start, sorted and grouped as the person chose,
 * a few per group, and that choice read back from storage. Pure: the items and the stored text come in as values.
 */
import { readinessWords, type Tagged } from './flow';
import { priorityRank } from './jira-priority';
import { isRecord } from './records';
import type { BacklogReadiness } from './types';

/** What the column reads of a Jira item (`JiraBacklogIssue`). */
export interface ReadyIssue {
  readonly key: string;
  readonly summary: string;
  readonly status: string;
  readonly priority: string | null;
  readonly updatedAt: string;
  readonly sprint: { readonly name: string } | null;
  readonly readiness: BacklogReadiness;
}

/** How the column sorts: the backlog's own order (Jira's rank), the priority, or the newest change first. */
export const READY_SORTS = ['backlog', 'priority', 'updated'] as const;
export type ReadySort = (typeof READY_SORTS)[number];

/** How the column groups: by readiness for the harness, not at all, by Jira status or by sprint. */
export const READY_GROUPINGS = [
  'readiness',
  'none',
  'status',
  'sprint',
] as const;
export type ReadyGrouping = (typeof READY_GROUPINGS)[number];

/** Each choice in words, for the column's two selects. */
export const READY_SORT_WORDS: Readonly<Record<ReadySort, string>> = {
  backlog: 'Backlog order',
  priority: 'Priority',
  updated: 'Last updated',
};
export const READY_GROUPING_WORDS: Readonly<Record<ReadyGrouping, string>> = {
  readiness: 'By readiness',
  none: 'No groups',
  status: 'By Jira status',
  sprint: 'By sprint',
};

/** How many items a group shows before "Show N more". */
export const READY_PER_GROUP = 3;

/** One group of the column; `badge` is the readiness group's `ah-badge` modifier, null for the others. */
export interface ReadyGroup<T extends ReadyIssue> {
  readonly id: string;
  readonly label: string | null;
  readonly badge: Tagged['badge'] | null;
  readonly items: readonly T[];
}

/** The items in the order asked; the backlog order is the order Jira gave. Ties keep that order. */
export function sortReady<T extends ReadyIssue>(
  items: readonly T[],
  sort: ReadySort
): T[] {
  const indexed = items.map((item, index) => ({ item, index }));
  const byIndex = (a: { index: number }, b: { index: number }) =>
    a.index - b.index;
  if (sort === 'priority')
    indexed.sort(
      (a, b) =>
        priorityRank(a.item.priority) - priorityRank(b.item.priority) ||
        byIndex(a, b)
    );
  else if (sort === 'updated')
    indexed.sort(
      (a, b) =>
        b.item.updatedAt.localeCompare(a.item.updatedAt) || byIndex(a, b)
    );
  return indexed.map((i) => i.item);
}

const READINESS_ORDER: readonly BacklogReadiness['verdict'][] = [
  'ready',
  'attention',
  'missing',
];

/** The sorted items in groups: readiness in its own order, status and sprint as first met, "No sprint" last. */
export function groupReady<T extends ReadyIssue>(
  items: readonly T[],
  grouping: ReadyGrouping
): ReadyGroup<T>[] {
  if (grouping === 'none')
    return items.length === 0
      ? []
      : [{ id: 'all', label: null, badge: null, items }];
  if (grouping === 'readiness')
    return READINESS_ORDER.map((verdict) => {
      const { label, badge } = readinessWords(verdict);
      return {
        id: `readiness:${verdict}`,
        label,
        badge,
        items: items.filter((i) => i.readiness.verdict === verdict),
      };
    }).filter((g) => g.items.length > 0);
  const nameOf =
    grouping === 'status' ? (i: T) => i.status : (i: T) => i.sprint?.name ?? '';
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const name = nameOf(item);
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  const named = [...groups.entries()].filter(([name]) => name !== '');
  const unnamed = groups.get('') ?? [];
  return [
    ...named.map(([name, group]) => ({
      id: `${grouping}:${name}`,
      label: name,
      badge: null,
      items: group,
    })),
    ...(unnamed.length > 0
      ? [
          {
            id: `${grouping}:`,
            label: grouping === 'sprint' ? 'No sprint' : 'No status',
            badge: null,
            items: unnamed,
          },
        ]
      : []),
  ];
}

/** Whether a group starts closed: the items not ready for the harness, which nobody starts first. */
export function startsClosed(groupId: string): boolean {
  return groupId === 'readiness:missing';
}

/** The column's choices as remembered. */
export interface ReadyPrefs {
  readonly sort: ReadySort;
  readonly grouping: ReadyGrouping;
}

/** What the column shows before the person chooses. */
export const DEFAULT_READY_PREFS: ReadyPrefs = {
  sort: 'backlog',
  grouping: 'readiness',
};

const isSort = (v: unknown): v is ReadySort => READY_SORTS.some((s) => s === v);
const isGrouping = (v: unknown): v is ReadyGrouping =>
  READY_GROUPINGS.some((g) => g === v);

/** The choices stored as JSON, or the defaults for anything missing, unknown or unreadable. */
export function readyPrefsOf(stored: string | null): ReadyPrefs {
  if (stored === null) return DEFAULT_READY_PREFS;
  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch {
    return DEFAULT_READY_PREFS;
  }
  if (!isRecord(value)) return DEFAULT_READY_PREFS;
  return {
    sort: isSort(value['sort']) ? value['sort'] : DEFAULT_READY_PREFS.sort,
    grouping: isGrouping(value['grouping'])
      ? value['grouping']
      : DEFAULT_READY_PREFS.grouping,
  };
}

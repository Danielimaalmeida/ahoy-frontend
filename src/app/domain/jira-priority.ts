/** Jira priorities in order. Pure. */

/** Jira's usual priority names, most urgent first; any other name goes after them. */
const PRIORITY_ORDER = [
  'blocker',
  'highest',
  'critical',
  'high',
  'major',
  'medium',
  'low',
  'minor',
  'lowest',
  'trivial',
];

/** Where a priority sorts: the known names in Jira's order, then the others, then no priority. */
export function priorityRank(priority: string | null): number {
  const name = (priority ?? '').trim().toLowerCase();
  if (name === '') return PRIORITY_ORDER.length + 1;
  const rank = PRIORITY_ORDER.indexOf(name);
  return rank === -1 ? PRIORITY_ORDER.length : rank;
}

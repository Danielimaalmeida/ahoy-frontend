import { describe, expect, it } from 'vitest';
import {
  DEFAULT_READY_PREFS,
  groupReady,
  readyPrefsOf,
  sortReady,
  startsClosed,
  type ReadyIssue,
} from './flow-ready';
import type { BacklogReadiness } from './types';

/** A Jira item ready to start; fictional. */
function item(key: string, more: Partial<ReadyIssue> = {}): ReadyIssue {
  return {
    key,
    summary: `Story ${key}`,
    status: 'Selected for Development',
    priority: null,
    updatedAt: '2026-12-01T10:00:00.000Z',
    sprint: null,
    readiness: { verdict: 'ready', reasons: [] },
    ...more,
  };
}

const verdict = (v: BacklogReadiness['verdict']): BacklogReadiness => ({
  verdict: v,
  reasons: [],
});

const keysOf = (items: readonly ReadyIssue[]): string[] =>
  items.map((i) => i.key);

describe('sorting the stories ready to start', () => {
  const items = [
    item('PROJ-1', { priority: 'Low', updatedAt: '2026-12-02T10:00:00Z' }),
    item('PROJ-2', { priority: 'High', updatedAt: '2026-12-01T10:00:00Z' }),
    item('PROJ-3', { priority: null, updatedAt: '2026-12-03T10:00:00Z' }),
    item('PROJ-4', { priority: 'High', updatedAt: '2026-12-02T10:00:00Z' }),
  ];

  it('keeps the backlog order Jira gave', () => {
    expect(keysOf(sortReady(items, 'backlog'))).toEqual([
      'PROJ-1',
      'PROJ-2',
      'PROJ-3',
      'PROJ-4',
    ]);
  });

  it('puts the highest priority first, ties in backlog order and no priority last', () => {
    expect(keysOf(sortReady(items, 'priority'))).toEqual([
      'PROJ-2',
      'PROJ-4',
      'PROJ-1',
      'PROJ-3',
    ]);
  });

  it('puts the newest change first, ties in backlog order', () => {
    expect(keysOf(sortReady(items, 'updated'))).toEqual([
      'PROJ-3',
      'PROJ-1',
      'PROJ-4',
      'PROJ-2',
    ]);
  });

  it('leaves the list it was given as it was', () => {
    sortReady(items, 'priority');
    expect(keysOf(items)).toEqual(['PROJ-1', 'PROJ-2', 'PROJ-3', 'PROJ-4']);
  });
});

describe('grouping the stories ready to start', () => {
  it('groups by readiness as ready, check fit, not ready, leaving out empty groups', () => {
    const groups = groupReady(
      [
        item('PROJ-1', { readiness: verdict('missing') }),
        item('PROJ-2'),
        item('PROJ-3', { readiness: verdict('missing') }),
      ],
      'readiness'
    );
    expect(groups.map((g) => [g.id, g.label, keysOf(g.items)])).toEqual([
      ['readiness:ready', 'Ready', ['PROJ-2']],
      ['readiness:missing', 'Not ready', ['PROJ-1', 'PROJ-3']],
    ]);
    expect(groups[0]!.badge).not.toBeNull();
  });

  it('shows one group without a heading when not grouping, and none when nothing is ready', () => {
    expect(groupReady([item('PROJ-1')], 'none')).toEqual([
      { id: 'all', label: null, badge: null, items: [item('PROJ-1')] },
    ]);
    expect(groupReady([], 'none')).toEqual([]);
    expect(groupReady([], 'readiness')).toEqual([]);
  });

  it('groups by sprint in the order first met, with the items in no sprint last', () => {
    const groups = groupReady(
      [
        item('PROJ-1'),
        item('PROJ-2', { sprint: { name: 'Sprint 9' } }),
        item('PROJ-3', { sprint: { name: 'Sprint 8' } }),
        item('PROJ-4', { sprint: { name: 'Sprint 9' } }),
      ],
      'sprint'
    );
    expect(groups.map((g) => [g.label, keysOf(g.items)])).toEqual([
      ['Sprint 9', ['PROJ-2', 'PROJ-4']],
      ['Sprint 8', ['PROJ-3']],
      ['No sprint', ['PROJ-1']],
    ]);
  });

  it('groups by Jira status in the order first met', () => {
    const groups = groupReady(
      [
        item('PROJ-1', { status: 'To Do' }),
        item('PROJ-2'),
        item('PROJ-3', { status: 'To Do' }),
      ],
      'status'
    );
    expect(groups.map((g) => [g.id, keysOf(g.items)])).toEqual([
      ['status:To Do', ['PROJ-1', 'PROJ-3']],
      ['status:Selected for Development', ['PROJ-2']],
    ]);
  });

  it('starts only the not ready group closed', () => {
    expect(startsClosed('readiness:missing')).toBe(true);
    expect(startsClosed('readiness:ready')).toBe(false);
    expect(startsClosed('readiness:attention')).toBe(false);
    expect(startsClosed('sprint:Sprint 9')).toBe(false);
  });
});

describe('the remembered choices', () => {
  it('reads back a stored sort and grouping', () => {
    expect(
      readyPrefsOf(JSON.stringify({ sort: 'priority', grouping: 'sprint' }))
    ).toEqual({ sort: 'priority', grouping: 'sprint' });
  });

  it('falls back to the defaults for nothing stored, broken JSON or something that is not an object', () => {
    expect(readyPrefsOf(null)).toEqual(DEFAULT_READY_PREFS);
    expect(readyPrefsOf('{not json')).toEqual(DEFAULT_READY_PREFS);
    expect(readyPrefsOf('"priority"')).toEqual(DEFAULT_READY_PREFS);
    expect(readyPrefsOf('null')).toEqual(DEFAULT_READY_PREFS);
  });

  it('keeps a known choice and replaces an unknown one with its default', () => {
    expect(
      readyPrefsOf(JSON.stringify({ sort: 'random', grouping: 'status' }))
    ).toEqual({ sort: 'backlog', grouping: 'status' });
    expect(
      readyPrefsOf(JSON.stringify({ sort: 'updated', grouping: 3 }))
    ).toEqual({ sort: 'updated', grouping: 'readiness' });
  });
});

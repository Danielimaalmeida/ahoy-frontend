import type { PlanMark, PlanRow } from '@domain/plan-outline';
import { buildPlanTree } from './plan-tree';

const row = (mark: PlanMark, name: string): PlanRow => ({
  mark,
  name,
  note: '',
  refs: [],
});

describe('buildPlanTree', () => {
  it('groups files under the whole path of their folder, in the order of the plan', () => {
    const nodes = buildPlanTree([
      row('~', 'src/a/One.java'),
      row('+', 'src/a/Two.java'),
      row('-', 'src/b/c/Three.java'),
    ]);
    expect(nodes.map((n) => [n.depth, n.label, n.folder])).toEqual([
      [0, 'src/a', true],
      [1, 'One.java', false],
      [1, 'Two.java', false],
      [0, 'src/b/c', true],
      [1, 'Three.java', false],
    ]);
    expect(nodes[1]?.row?.mark).toBe('~');
    expect(nodes[4]?.row?.mark).toBe('-');
    expect(nodes[0]?.row).toBeNull();
  });

  it('puts what is not in a folder last, at the top', () => {
    const nodes = buildPlanTree([
      row('+', 'an overdue badge component'),
      row('~', 'src/Page.tsx'),
    ]);
    expect(nodes.map((n) => [n.depth, n.label])).toEqual([
      [0, 'src'],
      [1, 'Page.tsx'],
      [0, 'an overdue badge component'],
    ]);
  });

  it('keeps a folder the plan names whole as a marked line', () => {
    const nodes = buildPlanTree([row('-', 'src/old/')]);
    expect(nodes.map((n) => [n.label, n.folder, n.row?.mark, n.depth])).toEqual(
      [['src/old', true, '-', 0]]
    );
  });
});

import { describe, expect, it } from 'vitest';
import {
  BACK_DROP,
  TITLE_OFFSET,
  edgePath,
  roundedPath,
  type Box,
} from './flow-edges';

const box = (left: number, top: number, width = 160, height = 80): Box => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

describe('edgePath', () => {
  it('joins two nodes of one row with a straight line at the height of their titles', () => {
    const path = edgePath(box(0, 0), box(200, 0, 160, 120), false, null);
    expect(path?.d).toBe(`M160,${TITLE_OFFSET} L198,${TITLE_OFFSET}`);
  });

  it('goes down to the gap between lanes, across and down into a node of a later row', () => {
    const path = edgePath(box(600, 0), box(0, 200), false, 140);
    expect(path?.d.startsWith('M680,80')).toBe(true);
    expect(path?.d).toContain('140');
    expect(path?.d.endsWith('L80,198')).toBe(true);
  });

  it('draws a straight line down when the nodes are in one column', () => {
    expect(edgePath(box(0, 0), box(0, 120), false, null)?.d).toBe(
      'M80,80 L80,118'
    );
  });

  it('joins a package to one in the next column and a lower row from side to side', () => {
    const path = edgePath(box(0, 0), box(200, 100), false, null);
    expect(path?.d.startsWith(`M160,${TITLE_OFFSET}`)).toBe(true);
    expect(path?.d).toContain('180');
    expect(path?.d.endsWith(`L198,${100 + TITLE_OFFSET}`)).toBe(true);
  });

  it('loops a send-back under the two nodes and puts its label on the loop', () => {
    const path = edgePath(box(400, 0), box(200, 0), true, null);
    expect(path?.labelAt).toEqual({ x: 380, y: 80 + BACK_DROP });
  });

  it('leaves a send-back undrawn when stacked in one lane or in a single-column layout', () => {
    expect(edgePath(box(0, 200), box(0, 0), true, null)).toBeNull();
    expect(edgePath(box(0, 200), box(0, 0), true, 140, true)).toBeNull();
    expect(edgePath(box(400, 0), box(200, 0), true, null, true)).toBeNull();
  });

  it('draws a cross-lane send-back from a lower lane up to an earlier lane with its label in the lane gap', () => {
    const aligned = edgePath(box(0, 200), box(0, 0), true, 140);
    expect(aligned).toEqual({
      d: 'M40,200 L40,82',
      labelAt: { x: 40, y: 140 },
    });

    const offset = edgePath(box(400, 200), box(0, 0), true, 140);
    expect(offset?.d.startsWith('M440,200')).toBe(true);
    expect(offset?.d).toContain('140');
    expect(offset?.d.endsWith('L80,82')).toBe(true);
    expect(offset?.labelAt).toEqual({ x: 260, y: 140 });
  });
});

describe('roundedPath', () => {
  it('rounds each corner of an orthogonal path', () => {
    expect(
      roundedPath([
        [0, 0],
        [0, 20],
        [20, 20],
      ])
    ).toBe('M0,0 L0,12 Q0,20 8,20 L20,20');
  });
});

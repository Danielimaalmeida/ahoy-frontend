import { describe, expect, it } from 'vitest';
import { ZOOM_MAX, ZOOM_MIN, clampZoom, keyZoom, wheelZoom } from './flow-zoom';

describe('flow zoom', () => {
  it('zooms in when the wheel turns up and out when it turns down', () => {
    expect(wheelZoom(1, -100)).toBeGreaterThan(1);
    expect(wheelZoom(1, 100)).toBeLessThan(1);
  });

  it('keeps the zoom between its limits without rounding away precision', () => {
    expect(wheelZoom(1, 100000)).toBe(ZOOM_MIN);
    expect(wheelZoom(1, -100000)).toBe(ZOOM_MAX);
    expect(clampZoom(1.23456)).toBe(1.23456);
  });

  it('accumulates small trackpad/pinch wheel deltas instead of rounding each step away', () => {
    let zoom = 1;
    for (let i = 0; i < 100; i++) {
      zoom = wheelZoom(zoom, -1);
    }
    expect(zoom).toBeCloseTo(Math.exp(0.1), 6);
    expect(Math.round(zoom * 100)).toBe(111);
  });

  it('zooms with + and −, resets with 0 and ignores other keys', () => {
    expect(keyZoom(1, '+')).toBe(1.1);
    expect(keyZoom(1, '=')).toBe(1.1);
    expect(keyZoom(1, '-')).toBe(0.9);
    expect(keyZoom(1.3, '0')).toBe(1);
    expect(keyZoom(1, 'a')).toBeNull();
  });
});

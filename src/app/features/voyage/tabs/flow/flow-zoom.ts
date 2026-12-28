/**
 * The Flow graph's zoom, as Figma does it: Ctrl or Cmd with the scroll wheel (a trackpad pinch arrives the same way),
 * and +, − and 0 while the graph has focus. Plain scrolling keeps moving the page. Pure: the component listens.
 */

/** The smallest and largest zoom. */
export const ZOOM_MIN = 0.6;
export const ZOOM_MAX = 1.5;

/** How much one key press changes the zoom. */
export const ZOOM_STEP = 0.1;

/** How fast the wheel zooms: a wheel notch (about 100) is about 10%. */
const WHEEL_RATE = 0.001;

/** The zoom kept between the limits. */
export function clampZoom(zoom: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
}

/** The zoom after a wheel turn: up (negative `deltaY`) zooms in. Keeps full precision so small deltas accumulate. */
export function wheelZoom(zoom: number, deltaY: number): number {
  return clampZoom(zoom * Math.exp(-deltaY * WHEEL_RATE));
}

/** The zoom after a key press, or null for a key that does not zoom. */
export function keyZoom(zoom: number, key: string): number | null {
  switch (key) {
    case '+':
    case '=':
      return Math.round(clampZoom(zoom + ZOOM_STEP) * 100) / 100;
    case '-':
    case '_':
      return Math.round(clampZoom(zoom - ZOOM_STEP) * 100) / 100;
    case '0':
      return 1;
    default:
      return null;
  }
}

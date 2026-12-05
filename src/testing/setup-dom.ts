/**
 * Runs once before the specs (`setupFiles` of the `test` target). jsdom has no `window.matchMedia`, and Density's
 * components ask it whether the device is touch-first when they start, so every query here answers "no match".
 */
if (typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
}

// Density's form field watches its size with a ResizeObserver, which jsdom lacks too; it never fires here.
if (typeof window.ResizeObserver !== 'function') {
  window.ResizeObserver = class {
    observe = (): void => undefined;
    unobserve = (): void => undefined;
    disconnect = (): void => undefined;
  };
}

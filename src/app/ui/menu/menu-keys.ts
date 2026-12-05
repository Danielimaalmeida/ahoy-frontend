/**
 * The keys of a `role="menu"` of buttons (WAI-ARIA menu button pattern): ArrowDown and ArrowUp move to the next and
 * previous item and wrap, Home and End go to the first and last, Escape closes the menu and puts the focus back on its
 * button, and Tab closes it and lets the focus move on. `items` are the menu's items in order, including those marked
 * `aria-disabled`, which keep their place so that the keyboard reaches their reason. `close(refocus)` closes the menu.
 */
export function menuKey(
  event: KeyboardEvent,
  items: readonly HTMLElement[],
  close: (refocus: boolean) => void
): void {
  const at = items.findIndex((item) => item === document.activeElement);
  const move = (to: number): void => {
    event.preventDefault();
    items[(to + items.length) % items.length]?.focus();
  };
  switch (event.key) {
    case 'ArrowDown':
      return move(at + 1);
    case 'ArrowUp':
      return move(at - 1);
    case 'Home':
      return move(0);
    case 'End':
      return move(items.length - 1);
    case 'Escape':
      event.preventDefault();
      return close(true);
    case 'Tab':
      return close(false);
  }
}

/** Whether a click landed outside `area`, so that a menu open inside it closes. */
export function clickedOutside(event: Event, area: Element | null): boolean {
  return !(
    area !== null &&
    event.target instanceof Node &&
    area.contains(event.target)
  );
}

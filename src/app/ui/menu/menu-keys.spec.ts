import { clickedOutside, menuKey } from './menu-keys';

function menu(count: number): HTMLButtonElement[] {
  const host = document.createElement('div');
  document.body.append(host);
  return Array.from({ length: count }, (_, i) => {
    const b = document.createElement('button');
    b.textContent = `item ${i}`;
    host.append(b);
    return b;
  });
}

function press(key: string): KeyboardEvent {
  return new KeyboardEvent('keydown', { key, cancelable: true });
}

describe('menuKey', () => {
  afterEach(() => document.body.replaceChildren());

  it('moves down and up between items and wraps at both ends', () => {
    const items = menu(3);
    items[2]!.focus();
    menuKey(press('ArrowDown'), items, () => undefined);
    expect(document.activeElement).toBe(items[0]);
    menuKey(press('ArrowUp'), items, () => undefined);
    expect(document.activeElement).toBe(items[2]);
  });

  it('goes to the first item on Home and the last on End', () => {
    const items = menu(3);
    items[1]!.focus();
    menuKey(press('End'), items, () => undefined);
    expect(document.activeElement).toBe(items[2]);
    menuKey(press('Home'), items, () => undefined);
    expect(document.activeElement).toBe(items[0]);
  });

  it('reaches an item marked aria-disabled, so its reason can be read', () => {
    const items = menu(2);
    items[1]!.setAttribute('aria-disabled', 'true');
    items[0]!.focus();
    menuKey(press('ArrowDown'), items, () => undefined);
    expect(document.activeElement).toBe(items[1]);
  });

  it('closes back to the menu button on Escape and without refocus on Tab', () => {
    const items = menu(1);
    const closed: boolean[] = [];
    const escape = press('Escape');
    menuKey(escape, items, (refocus) => closed.push(refocus));
    menuKey(press('Tab'), items, (refocus) => closed.push(refocus));
    expect(closed).toEqual([true, false]);
    expect(escape.defaultPrevented).toBe(true);
  });
});

describe('clickedOutside', () => {
  afterEach(() => document.body.replaceChildren());

  it('tells a click outside the area from one inside it', () => {
    const area = document.createElement('div');
    const inside = document.createElement('span');
    area.append(inside);
    document.body.append(area);
    const outside = document.createElement('p');
    document.body.append(outside);
    const at = (target: Element): Event => {
      const event = new MouseEvent('click', { bubbles: true });
      Object.defineProperty(event, 'target', { value: target });
      return event;
    };
    expect(clickedOutside(at(inside), area)).toBe(false);
    expect(clickedOutside(at(outside), area)).toBe(true);
    expect(clickedOutside(at(outside), null)).toBe(true);
  });
});

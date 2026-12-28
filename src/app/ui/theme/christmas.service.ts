import { Injectable, inject, signal } from '@angular/core';
import { THEME_STORAGE } from './theme.service';

/** Temporary Christmas decoration: a six-armed snowflake in a 24×24 box, drawn with strokes. */
export const SNOWFLAKE_PATH =
  'M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9.5 3.5 12 6l2.5-2.5M9.5 20.5 12 18l2.5 2.5M4.3 10.3 7.6 9 7 5.6M19.7 13.7 16.4 15l.6 3.4M4.3 13.7 7.6 15 7 18.4M19.7 10.3 16.4 9l.6-3.4';

/** The `localStorage` key that remembers whether the Christmas decorations are on. */
export const CHRISTMAS_STORAGE_KEY = 'ahoy.christmas';

/**
 * Temporary: whether the side menu (and the top bar in `/_kit`) wears its Christmas decorations. On by default, remembered in `localStorage` when the
 * browser allows it. Delete with the decorations.
 */
@Injectable({ providedIn: 'root' })
export class ChristmasService {
  private readonly storage = inject(THEME_STORAGE);
  private readonly current = signal(this.stored());

  /** Whether the decorations are on. */
  readonly enabled = this.current.asReadonly();

  /** Turns the decorations on or off and remembers it. */
  set(enabled: boolean): void {
    this.current.set(enabled);
    try {
      this.storage?.setItem(CHRISTMAS_STORAGE_KEY, enabled ? 'on' : 'off');
    } catch {
      // Storage full or refused: the choice still applies until the page reloads.
    }
  }

  /** Switches the decorations on or off. */
  toggle(): void {
    this.set(!this.current());
  }

  /** The remembered choice: on unless `off` is stored. */
  private stored(): boolean {
    try {
      return this.storage?.getItem(CHRISTMAS_STORAGE_KEY) !== 'off';
    } catch {
      return true;
    }
  }
}

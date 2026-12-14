import { DOCUMENT } from '@angular/common';
import {
  DestroyRef,
  InjectionToken,
  Injectable,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { ApiClient } from '@core/api/api-client';
import type { FlowBoard, JiraBacklog, JiraBacklogIssue } from '@core/api/types';
import { CLOCK, type Timer } from '@core/realtime/clock';
import { isReadyStatus } from '@domain/flow';
import {
  groupReady,
  readyPrefsOf,
  sortReady,
  type ReadyGroup,
  type ReadyGrouping,
  type ReadyPrefs,
  type ReadySort,
} from '@domain/flow-ready';
import { StoreResource } from '@core/stores/resource';
import { StoriesStore } from '@core/stores/stories-store';

/** How long the page waits after a voyage changes before it reads `/flow` again, so a burst of events reads it once. */
export const FLOW_REFRESH_DELAY_MS = 1500;

/** The `localStorage` key that remembers how the "Ready to start" column is sorted and grouped. */
export const READY_PREFS_KEY = 'ahoy.inProgress.ready';

/** Where the column's choices are remembered: `localStorage`, or `null` when the browser refuses it. */
export const FLOW_STORAGE = new InjectionToken<Pick<
  Storage,
  'getItem' | 'setItem'
> | null>('FLOW_STORAGE', {
  providedIn: 'root',
  factory: () => {
    try {
      return inject(DOCUMENT).defaultView?.localStorage ?? null;
    } catch {
      return null;
    }
  },
});

/** Where the "Ready to start" column stands. */
export type ReadyState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'jira_off' }
  | { readonly kind: 'no_statuses' }
  | { readonly kind: 'error' }
  | { readonly kind: 'ready'; readonly items: readonly JiraBacklogIssue[] };

/**
 * The In progress page's data (`ahoy-hosted` design §5 "In progress"): `/flow`, read again shortly after any voyage
 * changes on the event stream, and the Jira items in a ready status that Ahoy has not started (`/jira/backlog`, with the
 * Jira settings' `readyStatuses`). Provided by the page. Read-only, 0 AIU.
 */
@Injectable()
export class FlowStore {
  private readonly api = inject(ApiClient);
  private readonly clock = inject(CLOCK);
  private readonly stories = inject(StoriesStore);

  /** The voyages on the board. */
  readonly board = new StoreResource<FlowBoard>(() => this.api.getFlow());
  /** The backlog, read only once there are ready statuses to keep. */
  private readonly backlog = new StoreResource<JiraBacklog>(() =>
    this.api.listJiraBacklog()
  );
  /** The Jira settings' ready statuses: null until read, `off` while Jira is off, `error` when unread. */
  private readonly statuses = signal<
    readonly string[] | 'off' | 'error' | null
  >(null);
  private timer: Timer | null = null;
  private readonly storage = inject(FLOW_STORAGE);
  private readonly prefsSignal = signal<ReadyPrefs>(this.readPrefs());

  /** How the "Ready to start" column is sorted and grouped, as last chosen on this browser. */
  readonly prefs = this.prefsSignal.asReadonly();

  /** The ready statuses as set, empty until read. */
  readonly readyStatuses = computed(() => {
    const value = this.statuses();
    return Array.isArray(value) ? value : [];
  });

  /** The "Ready to start" column: backlog items in a ready status, not on the board and not started in Ahoy. */
  readonly ready = computed<ReadyState>(() => {
    const statuses = this.statuses();
    if (statuses === null) return { kind: 'loading' };
    if (statuses === 'off') return { kind: 'jira_off' };
    if (statuses === 'error') return { kind: 'error' };
    if (statuses.length === 0) return { kind: 'no_statuses' };
    const backlog = this.backlog.value();
    if (backlog === undefined)
      return this.backlog.status() === 'error'
        ? { kind: 'error' }
        : { kind: 'loading' };
    const onBoard = new Set(
      (this.board.value()?.items ?? []).map((i) => i.story.key)
    );
    return {
      kind: 'ready',
      items: backlog.items.filter(
        (issue) =>
          isReadyStatus(issue.status, statuses) &&
          !onBoard.has(issue.key) &&
          this.stories.find(issue.key) === undefined
      ),
    };
  });

  /** The ready items, sorted and grouped as chosen; empty until the column is `ready`. */
  readonly readyGroups = computed<ReadyGroup<JiraBacklogIssue>[]>(() => {
    const ready = this.ready();
    if (ready.kind !== 'ready') return [];
    const { sort, grouping } = this.prefsSignal();
    return groupReady(sortReady(ready.items, sort), grouping);
  });

  /** Sorts the column another way and remembers it. */
  setSort(sort: ReadySort): void {
    this.savePrefs({ ...this.prefsSignal(), sort });
  }

  /** Groups the column another way and remembers it. */
  setGrouping(grouping: ReadyGrouping): void {
    this.savePrefs({ ...this.prefsSignal(), grouping });
  }

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.stories.use(destroyRef);
    // Any change to a voyage on the stream moves it on the board: read /flow again, once per burst. The voyages' own
    // first read is not a change, since /flow was read at the same time.
    let loaded = false;
    effect(() => {
      this.stories.stories();
      const ready = this.stories.status() === 'ready';
      if (!loaded) {
        loaded = ready;
        return;
      }
      untracked(() => this.schedule());
    });
    destroyRef.onDestroy(() => {
      this.timer?.cancel();
      this.board.dispose();
      this.backlog.dispose();
    });
  }

  /** Reads the board, the ready statuses and, when there are some, the backlog. */
  async load(): Promise<void> {
    await Promise.all([this.board.refresh(), this.loadReady()]);
  }

  /** Reads the ready statuses and the backlog again, after an error. */
  async loadReady(): Promise<void> {
    const settings = await this.api.getJiraSettings();
    if (!settings.ok) {
      this.statuses.set('error');
      return;
    }
    const jira = settings.value.jira;
    if (jira === null) {
      this.statuses.set('off');
      return;
    }
    this.statuses.set(jira.readyStatuses);
    if (jira.readyStatuses.length > 0) await this.backlog.refresh();
  }

  private schedule(): void {
    this.timer?.cancel();
    this.timer = this.clock.schedule(FLOW_REFRESH_DELAY_MS, () => {
      this.timer = null;
      void this.board.refresh();
    });
  }

  private readPrefs(): ReadyPrefs {
    try {
      return readyPrefsOf(this.storage?.getItem(READY_PREFS_KEY) ?? null);
    } catch {
      return readyPrefsOf(null);
    }
  }

  private savePrefs(prefs: ReadyPrefs): void {
    this.prefsSignal.set(prefs);
    try {
      this.storage?.setItem(READY_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Storage full or refused: the choice holds until the page reloads.
    }
  }
}

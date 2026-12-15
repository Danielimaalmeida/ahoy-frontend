import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { fail, ok } from '@core/api/api-error';
import type {
  FlowBoard,
  JiraBacklogIssue,
  JiraSettingsPage,
} from '@core/api/types';
import { FakeApi } from '@core/realtime/testing/fake-api';
import { EventBus } from '@core/realtime/event-bus';
import { anEvent } from '@core/realtime/testing/events';
import { FakeClock, settle } from '@core/realtime/testing/fake-clock';
import { FakeFetch, type SseBody } from '@core/realtime/testing/fake-fetch';
import { provideFakes } from '@core/realtime/testing/providers';
import {
  FLOW_REFRESH_DELAY_MS,
  FLOW_EVALUATION_POLL_MS,
  FLOW_EVALUATION_POLL_READS,
  FLOW_STORAGE,
  READY_PREFS_KEY,
} from './flow-store';
import { StoriesStore } from '@core/stores/stories-store';
import { CLOCK } from '@core/realtime/clock';
import {
  mockBackendInterceptor,
  provideMockBackend,
} from '@core/mock/mock-backend';
import { testServer } from '@testing/mock-backend/spec-helpers';
import getFlow from '@testing/fixtures/getFlow.json';
import getJiraSettings from '@testing/fixtures/getJiraSettings.json';
import { CLOCK as UI_CLOCK } from '@ui/pipes/clock';
import { FlowPage } from './flow-page';

const NOW = '2026-12-13T10:00:00.000Z';
const BOARD = getFlow as FlowBoard;
const SETTINGS = getJiraSettings as JiraSettingsPage;

/** A Jira backlog item; fictional. */
function issue(
  key: string,
  status: string,
  summary: string,
  more: Partial<JiraBacklogIssue> = {}
): JiraBacklogIssue {
  return {
    key,
    issueType: 'Story',
    summary,
    status,
    priority: null,
    updatedAt: '2026-12-12T10:00:00.000Z',
    sprint: null,
    readiness: { verdict: 'ready', reasons: [] },
    ...more,
  };
}

/** `localStorage` in memory. */
class FakeStorage {
  readonly items = new Map<string, string>();
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
}

const BACKLOG = [
  issue(
    'PROJ-240',
    'Selected for Development',
    'Show delivery slots at checkout'
  ),
  issue('PROJ-241', 'Open', 'Not ready yet'),
  // Already on the board, so it is not ready to start any more.
  issue('PROJ-231', 'Selected for Development', 'Export invoices as PDF'),
];

interface Rig {
  readonly fixture: ComponentFixture<FlowPage>;
  readonly root: HTMLElement;
  readonly api: FakeApi;
  readonly clock: FakeClock;
  readonly flush: () => Promise<void>;
  readonly storage: FakeStorage;
  readonly stream: SseBody;
}

/** Renders the page over fakes: the board of the fixture, Jira with "Selected for Development" and the backlog above. */
async function render(
  wire: (api: FakeApi) => void = () => undefined,
  storage = new FakeStorage()
): Promise<Rig> {
  const clock = new FakeClock(NOW);
  const api = new FakeApi();
  const net = new FakeFetch();
  const stream = net.stream();
  api.on('listStories', () =>
    Promise.resolve(ok({ items: [], nextCursor: null }))
  );
  api.on('getFlow', () => Promise.resolve(ok(BOARD)));
  api.on('getJiraSettings', () => Promise.resolve(ok(SETTINGS)));
  api.on('listJiraBacklog', () =>
    Promise.resolve(ok({ items: BACKLOG, total: BACKLOG.length }))
  );
  wire(api);
  TestBed.configureTestingModule({
    providers: [
      ...provideFakes({ api, clock, net }),
      provideRouter([]),
      { provide: UI_CLOCK, useValue: () => clock.now() },
      { provide: FLOW_STORAGE, useValue: storage },
    ],
  });
  const fixture = TestBed.createComponent(FlowPage);
  const flush = async (): Promise<void> => {
    await settle();
    fixture.detectChanges();
    await fixture.whenStable();
    await settle();
    fixture.detectChanges();
  };
  fixture.detectChanges();
  await flush();
  return {
    fixture,
    root: fixture.nativeElement as HTMLElement,
    api,
    clock,
    flush,
    storage,
    stream,
  };
}

/** Answers the backlog with `items`. */
const backlog =
  (items: readonly JiraBacklogIssue[]) =>
  (api: FakeApi): void => {
    api.on('listJiraBacklog', () =>
      Promise.resolve(ok({ items: [...items], total: items.length }))
    );
  };

/** `count` ready items PROJ-301 onwards, in "Selected for Development"; fictional. */
const readyMany = (count: number): JiraBacklogIssue[] =>
  Array.from({ length: count }, (_, i) =>
    issue(`PROJ-${301 + i}`, 'Selected for Development', `Story ${i + 1}`)
  );

/** The button whose text is `label`. */
function button(root: HTMLElement, label: string): HTMLButtonElement {
  const found = Array.from(root.querySelectorAll('button')).find(
    (b) => text(b) === label
  );
  if (found === undefined) throw new Error(`no button "${label}"`);
  return found;
}

/** Chooses `value` in the select named `label`. */
function choose(root: HTMLElement, label: string, value: string): void {
  const select = root.querySelector<HTMLSelectElement>(
    `select[aria-label="${label}"]`
  )!;
  select.value = value;
  select.dispatchEvent(new Event('change'));
}

/** The headings of the groups of "Ready to start", with their counts. */
const groupHeads = (root: HTMLElement): string[] =>
  Array.from(
    column(root, 'Ready to start').querySelectorAll('.group__head')
  ).map((h) => text(h).replace('▾', '').trim());

const text = (el: Node | null | undefined): string =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The column whose heading starts with `heading`. */
function column(root: HTMLElement, heading: string): HTMLElement {
  const found = Array.from(
    root.querySelectorAll<HTMLElement>('section.col')
  ).find((section) => text(section.querySelector('h2')).startsWith(heading));
  if (found === undefined) throw new Error(`no column "${heading}"`);
  return found;
}

/** The keys of the cards, or of the ready items, of a column, in order. */
const keys = (col: HTMLElement): string[] =>
  Array.from(col.querySelectorAll('.card [ahKey], .ready-item [ahKey]')).map(
    (k) => text(k)
  );

describe('In progress', () => {
  it('opens the home board over the mock /flow route', async () => {
    const { server, clock } = testServer();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([mockBackendInterceptor])),
        provideMockBackend(server),
        provideRouter([]),
        {
          provide: CLOCK,
          useValue: {
            now: () => new Date(clock.now()),
            schedule: (ms: number, callback: () => void) => ({
              cancel: clock.schedule(ms, callback),
            }),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(FlowPage);
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(text(root)).not.toContain('Could not read the voyages');
    expect(keys(column(root, 'Plan'))).toContain('PROJ-123');
    expect(root.querySelectorAll('.card').length).toBeGreaterThan(0);
    fixture.destroy();
  });

  it('puts each voyage in the column of its phase, and the ready Jira stories Ahoy has not started first', async () => {
    const { root } = await render();
    expect(text(root.querySelector('h1'))).toBe('In progress');
    expect(keys(column(root, 'Ready to start'))).toEqual(['PROJ-240']);
    expect(text(column(root, 'Ready to start'))).toContain(
      'Jira: Selected for Development'
    );
    expect(keys(column(root, 'Plan'))).toEqual(['PROJ-231']);
    expect(keys(column(root, 'Build'))).toEqual(['PROJ-224']);
    expect(keys(column(root, 'Deliver'))).toEqual(['PROJ-210']);
    expect(keys(column(root, 'Done'))).toEqual(['PROJ-205']);
  });

  it('says whose turn it is on each card, with the pull request, the slot and the release it is in', async () => {
    const { root } = await render();
    const plan = text(column(root, 'Plan'));
    expect(plan).toContain('Your turn: 2 questions');
    expect(plan).toContain('Answer');
    const build = text(column(root, 'Build'));
    expect(build).toContain('Work packages 2 of 4 done, 1 waiting on CI');
    expect(build).toMatch(/#488.*Open/);
    const deliver = text(column(root, 'Deliver'));
    expect(deliver).toContain('Your turn: accept the delivery');
    expect(deliver).toContain('Sent to TEST');
    expect(text(column(root, 'Done'))).toMatch(/#470.*Merged/);
  });

  it('counts in the header who waits on a person, what is in Ahoy and what is ready to start', async () => {
    const { root } = await render();
    const summary = text(root.querySelector('[aria-label="Summary"]'));
    expect(summary).toContain('2 wait on you');
    expect(summary).toContain('3 in Ahoy');
    expect(summary).toContain('1 ready to start');
    expect(summary).toContain('1 delivered in 14 days');
  });

  it('shows a voyage blocked at a ceiling in Build as waiting on you, not as delivered', async () => {
    const blocked = {
      ...BOARD.items[1]!,
      story: {
        ...BOARD.items[1]!.story,
        key: 'PROJ-226',
        phase: 'blocked',
        status: 'terminal' as const,
      },
    };
    const { root } = await render((a) => {
      a.on('listStories', () =>
        Promise.resolve(ok({ items: [blocked.story], nextCursor: null }))
      );
    });
    expect(keys(column(root, 'Build'))).toEqual(['PROJ-226', 'PROJ-224']);
    expect(text(column(root, 'Build'))).toContain(
      'Blocked: a person must unblock it'
    );
    expect(keys(column(root, 'Done'))).toEqual(['PROJ-205']);
    expect(text(root.querySelector('[aria-label="Summary"]'))).toContain(
      '3 wait on you'
    );
    expect(text(root.querySelector('[aria-label="Summary"]'))).toContain(
      '4 in Ahoy'
    );
    const card = column(root, 'Build').querySelector('.card')!;
    expect(card.querySelector('[title="Time in this phase"]')).toBeNull();
    expect(
      card
        .querySelector('a[aria-label="Open voyage for PROJ-226"]')
        ?.getAttribute('href')
    ).toBe('/voyages/PROJ-226');
  });

  it('waits for every story page before offering Start voyage, excluding stories outside the capped board', async () => {
    let finish!: (result: Awaited<ReturnType<FakeApi['listStories']>>) => void;
    const { root, flush } = await render((api) => {
      api.on('listStories', (query) =>
        query?.cursor === 'next'
          ? new Promise((resolve) => {
              finish = resolve;
            })
          : Promise.resolve(ok({ items: [], nextCursor: 'next' }))
      );
    });
    expect(
      column(root, 'Ready to start').querySelector('ah-skeleton')
    ).not.toBeNull();
    expect(keys(column(root, 'Ready to start'))).toEqual([]);
    finish(
      ok({
        items: [{ ...BOARD.items[0]!.story, key: 'PROJ-240' }],
        nextCursor: null,
      })
    );
    await flush();
    expect(keys(column(root, 'Ready to start'))).toEqual([]);
    expect(text(column(root, 'Ready to start'))).not.toContain('Start voyage');
  });

  it('retries a failed complete stories read with the Ready to start retry', async () => {
    let failed = true;
    const { root, api, flush } = await render((api) =>
      api.on('listStories', () =>
        Promise.resolve(
          failed
            ? fail({ kind: 'network' })
            : ok({ items: [], nextCursor: null })
        )
      )
    );
    expect(keys(column(root, 'Ready to start'))).toEqual([]);
    failed = false;
    button(column(root, 'Ready to start'), 'Try again').click();
    await flush();
    expect(api.callsOf('listStories')).toHaveLength(2);
    expect(keys(column(root, 'Ready to start'))).toEqual(['PROJ-240']);
  });

  it('groups the Jira items by how ready they are for the harness, the not ready ones closed at first', async () => {
    const { root, flush } = await render(
      backlog([
        issue('PROJ-240', 'Selected for Development', 'Show slots', {
          readiness: { verdict: 'missing', reasons: [] },
        }),
        issue('PROJ-242', 'Selected for Development', 'Pay by link'),
        issue('PROJ-243', 'Selected for Development', 'Refund in part', {
          readiness: { verdict: 'attention', reasons: [] },
        }),
      ])
    );
    expect(groupHeads(root)).toEqual(['Ready 1', 'Check fit 1', 'Not ready 1']);
    const ready = column(root, 'Ready to start');
    expect(keys(ready)).toEqual(['PROJ-242', 'PROJ-243']);
    const closed = Array.from(ready.querySelectorAll('.group__head')).at(-1)!;
    expect(closed.getAttribute('aria-expanded')).toBe('false');
    (closed as HTMLButtonElement).click();
    await flush();
    expect(closed.getAttribute('aria-expanded')).toBe('true');
    expect(keys(ready)).toEqual(['PROJ-242', 'PROJ-243', 'PROJ-240']);
  });

  it('offers Start voyage for a ready item and Refine in the Backlog for the others', async () => {
    const { root } = await render(
      backlog([
        issue('PROJ-242', 'Selected for Development', 'Pay by link'),
        issue('PROJ-243', 'Selected for Development', 'Refund in part', {
          readiness: { verdict: 'attention', reasons: [] },
        }),
      ])
    );
    const ready = column(root, 'Ready to start');
    const start = ready.querySelector<HTMLAnchorElement>(
      'a[aria-label="Start voyage for PROJ-242"]'
    )!;
    expect(start.getAttribute('href')).toContain('/voyages/new?key=PROJ-242');
    const refine = ready.querySelector<HTMLAnchorElement>(
      'a[aria-label="Refine PROJ-243 in the Backlog"]'
    )!;
    expect(refine.getAttribute('href')).toBe('/docks');
    expect(
      ready.querySelector('a[aria-label="Start voyage for PROJ-243"]')
    ).toBeNull();
  });

  it('shows three items a group, then the rest on Show N more, and fewer again', async () => {
    const { root, flush } = await render(backlog(readyMany(5)));
    const ready = column(root, 'Ready to start');
    expect(keys(ready)).toEqual(['PROJ-301', 'PROJ-302', 'PROJ-303']);
    button(root, 'Show 2 more').click();
    await flush();
    expect(keys(ready)).toHaveLength(5);
    button(root, 'Show fewer').click();
    await flush();
    expect(keys(ready)).toHaveLength(3);
  });

  it('sorts and groups as chosen, and remembers the choice on the next visit', async () => {
    const items = [
      issue('PROJ-242', 'Selected for Development', 'Pay by link', {
        priority: 'Low',
        sprint: { id: 1, name: 'Sprint 9', state: 'active' },
      }),
      issue('PROJ-243', 'Selected for Development', 'Refund in part', {
        priority: 'High',
      }),
    ];
    const { root, flush, storage } = await render(backlog(items));
    choose(root, 'Sort the stories ready to start', 'priority');
    choose(root, 'Group the stories ready to start', 'sprint');
    await flush();
    expect(groupHeads(root)).toEqual(['Sprint 9 1', 'No sprint 1']);
    choose(root, 'Group the stories ready to start', 'none');
    await flush();
    expect(groupHeads(root)).toEqual([]);
    expect(keys(column(root, 'Ready to start'))).toEqual([
      'PROJ-243',
      'PROJ-242',
    ]);
    expect(JSON.parse(storage.getItem(READY_PREFS_KEY)!)).toEqual({
      sort: 'priority',
      grouping: 'none',
    });

    TestBed.resetTestingModule();
    const again = await render(backlog(items), storage);
    expect(keys(column(again.root, 'Ready to start'))).toEqual([
      'PROJ-243',
      'PROJ-242',
    ]);
    const sort = again.root.querySelector<HTMLSelectElement>(
      'select[aria-label="Sort the stories ready to start"]'
    )!;
    expect(sort.value).toBe('priority');
  });

  it('asks for the ready statuses in Team settings when none is set, without reading the backlog', async () => {
    const { root, api } = await render((a) =>
      a.on('getJiraSettings', () =>
        Promise.resolve(
          ok({ ...SETTINGS, jira: { ...SETTINGS.jira!, readyStatuses: [] } })
        )
      )
    );
    expect(text(column(root, 'Ready to start'))).toContain(
      'Choose which Jira statuses mean ready'
    );
    expect(api.callsOf('listJiraBacklog')).toHaveLength(0);
  });

  it('shows the three latest delivered, the rest on Show N more, and says when a pull request is still open', async () => {
    const done = BOARD.items[3]!;
    const delivered = [1, 2, 3, 4].map((n) => ({
      ...done,
      story: { ...done.story, key: `PROJ-19${n}` },
      phaseSince: `2026-12-0${n}T10:00:00.000Z`,
      pullRequests:
        n === 4
          ? [{ ...done.pullRequests[0]!, state: 'open' as const }]
          : done.pullRequests,
    }));
    const { root, flush } = await render((a) =>
      a.on('getFlow', () =>
        Promise.resolve(ok({ ...BOARD, items: [...BOARD.items, ...delivered] }))
      )
    );
    const col = column(root, 'Done');
    expect(keys(col)).toEqual(['PROJ-205', 'PROJ-194', 'PROJ-193']);
    expect(text(col.querySelector('.card:nth-child(2)'))).toContain(
      'still open'
    );
    expect(text(col.querySelector('.card:nth-child(1)'))).not.toContain(
      'still open'
    );
    button(root, 'Show 2 more').click();
    await flush();
    expect(keys(col)).toHaveLength(5);
  });

  it('says it could not read the voyages, and reads them again on Try again', async () => {
    let answer = fail({ kind: 'network' }) as Awaited<
      ReturnType<FakeApi['getFlow']>
    >;
    const { root, api, flush } = await render((a) =>
      a.on('getFlow', () => Promise.resolve(answer))
    );
    expect(text(root)).toContain('Could not read the voyages');
    answer = ok(BOARD);
    const retry = Array.from(root.querySelectorAll('button')).find(
      (b) => text(b) === 'Try again'
    )!;
    retry.click();
    await flush();
    expect(api.callsOf('getFlow')).toHaveLength(2);
    expect(keys(column(root, 'Build'))).toEqual(['PROJ-224']);
  });

  it('reads the board again once a voyage changes, after the refresh delay, and not for the first read of the voyages', async () => {
    const { api, clock, flush } = await render();
    await clock.advance(FLOW_REFRESH_DELAY_MS);
    await flush();
    expect(api.callsOf('getFlow')).toHaveLength(1);
    TestBed.inject(StoriesStore).upsert(BOARD.items[1]!.story);
    await flush();
    await clock.advance(FLOW_REFRESH_DELAY_MS - 1);
    expect(api.callsOf('getFlow')).toHaveLength(1);
    await clock.advance(1);
    await flush();
    expect(api.callsOf('getFlow')).toHaveLength(2);
  });

  it('refreshes an independently successful board after story updates even if the initial stories read failed', async () => {
    const { api, clock, flush } = await render((api) =>
      api.on('listStories', () => Promise.resolve(fail({ kind: 'network' })))
    );
    TestBed.inject(StoriesStore).upsert(BOARD.items[1]!.story);
    await flush();
    await clock.advance(FLOW_REFRESH_DELAY_MS);
    await flush();
    expect(api.callsOf('getFlow')).toHaveLength(2);
    expect(TestBed.inject(StoriesStore).status()).toBe('error');
  });

  it('does not postpone a pending refresh when story updates keep arriving', async () => {
    const { api, clock, flush } = await render();
    const story = BOARD.items[1]!.story;
    TestBed.inject(StoriesStore).upsert(story);
    await flush();
    await clock.advance(1000);
    TestBed.inject(StoriesStore).upsert({
      ...story,
      version: story.version + 1,
    });
    await flush();
    await clock.advance(500);
    await flush();
    expect(api.callsOf('getFlow')).toHaveLength(2);
  });

  it.each(['deploy.ready', 'branch_release.dispatched', 'evaluation.finished'])(
    'refreshes on %s without a story update and releases its subscription on close',
    async (type) => {
      const { api, clock, fixture, flush, stream } = await render();
      stream.sendEvent(anEvent(1, type));
      await flush();
      const before = api.callsOf('getFlow').length;
      await clock.advance(FLOW_REFRESH_DELAY_MS);
      await flush();
      expect(api.callsOf('getFlow')).toHaveLength(before + 1);
      stream.sendEvent(anEvent(2, type));
      await flush();
      fixture.destroy();
      const closed = api.callsOf('getFlow').length;
      await clock.advance(FLOW_REFRESH_DELAY_MS);
      expect(api.callsOf('getFlow')).toHaveLength(closed);
      expect(TestBed.inject(EventBus).subscribers()).toBe(0);
    }
  );

  it('polls queued and running evaluations without events, stopping when they finish', async () => {
    const delivery = BOARD.items[2]!;
    let acceptance: NonNullable<FlowBoard['items'][number]['acceptance']> = {
      ...delivery.acceptance!,
      status: 'queued',
    };
    const { api, clock, flush } = await render((api) =>
      api.on('getFlow', () =>
        Promise.resolve(
          ok({
            ...BOARD,
            items: [{ ...delivery, acceptance }],
          })
        )
      )
    );
    acceptance = { ...acceptance, status: 'running' };
    await clock.advance(FLOW_EVALUATION_POLL_MS);
    await flush();
    expect(api.callsOf('getFlow')).toHaveLength(2);
    acceptance = { ...acceptance, status: 'passed' };
    await clock.advance(FLOW_EVALUATION_POLL_MS);
    await flush();
    await clock.advance(FLOW_EVALUATION_POLL_MS * 2);
    expect(api.callsOf('getFlow')).toHaveLength(3);
  });

  it('bounds evaluation polling even when no completion event arrives', async () => {
    const delivery = BOARD.items[2]!;
    const { api, clock, fixture, flush } = await render((api) =>
      api.on('getFlow', () =>
        Promise.resolve(
          ok({
            ...BOARD,
            items: [
              {
                ...delivery,
                acceptance: { ...delivery.acceptance!, status: 'running' },
              },
            ],
          })
        )
      )
    );
    await clock.advance(
      FLOW_EVALUATION_POLL_MS * (FLOW_EVALUATION_POLL_READS + 1)
    );
    await flush();
    expect(api.callsOf('getFlow')).toHaveLength(1 + FLOW_EVALUATION_POLL_READS);
    fixture.destroy();
    await clock.advance(FLOW_EVALUATION_POLL_MS);
    expect(api.callsOf('getFlow')).toHaveLength(1 + FLOW_EVALUATION_POLL_READS);
  }, 20_000);

  it('cancels pending evaluation polling when the page closes', async () => {
    const delivery = BOARD.items[2]!;
    const { api, clock, fixture } = await render((api) =>
      api.on('getFlow', () =>
        Promise.resolve(
          ok({
            ...BOARD,
            items: [
              {
                ...delivery,
                acceptance: { ...delivery.acceptance!, status: 'queued' },
              },
            ],
          })
        )
      )
    );
    fixture.destroy();
    await clock.advance(FLOW_EVALUATION_POLL_MS * 2);
    expect(api.callsOf('getFlow')).toHaveLength(1);
  });
});

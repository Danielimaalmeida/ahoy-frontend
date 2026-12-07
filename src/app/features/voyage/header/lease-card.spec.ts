import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fail, ok } from '@core/api/api-error';
import type {
  Me,
  SlotLease,
  Story,
  StoryDeployTargets,
  StoryDeploys,
} from '@core/api/types';
import { aStory } from '@core/realtime/testing/events';
import { FakeApi } from '@core/realtime/testing/fake-api';
import { FakeClock, settle } from '@core/realtime/testing/fake-clock';
import { FakeFetch } from '@core/realtime/testing/fake-fetch';
import { provideFakes } from '@core/realtime/testing/providers';
import extendSlotLease from '@testing/fixtures/extendSlotLease.json';
import getStoryDeployTargets from '@testing/fixtures/getStoryDeployTargets.json';
import getStoryDeploys from '@testing/fixtures/getStoryDeploys.json';
import releaseSlotLease from '@testing/fixtures/releaseSlotLease.json';
import { CLOCK } from '@ui/pipes/clock';
import { beforeEach, describe, expect, it } from 'vitest';
import { SlotDeploys } from '../context/slot-deploys';
import { VoyageContext } from '../context/voyage-context';
import { LeaseCard } from './lease-card';

const TARGETS = getStoryDeployTargets as StoryDeployTargets;
const READY = TARGETS.current!;
const FAILED = (getStoryDeploys as StoryDeploys).leases[1]!;

describe('LeaseCard', () => {
  let api: FakeApi;
  let story: Story;
  let current: SlotLease | null;
  let leases: SlotLease[];
  let me: Me | null;
  let fixture: ComponentFixture<LeaseCard>;

  beforeEach(() => {
    api = new FakeApi();
    story = aStory('PROJ-123', {
      phase: 'delivery_gate',
      status: 'awaiting_decision',
    });
    current = READY;
    leases = [READY];
    me = null;
    configure();
  });

  function configure(): void {
    const net = new FakeFetch();
    net.stream();
    api
      .on('getStory', () => Promise.resolve(ok(story)))
      .on('getStoryState', (key) =>
        Promise.resolve(ok({ key, version: story.version, state: {} }))
      )
      .on('listStoryRuns', () => Promise.resolve(ok([])))
      .on('listQuestions', () => Promise.resolve(ok([])))
      .on('listGateRecords', () => Promise.resolve(ok([])))
      .on('getStoryModels', (key) =>
        Promise.resolve(
          ok({ storyKey: key, version: story.version, slots: [] })
        )
      )
      .on('listStoryEvents', () =>
        Promise.resolve(ok({ items: [], lastEventId: null }))
      )
      .on('getMe', () =>
        Promise.resolve(me === null ? fail({ kind: 'network' }) : ok(me))
      )
      .on('getStoryDeployTargets', () =>
        Promise.resolve(ok({ ...TARGETS, current }))
      )
      .on('getStoryDeploys', (key) =>
        Promise.resolve(ok({ key, dispatchable: true, leases }))
      )
      .on('releaseSlotLease', () => {
        current = null;
        leases = [releaseSlotLease as SlotLease];
        return Promise.resolve(ok(releaseSlotLease as SlotLease));
      })
      .on('extendSlotLease', () => {
        current = extendSlotLease as SlotLease;
        return Promise.resolve(ok(extendSlotLease as SlotLease));
      });
    TestBed.configureTestingModule({
      providers: [
        ...provideFakes({ api, clock: new FakeClock(), net }),
        provideRouter([]),
        { provide: CLOCK, useValue: () => new Date('2026-12-05T10:35:05Z') },
        VoyageContext,
        SlotDeploys,
      ],
    });
  }

  async function render(): Promise<HTMLElement> {
    TestBed.inject(VoyageContext).open('PROJ-123');
    fixture = TestBed.createComponent(LeaseCard);
    await flush();
    return fixture.nativeElement as HTMLElement;
  }

  async function flush(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      await settle();
      await fixture.whenStable();
    }
  }

  const text = (element: Element | null | undefined): string =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

  const buttonNamed = (root: Element, label: RegExp): HTMLButtonElement => {
    const found = [...root.querySelectorAll('button')].find((b) =>
      label.test(text(b))
    );
    if (found === undefined) throw new Error(`no button ${String(label)}`);
    return found;
  };

  it('shows a ready lease: the slot, the branches with the commit each runs, the rest on main, and its link', async () => {
    const root = await render();
    expect(text(root.querySelector('h2'))).toMatch(
      /^Running on slot-1 until \d\d:\d\d$/
    );
    expect(text(root.querySelector('.ah-badge'))).toBe('Ready');
    const rows = [...root.querySelectorAll('tbody tr')].map((r) =>
      [...r.querySelectorAll('th, td')].map((cell) => text(cell)).join(' ')
    );
    expect(
      [...root.querySelectorAll('tbody th')].every(
        (th) => th.getAttribute('scope') === 'row'
      )
    ).toBe(true);
    expect(rows).toEqual([
      'example-api feature/PROJ-123-api 3f2a9c1',
      'example-web feature/PROJ-123-web 9c1d0e7',
      'Other services main not checked',
    ]);
    const open = [...root.querySelectorAll('a')].find(
      (a) => text(a) === 'Open slot-1'
    );
    expect(open?.getAttribute('href')).toBe('https://slot-1.example.com');
  });

  it('extends and releases the lease, one request each', async () => {
    const root = await render();
    buttonNamed(root, /^Extend$/).click();
    await flush();
    expect(api.callsOf('extendSlotLease').map((c) => c.args)).toEqual([
      [READY.id],
    ]);
    buttonNamed(root, /^Release now$/).click();
    await flush();
    expect(api.callsOf('releaseSlotLease').map((c) => c.args)).toEqual([
      [READY.id],
    ]);
    expect(root.querySelector('h2')).toBeNull();
  });

  it('keeps deploying locked until the reads after a command are in, so one confirmation sends one request', async () => {
    let letReadFinish: () => void = () => undefined;
    const root = await render();
    const deploys = TestBed.inject(SlotDeploys);
    api.on(
      'getStoryDeploys',
      (key) =>
        new Promise((resolve) => {
          letReadFinish = () =>
            resolve(ok({ key, dispatchable: true, leases: [] }));
        })
    );
    const first = deploys.release(READY.id);
    await flush();
    expect(deploys.pending()).toBe(true);
    expect((await deploys.release(READY.id)).kind).toBe('skipped');
    expect(api.callsOf('releaseSlotLease')).toHaveLength(1);
    letReadFinish();
    await first;
    expect(deploys.pending()).toBe(false);
    expect(root.querySelector('h2')).toBeNull();
  });

  it('keeps what a command answered when the reads after it fail', async () => {
    const root = await render();
    expect(root.querySelector('h2')).not.toBeNull();
    api
      .on('getStoryDeployTargets', () =>
        Promise.resolve(fail({ kind: 'network' }))
      )
      .on('getStoryDeploys', () => Promise.resolve(fail({ kind: 'network' })));
    buttonNamed(root, /^Release now$/).click();
    await flush();
    expect(root.querySelector('h2')).toBeNull();
  });

  it("ignores a command's answer once another voyage is on screen", async () => {
    let answerRelease: () => void = () => undefined;
    api.on('getStory', (key) => Promise.resolve(ok({ ...story, key })));
    api.on(
      'releaseSlotLease',
      () =>
        new Promise((resolve) => {
          answerRelease = () => resolve(ok(releaseSlotLease as SlotLease));
        })
    );
    await render();
    const deploys = TestBed.inject(SlotDeploys);
    const sent = deploys.release(READY.id);
    await flush();
    TestBed.inject(VoyageContext).open('PROJ-124');
    await flush();
    const reads = api.callsOf('getStoryDeployTargets').length;
    answerRelease();
    await sent;
    await flush();
    expect(api.callsOf('getStoryDeployTargets')).toHaveLength(reads);
    expect(api.callsOf('getStoryDeployTargets').at(-1)?.args).toEqual([
      'PROJ-124',
    ]);
  });

  it('shows a deploy under way with its run, what the slot last showed and the time against the timeout', async () => {
    current = {
      ...READY,
      state: 'deploying',
      readyAt: null,
      endsAt: null,
      lastCheck: 'example-api: does not show lease yet',
      repositories: READY.repositories.map((r) => ({
        ...r,
        commitFound: null,
      })),
    };
    const root = await render();
    expect(text(root.querySelector('h2'))).toBe('Deploy to slot-1');
    expect(text(root.querySelector('.lease__url'))).toBe(
      'slot-1: https://slot-1.example.com (it runs the new branches once the deploy is ready)'
    );
    const steps = text(root.querySelector('[aria-label="Deploy steps"]'));
    expect(steps).toContain('Workflow started: slot-deploy.yaml · its run');
    expect(steps).toContain('(4 of 20 min)');
    expect(steps).toContain('Last read: example-api: does not show lease yet');
    expect(text(root.querySelector('tbody tr'))).toContain('not yet');
    expect(buttonNamed(root, /^Cancel and release$/)).toBeTruthy();
    expect(
      [...root.querySelectorAll('button')].some((b) => text(b) === 'Extend')
    ).toBe(false);
  });

  it('says why the newest lease failed and that its slot is free again', async () => {
    current = null;
    leases = [FAILED];
    const root = await render();
    expect(text(root.querySelector('h2'))).toBe(
      'Deploy to slot-1 did not finish'
    );
    expect(text(root)).toContain('the workflow run ended failure');
    expect(text(root)).toContain('slot-1 is free again');
    expect(root.querySelector('table')).toBeNull();
  });

  it('shows nothing without a lease, or once the newest was released', async () => {
    current = null;
    leases = [releaseSlotLease as SlotLease];
    const root = await render();
    expect(root.querySelector('h2')).toBeNull();
  });

  const buttonNames = (root: Element): string[] =>
    [...root.querySelectorAll('button')].map((b) => text(b));

  it('hides Extend and Release from someone who neither asked, owns the story nor is an admin', async () => {
    me = {
      actor: 'sam@example.com',
      name: 'Sam Example',
      admin: false,
      side: 'us',
    };
    const root = await render();
    expect(buttonNames(root)).not.toContain('Extend');
    expect(buttonNames(root)).not.toContain('Release now');
    expect(text(root)).toContain(
      "Only Alex Example, the story's owner or an admin can extend or release it."
    );
  });

  it('offers Extend and Release to an admin, and to who asked for the lease', async () => {
    me = {
      actor: 'sam@example.com',
      name: 'Sam Example',
      admin: true,
      side: 'us',
    };
    let root = await render();
    expect(buttonNames(root)).toEqual(
      expect.arrayContaining(['Extend', 'Release now'])
    );

    fixture.destroy();
    TestBed.resetTestingModule();
    me = {
      actor: 'alex@example.com',
      name: 'Alex Example',
      admin: false,
      side: 'us',
    };
    story = { ...story, owner: 'kim@example.com' };
    configure();
    root = await render();
    expect(buttonNames(root)).toEqual(
      expect.arrayContaining(['Extend', 'Release now'])
    );
  });

  it('keeps Extend and Release focusable but inert while a request is under way', async () => {
    let answer: (lease: SlotLease) => void = () => undefined;
    api.on(
      'releaseSlotLease',
      () =>
        new Promise((resolve) => {
          answer = (lease) => resolve(ok(lease));
        })
    );
    const root = await render();
    const release = buttonNamed(root, /^Release now$/);
    release.click();
    await flush();
    expect(release.disabled).toBe(false);
    expect(release.getAttribute('aria-disabled')).toBe('true');
    expect(buttonNamed(root, /^Extend$/).getAttribute('aria-disabled')).toBe(
      'true'
    );
    release.click();
    buttonNamed(root, /^Extend$/).click();
    await flush();
    expect(api.callsOf('releaseSlotLease')).toHaveLength(1);
    expect(api.callsOf('extendSlotLease')).toHaveLength(0);
    answer(releaseSlotLease as SlotLease);
    await flush();
  });
});

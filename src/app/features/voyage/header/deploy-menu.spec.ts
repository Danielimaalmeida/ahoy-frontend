import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fail, ok } from '@core/api/api-error';
import type {
  BranchReleaseAllRequest,
  BranchReleaseBatch,
  DeployRequest,
  SlotLease,
  Story,
  StoryBranchReleases,
  StoryDeployTargets,
  StoryDeploys,
} from '@core/api/types';
import { aStory } from '@core/realtime/testing/events';
import { FakeApi } from '@core/realtime/testing/fake-api';
import { FakeClock, settle } from '@core/realtime/testing/fake-clock';
import { FakeFetch } from '@core/realtime/testing/fake-fetch';
import { provideFakes } from '@core/realtime/testing/providers';
import getStoryBranchReleases from '@testing/fixtures/getStoryBranchReleases.json';
import getStoryDeployTargets from '@testing/fixtures/getStoryDeployTargets.json';
import requestAllBranchReleases from '@testing/fixtures/requestAllBranchReleases.json';
import requestDeploy from '@testing/fixtures/requestDeploy.json';
import { ToastService } from '@ui/toast/toast';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BranchReleases } from '../context/branch-releases';
import { SlotDeploys } from '../context/slot-deploys';
import { VoyageContext } from '../context/voyage-context';
import { DeployMenu } from './deploy-menu';

/** web and importer have a release workflow, api none; web has two packages on one branch. Fictional data. */
function releasesOf(
  base = getStoryBranchReleases as StoryBranchReleases
): StoryBranchReleases {
  const [web, api] = base.targets as [
    StoryBranchReleases['targets'][number],
    StoryBranchReleases['targets'][number],
  ];
  return {
    ...base,
    releases: [],
    targets: [
      web,
      api,
      { ...web, workPackageId: 'WP3' },
      {
        ...web,
        workPackageId: 'WP4',
        repo: 'importer',
        slug: 'github.example.com/example/importer',
        branch: 'feature/PROJ-123-importer',
        prNumber: 9,
        prUrl: 'https://github.example.com/example/importer/pull/9',
      },
    ],
  };
}

const TARGETS = getStoryDeployTargets as StoryDeployTargets;
const [SLOT_1, SLOT_2, SLOT_3] = TARGETS.slots as [
  StoryDeployTargets['slots'][number],
  StoryDeployTargets['slots'][number],
  StoryDeployTargets['slots'][number],
];

/** The menu with slot-1 free (no lease of the story), slot-2 another story's and slot-3 free. */
function freeTargets(): StoryDeployTargets {
  return {
    ...TARGETS,
    current: null,
    anyFree: SLOT_1.environmentId,
    slots: [
      {
        ...SLOT_1,
        standing: {
          kind: 'free',
          leaseId: null,
          storyKey: null,
          state: null,
          endsAt: null,
          reason: null,
        },
      },
      SLOT_2,
      SLOT_3,
    ],
  };
}

describe('DeployMenu', () => {
  let api: FakeApi;
  let story: Story;
  let read: StoryBranchReleases;
  let targets: StoryDeployTargets;
  let releasesSent: BranchReleaseAllRequest[];
  let deploysSent: DeployRequest[];
  let fixture: ComponentFixture<DeployMenu>;

  beforeEach(() => {
    api = new FakeApi();
    story = aStory('PROJ-123', {
      phase: 'delivery_gate',
      status: 'awaiting_decision',
    });
    read = releasesOf();
    targets = freeTargets();
    releasesSent = [];
    deploysSent = [];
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
      .on('getStoryBranchReleases', () => Promise.resolve(ok(read)))
      .on('requestAllBranchReleases', (_key, body) => {
        releasesSent.push(body);
        return Promise.resolve(
          ok(requestAllBranchReleases as BranchReleaseBatch)
        );
      })
      .on('getStoryDeployTargets', () => Promise.resolve(ok(targets)))
      .on('getStoryDeploys', (key) =>
        Promise.resolve(
          ok<StoryDeploys>({ key, dispatchable: true, leases: [] })
        )
      )
      .on('requestDeploy', (_key, body) => {
        deploysSent.push(body);
        return Promise.resolve(ok(requestDeploy as SlotLease));
      });
    TestBed.configureTestingModule({
      providers: [
        ...provideFakes({ api, clock: new FakeClock(), net }),
        provideRouter([]),
        VoyageContext,
        BranchReleases,
        SlotDeploys,
      ],
    });
  }

  afterEach(() => {
    document.querySelector('.cdk-overlay-container')?.replaceChildren();
  });

  async function render(): Promise<HTMLElement> {
    TestBed.inject(VoyageContext).open('PROJ-123');
    fixture = TestBed.createComponent(DeployMenu);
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

  const dialog = (): HTMLElement => {
    const element = document.querySelector<HTMLElement>(
      '.cdk-overlay-container .ah-dialog'
    );
    if (element === null) throw new Error('no dialog open');
    return element;
  };

  const buttonNamed = (
    container: Element,
    label: RegExp
  ): HTMLButtonElement => {
    const found = [...container.querySelectorAll('button')].find((b) =>
      label.test(text(b))
    );
    if (found === undefined) throw new Error(`no button ${String(label)}`);
    return found;
  };

  /** A menu item as it is read: its label, then its hint. */
  const entryText = (item: Element | undefined): string =>
    [...(item?.querySelectorAll('.deploy__entry > span') ?? [])]
      .map((span) => text(span))
      .join(' ');

  const items = (root: Element): HTMLButtonElement[] => [
    ...root.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
  ];

  /** An item that cannot be chosen: marked `aria-disabled`, never `disabled`, so the keyboard still reaches it. */
  const off = (item: HTMLButtonElement | undefined): boolean =>
    item !== undefined &&
    !item.disabled &&
    item.getAttribute('aria-disabled') === 'true';

  async function openMenu(root: HTMLElement): Promise<void> {
    buttonNamed(root, /^Deploy/).click();
    await flush();
  }

  it('lists Any free slot, each slot with how it stands, then TEST, and only the free ones can be chosen', async () => {
    const root = await render();
    await openMenu(root);
    const entries = items(root).map((b) => ({
      text: entryText(b),
      disabled: off(b),
    }));
    expect(entries.map((e) => e.text)).toEqual([
      'Any free slot Ahoy picks one: slot-1 is next',
      'slot-1 Free',
      expect.stringMatching(/^slot-2 PROJ-118 until \d\d:\d\d$/),
      'slot-3 Free',
      'TEST Replaces what TEST runs for everyone · 2 repositories',
    ]);
    expect(items(root)[0]!.getAttribute('aria-label')).toBe(
      'Any free slot, Ahoy picks one: slot-1 is next'
    );
    expect(entries.map((e) => e.disabled)).toEqual([
      false,
      false,
      true,
      false,
      false,
    ]);
    expect(text(root.querySelector('[role="menu"]'))).toContain(
      'Temporary slot'
    );
    expect(text(root.querySelector('[role="menu"]'))).toContain(
      'Shared environment'
    );
  });

  it('reads the slots again each time the menu opens, so a slot another voyage freed can be chosen', async () => {
    const root = await render();
    const reads = api.callsOf('getStoryDeployTargets').length;
    await openMenu(root);
    expect(api.callsOf('getStoryDeployTargets')).toHaveLength(reads + 1);
  });

  it('deploys to Any free slot after a confirmation that names the branches, by name, and says the rest run main', async () => {
    const root = await render();
    await openMenu(root);
    items(root)[0]!.click();
    await flush();
    expect(text(dialog())).toContain('Deploy PROJ-123 to slot-1?');
    const listed = [
      ...dialog().querySelectorAll('[aria-label="Branches to deploy"] li'),
    ].map((li) => text(li));
    expect(listed).toEqual([
      'web · feature/PROJ-123-web · #42',
      expect.stringContaining('api ·'),
      'importer · feature/PROJ-123-importer · #9',
    ]);
    expect(text(dialog())).toContain('Every other service runs main.');
    expect(deploysSent).toEqual([]);

    buttonNamed(dialog(), /^Deploy$/).click();
    await flush();
    expect(deploysSent).toEqual([{ target: 'any', confirm: true }]);
    expect(
      document.querySelector('.cdk-overlay-container .ah-dialog')
    ).toBeNull();
    expect(
      TestBed.inject(ToastService)
        .toasts()
        .map((t) => t.text)
    ).toContain('Deploy to slot-1 queued.');
  });

  it('sends a named slot by its environment id', async () => {
    const root = await render();
    await openMenu(root);
    buttonNamed(root, /^slot-3/).click();
    await flush();
    expect(text(dialog())).toContain('Deploy PROJ-123 to slot-3?');
    buttonNamed(dialog(), /^Deploy$/).click();
    await flush();
    expect(deploysSent).toEqual([
      { target: SLOT_3.environmentId, confirm: true },
    ]);
  });

  it("offers the story's own slot again and counts it as an active deploy", async () => {
    targets = TARGETS;
    const root = await render();
    const deploy = buttonNamed(root, /^Deploy/);
    expect(deploy.getAttribute('aria-label')).toBe('Deploy: 1 active deploy');
    expect(text(deploy)).toBe('Deploy 1');
    await openMenu(root);
    expect(entryText(items(root)[0])).toBe(
      "Any free slot Deploys again to slot-1, this story's slot"
    );
    expect(entryText(items(root)[1])).toMatch(
      /^slot-1 This story · ready until \d\d:\d\d$/
    );
    items(root)[1]!.click();
    await flush();
    expect(text(dialog())).toContain('again, under a new lease');
  });

  it('disables Any free slot with the reason when none is free, and every slot when the story cannot deploy', async () => {
    targets = {
      ...freeTargets(),
      anyFree: null,
      anyFreeReason: 'No slot is free: slot-1 PROJ-118 (ready)',
    };
    let root = await render();
    await openMenu(root);
    expect(off(items(root)[0])).toBe(true);
    expect(entryText(items(root)[0])).toBe(
      'Any free slot No slot is free: slot-1 PROJ-118 (ready)'
    );

    TestBed.resetTestingModule();
    targets = {
      ...freeTargets(),
      unavailable:
        'The slots switch off at 19:00 (Europe/Lisbon): no lease starts within 60 minutes of it',
    };
    configure();
    root = await render();
    await openMenu(root);
    expect(text(root.querySelector('[role="menu"]'))).toContain(
      'The slots switch off at 19:00'
    );
    const slotItems = items(root).slice(0, 4);
    expect(slotItems.every((b) => off(b))).toBe(true);
    expect(off(items(root)[4])).toBe(false);
  });

  it("offers no slot while the story's own lease deploys, says why, and keeps the menu open on a click", async () => {
    targets = {
      ...TARGETS,
      current: { ...TARGETS.current!, state: 'deploying' },
    };
    const root = await render();
    await openMenu(root);
    expect(text(root.querySelector('[role="menu"]'))).toContain(
      'slot-1 is still deploying. Deploy again once it is ready, or release it from its card.'
    );
    const slotItems = items(root).slice(0, 4);
    expect(slotItems.every((b) => off(b))).toBe(true);
    expect(off(items(root)[4])).toBe(false);

    slotItems[0]!.click();
    await flush();
    expect(root.querySelector('[role="menu"]')).not.toBeNull();
    expect(
      document.querySelector('.cdk-overlay-container .ah-dialog')
    ).toBeNull();
    expect(deploysSent).toEqual([]);
  });

  it('names its two groups for screen readers', async () => {
    const root = await render();
    await openMenu(root);
    const groups = [...root.querySelectorAll('[role="menu"] [role="group"]')];
    expect(
      groups.map((g) =>
        text(document.getElementById(g.getAttribute('aria-labelledby')!))
      )
    ).toEqual(['Temporary slot', 'Shared environment']);
  });

  it('opens the TEST confirmation, which names each repository once, and queues them all in one request', async () => {
    const root = await render();
    await openMenu(root);
    buttonNamed(root, /^TEST/).click();
    await flush();
    expect(text(dialog())).toContain(
      'Deploy 2 repositories’ branches to TEST?'
    );
    const repos = [
      ...dialog().querySelectorAll('[aria-label="Releases to queue"] li .repo'),
    ].map((e) => text(e));
    expect(repos).toEqual(['web', 'importer']);
    buttonNamed(dialog(), /^Release to TEST$/).click();
    await flush();
    expect(releasesSent).toEqual([{ confirm: true }]);
  });

  it('hides the slots when the team has none, and keeps TEST', async () => {
    targets = { ...freeTargets(), slots: [], anyFree: null };
    const root = await render();
    await openMenu(root);
    expect(items(root).map((b) => entryText(b))).toEqual([
      'TEST Replaces what TEST runs for everyone · 2 repositories',
    ]);
  });

  it('opens on ArrowDown with the focus on the first item, reaches a slot that cannot be chosen, and closes on Escape back to Deploy', async () => {
    const root = await render();
    const deploy = buttonNamed(root, /^Deploy/);
    deploy.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
    );
    await flush();
    expect(deploy.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(items(root)[0]);
    items(root)[0]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
    );
    expect(document.activeElement).toBe(items(root)[1]);
    items(root)[1]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
    );
    expect(document.activeElement).toBe(items(root)[2]);
    expect(off(items(root)[2])).toBe(true);
    items(root)[2]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    await flush();
    expect(root.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(deploy);
  });

  it('is not offered without an open pull request or a lease, nor on a cancelled voyage', async () => {
    read = { ...releasesOf(), targets: [] };
    let root = await render();
    expect(root.querySelector('button')).toBeNull();

    TestBed.resetTestingModule();
    read = releasesOf();
    story = aStory('PROJ-123', {
      phase: 'implementation',
      status: 'cancelled',
    });
    configure();
    root = await render();
    expect(root.querySelector('button')).toBeNull();
  });

  it('keeps the menu when the deploy targets cannot be read, with TEST alone', async () => {
    api.on('getStoryDeployTargets', () =>
      Promise.resolve(fail({ kind: 'network' }))
    );
    const root = await render();
    await openMenu(root);
    expect(items(root).map((b) => entryText(b))).toEqual([
      'TEST Replaces what TEST runs for everyone · 2 repositories',
    ]);
  });
});

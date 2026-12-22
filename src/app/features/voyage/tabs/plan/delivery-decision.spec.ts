import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ok } from '@core/api/api-error';
import type { DecisionRequest, Story } from '@core/api/types';
import { aStory } from '@core/realtime/testing/events';
import { FakeApi } from '@core/realtime/testing/fake-api';
import { FakeClock, settle } from '@core/realtime/testing/fake-clock';
import { FakeFetch } from '@core/realtime/testing/fake-fetch';
import { provideFakes } from '@core/realtime/testing/providers';
import { VoyageContext } from '../../context/voyage-context';
import { DeliveryDecision } from './delivery-decision';

describe('DeliveryDecision', () => {
  let api: FakeApi;
  let story: Story;
  let fixture: ComponentFixture<DeliveryDecision>;

  function setUp(
    changes: Partial<Story>,
    extraState: Record<string, unknown> = {}
  ): void {
    story = aStory('PROJ-123', {
      phase: 'delivery_gate',
      status: 'awaiting_decision',
      version: 23,
      budgetNanoAiu: 30_000_000_000,
      spentNanoAiu: 21_900_000_000,
      ...changes,
    });
    api = new FakeApi();
    const net = new FakeFetch();
    net.stream();
    api
      .on('getStory', () => Promise.resolve(ok(story)))
      .on('getStoryState', (key) =>
        Promise.resolve(
          ok({
            key,
            version: story.version,
            state: {
              child_repos: [
                {
                  repo: 'billing-api',
                  pr_url: 'https://github.example.com/acme/billing-api/pull/7',
                  pr_number: 7,
                  pr_state: 'OPEN',
                },
              ],
              ...extraState,
            },
          })
        )
      )
      .on('listStoryRuns', () => Promise.resolve(ok([])))
      .on('listQuestions', () => Promise.resolve(ok([])))
      .on('listGateRecords', () => Promise.resolve(ok([])))
      .on('getStoryModels', (key) =>
        Promise.resolve(
          ok({ storyKey: key, version: story.version, slots: [] })
        )
      )
      .on('listArtifacts', () =>
        Promise.resolve(ok({ revision: 1, items: [] }))
      )
      .on('listStoryEvents', () =>
        Promise.resolve(ok({ items: [], lastEventId: null }))
      )
      .on('addDecisionImage', () =>
        Promise.resolve(
          ok({
            id: '4f1c5a52-0000-4000-8000-000000000001',
            mediaType: 'image/png' as const,
            sizeBytes: 4,
            createdAt: '2026-10-08T15:00:00.000Z',
          })
        )
      )
      .on('deleteDecisionImage', () => Promise.resolve(ok(null)))
      .on('decideHumanGate', (_key, body: DecisionRequest) => {
        story = {
          ...story,
          phase: 'done',
          status: 'terminal',
          version: story.version + 1,
        };
        return Promise.resolve(
          ok({
            story,
            record: {
              id: 'r1',
              source: 'human' as const,
              gate: body.gate,
              phase: 'delivery_gate' as const,
              outcome: body.decision,
              message: null,
              actor: 'alex@example.com',
              runId: null,
              createdAt: '2026-10-08T15:00:00.000Z',
            },
          })
        );
      });
    TestBed.configureTestingModule({
      providers: [
        ...provideFakes({ api, clock: new FakeClock(), net }),
        provideRouter([]),
        VoyageContext,
      ],
    });
  }

  afterEach(() => {
    document.querySelector('.cdk-overlay-container')?.replaceChildren();
  });

  async function flush(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      await settle();
      await fixture.whenStable();
    }
  }

  async function render(): Promise<HTMLElement> {
    TestBed.inject(VoyageContext).open(story.key);
    fixture = TestBed.createComponent(DeliveryDecision);
    await flush();
    return fixture.nativeElement as HTMLElement;
  }

  const text = (root: Element | null): string =>
    (root?.textContent ?? '').replace(/\s+/g, ' ').trim();

  function buttonNamed(root: Element, label: string): HTMLButtonElement {
    const found = [...root.querySelectorAll('button')].find(
      (b) => text(b) === label
    );
    if (found === undefined) throw new Error(`No button ${label}`);
    return found;
  }

  function submit(root: Element): HTMLButtonElement {
    const found = root.querySelector<HTMLButtonElement>('.decision__submit');
    if (found === null) throw new Error('No submit button');
    return found;
  }

  it('asks to accept the delivery in a compact bar with the pull requests to review', async () => {
    setUp({});
    const root = await render();
    expect(text(root.querySelector('.decision-bar__title'))).toBe(
      'Accept the delivery?'
    );
    expect(text(root)).toContain('delivery_accepted');
    expect(text(root.querySelector('.decision__prs'))).toBe(
      'Review before deciding: billing-api #7 open'
    );
    expect(root.querySelector('.decision__prs a')?.getAttribute('href')).toBe(
      'https://github.example.com/acme/billing-api/pull/7'
    );
    // Drawer is closed by default so the bar stays compact.
    expect(root.querySelector('.decision-bar__drawer')).toBeNull();
    expect(text(root)).not.toContain('arrives in a later phase');
  });

  it('reveals the inline drawer for Send back and Reject with delivery-specific wording', async () => {
    setUp({});
    const root = await render();
    expect(text(root.querySelector('.decision-bar__approve'))).toBe(
      'Accept delivery'
    );

    buttonNamed(root, 'Send back').click();
    await flush();
    expect(text(root.querySelector('.decision-bar__consequence'))).toContain(
      'Implementer reworks the pull requests, then the Lookout reviews them again.'
    );
    expect(text(submit(root))).toBe('Send back to Implementer');
    expect(text(root)).not.toContain('plan');

    buttonNamed(root, 'Reject').click();
    await flush();
    expect(text(root.querySelector('.decision-bar__consequence'))).toContain(
      "The voyage becomes blocked. This can't be undone here."
    );
    expect(text(submit(root))).toBe('Reject delivery');

    buttonNamed(root, 'Cancel').click();
    await flush();
    expect(root.querySelector('.decision-bar__drawer')).toBeNull();
  });

  it('closes the inline drawer on Escape and restores focus to the opening button', async () => {
    setUp({});
    const root = await render();
    const sendBackBtn = buttonNamed(root, 'Send back');
    sendBackBtn.click();
    await flush();
    const drawer = root.querySelector<HTMLElement>('.decision-bar__drawer')!;
    expect(drawer).not.toBeNull();

    const focusSpy = vi.spyOn(sendBackBtn, 'focus');
    drawer.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    await flush();
    expect(root.querySelector('.decision-bar__drawer')).toBeNull();
    expect(focusSpy).toHaveBeenCalledTimes(1);
  });

  it('accepts the delivery in one click with the version seen', async () => {
    setUp({});
    const root = await render();
    buttonNamed(root, 'Accept delivery').click();
    await flush();
    expect(api.callsOf('decideHumanGate').map((c) => c.args)).toEqual([
      [
        'PROJ-123',
        { gate: 'delivery_accepted', decision: 'approve', expectedVersion: 23 },
      ],
    ]);
  });

  it('offers screenshots only with Send back, and sends the staged ones by id', async () => {
    setUp({});
    const root = await render();
    expect(root.querySelector('ah-decision-shots')).toBeNull();
    buttonNamed(root, 'Reject').click();
    await flush();
    expect(root.querySelector('ah-decision-shots')).toBeNull();
    buttonNamed(root, 'Send back').click();
    await flush();
    expect(root.querySelector('ah-decision-shots')).not.toBeNull();

    const reason = root.querySelector('textarea');
    if (reason === null) throw new Error('No reason box');
    reason.value = 'The badge overlaps the title.';
    reason.dispatchEvent(new Event('input'));
    const picker = root.querySelector<HTMLInputElement>('input[type=file]');
    if (picker === null) throw new Error('No file input');
    const file = new File([new Uint8Array([1, 2, 3, 4])], 'badge.png', {
      type: 'image/png',
    });
    Object.defineProperty(picker, 'files', { value: [file] });
    picker.dispatchEvent(new Event('change'));
    await flush();

    expect(api.callsOf('addDecisionImage')).toHaveLength(1);
    expect(
      root.querySelector('.shots__remove')?.getAttribute('aria-label')
    ).toBe('Remove badge.png');

    submit(root).click();
    await flush();
    const confirm = [
      ...document.querySelectorAll<HTMLButtonElement>(
        '.cdk-overlay-container .ah-dialog button'
      ),
    ].find((b) => text(b) === 'Send back');
    confirm?.click();
    await flush();
    const sent = api.callsOf('decideHumanGate').map((c) => c.args[1]);
    expect(sent).toEqual([
      {
        gate: 'delivery_accepted',
        decision: 'send_back',
        reason: 'The badge overlaps the title.',
        expectedVersion: 23,
        imageIds: ['4f1c5a52-0000-4000-8000-000000000001'],
      },
    ]);
    expect(api.callsOf('deleteDecisionImage')).toHaveLength(0);
  });

  /** Three delivered packages, WP3 depending on WP1, and one still running, which a send-back cannot reopen. */
  const packages = {
    work_packages: [
      { id: 'WP1', repo: 'billing-api', agent: 'a', status: 'done' },
      { id: 'WP2', repo: 'billing-api', agent: 'a', status: 'awaiting_ci' },
      {
        id: 'WP3',
        repo: 'billing-api',
        agent: 'a',
        status: 'done',
        depends_on: ['WP1'],
      },
      { id: 'WP4', repo: 'billing-api', agent: 'a', status: 'in_progress' },
    ],
  };

  const ticks = (root: ParentNode): HTMLInputElement[] => [
    ...root.querySelectorAll<HTMLInputElement>(
      'ah-decision-packages input[type=checkbox]'
    ),
  ];

  async function sendBackFromDialog(): Promise<void> {
    const confirm = [
      ...document.querySelectorAll<HTMLButtonElement>(
        '.cdk-overlay-container .ah-dialog button'
      ),
    ].find((b) => text(b) === 'Send back');
    confirm?.click();
    await flush();
  }

  it('offers the delivered packages with Send back, all ticked, and sends none when all stay ticked', async () => {
    setUp({}, packages);
    const root = await render();
    buttonNamed(root, 'Send back').click();
    await flush();
    const boxes = ticks(root);
    expect(boxes).toHaveLength(3);
    expect(boxes.every((b) => b.checked)).toBe(true);
    expect(text(root.querySelector('ah-decision-packages'))).not.toContain(
      'WP4'
    );
    await fillReason(root, 'The total is wrong.');
    submit(root).click();
    await flush();
    await sendBackFromDialog();
    const sent = api.callsOf('decideHumanGate').map((c) => c.args[1]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toHaveProperty('packages');
  });

  it('sends only the ticked packages, and says when a dependent stays as delivered', async () => {
    setUp({}, packages);
    const root = await render();
    buttonNamed(root, 'Send back').click();
    await flush();
    ticks(root)[1]?.click();
    ticks(root)[2]?.click();
    await flush();
    expect(text(root.querySelector('ah-decision-packages'))).toContain(
      'Depends on WP1, which you reopen.'
    );
    await fillReason(root, 'The total is wrong.');
    submit(root).click();
    await flush();
    await sendBackFromDialog();
    const sent = api.callsOf('decideHumanGate').map((c) => c.args[1]);
    expect(sent).toEqual([
      {
        gate: 'delivery_accepted',
        decision: 'send_back',
        reason: 'The total is wrong.',
        packages: ['WP1'],
        expectedVersion: 23,
      },
    ]);
  });

  it('sends nothing while no package is ticked', async () => {
    setUp({}, packages);
    const root = await render();
    buttonNamed(root, 'Send back').click();
    await flush();
    for (const box of ticks(root)) box.click();
    await flush();
    expect(text(root.querySelector('ah-decision-packages'))).toContain(
      'Tick at least one work package to reopen.'
    );
    await fillReason(root, 'The total is wrong.');
    submit(root).click();
    await flush();
    await sendBackFromDialog();
    expect(api.callsOf('decideHumanGate')).toHaveLength(0);
  });

  it('offers no choice with a single delivered package', async () => {
    setUp(
      {},
      { work_packages: [{ id: 'WP1', repo: 'billing-api', status: 'done' }] }
    );
    const root = await render();
    buttonNamed(root, 'Send back').click();
    await flush();
    expect(root.querySelector('ah-decision-packages')).toBeNull();
  });

  /** A paste of `files`, and of `plainText` when given, into `target`; returns whether the browser's paste was kept. */
  function paste(target: Element, files: File[], plainText?: string): boolean {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: {
        files,
        types: [
          ...(files.length > 0 ? ['Files'] : []),
          ...(plainText === undefined ? [] : ['text/plain']),
        ],
      },
    });
    target.dispatchEvent(event);
    return !event.defaultPrevented;
  }

  const shot = (): File =>
    new File([new Uint8Array([1, 2, 3, 4])], 'badge.png', {
      type: 'image/png',
    });

  async function fillReason(root: Element, reason: string): Promise<void> {
    const box = root.querySelector('textarea');
    if (box === null) throw new Error('No reason box');
    box.value = reason;
    box.dispatchEvent(new Event('input'));
    await flush();
  }

  it('takes pasted screenshots only with Send back, and leaves pasted text in the reason', async () => {
    setUp({});
    const root = await render();
    buttonNamed(root, 'Reject').click();
    await flush();
    const reason = root.querySelector('textarea');
    if (reason === null) throw new Error('No reason box');
    expect(paste(reason, [shot()])).toBe(true);
    await flush();
    expect(api.callsOf('addDecisionImage')).toHaveLength(0);

    buttonNamed(root, 'Send back').click();
    await flush();
    expect(paste(reason, [shot()])).toBe(false);
    await flush();
    expect(api.callsOf('addDecisionImage')).toHaveLength(1);
    expect(paste(reason, [shot()], 'copied cell')).toBe(true);
    await flush();
    expect(api.callsOf('addDecisionImage')).toHaveLength(2);
  });

  it('removes the staged screenshots when the delivery is accepted instead', async () => {
    setUp({});
    const root = await render();
    buttonNamed(root, 'Send back').click();
    await flush();
    const reason = root.querySelector('textarea');
    if (reason === null) throw new Error('No reason box');
    paste(reason, [shot()]);
    await flush();
    expect(root.querySelector('.shots__remove')).not.toBeNull();

    buttonNamed(root, 'Accept delivery').click();
    await flush();
    expect(api.callsOf('decideHumanGate')).toHaveLength(1);
    expect(api.callsOf('deleteDecisionImage').map((c) => c.args)).toEqual([
      ['4f1c5a52-0000-4000-8000-000000000001'],
    ]);
  });

  it('tries once to remove the screenshots of a closed gate, even when the API refuses', async () => {
    setUp({});
    const root = await render();
    buttonNamed(root, 'Send back').click();
    await flush();
    const reason = root.querySelector('textarea');
    if (reason === null) throw new Error('No reason box');
    paste(reason, [shot()]);
    await flush();
    api.on('deleteDecisionImage', () =>
      Promise.resolve({
        ok: false as const,
        error: {
          kind: 'problem' as const,
          status: 500,
          code: 'internal_error',
          title: 'Failed',
        },
      })
    );
    buttonNamed(root, 'Accept delivery').click();
    await flush();
    await flush();
    await flush();
    expect(api.callsOf('deleteDecisionImage')).toHaveLength(1);
  });

  it("keeps the dialog's Send back disabled while a screenshot is being added", async () => {
    setUp({});
    let finish: () => void = () => undefined;
    api.on(
      'addDecisionImage',
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve(
              ok({
                id: '4f1c5a52-0000-4000-8000-000000000002',
                mediaType: 'image/png' as const,
                sizeBytes: 4,
                createdAt: '2026-10-08T15:00:00.000Z',
              })
            );
        })
    );
    const root = await render();
    buttonNamed(root, 'Send back').click();
    await flush();
    await fillReason(root, 'The badge overlaps the title.');
    submit(root).click();
    await flush();
    const dialog = document.querySelector<HTMLElement>(
      '.cdk-overlay-container .ah-dialog'
    );
    if (dialog === null) throw new Error('No dialog');
    const confirm = (): HTMLButtonElement | undefined =>
      [...dialog.querySelectorAll<HTMLButtonElement>('button')].find(
        (b) =>
          text(b) === 'Send back' || text(b) === 'Waiting for the screenshot…'
      );
    expect(text(confirm() ?? null)).toBe('Send back');

    const dialogBox = dialog.querySelector('textarea');
    if (dialogBox === null) throw new Error('No dialog reason box');
    paste(dialogBox, [shot()]);
    await flush();
    expect(text(confirm() ?? null)).toBe('Waiting for the screenshot…');
    expect(confirm()?.getAttribute('aria-disabled')).toBe('true');
    finish();
    await flush();
    expect(text(confirm() ?? null)).toBe('Send back');
  });

  it('treats a screenshot the API no longer has as removed, and keeps one it could not remove', async () => {
    setUp({});
    const root = await render();
    buttonNamed(root, 'Send back').click();
    await flush();
    const reason = root.querySelector('textarea');
    if (reason === null) throw new Error('No reason box');
    paste(reason, [shot()]);
    await flush();

    api.on('deleteDecisionImage', () =>
      Promise.resolve({
        ok: false as const,
        error: {
          kind: 'problem' as const,
          status: 500,
          code: 'internal_error',
          title: 'Failed',
        },
      })
    );
    root.querySelector<HTMLButtonElement>('.shots__remove')?.click();
    await flush();
    expect(root.querySelector('.shots__remove')).not.toBeNull();

    api.on('deleteDecisionImage', () =>
      Promise.resolve({
        ok: false as const,
        error: {
          kind: 'problem' as const,
          status: 404,
          code: 'not_found',
          title: 'Not found',
        },
      })
    );
    root.querySelector<HTMLButtonElement>('.shots__remove')?.click();
    await flush();
    expect(root.querySelector('.shots__remove')).toBeNull();
  });

  it("shows the panel's button as waiting while a screenshot is being added", async () => {
    setUp({});
    let finish: () => void = () => undefined;
    api.on(
      'addDecisionImage',
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve(
              ok({
                id: '4f1c5a52-0000-4000-8000-000000000003',
                mediaType: 'image/png' as const,
                sizeBytes: 4,
                createdAt: '2026-10-08T15:00:00.000Z',
              })
            );
        })
    );
    const root = await render();
    buttonNamed(root, 'Send back').click();
    await flush();
    const reason = root.querySelector('textarea');
    if (reason === null) throw new Error('No reason box');
    paste(reason, [shot()]);
    await flush();
    expect(text(submit(root))).toBe('Waiting for the screenshot…');
    expect(submit(root).getAttribute('aria-disabled')).toBe('true');
    finish();
    await flush();
    expect(text(submit(root))).not.toBe('Waiting for the screenshot…');
  });

  it('shows nothing at the plan gate, whose decision stays in the Plan tab, nor without an open gate', async () => {
    setUp({ phase: 'plan_review' });
    expect(text(await render())).toBe('');
    TestBed.resetTestingModule();
    setUp({ phase: 'implementation', status: 'running' });
    expect(text(await render())).toBe('');
  });
});

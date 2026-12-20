import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import {
  Router,
  provideRouter,
  withComponentInputBinding,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { CLOCK, type Clock } from '@core/realtime/clock';
import {
  mockBackendInterceptor,
  provideMockBackend,
} from '@core/mock/mock-backend';
import type { ManualClock } from '@testing/mock-backend/clock';
import type { MockRequest } from '@testing/mock-backend/http';
import type { MockAhoyServer } from '@testing/mock-backend/server';
import {
  call,
  settle,
  testServer,
  type TestServer,
} from '@testing/mock-backend/spec-helpers';
import { CLOCK as UI_CLOCK } from '@ui/pipes/clock';
import { ToastService } from '@ui/toast/toast';
import { VOYAGE_ROUTES } from '../voyage.routes';
import { runningTitle } from './voyage-shell';

@Component({ selector: 'ah-test-voyages', template: `<p>Voyages list</p>` })
class VoyagesStub {}

/** The data layer's `Clock` over the mock's manual clock, so both move together. */
function asClock(manual: ManualClock): Clock {
  return {
    now: () => new Date(manual.now()),
    schedule: (ms, callback) => ({ cancel: manual.schedule(ms, callback) }),
  };
}

interface Page {
  readonly server: MockAhoyServer;
  readonly harness: RouterTestingHarness;
  readonly root: HTMLElement;
  /** Every request the mock answered, in order. */
  readonly requests: MockRequest[];
}

/** Options of {@link open}. */
interface OpenOptions {
  /** A server and its clock to use (to change it first); a fresh seeded one by default. */
  readonly mock?: TestServer;
  /** Runs before the mock answers each request: a spec sets a switch for one request here. */
  readonly before?: (request: MockRequest) => void;
}

/** The voyage routes on the mock, opened at `url`. */
async function open(url: string, options: OpenOptions = {}): Promise<Page> {
  const { server, clock } = options.mock ?? testServer();
  const requests: MockRequest[] = [];
  const handle = server.handle.bind(server);
  server.handle = (request) => {
    requests.push(request);
    options.before?.(request);
    return handle(request);
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'voyages/:key', children: VOYAGE_ROUTES },
          { path: 'voyages', component: VoyagesStub },
        ],
        withComponentInputBinding()
      ),
      provideHttpClient(withInterceptors([mockBackendInterceptor])),
      provideMockBackend(server),
      { provide: CLOCK, useValue: asClock(clock) },
      { provide: UI_CLOCK, useValue: () => new Date(clock.now()) },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  const page = {
    server,
    harness,
    root: harness.fixture.nativeElement as HTMLElement,
    requests,
  };
  current = page;
  await flush(page);
  return page;
}

/** The story as the mock holds it now, read past the page's request log. */
function storyOf(
  server: MockAhoyServer,
  key: string
): {
  version: number;
  spentNanoAiu: number;
  phase: string;
  status: string;
  budgetNanoAiu: number;
} {
  return call(server, 'GET', `/stories/${key}`).body as {
    version: number;
    spentNanoAiu: number;
    status: string;
    budgetNanoAiu: number;
    phase: string;
  };
}

/** Lets requests, signals and navigations settle. */
async function flush(page: Page): Promise<void> {
  for (let i = 0; i < 4; i++) {
    await settle();
    await page.harness.fixture.whenStable();
  }
}

/** The text of an element as a reader sees it: text nodes joined with a space, whitespace collapsed. */
function text(element: Element | null | undefined): string {
  if (element === null || element === undefined) return '';
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode())
    parts.push(node.textContent ?? '');
  return parts
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(/ ([.,:;)”])/g, '$1')
    .trim();
}

function header(page: Page): HTMLElement {
  const element = page.root.querySelector<HTMLElement>('ah-voyage-header');
  if (element === null) throw new Error('no header');
  return element;
}

/** The page opened last: the header helpers open its More menu and render it. */
let current: Page | null = null;

/** The header's More button, or null when every action is in view. */
function moreButton(element: Element): HTMLButtonElement | null {
  return element.querySelector<HTMLButtonElement>('.header__more > button');
}

/** Opens or closes the More menu of the page opened last, and renders it. */
function clickMore(element: Element): void {
  const more = moreButton(element);
  if (more === null) return;
  more.click();
  current?.harness.fixture.detectChanges();
}

/** The buttons and links in view in the header, More included, without opening it. */
function visibleButtons(element: Element): string[] {
  return [
    ...element.querySelectorAll(
      '.header__actions > a, .header__actions > button, .header__actions > ah-deploy-menu > button, .header__more > button'
    ),
  ].map((b) => text(b));
}

/** The header's actions in order: those in view, then the More menu's items (More itself is left out). */
function buttonsIn(element: Element): string[] {
  const inView = visibleButtons(element).filter((label) => label !== 'More');
  if (moreButton(element) === null) return inView;
  clickMore(element);
  const items = [
    ...element.querySelectorAll('.header__menu [role="menuitem"]'),
  ].map((b) => text(b));
  clickMore(element);
  return [...inView, ...items];
}

/** The open dialog (the CDK puts it in an overlay under `body`). */
function dialog(): HTMLElement {
  const element = document.querySelector<HTMLElement>(
    '.cdk-overlay-container .ah-dialog'
  );
  if (element === null) throw new Error('no dialog open');
  return element;
}

function hasDialog(): boolean {
  return document.querySelector('.cdk-overlay-container .ah-dialog') !== null;
}

function click(element: Element | null | undefined): void {
  if (!(element instanceof HTMLElement)) throw new Error('nothing to click');
  element.click();
}

/** The button named `label` in `container`; in the header, one under More is reached by opening it. */
function buttonNamed(
  container: Element,
  label: string | RegExp
): HTMLButtonElement {
  const find = () =>
    [...container.querySelectorAll('button')].find((b) =>
      typeof label === 'string' ? text(b) === label : label.test(text(b))
    );
  let found = find();
  if (found === undefined && moreButton(container) !== null) {
    clickMore(container);
    found = find();
  }
  if (found === undefined) throw new Error(`no button ${String(label)}`);
  return found;
}

function type(
  field: HTMLInputElement | HTMLTextAreaElement | null,
  value: string
): void {
  if (field === null) throw new Error('no field');
  field.value = value;
  field.dispatchEvent(new Event('input'));
}

/** The commands (POSTs) the mock received. */
function commands(page: Page): MockRequest[] {
  return page.requests.filter((request) => request.method === 'POST');
}

afterEach(() => {
  document.querySelector('.cdk-overlay-container')?.replaceChildren();
});

describe('runningTitle', () => {
  it('adds the prefix while running, replaces one already there and takes it away after', () => {
    expect(runningTitle('Plan · Ahoy', 'PROJ-140')).toBe(
      '● Running · PROJ-140 · Plan · Ahoy'
    );
    expect(runningTitle('● Running · PROJ-140 · Plan · Ahoy', 'PROJ-141')).toBe(
      '● Running · PROJ-141 · Plan · Ahoy'
    );
    expect(runningTitle('● Running · PROJ-140 · Plan · Ahoy', null)).toBe(
      'Plan · Ahoy'
    );
    expect(runningTitle('', 'PROJ-140')).toBe('● Running · PROJ-140');
    expect(runningTitle('● Running · PROJ-140', null)).toBe('');
  });
});

describe('VoyageShell on the mock backend', () => {
  it.each([
    ['/voyages/PROJ-140/runs', 'Models'],
    ['/voyages/PROJ-118/models', 'Change models'],
    ['/voyages/PROJ-109/runs', 'Models'],
  ])(
    'opens the model editor directly from the header at %s',
    async (url, label) => {
      const page = await open(url);
      buttonNamed(header(page), label).click();
      await flush(page);
      expect(text(dialog().querySelector('h2'))).toBe('Models per phase');
      expect(dialog().querySelectorAll('ah-model-choice-row')).toHaveLength(3);
      expect(
        dialog().closest<HTMLElement>('.cdk-overlay-pane')!.style.width
      ).toBe('960px');
      expect(TestBed.inject(Router).url).toBe(url);
      expect(commands(page)).toHaveLength(0);

      buttonNamed(dialog(), 'Cancel').click();
      await flush(page);
      expect(hasDialog()).toBe(false);
      buttonNamed(header(page), label).click();
      await flush(page);
      expect(hasDialog()).toBe(true);
    }
  );

  it('saves model changes opened from a running voyage header without navigating away', async () => {
    const page = await open('/voyages/PROJ-140/runs');
    buttonNamed(header(page), 'Models').click();
    await flush(page);
    type(
      dialog().querySelector<HTMLInputElement>(
        'input[aria-label="Planning model"]'
      ),
      'claude-sonnet-5'
    );
    await flush(page);
    buttonNamed(dialog(), 'Save models').click();
    await flush(page);
    expect(hasDialog()).toBe(false);
    expect(commands(page)).toHaveLength(1);
    expect(commands(page)[0]?.path).toBe('/stories/PROJ-140/models');
    expect(commands(page)[0]?.body).toMatchObject({
      models: { planning: { model: 'claude-sonnet-5' } },
    });
    expect(TestBed.inject(Router).url).toBe('/voyages/PROJ-140/runs');
  });

  describe('header, primary action and banner for the eight seeded voyages', () => {
    it('PROJ-123 waits on the plan decision: Your orders, plan_accepted, round 2 of 4, Decide on the plan', async () => {
      const page = await open('/voyages/PROJ-123/plan');
      const h = header(page);
      expect(text(h.querySelector('ah-status-badge'))).toBe(
        'Needs decision awaiting_decision · plan_accepted'
      );
      expect(text(h.querySelector('h1'))).toBe(
        'Show invoice due date on the billing page'
      );
      expect(buttonsIn(h)).toEqual([
        'Decide on the plan',
        'Budget',
        'Models',
        'Back to intake',
        'Stop',
        'Cancel voyage',
      ]);
      expect(
        h
          .querySelector<HTMLAnchorElement>('.header__actions a')
          ?.getAttribute('href')
      ).toBe('/voyages/PROJ-123/plan');
      expect(text(h.querySelector('.header__meta'))).toContain(
        'Revision round 2 of 4'
      );
      expect(text(h.querySelector('.header__meta'))).toContain(
        'Owner · billed alex@example.com'
      );
      expect(page.root.querySelector('ah-anchored-banner section')).toBeNull();
    });

    it('PROJ-131 has questions open: Crew asks, Answer questions', async () => {
      const page = await open('/voyages/PROJ-131/questions');
      const h = header(page);
      expect(text(h.querySelector('ah-status-badge'))).toBe(
        'Needs answers awaiting_input'
      );
      expect(buttonsIn(h)).toEqual([
        'Answer questions',
        'Budget',
        'Models',
        'Back to intake',
        'Stop',
        'Cancel voyage',
      ]);
    });

    it('PROJ-140 is under way: no primary action, the current run and its crew member', async () => {
      const page = await open('/voyages/PROJ-140/runs');
      const h = header(page);
      expect(text(h.querySelector('ah-status-badge'))).toBe('Running running');
      expect(buttonsIn(h)).toEqual([
        'Budget',
        'Models',
        'Stop',
        'Cancel voyage',
      ]);
      expect(text(h.querySelector('.header__meta'))).toMatch(
        /Current run proj-140-planning-\S+ · Cartographer/
      );
      expect(text(h.querySelector('.header__meta'))).not.toContain(
        'Revision round'
      );
    });

    it('PROJ-140 is under way on every tab: the Under way strip, the header cues, the live Runs tab and the title', async () => {
      const page = await open('/voyages/PROJ-140/plan');
      const strip = page.root.querySelector('.underway');
      expect(text(strip?.querySelector('[role="status"]'))).toBe(
        'Cartographer is at work on planning.'
      );
      expect(
        strip?.querySelector('.underway__time')?.getAttribute('aria-hidden')
      ).toBe('true');
      expect(text(strip?.querySelector('.underway__head'))).toMatch(
        /^Cartographer is at work on planning · \d/
      );
      expect(
        [...(strip?.querySelectorAll('a') ?? [])].map((a) => text(a))
      ).toEqual(['Watch live', 'Open run']);
      const h = header(page);
      expect(h.querySelector('.header--running')).not.toBeNull();
      expect(h.querySelector('.ah-badge--pulse')).not.toBeNull();
      expect(h.querySelector('.ah-step--live')?.textContent).toContain(
        'Planning'
      );
      const inspectBtn = page.root.querySelector<HTMLButtonElement>(
        'ah-voyage-nav .vnav__dropdown > button'
      );
      expect(inspectBtn?.querySelector('.vnav__live')).not.toBeNull();
      click(inspectBtn);
      page.harness.fixture.detectChanges();
      const runsTab = [
        ...page.root.querySelectorAll('ah-voyage-nav .vnav__menu a'),
      ].find((a) => text(a).startsWith('Runs'));
      expect(runsTab?.querySelector('.vnav__live')).not.toBeNull();
      expect(TestBed.inject(Title).getTitle()).toMatch(
        /^● Running · PROJ-140 · Plan · Ahoy$/
      );
    });

    it('PROJ-140 on the Runs tab: no Watch live, which is the tab itself', async () => {
      const page = await open('/voyages/PROJ-140/runs');
      const strip = page.root.querySelector('.underway');
      expect(
        [...(strip?.querySelectorAll('a') ?? [])].map((a) => text(a))
      ).toEqual(['Open run']);
    });

    it('PROJ-109 is queued: the strip says so, with no header cues', async () => {
      const page = await open('/voyages/PROJ-109/runs');
      expect(text(page.root.querySelector('.underway__head'))).toMatch(
        /^Queued for intake · /
      );
      expect(header(page).querySelector('.header--running')).toBeNull();
      expect(TestBed.inject(Title).getTitle()).not.toContain('Running');
    });

    it('PROJ-118 is anchored: no strip, no live cues', async () => {
      const page = await open('/voyages/PROJ-118/models');
      expect(page.root.querySelector('.underway')).toBeNull();
      expect(header(page).querySelector('.ah-step--live')).toBeNull();
      expect(page.root.querySelector('.tabs__live')).toBeNull();
    });

    it('PROJ-109 is queued: no primary action, no run yet', async () => {
      const page = await open('/voyages/PROJ-109/runs');
      const h = header(page);
      expect(text(h.querySelector('ah-status-badge'))).toBe('Queued ready');
      expect(buttonsIn(h)).toEqual([
        'Budget',
        'Models',
        'Stop',
        'Cancel voyage',
      ]);
      expect(text(h.querySelector('.header__meta'))).toContain(
        'Current run none'
      );
    });

    it('PROJ-118 anchored after a failed run: Resume…, the banner with guidance, tech line and worker log', async () => {
      const page = await open('/voyages/PROJ-118/models');
      const h = header(page);
      expect(text(h.querySelector('ah-status-badge'))).toBe(
        'Halted halted · run_failed'
      );
      expect(buttonsIn(h)).toEqual([
        'Resume…',
        'Budget',
        'Change models',
        'Cancel voyage',
      ]);
      expect(text(h.querySelector('.header__meta'))).toMatch(
        /none · last proj-118-implementation-\S+ \(failed\)/
      );

      const banner = page.root.querySelector('ah-anchored-banner section');
      expect(text(banner?.querySelector('h2'))).toBe(
        "Halted: A crew member's run failed, for example a refused model or a crash"
      );
      expect(text(banner)).toContain(
        'The worker exited with code 1 before it wrote a result.'
      );
      expect(text(banner)).toContain(
        "To continue: pick a model this account can use for implementation, or fix what the run's log points at, then resume."
      );
      expect(text(banner?.querySelector('.ah-tech'))).toMatch(
        /^run_failed · proj-118-implementation-\S+ · implementation · .+ ago · “The worker exited with code 1 before it wrote a result\.”$/
      );
      expect(banner?.querySelector('pre')?.textContent).toContain(
        'token [REDACTED] refused by the registry'
      );
      const change = banner?.querySelector<HTMLAnchorElement>('a');
      expect(text(change)).toBe('Change implementation model');
      expect(change?.getAttribute('href')).toBe(
        '/voyages/PROJ-118/models?change=implementation'
      );
      expect(banner && buttonNamed(banner, 'Resume as is')).toBeTruthy();
    });

    it('PROJ-118: the banner adds the diagnosis, with its action, who takes it and the evidence', async () => {
      const page = await open('/voyages/PROJ-118/models');
      expect(
        page.requests.filter(
          (r) => r.method === 'GET' && r.path === '/stories/PROJ-118/diagnosis'
        )
      ).toHaveLength(1);
      const diagnosis = page.root.querySelector(
        'ah-anchored-banner .anchored__diagnosis'
      );
      expect(text(diagnosis?.querySelector('h3'))).toBe('Diagnosis');
      const finding = diagnosis?.querySelector('.anchored__finding');
      expect(text(finding)).toContain(
        "The agent's run failed before it finished."
      );
      expect(text(finding)).toContain(
        "Resume the story to try again. If it fails the same way, report the message to the Ahoy operators. · For the voyage's owner"
      );
      const evidence = finding?.querySelector('pre')?.textContent ?? '';
      expect(evidence.split('\n')).toEqual([
        'The worker exited with code 1 before it wrote a result.',
        expect.stringMatching(
          /^run proj-118-implementation-\S+: worker_exit_1$/
        ),
        'worker: [ahoy-worker] npm test: 2 failed, 118 passed',
        'worker: [ahoy-worker] token [REDACTED] refused by the registry',
        'worker: [ahoy-worker] exit 1',
      ]);
    });

    it('a voyage stopped by a person gets no diagnosis section, and one under way is never diagnosed', async () => {
      const stopped = await open('/voyages/PROJ-126/models');
      expect(
        stopped.requests.some((r) => r.path === '/stories/PROJ-126/diagnosis')
      ).toBe(true);
      expect(
        stopped.root.querySelector('ah-anchored-banner .anchored__diagnosis')
      ).toBeNull();
      TestBed.resetTestingModule();
      const running = await open('/voyages/PROJ-140/models');
      expect(running.requests.some((r) => r.path.endsWith('/diagnosis'))).toBe(
        false
      );
    });

    it('a diagnosis that cannot be read leaves the banner as it was', async () => {
      const mock = testServer();
      const page = await open('/voyages/PROJ-118/models', {
        mock,
        before: (request) => {
          if (request.path === '/stories/PROJ-118/diagnosis')
            mock.server.switches.failNext = 503;
        },
      });
      const banner = page.root.querySelector('ah-anchored-banner section');
      expect(text(banner?.querySelector('h2'))).toBe(
        "Halted: A crew member's run failed, for example a refused model or a crash"
      );
      expect(banner?.querySelector('.anchored__diagnosis')).toBeNull();
    });

    it('PROJ-126 stopped by a person: their reason in the banner, no run buttons', async () => {
      const page = await open('/voyages/PROJ-126/models');
      expect(text(header(page).querySelector('ah-status-badge'))).toBe(
        'Halted halted · stopped_by_user'
      );
      const banner = page.root.querySelector('ah-anchored-banner section');
      expect(text(banner?.querySelector('h2'))).toBe(
        'Halted: Someone on the crew stopped it'
      );
      expect(text(banner)).toContain(
        "Stopped by priya@example.com. Their reason: “Waiting for the compliance team's answer on retention.”"
      );
      // No run buttons (Change model, Resume as is); only the agent diagnosis may be asked for.
      expect(
        [...(banner?.querySelectorAll('a, button') ?? [])].map((b) => text(b))
      ).toEqual(['Ask an agent to diagnose']);
    });

    it('PROJ-097 is docked: no primary action, no Stop, Budget or Resume', async () => {
      const page = await open('/voyages/PROJ-097/plan');
      const h = header(page);
      expect(text(h.querySelector('ah-status-badge'))).toBe('Done terminal');
      expect(buttonsIn(h)).toEqual(['Models', 'Start follow-up']);
      expect(h.querySelectorAll('.ah-step--done')).toHaveLength(8);
    });

    it('PROJ-097 links the pull requests its child_ready gate recorded, opening in a new tab', async () => {
      const page = await open('/voyages/PROJ-097/plan');
      const links = [
        ...header(page).querySelectorAll<HTMLAnchorElement>('.header__prs a'),
      ];
      expect(links.map((a) => [text(a), a.getAttribute('href')])).toEqual([
        ['api #1', 'https://github.example.test/r3da/api/pull/1'],
        ['web #2', 'https://github.example.test/r3da/web/pull/2'],
      ]);
      expect(links.every((a) => a.target === '_blank')).toBe(true);
      expect(links.every((a) => a.rel === 'noopener noreferrer')).toBe(true);
      expect(text(header(page).querySelector('.header__prs li'))).toBe(
        'api #1 open'
      );
    });

    it('PROJ-123 has no pull request yet: the header has no Pull requests entry', async () => {
      const page = await open('/voyages/PROJ-123/plan');
      expect(text(header(page).querySelector('.header__meta'))).not.toContain(
        'Pull requests'
      );
    });

    it('PROJ-102 ran aground: the stepper stops at the phase it was in', async () => {
      const page = await open('/voyages/PROJ-102/plan');
      const h = header(page);
      expect(text(h.querySelector('ah-status-badge'))).toBe('Blocked terminal');
      expect(buttonsIn(h)).toEqual(['Unblock', 'Models']);
      expect(text(h.querySelector('.ah-step--stopped'))).toBe('! Plan review');
      expect(page.root.querySelector('ah-anchored-banner section')).toBeNull();
      buttonNamed(h, 'Unblock').click();
      await flush(page);
      expect(text(dialog().querySelector('.ah-dialog__title'))).toBe(
        'Unblock PROJ-102?'
      );
      expect(commands(page)).toEqual([]);
    });
  });

  describe('page states and tabs', () => {
    it('opens the default tab for the status at /voyages/:key', async () => {
      const cases = [
        ['PROJ-123', 'plan'],
        ['PROJ-131', 'questions'],
        ['PROJ-140', 'runs'],
        ['PROJ-118', 'models'],
        ['PROJ-097', 'plan'],
      ] as const;
      for (const [key, tab] of cases) {
        TestBed.resetTestingModule();
        await open(`/voyages/${key}`);
        expect(TestBed.inject(Router).url).toBe(`/voyages/${key}/${tab}`);
      }
    });

    it('shows the tiered section navigation, Inspect menu, Health Rail and Plan tab in the outlet', async () => {
      const page = await open('/voyages/PROJ-123/plan');
      const primary = [
        ...page.root.querySelectorAll(
          "nav[aria-label='Voyage sections'] .vnav__primary .vnav__item"
        ),
      ].map((el) => text(el));
      expect(primary).toEqual([
        'Flow',
        'Plan',
        'Work packages 2',
        'Verification',
      ]);
      // PROJ-123 is in plan_review with no evaluations/PR comments yet, so Verification is disabled.
      expect(
        page.root
          .querySelector(
            "nav[aria-label='Voyage sections'] [aria-disabled='true']"
          )
          ?.textContent?.trim()
      ).toBe('Verification');
      // Answered questions sit quietly in the secondary nav instead of alerting in primary.
      expect(
        text(
          page.root.querySelector(
            "nav[aria-label='Voyage sections'] .vnav__secondary a"
          )
        )
      ).toBe('Questions 2');
      const inspectTrigger = page.root.querySelector<HTMLButtonElement>(
        'ah-voyage-nav .vnav__dropdown > button'
      );
      expect(inspectTrigger?.getAttribute('aria-haspopup')).toBeNull();
      click(inspectTrigger);
      page.harness.fixture.detectChanges();
      const inspectItems = [
        ...page.root.querySelectorAll('ah-voyage-nav .vnav__menu a'),
      ].map((a) => text(a));
      expect(inspectItems).toEqual([
        'Runs 4',
        'Gates 5',
        'Activity',
        'Artifacts',
        'Models',
      ]);
      // Escape closes the Inspect disclosure and returns focus to its trigger.
      const focusSpy = vi.spyOn(inspectTrigger!, 'focus');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      page.harness.fixture.detectChanges();
      expect(page.root.querySelector('ah-voyage-nav .vnav__menu')).toBeNull();
      expect(focusSpy).toHaveBeenCalledTimes(1);
      expect(
        page.root.querySelector(
          "nav[aria-label='Voyage sections'] a[aria-current='page']"
        )?.textContent
      ).toContain('Plan');
      expect(
        page.root.querySelector('router-outlet + ah-plan-tab')
      ).not.toBeNull();
      // PROJ-123 is in plan_review, where PlanTab renders its own decision rail; the shell Health Rail stays hidden.
      expect(page.root.querySelector('ah-voyage-health-rail')).toBeNull();
      expect(
        text(page.root.querySelector("nav[aria-label='Breadcrumb']"))
      ).toBe('Voyages › PROJ-123');
    });

    it('shows the Health Rail on Plan once past plan review, and hides it on tabs with their own sidebar', async () => {
      const page = await open('/voyages/PROJ-097/plan');
      expect(page.root.querySelector('ah-voyage-health-rail')).not.toBeNull();

      const nav = page.root.querySelector(
        "nav[aria-label='Voyage sections']"
      ) as HTMLElement;
      const link = (hrefEnd: string) =>
        nav.querySelector(`a[href$='${hrefEnd}']`) as HTMLAnchorElement;

      link('/questions').click();
      await flush(page);
      expect(page.root.querySelector('ah-voyage-health-rail')).toBeNull();

      link('/verification').click();
      await flush(page);
      expect(page.root.querySelector('ah-voyage-health-rail')).toBeNull();

      link('/plan').click();
      await flush(page);
      expect(page.root.querySelector('ah-voyage-health-rail')).not.toBeNull();
    });

    it("shows This voyage doesn't exist for a 404, with a way back to Voyages", async () => {
      const page = await open('/voyages/PROJ-999/plan');
      expect(text(page.root.querySelector('.ah-empty__title'))).toBe(
        "This voyage doesn't exist"
      );
      expect(page.root.querySelector("a[href='/voyages']")).not.toBeNull();
      expect(page.root.querySelector('ah-voyage-header')).toBeNull();
      expect(page.root.querySelector('ah-not-found')).toBeNull();
    });

    it('shows Lost contact with the harbour when the API is unavailable, and Try again recovers', async () => {
      const mock = testServer();
      let failStory = true;
      const page = await open('/voyages/PROJ-123/plan', {
        mock,
        before: (request) => {
          if (
            failStory &&
            request.method === 'GET' &&
            request.path === '/stories/PROJ-123'
          ) {
            // failNext is one-shot: the mock answers this very request with 503.
            failStory = false;
            mock.server.switches.failNext = 503;
          }
        },
      });
      const banner = page.root.querySelector('ah-banner');
      expect(text(banner)).toContain("Can't reach Ahoy");
      expect(text(banner)).toContain('503 · unavailable');
      expect(page.root.querySelector('ah-voyage-header')).toBeNull();
      click(buttonNamed(banner!, 'Try again'));
      await flush(page);
      expect(text(page.root.querySelector('ah-voyage-header h1'))).toBe(
        'Show invoice due date on the billing page'
      );
    });
  });

  describe('Back to intake', () => {
    it('is not offered while the voyage’s runs could not be read, since an implementation may be among them', async () => {
      const mock = testServer();
      let failRuns = true;
      const page = await open('/voyages/PROJ-123/plan', {
        mock,
        before: (request) => {
          if (
            failRuns &&
            request.method === 'GET' &&
            request.path === '/stories/PROJ-123/runs'
          ) {
            failRuns = false;
            mock.server.switches.failNext = 503;
          }
        },
      });
      expect(buttonsIn(header(page))).toEqual([
        'Decide on the plan',
        'Budget',
        'Models',
        'Stop',
        'Cancel voyage',
      ]);
    });

    it('sends what changed in Jira with the spend confirmation and shows the voyage back in intake', async () => {
      const page = await open('/voyages/PROJ-123/plan');
      const version = storyOf(page.server, 'PROJ-123').version;
      click(buttonNamed(header(page), 'Back to intake'));
      await flush(page);

      const d = dialog();
      expect(text(d.querySelector('.ah-dialog__title'))).toBe(
        'Send PROJ-123 back to intake?'
      );
      expect(text(d)).toContain('Update the Jira ticket first.');
      expect(text(d)).toMatch(/This may spend up to [\d.]+ AIU/);
      type(
        d.querySelector('textarea'),
        '  Jira now names the export limits.  '
      );
      click(buttonNamed(d, /^Back to intake/));
      await flush(page);

      const sent = commands(page);
      expect(sent).toHaveLength(1);
      expect(sent[0]?.path).toBe('/stories/PROJ-123/refresh-intake');
      expect(sent[0]?.body).toEqual({
        expectedVersion: version,
        reason: 'Jira now names the export limits.',
        confirmSpend: true,
      });
      expect(hasDialog()).toBe(false);
      expect(storyOf(page.server, 'PROJ-123').phase).toBe('intake');
      expect(buttonsIn(header(page))).not.toContain('Back to intake');
      expect(
        TestBed.inject(ToastService)
          .toasts()
          .map((t) => t.text)
      ).toEqual([
        'Voyage sent back to intake. Navigator reads PROJ-123 from Jira again.',
      ]);
    });

    it('needs a reason: an empty one shows the error and sends nothing', async () => {
      const page = await open('/voyages/PROJ-123/plan');
      click(buttonNamed(header(page), 'Back to intake'));
      await flush(page);
      type(dialog().querySelector('textarea'), '   ');
      click(buttonNamed(dialog(), /^Back to intake/));
      await flush(page);
      expect(text(dialog().querySelector('.ah-field__error'))).toBe(
        'A reason is required.'
      );
      expect(commands(page)).toHaveLength(0);
    });

    it('is not offered while a run is under way', async () => {
      const page = await open('/voyages/PROJ-140/runs');
      expect(buttonsIn(header(page))).not.toContain('Back to intake');
    });
  });

  describe('Stop', () => {
    it('sends the reason with the version seen and shows the voyage anchored without reloading', async () => {
      const page = await open('/voyages/PROJ-140/runs');
      const version = storyOf(page.server, 'PROJ-140').version;
      click(buttonNamed(header(page), 'Stop'));
      await flush(page);

      const d = dialog();
      expect(text(d.querySelector('.ah-dialog__title'))).toBe('Stop PROJ-140?');
      expect(text(d)).toMatch(
        /The voyage halts in planning\. Cartographer's run proj-140-planning-\S+ is cancelled in the background; the \d+\.\d{2} AIU it has used stays spent\./
      );
      expect(text(d)).toContain(
        'Shown to the crew on the voyage. Recorded as dev@example.com.'
      );
      type(
        d.querySelector('textarea'),
        '  Wrong repository in the Jira ticket.  '
      );
      click(buttonNamed(d, 'Stop voyage'));
      await flush(page);

      const sent = commands(page);
      expect(sent).toHaveLength(1);
      expect(sent[0]?.path).toBe('/stories/PROJ-140/stop');
      expect(sent[0]?.body).toEqual({
        expectedVersion: version,
        reason: 'Wrong repository in the Jira ticket.',
      });
      expect(hasDialog()).toBe(false);
      expect(text(header(page).querySelector('ah-status-badge'))).toBe(
        'Halted halted · stopped_by_user'
      );
      expect(
        TestBed.inject(ToastService)
          .toasts()
          .map((t) => t.text)
      ).toEqual([
        'Voyage stopped. It stays anchored in planning until someone resumes it.',
      ]);
    });

    it('needs a reason: an empty one shows the error and sends nothing', async () => {
      const page = await open('/voyages/PROJ-140/runs');
      click(buttonNamed(header(page), 'Stop'));
      await flush(page);
      type(dialog().querySelector('textarea'), '   ');
      click(buttonNamed(dialog(), 'Stop voyage'));
      await flush(page);
      expect(text(dialog().querySelector('.ah-field__error'))).toBe(
        'A reason is required.'
      );
      expect(commands(page)).toHaveLength(0);
    });

    it('on a stale version keeps the dialog open with the notice and the text, refreshes, and a resend works', async () => {
      const page = await open('/voyages/PROJ-140/runs');
      click(buttonNamed(header(page), 'Stop'));
      await flush(page);
      type(
        dialog().querySelector('textarea'),
        'Wrong repository in the Jira ticket.'
      );
      page.server.switches.conflictNext = 'stale_version';
      const readsBefore = page.requests.filter(
        (r) => r.method === 'GET' && r.path === '/stories/PROJ-140'
      ).length;
      click(buttonNamed(dialog(), 'Stop voyage'));
      await flush(page);

      expect(hasDialog()).toBe(true);
      expect(text(dialog().querySelector('.ah-banner'))).toContain(
        'This voyage changed since you opened it'
      );
      expect(dialog().querySelector('textarea')?.value).toBe(
        'Wrong repository in the Jira ticket.'
      );
      const readsAfter = page.requests.filter(
        (r) => r.method === 'GET' && r.path === '/stories/PROJ-140'
      ).length;
      expect(readsAfter).toBeGreaterThan(readsBefore);

      click(buttonNamed(dialog(), 'Stop voyage'));
      await flush(page);
      expect(commands(page)).toHaveLength(2);
      expect(hasDialog()).toBe(false);
      expect(text(header(page).querySelector('ah-status-badge'))).toBe(
        'Halted halted · stopped_by_user'
      );
    });

    it('sends one request for a double click', async () => {
      const page = await open('/voyages/PROJ-140/runs');
      click(buttonNamed(header(page), 'Stop'));
      await flush(page);
      type(dialog().querySelector('textarea'), 'Pause for the weekend.');
      const confirm = buttonNamed(dialog(), 'Stop voyage');
      click(confirm);
      click(confirm);
      await flush(page);
      expect(commands(page)).toHaveLength(1);
      expect(hasDialog()).toBe(false);
    });
  });

  describe('Cancel voyage', () => {
    it('cancels a halted voyage for good with the reason: Cancelled, no actions left but Models', async () => {
      const page = await open('/voyages/PROJ-126/models');
      const version = storyOf(page.server, 'PROJ-126').version;
      click(buttonNamed(header(page), 'Cancel voyage'));
      await flush(page);

      const d = dialog();
      expect(text(d.querySelector('.ah-dialog__title'))).toBe(
        'Cancel PROJ-126?'
      );
      expect(text(d)).toContain('The voyage ends in planning');
      expect(text(d)).toContain(
        'It can only set sail again from intake, as a fresh attempt.'
      );
      click(buttonNamed(d, 'Cancel voyage'));
      await flush(page);
      expect(text(dialog().querySelector('.ah-field__error'))).toBe(
        'A reason is required.'
      );
      expect(commands(page)).toHaveLength(0);

      type(dialog().querySelector('textarea'), '  Already implemented.  ');
      click(buttonNamed(dialog(), 'Cancel voyage'));
      await flush(page);

      const sent = commands(page);
      expect(sent).toHaveLength(1);
      expect(sent[0]?.path).toBe('/stories/PROJ-126/cancel');
      expect(sent[0]?.body).toEqual({
        expectedVersion: version,
        reason: 'Already implemented.',
      });
      expect(hasDialog()).toBe(false);
      const h = header(page);
      expect(text(h.querySelector('ah-status-badge'))).toBe(
        'Cancelled cancelled'
      );
      expect(buttonsIn(h)).toEqual(['Start again…', 'Models']);
      expect(page.root.querySelector('ah-anchored-banner section')).toBeNull();
      expect(
        TestBed.inject(ToastService)
          .toasts()
          .map((t) => t.text)
      ).toEqual(['Voyage cancelled in planning.']);
      const log = (
        page.server.state.voyages.get('PROJ-126')?.decisionLog ?? []
      ).at(-1);
      expect([log?.actor, log?.type, log?.summary]).toEqual([
        'human',
        'cancellation',
        'cancelled at phase planning by dev@example.com: Already implemented.',
      ]);
    });

    it('starts a cancelled voyage again from intake with a reason and a cap above what is spent', async () => {
      const page = await open('/voyages/PROJ-126/models');
      click(buttonNamed(header(page), 'Cancel voyage'));
      await flush(page);
      type(dialog().querySelector('textarea'), 'Wrong scope.');
      click(buttonNamed(dialog(), 'Cancel voyage'));
      await flush(page);
      const cancelled = storyOf(page.server, 'PROJ-126');

      click(buttonNamed(header(page), 'Start again…'));
      await flush(page);
      const d = dialog();
      expect(text(d.querySelector('.ah-dialog__title'))).toBe(
        'Start PROJ-126 again?'
      );
      expect(text(d)).toContain('as a fresh attempt');
      const cap = d.querySelector('input');
      expect(cap?.value).not.toBe('');
      click(buttonNamed(d, 'Start again'));
      await flush(page);
      expect(text(dialog().querySelector('.ah-field__error'))).toBe(
        'A reason is required.'
      );
      type(cap, '0.0001');
      type(dialog().querySelector('textarea'), '  Scope agreed.  ');
      click(buttonNamed(dialog(), 'Start again'));
      await flush(page);
      expect(commands(page)).toHaveLength(1);
      type(cap, '40');
      click(buttonNamed(dialog(), 'Start again'));
      await flush(page);

      const sent = commands(page);
      expect(sent).toHaveLength(2);
      expect(sent[1]?.path).toBe('/stories/PROJ-126/restart');
      expect(sent[1]?.body).toEqual({
        expectedVersion: cancelled.version,
        reason: 'Scope agreed.',
        budgetNanoAiu: 40_000_000_000,
      });
      expect(hasDialog()).toBe(false);
      const story = storyOf(page.server, 'PROJ-126');
      expect([story.status, story.phase, story.budgetNanoAiu]).toEqual([
        'ready',
        'intake',
        40_000_000_000,
      ]);
      expect(buttonsIn(header(page))).not.toContain('Start again…');
      expect(
        page.server.state.voyages
          .get('PROJ-126')
          ?.decisionLog.map((d) => d.type)
      ).toEqual(['restart']);
    });

    it('cancels a running voyage and says its run is cancelled in the background', async () => {
      const page = await open('/voyages/PROJ-140/runs');
      click(buttonNamed(header(page), 'Cancel voyage'));
      await flush(page);
      expect(text(dialog())).toMatch(
        /Run proj-140-planning-\S+ is cancelled in the background; what it has used stays spent\./
      );
      type(dialog().querySelector('textarea'), 'Duplicate of PROJ-123.');
      click(buttonNamed(dialog(), 'Cancel voyage'));
      await flush(page);
      expect(text(header(page).querySelector('ah-status-badge'))).toBe(
        'Cancelled cancelled'
      );
    });
  });

  describe('Resume', () => {
    it('says what it retries and what it may spend, and sends the version without an empty reason', async () => {
      const page = await open('/voyages/PROJ-126/models');
      click(buttonNamed(header(page), 'Resume…'));
      await flush(page);
      const d = dialog();
      expect(text(d.querySelector('.ah-dialog__title'))).toBe(
        'Resume PROJ-126?'
      );
      expect(text(d)).toMatch(
        /Ahoy retries planning with Cartographer on \S+ · \S+\./
      );
      expect(text(d.querySelector('.ah-cost'))).toBe(
        "This may spend up to 12.8 AIU The rest of the voyage's 15 AIU budget, billed to priya@example.com's Copilot account. Anyone can stop it again."
      );
      const confirm = buttonNamed(d, 'Resume · up to 12.8 AIU');
      click(confirm);
      await flush(page);
      expect(commands(page).map((r) => [r.path, r.body])).toEqual([
        ['/stories/PROJ-126/resume', { expectedVersion: expect.any(Number) }],
      ]);
      expect(hasDialog()).toBe(false);
      expect(text(header(page).querySelector('ah-status-badge'))).toBe(
        'Queued ready'
      );
    });

    it('sends the reason when there is one', async () => {
      const page = await open('/voyages/PROJ-118/models');
      click(
        buttonNamed(
          page.root.querySelector('ah-anchored-banner')!,
          'Resume as is'
        )
      );
      await flush(page);
      type(dialog().querySelector('textarea'), 'Fixed the registry token.');
      click(buttonNamed(dialog(), /^Resume · up to/));
      await flush(page);
      expect(commands(page)[0]?.body).toEqual({
        expectedVersion: expect.any(Number),
        reason: 'Fixed the registry token.',
      });
    });

    it('on a stale version keeps the dialog open with the notice and the reason, and a resend works', async () => {
      const page = await open('/voyages/PROJ-126/models');
      click(buttonNamed(header(page), 'Resume…'));
      await flush(page);
      type(dialog().querySelector('textarea'), 'Compliance answered.');
      page.server.switches.conflictNext = 'stale_version';
      click(buttonNamed(dialog(), /^Resume · up to/));
      await flush(page);
      expect(text(dialog().querySelector('.ah-banner'))).toContain(
        'This voyage changed since you opened it'
      );
      expect(dialog().querySelector('textarea')?.value).toBe(
        'Compliance answered.'
      );
      click(buttonNamed(dialog(), /^Resume · up to/));
      await flush(page);
      expect(commands(page)).toHaveLength(2);
      expect(hasDialog()).toBe(false);
      expect(text(header(page).querySelector('ah-status-badge'))).toBe(
        'Queued ready'
      );
    });

    it('cannot be confirmed with no budget left', async () => {
      const mock = testServer();
      const server = mock.server;
      const story = storyOf(server, 'PROJ-126');
      // Lower the cap to what is spent, through the API, before the page opens.
      const lowered = call(server, 'POST', '/stories/PROJ-126/budget', {
        expectedVersion: story.version,
        budgetNanoAiu: story.spentNanoAiu,
        reason: 'Spent out',
      });
      expect(lowered.status).toBe(202);
      const fresh = await open('/voyages/PROJ-126/models', { mock });
      click(buttonNamed(header(fresh), 'Resume…'));
      await flush(fresh);
      const d = dialog();
      expect(text(d)).toContain('No budget left: raise the budget first.');
      const confirm = buttonNamed(d, 'Resume · up to 0.0 AIU');
      expect(confirm.disabled).toBe(true);
      click(confirm);
      await flush(fresh);
      expect(commands(fresh)).toHaveLength(0);
    });
  });

  describe('Budget', () => {
    it('refuses a cap below what is spent in the field, without a request', async () => {
      const page = await open('/voyages/PROJ-123/plan');
      click(buttonNamed(header(page), 'Budget'));
      await flush(page);
      const d = dialog();
      expect(text(d.querySelector('.ah-dialog__title'))).toBe(
        'Change the budget'
      );
      const spent = text(d.querySelector('.spent__row b'));
      expect(spent).toMatch(/^\d+\.\d of 30 AIU$/);
      type(d.querySelector('input'), '1');
      type(d.querySelector('textarea'), 'Trim it.');
      click(buttonNamed(d, 'Set cap'));
      await flush(page);
      expect(text(d.querySelector('.ah-field__error'))).toMatch(
        /^At least [\d.]+ AIU, what's already spent\.$/
      );
      expect(commands(page)).toHaveLength(0);
    });

    it('sends the new cap in nano-AIU, without floats, with the reason and the version seen', async () => {
      const page = await open('/voyages/PROJ-123/plan');
      click(buttonNamed(header(page), 'Budget'));
      await flush(page);
      const d = dialog();
      type(d.querySelector('input'), '40.5');
      type(d.querySelector('textarea'), 'Two more revision rounds are likely.');
      await flush(page);
      expect(text(d.querySelector('.ah-cost'))).toBe(
        "Allows up to 10.5 AIU more Billed to alex@example.com. Raising the budget doesn't resume an anchored voyage."
      );
      click(buttonNamed(d, 'Set cap to 40.5 AIU'));
      await flush(page);
      expect(commands(page).map((r) => [r.path, r.body])).toEqual([
        [
          '/stories/PROJ-123/budget',
          {
            expectedVersion: expect.any(Number),
            budgetNanoAiu: 40_500_000_000,
            reason: 'Two more revision rounds are likely.',
          },
        ],
      ]);
      expect(hasDialog()).toBe(false);
      expect(text(header(page).querySelector('ah-budget-meter'))).toMatch(
        / \/ 40\.5 AIU$/
      );
    });

    it('keeps both fields through a stale_version conflict', async () => {
      const page = await open('/voyages/PROJ-123/plan');
      click(buttonNamed(header(page), 'Budget'));
      await flush(page);
      type(dialog().querySelector('input'), '45');
      type(dialog().querySelector('textarea'), 'More rounds.');
      await flush(page);
      page.server.switches.conflictNext = 'stale_version';
      click(buttonNamed(dialog(), 'Set cap to 45 AIU'));
      await flush(page);
      expect(text(dialog().querySelector('.ah-banner'))).toContain(
        'This voyage changed since you opened it'
      );
      expect(dialog().querySelector('input')?.value).toBe('45');
      expect(dialog().querySelector('textarea')?.value).toBe('More rounds.');
      click(buttonNamed(dialog(), 'Set cap to 45 AIU'));
      await flush(page);
      expect(commands(page)).toHaveLength(2);
      expect(hasDialog()).toBe(false);
    });
  });
  describe('Agent diagnosis', () => {
    function agentSection(page: Page): HTMLElement {
      const element = page.root.querySelector<HTMLElement>(
        'ah-anchored-banner .anchored__agent'
      );
      if (element === null) throw new Error('no agent diagnosis section');
      return element;
    }

    it('offers to ask on a halted voyage, reads nothing else, and is absent on one under way', async () => {
      const page = await open('/voyages/PROJ-118/models');
      expect(
        page.requests.filter((r) => r.path.endsWith('/agent-diagnoses'))
      ).toHaveLength(1);
      expect(text(agentSection(page))).toContain('It may spend AIU');
      expect(
        buttonNamed(agentSection(page), 'Ask an agent to diagnose')
      ).toBeTruthy();
      TestBed.resetTestingModule();
      const running = await open('/voyages/PROJ-140/models');
      expect(
        running.requests.some((r) => r.path.endsWith('/agent-diagnoses'))
      ).toBe(false);
      expect(running.root.querySelector('.anchored__agent')).toBeNull();
    });

    it('asks with the spend confirmation only, shows it queued at once, follows it to the end and renders its Markdown', async () => {
      const mock = testServer();
      const page = await open('/voyages/PROJ-118/models', { mock });
      click(buttonNamed(agentSection(page), 'Ask an agent to diagnose'));
      await flush(page);
      const d = dialog();
      expect(text(d.querySelector('.ah-dialog__title'))).toBe(
        'Ask an agent to diagnose PROJ-118?'
      );
      expect(text(d.querySelector('.ah-cost'))).toContain(
        "This may spend AIU, up to the server's diagnosis cap"
      );
      click(buttonNamed(d, 'Diagnose'));
      await flush(page);
      expect(commands(page).map((r) => [r.path, r.body])).toEqual([
        ['/stories/PROJ-118/agent-diagnoses', { confirmSpend: true }],
      ]);
      expect(hasDialog()).toBe(false);
      expect(text(agentSection(page))).toContain('Waiting for a run slot');
      expect(buttonNamed(agentSection(page), 'Cancel diagnosis')).toBeTruthy();
      mock.clock.advance(1_000);
      mock.clock.advance(5_000);
      await flush(page);
      expect(text(agentSection(page))).toContain('Diagnosed');
      expect(agentSection(page).querySelector('ah-markdown')).not.toBeNull();
      expect(buttonNamed(agentSection(page), 'Diagnose again')).toBeTruthy();
      const reads = page.requests.filter((r) =>
        r.path.endsWith('/agent-diagnoses')
      );
      expect(reads.filter((r) => r.method === 'GET').length).toBeGreaterThan(1);
    });

    it('sends the notes and an AIU limit in nano-AIU, and refuses a limit above 100 AIU in the field', async () => {
      const page = await open('/voyages/PROJ-118/models');
      click(buttonNamed(agentSection(page), 'Ask an agent to diagnose'));
      await flush(page);
      type(dialog().querySelector('textarea'), '  Is it the token?  ');
      type(dialog().querySelector('input'), '101');
      await flush(page);
      click(buttonNamed(dialog(), /^Diagnose/));
      await flush(page);
      expect(commands(page)).toHaveLength(0);
      expect(text(dialog())).toContain('The limit may be at most 100 AIU.');
      type(dialog().querySelector('input'), '2.5');
      await flush(page);
      click(buttonNamed(dialog(), 'Diagnose · up to 2.5 AIU'));
      await flush(page);
      expect(commands(page)[0]?.body).toEqual({
        confirmSpend: true,
        notes: 'Is it the token?',
        budgetNanoAiu: 2_500_000_000,
      });
    });

    it('cancels one in progress with a required reason, and shows it cancelled', async () => {
      const page = await open('/voyages/PROJ-118/models');
      click(buttonNamed(agentSection(page), 'Ask an agent to diagnose'));
      await flush(page);
      click(buttonNamed(dialog(), 'Diagnose'));
      await flush(page);
      click(buttonNamed(agentSection(page), 'Cancel diagnosis'));
      await flush(page);
      expect(text(dialog().querySelector('.ah-dialog__title'))).toBe(
        'Cancel the diagnosis of PROJ-118?'
      );
      click(buttonNamed(dialog(), 'Cancel diagnosis'));
      await flush(page);
      expect(text(dialog())).toContain('A reason is required.');
      expect(commands(page)).toHaveLength(1);
      type(dialog().querySelector('textarea'), 'Not needed.');
      click(buttonNamed(dialog(), 'Cancel diagnosis'));
      await flush(page);
      expect(commands(page)[1]).toMatchObject({
        path: '/stories/PROJ-118/agent-diagnoses/cancel',
        body: { reason: 'Not needed.' },
      });
      expect(hasDialog()).toBe(false);
      expect(text(agentSection(page))).toContain('Cancelled');
      expect(buttonNamed(agentSection(page), 'Diagnose again')).toBeTruthy();
    });

    it('keeps the dialog open with the explanation when the voyage is not halted any more', async () => {
      const page = await open('/voyages/PROJ-118/models');
      click(buttonNamed(agentSection(page), 'Ask an agent to diagnose'));
      await flush(page);
      page.server.switches.conflictNext = 'invalid_state';
      click(buttonNamed(dialog(), 'Diagnose'));
      await flush(page);
      expect(hasDialog()).toBe(true);
      expect(text(dialog().querySelector('.ah-banner'))).toContain(
        'This voyage cannot be diagnosed by an agent now'
      );
    });
  });
  describe('Follow-up voyages', () => {
    function check(label: string): HTMLInputElement {
      const found = [...dialog().querySelectorAll('label.ah-choice')].find(
        (l) => text(l).startsWith(label)
      );
      const input = found?.querySelector('input');
      if (!input) throw new Error(`no choice ${label}`);
      return input;
    }

    function field(
      name: string
    ): HTMLInputElement | HTMLTextAreaElement | null {
      return dialog().querySelector(`[formcontrolname="${name}"]`);
    }

    it('is offered on a done voyage only', async () => {
      const done = await open('/voyages/PROJ-097/models');
      expect(buttonsIn(header(done))).toContain('Start follow-up');
      TestBed.resetTestingModule();
      const running = await open('/voyages/PROJ-140/models');
      expect(buttonsIn(header(running))).not.toContain('Start follow-up');
    });

    it('starts an Ahoy-only follow-up from the brief and opens the new voyage', async () => {
      const page = await open('/voyages/PROJ-097/models');
      const before = storyOf(page.server, 'PROJ-097');
      click(buttonNamed(header(page), 'Start follow-up'));
      await flush(page);
      expect(text(dialog().querySelector('.ah-dialog__title'))).toBe(
        'Start a follow-up of PROJ-097?'
      );
      click(check('Not in Jira'));
      await flush(page);
      click(buttonNamed(dialog(), /^Start follow-up/));
      await flush(page);
      expect(text(dialog())).toContain('Say what is new or missing.');
      expect(text(dialog())).toContain(
        'Add at least one acceptance criterion.'
      );
      expect(commands(page)).toHaveLength(0);

      type(field('text'), '  The export drops the last row.  ');
      type(field('criteria'), 'Last row is exported\n\n  Totals match ');
      type(field('budget'), '30');
      await flush(page);
      click(buttonNamed(dialog(), /^Start follow-up/));
      await flush(page);

      const sent = commands(page);
      expect(sent).toHaveLength(1);
      expect(sent[0]?.path).toBe('/stories/PROJ-097/follow-ups');
      expect(sent[0]?.body).toMatchObject({
        expectedVersion: before.version,
        source: { ahoyOnly: true },
        brief: {
          text: 'The export drops the last row.',
          criteria: ['Last row is exported', 'Totals match'],
        },
        budgetNanoAiu: 30_000_000_000,
        confirmSpend: true,
      });
      expect(hasDialog()).toBe(false);
      expect(TestBed.inject(Router).url).toContain('/voyages/PROJ-097-FU1');
      const h = header(page);
      expect(text(h)).toContain('Follow-up 1 of PROJ-097');
      expect(text(h)).toContain('Not in Jira');
      expect(storyOf(page.server, 'PROJ-097').phase).toBe('done');
    });

    it('stages screenshots as they are added, lists them, and sends their ids with the follow-up', async () => {
      const page = await open('/voyages/PROJ-097/models');
      click(buttonNamed(header(page), 'Start follow-up'));
      await flush(page);
      click(check('Not in Jira'));
      await flush(page);
      const picker =
        dialog().querySelector<HTMLInputElement>('input[type="file"]');
      if (picker === null) throw new Error('no file input');
      const png = new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
      ]);
      Object.defineProperty(picker, 'files', {
        configurable: true,
        value: [
          new File([png], 'first.png', { type: 'image/png' }),
          new File([png], 'second.png', { type: 'image/png' }),
          new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }),
        ],
      });
      picker.dispatchEvent(new Event('change'));
      await flush(page);
      const list = dialog().querySelector('.follow-up__shot-list');
      expect(text(list)).toContain('first.png');
      expect(text(list)).toContain('second.png');
      expect(text(dialog())).toContain('Only PNG, JPEG, WebP and GIF');
      expect(commands(page).map((c) => c.path)).toEqual([
        '/stories/PROJ-097/follow-up-images',
        '/stories/PROJ-097/follow-up-images',
      ]);

      const remove = [...(list?.querySelectorAll('button') ?? [])].find(
        (b) => b.getAttribute('aria-label') === 'Remove second.png'
      );
      if (!remove) throw new Error('no remove button');
      click(remove);
      await flush(page);
      expect(
        text(dialog().querySelector('.follow-up__shot-list'))
      ).not.toContain('second.png');
      expect(page.requests.some((r) => r.method === 'DELETE')).toBe(true);

      type(field('text'), 'The export drops the last row.');
      type(field('criteria'), 'Last row is exported');
      type(field('budget'), '30');
      await flush(page);
      click(buttonNamed(dialog(), /^Start follow-up/));
      await flush(page);

      const start = commands(page).find((c) => c.path.endsWith('/follow-ups'));
      const sent = start?.body as { imageIds?: string[] } | undefined;
      expect(sent?.imageIds).toHaveLength(1);
      expect(hasDialog()).toBe(false);
    });

    it('grills the brief: asks, shows the questions, puts the answers into the brief and drops the grill', async () => {
      const mock = testServer();
      const page = await open('/voyages/PROJ-097/models', { mock });
      click(buttonNamed(header(page), 'Start follow-up'));
      await flush(page);
      click(check('Not in Jira'));
      await flush(page);
      const grill = () => buttonNamed(dialog(), /^Grill me$/);
      expect(grill().disabled).toBe(true);
      type(field('text'), 'The export drops the last row.');
      await flush(page);
      expect(grill().disabled).toBe(false);
      click(grill());
      await flush(page);
      expect(commands(page).map((c) => [c.path, c.body])).toEqual([
        [
          '/stories/PROJ-097/follow-up-grills',
          {
            confirmSpend: true,
            brief: { text: 'The export drops the last row.', criteria: [] },
          },
        ],
      ]);
      expect(text(dialog())).toContain('reading PROJ-097');
      expect(dialog().querySelector('.grill__spinner')).not.toBeNull();
      expect(text(dialog().querySelector('.grill__busy'))).toContain(
        'This can take a minute or two'
      );
      const asking = buttonNamed(dialog(), /^Ask again$/);
      expect(asking.disabled).toBe(false);
      expect(asking.getAttribute('aria-disabled')).toBe('true');
      expect(asking.getAttribute('aria-busy')).toBe('true');
      click(asking);
      await flush(page);
      expect(commands(page)).toHaveLength(1);
      mock.clock.advance(3_000);
      await flush(page);
      expect(dialog().querySelector('.grill__spinner')).toBeNull();
      const questions = [
        ...dialog().querySelectorAll('fieldset legend strong'),
      ];
      expect(questions.map((q) => text(q))).toEqual([
        'Which part of what was delivered does this touch?',
        'Must data created before the fix be corrected?',
      ]);
      expect(text(dialog())).toContain('Recommended');
      const add = buttonNamed(dialog(), 'Add answers to the brief');
      expect(add.disabled).toBe(true);

      const radios = dialog().querySelectorAll<HTMLInputElement>(
        'fieldset input[type="radio"]'
      );
      click(radios[1]);
      click(radios[6]);
      await flush(page);
      expect(add.disabled).toBe(false);
      click(add);
      await flush(page);

      expect(field('text')?.value).toBe(
        "The export drops the last row.\n\nDecisions from Ahoy's questions:\n" +
          '- Which part of what was delivered does this touch? Something it left out\n' +
          '- Must data created before the fix be corrected? Not decided yet; the crew should treat it as open.'
      );
      expect(dialog().querySelector('fieldset')).toBeNull();
      expect(page.requests.some((r) => r.method === 'DELETE')).toBe(true);
    });

    it('keeps the grill when reading it fails, so Discard can still stop the agent', async () => {
      const mock = testServer();
      const page = await open('/voyages/PROJ-097/models', { mock });
      click(buttonNamed(header(page), 'Start follow-up'));
      await flush(page);
      type(field('text'), 'The export drops the last row.');
      await flush(page);
      click(buttonNamed(dialog(), /^Grill me$/));
      await flush(page);
      mock.server.switches.failNext = 503;
      mock.clock.advance(3_000);
      await flush(page);
      expect(dialog().querySelector('.grill__spinner')).toBeNull();
      expect(text(dialog())).toContain('Grill me did not work');
      click(buttonNamed(dialog(), 'Discard'));
      await flush(page);
      expect(
        page.requests.filter(
          (r) => r.method === 'DELETE' && r.path.includes('/follow-up-grills/')
        )
      ).toHaveLength(1);
    });

    it('can still cancel the first grill after a failed poll and a failed second ask', async () => {
      const mock = testServer();
      const page = await open('/voyages/PROJ-097/models', { mock });
      click(buttonNamed(header(page), 'Start follow-up'));
      await flush(page);
      type(field('text'), 'The export drops the last row.');
      await flush(page);
      click(buttonNamed(dialog(), /^Grill me$/));
      await flush(page);
      mock.server.switches.failNext = 503;
      mock.clock.advance(3_000);
      await flush(page);
      mock.server.switches.failNext = 503;
      click(buttonNamed(dialog(), /^Ask again$/));
      await flush(page);
      expect(text(dialog())).toContain('Grill me did not work');
      expect(buttonNamed(dialog(), 'Discard')).toBeTruthy();
      click(buttonNamed(dialog(), 'Cancel'));
      await flush(page);
      expect(hasDialog()).toBe(false);
      expect(
        page.requests.filter(
          (r) => r.method === 'DELETE' && r.path.includes('/follow-up-grills/')
        )
      ).toHaveLength(1);
    });

    it('keeps the grill when stopping the agent fails, so Discard can be tried again', async () => {
      const mock = testServer();
      const page = await open('/voyages/PROJ-097/models', { mock });
      click(buttonNamed(header(page), 'Start follow-up'));
      await flush(page);
      type(field('text'), 'The export drops the last row.');
      await flush(page);
      click(buttonNamed(dialog(), /^Grill me$/));
      await flush(page);
      const deletes = () =>
        page.requests.filter(
          (r) => r.method === 'DELETE' && r.path.includes('/follow-up-grills/')
        ).length;
      mock.server.switches.failNext = 503;
      click(buttonNamed(dialog(), 'Discard'));
      await flush(page);
      expect(deletes()).toBe(1);
      expect(text(dialog())).toContain('Could not stop the agent');
      click(buttonNamed(dialog(), 'Discard'));
      await flush(page);
      expect(deletes()).toBe(2);
      expect(text(dialog())).not.toContain('Could not stop the agent');
      expect(dialog().querySelector('.grill__actions')).toBeNull();
    });

    it('ignores Ask again and a second Add while the grill is being discarded', async () => {
      const mock = testServer();
      const page = await open('/voyages/PROJ-097/models', { mock });
      click(buttonNamed(header(page), 'Start follow-up'));
      await flush(page);
      click(check('Not in Jira'));
      await flush(page);
      type(field('text'), 'The export drops the last row.');
      await flush(page);
      click(buttonNamed(dialog(), /^Grill me$/));
      await flush(page);
      mock.clock.advance(3_000);
      await flush(page);
      click(buttonNamed(dialog(), 'Discard'));
      click(buttonNamed(dialog(), /^Ask again$/));
      await flush(page);
      expect(commands(page).map((c) => c.path)).toEqual([
        '/stories/PROJ-097/follow-up-grills',
      ]);

      click(buttonNamed(dialog(), /^Grill me$/));
      await flush(page);
      mock.clock.advance(3_000);
      await flush(page);
      const radios = dialog().querySelectorAll<HTMLInputElement>(
        'fieldset input[type="radio"]'
      );
      click(radios[1]);
      await flush(page);
      const add = buttonNamed(dialog(), 'Add answers to the brief');
      click(add);
      click(add);
      await flush(page);
      const brief = field('text')?.value ?? '';
      expect(brief.split("Decisions from Ahoy's questions:")).toHaveLength(2);
    });

    it('takes one batch of screenshots at a time and removes one that arrives after the dialog closed', async () => {
      const page = await open('/voyages/PROJ-097/models');
      click(buttonNamed(header(page), 'Start follow-up'));
      await flush(page);
      click(check('Not in Jira'));
      await flush(page);
      const picker =
        dialog().querySelector<HTMLInputElement>('input[type="file"]');
      if (picker === null) throw new Error('no file input');
      const png = new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
      ]);
      const choose = (...names: string[]) => {
        Object.defineProperty(picker, 'files', {
          configurable: true,
          value: names.map(
            (name) => new File([png], name, { type: 'image/png' })
          ),
        });
        picker.dispatchEvent(new Event('change'));
      };
      choose('first.png');
      choose('second.png');
      await flush(page);
      const list = text(dialog().querySelector('.follow-up__shot-list'));
      expect(list).toContain('first.png');
      expect(list).not.toContain('second.png');
      expect(text(dialog())).toContain('Wait for the current screenshot');

      choose('late.png');
      click(buttonNamed(dialog(), 'Cancel'));
      await flush(page);
      expect(hasDialog()).toBe(false);
      const deletes = page.requests.filter(
        (r) => r.method === 'DELETE' && r.path.includes('/follow-up-images/')
      );
      expect(deletes).toHaveLength(2);
    });

    it('discards a grill still asking when the dialog closes', async () => {
      const page = await open('/voyages/PROJ-097/models');
      click(buttonNamed(header(page), 'Start follow-up'));
      await flush(page);
      type(field('text'), 'The export drops the last row.');
      await flush(page);
      click(buttonNamed(dialog(), /^Grill me$/));
      await flush(page);
      click(buttonNamed(dialog(), 'Cancel'));
      await flush(page);
      expect(hasDialog()).toBe(false);
      expect(
        page.requests.filter(
          (r) => r.method === 'DELETE' && r.path.includes('/follow-up-grills/')
        )
      ).toHaveLength(1);
    });

    it('says that the fast path only offers the repositories of the earlier plan', async () => {
      const page = await open('/voyages/PROJ-097/models');
      click(buttonNamed(header(page), 'Start follow-up'));
      await flush(page);
      expect(text(dialog().querySelector('.follow-up__fast-path-hint'))).toBe(
        'Straight to implementation only offers the repositories the earlier plan worked in (api, web). To change another repository, plan again.'
      );
      click(check('Straight to implementation'));
      await flush(page);
      const options = [
        ...(dialog().querySelectorAll(
          'select[formcontrolname="repo"] option'
        ) ?? []),
      ].map((o) => text(o));
      expect(options).toEqual(['Pick a repository', 'api', 'web']);
      expect(text(dialog())).toContain(
        'One repository, from those the earlier plan worked in: api, web.'
      );
    });

    it('creates the Jira issue of the type chosen from the brief, and starts from its key', async () => {
      const page = await open('/voyages/PROJ-097/models');
      click(buttonNamed(header(page), 'Start follow-up'));
      await flush(page);
      click(check('Create in Jira for me'));
      await flush(page);
      const types = [
        ...dialog().querySelectorAll(
          'select[formcontrolname="issueType"] option'
        ),
      ].map((o) => text(o));
      expect(types).toEqual(['Bug', 'Defect', 'Task', 'Story']);
      click(buttonNamed(dialog(), /^Start follow-up/));
      await flush(page);
      expect(text(dialog())).toContain('Give the Jira issue a title.');
      expect(commands(page)).toHaveLength(0);

      type(field('title'), '  Export drops the last row ');
      type(field('text'), 'The export drops the last row.');
      type(field('criteria'), 'Last row is exported');
      await flush(page);
      click(buttonNamed(dialog(), /^Start follow-up/));
      await flush(page);

      const sent = commands(page);
      expect(sent).toHaveLength(1);
      expect(sent[0]?.body).toMatchObject({
        source: { createInJira: { issueType: 'Bug' } },
        title: 'Export drops the last row',
        brief: { criteria: ['Last row is exported'] },
      });
      expect(hasDialog()).toBe(false);
      expect(TestBed.inject(Router).url).toMatch(/\/voyages\/PROJ-\d+(\/|$)/);
      expect(text(header(page))).toContain('Follow-up 1 of PROJ-097');
    });

    it('links an existing Jira issue and refuses a key that is not one', async () => {
      const page = await open('/voyages/PROJ-097/models');
      click(buttonNamed(header(page), 'Start follow-up'));
      await flush(page);
      type(field('jiraKey'), 'PROJ-097-FU1');
      click(buttonNamed(dialog(), /^Start follow-up/));
      await flush(page);
      expect(text(dialog())).toContain('Enter a Jira key like PROJ-123.');
      expect(commands(page)).toHaveLength(0);
    });

    it('offers the open defects linked in Jira and fills the issue in from the one picked', async () => {
      const page = await open('/voyages/PROJ-097/models');
      click(buttonNamed(header(page), 'Start follow-up'));
      await flush(page);
      expect(text(dialog())).toContain('Open defects linked to PROJ-097');
      const picker = dialog().querySelector<HTMLSelectElement>(
        'select[formcontrolname="defect"]'
      );
      if (picker === null) throw new Error('no defect picker');
      picker.value = 'QA-410';
      picker.dispatchEvent(new Event('change'));
      await flush(page);
      expect(field('jiraKey')?.value).toBe('QA-410');
      click(buttonNamed(dialog(), /^Start follow-up/));
      await flush(page);
      expect(commands(page)[0]?.body).toMatchObject({
        source: { jiraKey: 'QA-410' },
      });
    });

    it('shows the lineage on the root once a follow-up exists, and raises the ceiling', async () => {
      const mock = testServer();
      const voyage = mock.server.state.voyages.get('PROJ-097');
      if (voyage === undefined) throw new Error('no PROJ-097');
      voyage.revisionCeiling = 1;
      const page = await open('/voyages/PROJ-097/models', { mock });
      click(buttonNamed(header(page), 'Start follow-up'));
      await flush(page);
      click(check('Not in Jira'));
      await flush(page);
      type(field('text'), 'Missing row.');
      type(field('criteria'), 'Row is there');
      await flush(page);
      click(buttonNamed(dialog(), /^Start follow-up/));
      await flush(page);

      await page.harness.navigateByUrl('/voyages/PROJ-097/models');
      await flush(page);
      const h = text(header(page));
      expect(h).toContain('Revision rounds · follow-ups');
      expect(h).toContain('PROJ-097-FU1');

      click(buttonNamed(header(page), 'Raise revision ceiling'));
      await flush(page);
      type(field('reason'), 'QA found more.');
      click(buttonNamed(dialog(), 'Raise the ceiling'));
      await flush(page);
      const raised = commands(page).at(-1);
      expect(raised?.path).toBe('/stories/PROJ-097/revision-ceiling');
      expect(raised?.body).toMatchObject({
        rounds: 1,
        reason: 'QA found more.',
        confirmSpend: true,
      });
      expect(hasDialog()).toBe(false);
    });
  });

  describe('Knowledge review', () => {
    function knowledgePanel(page: Page): HTMLElement {
      const element =
        page.root.querySelector<HTMLElement>('ah-knowledge-panel');
      if (element === null) throw new Error('no knowledge panel');
      return element;
    }

    it('is offered on a done voyage and a halted one, and absent on one under way', async () => {
      const page = await open('/voyages/PROJ-097/lessons');
      expect(
        page.requests.filter((r) => r.path.endsWith('/knowledge-reviews'))
      ).toHaveLength(1);
      expect(text(knowledgePanel(page))).toContain(
        'business rules and lessons'
      );
      expect(buttonNamed(knowledgePanel(page), 'Ask for lessons')).toBeTruthy();
      TestBed.resetTestingModule();
      const halted = await open('/voyages/PROJ-118/lessons');
      expect(text(knowledgePanel(halted))).toContain('What this halt taught');
      TestBed.resetTestingModule();
      const running = await open('/voyages/PROJ-140/lessons');
      expect(
        running.requests.some((r) => r.path.endsWith('/knowledge-reviews'))
      ).toBe(false);
      expect(
        running.root.querySelector('ah-knowledge-panel .knowledge')
      ).toBeNull();
    });

    it('asks with the spend confirmation, follows it to the end and shows the proposed lessons, rules and patch', async () => {
      const mock = testServer();
      const page = await open('/voyages/PROJ-097/lessons', { mock });
      click(buttonNamed(knowledgePanel(page), 'Ask for lessons'));
      await flush(page);
      const d = dialog();
      expect(text(d.querySelector('.ah-dialog__title'))).toBe(
        'Ask for the rules and lessons of PROJ-097?'
      );
      expect(text(d.querySelector('.ah-cost'))).toContain(
        "This may spend AIU, up to the server's knowledge cap"
      );
      click(buttonNamed(d, 'Review'));
      await flush(page);
      expect(commands(page).map((r) => [r.path, r.body])).toEqual([
        ['/stories/PROJ-097/knowledge-reviews', { confirmSpend: true }],
      ]);
      expect(hasDialog()).toBe(false);
      expect(text(knowledgePanel(page))).toContain('Waiting for a run slot');
      expect(buttonNamed(knowledgePanel(page), 'Cancel review')).toBeTruthy();
      mock.clock.advance(1_000);
      mock.clock.advance(5_000);
      await flush(page);
      const panel = knowledgePanel(page);
      expect(text(panel)).toContain('Reviewed');
      expect(panel.querySelector('ah-markdown')).not.toBeNull();
      expect(
        [...panel.querySelectorAll('.knowledge__file summary')].map((e) =>
          text(e)
        )
      ).toEqual([
        'Proposed lessons (knowledge/lessons.md)',
        'Proposed rules (knowledge/business-context.md)',
        'Patch for the content repository',
      ]);
      expect(text(panel.querySelector('.knowledge__file pre'))).toContain(
        'Simulated lesson'
      );
      expect(buttonNamed(panel, 'Review again')).toBeTruthy();
    });

    it('asks a halted voyage for its lessons only, and cancels one in progress with a required reason', async () => {
      const page = await open('/voyages/PROJ-118/lessons');
      click(buttonNamed(knowledgePanel(page), 'Ask for lessons'));
      await flush(page);
      expect(text(dialog().querySelector('.ah-dialog__title'))).toBe(
        'Ask for the lessons of PROJ-118?'
      );
      type(dialog().querySelector('textarea'), '  Why did it halt twice?  ');
      type(dialog().querySelector('input'), '2.5');
      await flush(page);
      click(buttonNamed(dialog(), 'Review · up to 2.5 AIU'));
      await flush(page);
      expect(commands(page)[0]?.body).toEqual({
        confirmSpend: true,
        notes: 'Why did it halt twice?',
        budgetNanoAiu: 2_500_000_000,
      });
      click(buttonNamed(knowledgePanel(page), 'Cancel review'));
      await flush(page);
      click(buttonNamed(dialog(), 'Cancel review'));
      await flush(page);
      expect(text(dialog())).toContain('A reason is required.');
      type(dialog().querySelector('textarea'), 'Not needed.');
      click(buttonNamed(dialog(), 'Cancel review'));
      await flush(page);
      expect(commands(page)[1]).toMatchObject({
        path: '/stories/PROJ-118/knowledge-reviews/cancel',
        body: { reason: 'Not needed.' },
      });
      expect(text(knowledgePanel(page))).toContain('Cancelled');
    });
  });
});

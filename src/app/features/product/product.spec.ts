import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FedevAuthService } from '@acme-fedev/auth';
import { afterEach, describe, expect, it } from 'vitest';
import {
  mockBackendInterceptor,
  provideMockBackend,
} from '@core/mock/mock-backend';
import { AppConfigStore, DEFAULT_APP_CONFIG } from '@core/config/app-config';
import { CLOCK, type Clock } from '@core/realtime/clock';
import { CONVERSATION_POLL_MS, WARM_POLL_MS } from '@domain/conversations';
import type { ManualClock } from '@testing/mock-backend/clock';
import {
  MOCK_START_MS,
  MOCK_STEP_MS,
  MOCK_WARM_MS,
} from '@testing/mock-backend/conversations';
import type { MockRequest, MockResponse } from '@testing/mock-backend/http';
import type { MockAhoyServer } from '@testing/mock-backend/server';
import { call, settle, testServer } from '@testing/mock-backend/spec-helpers';
import { PRODUCT_ROUTES } from './product.routes';

/** The data layer's `Clock` over the mock's manual clock, so both move together. */
function asClock(manual: ManualClock): Clock {
  return {
    now: () => new Date(manual.now()),
    schedule: (ms, callback) => ({ cancel: manual.schedule(ms, callback) }),
  };
}

interface Page {
  readonly server: MockAhoyServer;
  readonly clock: ManualClock;
  readonly harness: RouterTestingHarness;
  readonly root: HTMLElement;
  readonly requests: MockRequest[];
}

function record(server: MockAhoyServer): MockRequest[] {
  const seen: MockRequest[] = [];
  const handle = server.handle.bind(server);
  server.handle = (request: MockRequest): MockResponse => {
    seen.push(request);
    return handle(request);
  };
  return seen;
}

async function flush(page: { harness: RouterTestingHarness }): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await settle();
    page.harness.detectChanges();
    await page.harness.fixture.whenStable();
  }
}

/** Moves the mock's clock (and so the pretend agent and the page's polling) on by `ms`, `step` at a time. */
async function wait(
  page: Page,
  ms: number,
  step = CONVERSATION_POLL_MS
): Promise<void> {
  for (let left = ms; left > 0; left -= step) {
    page.clock.advance(Math.min(step, left));
    await flush(page);
  }
}

/** The Product routes on the seeded mock, opened at `url`, as dev@example.com. */
async function open(
  url: string,
  prepare: (server: MockAhoyServer) => void = () => undefined
): Promise<Page> {
  const { server, clock } = testServer();
  prepare(server);
  const requests = record(server);
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [{ path: 'product', children: PRODUCT_ROUTES }],
        withComponentInputBinding()
      ),
      provideHttpClient(withInterceptors([mockBackendInterceptor])),
      provideMockBackend(server),
      { provide: CLOCK, useValue: asClock(clock) },
      {
        provide: FedevAuthService,
        useValue: { userProfile: signal(null), currentUser: signal(null) },
      },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  const page = {
    server,
    clock,
    harness,
    requests,
    root: harness.fixture.nativeElement as HTMLElement,
  };
  await flush(page);
  return page;
}

function text(element: Element | null | undefined): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function buttonNamed(
  container: Element,
  label: string | RegExp
): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find((b) =>
    typeof label === 'string' ? text(b) === label : label.test(text(b))
  );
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

function dialog(): HTMLElement {
  const element = document.querySelector<HTMLElement>(
    '.cdk-overlay-container .ah-dialog'
  );
  if (element === null) throw new Error('no dialog open');
  return element;
}

const ME = 'dev@example.com';

/** Starts a conversation as the person would through the API, with what it pins, and answers its id. */
function started(
  server: MockAhoyServer,
  recipe: string | null,
  items: readonly { kind: string; ref: string }[] = []
): string {
  const created = call(
    server,
    'POST',
    '/conversations',
    { title: 'Late fees', recipe },
    { 'x-ahoy-actor': ME }
  ).body as { id: string };
  if (items.length > 0)
    call(
      server,
      'PUT',
      `/conversations/${created.id}/context`,
      { items },
      { 'x-ahoy-actor': ME }
    );
  return created.id;
}

const composer = (root: HTMLElement) =>
  root.querySelector<HTMLFormElement>('form.composer');

afterEach(() => {
  document.querySelector('.cdk-overlay-container')?.replaceChildren();
});

describe('Product on the mock backend', () => {
  it('lists the recipes, one’s own conversations and the team’s shared ones, and introduces the page', async () => {
    const page = await open('/product');
    expect(text(page.root.querySelector('h1'))).toBe('Product');
    const groups = [...page.root.querySelectorAll('aside h3')].map(text);
    expect(groups).toEqual([
      'Recipes',
      'My conversations',
      'Shared with the team',
    ]);
    expect(
      [...page.root.querySelectorAll('aside button.recipe .title')].map(text)
    ).toEqual([
      'Split an epic into stories',
      'Is this story ready?',
      'How does it work today?',
    ]);
    expect(text(page.root.querySelector('aside'))).toContain(
      'None yet. Start one above'
    );
    const line = page.root.querySelector('a.line');
    expect(text(line?.querySelector('.title'))).toBe(
      'How does dunning work today?'
    );
    expect(text(line?.querySelector('.ah-hint'))).toBe(
      'CONV-1 · 1 question · Sam Example'
    );
    expect(text(page.root.querySelector('ah-empty-state'))).toContain(
      'Start a conversation'
    );
  });

  it('starts a conversation from a recipe, opens it, and offers the recipe’s first question', async () => {
    const page = await open('/product');
    buttonNamed(page.root, /^Split an epic into stories/).click();
    await flush(page);
    const title = dialog().querySelector<HTMLInputElement>('input')!;
    expect(title.value).toBe('Split an epic');
    type(title, 'Late fees epic');
    buttonNamed(dialog(), 'Start').click();
    await flush(page);
    await flush(page);

    const created = page.requests.find(
      (r) => r.method === 'POST' && r.path === '/conversations'
    );
    expect(created?.body).toEqual({
      title: 'Late fees epic',
      recipe: 'split-epic',
    });
    expect(text(page.root.querySelector('#conversation-title'))).toBe(
      'Late fees epic'
    );
    expect(text(page.root.querySelector('.title-row'))).toContain(
      'Split an epic into stories'
    );
    expect(composer(page.root)!.querySelector('textarea')!.value).toMatch(
      /^Split the pinned epic into stories/
    );
    expect(text(page.root.querySelector('aside.side'))).toContain(
      'No session yet. The first question starts one.'
    );
    expect(
      text(page.root.querySelector('nav[aria-label="Conversations"]'))
    ).toContain('Late fees epic');
  });

  it('pins a Jira key and a meeting topic found by a search, refuses a bad key early, and unpins', async () => {
    let id = '';
    const page = await open('/product', (server) => {
      id = started(server, null);
    });
    await page.harness.navigateByUrl(`/product/${id}`);
    await flush(page);
    expect(text(page.root.querySelector('.reads'))).toContain('Nothing pinned');

    buttonNamed(page.root, '+ Add context').click();
    await flush(page);
    type(dialog().querySelector<HTMLInputElement>('input'), 'proj 1');
    buttonNamed(dialog(), 'Pin').click();
    await flush(page);
    expect(text(dialog())).toContain('A Jira key, such as PROJ-123.');
    expect(page.requests.some((r) => r.path.endsWith('/context'))).toBe(false);
    type(dialog().querySelector<HTMLInputElement>('input'), 'proj-120');
    buttonNamed(dialog(), 'Pin').click();
    await flush(page);
    expect(
      page.requests.find((r) => r.path.endsWith('/context'))?.body
    ).toEqual({ items: [{ kind: 'jira', ref: 'PROJ-120' }] });

    buttonNamed(page.root, '+ Add context').click();
    await flush(page);
    const kind = dialog().querySelector<HTMLSelectElement>('select')!;
    kind.value = 'meeting_topic';
    kind.dispatchEvent(new Event('change'));
    await flush(page);
    type(dialog().querySelector<HTMLInputElement>('input'), 'late fee');
    await flush(page);
    const radio =
      dialog().querySelector<HTMLInputElement>('input[type=radio]')!;
    expect(text(radio.closest('label'))).toContain(
      'Late fees for enterprise accounts'
    );
    radio.click();
    buttonNamed(dialog(), 'Pin').click();
    await flush(page);
    const chips = () =>
      [...page.root.querySelectorAll('.reads .pin .text')].map(text);
    expect(chips()).toEqual(['PROJ-120', 'Late fees for enterprise accounts']);

    page.root
      .querySelector<HTMLButtonElement>('button[aria-label="Unpin PROJ-120"]')!
      .click();
    await flush(page);
    expect(chips()).toEqual(['Late fees for enterprise accounts']);
  });

  it('asks, confirming the spend, streams the answer with what the agent reads, then shows its proposals and questions, and follows the warm session until it ends', async () => {
    let id = '';
    const page = await open('/product', (server) => {
      id = started(server, 'split-epic', [
        { kind: 'jira', ref: 'PROJ-120' },
        { kind: 'repository', ref: 'web' },
      ]);
    });
    await page.harness.navigateByUrl(`/product/${id}`);
    await flush(page);
    expect(text(composer(page.root))).toContain(
      'Sending starts a session that spends AIU, at most the default cap.'
    );
    type(composer(page.root)!.querySelector('input'), '2');
    await flush(page);
    expect(text(composer(page.root))).toContain('at most 2.0 AIU');
    buttonNamed(composer(page.root)!, 'Send').click();
    await flush(page);

    const asked = page.requests.find((r) => r.path.endsWith('/turns'));
    expect(asked?.body).toEqual({
      question:
        'Split the pinned epic into stories, in the order they should be delivered.',
      confirmSpend: true,
      budgetNanoAiu: 2_000_000_000,
    });
    expect(text(page.root.querySelector('article.turn'))).toContain(
      'Waiting for a session'
    );
    expect(buttonNamed(composer(page.root)!, 'Send').disabled).toBe(true);
    // The answer comes on the conversation's stream: the page does not read the conversation again meanwhile.
    expect(
      page.requests.filter((r) => r.path === `/conversations/${id}/stream`)
    ).toHaveLength(1);
    const reads = () =>
      page.requests.filter(
        (r) => r.method === 'GET' && r.path === `/conversations/${id}`
      ).length;
    const readsBefore = reads();

    await wait(page, MOCK_START_MS + MOCK_STEP_MS * 7);
    const turn = () => page.root.querySelector('article.turn')!;
    expect(text(turn())).toContain('Answering');
    expect([...turn().querySelectorAll('.activity li')].map(text)).toContain(
      'view specs/CONV-2/conversation-request.md'
    );
    expect(text(turn().querySelector('ah-markdown'))).not.toBe('');

    await wait(page, MOCK_STEP_MS * 20);
    expect(text(turn())).toContain('Answered');
    expect(
      [...turn().querySelectorAll('ah-proposal-card h3')].map(text)
    ).toEqual([
      'Charge late fees on overdue enterprise invoices',
      'Show the late fee on the invoice PDF',
      'Waivers for late fees',
    ]);
    expect(text(turn().querySelector('ah-proposal-card'))).toContain(
      'Needs a backend change'
    );
    // The owner turns proposals into work: Create in Jira for a story, Add to a meeting for any.
    expect(
      [...turn().querySelectorAll('ah-proposal-card button')].map(text)
    ).toEqual([
      'Create in Jira',
      'Add to a meeting',
      'Create in Jira',
      'Add to a meeting',
      'Add to a meeting',
    ]);
    expect(text(turn().querySelector('.ask'))).toContain(
      'Q1 · Should the fee show on invoices already sent?'
    );
    expect(text(page.root.querySelector('aside.side dl dd'))).toMatch(
      /^\d+\.\d AIU$/
    );
    expect(text(page.root.querySelector('aside.side'))).toContain('Warm:');
    expect(text(composer(page.root))).toContain('The session is warm');
    // A warm session keeps the cap it started with: no cap is asked for, and what it spent of it is shown.
    expect(composer(page.root)!.querySelector('input')).toBeNull();
    expect(text(composer(page.root))).toMatch(
      /within its cap \(\d+\.\d of 2\.0 AIU spent\)/
    );

    // The stream stays open while the session is warm, so the page sees it end and stops saying "warm".
    await wait(page, MOCK_WARM_MS + WARM_POLL_MS, WARM_POLL_MS);
    expect(text(page.root.querySelector('aside.side'))).toContain(
      'No session running'
    );
    expect(text(composer(page.root))).toContain(
      'Sending starts a session that spends AIU'
    );
    expect(composer(page.root)!.querySelector('input')).not.toBeNull();
    expect(page.server.conversationDesk.dropStreams()).toBe(0);
    await wait(page, CONVERSATION_POLL_MS * 5);
    expect(reads()).toBe(readsBefore);
    expect(
      page.requests.filter((r) => r.path === `/conversations/${id}/stream`)
    ).toHaveLength(1);
  });

  it('keeps the reads on one line with the rest under "+N more", and lists the questions to jump to', async () => {
    let id = '';
    const page = await open('/product', (server) => {
      id = started(server, 'split-epic', [
        { kind: 'jira', ref: 'PROJ-120' },
        { kind: 'jira', ref: 'PROJ-121' },
        { kind: 'jira', ref: 'PROJ-122' },
        { kind: 'jira', ref: 'PROJ-123' },
      ]);
    });
    await page.harness.navigateByUrl(`/product/${id}`);
    await flush(page);
    const line = page.root.querySelector<HTMLElement>('.reads.line')!;
    expect(line.querySelectorAll('.pin')).toHaveLength(3);
    const more = buttonNamed(line, /^\+\d+ more$/);
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(page.root.querySelector('#reads-more')!.hasAttribute('hidden')).toBe(
      true
    );
    more.click();
    await flush(page);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(text(more)).toBe('Show less');
    expect(page.root.querySelector('#reads-more')!.hasAttribute('hidden')).toBe(
      false
    );
    expect(
      page.root.querySelectorAll('#reads-more .reads .pin').length
    ).toBeGreaterThan(0);

    expect(page.root.querySelector('.questions')).toBeNull();
    buttonNamed(composer(page.root)!, 'Send').click();
    await flush(page);
    const question =
      page.root.querySelector<HTMLButtonElement>('.questions button')!;
    expect(question.getAttribute('aria-current')).toBe('true');
    question.click();
    await flush(page);
    expect(document.activeElement?.id).toBe('turn-1');
    expect(page.root.querySelector('.msgs')!.getAttribute('role')).toBe('log');
  });

  it('offers "Go to latest" when the reader is above the end, says when an answer came meanwhile, and goes back to the question box', async () => {
    let id = '';
    const page = await open('/product', (server) => {
      id = started(server, 'split-epic', [{ kind: 'jira', ref: 'PROJ-120' }]);
    });
    await page.harness.navigateByUrl(`/product/${id}`);
    await flush(page);
    const msgs = page.root.querySelector<HTMLElement>('.msgs')!;
    expect(page.root.querySelector('.latest')).toBeNull();
    buttonNamed(composer(page.root)!, 'Send').click();
    await flush(page);

    Object.defineProperty(msgs, 'scrollHeight', { value: 1000 });
    Object.defineProperty(msgs, 'clientHeight', { value: 300 });
    msgs.scrollTop = 0;
    msgs.dispatchEvent(new Event('scroll'));
    await flush(page);
    expect(text(page.root.querySelector('.latest'))).toBe('Go to latest ↓');
    expect(msgs.scrollTop).toBe(0);

    await wait(page, MOCK_START_MS + MOCK_STEP_MS * 7);
    expect(text(page.root.querySelector('.latest'))).toBe(
      'New answer · Go to latest ↓'
    );
    expect(msgs.scrollTop).toBe(0);

    page.root.querySelector<HTMLButtonElement>('.latest')!.click();
    expect(msgs.scrollTop).toBe(1000);
    expect(document.activeElement).toBe(
      composer(page.root)!.querySelector('textarea')
    );
    msgs.dispatchEvent(new Event('scroll'));
    await flush(page);
    expect(page.root.querySelector('.latest')).toBeNull();
  });

  it('turns proposals into work: a story into a Jira issue in the pinned issue’s project, a topic into a meeting topic, once each', async () => {
    let id = '';
    const page = await open('/product', (server) => {
      id = started(server, 'split-epic', [{ kind: 'jira', ref: 'PROJ-120' }]);
    });
    await page.harness.navigateByUrl(`/product/${id}`);
    await flush(page);
    buttonNamed(composer(page.root)!, 'Send').click();
    await flush(page);
    await wait(page, MOCK_START_MS + MOCK_STEP_MS * 30);
    const cards = () => [...page.root.querySelectorAll('ah-proposal-card')];
    expect(cards()).toHaveLength(3);

    buttonNamed(cards()[0]!, 'Create in Jira').click();
    await flush(page);
    const project = cards()[0]!.querySelector('input')!;
    expect(project.value).toBe('PROJ');
    type(project, 'pro j');
    await flush(page);
    expect(buttonNamed(cards()[0]!, 'Create story').disabled).toBe(true);
    type(project, 'fin');
    await flush(page);
    buttonNamed(cards()[0]!, 'Create story').click();
    await flush(page);
    expect(
      page.requests.find((r) => r.path.endsWith('/create-issue'))?.body
    ).toEqual({ projectKey: 'FIN' });
    expect(text(cards()[0])).toContain('Created in Jira as FIN-41 by');
    expect(
      cards()[0]!.querySelector<HTMLAnchorElement>('a')!.getAttribute('href')
    ).toBe('https://jira.example.com/browse/FIN-41');
    expect([...cards()[0]!.querySelectorAll('button')].map(text)).toEqual([
      'Show details',
    ]);

    buttonNamed(cards()[2]!, 'Add to a meeting').click();
    await flush(page);
    const meeting = cards()[2]!.querySelector('select')!;
    expect(meeting.options.length).toBeGreaterThan(0);
    expect([...meeting.options].map(text).join(' | ')).toContain('running');
    buttonNamed(cards()[2]!, 'Add topic').click();
    await flush(page);
    const added = page.requests.find((r) => r.path.endsWith('/meeting-topic'));
    expect(added?.body).toEqual({ meetingId: meeting.options[0]!.value });
    expect(text(cards()[2])).toContain('Added to the meeting');
    const topics = page.server.meetingDesk
      .get(meeting.options[0]!.value)
      .topics.map((t) => t.title);
    expect(topics).toContain('Waivers for late fees');
  });

  it('applies a Jira change the agent proposed after a confirmation, once, and says what was done', async () => {
    let id = '';
    const page = await open('/product', (server) => {
      id = started(server, null, [{ kind: 'jira', ref: 'PROJ-120' }]);
    });
    await page.harness.navigateByUrl(`/product/${id}`);
    await flush(page);
    type(
      composer(page.root)!.querySelector('textarea'),
      'Should these go in an epic?'
    );
    await flush(page);
    buttonNamed(composer(page.root)!, 'Send').click();
    await flush(page);
    await wait(page, MOCK_START_MS + MOCK_STEP_MS * 30);
    const cards = () => [...page.root.querySelectorAll('ah-proposal-card')];
    expect(cards().map((c) => text(c.querySelector('h3')))).toEqual([
      'New epic in PROJ: Late fees for enterprise accounts',
      'Change PROJ-120',
    ]);
    expect([...cards()[0]!.querySelectorAll('.keys li')].map(text)).toEqual([
      'PROJ-120',
    ]);
    expect(text(cards()[1])).toContain('late-fees');
    expect([...cards()[0]!.querySelectorAll('button')].map(text)).toEqual([
      'Apply in Jira',
    ]);

    buttonNamed(cards()[0]!, 'Apply in Jira').click();
    await flush(page);
    expect(text(cards()[0])).toContain('Ahoy makes this change in Jira now');
    buttonNamed(cards()[0]!, 'Cancel').click();
    await flush(page);
    expect(page.requests.some((r) => r.path.endsWith('/apply'))).toBe(false);

    buttonNamed(cards()[0]!, 'Apply in Jira').click();
    await flush(page);
    buttonNamed(cards()[0]!, 'Apply change').click();
    await flush(page);
    expect(
      page.requests.filter(
        (r) => r.method === 'POST' && r.path.endsWith('/apply')
      )
    ).toHaveLength(1);
    expect(text(cards()[0])).toMatch(
      /^.*Applied in Jira: Created epic PROJ-\d+ with PROJ-120\. Open PROJ-\d+ by /
    );
    expect([...cards()[0]!.querySelectorAll('button')].map(text)).toEqual([
      'Show details',
    ]);
    expect(
      cards()[0]!.querySelector<HTMLAnchorElement>('a')!.getAttribute('href')
    ).toMatch(/^https:\/\/jira\.example\.com\/browse\/PROJ-\d+$/);
  });

  /** Opens a conversation on PROJ-120 and asks for an epic: the agent proposes a new epic and a label (two Jira changes). */
  async function epicProposals(): Promise<Page> {
    let id = '';
    const page = await open('/product', (server) => {
      id = started(server, null, [{ kind: 'jira', ref: 'PROJ-120' }]);
    });
    await page.harness.navigateByUrl(`/product/${id}`);
    await flush(page);
    type(
      composer(page.root)!.querySelector('textarea'),
      'Should these go in an epic?'
    );
    await flush(page);
    buttonNamed(composer(page.root)!, 'Send').click();
    await flush(page);
    await wait(page, MOCK_START_MS + MOCK_STEP_MS * 30);
    return page;
  }

  async function apply(page: Page, card: Element): Promise<void> {
    buttonNamed(card, 'Apply in Jira').click();
    await flush(page);
    buttonNamed(card, 'Apply change').click();
    await flush(page);
  }

  it('tells a done proposal from a pending one, folds it to its outcome and counts and filters the proposals', async () => {
    const page = await epicProposals();
    const cards = () => [...page.root.querySelectorAll('ah-proposal-card')];
    const state = (card: Element | undefined) =>
      text(card?.querySelector('.state'));
    const summary = () =>
      text(page.root.querySelector('ah-proposal-list .count'));
    expect(cards().map(state)).toEqual(['Pending', 'Pending']);
    expect(summary()).toBe('2 proposals · 2 pending');
    expect(page.root.querySelector('[aria-label="Show proposals"]')).toBeNull();

    await apply(page, cards()[0]!);
    expect(cards().map(state)).toEqual(['Applied', 'Pending']);
    expect(cards()[0]!.querySelector('article')!.classList).toContain('done');
    const details = cards()[0]!.querySelector<HTMLElement>('.details')!;
    expect(details.hidden).toBe(true);
    expect(cards()[1]!.querySelector<HTMLElement>('.details')!.hidden).toBe(
      false
    );
    const toggle = buttonNamed(cards()[0]!, 'Show details');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe(details.id);
    toggle.click();
    await flush(page);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(text(toggle)).toBe('Hide details');
    expect(details.hidden).toBe(false);
    expect(text(details)).toContain('PROJ-120');

    expect(summary()).toBe('2 proposals · 1 done · 1 pending');
    const filters = page.root.querySelector('[aria-label="Show proposals"]')!;
    expect(buttonNamed(filters, 'All 2').getAttribute('aria-pressed')).toBe(
      'true'
    );
    buttonNamed(filters, 'Pending 1').click();
    await flush(page);
    expect(buttonNamed(filters, 'Pending 1').getAttribute('aria-pressed')).toBe(
      'true'
    );
    expect(cards().map((c) => text(c.querySelector('.n')))).toEqual(['2']);

    await apply(page, cards()[0]!);
    expect(cards()).toHaveLength(0);
    expect(text(page.root.querySelector('ah-proposal-list .none'))).toBe(
      'Nothing pending: every proposal is done.'
    );
    buttonNamed(filters, 'All 2').click();
    await flush(page);
    expect(cards().map(state)).toEqual(['Applied', 'Applied']);
  });

  it('lays the issue keys out as chips that link to Jira when its address is known', async () => {
    const page = await epicProposals();
    const chips = () => [
      ...page.root.querySelectorAll<HTMLElement>('ah-proposal-card .keys .key'),
    ];
    expect(chips().map((c) => c.tagName)).toEqual(['SPAN', 'SPAN']);

    TestBed.inject(AppConfigStore).set({
      ...DEFAULT_APP_CONFIG,
      jiraBaseUrl: 'https://jira.example.com',
    });
    await flush(page);
    const link = chips()[0] as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe(
      'https://jira.example.com/browse/PROJ-120'
    );
    expect(link.getAttribute('aria-label')).toBe(
      'PROJ-120 in Jira (opens in a new tab)'
    );
    expect(link.target).toBe('_blank');
  });

  it('marks the proposal whose change failed, says why, and lets it be applied again', async () => {
    const page = await epicProposals();
    const card = () => page.root.querySelectorAll('ah-proposal-card')[0]!;
    buttonNamed(card(), 'Apply in Jira').click();
    await flush(page);
    page.server.switches.failNext = 503;
    buttonNamed(card(), 'Apply change').click();
    await flush(page);
    expect(text(card().querySelector('.state'))).toBe('Failed');
    expect(card().querySelector('article')!.classList).toContain('failed');
    expect(text(card().querySelector('.failure'))).toMatch(/^Not applied\. \S/);
    expect(
      text(
        page.root
          .querySelectorAll('ah-proposal-card')[1]!
          .querySelector('.state')
      )
    ).toBe('Pending');

    buttonNamed(card(), 'Apply change').click();
    await flush(page);
    expect(text(card().querySelector('.state'))).toBe('Applied');
    expect(card().querySelector('.failure')).toBeNull();
  });

  it('reads the conversation every second once its stream breaks, less often while the session is warm, and stops when it ends', async () => {
    let id = '';
    const page = await open('/product', (server) => {
      id = started(server, null, [{ kind: 'jira', ref: 'PROJ-120' }]);
    });
    await page.harness.navigateByUrl(`/product/${id}`);
    await flush(page);
    type(composer(page.root)!.querySelector('textarea'), 'Is it ready?');
    await flush(page);
    buttonNamed(composer(page.root)!, 'Send').click();
    await flush(page);
    const reads = () =>
      page.requests.filter(
        (r) => r.method === 'GET' && r.path === `/conversations/${id}`
      ).length;
    const readsBefore = reads();

    expect(page.server.dropStreams()).toBe(1);
    await flush(page);
    expect(reads()).toBe(readsBefore + 1);
    await wait(page, CONVERSATION_POLL_MS * 3);
    expect(reads()).toBe(readsBefore + 4);

    await wait(page, MOCK_START_MS + MOCK_STEP_MS * 30, 5_000);
    const turn = page.root.querySelector('article.turn')!;
    expect(text(turn)).toContain('Answered');
    const answered = reads();
    await wait(page, WARM_POLL_MS * 2, 5_000);
    expect(reads()).toBe(answered + 2);

    await wait(page, MOCK_WARM_MS, WARM_POLL_MS);
    expect(text(page.root.querySelector('aside.side'))).toContain(
      'No session running'
    );
    const ended = reads();
    await wait(page, WARM_POLL_MS * 4, WARM_POLL_MS);
    expect(reads()).toBe(ended);
    expect(
      page.requests.filter((r) => r.path === `/conversations/${id}/stream`)
    ).toHaveLength(1);
  });

  it('stops following a conversation deleted while it is open, and says it is gone', async () => {
    let id = '';
    const page = await open('/product', (server) => {
      id = started(server, null, [{ kind: 'jira', ref: 'PROJ-120' }]);
    });
    await page.harness.navigateByUrl(`/product/${id}`);
    await flush(page);
    type(composer(page.root)!.querySelector('textarea'), 'Is it ready?');
    await flush(page);
    buttonNamed(composer(page.root)!, 'Send').click();
    await flush(page);
    const reads = () =>
      page.requests.filter(
        (r) => r.method === 'GET' && r.path === `/conversations/${id}`
      ).length;
    const readsBefore = reads();

    call(page.server, 'DELETE', `/conversations/${id}`, undefined, {
      'x-ahoy-actor': ME,
    });
    await wait(page, CONVERSATION_POLL_MS * 2);
    expect(reads()).toBe(readsBefore + 1);
    await wait(page, CONVERSATION_POLL_MS * 10);
    expect(reads()).toBe(readsBefore + 1);
    expect(page.server.conversationDesk.dropStreams()).toBe(0);
  });

  it('cancels the question being answered', async () => {
    let id = '';
    const page = await open('/product', (server) => {
      id = started(server, null, [{ kind: 'jira', ref: 'PROJ-120' }]);
    });
    await page.harness.navigateByUrl(`/product/${id}`);
    await flush(page);
    type(composer(page.root)!.querySelector('textarea'), 'Is it ready?');
    await flush(page);
    buttonNamed(composer(page.root)!, 'Send').click();
    await flush(page);
    buttonNamed(page.root, 'Cancel question').click();
    await flush(page);
    expect(
      page.requests.some(
        (r) => r.method === 'POST' && r.path.endsWith('/cancel')
      )
    ).toBe(true);
    expect(text(page.root.querySelector('article.turn'))).toContain(
      `cancelled by ${ME}`
    );
  });

  it('pins what is pasted in the quick box, Enter taking the first way offered, and says why it cannot', async () => {
    let id = '';
    const page = await open('/product', (server) => {
      id = started(server, null);
    });
    await page.harness.navigateByUrl(`/product/${id}`);
    await flush(page);
    const quick = () =>
      page.root.querySelector<HTMLInputElement>(
        'input[aria-label="Pin quickly"]'
      )!;
    const options = () =>
      [...page.root.querySelectorAll('.quick-options button')].map(text);
    const hint = () => text(page.root.querySelector('.quick [role=status]'));

    type(quick(), 'proj-456');
    await flush(page);
    expect(options()).toEqual([
      'Jira issue or epic · PROJ-456Enter',
      'Defect · PROJ-456',
      'Repository · proj-456',
    ]);
    quick().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await flush(page);
    expect(
      page.requests.find((r) => r.path.endsWith('/context'))?.body
    ).toEqual({ items: [{ kind: 'jira', ref: 'PROJ-456' }] });
    expect(quick().value).toBe('');

    type(quick(), 'PROJ-456');
    await flush(page);
    quick().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await flush(page);
    expect(hint()).toBe('It is pinned already.');
    expect(
      page.requests.filter((r) => r.path.endsWith('/context'))
    ).toHaveLength(1);

    type(quick(), 'not a ref!');
    await flush(page);
    expect(options()).toEqual([]);
    expect(hint()).toContain('Not a Jira key, Figma link or repository name.');

    type(quick(), 'https://www.figma.com/design/AbC123/Billing-Invoices');
    await flush(page);
    buttonNamed(page.root, /^Figma link · Billing Invoices/).click();
    await flush(page);
    expect(
      [...page.root.querySelectorAll('.reads .pin .text')].map(text)
    ).toEqual(['PROJ-456', 'Billing Invoices']);
  });

  it('turns the Jira look-up off for the conversation, ending the warm session, and offers no look-up that is not set up', async () => {
    let id = '';
    const page = await open('/product', (server) => {
      id = started(server, null, [{ kind: 'jira', ref: 'PROJ-120' }]);
    });
    await page.harness.navigateByUrl(`/product/${id}`);
    await flush(page);
    const row = () =>
      page.root.querySelector<HTMLElement>(
        '[aria-labelledby="look-up-label"]'
      )!;
    const chip = (name: string) => buttonNamed(row(), new RegExp(`${name}$`));
    expect(chip('Jira').getAttribute('aria-pressed')).toBe('true');
    expect(text(chip('Jira'))).toBe('✓ Jira');
    expect(chip('Confluence').getAttribute('aria-pressed')).toBe('false');
    expect(chip('Confluence').getAttribute('aria-disabled')).toBe('true');
    expect(text(row())).toContain(
      'The agent searches Jira beyond what is pinned. Turn it off to keep it to the pins. Confluence is not set up.'
    );
    chip('Confluence').click();
    await flush(page);
    expect(page.requests.some((r) => r.method === 'PATCH')).toBe(false);

    type(composer(page.root)!.querySelector('textarea'), 'What links to it?');
    await flush(page);
    buttonNamed(composer(page.root)!, 'Send').click();
    await flush(page);
    // While a question is open the look-ups stay as they are.
    expect(chip('Jira').getAttribute('aria-disabled')).toBe('true');
    await wait(page, MOCK_START_MS + MOCK_STEP_MS * 30);
    expect(text(composer(page.root))).toContain('The session is warm');
    expect(text(row())).toContain('Changing it ends the warm session');

    chip('Jira').click();
    await flush(page);
    expect(page.requests.find((r) => r.method === 'PATCH')?.body).toEqual({
      lookUp: { jira: false },
    });
    expect(chip('Jira').getAttribute('aria-pressed')).toBe('false');
    expect(text(row())).toContain(
      'Jira is off for this conversation: the agent reads only the pinned items.'
    );
    expect(text(composer(page.root))).toContain(
      'Sending starts a session that spends AIU'
    );
  });

  it('lets a question cap its session up to the most the API allows, and says that most when the cap is above it', async () => {
    let id = '';
    const page = await open('/product', (server) => {
      server.setConversationBudgetCap(50_000_000_000);
      id = started(server, null);
    });
    await page.harness.navigateByUrl(`/product/${id}`);
    await flush(page);
    const cap = () =>
      [...composer(page.root)!.querySelectorAll('label.cap')]
        .map((l) => l.querySelector('input'))
        .find((i) => i !== null)!;
    type(cap(), '60');
    await flush(page);
    expect(text(composer(page.root))).toContain('The cap is at most 50 AIU.');
    type(cap(), '50');
    await flush(page);
    expect(text(composer(page.root))).not.toContain('The cap is at most');
    expect(text(composer(page.root))).toContain(
      'Sending starts a session that spends AIU, at most 50.0 AIU.'
    );
  });

  it('picks a model and effort for the conversation, applied with the next question in a new session', async () => {
    let id = '';
    const page = await open('/product', (server) => {
      id = started(server, null, [{ kind: 'jira', ref: 'PROJ-120' }]);
    });
    await page.harness.navigateByUrl(`/product/${id}`);
    await flush(page);
    const form = () => composer(page.root)!;
    const select = (name: string) =>
      [...form().querySelectorAll('label.pick')]
        .find((l) => text(l).startsWith(name))!
        .querySelector('select')!;
    const pick = async (name: string, value: string) => {
      const field = select(name);
      field.value = value;
      field.dispatchEvent(new Event('change'));
      await flush(page);
    };
    expect(select('Model').selectedOptions[0]?.textContent?.trim()).toBe(
      'Claude Sonnet 5 (team default)'
    );
    expect(
      [...select('Model').options].map((o) => o.textContent?.trim())
    ).toEqual([
      'Claude Sonnet 5 (team default)',
      'Claude Haiku 4.5',
      'Claude Sonnet 5',
      'GPT-5.6 Terra',
    ]);

    type(form().querySelector('textarea'), 'What links to it?');
    await flush(page);
    buttonNamed(form(), 'Send').click();
    await flush(page);
    expect(select('Model').disabled).toBe(true);
    await wait(page, MOCK_START_MS + MOCK_STEP_MS * 30);
    expect(text(form())).toContain('The session is warm');

    await pick('Model', 'gpt-5.6-terra');
    await pick('Effort', 'high');
    expect(page.requests.some((r) => r.method === 'PATCH')).toBe(false);
    expect(text(form().querySelector('.switch'))).toBe(
      'The open session runs Claude Sonnet 5. Sending starts a new session with GPT-5.6 Terra (high), carrying the conversation so far.'
    );
    expect(text(form())).toContain('Sending starts a session that spends AIU');

    // A model that takes no effort leaves only the default.
    await pick('Model', 'claude-haiku-4.5');
    expect(select('Effort').disabled).toBe(true);
    expect(select('Effort').value).toBe('');
    await pick('Model', 'gpt-5.6-terra');
    await pick('Effort', 'high');

    type(form().querySelector('textarea'), 'And which ship first?');
    await flush(page);
    buttonNamed(form(), 'Send').click();
    await flush(page);
    expect(page.requests.find((r) => r.method === 'PATCH')?.body).toEqual({
      model: 'gpt-5.6-terra',
      reasoningEffort: 'high',
    });
    await wait(page, MOCK_START_MS + MOCK_STEP_MS * 30);
    expect(page.server.conversationDesk.get(ME, id).session?.model).toBe(
      'gpt-5.6-terra'
    );
    expect(select('Model').value).toBe('gpt-5.6-terra');
    expect(form().querySelector('.switch')).toBeNull();
  });

  it('starts a conversation with the team defaults, reads the issues a question names, says which it could not read, and pins one on request', async () => {
    let id = '';
    const page = await open('/product', (server) => {
      server.conversationDesk.productDefaults = {
        jiraProject: 'PROJ',
        confluenceSpaces: ['BILL'],
        repositories: ['web'],
      };
      id = started(server, null);
    });
    await page.harness.navigateByUrl(`/product/${id}`);
    await flush(page);
    const reads = () =>
      page.root.querySelector<HTMLElement>(
        '[aria-label="What the agent reads"]'
      )!;
    const parts = (p: Element) =>
      [...p.querySelectorAll('.kind, .text, .from')].map(text).join(' ');
    expect([...reads().querySelectorAll('.pin.default')].map(parts)).toEqual([
      'Jira project PROJ team default',
      'Confluence space BILL team default',
      'Repository web team default',
    ]);
    expect(
      composer(page.root)!
        .querySelector('textarea')!
        .getAttribute('placeholder')
    ).toBe('Ask anything. Name issues as PROJ-120, or just #120…');

    reads()
      .querySelector<HTMLButtonElement>(
        '[aria-label="Remove Confluence space BILL from this conversation"]'
      )!
      .click();
    await flush(page);
    expect(page.requests.find((r) => r.method === 'PATCH')?.body).toEqual({
      confluenceSpaces: [],
    });
    expect(text(reads())).not.toContain('Confluence space');

    type(
      composer(page.root)!.querySelector('textarea'),
      'Split #120 and #404 into stories'
    );
    await flush(page);
    buttonNamed(composer(page.root)!, 'Send').click();
    await flush(page);
    await wait(page, MOCK_START_MS + MOCK_STEP_MS * 30);
    const read = page.root.querySelector<HTMLElement>(
      '[aria-label="Read with question 1"]'
    )!;
    expect([...read.querySelectorAll('.pin')].map(parts)).toEqual([
      'Jira issue or epic PROJ-120 · Simulated PROJ-120',
      'Jira issue or epic PROJ-404 not read: Jira has no such issue',
    ]);
    // What could not be read is said in words, and is not offered to pin.
    expect(read.querySelectorAll('button').length).toBe(1);
    buttonNamed(read, 'Pin').click();
    await flush(page);
    expect(page.requests.find((r) => r.method === 'PUT')?.body).toEqual({
      items: [
        { kind: 'repository', ref: 'web' },
        { kind: 'jira', ref: 'PROJ-120' },
      ],
    });
    expect(text(read)).not.toContain('Pin');
  });

  it('shows a conversation shared by someone else read-only: no pinning, no question, no cancel', async () => {
    const page = await open('/product');
    page.root.querySelector<HTMLAnchorElement>('a.line')!.click();
    await flush(page);
    expect(text(page.root.querySelector('.title-row'))).toContain(
      'Sam Example’s, read-only'
    );
    expect(composer(page.root)).toBeNull();
    expect(page.root.querySelector('.pin button')).toBeNull();
    expect(text(page.root.querySelector('article.turn'))).toContain(
      'three reminders'
    );
  });

  it('shares and deletes one’s own conversation', async () => {
    let id = '';
    const page = await open('/product', (server) => {
      id = started(server, null);
    });
    await page.harness.navigateByUrl(`/product/${id}`);
    await flush(page);
    buttonNamed(page.root, 'Share').click();
    await flush(page);
    expect(text(page.root.querySelector('.title-row'))).toContain(
      'Shared with the team'
    );
    buttonNamed(page.root, 'Delete').click();
    await flush(page);
    buttonNamed(dialog(), 'Delete').click();
    await flush(page);
    expect(
      page.requests.some(
        (r) => r.method === 'DELETE' && r.path === `/conversations/${id}`
      )
    ).toBe(true);
    expect(text(page.root.querySelector('ah-empty-state'))).toContain(
      'Start a conversation'
    );
  });
});

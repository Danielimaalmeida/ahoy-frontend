import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  provideRouter,
  Router,
  withComponentInputBinding,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FedevAuthService } from '@acme-fedev/auth';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '@core/api/api-client';
import type { ApiResult } from '@core/api/api-error';
import {
  mockBackendInterceptor,
  provideMockBackend,
} from '@core/mock/mock-backend';
import { CLOCK, type Clock } from '@core/realtime/clock';
import { LIVE_POLL_MS, meetingDay, REOPEN_FRESH_MS } from '@domain/meetings';
import { DRAFT_POLL_MS } from '@domain/story-drafts';
import type { ManualClock } from '@testing/mock-backend/clock';
import { MOCK_DRAFT_MS } from '@testing/mock-backend/meetings';
import type { MockRequest, MockResponse } from '@testing/mock-backend/http';
import type { MockAhoyServer } from '@testing/mock-backend/server';
import type { Meeting, MeetingTopic } from '@core/api/types';
import { call, settle, testServer } from '@testing/mock-backend/spec-helpers';
import { ToastService } from '@ui/toast/toast';
import { meetingLine } from './meetings-shell';
import { SEARCH_PAUSE_MS, UNDO_MS } from './meetings-store';
import { MEETINGS_ROUTES } from './meetings.routes';

/** The data layer's `Clock` over the mock's manual clock, so both move together. */
function asClock(manual: ManualClock): Clock {
  return {
    now: () => new Date(manual.now()),
    schedule: (ms, callback) => ({ cancel: manual.schedule(ms, callback) }),
  };
}

interface Page {
  readonly server: MockAhoyServer;
  /** The mock's clock, which also drives the page's timers (the drafts' polling). */
  readonly clock: ManualClock;
  readonly harness: RouterTestingHarness;
  readonly root: HTMLElement;
  /** Every request the page made, in order. */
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

/** The Meetings routes on the seeded mock, opened at `url`. */
async function open(
  url: string,
  prepare: (server: MockAhoyServer) => void = () => undefined,
  options: { readonly seed?: boolean; readonly wait?: boolean } = {}
): Promise<Page> {
  const { server, clock } = testServer(options);
  prepare(server);
  const requests = record(server);
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [{ path: 'meetings', children: MEETINGS_ROUTES }],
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
  if (options.wait !== false) await flush(page);
  return page;
}

/** The text of an element, whitespace collapsed. */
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

function submit(form: HTMLFormElement | null | undefined): void {
  if (form === null || form === undefined) throw new Error('no form');
  form.dispatchEvent(new Event('submit', { cancelable: true }));
}

/** The open dialog (the CDK puts it in an overlay under `body`). */
function dialog(): HTMLElement {
  const element = document.querySelector<HTMLElement>(
    '.cdk-overlay-container .ah-dialog'
  );
  if (element === null) throw new Error('no dialog open');
  return element;
}

/** The input or textarea a field's label names. */
function fieldNamed(
  root: HTMLElement,
  label: string
): HTMLInputElement | HTMLTextAreaElement {
  const found = [...root.querySelectorAll('label')].find(
    (l) => text(l).replace(/\s*(\*|\(optional\))$/, '') === label
  );
  const id = found?.getAttribute('for');
  const control =
    id === null || id === undefined
      ? null
      : root.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`);
  if (control === null) throw new Error(`no field labelled ${label}`);
  return control;
}

const titles = (root: HTMLElement) =>
  [...root.querySelectorAll('ah-topic-card h3')].map((h) => text(h));
const card = (root: HTMLElement, title: string): HTMLElement => {
  const found = [...root.querySelectorAll<HTMLElement>('ah-topic-card')].find(
    (c) => text(c.querySelector('h3')) === title
  );
  if (found === undefined) throw new Error(`no topic ${title}`);
  return found;
};
const tagOf = (topic: HTMLElement) =>
  text(topic.querySelector('.head .ah-tag'));
const notesOf = (topic: HTMLElement) =>
  [...topic.querySelectorAll('li .text')].map((n) => text(n));

afterEach(() => {
  document.querySelector('.cdk-overlay-container')?.replaceChildren();
});

describe('Meetings on the mock backend', () => {
  it('opens the meeting running now, with now, next and past on the left', async () => {
    const page = await open('/meetings');
    expect(text(page.root.querySelector('ah-meeting-view h2.title'))).toBe(
      'Finance sync'
    );
    expect(text(page.root.querySelector('.identity .ah-badge'))).toBe(
      'In progress'
    );
    const groups = [...page.root.querySelectorAll('aside h3')].map((h) =>
      text(h)
    );
    expect(groups[0]).toBe('Now');
    expect(groups.slice(1)).toHaveLength(1);
    expect(groups[1]).toMatch(/^(This week|Next week|Week of .+|Earlier)$/);
    expect(page.root.querySelectorAll('aside a.line')).toHaveLength(2);
    expect(
      page.root
        .querySelector('aside .views button[aria-pressed="true"]')
        ?.textContent?.trim()
    ).toBe('Upcoming');
    expect(
      text(page.root.querySelector('aside a[aria-current="page"] .title'))
    ).toBe('Finance sync ↻ weekly');
    expect(titles(page.root)).toEqual([
      'Overdue invoice reminders',
      'Tax ID validation for EU customers',
      'Late fees for enterprise accounts',
    ]);
    expect(tagOf(card(page.root, 'Overdue invoice reminders'))).toBe('Us');
    expect(tagOf(card(page.root, 'Late fees for enterprise accounts'))).toBe(
      'Stakeholders · priya@'
    );
    expect(
      notesOf(card(page.root, 'Late fees for enterprise accounts'))
    ).toEqual(['1.5% per month, capped at 10% of the invoice.']);
  });

  it('shows the shape of a meeting until it is read with its open actions, so nothing appears under it later', async () => {
    const page = await open(
      '/meetings',
      (server) => {
        server.switches.latencyMs = 1000;
      },
      { wait: false }
    );
    // Every answer waits a second on the mock's clock, so the page is never stable until the last one.
    const step = async () => {
      page.clock.advance(1000);
      for (let i = 0; i < 3; i++) {
        await settle();
        page.harness.detectChanges();
      }
    };
    const loading = () =>
      page.root.querySelector('[aria-label="Loading the meeting"]');
    const notesRead = () =>
      page.requests.some((r) => r.path.endsWith('/meeting-notes'));
    page.harness.detectChanges();
    expect(loading()?.getAttribute('aria-busy')).toBe('true');
    for (let i = 0; i < 8 && !notesRead(); i++) {
      expect(loading()).not.toBeNull();
      expect(page.root.querySelector('ah-meeting-view h2.title')).toBeNull();
      await step();
    }
    // The mock records a request when it answers it: the meeting was answered a step before its open notes.
    expect(page.requests.some((r) => /^\/meetings\/[^/]+$/.test(r.path))).toBe(
      true
    );
    expect(notesRead()).toBe(true);
    expect(loading()).toBeNull();
    expect(text(page.root.querySelector('ah-meeting-view h2.title'))).toBe(
      'Finance sync'
    );
    expect(page.root.querySelector('ah-actions-panel section')).not.toBeNull();
  });

  it('tags topics and the composer with the names Team settings › Meetings gives the two sides', async () => {
    const page = await open('/meetings', (server) =>
      server.setMeetingLabels('Northwind', 'Contoso')
    );
    expect(tagOf(card(page.root, 'Overdue invoice reminders'))).toBe(
      'Northwind'
    );
    expect(tagOf(card(page.root, 'Late fees for enterprise accounts'))).toBe(
      'Contoso · priya@'
    );
    const composer = page.root.querySelector<HTMLElement>('ah-topic-composer')!;
    expect(buttonNamed(composer, 'Contoso')).toBeTruthy();
    expect(
      page.requests.filter((r) => r.path.endsWith('/settings/meetings'))
    ).toHaveLength(1);
  });

  it('reads a meeting that is not live and its drafts again when it is opened again later, so what others changed shows', async () => {
    const page = await open('/meetings', (server) => {
      for (const m of server.meetingDesk.list('in_progress'))
        call(server, 'POST', `/meetings/${m.id}/end`, { carryOver: [] });
    });
    const shown = page.requests.find(
      (r) => r.method === 'GET' && /^\/meetings\/[^/]+$/.test(r.path)
    )!.path;
    const reads = (path: string) =>
      page.requests.filter((r) => r.method === 'GET' && r.path === path).length;
    expect(reads(shown)).toBe(1);
    expect(reads(`${shown}/story-drafts`)).toBe(1);

    await page.harness.navigateByUrl(shown);
    await flush(page);
    expect(reads(shown)).toBe(1);
    expect(reads(`${shown}/story-drafts`)).toBe(1);

    await page.harness.navigateByUrl('/meetings');
    await flush(page);
    page.clock.advance(REOPEN_FRESH_MS);
    await page.harness.navigateByUrl(shown);
    await flush(page);
    expect(reads(shown)).toBe(2);
    expect(reads(`${shown}/story-drafts`)).toBe(2);
  });

  it('reads a meeting and its drafts once when it opens, and not again when the address names the meeting on screen', async () => {
    const page = await open('/meetings');
    const reads = (path: RegExp) =>
      page.requests.filter((r) => r.method === 'GET' && path.test(r.path))
        .length;
    const running = page.server.meetingDesk.list('in_progress')[0]!;
    const meeting = new RegExp(`/meetings/${running.id}$`);
    expect(reads(meeting)).toBe(1);
    expect(reads(/\/story-drafts$/)).toBe(1);
    expect(reads(/\/meeting-notes$/)).toBe(2);

    // `/meetings` and `/meetings/:id` are two routes: the page is drawn anew for the same meeting.
    await page.harness.navigateByUrl(`/meetings/${running.id}`);
    await flush(page);
    expect(reads(meeting)).toBe(1);
    expect(reads(/\/story-drafts$/)).toBe(1);
    expect(reads(/\/meeting-notes$/)).toBe(2);

    const other = page.server.meetingDesk
      .list()
      .find((m) => m.id !== running.id)!;
    await page.harness.navigateByUrl(`/meetings/${other.id}`);
    await flush(page);
    expect(reads(new RegExp(`/meetings/${other.id}$`))).toBe(1);
    expect(
      page.requests.filter(
        (r) =>
          r.method === 'GET' && r.path === `/meetings/${other.id}/story-drafts`
      )
    ).toHaveLength(1);
    expect(reads(/\/story-drafts$/)).toBe(2);
  });

  it('adds a topic a stakeholder raised during the meeting, at the end, tagged with who raised it', async () => {
    const page = await open('/meetings');
    const composer = page.root.querySelector<HTMLElement>('ah-topic-composer')!;
    type(
      composer.querySelector('#topic-title'),
      'Refund approvals take too long'
    );
    buttonNamed(composer, 'Stakeholders').click();
    await flush(page);
    const who = composer.querySelector<HTMLSelectElement>('#topic-who')!;
    expect([...who.options].map((o) => o.text)).toEqual([
      'priya@example.com',
      'jordan@example.com',
      'Someone else',
    ]);
    who.value = 'jordan@example.com';
    who.dispatchEvent(new Event('change'));
    submit(composer.querySelector('form'));
    await flush(page);

    expect(titles(page.root).at(-1)).toBe('Refund approvals take too long');
    const added = card(page.root, 'Refund approvals take too long');
    expect(tagOf(added)).toBe('Stakeholders · jordan@');
    expect(text(added.querySelector('.head .ah-hint'))).toMatch(
      /^raised at \d{2}:\d{2}$/
    );
    expect(
      composer.querySelector<HTMLInputElement>('#topic-title')!.value
    ).toBe('');
    const body = page.requests.find(
      (r) => r.method === 'POST' && r.path.endsWith('/topics')
    )?.body;
    expect(body).toEqual({
      title: 'Refund approvals take too long',
      raisedBy: 'them',
      raisedByStakeholder: 'jordan@example.com',
    });
  });

  it('marks a topic as priority in the composer or on its card, moves it to the top, and shows its badge in End meeting', async () => {
    const page = await open('/meetings');
    const composer = page.root.querySelector<HTMLElement>('ah-topic-composer')!;
    const toggle = buttonNamed(composer, '↑ Priority');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    toggle.click();
    await flush(page);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');

    type(composer.querySelector('#topic-title'), 'Urgent SLA breach');
    submit(composer.querySelector('form'));
    await flush(page);

    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(titles(page.root)[0]).toBe('Urgent SLA breach');
    expect(text(page.root.querySelector('.topics-head'))).toContain(
      '· 1 priority'
    );
    const urgent = card(page.root, 'Urgent SLA breach');
    expect(
      urgent.querySelector('article')?.classList.contains('priority')
    ).toBe(true);
    expect(text(urgent.querySelector('.priority-tag'))).toBe('↑ Priority');

    // Marking an existing topic as priority moves it to the top, and manual reordering still works.
    const lateFees = card(page.root, 'Late fees for enterprise accounts');
    buttonNamed(lateFees, '↑ Priority').click();
    await flush(page);
    expect(titles(page.root).slice(0, 2)).toEqual([
      'Late fees for enterprise accounts',
      'Urgent SLA breach',
    ]);
    expect(text(page.root.querySelector('.topics-head'))).toContain(
      '· 2 priority'
    );

    // End meeting carry-over dialog displays the priority badge on candidate topics.
    buttonNamed(page.root.querySelector('.header')!, 'End meeting').click();
    await flush(page);
    expect(text(dialog().querySelector('.priority-tag'))).toBe('↑ Priority');
  });

  it('keeps focus on the priority button using aria-disabled while busy and ignores a stale response after switching meetings', async () => {
    let otherId = '';
    const page = await open('/meetings', (server) => {
      const other = server.meetingDesk.create('alex@example.com', {
        title: 'Other review',
        startsAt: '2026-10-15T09:00:00.000Z',
      });
      otherId = other.id;
      server.meetingDesk.addTopic('alex@example.com', other.id, {
        title: 'Unrelated topic',
        raisedBy: 'us',
      });
    });

    const api = TestBed.inject(ApiClient);
    const original = api.updateMeetingTopic.bind(api);
    let release!: () => void;
    const spy = vi.spyOn(api, 'updateMeetingTopic').mockImplementation(
      (id, body) =>
        new Promise<ApiResult<MeetingTopic>>((resolve) => {
          void original(id, body).then((result) => {
            release = () => resolve(result);
          });
        })
    );

    const lateFees = card(page.root, 'Late fees for enterprise accounts');
    const priorityBtn = buttonNamed(lateFees, '↑ Priority');
    priorityBtn.focus();
    priorityBtn.click();
    await flush(page);

    expect(priorityBtn.disabled).toBe(false);
    expect(priorityBtn.getAttribute('aria-disabled')).toBe('true');
    priorityBtn.click();
    await flush(page);
    expect(spy).toHaveBeenCalledTimes(1);

    // Navigate to another meeting before the PATCH completes.
    await page.harness.navigateByUrl(`/meetings/${otherId}`);
    await flush(page);
    expect(titles(page.root)).toEqual(['Unrelated topic']);

    release();
    await flush(page);
    expect(titles(page.root)).toEqual(['Unrelated topic']);
  });

  it('starts the composer on the side of the person signed in, as the stakeholder they are', async () => {
    const page = await open('/meetings', (server) =>
      server.setMe('Jordan@example.com', 'them')
    );
    const composer = page.root.querySelector<HTMLElement>('ah-topic-composer')!;
    expect(
      buttonNamed(composer, 'Stakeholders').getAttribute('aria-pressed')
    ).toBe('true');
    expect(composer.querySelector<HTMLSelectElement>('#topic-who')!.value).toBe(
      'jordan@example.com'
    );
    type(composer.querySelector('#topic-title'), 'Invoices in two currencies');
    submit(composer.querySelector('form'));
    await flush(page);
    expect(
      page.requests.find(
        (r) => r.method === 'POST' && r.path.endsWith('/topics')
      )?.body
    ).toEqual({
      title: 'Invoices in two currencies',
      raisedBy: 'them',
      raisedByStakeholder: 'jordan@example.com',
    });

    buttonNamed(composer, 'Us').click();
    await flush(page);
    expect(buttonNamed(composer, 'Us').getAttribute('aria-pressed')).toBe(
      'true'
    );
    expect(page.requests.filter((r) => r.path === '/me')).toHaveLength(1);
  });

  it('keeps the stakeholder picked for the next topic when a topic is moved up in the same meeting', async () => {
    const page = await open('/meetings');
    const composer = page.root.querySelector<HTMLElement>('ah-topic-composer')!;
    buttonNamed(composer, 'Stakeholders').click();
    await flush(page);
    const who = composer.querySelector<HTMLSelectElement>('#topic-who')!;
    who.value = 'jordan@example.com';
    who.dispatchEvent(new Event('change'));

    const second = titles(page.root)[1]!;
    page.root
      .querySelector<HTMLButtonElement>(
        `button[aria-label="Move ${second} up"]`
      )!
      .click();
    await flush(page);

    expect(titles(page.root)[0]).toBe(second);
    expect(composer.querySelector<HTMLSelectElement>('#topic-who')!.value).toBe(
      'jordan@example.com'
    );
  });

  it('adds a note under a topic and clears the line for the next one', async () => {
    const page = await open('/meetings');
    const topic = card(page.root, 'Tax ID validation for EU customers');
    const line =
      topic.querySelector<HTMLTextAreaElement>('form textarea.line')!;
    type(line, 'Check the VIES service for each new customer.');
    submit(topic.querySelector('form'));
    await flush(page);
    expect(
      notesOf(card(page.root, 'Tax ID validation for EU customers'))
    ).toEqual(['Check the VIES service for each new customer.']);
    expect(
      text(
        card(page.root, 'Tax ID validation for EU customers').querySelector(
          'li .by'
        )
      )
    ).toMatch(/^Dev Example · /);
    expect(
      card(
        page.root,
        'Tax ID validation for EU customers'
      ).querySelector<HTMLTextAreaElement>('form textarea.line')!.value
    ).toBe('');
  });

  describe('images on notes', () => {
    const PNG = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
    ]);
    const TOPIC = 'Tax ID validation for EU customers';
    const made: string[] = [];
    const revoked: string[] = [];
    const real = {
      create: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'),
      revoke: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL'),
    };

    beforeEach(() => {
      made.length = 0;
      revoked.length = 0;
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: () => {
          made.push(`blob:fake/${made.length + 1}`);
          return made.at(-1)!;
        },
      });
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: (url: string) => revoked.push(url),
      });
    });

    afterEach(() => {
      for (const [name, descriptor] of [
        ['createObjectURL', real.create],
        ['revokeObjectURL', real.revoke],
      ] as const)
        if (descriptor) Object.defineProperty(URL, name, descriptor);
        else Reflect.deleteProperty(URL, name);
    });

    function paste(field: Element | null, files: readonly File[]): void {
      if (field === null) throw new Error('no field');
      const event = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', { value: { files } });
      field.dispatchEvent(event);
    }

    function choose(
      input: HTMLInputElement | null,
      files: readonly File[]
    ): void {
      if (input === null) throw new Error('no file input');
      Object.defineProperty(input, 'files', {
        configurable: true,
        value: files,
      });
      input.dispatchEvent(new Event('change'));
    }

    const screen = () => new File([PNG], 'screen.png', { type: 'image/png' });
    const thumbs = (topic: HTMLElement) =>
      [...topic.querySelectorAll<HTMLImageElement>('ah-note-images img')].map(
        (i) => i.getAttribute('src')
      );

    it('answers a question after its meeting ended, with an image, though the rest stays read-only', async () => {
      let endedId = '';
      const page = await open('/meetings', (server) => {
        const running = (
          call(server, 'GET', '/meetings').body as {
            items: { id: string; status: string }[];
          }
        ).items.find((m) => m.status === 'in_progress')!;
        const topic = (
          call(server, 'GET', `/meetings/${running.id}`).body as Meeting
        ).topics[0]!;
        call(server, 'POST', `/meeting-topics/${topic.id}/notes`, {
          text: 'Who signs off?',
          kind: 'question',
        });
        call(server, 'POST', `/meetings/${running.id}/end`, { carryOver: [] });
        endedId = running.id;
      });
      await page.harness.navigateByUrl(`/meetings/${endedId}`);
      await flush(page);
      expect(text(page.root.querySelector('.identity .ah-tag'))).toBe('Ended');
      const topic = () =>
        [...page.root.querySelectorAll<HTMLElement>('ah-topic-card')].find(
          (c) => text(c).includes('Who signs off?')
        )!;
      expect(topic().querySelector('form:not(.answer)')).toBeNull();
      buttonNamed(topic(), 'Answer').click();
      await flush(page);
      const form = topic().querySelector<HTMLFormElement>('form.answer')!;
      choose(form.querySelector('input[type="file"]'), [screen()]);
      await flush(page);
      expect(text(form.querySelector('.pending'))).toContain('screen.png');
      type(form.querySelector('input.line'), 'Ana, after the meeting');
      submit(form);
      await flush(page);
      expect(text(topic().querySelector('li .status'))).toBe('Answered');
      const answer = topic().querySelector<HTMLElement>('ul.answers li')!;
      expect(text(answer.querySelector('.text'))).toBe(
        'Ana, after the meeting'
      );
      expect(answer.querySelectorAll('ah-note-images li')).toHaveLength(1);
      choose(answer.querySelector<HTMLInputElement>('input[type=file]'), [
        new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }),
      ]);
      await flush(page);
      expect(text(topic().querySelector('.image-hint'))).toBe(
        'Only PNG, JPEG, WebP and GIF images can be added.'
      );
      buttonNamed(answer, 'Remove').click();
      await flush(page);
      expect(text(topic().querySelector('ul.answers .removed'))).toContain(
        'Answer removed.'
      );
      expect(page.requests.at(-1)?.method).not.toBe('DELETE');
      page.clock.advance(UNDO_MS);
      await flush(page);
      expect(topic().querySelector('ul.answers')).toBeNull();
      expect(text(topic().querySelector('li .status'))).toBe('Open');
    });

    it('adds an image pasted into the line with the next note, shows it, opens it large and removes it', async () => {
      const page = await open('/meetings');
      const line = card(page.root, TOPIC).querySelector('form textarea.line');
      paste(line, [screen()]);
      await flush(page);
      expect(text(card(page.root, TOPIC).querySelector('.pending'))).toContain(
        'screen.png'
      );
      submit(card(page.root, TOPIC).querySelector('form'));
      await flush(page);
      const topic = card(page.root, TOPIC);
      expect(notesOf(topic)).toEqual(['Image']);
      expect(thumbs(topic)).toEqual(['blob:fake/1']);
      expect(topic.querySelector('.pending')).toBeNull();
      const upload = page.requests.find((r) => r.path.endsWith('/images'))!;
      expect(upload.headers['content-type']).toBe('image/png');
      expect(upload.body).toEqual(PNG);

      const thumb = topic.querySelector<HTMLButtonElement>('.thumb')!;
      expect(thumb.getAttribute('aria-label')).toBe('Image 1 of 1');
      thumb.click();
      await flush(page);
      expect(dialog().querySelector('img')?.getAttribute('src')).toBe(
        'blob:fake/1'
      );
      buttonNamed(dialog(), 'Close').click();
      await flush(page);

      topic.querySelector<HTMLButtonElement>('.remove-image')!.click();
      await flush(page);
      expect(thumbs(card(page.root, TOPIC))).toEqual([]);
      expect(page.requests.at(-1)?.method).toBe('DELETE');
    });

    it('adds a chosen image to a note already taken, and says why an SVG is left out', async () => {
      const page = await open('/meetings');
      const line = card(page.root, TOPIC).querySelector<HTMLTextAreaElement>(
        'form textarea.line'
      );
      type(line, 'The VIES error screen');
      submit(card(page.root, TOPIC).querySelector('form'));
      await flush(page);
      const svg = new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' });
      choose(
        card(page.root, TOPIC).querySelector<HTMLInputElement>(
          'li input[type=file]'
        ),
        [svg, screen()]
      );
      await flush(page);
      const topic = card(page.root, TOPIC);
      expect(notesOf(topic)).toEqual(['The VIES error screen']);
      expect(thumbs(topic)).toEqual(['blob:fake/1']);
      expect(text(topic.querySelector('.image-hint'))).toBe(
        'Only PNG, JPEG, WebP and GIF images can be added.'
      );
    });

    it('counts the images of a note in the Confluence markup', async () => {
      const written: string[] = [];
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: (t: string) => (written.push(t), Promise.resolve()),
        },
      });
      try {
        const page = await open('/meetings');
        const line = card(page.root, TOPIC).querySelector<HTMLTextAreaElement>(
          'form textarea.line'
        );
        type(line, 'The VIES error screen');
        paste(line, [screen(), screen()]);
        submit(card(page.root, TOPIC).querySelector('form'));
        await flush(page);
        buttonNamed(page.root, 'Copy for Confluence').click();
        await flush(page);
        expect(written[0]).toContain('* The VIES error screen (2 images) _(');
      } finally {
        Reflect.deleteProperty(navigator, 'clipboard');
      }
    });
  });

  it('edits a note in place, turning it into an action with an owner, and Esc leaves it as it was', async () => {
    const page = await open('/meetings');
    const TOPIC = 'Late fees for enterprise accounts';
    buttonNamed(card(page.root, TOPIC), 'Edit').click();
    await flush(page);
    const form = card(page.root, TOPIC).querySelector<HTMLFormElement>(
      'form.edit'
    )!;
    const field = form.querySelector<HTMLTextAreaElement>('textarea')!;
    expect(field.value).toBe('1.5% per month, capped at 10% of the invoice.');
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await flush(page);
    expect(card(page.root, TOPIC).querySelector('form.edit')).toBeNull();

    card(page.root, TOPIC)
      .querySelector<HTMLElement>('li .text')!
      .dispatchEvent(new MouseEvent('dblclick'));
    await flush(page);
    const again = card(page.root, TOPIC).querySelector<HTMLFormElement>(
      'form.edit'
    )!;
    type(again.querySelector('textarea'), 'Draft the late-fee wording');
    const kind = again.querySelector<HTMLSelectElement>('select')!;
    kind.value = 'action';
    kind.dispatchEvent(new Event('change'));
    await flush(page);
    type(again.querySelector('input.owner'), 'Priya');
    again
      .querySelector('textarea')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await flush(page);

    const patch = page.requests.find((r) => r.method === 'PATCH')!;
    expect(patch.body).toEqual({
      text: 'Draft the late-fee wording',
      kind: 'action',
      owner: 'Priya',
      dueOn: null,
    });
    const topic = card(page.root, TOPIC);
    expect(topic.querySelector('form.edit')).toBeNull();
    expect(notesOf(topic)).toEqual(['Draft the late-fee wording']);
    expect(text(topic.querySelector('li .kind'))).toBe('Action');
  });

  it('renames a topic from its menu; Enter saves the new title', async () => {
    const page = await open('/meetings');
    buttonNamed(card(page.root, 'Overdue invoice reminders'), '⋯').click();
    await flush(page);
    buttonNamed(
      card(page.root, 'Overdue invoice reminders').querySelector(
        '[role="menu"]'
      )!,
      'Rename'
    ).click();
    await flush(page);
    const form = page.root.querySelector<HTMLFormElement>('form.rename')!;
    type(form.querySelector('input'), 'Automate invoice reminders');
    submit(form);
    await flush(page);
    expect(titles(page.root)[0]).toBe('Automate invoice reminders');
    expect(page.root.querySelector('form.rename')).toBeNull();
  });

  it('removes a note at once with Undo, which brings it back without asking the API', async () => {
    const page = await open('/meetings');
    const TOPIC = 'Overdue invoice reminders';
    buttonNamed(card(page.root, TOPIC), 'Remove').click();
    await flush(page);
    expect(notesOf(card(page.root, TOPIC))).toEqual([]);
    expect(text(card(page.root, TOPIC).querySelector('.removed'))).toContain(
      'Note removed.'
    );
    buttonNamed(card(page.root, TOPIC), 'Undo').click();
    await flush(page);
    page.clock.advance(UNDO_MS);
    await flush(page);
    expect(notesOf(card(page.root, TOPIC))).toEqual([
      'About 120 reminders a month are sent by hand.',
    ]);
    expect(page.requests.some((r) => r.method === 'DELETE')).toBe(false);

    buttonNamed(card(page.root, TOPIC), 'Remove').click();
    await flush(page);
    page.clock.advance(UNDO_MS);
    await flush(page);
    expect(page.requests.filter((r) => r.method === 'DELETE')).toHaveLength(1);
    expect(card(page.root, TOPIC).querySelector('.removed')).toBeNull();
    expect(notesOf(card(page.root, TOPIC))).toEqual([]);
  });

  it('moves a topic to a meeting the person picks, at the top of its topics', async () => {
    const page = await open('/meetings', (server) => {
      const oneOff = server.meetingDesk.create('alex@example.com', {
        title: 'Pricing workshop',
        startsAt: '2026-10-09T14:00:00.000Z',
      });
      server.meetingDesk.addTopic('alex@example.com', oneOff.id, {
        title: 'Discount bands',
        raisedBy: 'us',
      });
    });
    const workshop = page.server.meetingDesk
      .list('planned')
      .find((m) => m.title === 'Pricing workshop')!;
    buttonNamed(
      card(page.root, 'Late fees for enterprise accounts'),
      '⋯'
    ).click();
    await flush(page);
    buttonNamed(
      card(page.root, 'Late fees for enterprise accounts').querySelector(
        '[role="menu"]'
      )!,
      'Move to…'
    ).click();
    await flush(page);
    const choices = [
      ...dialog().querySelectorAll<HTMLInputElement>('input[name="move-to"]'),
    ];
    expect(choices).toHaveLength(2);
    expect(text(choices[0]!.closest('label'))).toContain('next in this series');
    choices.find((c) => c.value === workshop.id)!.click();
    [
      ...dialog().querySelectorAll<HTMLInputElement>(
        'input[name="move-position"]'
      ),
    ][1]!.click();
    await flush(page);
    buttonNamed(dialog(), 'Move topic').click();
    await flush(page);

    expect(page.requests.find((r) => r.path.endsWith('/move'))?.body).toEqual({
      toMeetingId: workshop.id,
      position: 'first',
    });
    expect(
      page.server.meetingDesk.get(workshop.id).topics.map((t) => t.title)
    ).toEqual(['Late fees for enterprise accounts', 'Discount bands']);
    expect(
      text(
        card(page.root, 'Late fees for enterprise accounts').querySelector(
          '.actions'
        )
      )
    ).toContain('Moved to');
  });

  it('removes a note still within Undo before its topic moves, so the note is not copied', async () => {
    const page = await open('/meetings');
    const TOPIC = 'Overdue invoice reminders';
    buttonNamed(card(page.root, TOPIC), 'Remove').click();
    await flush(page);
    buttonNamed(card(page.root, TOPIC), '⋯').click();
    await flush(page);
    buttonNamed(
      card(page.root, TOPIC).querySelector('[role="menu"]')!,
      'Move to…'
    ).click();
    await flush(page);
    buttonNamed(dialog(), 'Move topic').click();
    await flush(page);

    const kinds = page.requests
      .filter((r) => r.method === 'DELETE' || r.path.endsWith('/move'))
      .map((r) => r.method);
    expect(kinds).toEqual(['DELETE', 'POST']);
    const moved = page.requests.find((r) => r.path.endsWith('/move'))!;
    const copy = page.server.meetingDesk
      .list('planned')
      .flatMap((m) => page.server.meetingDesk.get(m.id).topics)
      .find((t) => t.title === TOPIC && t.carriedFrom !== null);
    expect(moved).toBeDefined();
    expect(copy?.notes).toEqual([]);
    page.clock.advance(UNDO_MS);
    await flush(page);
    expect(page.requests.filter((r) => r.method === 'DELETE')).toHaveLength(1);
  });

  it('keeps Move topic off while the filter hides the chosen meeting', async () => {
    const page = await open('/meetings', (server) => {
      for (const day of [12, 13, 14, 15, 16])
        server.meetingDesk.create('alex@example.com', {
          title: `Workshop ${day}`,
          startsAt: `2026-10-${day}T14:00:00.000Z`,
        });
    });
    const TOPIC = 'Late fees for enterprise accounts';
    buttonNamed(card(page.root, TOPIC), '⋯').click();
    await flush(page);
    buttonNamed(
      card(page.root, TOPIC).querySelector('[role="menu"]')!,
      'Move to…'
    ).click();
    await flush(page);
    expect(buttonNamed(dialog(), 'Move topic').disabled).toBe(false);
    type(dialog().querySelector('#move-filter'), 'workshop 14');
    await flush(page);
    expect(
      dialog().querySelectorAll('input[name="move-to"]:checked')
    ).toHaveLength(0);
    expect(buttonNamed(dialog(), 'Move topic').disabled).toBe(true);
    dialog().querySelector<HTMLInputElement>('input[name="move-to"]')!.click();
    await flush(page);
    expect(buttonNamed(dialog(), 'Move topic').disabled).toBe(false);
  });

  it("sets a one-off meeting's own Jira project when it is planned, and changes it after it ended", async () => {
    const page = await open('/meetings');
    buttonNamed(
      page.root.querySelector('ah-page-header')!,
      'New meeting'
    ).click();
    await flush(page);
    type(dialog().querySelector('input[formcontrolname="name"]'), 'Workshop');
    type(dialog().querySelector('input[formcontrolname="jiraKey"]'), 'ops');
    buttonNamed(dialog(), 'Plan meeting').click();
    await flush(page);
    const created = page.requests.find(
      (r) => r.method === 'POST' && r.path.endsWith('/meetings')
    )!;
    expect(created.body).toMatchObject({
      title: 'Workshop',
      jiraProjectKey: 'OPS',
      jiraIssueType: 'Story',
    });
    expect(text(page.root.querySelector('.identity .jira'))).toContain(
      'Stories go to OPS · Story'
    );

    buttonNamed(page.root.querySelector('.header')!, 'Mark done').click();
    await flush(page);
    buttonNamed(dialog(), /^Mark done/).click();
    await flush(page);
    buttonNamed(page.root.querySelector('.identity .jira')!, 'Change').click();
    await flush(page);
    type(dialog().querySelector('input[formcontrolname="projectKey"]'), 'FIN');
    buttonNamed(dialog(), 'Save').click();
    await flush(page);
    expect(
      page.requests.find((r) => r.path.endsWith('/jira-target'))?.body
    ).toEqual({ jiraProjectKey: 'FIN', jiraIssueType: 'Story' });
    expect(text(page.root.querySelector('.identity .jira'))).toContain(
      'Stories go to FIN · Story'
    );
  });

  it('lists each series with its rhythm and next session, and goes from one meeting of a series to the next', async () => {
    const page = await open('/meetings');
    buttonNamed(page.root.querySelector('aside .views')!, 'Series').click();
    await flush(page);
    expect(
      [...page.root.querySelectorAll('aside h3')].map((h) => text(h))
    ).toEqual(['Now']);
    const series = page.server.meetingDesk.listSeries()[0]!;
    const entry = page.root.querySelector<HTMLAnchorElement>(
      'aside ul[aria-label="Series"] a.line'
    )!;
    expect(entry.getAttribute('href')).toBe(`/meetings/series/${series.id}`);
    expect(text(entry)).toContain('Finance sync');
    expect(text(entry)).toMatch(
      /↻ Every [A-Z][a-z]+day, \d{2}:\d{2}–\d{2}:\d{2}/
    );
    expect(text(entry)).toMatch(
      /Next [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2} · 3 sessions/
    );

    const nav = page.root.querySelector('.series-nav')!;
    const links = [...nav.querySelectorAll('a')].map((a) => text(a));
    expect(links).toHaveLength(2);
    expect(links[0]).toMatch(/^‹ /);
    nav.querySelectorAll<HTMLAnchorElement>('a')[1]!.click();
    await flush(page);
    expect(text(page.root.querySelector('.identity .ah-badge'))).toBe(
      'Planned'
    );
  });

  it('finds meetings, topics and notes from the search box, and shows the list again on Esc', async () => {
    const page = await open('/meetings');
    const box = page.root.querySelector<HTMLInputElement>('#meeting-search')!;
    type(box, 'invoice');
    await flush(page);
    expect(text(page.root.querySelector('aside nav'))).toContain('Searching');
    page.clock.advance(SEARCH_PAUSE_MS);
    await flush(page);
    const results = page.root.querySelector(
      'nav[aria-label="Search results"]'
    )!;
    expect([...results.querySelectorAll('h3')].map((h) => text(h))).toEqual([
      'Topics',
      'Notes',
    ]);
    expect(text(results.querySelector('a .title'))).toBe(
      'Overdue invoice reminders'
    );
    expect(
      page.requests.filter((r) => r.path.endsWith('/meeting-search'))
    ).toHaveLength(1);
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await flush(page);
    expect(
      page.root.querySelector('nav[aria-label="Search results"]')
    ).toBeNull();
    expect(
      page.root.querySelector('nav[aria-label="Meetings"]')
    ).not.toBeNull();
  });

  it('moves a topic down when asked', async () => {
    const page = await open('/meetings');
    buttonNamed(card(page.root, 'Overdue invoice reminders'), '↓').click();
    await flush(page);
    expect(titles(page.root).slice(0, 2)).toEqual([
      'Tax ID validation for EU customers',
      'Overdue invoice reminders',
    ]);
  });

  it('removes a topic from its menu, only after a second click', async () => {
    const page = await open('/meetings');
    const more = buttonNamed(
      card(page.root, 'Tax ID validation for EU customers'),
      '⋯'
    );
    expect(more.getAttribute('aria-expanded')).toBe('false');
    more.click();
    await flush(page);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    buttonNamed(
      card(page.root, 'Tax ID validation for EU customers').querySelector(
        '[role="menu"]'
      )!,
      'Remove'
    ).click();
    await flush(page);
    const topic = card(page.root, 'Tax ID validation for EU customers');
    expect(text(topic.querySelector('.actions'))).toContain(
      'Remove this topic?'
    );
    buttonNamed(topic, 'Remove').click();
    await flush(page);
    expect(titles(page.root)).not.toContain(
      'Tax ID validation for EU customers'
    );
  });

  it('ends the meeting, moving the ticked topics (those without notes, to begin with) to the next one', async () => {
    const page = await open('/meetings');
    buttonNamed(page.root.querySelector('.header')!, 'End meeting').click();
    await flush(page);
    const boxes = [
      ...dialog().querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
    ];
    expect(
      boxes.map((b) => [
        text(b.closest('label')?.querySelector('.topic span')),
        b.checked,
      ])
    ).toEqual([
      ['Overdue invoice reminders', false],
      ['Tax ID validation for EU customers', true],
      ['Late fees for enterprise accounts', false],
    ]);
    buttonNamed(dialog(), 'End meeting · move 1 topic').click();
    await flush(page);

    expect(
      document.querySelector('.cdk-overlay-container .ah-dialog')
    ).toBeNull();
    const next = page.server.meetingDesk.list('planned')[0]!;
    expect(
      TestBed.inject(ToastService)
        .toasts()
        .map((t) => t.text)
    ).toEqual([
      `Meeting ended. 1 topic moved to ${meetingDay(next.startsAt)}.`,
    ]);
    expect(text(page.root.querySelector('.identity .ah-tag'))).toBe('Ended');
    expect(page.root.querySelector('ah-topic-composer')).toBeNull();
    expect(text(page.root.querySelector('ah-banner'))).toContain(
      'This meeting has ended'
    );
    expect(
      text(
        card(page.root, 'Tax ID validation for EU customers').querySelector(
          '.actions'
        )
      )
    ).toContain('Moved to');
    expect(
      page.server.meetingDesk.get(next.id).topics.map((t) => t.title)
    ).toEqual(['Tax ID validation for EU customers']);
  });

  it('opens a planned meeting from the left column and starts it', async () => {
    const page = await open('/meetings');
    page.root
      .querySelector<HTMLAnchorElement>('aside ul:nth-of-type(2) a.line')!
      .click();
    await flush(page);
    expect(text(page.root.querySelector('.identity .ah-badge'))).toBe(
      'Planned'
    );
    const empty = page.root.querySelector('.ah-empty--page');
    expect(text(empty?.querySelector('.ah-empty__title'))).toBe(
      'No topics yet'
    );
    expect(empty?.querySelector('ah-topic-composer')).not.toBeNull();
    expect(page.root.querySelectorAll('ah-topic-composer')).toHaveLength(1);
    expect(page.root.querySelector('.topics-head')).toBeNull();
    expect(
      buttonNamed(page.root.querySelector('.header')!, 'Copy for Confluence')
        .disabled
    ).toBe(true);
    buttonNamed(page.root.querySelector('.header')!, 'Start meeting').click();
    await flush(page);
    expect(text(page.root.querySelector('.identity .ah-badge'))).toBe(
      'In progress'
    );
    expect(
      buttonNamed(page.root.querySelector('.header')!, 'End meeting')
    ).toBeTruthy();
  });

  it('marks a planned meeting done without starting it', async () => {
    const page = await open('/meetings');
    page.root
      .querySelector<HTMLAnchorElement>('aside ul:nth-of-type(2) a.line')!
      .click();
    await flush(page);
    const header = page.root.querySelector('.header')!;
    expect(
      [...header.querySelectorAll('.actions button')].map((b) => text(b))
    ).toEqual([
      'Edit',
      'Copy for Confluence',
      'Create in Confluence',
      'Cancel meeting',
      'Mark done',
      'Start meeting',
    ]);
    buttonNamed(header, 'Mark done').click();
    await flush(page);
    expect(text(dialog())).toContain('Mark Finance sync done?');
    buttonNamed(dialog(), 'Mark done').click();
    await flush(page);

    expect(text(page.root.querySelector('.identity .ah-tag'))).toBe('Ended');
    expect(
      TestBed.inject(ToastService)
        .toasts()
        .map((t) => t.text)
    ).toEqual(['Meeting marked done.']);
    expect(
      page.requests
        .filter((r) => r.method === 'POST')
        .map((r) => r.path.split('/').at(-1))
    ).toEqual(['end']);
  });

  it('cancels a planned meeting, moving every open topic to the next one, and shows it cancelled', async () => {
    const page = await open('/meetings');
    page.root
      .querySelector<HTMLAnchorElement>('aside ul:nth-of-type(2) a.line')!
      .click();
    await flush(page);
    const planned = page.server.meetingDesk.list('planned')[0]!;
    const composer = page.root.querySelector<HTMLElement>('ah-topic-composer')!;
    type(composer.querySelector('#topic-title'), 'Supplier prices');
    submit(composer.querySelector('form'));
    await flush(page);

    buttonNamed(page.root.querySelector('.header')!, 'Cancel meeting').click();
    await flush(page);
    expect(text(dialog())).toContain('Cancel Finance sync?');
    expect(
      [
        ...dialog().querySelectorAll<HTMLInputElement>(
          'input[type="checkbox"]'
        ),
      ].map((b) => b.checked)
    ).toEqual([true]);
    buttonNamed(dialog(), 'Cancel meeting · move 1 topic').click();
    await flush(page);

    expect(text(page.root.querySelector('.identity .ah-tag'))).toBe(
      'Cancelled'
    );
    expect(page.root.querySelector('ah-topic-composer')).toBeNull();
    expect(text(page.root.querySelector('ah-banner'))).toContain(
      'This meeting was cancelled'
    );
    expect(
      text(page.root.querySelector('aside a[aria-current="page"] .ah-hint'))
    ).toContain(`${meetingDay(planned.startsAt)} · cancelled`);
    const next = page.server.meetingDesk.list('planned')[0]!;
    expect(
      page.server.meetingDesk.get(next.id).topics.map((t) => t.title)
    ).toEqual(['Supplier prices']);
  });

  it('carries the topics of a meeting whose series has no next meeting to another meeting the person picks', async () => {
    let id = '';
    let topicId = '';
    const page = await open('/meetings', (server) => {
      const series = server.meetingDesk.createSeries('alex@example.com', {
        name: 'Pricing review',
        stakeholders: [],
      });
      id = server.meetingDesk.create('alex@example.com', {
        seriesId: series.id,
        startsAt: '2026-10-20T09:00:00.000Z',
      }).id;
      topicId = server.meetingDesk.addTopic('alex@example.com', id, {
        title: 'Supplier prices',
        raisedBy: 'us',
      }).id;
    });
    const target = page.server.meetingDesk.list('in_progress')[0]!;
    await page.harness.navigateByUrl(`/meetings/${id}`);
    await flush(page);
    buttonNamed(page.root.querySelector('.header')!, 'Cancel meeting').click();
    await flush(page);
    expect(text(dialog())).toContain('to the meeting you choose');
    const where = dialog().querySelector<HTMLSelectElement>(
      '.destination select'
    )!;
    const options = [...where.options].map((o) => o.text.trim());
    expect(options.some((o) => o.includes('next in this series'))).toBe(false);
    expect(where.value).toBe(target.id);
    expect(
      dialog().querySelector<HTMLInputElement>('input[type="checkbox"]')!
        .checked
    ).toBe(false);
    buttonNamed(dialog(), /^Cancel meeting$/);
    dialog().querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
    await flush(page);
    buttonNamed(dialog(), /^Cancel meeting · move 1 topic$/).click();
    await flush(page);

    expect(text(page.root.querySelector('.identity .ah-tag'))).toBe(
      'Cancelled'
    );
    expect(page.requests.find((r) => r.path.endsWith('/cancel'))?.body).toEqual(
      { carryOver: [topicId], carryOverTo: target.id }
    );
    expect(
      page.server.meetingDesk.get(target.id).topics.map((t) => t.title)
    ).toContain('Supplier prices');
  });

  it('plans a one-off meeting with stakeholders named or by e-mail', async () => {
    const page = await open('/meetings');
    buttonNamed(
      page.root.querySelector('ah-page-header')!,
      'New meeting'
    ).click();
    await flush(page);
    const form = dialog().querySelector('form')!;
    const inputs = (name: string) =>
      form.querySelector<HTMLInputElement>(`[formcontrolname="${name}"]`);
    type(inputs('name'), 'Pricing review');
    type(inputs('stakeholders'), 'Ana Silva, Priya@Example.com, ana silva');
    type(inputs('date'), '2026-10-22');
    type(inputs('time'), '09:30');
    buttonNamed(dialog(), 'Plan meeting').click();
    await flush(page);

    const body = page.requests.find(
      (r) => r.method === 'POST' && r.path.endsWith('/meetings')
    )?.body;
    expect(body).toMatchObject({
      title: 'Pricing review',
      stakeholders: ['Ana Silva', 'priya@example.com'],
    });
  });

  it('shows an ended meeting read-only', async () => {
    const page = await open('/meetings');
    buttonNamed(page.root.querySelector('aside .views')!, 'Past').click();
    await flush(page);
    expect(
      [...page.root.querySelectorAll('aside h3')].map((h) => text(h))[1]
    ).toMatch(/^[A-Z][a-z]+ \d{4}$/);
    page.root
      .querySelector<HTMLAnchorElement>('aside ul:nth-of-type(2) a.line')!
      .click();
    await flush(page);
    expect(text(page.root.querySelector('.identity .ah-tag'))).toBe('Ended');
    expect(page.root.querySelector('ah-topic-composer')).toBeNull();
    expect(page.root.querySelectorAll('ah-topic-card form')).toHaveLength(0);
    expect(
      [...page.root.querySelectorAll('.header .actions button')].map((b) =>
        text(b)
      )
    ).toEqual(['Copy for Confluence', 'Create in Confluence']);
  });

  it('says it cannot reach Ahoy when the list fails, and reads it again on Try again', async () => {
    const page = await open('/meetings', (server) => {
      server.switches.failNext = 503;
    });
    expect(text(page.root.querySelector('.meetings-main ah-banner'))).toContain(
      "Can't reach Ahoy"
    );
    buttonNamed(
      page.root.querySelector('.meetings-main ah-banner')!,
      'Try again'
    ).click();
    await flush(page);
    expect(page.root.querySelector('.meetings-main > ah-banner')).toBeNull();
    expect(text(page.root.querySelector('ah-meeting-view h2.title'))).toBe(
      'Finance sync'
    );
  });

  it("shows the series' open actions above the topics, overdue ones in red, and ticks one done", async () => {
    const page = await open('/meetings');
    const panel = page.root.querySelector<HTMLElement>('ah-actions-panel')!;
    const items = () => [
      ...panel.querySelectorAll<HTMLElement>(
        'ul[aria-label="Open actions"] li'
      ),
    ];
    expect(items()).toHaveLength(1);
    const [action] = items();
    expect(text(action!.querySelector('.text'))).toBe(
      'Profile the export query on the largest account'
    );
    expect(text(action)).toContain('Sam');
    expect(text(action!.querySelector('.overdue'))).toMatch(/^overdue since /);
    expect(text(action!.querySelector('a'))).toMatch(
      /^Dashboard exports time out, /
    );
    const box = action!.querySelector<HTMLInputElement>('input')!;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    await flush(page);
    expect(items()).toHaveLength(0);
    expect(panel.querySelector('section')).toBeNull();
    expect(
      page.requests.some((r) => r.method === 'POST' && r.path.endsWith('/done'))
    ).toBe(true);
  });

  it('adds an action with an owner and a due day, tagged under its topic and listed as open', async () => {
    const page = await open('/meetings');
    const topic = card(page.root, 'Tax ID validation for EU customers');
    const kind = topic.querySelector<HTMLSelectElement>('form select')!;
    kind.value = 'action';
    kind.dispatchEvent(new Event('change'));
    await flush(page);
    type(topic.querySelector('form textarea.line'), 'Ask finance for the list');
    type(topic.querySelector('form input.owner'), 'Priya');
    type(topic.querySelector('form input.due'), '2026-10-30');
    submit(topic.querySelector('form'));
    await flush(page);
    const after = card(page.root, 'Tax ID validation for EU customers');
    expect(text(after.querySelector('li .kind'))).toBe('Action');
    expect(text(after.querySelector('li'))).toContain('Priya');
    expect(text(after.querySelector('li'))).toContain('due Fri 30 Oct');
    expect(
      [
        ...page.root.querySelectorAll(
          'ah-actions-panel ul[aria-label="Open actions"] li .text'
        ),
      ].map((n) => text(n))
    ).toContain('Ask finance for the list');
    expect(after.querySelector('form input.owner')).toBeNull();
    expect(after.querySelector<HTMLSelectElement>('form select')!.value).toBe(
      'note'
    );
  });

  it('reads a typed /d as a decision and lists it as decided in this meeting', async () => {
    const page = await open('/meetings');
    const topic = card(page.root, 'Tax ID validation for EU customers');
    type(
      topic.querySelector('form textarea.line'),
      '/d Validate with VIES only'
    );
    submit(topic.querySelector('form'));
    await flush(page);
    expect(
      notesOf(card(page.root, 'Tax ID validation for EU customers'))
    ).toEqual(['Validate with VIES only']);
    expect(
      [
        ...page.root.querySelectorAll(
          'ah-actions-panel ul[aria-label="Decisions"] li'
        ),
      ].map((n) => text(n))
    ).toEqual(['Validate with VIES only']);
  });

  it('answers a question under its topic, which shows it answered with the answer under it, and reopens it', async () => {
    const page = await open('/meetings');
    const title = 'Tax ID validation for EU customers';
    type(
      card(page.root, title).querySelector('form textarea.line'),
      '/q Do EU customers need a VAT number?'
    );
    submit(card(page.root, title).querySelector('form'));
    await flush(page);
    const status = () =>
      text(card(page.root, title).querySelector('li .status'));
    const panelQuestions = () =>
      [
        ...page.root.querySelectorAll(
          'ah-actions-panel ul[aria-label="Open questions"] li .text'
        ),
      ].map((n) => text(n));
    expect(status()).toBe('Open');
    expect(panelQuestions()).toEqual(['Do EU customers need a VAT number?']);
    buttonNamed(card(page.root, title), 'Answer').click();
    await flush(page);
    const form = card(page.root, title).querySelector<HTMLFormElement>(
      'form.answer'
    )!;
    expect(text(form)).toContain('Enter adds it.');
    type(form.querySelector('input'), 'Only for B2B customers');
    submit(form);
    await flush(page);
    const topic = card(page.root, title);
    expect(status()).toBe('Answered');
    expect(topic.querySelector('form.answer')).toBeNull();
    expect(
      [...topic.querySelectorAll('ul.answers li .text')].map((n) => text(n))
    ).toEqual(['Only for B2B customers']);
    expect(
      topic.querySelector('ul[aria-label^="Notes on"] > li')!.classList
    ).not.toContain('done');
    expect(panelQuestions()).toEqual([]);
    buttonNamed(topic, 'Reopen').click();
    await flush(page);
    expect(status()).toBe('Open');
    expect(panelQuestions()).toEqual(['Do EU customers need a VAT number?']);
    expect(
      card(page.root, title).querySelectorAll('ul.answers li')
    ).toHaveLength(1);
  });

  it('answers an open question from the panel, and copies the open questions for Confluence', async () => {
    const written: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (t: string) => (written.push(t), Promise.resolve()),
      },
    });
    try {
      const page = await open('/meetings');
      const title = 'Tax ID validation for EU customers';
      for (const q of ['/q Who checks the number?', '/q Which countries?']) {
        type(card(page.root, title).querySelector('form textarea.line'), q);
        submit(card(page.root, title).querySelector('form'));
        await flush(page);
      }
      buttonNamed(page.root, 'Copy for Confluence').click();
      await flush(page);
      expect(written[0]).toContain(
        'h2. Open questions\n* Who checks the number\\?\n* Which countries\\?\n'
      );
      const panel = page.root.querySelector<HTMLElement>('ah-actions-panel')!;
      const first = panel.querySelector<HTMLElement>(
        'ul[aria-label="Open questions"] li'
      )!;
      expect(text(first)).toContain(title);
      buttonNamed(first, 'Answer').click();
      await flush(page);
      type(panel.querySelector('form input'), 'Finance, with VIES');
      submit(panel.querySelector('form'));
      await flush(page);
      expect(
        [
          ...panel.querySelectorAll('ul[aria-label="Open questions"] li .text'),
        ].map((n) => text(n))
      ).toEqual(['Which countries?']);
      const topic = card(page.root, title);
      expect(
        [...topic.querySelectorAll('ul.answers li .text')].map((n) => text(n))
      ).toEqual(['Finance, with VIES']);
      buttonNamed(page.root, 'Copy for Confluence').click();
      await flush(page);
      expect(written[1]).toContain(
        '* *Question (answered):* Who checks the number\\? _('
      );
      expect(written[1]).toContain('** Finance, with VIES _(');
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('puts the focus in the answer line when Answer is pressed, and back on Answer when the line is cancelled', async () => {
    const page = await open('/meetings');
    const title = 'Tax ID validation for EU customers';
    type(
      card(page.root, title).querySelector('form textarea.line'),
      '/q Who checks the number?'
    );
    submit(card(page.root, title).querySelector('form'));
    await flush(page);
    const panel = page.root.querySelector<HTMLElement>('ah-actions-panel')!;
    const question = () =>
      panel.querySelector<HTMLElement>('ul[aria-label="Open questions"] li')!;
    buttonNamed(question(), 'Answer').click();
    await flush(page);
    expect(document.activeElement).toBe(question().querySelector('form input'));
    buttonNamed(question(), 'Cancel').click();
    await flush(page);
    expect(question().querySelector('form')).toBeNull();
    expect(document.activeElement).toBe(buttonNamed(question(), 'Answer'));
  });

  it('shows the notes others take while the meeting runs, and stops reading once it ends', async () => {
    const page = await open('/meetings');
    const running = (
      call(page.server, 'GET', '/meetings?status=in_progress').body as {
        items: { id: string }[];
      }
    ).items[0]!;
    const meeting = call(page.server, 'GET', `/meetings/${running.id}`)
      .body as Meeting;
    const tax = meeting.topics.find(
      (t) => t.title === 'Tax ID validation for EU customers'
    )!;
    call(page.server, 'POST', `/meeting-topics/${tax.id}/notes`, {
      text: 'Written on another laptop',
    });
    expect(
      notesOf(card(page.root, 'Tax ID validation for EU customers'))
    ).toEqual([]);
    page.clock.advance(LIVE_POLL_MS);
    await flush(page);
    expect(
      notesOf(card(page.root, 'Tax ID validation for EU customers'))
    ).toEqual(['Written on another laptop']);

    call(page.server, 'POST', `/meetings/${running.id}/end`, { carryOver: [] });
    page.clock.advance(LIVE_POLL_MS);
    await flush(page);
    expect(text(page.root.querySelector('.identity .ah-tag'))).toBe('Ended');
    const reads = () =>
      page.requests.filter(
        (r) => r.method === 'GET' && r.path.endsWith(`/meetings/${running.id}`)
      ).length;
    const before = reads();
    page.clock.advance(3 * LIVE_POLL_MS);
    await flush(page);
    expect(reads()).toBe(before);
  });

  it('copies the open meeting as Confluence markup', async () => {
    const written: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (t: string) => (written.push(t), Promise.resolve()),
      },
    });
    try {
      const page = await open('/meetings');
      buttonNamed(page.root, 'Copy for Confluence').click();
      await flush(page);
      expect(written[0]).toContain('h1. Finance sync');
      expect(written[0]).toContain('h2. Topics');
      expect(
        TestBed.inject(ToastService)
          .toasts()
          .map((t) => t.text)
      ).toEqual(['Meeting copied as Confluence markup.']);
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it("says a meeting in the address doesn't exist", async () => {
    const page = await open('/meetings/0c1d2e3f-0000-4000-8000-000000000999');
    expect(
      text(page.root.querySelector('ah-meeting-view ah-banner'))
    ).toContain("This meeting doesn't exist");
  });

  it('drafts a user story from a topic and its notes, then creates it in Jira in one click', async () => {
    const page = await open('/meetings');
    const title = 'Late fees for enterprise accounts';
    buttonNamed(card(page.root, title), 'Turn into a user story').click();
    await flush(page);
    expect(text(dialog().querySelector('.ah-dialog__title'))).toBe(
      'Turn into a user story'
    );
    expect(
      dialog().querySelectorAll('input[type="checkbox"]:checked')
    ).toHaveLength(1);
    buttonNamed(dialog(), 'Draft it for me').click();
    await flush(page);
    const asked = page.requests.find(
      (r) => r.method === 'POST' && r.path.endsWith('/story-drafts')
    );
    expect(asked?.body).toEqual({ confirmSpend: true });
    expect(text(card(page.root, title).querySelector('.story .ah-tag'))).toBe(
      'Writing the story…'
    );

    // The simulated agent finishes; the page reads the drafts again on its own.
    page.clock.advance(Math.max(MOCK_DRAFT_MS, DRAFT_POLL_MS));
    await flush(page);
    const topic = card(page.root, title);
    expect(text(topic.querySelector('.story .ah-tag'))).toBe(
      'Story ready to check'
    );

    buttonNamed(topic, 'Check the story').click();
    await flush(page);
    expect(text(dialog().querySelector('.ah-dialog__title'))).toBe(
      'Check the user story'
    );
    expect(text(dialog().querySelector('article .ah-tag'))).toBe(
      'PROJ · Story'
    );
    expect(text(dialog())).toContain('Asked for by dev@ on');
    expect(dialog().querySelectorAll('article ol li').length).toBeGreaterThan(
      0
    );
    buttonNamed(dialog(), 'Create in Jira').click();
    await flush(page);

    const created = card(page.root, title);
    expect(text(created.querySelector('.story .ah-tag'))).toBe('In Jira');
    expect(text(created.querySelector('.story a'))).toMatch(/^PROJ-\d+$/);
    expect(
      page.requests.filter(
        (r) => r.method === 'POST' && r.path.endsWith('/create-issue')
      )
    ).toHaveLength(1);
  });

  it('says why no story was written and offers to try again', async () => {
    const page = await open('/meetings');
    const title = 'Late fees for enterprise accounts';
    buttonNamed(card(page.root, title), 'Turn into a user story').click();
    await flush(page);
    buttonNamed(dialog(), 'Draft it for me').click();
    await flush(page);
    const draftId = page.server.meetingDesk
      .listDrafts(page.server.meetingDesk.list('in_progress')[0]!.id)
      .at(0)!.id;
    page.server.meetingDesk.failDraft(
      draftId,
      'The reply was not a user story.'
    );
    page.clock.advance(DRAFT_POLL_MS);
    await flush(page);

    const topic = card(page.root, title);
    expect(text(topic.querySelector('.story .ah-tag'))).toBe(
      'Story not written'
    );
    buttonNamed(topic, 'See why').click();
    await flush(page);
    expect(text(dialog().querySelector('.ah-banner'))).toContain(
      'The reply was not a user story.'
    );
    expect(buttonNamed(dialog(), 'Create in Jira').disabled).toBe(true);
    buttonNamed(dialog(), 'Try again').click();
    await flush(page);
    expect(text(card(page.root, title).querySelector('.story .ah-tag'))).toBe(
      'Writing the story…'
    );
  });

  it('grills: asks the questions one at a time, sends the answers once, then shows the story written from them', async () => {
    const page = await open('/meetings');
    const title = 'Late fees for enterprise accounts';
    buttonNamed(card(page.root, title), 'Turn into a user story').click();
    await flush(page);
    dialog()
      .querySelector<HTMLInputElement>('input[name="story-mode"]')!
      .click();
    await flush(page);
    buttonNamed(dialog(), 'Grill me').click();
    await flush(page);
    expect(
      page.requests.find(
        (r) => r.method === 'POST' && r.path.endsWith('/story-drafts')
      )?.body
    ).toEqual({ confirmSpend: true, mode: 'grill' });
    expect(text(card(page.root, title).querySelector('.story .ah-tag'))).toBe(
      'Finding questions…'
    );

    page.clock.advance(Math.max(MOCK_DRAFT_MS, DRAFT_POLL_MS));
    await flush(page);
    const topic = card(page.root, title);
    expect(text(topic.querySelector('.story .ah-tag'))).toBe(
      'Questions to answer'
    );
    buttonNamed(topic, 'Answer questions').click();
    await flush(page);
    expect(text(dialog().querySelector('.ah-dialog__title'))).toBe('Grill me');
    expect(text(dialog().querySelector('.progress strong'))).toBe(
      'Question 1 of 2'
    );
    expect(buttonNamed(dialog(), 'Next question').disabled).toBe(true);
    const answers = () => [
      ...dialog().querySelectorAll<HTMLInputElement>(
        'input[name="grill-answer"]'
      ),
    ];
    expect(answers()).toHaveLength(4);
    expect(text(dialog().querySelector('fieldset .ah-tag'))).toBe(
      'Recommended'
    );
    answers()[1]!.click();
    await flush(page);
    buttonNamed(dialog(), 'Next question').click();
    await flush(page);
    expect(text(dialog().querySelector('.progress strong'))).toBe(
      'Question 2 of 2'
    );
    expect(text(dialog().querySelector('.answered li strong'))).toBe(
      'Every user'
    );
    answers()[3]!.click();
    await flush(page);
    expect(buttonNamed(dialog(), /^Write the story/).disabled).toBe(true);
    const box = dialog().querySelector('textarea')!;
    box.value = 'Keep it, and ask finance.';
    box.dispatchEvent(new Event('input'));
    await flush(page);
    expect(page.requests.some((r) => r.path.endsWith('/answers'))).toBe(false);
    buttonNamed(dialog(), /^Write the story/).click();
    await flush(page);
    expect(
      page.requests
        .filter((r) => r.method === 'POST' && r.path.endsWith('/answers'))
        .map((r) => r.body)
    ).toEqual([
      {
        confirmSpend: true,
        answers: [
          { questionId: 'Q1', choice: 'option', option: 1 },
          {
            questionId: 'Q2',
            choice: 'own',
            text: 'Keep it, and ask finance.',
          },
        ],
        budgetNanoAiu: 5_000_000_000,
      },
    ]);
    expect(text(card(page.root, title).querySelector('.story .ah-tag'))).toBe(
      'Writing the story…'
    );

    page.clock.advance(Math.max(MOCK_DRAFT_MS, DRAFT_POLL_MS));
    await flush(page);
    buttonNamed(card(page.root, title), 'Check the story').click();
    await flush(page);
    expect(text(dialog().querySelector('article'))).toContain('Your answers');
    expect(text(dialog().querySelector('article'))).toContain(
      'Keep it, and ask finance.'
    );
  });

  it('grills a story already written, and "Stop and write the story now" leaves every question open', async () => {
    const page = await open('/meetings');
    const title = 'Late fees for enterprise accounts';
    buttonNamed(card(page.root, title), 'Turn into a user story').click();
    await flush(page);
    buttonNamed(dialog(), 'Draft it for me').click();
    await flush(page);
    page.clock.advance(Math.max(MOCK_DRAFT_MS, DRAFT_POLL_MS));
    await flush(page);
    buttonNamed(card(page.root, title), 'Check the story').click();
    await flush(page);
    buttonNamed(dialog(), 'Grill me on it').click();
    await flush(page);
    expect(
      page.requests
        .filter((r) => r.method === 'POST' && r.path.endsWith('/story-drafts'))
        .map((r) => r.body)
    ).toEqual([{ confirmSpend: true }, { confirmSpend: true, mode: 'grill' }]);
    expect(text(dialog().querySelector('ah-banner'))).toContain(
      'First Mate is finding questions to ask you'
    );

    page.clock.advance(Math.max(MOCK_DRAFT_MS, DRAFT_POLL_MS));
    await flush(page);
    expect(text(dialog().querySelector('ah-banner'))).toContain(
      'First Mate has questions'
    );
    buttonNamed(dialog(), 'Answer the questions').click();
    await flush(page);
    expect(text(dialog().querySelector('.ah-dialog__title'))).toBe('Grill me');
    buttonNamed(dialog(), 'Stop and write the story now').click();
    await flush(page);
    expect(
      page.requests.find(
        (r) => r.method === 'POST' && r.path.endsWith('/answers')
      )?.body
    ).toEqual({
      confirmSpend: true,
      answers: [],
      budgetNanoAiu: 5_000_000_000,
    });
  });

  it('discards a grill from its questions, so the topic can be drafted again', async () => {
    const page = await open('/meetings');
    const title = 'Late fees for enterprise accounts';
    buttonNamed(card(page.root, title), 'Turn into a user story').click();
    await flush(page);
    dialog()
      .querySelector<HTMLInputElement>('input[name="story-mode"]')!
      .click();
    await flush(page);
    buttonNamed(dialog(), 'Grill me').click();
    await flush(page);
    page.clock.advance(Math.max(MOCK_DRAFT_MS, DRAFT_POLL_MS));
    await flush(page);
    buttonNamed(card(page.root, title), 'Answer questions').click();
    await flush(page);
    buttonNamed(dialog(), 'Discard').click();
    await flush(page);
    expect(
      page.requests.filter((r) => r.method === 'DELETE').map((r) => r.path)
    ).toHaveLength(1);
    expect(page.requests.some((r) => r.path.endsWith('/answers'))).toBe(false);
    expect(
      buttonNamed(card(page.root, title), 'Turn into a user story')
    ).toBeDefined();
  });

  it('edits the drafted story by hand before creating it, and Jira gets the story as edited', async () => {
    const page = await open('/meetings');
    const title = 'Late fees for enterprise accounts';
    buttonNamed(card(page.root, title), 'Turn into a user story').click();
    await flush(page);
    buttonNamed(dialog(), 'Draft it for me').click();
    await flush(page);
    page.clock.advance(Math.max(MOCK_DRAFT_MS, DRAFT_POLL_MS));
    await flush(page);
    buttonNamed(card(page.root, title), 'Check the story').click();
    await flush(page);

    const editOf = (name: string) => {
      const button = dialog().querySelector<HTMLButtonElement>(
        `button[aria-label="Edit ${name}"]`
      );
      if (button === null) throw new Error(`no Edit for ${name}`);
      return button;
    };
    const puts = () =>
      page.requests.filter(
        (r) => r.method === 'PUT' && r.path.endsWith('/story')
      );

    // Only the section being edited turns into its field; Esc puts it back unchanged, and the dialog stays open.
    editOf('title').click();
    await flush(page);
    const titleField = fieldNamed(dialog(), 'Title');
    expect(document.activeElement).toBe(titleField);
    expect(dialog().querySelectorAll('textarea, input')).toHaveLength(1);
    expect(buttonNamed(dialog(), 'Create in Jira').disabled).toBe(true);
    expect(dialog().querySelector('button[aria-label^="Edit "]')).toBeNull();
    type(titleField, 'Something else');
    titleField.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    await flush(page);
    expect(dialog().querySelectorAll('textarea, input')).toHaveLength(0);
    expect(document.activeElement).toBe(editOf('title'));
    expect(puts()).toHaveLength(0);

    // A blank title or no criterion is refused before anything is sent.
    editOf('title').click();
    await flush(page);
    type(fieldNamed(dialog(), 'Title'), '   ');
    buttonNamed(dialog(), 'Save').click();
    await flush(page);
    expect(text(dialog())).toContain('This is required.');
    type(
      fieldNamed(dialog(), 'Title'),
      '  Charge late fees on overdue invoices '
    );

    // A save that fails keeps the section open with the typed text, and says why.
    page.server.switches.failNext = 503;
    buttonNamed(dialog(), 'Save').click();
    await flush(page);
    expect(puts()).toHaveLength(1);
    expect(fieldNamed(dialog(), 'Title').value).toBe(
      '  Charge late fees on overdue invoices '
    );
    expect(dialog().querySelector('[role="alert"]')).not.toBeNull();

    buttonNamed(dialog(), 'Save').click();
    await flush(page);
    expect(puts()).toHaveLength(2);
    expect(text(dialog().querySelector('article h3'))).toBe(
      'Charge late fees on overdue invoices'
    );

    editOf('acceptance criteria').click();
    await flush(page);
    const criteria = fieldNamed(dialog(), 'Acceptance criteria');
    type(criteria, '\n  \n');
    buttonNamed(dialog(), 'Save').click();
    await flush(page);
    expect(text(dialog())).toContain('Write at least one, one per line.');
    type(
      criteria,
      'Only enterprise accounts get a fee.\n\nFinance approves each waiver.'
    );
    criteria.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        ctrlKey: true,
        bubbles: true,
      })
    );
    await flush(page);

    expect(puts()).toHaveLength(3);
    expect(puts()[2]?.body).toMatchObject({
      title: 'Charge late fees on overdue invoices',
      acceptanceCriteria: [
        'Only enterprise accounts get a fee.',
        'Finance approves each waiver.',
      ],
    });
    expect(
      [...dialog().querySelectorAll('article ol li')].map((li) => text(li))
    ).toEqual([
      'Only enterprise accounts get a fee.',
      'Finance approves each waiver.',
    ]);
    expect(text(dialog())).toContain('Edited by dev@ on');

    buttonNamed(dialog(), 'Create in Jira').click();
    await flush(page);
    const meetingId = page.server.meetingDesk.list('in_progress')[0]!.id;
    const created = page.server.meetingDesk.listDrafts(meetingId)[0]!;
    expect([created.status, created.story?.title]).toEqual([
      'created',
      'Charge late fees on overdue invoices',
    ]);
  });

  it('does not create a story until the series has a Jira project, and lets the person set it from the review', async () => {
    const page = await open('/meetings', (server) => {
      const series = server.meetingDesk.listSeries()[0]!;
      server.meetingDesk.updateSeries(series.id, { jiraProjectKey: null });
    });
    expect(text(page.root.querySelector('.identity .jira .ah-hint'))).toBe(
      'Stories from this series are not created in Jira yet'
    );
    const title = 'Late fees for enterprise accounts';
    buttonNamed(card(page.root, title), 'Turn into a user story').click();
    await flush(page);
    buttonNamed(dialog(), 'Draft it for me').click();
    await flush(page);
    page.clock.advance(Math.max(MOCK_DRAFT_MS, DRAFT_POLL_MS));
    await flush(page);
    buttonNamed(card(page.root, title), 'Check the story').click();
    await flush(page);
    expect(buttonNamed(dialog(), 'Create in Jira').disabled).toBe(true);
    expect(text(dialog().querySelector('ah-banner'))).toContain(
      'This series has no Jira project yet'
    );
  });

  describe('Create in Confluence', () => {
    /** The parent page cards in the open dialog: their title and where they sit. */
    const parents = () =>
      [...dialog().querySelectorAll('.ah-choice')].map(
        (c) =>
          `${text(c.querySelector('b'))} — ${text(c.querySelector('.ah-choice__desc'))}`
      );
    const pick = (title: string) => {
      const found = [
        ...dialog().querySelectorAll<HTMLLabelElement>('.ah-choice'),
      ].find((c) => text(c.querySelector('b')) === title);
      if (found === undefined) throw new Error(`no page ${title}`);
      found.querySelector('input')!.click();
    };
    const checked = () =>
      text(
        dialog()
          .querySelector('.ah-choice input:checked')
          ?.closest('.ah-choice')
          ?.querySelector('b')
      );

    it('finds a parent page, creates the page with the meeting, then links to it; the series remembers the parent', async () => {
      const page = await open('/meetings');
      const header = () => page.root.querySelector('.header')!;
      buttonNamed(header(), 'Create in Confluence').click();
      await flush(page);
      expect(text(dialog().querySelector('[role="status"]'))).toBe(
        '4 pages changed lately.'
      );
      expect(parents()).toContain(
        'Finance sync notes — Project › Project home › Meeting notes'
      );
      expect(buttonNamed(dialog(), 'Create page').disabled).toBe(true);
      const title = fieldNamed(dialog(), 'Title');
      expect(title.value).toMatch(/^Finance sync · .+ \d{4}$/);

      type(fieldNamed(dialog(), 'Find the parent page'), 'fin no');
      await flush(page);
      expect(text(dialog().querySelector('[role="status"]'))).toBe(
        'Looking for pages…'
      );
      page.clock.advance(SEARCH_PAUSE_MS);
      await flush(page);
      expect(text(dialog().querySelector('[role="status"]'))).toBe(
        '1 page matches.'
      );
      pick('Finance sync notes');
      await flush(page);
      type(title, 'Finance sync minutes');
      await flush(page);
      buttonNamed(dialog(), 'Create page').click();
      await flush(page);

      expect(document.querySelector('.cdk-overlay-container .ah-dialog')).toBe(
        null
      );
      const sent = page.requests.find((r) =>
        r.path.endsWith('/confluence-page')
      )!;
      expect(sent.body).toMatchObject({
        parentId: '100003',
        title: 'Finance sync minutes',
        body: expect.stringContaining('h1. Finance sync'),
      });
      const link = header().querySelector<HTMLAnchorElement>('a[ahButton]')!;
      expect(text(link)).toBe('Open in Confluence');
      expect(link.href).toMatch(/pageId=\d+$/);
      expect(link.target).toBe('_blank');
      expect(link.rel).toContain('noopener');
      expect(() => buttonNamed(header(), 'Create in Confluence')).toThrow();
      expect(
        TestBed.inject(ToastService)
          .toasts()
          .map((t) => t.text)
      ).toContain('Page “Finance sync minutes” created in Confluence.');

      page.root
        .querySelector<HTMLAnchorElement>('aside ul:nth-of-type(2) a.line')!
        .click();
      await flush(page);
      const composer =
        page.root.querySelector<HTMLElement>('ah-topic-composer')!;
      type(composer.querySelector('#topic-title'), 'Supplier prices');
      submit(composer.querySelector('form'));
      await flush(page);
      buttonNamed(header(), 'Create in Confluence').click();
      await flush(page);
      expect(checked()).toBe('Finance sync notes');
      expect(buttonNamed(dialog(), 'Create page').disabled).toBe(false);
    });

    it('says Confluence is not connected and where an admin connects it', async () => {
      const page = await open('/meetings', (server) => {
        server.meetingDesk.confluenceConnected = false;
      });
      buttonNamed(
        page.root.querySelector('.header')!,
        'Create in Confluence'
      ).click();
      await flush(page);
      const banner = dialog().querySelector('ah-banner')!;
      expect(text(banner)).toContain("Confluence isn't connected");
      expect(banner.querySelector('a')?.getAttribute('href')).toBe(
        '/settings/confluence'
      );
      expect(parents()).toEqual([]);
    });

    it('keeps the dialog open with the reason when Confluence refuses the title', async () => {
      const page = await open('/meetings');
      buttonNamed(
        page.root.querySelector('.header')!,
        'Create in Confluence'
      ).click();
      await flush(page);
      pick('Meeting notes');
      type(fieldNamed(dialog(), 'Title'), 'Release notes');
      await flush(page);
      buttonNamed(dialog(), 'Create page').click();
      await flush(page);
      expect(text(dialog().querySelector('ah-banner'))).toContain(
        'Space PROJ already has a page called "Release notes"'
      );
      expect(fieldNamed(dialog(), 'Title').value).toBe('Release notes');
    });
  });
});

describe('Meetings empty states', () => {
  const actor = 'alex@example.com';
  /** The seeded Finance sync meetings: next week's planned one, today's running one and last week's. */
  const seeded = (server: MockAhoyServer) => {
    const [planned, running, past] = server.meetingDesk.list();
    return { planned: planned!, running: running!, past: past! };
  };

  it('explains meetings on the first use, and opens New meeting with a new series for New weekly series', async () => {
    const page = await open(
      '/meetings',
      (server) =>
        void server.meetingDesk.createSeries(actor, {
          name: 'Ops review',
          stakeholders: [],
        }),
      { seed: false }
    );
    expect(text(page.root.querySelector('aside .empty'))).toBe(
      'Your meetings will be listed here.'
    );
    const empty = page.root.querySelector<HTMLElement>('.ah-empty--page')!;
    expect(text(empty.querySelector('.ah-empty__title'))).toBe(
      'No meetings yet'
    );
    expect(text(empty)).toContain(
      'In a series, open topics move on to the next meeting when one ends.'
    );
    expect(
      [...empty.querySelectorAll('.ah-empty__actions button')].map((b) =>
        text(b)
      )
    ).toEqual(['New meeting', 'New weekly series']);
    const series = page.server.meetingDesk.listSeries()[0]!;

    expect(series.name).toBe('Ops review');
    const repeats = () =>
      text(dialog().querySelector('.choices [aria-pressed="true"]')).replace(
        /^✓\s*/,
        ''
      );

    buttonNamed(empty, 'New meeting').click();
    await flush(page);
    expect(repeats()).toBe('Does not repeat');
    expect(dialog().querySelector('.summary')).toBeNull();
    document.querySelector('.cdk-overlay-container')?.replaceChildren();

    buttonNamed(empty, 'New weekly series').click();
    await flush(page);
    expect(repeats()).toBe('Every week');
    expect(text(dialog().querySelector('.summary'))).toMatch(/↻ Every /);
  });

  it('says when the last meeting was when nothing is planned, and plans the next one a cadence later', async () => {
    const page = await open('/meetings', (server) => {
      const { planned, running } = seeded(server);
      // A series left with nothing planned (as before Ahoy kept the next session planned): close both sessions while
      // it does not repeat, then give it its cadence back.
      const series = server.meetingDesk.listSeries()[0]!;
      server.meetingDesk.updateSeries(series.id, { cadenceDays: null });
      server.meetingDesk.cancel(actor, planned.id, []);
      server.meetingDesk.end(actor, running.id, []);
      server.meetingDesk.updateSeries(series.id, { cadenceDays: 7 });
    });
    const { running } = (() => {
      const [, r] = page.server.meetingDesk.list();
      return { running: r! };
    })();
    buttonNamed(page.root.querySelector('aside .views')!, 'Upcoming').click();
    await flush(page);
    const nothing = page.root.querySelector<HTMLElement>('aside .nothing')!;
    expect(text(nothing)).toContain('Nothing scheduled');
    expect(text(nothing)).toContain(
      `The last meeting was Finance sync on ${meetingDay(running.startsAt)}.`
    );
    expect(nothing.querySelector('a')?.getAttribute('href')).toBe(
      `/meetings/${running.id}`
    );
    expect(buttonNamed(nothing, 'See past meetings (3)')).toBeTruthy();

    buttonNamed(nothing, 'Schedule next Finance sync').click();
    await flush(page);
    const next = page.server.meetingDesk
      .list('planned')
      .find((m) => m.startsAt > running.startsAt)!;
    expect(next.startsAt).toBe('2026-10-13T09:40:00.000Z');
    expect(next.endsAt).toBe('2026-10-13T10:40:00.000Z');
    expect(TestBed.inject(Router).url).toBe(`/meetings/${next.id}`);
  });

  it('opens New meeting with the series chosen to schedule the next one when the series has no cadence', async () => {
    const page = await open(
      '/meetings',
      (server) => {
        const series = server.meetingDesk.createSeries(actor, {
          name: 'Ops review',
          stakeholders: [],
        });
        const met = server.meetingDesk.create(actor, {
          seriesId: series.id,
          startsAt: '2026-10-05T09:00:00.000Z',
        });
        server.meetingDesk.end(actor, met.id, []);
      },
      { seed: false }
    );
    buttonNamed(page.root.querySelector('aside .views')!, 'Upcoming').click();
    await flush(page);
    const before = page.server.meetingDesk.list().length;
    buttonNamed(
      page.root.querySelector('aside .nothing')!,
      'Schedule next Ops review'
    ).click();
    await flush(page);
    expect(text(dialog().querySelector('h2'))).toBe(
      'Add a session to Ops review'
    );
    expect(dialog().querySelector('input[formcontrolname="name"]')).toBeNull();
    expect(page.server.meetingDesk.list()).toHaveLength(before);
  });

  it('shows past meetings from the nothing-scheduled line', async () => {
    const page = await open('/meetings', (server) => {
      const { planned, running } = seeded(server);
      const series = server.meetingDesk.listSeries()[0]!;
      server.meetingDesk.updateSeries(series.id, { cadenceDays: null });
      server.meetingDesk.cancel(actor, planned.id, []);
      server.meetingDesk.end(actor, running.id, []);
    });
    const views = page.root.querySelector('aside .views')!;
    buttonNamed(views, 'Upcoming').click();
    await flush(page);
    buttonNamed(
      page.root.querySelector('aside .nothing')!,
      'See past meetings (3)'
    ).click();
    await flush(page);
    expect(text(views.querySelector('[aria-pressed="true"]'))).toBe('Past');
  });

  it('offers to carry over what the previous meeting left open into a meeting with no topics', async () => {
    let plannedId = '';
    const page = await open('/meetings', (server) => {
      const { planned, running } = seeded(server);
      plannedId = planned.id;
      const tax = server.meetingDesk
        .get(running.id)
        .topics.find((t) => t.title === 'Tax ID validation for EU customers')!;
      server.meetingDesk.addNote(actor, tax.id, {
        text: 'Check the VIES service',
        kind: 'action',
        owner: 'Sam',
      });
      server.meetingDesk.addNote(actor, tax.id, {
        text: 'Which countries first?',
        kind: 'question',
      });
    });
    const running = page.server.meetingDesk.list('in_progress')[0]!;
    await page.harness.navigateByUrl(`/meetings/${plannedId}`);
    await flush(page);
    const open_ = page.root.querySelector<HTMLElement>('.still-open')!;
    expect(text(open_.querySelector('h2'))).toBe(
      `Still open from ${meetingDay(running.startsAt)}`
    );
    const rows = [...open_.querySelectorAll('li')];
    expect(rows).toHaveLength(1);
    expect(text(rows[0])).toContain('Tax ID validation for EU customers');
    expect(
      [...rows[0]!.querySelectorAll('.ah-tag')].map((t) => text(t))
    ).toEqual(['1 action open', '1 question']);

    buttonNamed(rows[0]!, 'Carry over').click();
    await flush(page);
    expect(titles(page.root)).toEqual(['Tax ID validation for EU customers']);
    expect(page.root.querySelector('.still-open')).toBeNull();
    expect(
      page.server.meetingDesk.get(plannedId).topics.map((t) => t.title)
    ).toEqual(['Tax ID validation for EU customers']);
  });

  it('lists what a closed previous meeting left open without offering to move it', async () => {
    let plannedId = '';
    const page = await open('/meetings', (server) => {
      const { planned, running } = seeded(server);
      plannedId = planned.id;
      const tax = server.meetingDesk
        .get(running.id)
        .topics.find((t) => t.title === 'Tax ID validation for EU customers')!;
      server.meetingDesk.addNote(actor, tax.id, {
        text: 'Check the VIES service',
        kind: 'action',
      });
      server.meetingDesk.end(actor, running.id, []);
    });
    await page.harness.navigateByUrl(`/meetings/${plannedId}`);
    await flush(page);
    const open_ = page.root.querySelector<HTMLElement>('.still-open')!;
    expect(text(open_)).toContain('Tax ID validation for EU customers');
    expect([...open_.querySelectorAll('button')].map((b) => text(b))).toEqual(
      []
    );
    expect(text(open_)).toContain('That meeting is closed');
  });

  it('says an ended meeting had no notes, and lists its topics instead of cards', async () => {
    let id = '';
    const page = await open('/meetings', (server) => {
      id = server.meetingDesk.create(actor, {
        title: 'Quiet review',
        startsAt: '2026-10-05T09:00:00.000Z',
      }).id;
      server.meetingDesk.addTopic(actor, id, {
        title: 'Budget',
        raisedBy: 'us',
      });
      server.meetingDesk.addTopic(actor, id, {
        title: 'Hiring',
        raisedBy: 'us',
      });
      server.meetingDesk.end(actor, id, []);
    });
    await page.harness.navigateByUrl(`/meetings/${id}`);
    await flush(page);
    const empty = page.root.querySelector('.ah-empty--page');
    expect(text(empty?.querySelector('.ah-empty__title'))).toBe(
      'No notes were taken in this meeting'
    );
    expect(text(empty)).toContain(
      '2 topics were on the list, with no notes under them.'
    );
    expect(empty?.querySelector('button')).toBeNull();
    expect(page.root.querySelector('ah-topic-card')).toBeNull();
    expect(
      [...page.root.querySelectorAll('.silent-topics li')].map((li) => text(li))
    ).toEqual(['Budget no notes', 'Hiring no notes']);
  });

  it('makes the line for the first note of a topic its empty state, light until it is used', async () => {
    const page = await open('/meetings');
    const quiet = card(page.root, 'Tax ID validation for EU customers');
    const busy = card(page.root, 'Overdue invoice reminders');
    expect(text(quiet.querySelector('.no-notes'))).toBe('· no notes yet');
    expect(busy.querySelector('.no-notes')).toBeNull();
    const form = quiet.querySelector<HTMLFormElement>('form')!;
    const line = form.querySelector<HTMLTextAreaElement>('textarea')!;
    expect(form.classList).toContain('first');
    expect(form.classList).toContain('collapsed');
    expect(line.placeholder).toBe('Write a note…');
    expect(form.querySelector('.first-hint')).toBeNull();

    line.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    page.harness.detectChanges();
    expect(form.classList).not.toContain('collapsed');
    expect(line.placeholder).toBe(
      'Write the first note. What was said, decided or agreed?'
    );
    expect(text(form.querySelector('.first-hint'))).toBe(
      'Enter adds it · Shift+Enter for a new line · /d /a /q for a decision, action or question'
    );

    line.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    page.harness.detectChanges();
    expect(form.classList).toContain('collapsed');
    expect(busy.querySelector('form')!.classList).not.toContain('first');
  });
});

describe('Meeting series', () => {
  const seeded = (server: MockAhoyServer) => {
    const [planned, running, past] = server.meetingDesk.list();
    return { planned: planned!, running: running!, past: past! };
  };
  const DAY_MS = 86_400_000;
  /** The radio of a choice card, by its title. */
  const choice = (title: string): HTMLInputElement =>
    [...dialog().querySelectorAll<HTMLLabelElement>('label.ah-choice')]
      .find((l) => text(l.querySelector('b')) === title)!
      .querySelector('input')!;

  it('keeps the next session of a series in Upcoming when one is marked done with no topic moved', async () => {
    let plannedId = '';
    let plannedAt = '';
    const page = await open('/meetings', (server) => {
      const { planned } = seeded(server);
      plannedId = planned.id;
      plannedAt = planned.startsAt;
    });
    await page.harness.navigateByUrl(`/meetings/${plannedId}`);
    await flush(page);
    buttonNamed(page.root.querySelector('.header')!, 'Mark done').click();
    await flush(page);
    buttonNamed(dialog(), /^Mark done/).click();
    await flush(page);

    const after = page.server.meetingDesk
      .list('planned')
      .filter((m) => m.startsAt > plannedAt);
    expect(after.map((m) => m.startsAt)).toEqual([
      new Date(Date.parse(plannedAt) + 7 * DAY_MS).toISOString(),
    ]);
    buttonNamed(page.root.querySelector('aside .views')!, 'Upcoming').click();
    await flush(page);
    const lines = [...page.root.querySelectorAll('aside a.line')];
    expect(
      lines.some((a) => a.getAttribute('href') === `/meetings/${after[0]!.id}`)
    ).toBe(true);
  });

  it('plans a meeting that repeats every two weeks as a series, with its end time and the time zone', async () => {
    const page = await open('/meetings');
    buttonNamed(
      page.root.querySelector('ah-page-header')!,
      'New meeting'
    ).click();
    await flush(page);
    const field = (name: string) =>
      dialog().querySelector<HTMLInputElement>(`[formcontrolname="${name}"]`);
    type(field('name'), 'Pricing council');
    type(field('date'), '2026-10-20');
    type(field('time'), '14:00');
    type(field('endTime'), '15:00');
    buttonNamed(dialog().querySelector('.choices')!, 'Every 2 weeks').click();
    await flush(page);
    expect(text(dialog().querySelector('.summary'))).toContain(
      '↻ Every 2 weeks, Tue 14:00–15:00, from Tue 20 Oct'
    );
    expect(
      [...dialog().querySelectorAll('.summary li')].map((li) => text(li))
    ).toEqual(['Tue 20 Oct', 'Tue 3 Nov', 'Tue 17 Nov']);
    buttonNamed(dialog(), 'Plan meeting').click();
    await flush(page);

    const series = page.requests.find(
      (r) => r.method === 'POST' && r.path.endsWith('/meeting-series')
    )!;
    expect(series.body).toMatchObject({
      name: 'Pricing council',
      cadenceDays: 14,
    });
    expect(typeof (series.body as { timeZone?: unknown }).timeZone).toBe(
      'string'
    );
    const created = page.server.meetingDesk
      .listSeries()
      .find((x) => x.name === 'Pricing council')!;
    const meeting = page.requests.find(
      (r) => r.method === 'POST' && r.path.endsWith('/meetings')
    )!;
    expect(meeting.body).toEqual({
      seriesId: created.id,
      startsAt: new Date('2026-10-20T14:00').toISOString(),
      endsAt: new Date('2026-10-20T15:00').toISOString(),
    });
    expect(created.startsAt).toBe(new Date('2026-10-20T14:00').toISOString());
    expect(text(page.root.querySelector('ah-meeting-view h2.title'))).toBe(
      'Pricing council'
    );
  });

  it('refuses an end time before the start time', async () => {
    const page = await open('/meetings');
    buttonNamed(
      page.root.querySelector('ah-page-header')!,
      'New meeting'
    ).click();
    await flush(page);
    const field = (name: string) =>
      dialog().querySelector<HTMLInputElement>(`[formcontrolname="${name}"]`);
    type(field('name'), 'Pricing council');
    type(field('time'), '14:00');
    type(field('endTime'), '13:00');
    buttonNamed(dialog(), 'Plan meeting').click();
    await flush(page);
    expect(text(dialog())).toContain(
      'The end time must be after the start time'
    );
    expect(page.requests.filter((r) => r.method === 'POST')).toEqual([]);
  });

  it('moves only one session of a series, leaving the series and its rhythm as they are', async () => {
    let plannedId = '';
    const page = await open('/meetings', (server) => {
      plannedId = seeded(server).planned.id;
    });
    await page.harness.navigateByUrl(`/meetings/${plannedId}`);
    await flush(page);
    const before = page.server.meetingDesk.listSeries()[0]!;
    buttonNamed(page.root.querySelector('.header .actions')!, 'Edit').click();
    await flush(page);
    expect(text(dialog().querySelector('h2'))).toBe('Edit Finance sync');
    choice('Only this session').click();
    await flush(page);
    type(
      dialog().querySelector<HTMLInputElement>('[formcontrolname="time"]'),
      '07:00'
    );
    type(
      dialog().querySelector<HTMLInputElement>('[formcontrolname="endTime"]'),
      '08:00'
    );
    buttonNamed(dialog(), 'Save changes').click();
    await flush(page);

    const patch = page.requests.find((r) => r.method === 'PATCH')!;
    expect(patch.path).toMatch(new RegExp(`/meetings/${plannedId}$`));
    expect(Object.keys(patch.body as object).sort()).toEqual([
      'endsAt',
      'startsAt',
    ]);
    const moved = page.server.meetingDesk.get(plannedId);
    expect(new Date(moved.startsAt).getHours()).toBe(7);
    expect(page.server.meetingDesk.listSeries()[0]).toEqual(before);
  });

  it('changes a series from a session on, and offers only the series for a change of rhythm', async () => {
    let plannedId = '';
    const page = await open('/meetings', (server) => {
      plannedId = seeded(server).planned.id;
    });
    await page.harness.navigateByUrl(`/meetings/${plannedId}`);
    await flush(page);
    const series = page.server.meetingDesk.listSeries()[0]!;
    buttonNamed(page.root.querySelector('.header .actions')!, 'Edit').click();
    await flush(page);
    expect(choice('This and the following sessions').checked).toBe(true);
    type(
      dialog().querySelector<HTMLInputElement>('[formcontrolname="title"]'),
      'Finance sync (PM)'
    );
    type(
      dialog().querySelector<HTMLInputElement>(
        '[formcontrolname="stakeholders"]'
      ),
      'priya@example.com, Ana@Example.com'
    );
    buttonNamed(dialog().querySelector('.choices')!, 'Every 2 weeks').click();
    await flush(page);
    expect(choice('Only this session').disabled).toBe(true);
    expect(text(dialog())).toContain(
      'How it repeats belongs to the series, so it cannot change for one session.'
    );
    buttonNamed(dialog(), 'Save changes').click();
    await flush(page);

    const patch = page.requests.find((r) => r.method === 'PATCH')!;
    expect(patch.path).toMatch(new RegExp(`/meeting-series/${series.id}$`));
    expect(patch.body).toMatchObject({
      fromMeetingId: plannedId,
      name: 'Finance sync (PM)',
      stakeholders: ['priya@example.com', 'ana@example.com'],
      cadenceDays: 14,
    });
    expect(patch.body).not.toHaveProperty('startsAt');
    expect(text(page.root.querySelector('ah-meeting-view h2.title'))).toBe(
      'Finance sync (PM)'
    );
    const past = page.server.meetingDesk
      .list('ended')
      .filter((m) => m.seriesId === series.id);
    expect(past.every((m) => m.title === 'Finance sync')).toBe(true);
  });

  it("shows a series' page with its rhythm, next session and sessions, and edits it from the next planned session", async () => {
    let seriesId = '';
    let plannedId = '';
    const page = await open('/meetings', (server) => {
      seriesId = server.meetingDesk.listSeries()[0]!.id;
      plannedId = seeded(server).planned.id;
    });
    await page.harness.navigateByUrl(`/meetings/series/${seriesId}`);
    await flush(page);
    expect(text(page.root.querySelector('ah-series-page h2.title'))).toBe(
      'Finance sync'
    );
    expect(text(page.root.querySelector('ah-series-page .rhythm'))).toMatch(
      /^↻ Every [A-Z][a-z]+day, \d{2}:\d{2}–\d{2}:\d{2}$/
    );
    expect(page.root.querySelectorAll('ah-series-page tbody tr').length).toBe(
      3
    );
    expect(
      [...page.root.querySelectorAll('ah-series-page tbody td:last-child')].map(
        (td) => text(td)
      )
    ).toEqual(['in progress', 'planned', 'done']);
    expect(text(page.root.querySelector('ah-series-page'))).toContain(
      'Stories go to PROJ'
    );

    buttonNamed(
      page.root.querySelector('ah-series-page')!,
      'Edit series'
    ).click();
    await flush(page);
    expect(text(dialog().querySelector('h2'))).toBe('Edit Finance sync');
    buttonNamed(dialog(), 'Save changes').click();
    await flush(page);
    const patch = page.requests.find((r) => r.method === 'PATCH')!;
    expect(patch.body).toMatchObject({ fromMeetingId: plannedId });
  });

  it('stops a series repeating after a confirmation', async () => {
    let plannedId = '';
    const page = await open('/meetings', (server) => {
      plannedId = seeded(server).planned.id;
    });
    await page.harness.navigateByUrl(`/meetings/${plannedId}`);
    await flush(page);
    buttonNamed(page.root.querySelector('.header .actions')!, 'Edit').click();
    await flush(page);
    buttonNamed(dialog(), 'Stop repeating…').click();
    await flush(page);
    expect(text(dialog().querySelector('.stop'))).toContain(
      'No new session is planned after the ones already planned.'
    );
    expect(page.requests.filter((r) => r.method === 'PATCH')).toEqual([]);
    buttonNamed(dialog().querySelector('.stop')!, 'Stop repeating').click();
    await flush(page);
    const patch = page.requests.find((r) => r.method === 'PATCH')!;
    expect(patch.body).toEqual({ cadenceDays: null });
    expect(page.server.meetingDesk.listSeries()[0]!.cadenceDays).toBeNull();
  });

  it('edits a series that does not repeat without making it weekly, and renames it only when the title changed', async () => {
    let plannedId = '';
    const page = await open('/meetings', (server) => {
      const { planned } = seeded(server);
      plannedId = planned.id;
      server.meetingDesk.updateSeries(planned.seriesId!, { cadenceDays: null });
      server.meetingDesk.update('alex@example.com', planned.id, {
        title: 'Finance sync (extra)',
      });
    });
    await page.harness.navigateByUrl(`/meetings/${plannedId}`);
    await flush(page);
    buttonNamed(page.root.querySelector('.header .actions')!, 'Edit').click();
    await flush(page);
    expect(text(dialog().querySelector('.choices [aria-pressed="true"]'))).toBe(
      '✓ Does not repeat'
    );
    expect(choice('Only this session').disabled).toBe(false);
    type(
      dialog().querySelector<HTMLInputElement>(
        '[formcontrolname="stakeholders"]'
      ),
      'maria@example.com'
    );
    choice('This and the following sessions').click();
    await flush(page);
    buttonNamed(dialog(), 'Save changes').click();
    await flush(page);
    const patch = page.requests.find((r) => r.method === 'PATCH')!;
    expect(patch.body).toMatchObject({
      fromMeetingId: plannedId,
      stakeholders: ['maria@example.com'],
    });
    expect(patch.body).not.toHaveProperty('cadenceDays');
    expect(patch.body).not.toHaveProperty('name');
  });

  it('edits a series with nothing planned from its page', async () => {
    let seriesId = '';
    const page = await open('/meetings', (server) => {
      seriesId = server.meetingDesk.createSeries('alex@example.com', {
        name: 'Vendor check-in',
      }).id;
    });
    await page.harness.navigateByUrl(`/meetings/series/${seriesId}`);
    await flush(page);
    buttonNamed(
      page.root.querySelector('ah-series-page')!,
      'Edit series'
    ).click();
    await flush(page);
    expect(text(dialog().querySelector('h2'))).toBe('Edit Vendor check-in');
    type(
      dialog().querySelector<HTMLInputElement>('[formcontrolname="name"]'),
      'Vendor review'
    );
    buttonNamed(dialog().querySelector('.choices')!, 'Every week').click();
    await flush(page);
    buttonNamed(dialog(), 'Save changes').click();
    await flush(page);
    const patch = page.requests.find((r) => r.method === 'PATCH')!;
    expect(patch.body).toMatchObject({ name: 'Vendor review', cadenceDays: 7 });
    expect(patch.body).not.toHaveProperty('fromMeetingId');
    expect(text(page.root.querySelector('ah-series-page h2.title'))).toBe(
      'Vendor review'
    );
  });

  it('starts one series and plans its first session in it when a repeating meeting is planned', async () => {
    const page = await open('/meetings');
    buttonNamed(
      page.root.querySelector('ah-page-header')!,
      'New meeting'
    ).click();
    await flush(page);
    const field = (name: string) =>
      dialog().querySelector<HTMLInputElement>(`[formcontrolname="${name}"]`);
    type(field('name'), 'Pricing council');
    type(field('date'), '2026-10-20');
    buttonNamed(dialog().querySelector('.choices')!, 'Every week').click();
    await flush(page);
    buttonNamed(dialog(), 'Plan meeting').click();
    await flush(page);
    expect(
      page.requests.filter(
        (r) => r.method === 'POST' && r.path.endsWith('/meeting-series')
      )
    ).toHaveLength(1);
  });

  it('says the open actions of a series could not be loaded, rather than that there are none', async () => {
    let seriesId = '';
    const page = await open('/meetings', (server) => {
      seriesId = server.meetingDesk.listSeries()[0]!.id;
    });
    page.server.switches.failNext = 503;
    await page.harness.navigateByUrl(`/meetings/series/${seriesId}`);
    await flush(page);
    const panel = text(page.root.querySelector('ah-series-page'));
    expect(panel).toContain('The open actions could not be loaded');
    expect(panel).not.toContain('No open actions.');
  });

  it('tags a series session in Past with its rhythm, not with a count', async () => {
    const page = await open('/meetings');
    buttonNamed(page.root.querySelector('aside .views')!, 'Past').click();
    await flush(page);
    const tags = [...page.root.querySelectorAll('aside a.line')].map((a) =>
      text(a)
    );
    expect(tags.some((t) => /↻ every (0|2) /.test(t))).toBe(false);
  });

  it('makes a one-off meeting repeat from its Edit dialog, after saving its own changes', async () => {
    const page = await open('/meetings');
    buttonNamed(
      page.root.querySelector('ah-page-header')!,
      'New meeting'
    ).click();
    await flush(page);
    const field = (name: string) =>
      dialog().querySelector<HTMLInputElement>(`[formcontrolname="${name}"]`);
    type(field('name'), 'Pricing council');
    type(field('date'), '2026-10-20');
    buttonNamed(dialog(), 'Plan meeting').click();
    await flush(page);
    expect(
      page.root.querySelector('.header .ah-tag')?.textContent ?? ''
    ).not.toContain('↻');

    buttonNamed(page.root.querySelector('.header .actions')!, 'Edit').click();
    await flush(page);
    expect(text(dialog().querySelector('.choices [aria-pressed="true"]'))).toBe(
      '✓ Does not repeat'
    );
    type(
      dialog().querySelector<HTMLInputElement>('[formcontrolname="time"]'),
      '15:00'
    );
    type(
      dialog().querySelector<HTMLInputElement>('[formcontrolname="endTime"]'),
      '16:00'
    );
    buttonNamed(dialog().querySelector('.choices')!, 'Every week').click();
    await flush(page);
    buttonNamed(dialog(), 'Save changes').click();
    await flush(page);

    const calls = page.requests
      .filter((r) => r.method !== 'GET')
      .map((r) => `${r.method} ${r.path.replace(/[0-9a-f-]{36}/, ':id')}`);
    expect(calls.slice(-2)).toEqual([
      'PATCH /meetings/:id',
      'POST /meetings/:id/series',
    ]);
    const created = page.server.meetingDesk
      .listSeries()
      .find((x) => x.name === 'Pricing council')!;
    expect(created.cadenceDays).toBe(7);
    expect(created.startsAt).toBe(new Date('2026-10-20T15:00').toISOString());
  });

  it('plans the next session of a series that repeats when nothing is planned', async () => {
    let seriesId = '';
    const page = await open('/meetings', (server) => {
      const series = server.meetingDesk.createSeries('alex@example.com', {
        name: 'Vendor check-in',
      });
      seriesId = series.id;
      const first = server.meetingDesk.create('alex@example.com', {
        seriesId,
        startsAt: new Date(server.clock.now() - 20 * DAY_MS).toISOString(),
      });
      // No rhythm yet, so cancelling plans nothing; it is given one afterwards.
      server.meetingDesk.cancel('alex@example.com', first.id, []);
      server.meetingDesk.updateSeries(seriesId, { cadenceDays: 7 });
    });
    await page.harness.navigateByUrl(`/meetings/series/${seriesId}`);
    await flush(page);
    const before = page.server.meetingDesk
      .list('planned')
      .filter((m) => m.seriesId === seriesId);
    expect(before).toEqual([]);
    buttonNamed(
      page.root.querySelector('ah-series-page')!,
      'Plan next'
    ).click();
    await flush(page);
    const planned = page.server.meetingDesk
      .list('planned')
      .filter((m) => m.seriesId === seriesId);
    expect(planned).toHaveLength(1);
    expect(Date.parse(planned[0]!.startsAt)).toBeGreaterThan(page.clock.now());
  });

  it('adds an extra session to a series from its page', async () => {
    let seriesId = '';
    const page = await open('/meetings', (server) => {
      seriesId = server.meetingDesk.listSeries()[0]!.id;
    });
    await page.harness.navigateByUrl(`/meetings/series/${seriesId}`);
    await flush(page);
    buttonNamed(
      page.root.querySelector('ah-series-page')!,
      'Add session'
    ).click();
    await flush(page);
    expect(text(dialog().querySelector('h2'))).toBe(
      'Add a session to Finance sync'
    );
    type(
      dialog().querySelector<HTMLInputElement>('[formcontrolname="date"]'),
      '2026-12-01'
    );
    buttonNamed(dialog(), 'Add session').click();
    await flush(page);
    const created = page.requests.find(
      (r) => r.method === 'POST' && r.path.endsWith('/meetings')
    )!;
    expect(created.body).toMatchObject({ seriesId });
    expect(created.body).not.toHaveProperty('title');
    expect(
      page.requests.some(
        (r) => r.method === 'POST' && r.path.endsWith('/meeting-series')
      )
    ).toBe(false);
  });
});

describe('meetingLine', () => {
  const base = {
    id: 'm1',
    seriesId: null,
    seriesName: null,
    title: 'Finance sync',
    endsAt: null,
    stakeholders: [],
    startedAt: null,
    endedAt: null,
    openTopicCount: 0,
    createdBy: 'alex@example.com',
    createdByName: null,
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedBy: 'alex@example.com',
    updatedByName: null,
    updatedAt: '2026-10-01T10:00:00.000Z',
    jiraProjectKey: null,
    jiraIssueType: null,
    confluencePage: null,
    confluenceParent: null,
  } as const;

  it('says how many topics a meeting has, and that it is in progress when it runs', () => {
    const at = '2026-10-06T09:40:00.000Z';
    expect(
      meetingLine({
        ...base,
        startsAt: at,
        status: 'in_progress',
        topicCount: 1,
      })
    ).toMatchObject({
      sub: expect.stringMatching(/^\d{2}:\d{2} · in progress · 1 topic$/),
      live: true,
    });
    expect(
      meetingLine({ ...base, startsAt: at, status: 'ended', topicCount: 0 }).sub
    ).toBe(`${meetingDay(at)} · no topics`);
    expect(
      meetingLine({
        ...base,
        startsAt: at,
        status: 'cancelled',
        endedAt: at,
        topicCount: 0,
      }).sub
    ).toBe(`${meetingDay(at)} · cancelled · no topics`);
  });
});

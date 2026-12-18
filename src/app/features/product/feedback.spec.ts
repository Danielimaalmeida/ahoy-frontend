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
import { describe, expect, it } from 'vitest';
import {
  mockBackendInterceptor,
  provideMockBackend,
} from '@core/mock/mock-backend';
import { CurrentUser } from '@core/auth/current-user';
import { CLOCK, type Clock } from '@core/realtime/clock';
import type { ManualClock } from '@testing/mock-backend/clock';
import type { MockAhoyServer } from '@testing/mock-backend/server';
import { call, settle, testServer } from '@testing/mock-backend/spec-helpers';
import { PRODUCT_ROUTES } from './product.routes';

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
  readonly router: Router;
  readonly root: HTMLElement;
}

async function flush(harness: RouterTestingHarness): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await settle();
    harness.detectChanges();
    await harness.fixture.whenStable();
  }
}

async function open(
  url: string | ((server: MockAhoyServer) => string),
  prepare: (server: MockAhoyServer) => void = () => undefined
): Promise<Page> {
  const { server, clock } = testServer();
  prepare(server);
  const target = typeof url === 'string' ? url : url(server);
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
  const router = TestBed.inject(Router);
  await harness.navigateByUrl(target);
  await flush(harness);
  return {
    server,
    clock,
    harness,
    router,
    root: harness.fixture.nativeElement as HTMLElement,
  };
}

function text(el: Element | null | undefined): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function buttonNamed(
  container: ParentNode,
  label: string | RegExp
): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find((b) =>
    typeof label === 'string' ? text(b) === label : label.test(text(b))
  );
  if (found === undefined)
    throw new Error(`No button matching ${String(label)}`);
  return found;
}

function dialogOverlay(): HTMLElement {
  const panel = document.querySelector<HTMLElement>('.cdk-overlay-pane');
  if (panel === null) throw new Error('Expected open dialog overlay');
  return panel;
}

function typeInto(
  input: HTMLInputElement | HTMLTextAreaElement,
  value: string
): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function mine(page: Page): string {
  const actor = TestBed.inject(CurrentUser).id();
  return JSON.stringify(
    call(page.server, 'GET', '/conversations', undefined, {
      'x-ahoy-actor': actor,
    })
  );
}

describe('Product › Stakeholder feedback', () => {
  it('renders both tabs, active and archived sections, Option B quiet chips, and inline expansion for Product admins', async () => {
    const page = await open('/product/feedback');

    const tabNav = page.root.querySelector(
      'nav[aria-label="Product sections"]'
    );
    expect(text(tabNav)).toContain('Conversations');
    expect(text(tabNav)).toContain('Stakeholder feedback');
    expect(text(tabNav)).toContain('4 to look at');

    // Left rail shows active sections and archived section.
    const rail = page.root.querySelector(
      'aside[aria-label="Feedback sections"]'
    );
    expect(text(rail)).toContain('Q1 2027');
    expect(text(rail)).toContain('Ideas for later');
    expect(text(rail)).toContain('Q4 2026');

    // Default section is Q1 2027 on `To look at` with dynamic Jira CTAs and quiet chips.
    const rows = [...page.root.querySelectorAll('ah-feedback-topic-row')];
    expect(rows.length).toBe(3);
    expect(text(page.root)).toContain('Draft defect with agent');
    expect(text(page.root)).toContain('Draft with agent…');
    // The seeded story draft is ready on its topic.
    const drafted = rows.find((r) => text(r).includes('VAT country'))!;
    expect(text(drafted)).toContain('Review draft');
    // Option B quiet chips: conversation key and meeting title + date.
    expect(text(page.root)).toContain('CONV-');
    expect(
      page.root.querySelector('a.quiet-chip[href^="/meetings/"]')
    ).not.toBeNull();

    // Clicking a row title expands it inline to show full description and "So far" timeline.
    const titleBtn =
      rows[0]!.querySelector<HTMLButtonElement>('button.title-btn')!;
    titleBtn.click();
    await flush(page.harness);
    expect(rows[0]!.querySelector('.detail')).not.toBeNull();
    expect(text(rows[0]!.querySelector('.detail'))).toContain('So far');
  });

  it('reclassifies a topic type while preserving the stakeholder original label and updating the Jira CTA', async () => {
    const page = await open('/product/feedback');

    const rows = [...page.root.querySelectorAll('ah-feedback-topic-row')];
    const defectRow = rows.find((r) =>
      text(r).includes('Draft defect with agent')
    )!;
    expect(defectRow).toBeDefined();

    // Open type popover and reclassify Defect -> Feature.
    const typePill =
      defectRow.querySelector<HTMLButtonElement>('button.type-pill')!;
    typePill.click();
    await flush(page.harness);
    const popover = defectRow.querySelector('.type-popover')!;
    expect(text(popover)).toContain('said');

    buttonNamed(popover, /^Feature/).click();
    await flush(page.harness);

    expect(text(defectRow)).toContain('Draft story with agent');
    // Re-opening type popover still shows who originally called it Defect.
    defectRow.querySelector<HTMLButtonElement>('button.type-pill')!.click();
    await flush(page.harness);
    expect(text(defectRow.querySelector('.type-popover'))).toContain('said');
  });

  it('asks the agent to draft a defect, reviews and edits it, creates it in Jira, and allows reopening back to To look at', async () => {
    const page = await open('/product/feedback');

    buttonNamed(page.root, 'Draft defect with agent').click();
    await flush(page.harness);

    let overlay = dialogOverlay();
    expect(text(overlay)).toContain('Draft a defect with the agent');
    expect(text(overlay)).toContain('This may spend AIU');
    expect(text(overlay)).toContain(
      'Nothing goes to Jira until you click Create'
    );
    buttonNamed(overlay, 'Draft it for me').click();
    await flush(page.harness);
    expect(document.querySelector('.cdk-overlay-pane')).toBeNull();

    // Nothing in Jira yet: the row says the agent is writing it, then polls until it is ready.
    expect(text(page.root)).toContain('Drafting…');
    expect(page.root.querySelector('button[aria-busy="true"]')).not.toBeNull();
    expect(
      text(page.root.querySelector('nav[aria-label="Product sections"]'))
    ).toContain('4 to look at');
    page.clock.advance(3_000);
    await flush(page.harness);
    expect(text(page.root)).not.toContain('Drafting…');

    const row = [...page.root.querySelectorAll('ah-feedback-topic-row')].find(
      (r) =>
        text(r).includes('Review draft') && !text(r).includes('VAT country')
    )!;
    buttonNamed(row, 'Review draft').click();
    await flush(page.harness);

    overlay = dialogOverlay();
    expect(text(overlay)).toContain('Check the defect');
    expect(text(overlay)).toContain('Steps to reproduce');
    expect(text(overlay)).toContain('PROJ · Bug');

    // A human edit is saved on the draft before anything goes to Jira.
    const title = overlay.querySelector<HTMLElement>(
      'ah-inline-section[heading="Title"]'
    )!;
    buttonNamed(title, /^Edit/).click();
    await flush(page.harness);
    typeInto(
      title.querySelector<HTMLInputElement>('input')!,
      'Export button ignores the VAT filter'
    );
    buttonNamed(title, 'Save').click();
    await flush(page.harness);
    expect(text(overlay)).toContain('Export button ignores the VAT filter');
    expect(text(overlay)).toContain('Edited by');

    buttonNamed(overlay, 'Create defect in Jira').click();
    await flush(page.harness);

    // Tab counter drops from 4 to 3; Q1 2027 now has 2 to look at.
    const tabNav = page.root.querySelector(
      'nav[aria-label="Product sections"]'
    );
    expect(text(tabNav)).toContain('3 to look at');

    // Switch to `Looked at` bucket and verify the new Jira outcome pill is shown.
    buttonNamed(page.root, /^Looked at/).click();
    await flush(page.harness);
    expect(text(page.root)).toContain('PROJ-');

    // Reopen the first looked-at topic with its row's Move back button.
    const lookedRow = page.root.querySelector('ah-feedback-topic-row')!;
    lookedRow
      .querySelector<HTMLButtonElement>(
        'button[aria-label^="Move back to To look at"]'
      )!
      .click();
    await flush(page.harness);

    expect(text(tabNav)).toContain('4 to look at');
  });

  it('lets Write it again retry only the replacement when the new draft could not be requested', async () => {
    const page = await open('/product/feedback');
    buttonNamed(page.root, 'Draft defect with agent').click();
    await flush(page.harness);
    buttonNamed(dialogOverlay(), 'Draft it for me').click();
    await flush(page.harness);
    page.clock.advance(3_000);
    await flush(page.harness);
    const row = [...page.root.querySelectorAll('ah-feedback-topic-row')].find(
      (r) =>
        text(r).includes('Review draft') && !text(r).includes('VAT country')
    )!;
    buttonNamed(row, 'Review draft').click();
    await flush(page.harness);

    const handle = page.server.handle.bind(page.server);
    let failed = false;
    page.server.handle = (request) => {
      if (
        !failed &&
        request.method === 'POST' &&
        request.path.endsWith('/jira-draft')
      ) {
        failed = true;
        page.server.switches.failNext = 503;
      }
      return handle(request);
    };
    buttonNamed(dialogOverlay(), 'Write it again').click();
    await flush(page.harness);

    expect(failed).toBe(true);
    expect(text(dialogOverlay())).toContain('The old draft was discarded');
    buttonNamed(dialogOverlay(), 'Try again').click();
    await flush(page.harness);
    expect(text(dialogOverlay())).not.toContain('The old draft was discarded');
    expect(text(dialogOverlay())).toMatch(/Writing|Check the defect|agent/);
  });

  it('keeps the draft dialog open with the reason when the server has agent drafts switched off', async () => {
    const page = await open('/product/feedback', (server) => {
      server.feedbackDesk.draftsOff = true;
    });

    buttonNamed(page.root, 'Draft defect with agent').click();
    await flush(page.harness);
    buttonNamed(dialogOverlay(), 'Draft it for me').click();
    await flush(page.harness);

    expect(text(dialogOverlay())).toContain(
      "Agent drafts aren't set up on this server"
    );
    expect(text(page.root)).not.toContain('Drafting…');
  });

  it('adds a topic to a meeting without leaving To look at, and supports creating, editing, moving and deleting topics', async () => {
    const page = await open('/product/feedback');

    // Add a new topic to Q1 2027.
    buttonNamed(page.root, '+ Add topic').click();
    await flush(page.harness);
    let overlay = dialogOverlay();
    typeInto(
      overlay.querySelector<HTMLInputElement>('#fb-topic-title')!,
      'Bulk export timeout in Germany'
    );
    typeInto(
      overlay.querySelector<HTMLTextAreaElement>('#fb-topic-desc')!,
      'Exports over 5k rows fail with 504.'
    );
    await flush(page.harness);
    buttonNamed(overlay, 'Add topic').click();
    await flush(page.harness);

    expect(text(page.root)).toContain('Bulk export timeout in Germany');

    // Add the new topic to a meeting.
    const newRow = [
      ...page.root.querySelectorAll('ah-feedback-topic-row'),
    ].find((r) => text(r).includes('Bulk export timeout in Germany'))!;
    newRow
      .querySelector<HTMLButtonElement>('button[aria-label^="More actions"]')!
      .click();
    await flush(page.harness);
    buttonNamed(newRow, 'Add to a meeting').click();
    await flush(page.harness);
    overlay = dialogOverlay();
    buttonNamed(overlay, 'Add to meeting').click();
    await flush(page.harness);

    // Topic stays in To look at and now shows a Meeting chip.
    expect(
      newRow.querySelector('a.quiet-chip[href^="/meetings/"]')
    ).not.toBeNull();

    // Edit the topic title.
    newRow
      .querySelector<HTMLButtonElement>('button[aria-label^="More actions"]')!
      .click();
    await flush(page.harness);
    buttonNamed(newRow, 'Edit topic').click();
    await flush(page.harness);
    overlay = dialogOverlay();
    typeInto(
      overlay.querySelector<HTMLInputElement>('#fb-topic-title')!,
      'Bulk export timeout in DE market'
    );
    await flush(page.harness);
    buttonNamed(overlay, 'Save changes').click();
    await flush(page.harness);
    expect(text(page.root)).toContain('Bulk export timeout in DE market');

    // Move the topic to `Ideas for later`.
    const editedRow = [
      ...page.root.querySelectorAll('ah-feedback-topic-row'),
    ].find((r) => text(r).includes('Bulk export timeout in DE market'))!;
    editedRow
      .querySelector<HTMLButtonElement>('button[aria-label^="More actions"]')!
      .click();
    await flush(page.harness);
    buttonNamed(editedRow, 'Move to section…').click();
    await flush(page.harness);
    overlay = dialogOverlay();
    buttonNamed(overlay, 'Move topic').click();
    await flush(page.harness);
    expect(text(page.root)).not.toContain('Bulk export timeout in DE market');

    // Switch to `Ideas for later` and delete the moved topic.
    const rail = page.root.querySelector(
      'aside[aria-label="Feedback sections"]'
    )!;
    buttonNamed(rail, /Ideas for later/).click();
    await flush(page.harness);
    const movedRow = [
      ...page.root.querySelectorAll('ah-feedback-topic-row'),
    ].find((r) => text(r).includes('Bulk export timeout in DE market'))!;
    expect(movedRow).toBeDefined();

    movedRow
      .querySelector<HTMLButtonElement>('button[aria-label^="More actions"]')!
      .click();
    await flush(page.harness);
    buttonNamed(movedRow, 'Delete').click();
    await flush(page.harness);
    overlay = dialogOverlay();
    buttonNamed(overlay, 'Delete topic').click();
    await flush(page.harness);
    expect(text(page.root)).not.toContain('Bulk export timeout in DE market');
  });

  it('starts a Product conversation pinned to a feedback section when pressing Ask the agent', async () => {
    const page = await open('/product/feedback');

    buttonNamed(page.root, 'Ask the agent about this section').click();
    await flush(page.harness);

    expect(page.router.url).toMatch(/^\/product\/[a-z0-9-]+$/i);
    expect(text(page.root)).toContain('Feedback section');
    expect(text(page.root)).toContain('Q1 2027');
  });

  it('opens a shared link to a Looked at topic in its own section, expanded', async () => {
    const page = await open((server) => {
      const topic = server.feedbackDesk
        .board('alex@example.com', true)
        .topics.find((t) => t.title.startsWith('Show currency symbol'))!;
      return `/product/feedback?topic=${topic.id}`;
    });

    expect(text(page.root.querySelector('h2.canvas-title'))).toContain(
      'Q4 2026'
    );
    const row = page.root.querySelector('ah-feedback-topic-row')!;
    expect(text(row)).toContain('Show currency symbol consistently');
    expect(row.querySelector('.detail')).not.toBeNull();
  });

  it('follows ?section= when the address changes in place, and writes the chosen section back', async () => {
    const page = await open('/product/feedback');
    const sections = page.server.feedbackDesk.board(
      'alex@example.com',
      true
    ).sections;
    const other = sections.find(
      (s) => !text(page.root.querySelector('h2.canvas-title')).includes(s.name)
    )!;

    await page.router.navigateByUrl(`/product/feedback?section=${other.id}`);
    await flush(page.harness);
    expect(text(page.root.querySelector('h2.canvas-title'))).toContain(
      other.name
    );

    const rail = page.root.querySelector(
      'aside[aria-label="Feedback sections"]'
    )!;
    const next = sections.find(
      (s) => s.id !== other.id && s.archivedAt === null
    )!;
    buttonNamed(rail, new RegExp(next.name)).click();
    await flush(page.harness);
    expect(page.router.url).toContain(`section=${next.id}`);
  });

  it('shows why Ask the agent failed when the conversation cannot be created', async () => {
    const page = await open('/product/feedback');

    page.server.switches.failNext = 503;
    buttonNamed(page.root, 'Ask the agent about this section').click();
    await flush(page.harness);

    expect(page.router.url).toBe('/product/feedback');
    expect(page.root.querySelector('ah-banner')).not.toBeNull();
  });

  it.each([
    ['reading it', 'GET'],
    ['scoping it', 'PUT'],
  ])(
    'drops a conversation that failed %s, and stays on the page',
    async (_label, method) => {
      const page = await open('/product/feedback');
      const handle = page.server.handle.bind(page.server);
      page.server.handle = (request) => {
        if (
          request.method === method &&
          /^\/conversations\/[^/]+(\/context)?$/.test(request.path)
        ) {
          page.server.switches.failNext = 503;
        }
        return handle(request);
      };
      const before = mine(page);

      buttonNamed(page.root, 'Ask the agent about this section').click();
      await flush(page.harness);

      expect(page.router.url).toBe('/product/feedback');
      expect(page.root.querySelector('ah-banner')).not.toBeNull();
      const after = mine(page);
      expect(after).toBe(before);
    }
  );

  it('redirects stakeholders from /product to /product/feedback and hides Product-only controls', async () => {
    const page = await open('/product', (server) => {
      server.setMe('Rita Silva', 'them', false);
    });

    expect(page.router.url).toBe('/product/feedback');

    // Conversations tab is hidden for stakeholders; Stakeholder feedback tab is shown.
    const tabNav = page.root.querySelector(
      'nav[aria-label="Product sections"]'
    );
    expect(text(tabNav)).not.toContain('Conversations');
    expect(text(tabNav)).toContain('Stakeholder feedback');

    // Product-only controls & internal conversation chips are hidden.
    expect(text(page.root)).not.toContain('+ New section');
    expect(text(page.root)).not.toContain('Ask the agent about this section');
    expect(text(page.root)).not.toContain('Draft defect with agent');
    expect(text(page.root)).not.toContain('Review draft');
    expect(text(page.root)).not.toContain('CONV-');

    // Stakeholder keeps the same layout, sees meeting chips, and can add their own topic.
    expect(
      page.root.querySelector('a.quiet-chip[href^="/meetings/"]')
    ).not.toBeNull();
    buttonNamed(page.root, '+ Add topic').click();
    await flush(page.harness);
    const overlay = dialogOverlay();
    typeInto(
      overlay.querySelector<HTMLInputElement>('#fb-topic-title')!,
      'Stakeholder submitted idea'
    );
    await flush(page.harness);
    buttonNamed(overlay, 'Add topic').click();
    await flush(page.harness);

    const ownRow = [
      ...page.root.querySelectorAll('ah-feedback-topic-row'),
    ].find((r) => text(r).includes('Stakeholder submitted idea'))!;
    expect(ownRow).toBeDefined();

    // Stakeholder can edit/delete their own To look at topic via the `...` menu, without Product actions.
    ownRow
      .querySelector<HTMLButtonElement>('button[aria-label^="More actions"]')!
      .click();
    await flush(page.harness);
    expect(text(ownRow)).toContain('Edit topic');
    expect(text(ownRow)).toContain('Delete');
    expect(text(ownRow)).not.toContain('Ask the agent about it');
    // No triage buttons, and labels are read-only.
    expect(ownRow.querySelector('.quick')).toBeNull();
    const labelled = [
      ...page.root.querySelectorAll('ah-feedback-topic-row'),
    ].find((r) => text(r).includes('leading zeros'))!;
    expect(text(labelled.querySelector('.label-chip'))).toBe('#Reporting');
    expect(labelled.querySelector('button.label-chip')).toBeNull();

    // Topics raised by colleagues, even already looked at, are theirs to edit, move and delete too.
    const colleague = [
      ...page.root.querySelectorAll('ah-feedback-topic-row'),
    ].find((r) => text(r).includes('leading zeros'))!;
    colleague
      .querySelector<HTMLButtonElement>('button[aria-label^="More actions"]')!
      .click();
    await flush(page.harness);
    const menu = text(colleague.querySelector('[role="menu"]'));
    expect(menu).toContain('Edit topic');
    expect(menu).toContain('Move to section');
    expect(menu).toContain('Delete');
  });

  it('marks topics looked at or resolved from the row, without the overflow menu', async () => {
    const page = await open('/product/feedback');
    const tabNav = page.root.querySelector(
      'nav[aria-label="Product sections"]'
    );
    const row = [...page.root.querySelectorAll('ah-feedback-topic-row')].find(
      (r) => text(r).includes('leading zeros')
    )!;

    // Triage outcomes live on the row now, not in the menu.
    row
      .querySelector<HTMLButtonElement>('button[aria-label^="More actions"]')!
      .click();
    await flush(page.harness);
    expect(text(row.querySelector('[role="menu"]'))).not.toContain('Mark as');
    expect(text(row.querySelector('[role="menu"]'))).toContain('Not now');

    row
      .querySelector<HTMLButtonElement>(
        'button[aria-label^="Mark as resolved"]'
      )!
      .click();
    await flush(page.harness);
    expect(text(tabNav)).toContain('3 to look at');

    const next = page.root.querySelector('ah-feedback-topic-row')!;
    next
      .querySelector<HTMLButtonElement>(
        'button[aria-label^="Mark as looked at"]'
      )!
      .click();
    await flush(page.harness);
    expect(text(tabNav)).toContain('2 to look at');

    buttonNamed(page.root, /^Looked at/).click();
    await flush(page.harness);
    const looked = [...page.root.querySelectorAll('ah-feedback-topic-row')];
    const resolved = looked.find((r) => text(r).includes('leading zeros'))!;
    expect(text(resolved.querySelector('.outcome'))).toContain('Resolved');

    // "Looked at" stays open until someone resolves it, and can be told apart.
    const rowAbout = (words: string) =>
      [...page.root.querySelectorAll('ah-feedback-topic-row')].find((r) =>
        text(r).includes(words)
      )!;
    const stillOpen = rowAbout('Clarify cut-off time');
    expect(stillOpen.querySelector('.outcome.looked svg')).not.toBeNull();
    expect(text(stillOpen.querySelector('.outcome'))).toContain('Looked at');
    expect(
      resolved.querySelector('button[aria-label^="Mark as resolved"]')
    ).toBeNull();

    const state = page.root.querySelector<HTMLSelectElement>(
      'select[aria-label="Filter by state"]'
    )!;
    state.value = 'open';
    state.dispatchEvent(new Event('change'));
    await flush(page.harness);
    const openTitles = () =>
      [...page.root.querySelectorAll('ah-feedback-topic-row')].map((r) =>
        text(r.querySelector('.title-btn'))
      );
    expect(openTitles()).toContain(
      'Clarify cut-off time for end-of-month settlement notices'
    );
    expect(openTitles().some((t) => t.includes('leading zeros'))).toBe(false);

    rowAbout('Clarify cut-off time')
      .querySelector<HTMLButtonElement>(
        'button[aria-label^="Mark as resolved"]'
      )!
      .click();
    await flush(page.harness);
    expect(openTitles()).not.toContain(
      'Clarify cut-off time for end-of-month settlement notices'
    );
  });

  it('labels topics from the row, filters by label in the URL, and manages the shared labels', async () => {
    const page = await open('/product/feedback');
    const rows = () => [...page.root.querySelectorAll('ah-feedback-topic-row')];
    const rowAbout = (words: string) =>
      rows().find((r) => text(r).includes(words))!;

    // The unlabelled topic offers "+ Label"; pick an existing label.
    const cutOff = rowAbout('cut-off time');
    const addChip = cutOff.querySelector<HTMLButtonElement>(
      'button.label-chip.empty'
    )!;
    expect(text(addChip)).toBe('+ Label');
    addChip.click();
    await flush(page.harness);
    const popover = cutOff.querySelector('.label-popover')!;
    expect(text(popover)).toContain('Estruturas');
    expect(text(popover)).toContain('Reporting');
    buttonNamed(popover, 'Invoicing').click();
    await flush(page.harness);
    expect(text(rowAbout('cut-off time').querySelector('.label-chip'))).toBe(
      '#Invoicing'
    );

    // Filter by label; the choice is kept in ?label= for sharing.
    const select = page.root.querySelector<HTMLSelectElement>(
      'select[aria-label="Filter by label"]'
    )!;
    const invoicing = [...select.options].find((o) => o.text === 'Invoicing')!;
    select.value = invoicing.value;
    select.dispatchEvent(new Event('change'));
    await flush(page.harness);
    expect(rows().map((r) => text(r.querySelector('.title-btn')))).toEqual([
      'Clarify cut-off time for end-of-month settlement notices',
      'Filter dealer invoices by VAT country before exporting',
    ]);
    expect(page.router.url).toContain(`label=${invoicing.value}`);

    // Search also matches the label name.
    select.value = 'all';
    select.dispatchEvent(new Event('change'));
    await flush(page.harness);
    expect(page.router.url).not.toContain('label=');
    const search = page.root.querySelector<HTMLInputElement>(
      'input[aria-label="Search topics"]'
    )!;
    typeInto(search, 'reporting');
    await flush(page.harness);
    expect(rows().map((r) => text(r.querySelector('.title-btn')))).toEqual([
      'Exported CSV drops leading zeros on German postal codes',
    ]);
    typeInto(search, '');
    await flush(page.harness);

    // A new label is created and given to the topic in one go.
    rowAbout('cut-off time')
      .querySelector<HTMLButtonElement>('button.label-chip')!
      .click();
    await flush(page.harness);
    buttonNamed(rowAbout('cut-off time'), '+ New label…').click();
    await flush(page.harness);
    typeInto(
      rowAbout('cut-off time').querySelector<HTMLInputElement>(
        'input[aria-label="New label name"]'
      )!,
      'Settlements'
    );
    await flush(page.harness);
    buttonNamed(rowAbout('cut-off time'), 'Add').click();
    await flush(page.harness);
    expect(text(rowAbout('cut-off time').querySelector('.label-chip'))).toBe(
      '#Settlements'
    );

    // Manage labels: rename one and delete another; its topics lose the label.
    rowAbout('cut-off time')
      .querySelector<HTMLButtonElement>('button.label-chip')!
      .click();
    await flush(page.harness);
    buttonNamed(rowAbout('cut-off time'), 'Manage labels…').click();
    await flush(page.harness);
    const overlay = dialogOverlay();
    const nameInputs = [
      ...overlay.querySelectorAll<HTMLInputElement>('input[type="text"]'),
    ];
    typeInto(
      nameInputs.find((i) => i.value === 'Reporting')!,
      'Reports'
    );
    overlay
      .querySelector<HTMLButtonElement>(
        'button[aria-label="Delete label Settlements"]'
      )!
      .click();
    await flush(page.harness);
    buttonNamed(overlay, 'Save labels').click();
    await flush(page.harness);
    expect(document.querySelector('.cdk-overlay-pane')).toBeNull();
    expect(text(rowAbout('leading zeros').querySelector('.label-chip'))).toBe(
      '#Reports'
    );
    expect(
      rowAbout('cut-off time').querySelector('button.label-chip.empty')
    ).not.toBeNull();
    expect(
      page.server.feedbackDesk
        .board('dev@example.com', true)
        .labels.map((l) => l.name)
    ).toEqual(['Create facility', 'Estruturas', 'Invoicing', 'Reports']);
  });
});

import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { API_BASE } from '@core/api/api-base';
import {
  bannerHeadings,
  buttonNamed,
  buttonsNamed,
  choose,
  dialog,
  openDialog,
  problem,
  removeOverlays,
  text,
  type,
} from '@testing/dom';
import { requestViolations } from '@testing/fixtures/contract';
import { withoutField } from '@testing/fixtures/mutate';
import getPhaseSettings from '@testing/fixtures/getPhaseSettings.json';
import listPhaseSettingsEvents from '@testing/fixtures/listPhaseSettingsEvents.json';
import updatePhaseSettings from '@testing/fixtures/updatePhaseSettings.json';
import { ToastService } from '@ui/toast/toast';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PhaseSettingsPage } from './phase-settings-page';

const BASE = '/api/v1';
const AIU = 1_000_000_000;
const [PLANNING, DESIGN, IMPLEMENTATION, REVIEW] = getPhaseSettings.phases;

describe('the Phases section of Team settings', () => {
  let fixture: ComponentFixture<PhaseSettingsPage>;
  let http: HttpTestingController;
  let root: HTMLElement;

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
      await fixture.whenStable();
    }
  }

  const settingsRead = () =>
    http.expectOne({ method: 'GET', url: `${BASE}/settings/phases` });
  const historyRead = () =>
    http.expectOne(
      (r) => r.method === 'GET' && r.url === `${BASE}/settings/events`
    );

  async function answer(
    page: object = getPhaseSettings,
    history: object = listPhaseSettingsEvents
  ): Promise<void> {
    settingsRead().flush(page);
    historyRead().flush(history);
    await settle();
  }

  async function respond(
    request: TestRequest,
    body: object | null,
    status = 200
  ): Promise<void> {
    if (status >= 400)
      request.flush(body, {
        status,
        statusText: 'Refused',
        headers: { 'content-type': 'application/problem+json' },
      });
    else request.flush(body, { status, statusText: 'OK' });
    await settle();
  }

  /** The control labelled `label`, such as "Design AIU cap per run". */
  function control<T extends HTMLElement = HTMLInputElement>(label: string): T {
    const found = root.querySelector<T>(`[aria-label="${label}"]`);
    if (found === null) throw new Error(`no control labelled ${label}`);
    return found;
  }
  const options = (label: string) =>
    [...control<HTMLSelectElement>(label).options].map((o) => text(o));
  const row = (phase: string) =>
    [...root.querySelectorAll('[aria-label="Phases"] tbody tr')].find((r) =>
      text(r.querySelector('th')).startsWith(phase)
    );
  const toasts = () =>
    TestBed.inject(ToastService)
      .toasts()
      .map((t) => t.text);
  const patches = () =>
    http.match({ method: 'PATCH', url: `${BASE}/settings/phases` });

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE, useValue: BASE },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PhaseSettingsPage);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await settle();
  });

  afterEach(() => {
    removeOverlays();
    http.verify();
  });

  it("lists each phase with the deployment's values as the empty choice, a field the deployment sets as text, and the history", async () => {
    const history = historyRead();
    expect(history.request.params.get('section')).toBe('phases');
    settingsRead().flush(getPhaseSettings);
    history.flush(listPhaseSettingsEvents);
    await settle();

    const rows = [...root.querySelectorAll('[aria-label="Phases"] tbody tr')];
    expect(rows.map((r) => text(r.querySelector('th')))).toEqual([
      'PlanningStory phaseMCP servers: Jira, Confluence (set by the deployment)',
      'Design intakeStory phaseMCP servers: density-mcp (built in)',
      "ImplementationStory phaseMCP servers: the agent profile's own",
      "ReviewStory phaseMCP servers: the agent profile's own",
    ]);
    expect(text(root)).toContain(
      "Caps up to 100 AIU per run, or a phase's deployment cap where that is higher."
    );
    expect(text(root)).toContain(
      "The agent profiles' own MCP servers, at the content repository's HEAD: ui-implementer: density-mcp · reviewer: Jira."
    );
    expect(options('Design intake model')[0]).toBe('Default');
    expect(
      text(row('Review')?.querySelector('td:nth-of-type(1) .ah-hint'))
    ).toBe('claude-sonnet-5');
    expect(
      text(row('Planning')?.querySelector('td:nth-of-type(2) .ah-hint'))
    ).toBe('model default');
    expect(
      text(row('Design intake')?.querySelector('td:nth-of-type(4) .ah-hint'))
    ).toBe('15 min');
    expect(control<HTMLSelectElement>('Design intake model').value).toBe('');
    expect(control<HTMLSelectElement>('Planning model').value).toBe(
      'claude-sonnet-5'
    );
    expect(options('Planning effort')).toEqual([
      'Default',
      'low',
      'medium',
      'high',
      'xhigh',
      'max',
    ]);
    expect(control<HTMLSelectElement>('Planning effort').value).toBe('high');
    expect(control('Planning AIU cap per run').value).toBe('40');
    expect(control('Design intake AIU cap per run').placeholder).toBe('5 AIU');
    expect(text(row('Design intake'))).toContain('Up to 100 AIU');
    expect(text(row('Design intake')?.querySelector('td:last-child'))).toBe(
      '—'
    );
    expect(
      root.querySelector('[aria-label="Implementation wait for CI"]')
    ).toBeNull();
    const wait = row('Implementation')?.querySelector('td:last-child');
    expect(text(wait?.querySelector('.cell > span'))).toBe('30 min');
    expect(text(wait?.querySelector('.ah-hint'))).toBe('Set by the deployment');
    expect(buttonNamed(root, 'Save').disabled).toBe(true);
    expect(
      [...root.querySelectorAll('[aria-label="Changes to Phases"] li')].map(
        (li) => text(li.querySelector('.history__text span'))
      )
    ).toEqual([
      'Planning model: the deployment’s → claude-sonnet-5; Planning AIU cap per run: the deployment’s → 40 AIU',
    ]);
  });

  it('saves a lower cap and a longer timeout at once, with only what changed', async () => {
    await answer();
    type(control('Design intake AIU cap per run'), ' 2 ');
    type(control('Review timeout'), '45');
    await settle();
    expect(text(root)).toContain('Unsaved changes');
    expect(bannerHeadings(root)).toEqual([]);
    buttonNamed(root, 'Save').click();
    await settle();
    expect(openDialog()).toBeNull();
    const [patch] = patches();
    expect(patch?.request.body).toEqual({
      version: 3,
      phases: {
        design: { budgetNanoAiu: 2 * AIU },
        pr_review: { timeoutSeconds: 45 * 60 },
      },
    });
    expect(
      requestViolations('updatePhaseSettings', patch?.request.body)
    ).toEqual([]);
    await respond(patch!, updatePhaseSettings);
    await answer(updatePhaseSettings);
    expect(toasts()).toContain('Phases saved.');
    expect(text(root)).not.toContain('Unsaved changes');
    expect(control('Design intake AIU cap per run').value).toBe('2');
  });

  it('gives a field back to the deployment with null', async () => {
    await answer();
    choose(control<HTMLSelectElement>('Planning model'), '');
    choose(control<HTMLSelectElement>('Planning effort'), '');
    await settle();
    buttonNamed(root, 'Save').click();
    await settle();
    const [patch] = patches();
    expect(patch?.request.body).toEqual({
      version: 3,
      phases: { planning: { model: null, reasoningEffort: null } },
    });
    await respond(patch!, getPhaseSettings);
    await answer();
  });

  it('warns that a higher cap spends more AIU, asks before saving, and sends confirmSpend', async () => {
    await answer();
    type(control('Review AIU cap per run'), '50');
    await settle();
    expect(bannerHeadings(root)).toContain(
      'Raising Review’s cap spends more AIU'
    );
    expect(text(root)).toContain(
      'Each Review run may then spend up to 50 AIU, not 30 AIU'
    );
    buttonNamed(root, 'Save…').click();
    await settle();
    expect(text(dialog())).toContain('Raise an AIU cap?');
    expect(text(dialog())).toContain('Review: 30 AIU → 50 AIU per run.');
    expect(patches()).toEqual([]);

    buttonNamed(dialog(), 'Raise and save').click();
    await settle();
    const [patch] = patches();
    expect(patch?.request.body).toEqual({
      version: 3,
      phases: { pr_review: { budgetNanoAiu: 50 * AIU } },
      confirmSpend: true,
    });
    expect(
      requestViolations('updatePhaseSettings', patch?.request.body)
    ).toEqual([]);
    await respond(patch!, updatePhaseSettings);
    await answer(updatePhaseSettings);
    expect(toasts()).toContain('Phases saved, with the higher cap.');
  });

  it("counts giving a lowered cap back to the deployment's higher one as a raise", async () => {
    await answer();
    type(control('Planning AIU cap per run'), '');
    await settle();
    expect(bannerHeadings(root)).toContain(
      'Raising Planning’s cap spends more AIU'
    );
    buttonNamed(root, 'Save…').click();
    await settle();
    expect(text(dialog())).toContain('Planning: 40 AIU → 60 AIU per run.');
    buttonNamed(dialog(), 'Cancel').click();
    await settle();
    expect(patches()).toEqual([]);
    expect(control('Planning AIU cap per run').value).toBe('');
    expect(text(root)).toContain('Unsaved changes');
  });

  it('refuses a cap above the most allowed, a timeout that is not whole minutes, and Cancel puts the saved values back', async () => {
    await answer();
    type(control('Design intake AIU cap per run'), '150');
    type(control('Design intake timeout'), '2.5');
    await settle();
    expect(text(row('Design intake'))).toContain(
      'The most allowed is 100 AIU.'
    );
    expect(text(row('Design intake'))).toContain(
      'Give a whole number of minutes.'
    );
    expect(buttonNamed(root, 'Save').disabled).toBe(true);
    buttonNamed(root, 'Cancel').click();
    await settle();
    expect(control('Design intake AIU cap per run').value).toBe('');
    expect(control('Design intake timeout').value).toBe('');
    expect(text(root)).not.toContain('Unsaved changes');
  });

  it('says another admin saved first, and shows their phases instead of sending the change over them', async () => {
    await answer();
    type(control('Design intake timeout'), '20');
    await settle();
    buttonNamed(root, 'Save').click();
    await settle();
    await respond(
      patches()[0]!,
      {
        ...problem('stale_version'),
        detail: 'phase settings are at version 4, not 3',
      },
      409
    );
    await answer(updatePhaseSettings);
    expect(control('Design intake AIU cap per run').value).toBe('2');
    expect(control('Design intake timeout').value).toBe('');
    expect(text(root)).toContain('Another admin saved the phases first');
    expect(text(root)).not.toContain('Unsaved changes');
  });

  it('says caps can only go down when the deployment sets no ceiling', async () => {
    await answer({
      ...getPhaseSettings,
      maxBudgetNanoAiu: null,
      phases: [
        PLANNING,
        { ...DESIGN, budgetCapNanoAiu: 5 * AIU },
        IMPLEMENTATION,
        REVIEW,
      ],
    });
    expect(bannerHeadings(root)).toContain('Caps can only be lowered');
    expect(text(root)).toContain(
      "Caps may only go down from the deployment's."
    );
    expect(text(row('Design intake'))).toContain('Up to 5 AIU');
  });

  it('saves a catalogue the admin types, and refuses an effort it does not know', async () => {
    await answer();
    expect(text(root)).toContain(
      'The built-in list. Save a list to choose your own.'
    );
    expect(buttonsNamed(root, 'Use the built-in list')).toEqual([]);
    buttonNamed(control('Model catalogue'), 'Remove').click();
    await settle();
    type(control('Model 2 efforts'), 'low, huge');
    await settle();
    expect(text(root)).toContain('gpt-5.6-terra: huge is not an effort');
    expect(buttonNamed(root, 'Save catalogue').disabled).toBe(true);
    type(control('Model 2 efforts'), 'low, high, low');
    await settle();
    buttonNamed(root, 'Save catalogue').click();
    await settle();
    const [patch] = patches();
    expect(patch?.request.body).toEqual({
      version: 3,
      models: [
        {
          id: 'claude-sonnet-5',
          label: 'Claude Sonnet 5',
          reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
        },
        {
          id: 'gpt-5.6-terra',
          label: 'GPT-5.6 Terra',
          reasoningEfforts: ['low', 'high'],
        },
        { id: 'gpt-5.6-luna' },
        { id: 'claude-haiku-5.5', label: 'Claude Haiku 5.5' },
        {
          id: 'claude-sonnet-5.5',
          label: 'Claude Sonnet 5.5',
          reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
        },
        {
          id: 'claude-opus-5.5',
          label: 'Claude Opus 5.5',
          reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
        },
        { id: 'gpt-6-luna', label: 'GPT-6 Luna' },
        { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
      ],
    });
    expect(
      requestViolations('updatePhaseSettings', patch?.request.body)
    ).toEqual([]);
    const saved = {
      ...updatePhaseSettings,
      catalog: {
        ...updatePhaseSettings.catalog,
        source: 'settings',
        saved: updatePhaseSettings.catalog.models,
      },
    };
    await respond(patch!, saved);
    await answer(saved);
    expect(toasts()).toContain('Model catalogue saved.');

    buttonNamed(root, 'Use the built-in list').click();
    await settle();
    const [back] = patches();
    expect(back?.request.body).toEqual({ version: 4, models: null });
    await respond(back!, updatePhaseSettings);
    await answer(updatePhaseSettings);
    expect(toasts()).toContain('Back to the built-in models.');
  });

  it('shows the catalogue as text when the deployment sets it', async () => {
    await answer({
      ...getPhaseSettings,
      catalog: { ...getPhaseSettings.catalog, source: 'file', editable: false },
    });
    expect(text(root)).toContain('Set by the deployment (AHOY_MODEL_CATALOG).');
    expect(root.querySelector('[aria-label="Model 1 id"]')).toBeNull();
    expect(buttonsNamed(root, 'Save catalogue')).toEqual([]);
    const efforts = [
      ...root.querySelectorAll('[aria-label="Model catalogue"] tbody tr'),
    ].map((r) => [text(r.children[0]), text(r.children[2])]);
    expect(efforts).toContainEqual(['claude-haiku-4.5', 'None']);
    expect(efforts).toContainEqual(['gpt-5.6-terra', 'Any']);
  });

  it('keeps a model that takes no effort as "none" when the catalogue is saved again', async () => {
    await answer();
    expect(control('Model 1 efforts').value).toBe('none');
    expect(control('Model 3 efforts').value).toBe('');
    type(control('Model 3 label'), 'Terra');
    await settle();
    buttonNamed(root, 'Save catalogue').click();
    await settle();
    const [patch] = patches();
    expect(patch?.request.body.models[0]).toEqual({
      id: 'claude-haiku-4.5',
      label: 'Claude Haiku 4.5',
      reasoningEfforts: [],
    });
    expect(patch?.request.body.models[2]).toEqual({
      id: 'gpt-5.6-terra',
      label: 'Terra',
    });
    expect(
      requestViolations('updatePhaseSettings', patch?.request.body)
    ).toEqual([]);
    await respond(patch!, updatePhaseSettings);
    await answer(updatePhaseSettings);
  });

  it('refuses a model that does not take the effort the phase would run on, and keeps that effort in its select', async () => {
    await answer();
    choose(control<HTMLSelectElement>('Planning model'), 'claude-haiku-4.5');
    await settle();
    expect(text(row('Planning'))).toContain(
      'claude-haiku-4.5 takes no effort.'
    );
    expect(control<HTMLSelectElement>('Planning effort').value).toBe('high');
    expect(options('Planning effort')).toEqual(['Default', 'high']);
    expect(buttonNamed(root, 'Save').disabled).toBe(true);
    choose(control<HTMLSelectElement>('Planning effort'), '');
    await settle();
    expect(text(row('Planning'))).not.toContain('takes no effort');
    buttonNamed(root, 'Save').click();
    await settle();
    const [patch] = patches();
    expect(patch?.request.body).toEqual({
      version: 3,
      phases: {
        planning: { model: 'claude-haiku-4.5', reasoningEffort: null },
      },
    });
    await respond(patch!, getPhaseSettings);
    await answer();
  });

  it('judges only what the admin changed: a saved cap above a lowered maximum blocks nothing and is no raise', async () => {
    const lowered = {
      ...getPhaseSettings,
      phases: getPhaseSettings.phases.map((p) =>
        p.phase === 'planning' ? { ...p, budgetCapNanoAiu: 20 * AIU } : p
      ),
    };
    await answer(lowered);
    type(control('Review timeout'), '45');
    await settle();
    expect(text(row('Planning'))).not.toContain('The most allowed');
    expect(bannerHeadings(root)).toEqual([]);
    buttonNamed(root, 'Save').click();
    await settle();
    expect(openDialog()).toBeNull();
    const [patch] = patches();
    expect(patch?.request.body).toEqual({
      version: 3,
      phases: { pr_review: { timeoutSeconds: 45 * 60 } },
    });
    await respond(patch!, getPhaseSettings);
    await answer();
  });

  it('shows the phases as text, without controls, to someone who is not an admin', async () => {
    await answer({ ...getPhaseSettings, canEdit: false });
    expect(bannerHeadings(root)).toContain('Only admins change these');
    expect(root.querySelectorAll('select, input')).toHaveLength(0);
    expect(buttonsNamed(root, 'Save')).toEqual([]);
    const cells = [...(row('Planning')?.querySelectorAll('td') ?? [])].map(
      (td) => text(td.querySelector('.cell > span') ?? td)
    );
    expect(cells).toEqual(['claude-sonnet-5', 'high', '40 AIU', '30 min', '—']);
  });
  describe('the plan panel', () => {
    const panel = () => {
      const found = root.querySelector('ah-plan-panel-settings');
      if (found === null) throw new Error('no plan panel');
      return found;
    };
    const plannerModels = () =>
      [1, 2, 3, 4, 5]
        .map((i) =>
          root.querySelector<HTMLSelectElement>(
            `[aria-label="Planner ${i} model"]`
          )
        )
        .filter((s) => s !== null)
        .map((s) => s.value);
    const withPanel = (planPanel: object) => ({
      ...getPhaseSettings,
      planPanel: { ...getPhaseSettings.planPanel, ...planPanel },
    });
    /** The panel config of `models` with the given shares (none: a server older than the editable shares). */
    const configOf = (
      models: readonly string[],
      shares: readonly number[] | null = null
    ) => ({
      panelists: models.map((model, i) => ({
        model,
        reasoningEffort: null,
        ...(shares === null ? {} : { sharePercent: shares[i] }),
      })),
      judge: { models: ['claude-sonnet-5.5'], reasoningEffort: null },
    });
    const shareInput = (planner: number) =>
      control(`Share of the cap for planner ${planner}, in percent`);
    const shares = () =>
      [1, 2, 3, 4, 5]
        .map((i) =>
          root.querySelector<HTMLInputElement>(
            `[aria-label="Share of the cap for planner ${i}, in percent"]`
          )
        )
        .filter((s) => s !== null)
        .map((s) => s.value);
    const typeShare = async (planner: number, value: string) => {
      type(shareInput(planner), value);
      await settle();
    };
    const sendPanel = async () => {
      buttonNamed(panel(), 'Save panel').click();
      await settle();
      const [patch] = patches();
      return patch!;
    };

    it('shows the built-in panel with what each planner may spend, and saves the models, efforts and shares the admin chose', async () => {
      await answer();
      expect(text(panel())).toContain('Built-in');
      expect(plannerModels()).toEqual([
        'claude-haiku-5.5',
        'gpt-6-luna',
        'gemini-3.8-flash',
      ]);
      expect(shares()).toEqual(['20', '20', '20']);
      expect(text(panel())).toContain("Up to 16 AIU of the run's 80 AIU");
      expect(text(panel())).toContain(
        'Planners together 60% of the cap · the judge keeps 40%'
      );
      expect(text(panel())).toContain(
        "Each has its own share of the run's cap, together at most 80%: the judge keeps the rest. The planners have half the run's time."
      );
      expect(text(root)).toContain(
        'it runs on the plan panel below, with twice the Planning cap and timeout.'
      );
      expect(
        options('Judge effort').every((e) =>
          ['Default', 'low', 'medium', 'high', 'xhigh', 'max'].includes(e)
        )
      ).toBe(true);

      choose(
        control<HTMLSelectElement>('Planner 2 model'),
        'claude-sonnet-5.5'
      );
      choose(control<HTMLSelectElement>('Planner 2 effort'), 'high');
      buttonNamed(panel(), 'Add fallback').click();
      await settle();
      expect(control<HTMLSelectElement>('Judge model 3').value).toBe(
        'claude-haiku-4.5'
      );
      choose(control<HTMLSelectElement>('Judge model 3'), 'gpt-6-luna');
      await settle();
      choose(control<HTMLSelectElement>('Judge effort'), 'xhigh');
      await settle();
      expect(text(panel())).toContain('Unsaved changes');
      buttonNamed(panel(), 'Save panel').click();
      await settle();
      const [patch] = patches();
      expect(patch?.request.body).toEqual({
        version: 3,
        planPanel: {
          panelists: [
            { model: 'claude-haiku-5.5', sharePercent: 20 },
            {
              model: 'claude-sonnet-5.5',
              reasoningEffort: 'high',
              sharePercent: 20,
            },
            { model: 'gemini-3.8-flash', sharePercent: 20 },
          ],
          judge: {
            models: ['claude-opus-5.5', 'claude-sonnet-5.5', 'gpt-6-luna'],
            reasoningEffort: 'xhigh',
          },
        },
      });
      expect(
        requestViolations('updatePhaseSettings', patch?.request.body)
      ).toEqual([]);
      await respond(patch!, updatePhaseSettings);
      await answer(updatePhaseSettings);
      expect(toasts()).toContain('Plan panel saved.');
    });

    it('flags a model two planners share, refuses an effort a model does not take, and keeps between two and five planners', async () => {
      await answer();
      choose(control<HTMLSelectElement>('Planner 3 model'), 'claude-haiku-5.5');
      await settle();
      expect(text(panel())).toContain(
        'Same model as planner 1: allowed, but Claude Haiku 5.5 then gets two ratings per panel in Metrics.'
      );
      choose(control<HTMLSelectElement>('Planner 2 effort'), 'max');
      choose(control<HTMLSelectElement>('Planner 2 model'), 'claude-haiku-4.5');
      await settle();
      expect(text(panel())).toContain('claude-haiku-4.5 takes no effort.');
      expect(buttonNamed(panel(), 'Save panel').disabled).toBe(true);

      buttonNamed(panel(), 'Remove planner 3').click();
      await settle();
      expect(buttonNamed(panel(), 'Remove planner 1').disabled).toBe(true);
      for (let i = 0; i < 3; i++) buttonNamed(panel(), 'Add planner').click();
      await settle();
      expect(plannerModels()).toHaveLength(5);
      expect(buttonNamed(panel(), 'Add planner').disabled).toBe(true);

      buttonNamed(panel(), 'Cancel').click();
      await settle();
      expect(plannerModels()).toEqual([
        'claude-haiku-5.5',
        'gpt-6-luna',
        'gemini-3.8-flash',
      ]);
      expect(patches()).toEqual([]);
    });

    it('moves a judge model up, and gives a saved panel back to the built-in one with null', async () => {
      const saved = {
        panelists: [
          { model: 'gpt-6-luna', reasoningEffort: null, sharePercent: 35 },
          {
            model: 'gemini-3.8-flash',
            reasoningEffort: null,
            sharePercent: 45,
          },
        ],
        judge: {
          models: ['claude-sonnet-5.5', 'claude-opus-5.5'],
          reasoningEffort: 'high',
        },
      };
      await answer(withPanel({ source: 'settings', runsOn: saved, saved }));
      expect(text(panel())).toContain('Team setting');
      expect(shares()).toEqual(['35', '45']);
      buttonNamed(panel(), 'Move judge model 2 up').click();
      await settle();
      expect(control<HTMLSelectElement>('Judge model 1').value).toBe(
        'claude-opus-5.5'
      );
      buttonNamed(panel(), 'Back to the built-in panel').click();
      await settle();
      const [patch] = patches();
      expect(patch?.request.body).toEqual({ version: 3, planPanel: null });
      expect(
        requestViolations('updatePhaseSettings', patch?.request.body)
      ).toEqual([]);
      await respond(patch!, updatePhaseSettings);
      await answer(updatePhaseSettings);
      expect(toasts()).toContain('Back to the built-in plan panel.');
      expect(control<HTMLSelectElement>('Judge model 1').value).toBe(
        'claude-opus-5.5'
      );
      expect(shares()).toEqual(['20', '20', '20']);
    });

    it('enables Save when only a share changes, and sends the share of every planner', async () => {
      await answer();
      expect(buttonNamed(panel(), 'Save panel').disabled).toBe(true);
      await typeShare(1, '25');
      expect(text(panel())).toContain('Unsaved changes');
      expect(text(panel())).toContain(
        'Planners together 65% of the cap · the judge keeps 35%'
      );
      expect(text(panel())).toContain("Up to 20 AIU of the run's 80 AIU");
      expect(buttonNamed(panel(), 'Save panel').disabled).toBe(false);

      const patch = await sendPanel();
      expect(patch.request.body).toEqual({
        version: 3,
        planPanel: {
          panelists: [
            { model: 'claude-haiku-5.5', sharePercent: 25 },
            { model: 'gpt-6-luna', sharePercent: 20 },
            { model: 'gemini-3.8-flash', sharePercent: 20 },
          ],
          judge: { models: ['claude-opus-5.5', 'claude-sonnet-5.5'] },
        },
      });
      expect(
        requestViolations('updatePhaseSettings', patch.request.body)
      ).toEqual([]);
      await respond(patch, {
        ...updatePhaseSettings,
        planPanel: {
          ...updatePhaseSettings.planPanel,
          source: 'settings',
          runsOn: configOf(
            ['claude-haiku-5.5', 'gpt-6-luna', 'gemini-3.8-flash'],
            [25, 20, 20]
          ),
        },
      });
      expect(shares()).toEqual(['25', '20', '20']);
      await answer(updatePhaseSettings);
      expect(toasts()).toContain('Plan panel saved.');
    });

    it('omits all shares when an older server returns a mixed partial share set', async () => {
      const names = ['claude-haiku-5.5', 'gpt-6-luna', 'gemini-3.8-flash'];
      const partial = {
        ...configOf(names),
        panelists: [
          { model: names[0]!, reasoningEffort: null, sharePercent: 30 },
          { model: names[1]!, reasoningEffort: null },
          { model: names[2]!, reasoningEffort: null, sharePercent: 20 },
        ],
      };
      await answer(
        withPanel({ source: 'settings', runsOn: partial, saved: partial })
      );
      choose(
        control<HTMLSelectElement>('Planner 2 model'),
        'claude-sonnet-5.5'
      );
      await settle();
      expect(buttonNamed(panel(), 'Save panel').disabled).toBe(false);

      const patch = await sendPanel();
      expect(
        (
          patch.request.body as {
            planPanel: { panelists: Record<string, unknown>[] };
          }
        ).planPanel.panelists
      ).toEqual([
        { model: names[0] },
        { model: 'claude-sonnet-5.5' },
        { model: names[2] },
      ]);
      expect(
        requestViolations('updatePhaseSettings', patch.request.body)
      ).toEqual([]);
    });

    it('does not enable Save for a share put back to what was saved', async () => {
      await answer();
      await typeShare(2, '30');
      expect(buttonNamed(panel(), 'Save panel').disabled).toBe(false);
      await typeShare(2, '20');
      expect(buttonNamed(panel(), 'Save panel').disabled).toBe(true);
      expect(text(panel())).not.toContain('Unsaved changes');
    });

    it('allows the planners 80% together, and says so when the total is over, blocking Save', async () => {
      await answer();
      await typeShare(1, '40');
      expect(text(panel())).toContain(
        'Planners together 80% of the cap · the judge keeps 20%'
      );
      expect(buttonNamed(panel(), 'Save panel').disabled).toBe(false);

      await typeShare(1, '45');
      expect(text(panel())).toContain(
        'Together the planners may have 80% of the cap at most (now 85%), so the judge keeps 20%. Lower a share by 5%.'
      );
      expect(text(panel())).not.toContain('the judge keeps 15%');
      expect(buttonNamed(panel(), 'Save panel').disabled).toBe(true);
      expect(patches()).toEqual([]);

      await typeShare(2, '15');
      expect(text(panel())).not.toContain('Lower a share');
      expect(buttonNamed(panel(), 'Save panel').disabled).toBe(false);
    });

    it.each(['', '0', '81', '2.5', '-3'])(
      'flags a share of "%s" on its row, and blocks Save',
      async (typed) => {
        await answer();
        await typeShare(3, typed);
        expect(text(shareInput(3).closest('td'))).toContain(
          'A whole number from 1 to 80.'
        );
        expect(buttonNamed(panel(), 'Save panel').disabled).toBe(true);
        await typeShare(3, '20');
        expect(text(panel())).not.toContain('A whole number from 1 to 80.');
        expect(buttonNamed(panel(), 'Save panel').disabled).toBe(true);
      }
    );

    it('takes the most the planners may have together from the server', async () => {
      const names = ['claude-haiku-5.5', 'gpt-6-luna', 'gemini-3.8-flash'];
      await answer(
        withPanel({
          maxPanelistsBudgetPercent: 50,
          runsOn: configOf(names, [10, 15, 15]),
        })
      );
      expect(shareInput(1).getAttribute('max')).toBe('50');
      expect(shareInput(1).getAttribute('min')).toBe('1');
      expect(text(panel())).toContain('together at most 50%');
      await typeShare(1, '31');
      expect(text(panel())).toContain(
        'Together the planners may have 50% of the cap at most (now 61%), so the judge keeps 50%. Lower a share by 11%.'
      );
      await typeShare(1, '51');
      expect(text(shareInput(1).closest('td'))).toContain(
        'A whole number from 1 to 50.'
      );
    });

    it('keeps the API per-planner limit at 80% when the server allows a higher total', async () => {
      const names = ['claude-haiku-5.5', 'gpt-6-luna', 'gemini-3.8-flash'];
      await answer(
        withPanel({
          maxPanelistsBudgetPercent: 100,
          runsOn: configOf(names, [80, 1, 1]),
        })
      );
      expect(shareInput(1).getAttribute('max')).toBe('80');
      await typeShare(1, '81');
      expect(text(shareInput(1).closest('td'))).toContain(
        'A whole number from 1 to 80.'
      );
      expect(text(panel())).toContain(
        'Planners together 2% of the cap · the judge keeps 98%'
      );
      expect(buttonNamed(panel(), 'Save panel').disabled).toBe(true);

      await typeShare(1, '79');
      expect(text(shareInput(1).closest('td'))).not.toContain('A whole number');
      expect(buttonNamed(panel(), 'Save panel').disabled).toBe(false);
      const patch = await sendPanel();
      expect(
        requestViolations('updatePhaseSettings', patch.request.body)
      ).toEqual([]);
      await respond(patch, updatePhaseSettings);
      await answer(updatePhaseSettings);
    });

    it('excludes a share above the individual cap from the displayed and validated total', async () => {
      const names = ['claude-haiku-5.5', 'gpt-6-luna', 'gemini-3.8-flash'];
      await answer(
        withPanel({
          maxPanelistsBudgetPercent: 90,
          runsOn: configOf(names, [70, 10, 10]),
        })
      );
      expect(shareInput(1).getAttribute('max')).toBe('80');
      await typeShare(1, '85');
      expect(text(shareInput(1).closest('td'))).toContain(
        'A whole number from 1 to 80.'
      );
      expect(text(panel())).toContain(
        'Planners together 20% of the cap · the judge keeps 80%'
      );
      expect(buttonNamed(panel(), 'Save panel').disabled).toBe(true);
    });

    it('links each share input to its hint and announces row and aggregate validation', async () => {
      await answer();
      const input = shareInput(3);
      type(input, '2.5');
      await settle();
      expect(input.getAttribute('aria-invalid')).toBe('true');
      const describedBy = input.getAttribute('aria-describedby')!.split(' ');
      expect(describedBy).toContain('plan-panel-share-error-2');
      expect(describedBy).toContain('plan-panel-shares-status');
      expect(
        root.querySelector('[id="plan-panel-share-error-2"]')
      ).not.toBeNull();
      expect(
        root.querySelector('[role="status"]#plan-panel-shares-status')
      ).not.toBeNull();

      type(input, '20');
      type(shareInput(1), '45');
      await settle();
      expect(shareInput(3).getAttribute('aria-invalid')).toBe('true');
      expect(
        shareInput(3).getAttribute('aria-describedby')?.split(' ')
      ).toContain('plan-panel-shares-status');
      expect(text(root.querySelector('#plan-panel-shares-status'))).toContain(
        'Together the planners may have 80% of the cap at most'
      );

      type(shareInput(1), '40');
      await settle();
      expect(shareInput(3).getAttribute('aria-invalid')).toBeNull();
      expect(
        shareInput(3).getAttribute('aria-describedby')?.split(' ')
      ).toContain('plan-panel-share-hint-2');
    });

    it("gives an added planner an equal part of 60% for one more, or what is left under the most, and leaves the others' shares when one is removed", async () => {
      await answer();
      buttonNamed(panel(), 'Add planner').click();
      await settle();
      expect(shares()).toEqual(['20', '20', '20', '15']);
      buttonNamed(panel(), 'Add planner').click();
      await settle();
      expect(shares()).toEqual(['20', '20', '20', '15', '5']);
      expect(text(panel())).toContain(
        'Planners together 80% of the cap · the judge keeps 20%'
      );
      expect(buttonNamed(panel(), 'Save panel').disabled).toBe(false);

      await typeShare(2, '33');
      buttonNamed(panel(), 'Remove planner 1').click();
      await settle();
      expect(shares()).toEqual(['33', '20', '15', '5']);
      expect(text(panel())).toContain('Planners together 73% of the cap');
    });

    it('gives an added planner 1% when nothing is left, and shows the total over the limit until another share is lowered', async () => {
      const full = configOf(['gpt-6-luna', 'gemini-3.8-flash'], [40, 40]);
      await answer(
        withPanel({ source: 'settings', runsOn: full, saved: full })
      );
      buttonNamed(panel(), 'Add planner').click();
      await settle();
      expect(shares()).toEqual(['40', '40', '1']);
      expect(text(panel())).toContain(
        'Together the planners may have 80% of the cap at most (now 81%), so the judge keeps 20%. Lower a share by 1%.'
      );
      expect(buttonNamed(panel(), 'Save panel').disabled).toBe(true);
      await typeShare(1, '39');
      expect(buttonNamed(panel(), 'Save panel').disabled).toBe(false);
      const patch = await sendPanel();
      expect(
        (patch.request.body as { planPanel: { panelists: object[] } }).planPanel
          .panelists
      ).toEqual([
        { model: 'gpt-6-luna', sharePercent: 39 },
        { model: 'gemini-3.8-flash', sharePercent: 40 },
        { model: 'claude-haiku-4.5', sharePercent: 1 },
      ]);
      expect(
        requestViolations('updatePhaseSettings', patch.request.body)
      ).toEqual([]);
      await respond(patch, updatePhaseSettings);
      await answer(updatePhaseSettings);
    });

    it('shows the equal split as text, sends no share and keeps Save to the models for a server older than the editable shares', async () => {
      const names = ['claude-haiku-5.5', 'gpt-6-luna', 'gemini-3.8-flash'];
      const old = configOf(names);
      await answer({
        ...getPhaseSettings,
        planPanel: {
          ...(withoutField(
            getPhaseSettings.planPanel,
            'maxPanelistsBudgetPercent'
          ) as object),
          runsOn: old,
          builtIn: old,
        },
      });
      expect(shares()).toEqual([]);
      expect(panel().querySelectorAll('input')).toHaveLength(0);
      expect(text(panel())).toContain("Up to 16 AIU each, of the run's 80 AIU");
      expect(text(panel())).toContain(
        "Together they may spend 60% of the run's cap and half its time."
      );
      expect(text(panel())).not.toContain('Planners together');

      choose(
        control<HTMLSelectElement>('Planner 2 model'),
        'claude-sonnet-5.5'
      );
      await settle();
      buttonNamed(panel(), 'Add planner').click();
      await settle();
      expect(shares()).toEqual([]);
      expect(text(panel())).toContain("Up to 12 AIU each, of the run's 80 AIU");
      const patch = await sendPanel();
      expect(patch.request.body).toEqual({
        version: 3,
        planPanel: {
          panelists: [
            { model: 'claude-haiku-5.5' },
            { model: 'claude-sonnet-5.5' },
            { model: 'gemini-3.8-flash' },
            { model: 'claude-haiku-4.5' },
          ],
          judge: { models: ['claude-sonnet-5.5'] },
        },
      });
      expect(
        requestViolations('updatePhaseSettings', patch.request.body)
      ).toEqual([]);
      await respond(patch, updatePhaseSettings);
      await answer(updatePhaseSettings);
    });

    it('shows no Plan panel section for a server older than the plan panel settings', async () => {
      await answer(withoutField(getPhaseSettings, 'planPanel') as object);
      expect(root.querySelector('ah-plan-panel-settings')).toBeNull();
      expect(text(root)).not.toContain('A story planned by panel');
      expect(text(row('Planning'))).toContain('claude-sonnet-5');
    });

    it('shows a panel the deployment sets as text, without controls, with each planner share', async () => {
      await answer(withPanel({ source: 'deployment', editable: false }));
      expect(text(panel())).toContain('Set by the deployment');
      expect(text(panel())).toContain(
        'Set by the deployment (AHOY_PHASE_CONFIG, planning.planPanel).'
      );
      expect(panel().querySelectorAll('select, button, input')).toHaveLength(0);
      expect(text(panel())).toContain('gemini-3.8-flash');
      const cells = [...panel().querySelectorAll('tbody tr')]
        .slice(0, 3)
        .map((tr) => text(tr.querySelectorAll('td')[2]));
      expect(cells).toEqual([
        "20%Up to 16 AIU of the run's 80 AIU",
        "20%Up to 16 AIU of the run's 80 AIU",
        "20%Up to 16 AIU of the run's 80 AIU",
      ]);
      expect(text(panel())).toContain(
        'Planners together 60% of the cap · the judge keeps 40%'
      );
    });

    it('shows the planners shares as text, without controls, to someone who is not an admin', async () => {
      await answer({ ...getPhaseSettings, canEdit: false });
      expect(panel().querySelectorAll('select, button, input')).toHaveLength(0);
      expect(text(panel())).toContain("20%Up to 16 AIU of the run's 80 AIU");
    });
  });
});

import answerQuestion from '@testing/fixtures/answerQuestion.json';
import cancelAgentDiagnosis from '@testing/fixtures/cancelAgentDiagnosis.json';
import cancelKnowledgeReview from '@testing/fixtures/cancelKnowledgeReview.json';
import cancelRefinement from '@testing/fixtures/cancelRefinement.json';
import decideHumanGate from '@testing/fixtures/decideHumanGate.json';
import getStoryPlanFit from '@testing/fixtures/getStoryPlanFit.json';
import getHealth from '@testing/fixtures/getHealth.json';
import getMetrics from '@testing/fixtures/getMetrics.json';
import getMetricsTrends from '@testing/fixtures/getMetricsTrends.json';
import getRefinements from '@testing/fixtures/getRefinements.json';
import getStoryDiagnosis from '@testing/fixtures/getStoryDiagnosis.json';
import getRun from '@testing/fixtures/getRun.json';
import getStory from '@testing/fixtures/getStory.json';
import getStoryModels from '@testing/fixtures/getStoryModels.json';
import getPlanPanelMetrics from '@testing/fixtures/getPlanPanelMetrics.json';
import getRunPlanPanel from '@testing/fixtures/getRunPlanPanel.json';
import listStoryPlanPanels from '@testing/fixtures/listStoryPlanPanels.json';
import setStoryPlanningMode from '@testing/fixtures/setStoryPlanningMode.json';
import setStoryImplementationMode from '@testing/fixtures/setStoryImplementationMode.json';
import getStoryState from '@testing/fixtures/getStoryState.json';
import listAgentDiagnoses from '@testing/fixtures/listAgentDiagnoses.json';
import listKnowledgeReviews from '@testing/fixtures/listKnowledgeReviews.json';
import listArtifacts from '@testing/fixtures/listArtifacts.json';
import listModels from '@testing/fixtures/listModels.json';
import listGateRecords from '@testing/fixtures/listGateRecords.json';
import listQuestions from '@testing/fixtures/listQuestions.json';
import listRefinements from '@testing/fixtures/listRefinements.json';
import getFlow from '@testing/fixtures/getFlow.json';
import listStories from '@testing/fixtures/listStories.json';
import listStoryEvents from '@testing/fixtures/listStoryEvents.json';
import listStoryRuns from '@testing/fixtures/listStoryRuns.json';
import { withField, withoutField } from '@testing/fixtures/mutate';
import problems from '@testing/fixtures/problems.json';
import refreshIntake from '@testing/fixtures/refreshIntake.json';
import previewFollowUp from '@testing/fixtures/previewFollowUp.json';
import startFollowUp from '@testing/fixtures/startFollowUp.json';
import getStoryLineage from '@testing/fixtures/getStoryLineage.json';
import raiseRevisionCeiling from '@testing/fixtures/raiseRevisionCeiling.json';
import requestAgentDiagnosis from '@testing/fixtures/requestAgentDiagnosis.json';
import requestKnowledgeReview from '@testing/fixtures/requestKnowledgeReview.json';
import requestRefinement from '@testing/fixtures/requestRefinement.json';
import restartStory from '@testing/fixtures/restartStory.json';
import resumeStory from '@testing/fixtures/resumeStory.json';
import decideWorkPackage from '@testing/fixtures/decideWorkPackage.json';
import setStoryBudget from '@testing/fixtures/setStoryBudget.json';
import setStoryModels from '@testing/fixtures/setStoryModels.json';
import startStory from '@testing/fixtures/startStory.json';
import stopStory from '@testing/fixtures/stopStory.json';
import cancelStory from '@testing/fixtures/cancelStory.json';
import type { Guard } from './guard-kit';
import {
  isAgentDiagnosisList,
  isKnowledgeReview,
  isKnowledgeReviewList,
  isAnswerAccepted,
  isFollowUpPreview,
  isRevisionCeilingRaised,
  isStoryLineage,
  isArtifact,
  isArtifactList,
  isDecisionAccepted,
  isEvent,
  isEventPage,
  isGateRecord,
  isGateRecordList,
  isHealth,
  isMetricsReport,
  isModelPlan,
  isModelCatalog,
  isPlanPanel,
  isPlanPanelList,
  isMetricsTrends,
  isPlanPanelMetrics,
  isProblem,
  isQuestion,
  isQuestionList,
  isRefinement,
  isDiagnosis,
  isStoryPlanFit,
  isRefinementList,
  isRefinementSummaryList,
  isRun,
  isRunList,
  isStory,
  isFlowBoard,
  isStoryPage,
  isStoryStateDocument,
} from './guards';

/** AIU amounts and counts a guard must refuse: fractional, negative, NaN, infinite, text and beyond 2^53. */
const BAD_AMOUNTS: readonly unknown[] = [
  12.5,
  0.1,
  -1,
  NaN,
  Infinity,
  -Infinity,
  '5',
  null,
  2 ** 53,
];

describe('runtime observations on run and refinement DTOs', () => {
  const observation = {
    state: 'waiting_for_node',
    reason: 'TriggeredScaleUp',
    message: 'A new node is being provisioned',
    observedAt: '2026-10-12T08:00:00.000Z',
  };
  it.each([
    [isRun, getRun],
    [isRefinement, requestRefinement],
  ] as const)(
    'accepts absent, null and valid runtime observations',
    (accepts, fixture) => {
      expect(accepts(fixture)).toBe(true);
      expect(accepts({ ...fixture, runtimeStatus: null })).toBe(true);
      expect(accepts({ ...fixture, runtimeStatus: observation })).toBe(true);
      expect(
        accepts({
          ...fixture,
          runtimeStatus: { ...observation, state: 'Pending' },
        })
      ).toBe(false);
      expect(
        accepts({
          ...fixture,
          runtimeStatus: { ...observation, observedAt: 'yesterday' },
        })
      ).toBe(false);
      expect(
        accepts({ ...fixture, runtimeStatus: { state: 'waiting_for_node' } })
      ).toBe(false);
    }
  );
});

describe('guards accept what the API sends (the fixtures)', () => {
  const cases: readonly (readonly [string, Guard<unknown>, unknown])[] = [
    ['listModels', isModelCatalog, listModels],
    ['getHealth', isHealth, getHealth],
    ['getStory', isStory, getStory],
    ['startStory', isStory, startStory],
    ['stopStory', isStory, stopStory],
    ['cancelStory', isStory, cancelStory],
    ['restartStory', isStory, restartStory],
    ['resumeStory', isStory, resumeStory],
    ['decideWorkPackage', isStory, decideWorkPackage],
    ['setStoryBudget', isStory, setStoryBudget],
    ['getFlow', isFlowBoard, getFlow],
    ['listStories', isStoryPage, listStories],
    ['getStoryModels', isModelPlan, getStoryModels],
    ['setStoryModels', isModelPlan, setStoryModels],
    ['setStoryPlanningMode', isStory, setStoryPlanningMode],
    ['setStoryImplementationMode', isStory, setStoryImplementationMode],
    ['listStoryPlanPanels', isPlanPanelList, listStoryPlanPanels],
    ['getRunPlanPanel', isPlanPanel, getRunPlanPanel],
    ['getPlanPanelMetrics', isPlanPanelMetrics, getPlanPanelMetrics],
    ['listStoryRuns', isRunList, listStoryRuns],
    ['getRun', isRun, getRun],
    ['listQuestions', isQuestionList, listQuestions],
    ['answerQuestion', isAnswerAccepted, answerQuestion],
    ['listGateRecords', isGateRecordList, listGateRecords],
    ['decideHumanGate', isDecisionAccepted, decideHumanGate],
    ['getStoryState', isStoryStateDocument, getStoryState],
    ['listArtifacts', isArtifactList, listArtifacts],
    ['listStoryEvents', isEventPage, listStoryEvents],
    ['refreshIntake', isStory, refreshIntake],
    ['previewFollowUp', isFollowUpPreview, previewFollowUp],
    ['startFollowUp', isStory, startFollowUp],
    ['getStoryLineage', isStoryLineage, getStoryLineage],
    ['raiseRevisionCeiling', isRevisionCeilingRaised, raiseRevisionCeiling],
    ['listRefinements', isRefinementSummaryList, listRefinements],
    ['getRefinements', isRefinementList, getRefinements],
    ['getStoryDiagnosis', isDiagnosis, getStoryDiagnosis],
    ['getStoryPlanFit', isStoryPlanFit, getStoryPlanFit],
    ['requestRefinement', isRefinement, requestRefinement],
    ['cancelRefinement', isRefinement, cancelRefinement],
    ['listAgentDiagnoses', isAgentDiagnosisList, listAgentDiagnoses],
    ['requestAgentDiagnosis', isRefinement, requestAgentDiagnosis],
    ['cancelAgentDiagnosis', isRefinement, cancelAgentDiagnosis],
    ['listKnowledgeReviews', isKnowledgeReviewList, listKnowledgeReviews],
    ['requestKnowledgeReview', isKnowledgeReview, requestKnowledgeReview],
    ['cancelKnowledgeReview', isKnowledgeReview, cancelKnowledgeReview],
    ['getMetrics', isMetricsReport, getMetrics],
    ['getMetricsTrends', isMetricsTrends, getMetricsTrends],
  ];

  it.each(cases)('%s', (_name, accepts, fixture) => {
    expect(accepts.explain(fixture)).toBeNull();
    expect(accepts(fixture)).toBe(true);
  });

  it('accepts each item of the lists on its own', () => {
    expect(listQuestions.items.every(isQuestion)).toBe(true);
    expect(listGateRecords.items.every(isGateRecord)).toBe(true);
    expect(listArtifacts.items.every(isArtifact)).toBe(true);
    expect(listStoryEvents.items.every(isEvent)).toBe(true);
  });

  it.each(problems.map((p) => [p.code, p] as const))(
    'accepts the %s problem',
    (_code, problem) => {
      expect(isProblem(problem)).toBe(true);
    }
  );
});

describe('isModelCatalog', () => {
  it.each([
    ['source', 'copilot_account'],
    ['models', []],
    ['models', [{ id: 'bad id', label: 'Model', reasoningEfforts: null }]],
    ['models', [{ id: 'valid', label: '', reasoningEfforts: null }]],
    [
      'models',
      [{ id: 'valid', label: 'Model', reasoningEfforts: ['extreme'] }],
    ],
    ['reasoningEfforts', ['extreme']],
    ['controlSha', 'not-a-sha'],
    ['defaults', [{ ...listModels.defaults[0], slot: 'unknown' }]],
    ['defaults', [{ ...listModels.defaults[0], modelSource: 'story' }]],
    ['defaults', [{ ...listModels.defaults[0], reasoningEffort: 'extreme' }]],
  ])('refuses invalid %s', (field, value) => {
    expect(isModelCatalog(withField(listModels, field, value))).toBe(false);
  });

  it.each(Object.keys(listModels).filter((field) => field !== 'planPanel'))(
    'requires %s',
    (field) => {
      expect(isModelCatalog(withoutField(listModels, field))).toBe(false);
    }
  );

  it('accepts what a server older than the plan panel sends: no planPanel', () => {
    expect(isModelCatalog(withoutField(listModels, 'planPanel'))).toBe(true);
  });

  it('accepts the panel the catalogue lists, and the judge with no effort', () => {
    expect(isModelCatalog(listModels)).toBe(true);
    expect(
      isModelCatalog({
        ...listModels,
        planPanel: {
          ...listModels.planPanel,
          judge: { models: ['claude-opus-5.5'], reasoningEffort: null },
        },
      })
    ).toBe(true);
  });

  it('accepts a panel with a share on each planner, and the panel of a server older than the editable shares, with none', () => {
    expect(listModels.planPanel.panelists.map((p) => p.sharePercent)).toEqual([
      20, 20, 20,
    ]);
    expect(
      isModelCatalog({
        ...listModels,
        planPanel: {
          ...listModels.planPanel,
          panelists: listModels.planPanel.panelists.map(
            ({ model, reasoningEffort }) => ({ model, reasoningEffort })
          ),
        },
      })
    ).toBe(true);
  });

  it.each([0, 81, 12.5, '20', null])(
    'refuses a planner share of %j',
    (sharePercent) => {
      expect(
        isModelCatalog.explain(
          withField(listModels, 'planPanel', {
            ...listModels.planPanel,
            panelists: [{ model: 'm', reasoningEffort: null, sharePercent }],
          })
        )
      ).toContain('ModelCatalog.planPanel.panelists[0].sharePercent');
    }
  );

  it.each([
    ['null', null],
    [
      'a panelist with a bad model id',
      {
        panelists: [{ model: 'bad id', reasoningEffort: null }],
        judge: listModels.planPanel.judge,
      },
    ],
    [
      'a panelist with an unknown effort',
      {
        panelists: [{ model: 'm', reasoningEffort: 'extreme' }],
        judge: listModels.planPanel.judge,
      },
    ],
    [
      'a panelist without an effort key',
      { panelists: [{ model: 'm' }], judge: listModels.planPanel.judge },
    ],
    ['no judge', { panelists: listModels.planPanel.panelists }],
    [
      'judge models that are not ids',
      {
        panelists: listModels.planPanel.panelists,
        judge: { models: [7], reasoningEffort: null },
      },
    ],
    ['no panelists', { judge: listModels.planPanel.judge }],
  ])('refuses a planPanel of %s', (_name, planPanel) => {
    expect(
      isModelCatalog.explain(withField(listModels, 'planPanel', planPanel))
    ).toContain('ModelCatalog.planPanel');
  });

  it('accepts unavailable control defaults and unknown model effort support', () => {
    expect(
      isModelCatalog({ ...listModels, controlSha: null, defaults: [] })
    ).toBe(true);
  });
});

describe('isStory', () => {
  const REQUIRED = Object.keys(getStory);

  it('checks all fourteen fields of the contract', () => {
    expect(REQUIRED).toHaveLength(14);
  });

  it.each(REQUIRED)(
    'refuses a story without %s and names the field',
    (field) => {
      const broken = withoutField(getStory, field);
      expect(isStory(broken)).toBe(false);
      expect(isStory.explain(broken)).toContain(`Story.${field} must be`);
    }
  );

  const BAD: readonly (readonly [string, unknown])[] = [
    ['key', 'proj-123'],
    ['key', 'PROJ-'],
    ['key', `A${'B'.repeat(40)}-1`],
    ['key', 7],
    ['title', 7],
    ['owner', ''],
    ['owner', 7],
    ['phase', ''],
    ['status', 'paused'],
    ['status', 7],
    ['haltReason', 7],
    ['controlSha', 'a41f9c2'],
    ['controlSha', 'A'.repeat(40)],
    ['currentRunId', 'bad id'],
    ['currentRunId', 7],
    ['version', 0],
    ['version', 1.5],
    ['createdAt', 'yesterday'],
    ['updatedAt', 1_790_000_000],
  ];

  it.each(BAD)('refuses %s = %o', (field, value) => {
    const broken = withField(getStory, field, value);
    expect(isStory(broken)).toBe(false);
    expect(isStory.explain(broken)).toContain(`Story.${field} must be`);
  });

  it.each(['budgetNanoAiu', 'spentNanoAiu'])(
    'refuses a %s that is fractional, negative, NaN or not exact',
    (field) => {
      for (const amount of BAD_AMOUNTS) {
        expect(isStory(withField(getStory, field, amount))).toBe(false);
      }
    }
  );

  it('accepts whole amounts including zero and the largest exact one', () => {
    for (const amount of [0, 1, 12_400_000_000, Number.MAX_SAFE_INTEGER]) {
      expect(isStory(withField(getStory, 'spentNanoAiu', amount))).toBe(true);
    }
  });

  it('accepts null where the contract allows it', () => {
    const quiet = {
      ...getStory,
      title: null,
      haltReason: null,
      currentRunId: null,
    };
    expect(isStory(quiet)).toBe(true);
  });

  it('accepts a halted story with its reason, and a running one with its run', () => {
    expect(
      isStory({ ...getStory, status: 'halted', haltReason: 'run_failed' })
    ).toBe(true);
    expect(
      isStory({ ...getStory, status: 'running', currentRunId: 'r-02' })
    ).toBe(true);
  });

  it('tolerates fields it does not know, so a newer API does not break the app', () => {
    expect(isStory({ ...getStory, haltDetail: 'x', labels: ['a'] })).toBe(true);
  });

  it('accepts a story with no planningMode, which a server older than the plan panel sends, and both modes', () => {
    expect('planningMode' in getStory).toBe(false);
    expect(isStory(getStory)).toBe(true);
    expect(isStory(setStoryPlanningMode)).toBe(true);
    for (const mode of ['standard', 'panel'])
      expect(isStory(withField(getStory, 'planningMode', mode))).toBe(true);
  });

  it('accepts a story with no implementationMode, which a server older than the session sends, and both modes, but no other', () => {
    expect('implementationMode' in getStory).toBe(false);
    expect(isStory(setStoryImplementationMode)).toBe(true);
    for (const mode of ['standard', 'session'])
      expect(isStory(withField(getStory, 'implementationMode', mode))).toBe(
        true
      );
    expect(isStory(withField(getStory, 'implementationMode', 'panel'))).toBe(
      false
    );
  });

  it('accepts absent or listed activeRunIds but rejects other values', () => {
    const run = 'proj-123-implementation-004';
    expect(isStory({ ...getStory, activeRunIds: [] })).toBe(true);
    expect(isStory({ ...getStory, activeRunIds: [run] })).toBe(true);
    expect(isStory({ ...getStory, activeRunIds: run })).toBe(false);
  });

  it('accepts an absent or boolean blindJudge but rejects other values', () => {
    expect(isStory(getStory)).toBe(true);
    expect(isStory({ ...getStory, blindJudge: true })).toBe(true);
    expect(isStory({ ...getStory, blindJudge: false })).toBe(true);
    expect(isStory({ ...getStory, blindJudge: 'true' })).toBe(false);
  });

  it.each(['duo', 'Panel', '', null, 2])(
    'refuses planningMode = %o and names it',
    (mode) => {
      const broken = withField(getStory, 'planningMode', mode);
      expect(isStory(broken)).toBe(false);
      expect(isStory.explain(broken)).toContain('Story.planningMode must be');
    }
  );

  it('refuses what is not an object', () => {
    for (const value of [null, undefined, [], 'PROJ-123', 7])
      expect(isStory(value)).toBe(false);
  });
});

describe('isStoryPage', () => {
  it('names the item and the field that broke the page', () => {
    const broken = {
      ...listStories,
      items: [
        listStories.items[0],
        { ...listStories.items[1], spentNanoAiu: 12.5 },
      ],
    };
    expect(isStoryPage(broken)).toBe(false);
    expect(isStoryPage.explain(broken)).toBe(
      'StoryPage.items[1].spentNanoAiu must be a whole number of nano-AIU, 0 or more (got 12.5)'
    );
  });

  it('accepts an empty last page and refuses a page without a cursor field', () => {
    expect(isStoryPage({ items: [], nextCursor: null })).toBe(true);
    expect(isStoryPage({ items: [] })).toBe(false);
    expect(isStoryPage({ items: 'none', nextCursor: null })).toBe(false);
  });
});

describe('isRun', () => {
  it('refuses a fractional or negative AIU amount anywhere in a run', () => {
    for (const amount of BAD_AMOUNTS) {
      expect(isRun(withField(getRun, 'budgetNanoAiu', amount))).toBe(false);
      expect(
        isRun(withField(getRun, 'usage', { ...getRun.usage, nanoAiu: amount }))
      ).toBe(false);
    }
    for (const count of ['requests', 'inputTokens', 'outputTokens']) {
      expect(
        isRun(withField(getRun, 'usage', { ...getRun.usage, [count]: 1.5 }))
      ).toBe(false);
      expect(
        isRun(withField(getRun, 'usage', { ...getRun.usage, [count]: -1 }))
      ).toBe(false);
    }
  });

  it('names the nested field', () => {
    const broken = withField(getRun, 'usage', { ...getRun.usage, nanoAiu: -5 });
    expect(isRun.explain(broken)).toBe(
      'Run.usage.nanoAiu must be a whole number of nano-AIU, 0 or more (got -5)'
    );
  });

  it('refuses a status or effort the contract does not list', () => {
    expect(isRun(withField(getRun, 'status', 'paused'))).toBe(false);
    expect(isRun(withField(getRun, 'reasoningEffort', 'extreme'))).toBe(false);
  });

  it('accepts a run that has not started, has no model and no gate', () => {
    const queued = {
      ...getRun,
      status: 'queued',
      model: null,
      reasoningEffort: null,
      gate: null,
      startedAt: null,
      endedAt: null,
    };
    expect(isRun(queued)).toBe(true);
  });

  it('checks the gate verdict of a run', () => {
    expect(
      isRun(
        withField(getRun, 'gate', {
          gate: 'plan',
          code: 9,
          result: 'pass',
          message: 'x',
        })
      )
    ).toBe(false);
    expect(
      isRun(
        withField(getRun, 'gate', {
          gate: 'plan',
          code: 0,
          result: 'maybe',
          message: 'x',
        })
      )
    ).toBe(false);
  });

  it('accepts any agent, runtime and phase text: the contract leaves them open', () => {
    expect(
      isRun({
        ...getRun,
        agent: 'a-new-agent',
        runtime: 'firecracker',
        phase: 'a_new_phase',
      })
    ).toBe(true);
  });
});

describe('isQuestion', () => {
  const [, pending] = listQuestions.items;

  it('accepts an unanswered question with its nulls', () => {
    expect(pending?.answer).toBeNull();
    expect(isQuestion(pending)).toBe(true);
  });

  it('refuses an id that is not Q followed by a positive number', () => {
    for (const id of ['Q0', 'q1', '1', 'Q01', ''])
      expect(isQuestion(withField(pending!, 'id', id))).toBe(false);
  });

  it('refuses a round below 1 and a consumed flag that is not a boolean', () => {
    expect(isQuestion(withField(pending!, 'round', 0))).toBe(false);
    expect(isQuestion(withField(pending!, 'consumed', 'no'))).toBe(false);
  });

  it('accepts a question an intake refresh superseded, and requires supersededAt to be null or a timestamp', () => {
    expect(
      isQuestion(withField(pending!, 'supersededAt', '2026-10-06T10:05:00Z'))
    ).toBe(true);
    expect(isQuestion(withoutField(pending!, 'supersededAt'))).toBe(false);
    expect(isQuestion(withField(pending!, 'supersededAt', 'yesterday'))).toBe(
      false
    );
  });
});

describe('isRefinement', () => {
  const [succeeded, cancelled] = getRefinements.items;

  it('accepts a succeeded refinement with its Markdown and a cancelled one without', () => {
    expect(isRefinement(succeeded)).toBe(true);
    expect(isRefinement(cancelled)).toBe(true);
  });

  it('refuses content on a refinement that did not succeed, and none on one that did', () => {
    expect(isRefinement.explain(withField(cancelled!, 'content', '# x'))).toBe(
      'Refinement.content must be set exactly when the status is succeeded'
    );
    expect(isRefinement(withField(succeeded!, 'content', null))).toBe(false);
  });

  it('refuses an unknown status, a fractional amount and a key that is not a Jira key', () => {
    expect(isRefinement(withField(cancelled!, 'status', 'waiting'))).toBe(
      false
    );
    expect(isRefinement(withField(cancelled!, 'budgetNanoAiu', 0.5))).toBe(
      false
    );
    expect(isRefinement(withField(cancelled!, 'key', 'proj-145'))).toBe(false);
  });

  it('names the item of a list that is wrong', () => {
    const list = withField(getRefinements, 'items', [
      succeeded,
      withField(cancelled!, 'cancelRequested', 'yes'),
    ]);
    expect(isRefinementList.explain(list)).toBe(
      'RefinementList.items[1].cancelRequested must be true or false (got "yes")'
    );
  });

  it('lists summaries without content', () => {
    expect(
      listRefinements.items.every((item) => !Object.hasOwn(item, 'content'))
    ).toBe(true);
  });
});

describe('isGateRecord', () => {
  it('refuses an outcome or source the contract does not list', () => {
    const [first] = listGateRecords.items;
    expect(isGateRecord(withField(first!, 'outcome', 'waiting'))).toBe(false);
    expect(isGateRecord(withField(first!, 'source', 'robot'))).toBe(false);
  });

  it('accepts the outcomes of both sources', () => {
    const [first] = listGateRecords.items;
    for (const outcome of [
      'pass',
      'fail',
      'error',
      'branch',
      'halt',
      'reject',
      'approve',
      'send_back',
    ]) {
      expect(isGateRecord(withField(first!, 'outcome', outcome))).toBe(true);
    }
  });
});

describe('isArtifact', () => {
  const [plan] = listArtifacts.items;

  it('refuses a path that escapes the story or has odd characters', () => {
    for (const path of [
      '../etc/passwd',
      '/abs.md',
      'a b.md',
      'a//b.md',
      '',
      '.hidden',
      'a/../b',
    ]) {
      expect(isArtifact(withField(plan!, 'path', path))).toBe(false);
    }
  });

  it('accepts nested paths and refuses a sha256 of the wrong length', () => {
    expect(
      isArtifact(withField(plan!, 'path', 'specs/PROJ-123/plan-round-1.md'))
    ).toBe(true);
    expect(isArtifact(withField(plan!, 'sha256', 'abc'))).toBe(false);
  });

  it('refuses a revision of 0 in an entry but accepts a set at revision 0', () => {
    expect(isArtifact(withField(plan!, 'revision', 0))).toBe(false);
    expect(isArtifactList({ revision: 0, items: [] })).toBe(true);
  });
});

describe('isEvent', () => {
  const [event] = listStoryEvents.items;

  it('accepts an event type this version does not know', () => {
    expect(isEvent(withField(event!, 'type', 'story.something_new'))).toBe(
      true
    );
  });

  it('needs a payload that is an object', () => {
    for (const payload of [null, [], 'x', 3])
      expect(isEvent(withField(event!, 'payload', payload))).toBe(false);
    expect(isEvent(withField(event!, 'payload', {}))).toBe(true);
  });

  it('needs a decimal id', () => {
    for (const id of ['abc', '-1', '', 12, '1'.repeat(21)])
      expect(isEvent(withField(event!, 'id', id))).toBe(false);
  });

  it('accepts a page with no events yet (lastEventId null)', () => {
    expect(isEventPage({ items: [], lastEventId: null })).toBe(true);
    expect(isEventPage({ items: [] })).toBe(false);
  });
});

describe('isModelPlan', () => {
  it("accepts a slot that runs on the agent's profile", () => {
    const [intake] = getStoryModels.slots;
    const profile = {
      ...intake,
      model: null,
      reasoningEffort: null,
      modelSource: 'agent_profile',
    };
    expect(isModelPlan({ ...getStoryModels, slots: [profile] })).toBe(true);
  });

  it('refuses a slot or source the contract does not list', () => {
    const [intake] = getStoryModels.slots;
    for (const [field, value] of [
      ['slot', 'defect_review'],
      ['modelSource', 'default'],
      ['effortSource', 'agent_profile'],
    ] as const) {
      expect(
        isModelPlan({
          ...getStoryModels,
          slots: [withField(intake!, field, value)],
        })
      ).toBe(false);
    }
  });

  it('refuses a model id with spaces', () => {
    const [intake] = getStoryModels.slots;
    expect(
      isModelPlan({
        ...getStoryModels,
        slots: [withField(intake!, 'model', 'bad model')],
      })
    ).toBe(false);
  });
});

describe('isStoryStateDocument', () => {
  it('needs the state to be an object, whatever is in it', () => {
    expect(
      isStoryStateDocument({ key: 'PROJ-123', version: 1, state: {} })
    ).toBe(true);
    for (const state of [null, [], 'x']) {
      expect(isStoryStateDocument({ key: 'PROJ-123', version: 1, state })).toBe(
        false
      );
    }
  });
});

describe('isProblem', () => {
  it('accepts a code this version does not know: an error is never refused for that', () => {
    expect(
      isProblem({
        type: 'urn:x',
        title: 'slow down',
        status: 429,
        code: 'rate_limited',
      })
    ).toBe(true);
  });

  it('refuses a body that is not problem details', () => {
    for (const body of [
      { message: 'Bad gateway' },
      { type: 'urn:x', title: 't', status: 200, code: 'x' },
      { type: 'urn:x', title: 't', status: 600, code: 'x' },
      { type: 'urn:x', title: 't', status: 404.5, code: 'x' },
      { type: 'urn:x', title: 't', status: 404, code: '' },
      { type: 'urn:x', title: 't', status: 404 },
      null,
      '<html>502</html>',
    ]) {
      expect(isProblem(body)).toBe(false);
    }
  });

  it('checks the optional parts when they are present', () => {
    const base = {
      type: 'urn:x',
      title: 't',
      status: 409,
      code: 'stale_version',
    };
    expect(
      isProblem({ ...base, currentVersion: 9, instance: 'req-1', detail: 'd' })
    ).toBe(true);
    expect(isProblem({ ...base, currentVersion: 0 })).toBe(false);
    expect(
      isProblem({
        ...base,
        errors: [{ message: 'm' }, { path: '/a', message: 'm' }],
      })
    ).toBe(true);
    expect(isProblem({ ...base, errors: [{ path: '/a' }] })).toBe(false);
    expect(isProblem({ ...base, errors: 'none' })).toBe(false);
  });
});

describe('isDiagnosis', () => {
  const [finding] = getStoryDiagnosis.findings;

  it('accepts a story with no findings, as one that is not halted has', () => {
    expect(
      isDiagnosis({
        key: 'PROJ-140',
        status: 'running',
        phase: 'planning',
        haltReason: null,
        findings: [],
      })
    ).toBe(true);
  });

  it('refuses a cause, an actor or a run id the contract does not have', () => {
    const withFinding = (changes: Record<string, unknown>) => ({
      ...getStoryDiagnosis,
      findings: [{ ...finding, ...changes }],
    });
    expect(isDiagnosis.explain(withFinding({ kind: 'gremlins' }))).toContain(
      'findings[0].kind'
    );
    expect(isDiagnosis(withFinding({ actor: 'everyone' }))).toBe(false);
    expect(isDiagnosis(withFinding({ runId: 'no spaces allowed' }))).toBe(
      false
    );
    expect(isDiagnosis(withFinding({ evidence: 'one line' }))).toBe(false);
    expect(isDiagnosis(withFinding({ resumable: 'yes' }))).toBe(false);
  });
});

describe('isAgentDiagnosisList', () => {
  const [succeeded, cancelled] = listAgentDiagnoses.items;

  it('accepts the diagnoses of a story, newest first, with content only where one succeeded', () => {
    expect(isAgentDiagnosisList(listAgentDiagnoses)).toBe(true);
    expect(
      isAgentDiagnosisList(withField(listAgentDiagnoses, 'items', []))
    ).toBe(true);
  });

  it('refuses content on one that did not succeed, none on one that did, and a key that is not a Jira key', () => {
    expect(
      isAgentDiagnosisList.explain(
        withField(listAgentDiagnoses, 'items', [
          withField(cancelled!, 'content', '# x'),
        ])
      )
    ).toBe(
      'AgentDiagnosisList.items[0].content must be set exactly when the status is succeeded'
    );
    expect(
      isAgentDiagnosisList(
        withField(listAgentDiagnoses, 'items', [
          withField(succeeded!, 'content', null),
        ])
      )
    ).toBe(false);
    expect(
      isAgentDiagnosisList(withField(listAgentDiagnoses, 'key', 'proj-118'))
    ).toBe(false);
  });
});

describe('isKnowledgeReviewList', () => {
  const [cancelled, succeeded] = listKnowledgeReviews.items;

  it('accepts the reviews of a story, with proposed files and a patch only where one succeeded', () => {
    expect(isKnowledgeReviewList(listKnowledgeReviews)).toBe(true);
    expect(isKnowledgeReview(withField(succeeded!, 'proposal', null))).toBe(
      true
    );
    expect(isKnowledgeReview(withField(succeeded!, 'lessons', null))).toBe(
      true
    );
  });

  it('refuses a patch without proposed files, proposed files without a patch, and files before the review succeeded', () => {
    expect(
      isKnowledgeReview.explain({
        ...succeeded!,
        proposal: null,
        lessons: null,
      })
    ).toBe(
      'KnowledgeReview.patch must be null exactly when both proposal and lessons are'
    );
    expect(
      isKnowledgeReview.explain(withField(succeeded!, 'patch', null))
    ).toBe(
      'KnowledgeReview.patch must be null exactly when both proposal and lessons are'
    );
    expect(
      isKnowledgeReview.explain({
        ...cancelled!,
        lessons: '# Lessons',
        patch: 'x',
      })
    ).toBe(
      'KnowledgeReview.proposal and KnowledgeReview.lessons must be null until the review succeeds'
    );
    expect(
      isKnowledgeReview.explain(withField(cancelled!, 'content', '# x'))
    ).toBe(
      'KnowledgeReview.content must be set exactly when the status is succeeded'
    );
  });
});

describe('isMetricsReport', () => {
  const [halt] = getMetrics.halts;
  const [error] = getMetrics.errors;

  it('accepts an empty period: no runs, no halts, no medians', () => {
    expect(
      isMetricsReport({
        ...getMetrics,
        totals: { ...getMetrics.totals, medianNanoAiuPerDoneStory: null },
        weeks: [],
        phases: [],
        agents: [],
        runOutcomes: [],
        topStories: [],
        halts: [],
        haltReasons: [],
        haltWeeks: [],
        repeatHalts: [],
        errors: [],
        gates: [],
        findings: [],
        reworkRounds: [],
        waits: [],
        insights: [],
      })
    ).toBe(true);
  });

  it('refuses a fractional AIU amount and names it', () => {
    expect(
      isMetricsReport.explain(
        withField(getMetrics, 'totals', { ...getMetrics.totals, nanoAiu: 12.5 })
      )
    ).toContain('totals.nanoAiu');
  });

  it('refuses an error kind, a fixer or an insight rule the contract does not have', () => {
    expect(
      isMetricsReport(
        withField(getMetrics, 'errors', [
          withField(error!, 'source', 'cosmic_ray'),
        ])
      )
    ).toBe(false);
    expect(
      isMetricsReport(
        withField(getMetrics, 'halts', [withField(halt!, 'actor', 'everyone')])
      )
    ).toBe(false);
    expect(
      isMetricsReport(
        withField(getMetrics, 'insights', [
          { rule: 'gut_feeling', title: 't', evidence: 'e', action: 'a' },
        ])
      )
    ).toBe(false);
  });

  it('refuses a week whose phase total is not a count', () => {
    expect(
      isMetricsReport(
        withField(getMetrics, 'weeks', [
          { weekStart: '2026-09-14', byPhase: { planning: -1 } },
        ])
      )
    ).toBe(false);
  });
});

describe('isPlanPanel', () => {
  const [first, second, third] = getRunPlanPanel.members;
  const member = first!;

  it.each(
    Object.keys(getRunPlanPanel).filter(
      (field) =>
        ![
          'members',
          'judgeFirstPlan',
          'judgeAsked',
          'planChanged',
          'changes',
        ].includes(field)
    )
  )('requires %s and names it', (field) => {
    const broken = withoutField(getRunPlanPanel, field);
    expect(isPlanPanel(broken)).toBe(false);
    expect(isPlanPanel.explain(broken)).toContain(`PlanPanel.${field} must be`);
  });

  it('takes the judge’s own plan only as text or null, and not at all in a list entry', () => {
    expect(isPlanPanel(withoutField(getRunPlanPanel, 'judgeFirstPlan'))).toBe(
      true
    );
    expect(isPlanPanel({ ...getRunPlanPanel, judgeFirstPlan: null })).toBe(
      true
    );
    expect(isPlanPanel({ ...getRunPlanPanel, judgeFirstPlan: 7 })).toBe(false);
  });

  it('accepts the answer of an API older than the judge’s own plan', () => {
    let older: unknown = getRunPlanPanel;
    for (const field of ['judgeAsked', 'planChanged', 'changes'])
      older = withoutField(older as typeof getRunPlanPanel, field);
    expect(isPlanPanel(older)).toBe(true);
  });

  it('accepts where the judge asked, and refuses any other place', () => {
    for (const judgeAsked of ['plan', 'compare', null])
      expect(isPlanPanel({ ...getRunPlanPanel, judgeAsked })).toBe(true);
    expect(isPlanPanel({ ...getRunPlanPanel, judgeAsked: 'late' })).toBe(false);
    expect(isPlanPanel({ ...getRunPlanPanel, planChanged: 'yes' })).toBe(false);
  });

  it('accepts a panel whose judge never ran, and one the judge could not rate', () => {
    expect(
      isPlanPanel({ ...getRunPlanPanel, judge: null, summary: null })
    ).toBe(true);
    expect(
      isPlanPanel({
        ...getRunPlanPanel,
        ratingsProblem: 'The ratings were not valid JSON.',
        members: [
          { ...member, score: null, rationale: null },
          { ...second!, score: null },
        ],
      })
    ).toBe(true);
  });

  it('accepts a planner that did not finish, with its error and a question and no draft', () => {
    expect(third?.status).toBe('timed_out');
    expect(isPlanPanel({ ...getRunPlanPanel, members: [third] })).toBe(true);
  });

  it('accepts every end a planner can have', () => {
    for (const status of [
      'completed',
      'failed',
      'budget_exceeded',
      'timed_out',
      'output_violation',
    ])
      expect(
        isPlanPanel({ ...getRunPlanPanel, members: [{ ...member, status }] })
      ).toBe(true);
  });

  it.each([
    ['label', 'F'],
    ['label', 'a'],
    ['label', 'AB'],
    ['model', 'bad id'],
    ['reasoningEffort', 'extreme'],
    ['status', 'cancelled'],
    ['error', 7],
    ['usage', { requests: 1, nanoAiu: 1.5, inputTokens: 0, outputTokens: 0 }],
    ['gate', { result: 'maybe', message: 'x' }],
    ['gate', { result: 'pass' }],
    ['questions', [{ text: 'Why?' }]],
    ['questions', 'none'],
    ['score', 0],
    ['score', 11],
    ['score', 7.5],
    ['score', '8'],
    ['rationale', 7],
    ['adopted', 7],
    ['leftOut', 7],
    ['plan', 7],
  ])('refuses a planner with %s = %o', (field, value) => {
    const broken = {
      ...getRunPlanPanel,
      members: [withField(member, field, value)],
    };
    expect(isPlanPanel(broken)).toBe(false);
    expect(isPlanPanel.explain(broken)).toContain(`members[0].${field}`);
  });

  it.each(Object.keys(member).filter((field) => field !== 'plan'))(
    'requires the planner field %s',
    (field) => {
      const broken = {
        ...getRunPlanPanel,
        members: [withoutField(member, field)],
      };
      expect(isPlanPanel.explain(broken)).toContain(
        `members[0].${field} must be`
      );
    }
  );

  it('accepts a planner with no plan key (the list leaves it out) and with a null one', () => {
    expect(
      isPlanPanel({
        ...getRunPlanPanel,
        members: [withoutField(member, 'plan'), { ...member, plan: null }],
      })
    ).toBe(true);
  });

  it('refuses a judge without a model or with a usage that is not a count', () => {
    const judge = getRunPlanPanel.judge;
    expect(
      isPlanPanel(
        withField(getRunPlanPanel, 'judge', withoutField(judge, 'model'))
      )
    ).toBe(false);
    expect(
      isPlanPanel(
        withField(getRunPlanPanel, 'judge', {
          ...judge,
          usage: { ...judge.usage, nanoAiu: -1 },
        })
      )
    ).toBe(false);
  });

  it('tolerates fields it does not know', () => {
    expect(
      isPlanPanel({
        ...getRunPlanPanel,
        voters: 3,
        members: [{ ...member, confidence: 0.9 }],
      })
    ).toBe(true);
  });
});

describe('isPlanPanelList', () => {
  it('accepts the panels newest first, none of them with a plan', () => {
    expect(
      listStoryPlanPanels.items.some((p) => p.members.some((m) => 'plan' in m))
    ).toBe(false);
    expect(isPlanPanelList(listStoryPlanPanels)).toBe(true);
  });

  it('accepts an empty list, a story planned by one planner', () => {
    expect(isPlanPanelList({ items: [] })).toBe(true);
  });

  it('refuses a list with an item that is not a panel, and names it', () => {
    expect(
      isPlanPanelList.explain({
        items: [{ ...listStoryPlanPanels.items[0], runId: 'bad id' }],
      })
    ).toContain('PlanPanelList.items[0].runId');
    expect(isPlanPanelList({})).toBe(false);
  });
});

describe('isPlanPanelMetrics', () => {
  const row = getPlanPanelMetrics.models[0]!;

  it.each(Object.keys(getPlanPanelMetrics))('requires %s', (field) => {
    expect(isPlanPanelMetrics(withoutField(getPlanPanelMetrics, field))).toBe(
      false
    );
  });

  it('accepts a period in which no panel ran', () => {
    expect(
      isPlanPanelMetrics({
        ...getPlanPanelMetrics,
        panels: 0,
        models: [],
        judges: [],
      })
    ).toBe(true);
  });

  it('accepts a model whose drafts were never rated or checked, with no scores and no cost', () => {
    expect(
      isPlanPanelMetrics({
        ...getPlanPanelMetrics,
        models: [
          {
            ...row,
            rated: 0,
            averageScore: null,
            minScore: null,
            maxScore: null,
            best: 0,
            gateChecked: 0,
            gatePassed: 0,
            averageNanoAiu: null,
          },
        ],
      })
    ).toBe(true);
  });

  it.each([
    ['model', 'bad id'],
    ['judgeModel', 'bad id'],
    ['judgeModel', undefined],
    ['plans', -1],
    ['plans', 1.5],
    ['rated', '3'],
    ['averageScore', 0.5],
    ['averageScore', 10.5],
    ['averageScore', NaN],
    ['averageScore', '7'],
    ['minScore', 0],
    ['maxScore', 11],
    ['maxScore', 7.5],
    ['best', -1],
    ['gatePassed', 1.5],
    ['gateChecked', null],
    ['unfinished', -2],
    ['averageNanoAiu', 12.5],
    ['averageNanoAiu', -1],
  ])('refuses a model row with %s = %o', (field, value) => {
    const broken = withField(getPlanPanelMetrics, 'models', [
      withField(row, field, value),
    ]);
    expect(isPlanPanelMetrics(broken)).toBe(false);
    expect(isPlanPanelMetrics.explain(broken)).toContain(`models[0].${field}`);
  });

  it('accepts an average score with decimals', () => {
    expect(row.averageScore).toBe(8.33);
    expect(isPlanPanelMetrics(getPlanPanelMetrics)).toBe(true);
  });

  it('has a row for a model with each judge that rated it, and for a panel no judge ran for', () => {
    const judged = getPlanPanelMetrics.models.filter(
      (m) => m.model === row.model
    );
    expect(judged.map((m) => m.judgeModel)).toEqual([
      'claude-opus-5.5',
      'claude-sonnet-5',
    ]);
    expect(
      isPlanPanelMetrics({
        ...getPlanPanelMetrics,
        models: [{ ...row, judgeModel: null, rated: 0, averageScore: null }],
      })
    ).toBe(true);
  });

  it.each([
    [{ model: 'claude-opus-5.5', panels: 0 }],
    [{ model: 'bad id', panels: 1 }],
    [{ panels: 1 }],
  ])('refuses the judge row %o', (judge) => {
    expect(
      isPlanPanelMetrics(withField(getPlanPanelMetrics, 'judges', [judge]))
    ).toBe(false);
  });

  it('refuses a period that is not made of timestamps', () => {
    expect(
      isPlanPanelMetrics.explain(
        withField(getPlanPanelMetrics, 'from', 'last week')
      )
    ).toContain('PlanPanelMetrics.from');
  });
});

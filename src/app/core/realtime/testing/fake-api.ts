import { fail, type ApiResult } from '@core/api/api-error';
import type { ApiClient } from '@core/api/api-client';

/** The `ApiClient` operations the realtime layer and the stores call. */
export type FakeApiOps = Pick<
  ApiClient,
  | 'listModels'
  | 'listStories'
  | 'getStory'
  | 'listStoryEvents'
  | 'getStoryState'
  | 'listStoryRuns'
  | 'listQuestions'
  | 'listGateRecords'
  | 'getStoryModels'
  | 'listArtifacts'
  | 'listRefinements'
  | 'getRefinements'
  | 'requestRefinement'
  | 'cancelRefinement'
  | 'listAgentDiagnoses'
  | 'requestAgentDiagnosis'
  | 'cancelAgentDiagnosis'
  | 'listKnowledgeReviews'
  | 'requestKnowledgeReview'
  | 'cancelKnowledgeReview'
  | 'getStoryDiagnosis'
  | 'getStoryPlanFit'
  | 'decideWorkPackage'
  | 'unblockStory'
  | 'refreshDesign'
  | 'getStoryPrComments'
  | 'assessComments'
  | 'getStoryLineage'
  | 'previewFollowUp'
  | 'startFollowUp'
  | 'raiseRevisionCeiling'
  | 'getStoryBranchReleases'
  | 'requestBranchRelease'
  | 'requestAllBranchReleases'
  | 'getStoryDeployTargets'
  | 'getStoryDeploys'
  | 'requestDeploy'
  | 'releaseSlotLease'
  | 'extendSlotLease'
  | 'evaluateSlotLease'
  | 'getStoryEvaluations'
  | 'getEvaluationEvidence'
  | 'getEvaluationFile'
  | 'getJiraSettings'
  | 'listJiraBacklog'
  | 'getFlow'
  | 'listDefects'
  | 'ignoreDefect'
  | 'unignoreDefect'
  | 'startDefect'
  | 'reproduceDefect'
  | 'getDefectEvidence'
  | 'getDefectSettings'
  | 'getEnvironments'
  | 'getPhaseSettings'
  | 'getSetup'
  | 'keepPhaseDefaults'
  | 'decideHumanGate'
  | 'addDecisionImage'
  | 'deleteDecisionImage'
  | 'getMe'
>;

/** A call the fake saw. */
export interface FakeApiCall {
  readonly op: keyof FakeApiOps;
  readonly args: readonly unknown[];
}

/** Without a handler, an operation answers as if the API could not be reached. */
const unreachable = (): Promise<ApiResult<never>> =>
  Promise.resolve(fail({ kind: 'network' }));

/**
 * A hand-written `ApiClient` for specs: each operation records its call and answers with the handler set by {@link on}.
 * Provide it with `{ provide: ApiClient, useValue: api }`.
 */
export class FakeApi implements FakeApiOps {
  readonly calls: FakeApiCall[] = [];
  private handlers: Partial<FakeApiOps> = {};

  /** Sets how an operation answers. */
  on<K extends keyof FakeApiOps>(op: K, handler: FakeApiOps[K]): this {
    this.handlers = { ...this.handlers, [op]: handler };
    return this;
  }

  /** The calls of one operation. */
  callsOf(op: keyof FakeApiOps): readonly FakeApiCall[] {
    return this.calls.filter((call) => call.op === op);
  }

  listModels: FakeApiOps['listModels'] = () => {
    this.calls.push({ op: 'listModels', args: [] });
    return this.handlers.listModels?.() ?? unreachable();
  };

  listStories: FakeApiOps['listStories'] = (query) => {
    this.calls.push({ op: 'listStories', args: [query] });
    return this.handlers.listStories?.(query) ?? unreachable();
  };

  getStory: FakeApiOps['getStory'] = (key) => {
    this.calls.push({ op: 'getStory', args: [key] });
    return this.handlers.getStory?.(key) ?? unreachable();
  };

  listStoryEvents: FakeApiOps['listStoryEvents'] = (key, query) => {
    this.calls.push({ op: 'listStoryEvents', args: [key, query] });
    return this.handlers.listStoryEvents?.(key, query) ?? unreachable();
  };

  getStoryState: FakeApiOps['getStoryState'] = (key) => {
    this.calls.push({ op: 'getStoryState', args: [key] });
    return this.handlers.getStoryState?.(key) ?? unreachable();
  };

  listStoryRuns: FakeApiOps['listStoryRuns'] = (key) => {
    this.calls.push({ op: 'listStoryRuns', args: [key] });
    return this.handlers.listStoryRuns?.(key) ?? unreachable();
  };

  listQuestions: FakeApiOps['listQuestions'] = (key) => {
    this.calls.push({ op: 'listQuestions', args: [key] });
    return this.handlers.listQuestions?.(key) ?? unreachable();
  };

  listGateRecords: FakeApiOps['listGateRecords'] = (key) => {
    this.calls.push({ op: 'listGateRecords', args: [key] });
    return this.handlers.listGateRecords?.(key) ?? unreachable();
  };

  getStoryModels: FakeApiOps['getStoryModels'] = (key) => {
    this.calls.push({ op: 'getStoryModels', args: [key] });
    return this.handlers.getStoryModels?.(key) ?? unreachable();
  };

  listArtifacts: FakeApiOps['listArtifacts'] = (key) => {
    this.calls.push({ op: 'listArtifacts', args: [key] });
    return this.handlers.listArtifacts?.(key) ?? unreachable();
  };

  listRefinements: FakeApiOps['listRefinements'] = () => {
    this.calls.push({ op: 'listRefinements', args: [] });
    return this.handlers.listRefinements?.() ?? unreachable();
  };

  getRefinements: FakeApiOps['getRefinements'] = (key) => {
    this.calls.push({ op: 'getRefinements', args: [key] });
    return this.handlers.getRefinements?.(key) ?? unreachable();
  };

  requestRefinement: FakeApiOps['requestRefinement'] = (key, body) => {
    this.calls.push({ op: 'requestRefinement', args: [key, body] });
    return this.handlers.requestRefinement?.(key, body) ?? unreachable();
  };

  cancelRefinement: FakeApiOps['cancelRefinement'] = (key, body) => {
    this.calls.push({ op: 'cancelRefinement', args: [key, body] });
    return this.handlers.cancelRefinement?.(key, body) ?? unreachable();
  };

  listAgentDiagnoses: FakeApiOps['listAgentDiagnoses'] = (key) => {
    this.calls.push({ op: 'listAgentDiagnoses', args: [key] });
    return this.handlers.listAgentDiagnoses?.(key) ?? unreachable();
  };

  requestAgentDiagnosis: FakeApiOps['requestAgentDiagnosis'] = (key, body) => {
    this.calls.push({ op: 'requestAgentDiagnosis', args: [key, body] });
    return this.handlers.requestAgentDiagnosis?.(key, body) ?? unreachable();
  };

  cancelAgentDiagnosis: FakeApiOps['cancelAgentDiagnosis'] = (key, body) => {
    this.calls.push({ op: 'cancelAgentDiagnosis', args: [key, body] });
    return this.handlers.cancelAgentDiagnosis?.(key, body) ?? unreachable();
  };

  listKnowledgeReviews: FakeApiOps['listKnowledgeReviews'] = (key) => {
    this.calls.push({ op: 'listKnowledgeReviews', args: [key] });
    return this.handlers.listKnowledgeReviews?.(key) ?? unreachable();
  };

  requestKnowledgeReview: FakeApiOps['requestKnowledgeReview'] = (
    key,
    body
  ) => {
    this.calls.push({ op: 'requestKnowledgeReview', args: [key, body] });
    return this.handlers.requestKnowledgeReview?.(key, body) ?? unreachable();
  };

  cancelKnowledgeReview: FakeApiOps['cancelKnowledgeReview'] = (key, body) => {
    this.calls.push({ op: 'cancelKnowledgeReview', args: [key, body] });
    return this.handlers.cancelKnowledgeReview?.(key, body) ?? unreachable();
  };

  getStoryDiagnosis: FakeApiOps['getStoryDiagnosis'] = (key) => {
    this.calls.push({ op: 'getStoryDiagnosis', args: [key] });
    return this.handlers.getStoryDiagnosis?.(key) ?? unreachable();
  };

  getStoryPlanFit: FakeApiOps['getStoryPlanFit'] = (key) => {
    this.calls.push({ op: 'getStoryPlanFit', args: [key] });
    return this.handlers.getStoryPlanFit?.(key) ?? unreachable();
  };

  decideWorkPackage: FakeApiOps['decideWorkPackage'] = (
    key,
    workPackageId,
    body
  ) => {
    this.calls.push({
      op: 'decideWorkPackage',
      args: [key, workPackageId, body],
    });
    return (
      this.handlers.decideWorkPackage?.(key, workPackageId, body) ??
      unreachable()
    );
  };

  unblockStory: FakeApiOps['unblockStory'] = (key, body) => {
    this.calls.push({ op: 'unblockStory', args: [key, body] });
    return this.handlers.unblockStory?.(key, body) ?? unreachable();
  };

  refreshDesign: FakeApiOps['refreshDesign'] = (key, body) => {
    this.calls.push({ op: 'refreshDesign', args: [key, body] });
    return this.handlers.refreshDesign?.(key, body) ?? unreachable();
  };

  getStoryPrComments: FakeApiOps['getStoryPrComments'] = (key) => {
    this.calls.push({ op: 'getStoryPrComments', args: [key] });
    return this.handlers.getStoryPrComments?.(key) ?? unreachable();
  };

  assessComments: FakeApiOps['assessComments'] = (key, body) => {
    this.calls.push({ op: 'assessComments', args: [key, body] });
    return this.handlers.assessComments?.(key, body) ?? unreachable();
  };

  getStoryLineage: FakeApiOps['getStoryLineage'] = (key) => {
    this.calls.push({ op: 'getStoryLineage', args: [key] });
    return this.handlers.getStoryLineage?.(key) ?? unreachable();
  };

  previewFollowUp: FakeApiOps['previewFollowUp'] = (key, query) => {
    this.calls.push({ op: 'previewFollowUp', args: [key, query] });
    return this.handlers.previewFollowUp?.(key, query) ?? unreachable();
  };

  startFollowUp: FakeApiOps['startFollowUp'] = (key, body) => {
    this.calls.push({ op: 'startFollowUp', args: [key, body] });
    return this.handlers.startFollowUp?.(key, body) ?? unreachable();
  };

  raiseRevisionCeiling: FakeApiOps['raiseRevisionCeiling'] = (key, body) => {
    this.calls.push({ op: 'raiseRevisionCeiling', args: [key, body] });
    return this.handlers.raiseRevisionCeiling?.(key, body) ?? unreachable();
  };

  getStoryBranchReleases: FakeApiOps['getStoryBranchReleases'] = (key) => {
    this.calls.push({ op: 'getStoryBranchReleases', args: [key] });
    return this.handlers.getStoryBranchReleases?.(key) ?? unreachable();
  };

  requestBranchRelease: FakeApiOps['requestBranchRelease'] = (key, body) => {
    this.calls.push({ op: 'requestBranchRelease', args: [key, body] });
    return this.handlers.requestBranchRelease?.(key, body) ?? unreachable();
  };

  requestAllBranchReleases: FakeApiOps['requestAllBranchReleases'] = (
    key,
    body
  ) => {
    this.calls.push({ op: 'requestAllBranchReleases', args: [key, body] });
    return this.handlers.requestAllBranchReleases?.(key, body) ?? unreachable();
  };

  getStoryDeployTargets: FakeApiOps['getStoryDeployTargets'] = (key) => {
    this.calls.push({ op: 'getStoryDeployTargets', args: [key] });
    return this.handlers.getStoryDeployTargets?.(key) ?? unreachable();
  };

  getStoryDeploys: FakeApiOps['getStoryDeploys'] = (key) => {
    this.calls.push({ op: 'getStoryDeploys', args: [key] });
    return this.handlers.getStoryDeploys?.(key) ?? unreachable();
  };

  requestDeploy: FakeApiOps['requestDeploy'] = (key, body) => {
    this.calls.push({ op: 'requestDeploy', args: [key, body] });
    return this.handlers.requestDeploy?.(key, body) ?? unreachable();
  };

  releaseSlotLease: FakeApiOps['releaseSlotLease'] = (leaseId) => {
    this.calls.push({ op: 'releaseSlotLease', args: [leaseId] });
    return this.handlers.releaseSlotLease?.(leaseId) ?? unreachable();
  };

  extendSlotLease: FakeApiOps['extendSlotLease'] = (leaseId) => {
    this.calls.push({ op: 'extendSlotLease', args: [leaseId] });
    return this.handlers.extendSlotLease?.(leaseId) ?? unreachable();
  };

  evaluateSlotLease: FakeApiOps['evaluateSlotLease'] = (leaseId) => {
    this.calls.push({ op: 'evaluateSlotLease', args: [leaseId] });
    return this.handlers.evaluateSlotLease?.(leaseId) ?? unreachable();
  };

  getStoryEvaluations: FakeApiOps['getStoryEvaluations'] = (key) => {
    this.calls.push({ op: 'getStoryEvaluations', args: [key] });
    return this.handlers.getStoryEvaluations?.(key) ?? unreachable();
  };

  getEvaluationEvidence: FakeApiOps['getEvaluationEvidence'] = (
    key,
    evidence
  ) => {
    this.calls.push({ op: 'getEvaluationEvidence', args: [key, evidence.id] });
    return (
      this.handlers.getEvaluationEvidence?.(key, evidence) ?? unreachable()
    );
  };

  getEvaluationFile: FakeApiOps['getEvaluationFile'] = (key, file) => {
    this.calls.push({ op: 'getEvaluationFile', args: [key, file.id] });
    return this.handlers.getEvaluationFile?.(key, file) ?? unreachable();
  };

  getJiraSettings: FakeApiOps['getJiraSettings'] = () => {
    this.calls.push({ op: 'getJiraSettings', args: [] });
    return this.handlers.getJiraSettings?.() ?? unreachable();
  };

  listJiraBacklog: FakeApiOps['listJiraBacklog'] = () => {
    this.calls.push({ op: 'listJiraBacklog', args: [] });
    return this.handlers.listJiraBacklog?.() ?? unreachable();
  };

  getFlow: FakeApiOps['getFlow'] = (doneDays) => {
    this.calls.push({ op: 'getFlow', args: [doneDays] });
    return this.handlers.getFlow?.(doneDays) ?? unreachable();
  };

  listDefects: FakeApiOps['listDefects'] = () => {
    this.calls.push({ op: 'listDefects', args: [] });
    return this.handlers.listDefects?.() ?? unreachable();
  };

  ignoreDefect: FakeApiOps['ignoreDefect'] = (key, reason) => {
    this.calls.push({ op: 'ignoreDefect', args: [key, reason] });
    return this.handlers.ignoreDefect?.(key, reason) ?? unreachable();
  };

  unignoreDefect: FakeApiOps['unignoreDefect'] = (key) => {
    this.calls.push({ op: 'unignoreDefect', args: [key] });
    return this.handlers.unignoreDefect?.(key) ?? unreachable();
  };

  startDefect: FakeApiOps['startDefect'] = (key, budgetNanoAiu) => {
    this.calls.push({ op: 'startDefect', args: [key, budgetNanoAiu] });
    return this.handlers.startDefect?.(key, budgetNanoAiu) ?? unreachable();
  };

  reproduceDefect: FakeApiOps['reproduceDefect'] = (key, environmentId) => {
    this.calls.push({ op: 'reproduceDefect', args: [key, environmentId] });
    return this.handlers.reproduceDefect?.(key, environmentId) ?? unreachable();
  };

  getDefectEvidence: FakeApiOps['getDefectEvidence'] = (key, evidence) => {
    this.calls.push({ op: 'getDefectEvidence', args: [key, evidence.id] });
    return this.handlers.getDefectEvidence?.(key, evidence) ?? unreachable();
  };

  getEnvironments: FakeApiOps['getEnvironments'] = () => {
    this.calls.push({ op: 'getEnvironments', args: [] });
    return this.handlers.getEnvironments?.() ?? unreachable();
  };

  getPhaseSettings: FakeApiOps['getPhaseSettings'] = () => {
    this.calls.push({ op: 'getPhaseSettings', args: [] });
    return this.handlers.getPhaseSettings?.() ?? unreachable();
  };

  getDefectSettings: FakeApiOps['getDefectSettings'] = () => {
    this.calls.push({ op: 'getDefectSettings', args: [] });
    return this.handlers.getDefectSettings?.() ?? unreachable();
  };

  getSetup: FakeApiOps['getSetup'] = () => {
    this.calls.push({ op: 'getSetup', args: [] });
    return this.handlers.getSetup?.() ?? unreachable();
  };

  keepPhaseDefaults: FakeApiOps['keepPhaseDefaults'] = () => {
    this.calls.push({ op: 'keepPhaseDefaults', args: [] });
    return this.handlers.keepPhaseDefaults?.() ?? unreachable();
  };

  decideHumanGate: FakeApiOps['decideHumanGate'] = (key, body) => {
    this.calls.push({ op: 'decideHumanGate', args: [key, body] });
    return this.handlers.decideHumanGate?.(key, body) ?? unreachable();
  };

  addDecisionImage: FakeApiOps['addDecisionImage'] = (key, image) => {
    this.calls.push({ op: 'addDecisionImage', args: [key, image] });
    return this.handlers.addDecisionImage?.(key, image) ?? unreachable();
  };

  deleteDecisionImage: FakeApiOps['deleteDecisionImage'] = (imageId) => {
    this.calls.push({ op: 'deleteDecisionImage', args: [imageId] });
    return this.handlers.deleteDecisionImage?.(imageId) ?? unreachable();
  };

  getMe: FakeApiOps['getMe'] = () => {
    this.calls.push({ op: 'getMe', args: [] });
    return this.handlers.getMe?.() ?? unreachable();
  };
}

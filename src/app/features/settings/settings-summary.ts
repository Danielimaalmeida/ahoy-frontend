import { Injectable, inject, signal } from '@angular/core';
import { ApiClient } from '@core/api/api-client';
import type {
  AgentSettingsPage,
  BranchReleaseSettingsPage,
  ConfluenceSettingsPage,
  FigmaSettingsPage,
  JiraSettingsPage,
  PhaseSettingsPage,
  PrCommentSettingsPage,
  MeetingSettingsPage,
  ProductSettingsPage,
  PeoplePage,
  DefectSettingsPage,
  EnvironmentsPage,
  SonarSettings,
  TestFilesPage,
  TeamsSettingsPage,
} from '@core/api/types';
import { jobsOnLabel } from '@domain/agent-settings';
import { prCommentsStateLabel } from '@domain/pr-comment-settings';
import { defectsStateLabel } from '@domain/defect-settings';
import { branchReleasesStateLabel } from '@domain/branch-releases';
import { environmentsStateLabel } from '@domain/environments';
import { testFilesStateLabel } from '@domain/test-files';

/** One section in the settings' side navigation: its state in a word, and whether it is off. */
export interface SectionState {
  readonly label: string;
  readonly off: boolean;
}

/** "1 server", "2 servers", or "None". */
export function sonarState(settings: SonarSettings): SectionState {
  const n = settings.servers.length;
  if (n === 0) return { label: 'None', off: true };
  return { label: n === 1 ? '1 server' : `${n} servers`, off: false };
}

/** "On" while Jira is connected and its token opens, "Off" otherwise. */
export function jiraState(page: JiraSettingsPage): SectionState {
  if (page.jira === null) return { label: 'Off', off: true };
  return page.tokenReadable
    ? { label: 'On', off: false }
    : { label: 'Token needed', off: true };
}

/** "On" while Confluence is connected and its token opens, "Off" otherwise. */
export function confluenceState(page: ConfluenceSettingsPage): SectionState {
  if (page.confluence === null) return { label: 'Off', off: true };
  return page.tokenReadable
    ? { label: 'On', off: false }
    : { label: 'Token needed', off: true };
}

/** "On" while the crew's channel is connected and its webhook opens, "Off" otherwise. */
export function teamsState(page: TeamsSettingsPage): SectionState {
  if (page.teams === null) return { label: 'Off', off: true };
  return page.webhookReadable
    ? { label: 'On', off: false }
    : { label: 'Webhook needed', off: true };
}

/** "On" while Figma has a token that opens, "Off" otherwise. */
export function figmaState(page: FigmaSettingsPage): SectionState {
  if (page.figma.token === null) return { label: 'Off', off: true };
  return page.tokenReadable
    ? { label: 'On', off: false }
    : { label: 'Token needed', off: true };
}

/** "2 of 4 on", or how many jobs are paused because their profile is gone. */
export function agentsState(page: AgentSettingsPage): SectionState {
  const paused = page.missing.length;
  if (paused > 0) return { label: `${paused} paused`, off: true };
  return { label: jobsOnLabel(page.agents), off: false };
}

/** "3 changed": how many phases an admin changed from the deployment's, or "As deployed". */
export function phasesState(page: PhaseSettingsPage): SectionState {
  const changed = page.phases.filter((p) =>
    Object.values(p.saved).some((value) => value !== null)
  ).length;
  if (changed === 0 && page.catalog.saved === null)
    return { label: 'As deployed', off: false };
  return {
    label: changed === 0 ? 'Models changed' : `${changed} changed`,
    off: false,
  };
}

/** "Replies on", "Replies off", or "Cannot post" where the deployment's reconciler cannot post. */
export function prCommentsState(page: PrCommentSettingsPage): SectionState {
  return prCommentsStateLabel(page.prComments, page.repliesPostable);
}

/** "Watching" or "Off". */
export function defectsState(page: DefectSettingsPage): SectionState {
  return defectsStateLabel(page.defects);
}

/** "2 environments", or "None". */
export function environmentsState(page: EnvironmentsPage): SectionState {
  return environmentsStateLabel(page.environments.length);
}

/** "3 files", "1 file" or "None". */
export function testFilesState(page: TestFilesPage): SectionState {
  return testFilesStateLabel(page.files.length);
}

/** "2 repositories", "None", or "Cannot start" where the deployment's reconciler cannot start workflows. */
export function branchReleasesState(
  page: BranchReleaseSettingsPage
): SectionState {
  return branchReleasesStateLabel(page.repositories.length, page.dispatchable);
}

/** "Defaults" until an admin names the two sides, then "Named". */
export function meetingsState(page: MeetingSettingsPage): SectionState {
  return page.meetings.version === null
    ? { label: 'Defaults', off: true }
    : { label: 'Named', off: false };
}

/** "None" until an admin sets a default, then the Jira project or "Set". */
export function productState(page: ProductSettingsPage): SectionState {
  const p = page.product;
  if (
    p.jiraProject === null &&
    p.confluenceSpaces.length === 0 &&
    p.repositories.length === 0
  )
    return { label: 'None', off: true };
  return { label: p.jiraProject ?? 'Set', off: false };
}

/** "N people": everyone who may use Ahoy, the deployment's and the members; "Everyone" when the deployment lets all in. */
export function peopleState(page: PeoplePage): SectionState {
  if (page.everyoneAllowed) return { label: 'Everyone', off: false };
  const n = page.deployment.length + page.members.length;
  return { label: n === 1 ? '1 person' : `${n} people`, off: false };
}

/** A section the frame shows a state for. */
export type SettingsSectionKey =
  | 'sonar'
  | 'jira'
  | 'confluence'
  | 'teams'
  | 'figma'
  | 'agents'
  | 'phases'
  | 'pr_comments'
  | 'defects'
  | 'environments'
  | 'test_files'
  | 'branch_releases'
  | 'meetings'
  | 'product'
  | 'people';

/**
 * What the Team settings' frame shows around a section: whether the person is an admin and each section's state. The
 * section on show reads its own settings and tells the summary (`claim`, then `…Read`); the summary reads only the
 * other sections, once, so no request is sent twice.
 */
@Injectable()
export class SettingsSummary {
  private readonly api = inject(ApiClient);

  /** Whether the person may change the settings, once known. */
  readonly admin = signal<boolean | null>(null);
  /** SonarQube's state, once read. */
  readonly sonar = signal<SectionState | null>(null);
  /** Jira's state, once read. */
  readonly jira = signal<SectionState | null>(null);
  /** Confluence's state, once read. */
  readonly confluence = signal<SectionState | null>(null);
  /** The Teams channel's state, once read. */
  readonly teams = signal<SectionState | null>(null);
  /** Figma's state, once read. */
  readonly figma = signal<SectionState | null>(null);
  /** The agents' jobs' state, once read. */
  readonly agents = signal<SectionState | null>(null);
  /** The phases' state, once read. */
  readonly phases = signal<SectionState | null>(null);
  /** The pull request comments' state, once read. */
  readonly prComments = signal<SectionState | null>(null);
  /** The defect watch's state, once read. */
  readonly defects = signal<SectionState | null>(null);
  /** The environments' state, once read. */
  readonly environments = signal<SectionState | null>(null);
  /** The test file library's state, once read. */
  readonly testFiles = signal<SectionState | null>(null);
  /** The branch releases' state, once read. */
  readonly branchReleases = signal<SectionState | null>(null);
  /** The meeting names' state, once read. */
  readonly meetings = signal<SectionState | null>(null);
  /** The Product defaults' state, once read. */
  readonly product = signal<SectionState | null>(null);
  /** Who may use Ahoy's state, once read. */
  readonly people = signal<SectionState | null>(null);

  /** The sections whose page reads them itself. */
  private readonly claimed = new Set<SettingsSectionKey>();

  /** Says a section's page reads its settings, so the summary does not. */
  claim(section: SettingsSectionKey): void {
    this.claimed.add(section);
  }

  /** Reads the state of every section no page has claimed; a section that cannot be read shows none. */
  async load(): Promise<void> {
    const [
      sonar,
      jira,
      confluence,
      teams,
      figma,
      agents,
      phases,
      prComments,
      defects,
      environments,
      testFiles,
      releases,
      meetings,
      product,
      people,
    ] = await Promise.all([
      this.claimed.has('sonar') ? null : this.api.getSonarSettings(),
      this.claimed.has('jira') ? null : this.api.getJiraSettings(),
      this.claimed.has('confluence') ? null : this.api.getConfluenceSettings(),
      this.claimed.has('teams') ? null : this.api.getTeamsSettings(),
      this.claimed.has('figma') ? null : this.api.getFigmaSettings(),
      this.claimed.has('agents') ? null : this.api.getAgentSettings(),
      this.claimed.has('phases') ? null : this.api.getPhaseSettings(),
      this.claimed.has('pr_comments') ? null : this.api.getPrCommentSettings(),
      this.claimed.has('defects') ? null : this.api.getDefectSettings(),
      this.claimed.has('environments') ? null : this.api.getEnvironments(),
      this.claimed.has('test_files') ? null : this.api.getTestFiles(),
      this.claimed.has('branch_releases')
        ? null
        : this.api.getBranchReleaseSettings(),
      this.claimed.has('meetings') ? null : this.api.getMeetingSettings(),
      this.claimed.has('product') ? null : this.api.getProductSettings(),
      this.claimed.has('people') ? null : this.api.getPeopleSettings(),
    ]);
    if (sonar?.ok && this.sonar() === null) this.sonarRead(sonar.value);
    if (jira?.ok && this.jira() === null) this.jiraRead(jira.value);
    if (confluence?.ok && this.confluence() === null)
      this.confluenceRead(confluence.value);
    if (teams?.ok && this.teams() === null) this.teamsRead(teams.value);
    if (figma?.ok && this.figma() === null) this.figmaRead(figma.value);
    if (agents?.ok && this.agents() === null) this.agentsRead(agents.value);
    if (phases?.ok && this.phases() === null) this.phasesRead(phases.value);
    if (prComments?.ok && this.prComments() === null)
      this.prCommentsRead(prComments.value);
    if (defects?.ok && this.defects() === null) this.defectsRead(defects.value);
    if (environments?.ok && this.environments() === null)
      this.environmentsRead(environments.value);
    if (testFiles?.ok && this.testFiles() === null)
      this.testFilesRead(testFiles.value);
    if (releases?.ok && this.branchReleases() === null)
      this.branchReleasesRead(releases.value);
    if (meetings?.ok && this.meetings() === null)
      this.meetingsRead(meetings.value);
    if (product?.ok && this.product() === null) this.productRead(product.value);
    if (people?.ok && this.people() === null) this.peopleRead(people.value);
  }

  /** What the SonarQube section read. */
  sonarRead(settings: SonarSettings): void {
    this.admin.set(settings.canEdit);
    this.sonar.set(sonarState(settings));
  }

  /** What the Jira section read. */
  jiraRead(page: JiraSettingsPage): void {
    this.admin.set(page.canEdit);
    this.jira.set(jiraState(page));
  }

  /** What the Confluence section read. */
  confluenceRead(page: ConfluenceSettingsPage): void {
    this.admin.set(page.canEdit);
    this.confluence.set(confluenceState(page));
  }

  /** What the Teams section read. */
  teamsRead(page: TeamsSettingsPage): void {
    this.admin.set(page.canEdit);
    this.teams.set(teamsState(page));
  }

  /** What the Figma section read. */
  figmaRead(page: FigmaSettingsPage): void {
    this.admin.set(page.canEdit);
    this.figma.set(figmaState(page));
  }

  /** What the Agents section read. */
  agentsRead(page: AgentSettingsPage): void {
    this.admin.set(page.canEdit);
    this.agents.set(agentsState(page));
  }

  /** What the Phases section read. */
  phasesRead(page: PhaseSettingsPage): void {
    this.admin.set(page.canEdit);
    this.phases.set(phasesState(page));
  }

  /** What the Pull request comments section read. */
  prCommentsRead(page: PrCommentSettingsPage): void {
    this.admin.set(page.canEdit);
    this.prComments.set(prCommentsState(page));
  }

  /** What the Defects section read. */
  defectsRead(page: DefectSettingsPage): void {
    this.admin.set(page.canEdit);
    this.defects.set(defectsState(page));
  }

  /** What the Environments section read. */
  environmentsRead(page: EnvironmentsPage): void {
    this.admin.set(page.canEdit);
    this.environments.set(environmentsState(page));
  }

  /** What the Test files section read; only an admin may change its limits. */
  testFilesRead(page: TestFilesPage): void {
    this.admin.set(page.canEditLimits);
    this.testFiles.set(testFilesState(page));
  }

  /** What the Branch releases section read. */
  branchReleasesRead(page: BranchReleaseSettingsPage): void {
    this.admin.set(page.canEdit);
    this.branchReleases.set(branchReleasesState(page));
  }

  /** What the Meetings section read. */
  meetingsRead(page: MeetingSettingsPage): void {
    this.admin.set(page.canEdit);
    this.meetings.set(meetingsState(page));
  }

  /** What the Product section read. */
  productRead(page: ProductSettingsPage): void {
    this.admin.set(page.canEdit);
    this.product.set(productState(page));
  }

  /** What the People section read. */
  peopleRead(page: PeoplePage): void {
    this.admin.set(page.canEdit);
    this.people.set(peopleState(page));
  }
}

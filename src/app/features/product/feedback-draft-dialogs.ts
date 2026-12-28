import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import type { AbstractControl, ValidationErrors } from '@angular/forms';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import type { ApiError } from '@core/api/api-error';
import type {
  DefectTemplate,
  FeedbackJiraDraft,
  FeedbackJiraIssueType,
  FeedbackTopic,
  StoryTemplate,
} from '@core/api/types';
import { AccessControl } from '@core/auth/access-control';
import { checkAiuLimit } from '@domain/aiu';
import {
  DEFECT_SHOWS_MAX,
  DEFECT_SUMMARY_MAX,
  DEFECT_TEXT_MAX,
  DEFECT_TITLE_MAX,
  FEEDBACK_DEFAULT_JIRA_ISSUE_TYPE,
  FEEDBACK_ISSUE_NOUNS,
  defectFieldText,
  defectShotKey,
  feedbackDraftTemplate,
  withDefectEdit,
  type DefectFieldKey,
} from '@domain/feedback';
import { authorLabel, meetingDay, meetingTime } from '@domain/meetings';
import {
  STORY_DRAFT_MAX_NANO_AIU,
  STORY_FIELD_KINDS,
  STORY_PROSE_MAX,
  STORY_TEXT_MAX,
  STORY_TITLE_MAX,
  isProjectKey,
  normaliseProjectKey,
  storyFieldText,
  storySentence,
  withStoryEdit,
  type StoryFieldKey,
  type StoryFieldKind,
} from '@domain/story-drafts';
import { Banner } from '@ui/banner/banner';
import { formatCap } from '@ui/budget-meter/budget-meter';
import { Button } from '@ui/button/button';
import { DialogShell } from '@ui/dialog/dialog';
import { Field, FieldControl } from '@ui/field/field';
import {
  InlineSection,
  type InlineField,
} from '@ui/inline-section/inline-section';
import { ToastService } from '@ui/toast/toast';
import type { FeedbackDraftAsk, FeedbackStore } from './feedback-store';
import {
  feedbackDraftErrorView,
  type FeedbackDraftAction,
} from './product-errors';

const ISSUE_CHOICES: readonly {
  readonly type: FeedbackJiraIssueType;
  readonly label: string;
  readonly text: string;
}[] = [
  {
    type: 'Bug',
    label: 'Defect',
    text: 'Steps to reproduce, expected and actual, and what each screenshot shows.',
  },
  {
    type: 'Story',
    label: 'Story',
    text: 'A user story with acceptance criteria. Anything unclear becomes an open question.',
  },
  {
    type: 'Task',
    label: 'Task',
    text: 'Written like a story, created in Jira as a Task.',
  },
];

function capValidator(
  control: AbstractControl<string>
): ValidationErrors | null {
  const checked = checkAiuLimit(control.value, STORY_DRAFT_MAX_NANO_AIU);
  return 'error' in checked ? { [checked.error]: true } : null;
}

function projectValidator(
  control: AbstractControl<string>
): ValidationErrors | null {
  const key = normaliseProjectKey(control.value);
  return key === '' || isProjectKey(key) ? null : { project: true };
}

const CAP_MESSAGES = {
  amount: 'Type an amount in AIU, such as 2 or 0.5.',
  positive: 'The limit must be above 0 AIU.',
  maximum: 'The limit may be at most 50 AIU.',
};
const PROJECT_MESSAGES = {
  project: 'A Jira project key, such as PROJ: capitals, digits or _.',
};

/* -------------------------------------------------------------------------- */
/*  Ask the agent for a draft                                                 */
/* -------------------------------------------------------------------------- */

/** What the "Draft with agent" dialog is opened with. */
export interface FeedbackDraftRequestData {
  readonly store: FeedbackStore;
  readonly topic: FeedbackTopic;
  /** The section the topic sits in, in words. */
  readonly section: string;
}

/**
 * "Draft with agent": which kind of Jira issue the agent writes (a defect report or a user story, from the topic's
 * description and screenshots), where it goes, and the AIU cap. It may spend AIU (not from any voyage's budget), so it
 * says so and sends `confirmSpend: true`. Nothing goes to Jira here. Closes with the queued draft.
 */
@Component({
  selector: 'ah-feedback-draft-request-dialog',
  imports: [Banner, DialogShell, Field, FieldControl, ReactiveFormsModule],
  styles: `
    .picks {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      margin: 0;
      padding: 0;
      border: 0;
    }
    @media (max-width: 600px) {
      .picks {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .pick {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 12px 14px;
      border: 1px solid var(--line);
      border-radius: var(--radius-lg);
      cursor: pointer;
    }
    .pick.chosen {
      border-color: var(--accent);
      box-shadow: 0 0 0 1px var(--accent);
    }
    .pick strong {
      display: flex;
      gap: 8px;
      align-items: center;
    }
    .pick input {
      accent-color: var(--accent);
    }
    .pick span {
      font-size: 13px;
      color: var(--ink-soft);
    }
  `,
  template: `
    <ah-dialog
      icon="compass"
      [heading]="heading()"
      [confirmLabel]="confirmLabel()"
      busyLabel="Asking…"
      [busy]="busy()"
      [error]="error()"
      (confirm)="submit()"
    >
      <span ahDialogLead>From “{{ topic.title }}” · {{ data.section }}</span>
      <ah-banner ahDialogCost variant="cost" [heading]="costHeading()"
        >Not charged to any voyage's budget. It shares the run slots with the
        voyages, so it may wait in the queue.</ah-banner
      >
      <fieldset class="picks">
        <legend class="ah-label">What the agent writes</legend>
        @for (choice of choices; track choice.type) {
          <label class="pick" [class.chosen]="issueType() === choice.type">
            <strong
              ><input
                type="radio"
                name="feedback-draft-type"
                [checked]="issueType() === choice.type"
                (change)="issueType.set(choice.type)"
              />{{ choice.label }}</strong
            >
            <span>{{ choice.text }}</span>
          </label>
        }
      </fieldset>
      <span class="ah-hint">{{ sources() }}</span>
      <ah-field
        label="Jira project"
        optional
        hint="Where Create in Jira puts it. You can set or change it on the draft."
        [errorMessages]="projectMessages"
      >
        <input
          ahInput
          mono
          [formControl]="project"
          autocomplete="off"
          placeholder="PROJ"
        />
      </ah-field>
      <ah-field
        label="AIU limit"
        optional
        unit="AIU"
        hint="At most 50 AIU. Leave empty for the server's draft cap."
        [errorMessages]="capMessages"
      >
        <input
          ahInput
          [formControl]="cap"
          inputmode="decimal"
          autocomplete="off"
        />
      </ah-field>
      <span class="ah-hint"
        >You get a finished {{ noun() }} to check. Nothing goes to Jira until
        you click Create.</span
      >
    </ah-dialog>
  `,
})
export class FeedbackDraftRequestDialog {
  protected readonly data = inject<FeedbackDraftRequestData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<FeedbackJiraDraft>>(DialogRef);
  private readonly toasts = inject(ToastService);

  protected readonly topic = this.data.topic;
  protected readonly choices = ISSUE_CHOICES;
  protected readonly capMessages = CAP_MESSAGES;
  protected readonly projectMessages = PROJECT_MESSAGES;
  readonly issueType = signal<FeedbackJiraIssueType>(
    FEEDBACK_DEFAULT_JIRA_ISSUE_TYPE[this.data.topic.type]
  );
  protected readonly project = new FormControl(
    this.data.store.defaultJiraProject() ?? '',
    { nonNullable: true, validators: [projectValidator] }
  );
  protected readonly cap = new FormControl('', {
    nonNullable: true,
    validators: [capValidator],
  });
  private readonly capText = toSignal(this.cap.valueChanges, {
    initialValue: '',
  });
  private readonly capNanoAiu = computed(() => {
    const checked = checkAiuLimit(this.capText(), STORY_DRAFT_MAX_NANO_AIU);
    return 'cap' in checked ? checked.cap : null;
  });
  protected readonly noun = computed(() =>
    this.issueType() === 'Bug' ? 'defect report' : 'user story'
  );
  protected readonly heading = computed(
    () => `Draft a ${FEEDBACK_ISSUE_NOUNS[this.issueType()]} with the agent`
  );
  protected readonly sources = computed(() => {
    const n = this.topic.images.length;
    const shots =
      n === 0
        ? ''
        : n === 1
          ? ' and its screenshot'
          : ` and its ${n} screenshots`;
    return `The agent reads the topic's title, description${shots}.`;
  });
  protected readonly costHeading = computed(() => {
    const cap = this.capNanoAiu();
    return cap === null
      ? "This may spend AIU, up to the server's draft cap"
      : `This may spend up to ${formatCap(cap, 9)} AIU`;
  });
  protected readonly confirmLabel = computed(() => {
    const cap = this.capNanoAiu();
    return cap === null
      ? 'Draft it for me'
      : `Draft it for me · up to ${formatCap(cap, 9)} AIU`;
  });
  protected readonly busy = this.data.store.draftBusy;
  private readonly failure = signal<ApiError | null>(null);
  protected readonly error = computed(() => {
    const failure = this.failure();
    return failure === null ? null : feedbackDraftErrorView(failure, 'draft');
  });

  /** Asks for the draft and closes with it; a refusal keeps the dialog open with the reason. */
  async submit(): Promise<void> {
    this.cap.markAsTouched();
    this.project.markAsTouched();
    if (this.cap.invalid || this.project.invalid || this.busy()) return;
    const project = normaliseProjectKey(this.project.value);
    const result = await this.data.store.requestDraft(this.topic.id, {
      issueType: this.issueType(),
      projectKey: project === '' ? null : project,
      budgetNanoAiu: this.capNanoAiu(),
    });
    if (!result.ok) {
      this.failure.set(result.error);
      return;
    }
    this.toasts.show(
      `The agent is writing the ${FEEDBACK_ISSUE_NOUNS[this.issueType()]}. It shows on the topic when it is ready.`
    );
    this.ref.close(result.value);
  }
}

/* -------------------------------------------------------------------------- */
/*  Check the draft, edit it, create it in Jira                               */
/* -------------------------------------------------------------------------- */

/** A part of a draft edited on its own: one field, the "User story" sentence, or the screenshots' captions. */
type DraftSection =
  StoryFieldKey | 'story' | DefectFieldKey | 'screenshots' | 'target';

type StoryListKey =
  'outOfScope' | 'openQuestions' | 'dependencies' | 'testNotes';
const STORY_LISTS: readonly { key: StoryListKey; label: string }[] = [
  { key: 'outOfScope', label: 'Out of scope' },
  { key: 'openQuestions', label: 'Open questions' },
  { key: 'dependencies', label: 'Dependencies' },
  { key: 'testNotes', label: 'Test notes' },
];

const DEFECT_KINDS: Readonly<Record<DefectFieldKey, StoryFieldKind>> = {
  title: 'text',
  summary: 'prose',
  stepsToReproduce: 'lines',
  expected: 'text',
  actual: 'text',
  environment: 'text',
  openQuestions: 'lines',
};

/** What the draft review dialog is opened with: the page's feedback store and the draft to show. */
export interface FeedbackDraftReviewData {
  readonly store: FeedbackStore;
  readonly draftId: string;
}

/**
 * "Check the defect" / "Check the user story": what the agent wrote, rendered as it will be in Jira, and where it goes.
 * Each section of a ready draft is edited where it stands (point at it or tab to it, then "Edit"), one at a time, and
 * saved at once (0 AIU). Create in Jira is an explicit click and waits until the edit is saved or cancelled; it links
 * the topic and moves it to Looked at. Otherwise "Write it again" or discard. While the agent is still writing it, it
 * says so and can be stopped; a failed draft says why. The draft is read live from the store, which polls it.
 */
@Component({
  selector: 'ah-feedback-draft-review-dialog',
  imports: [
    Banner,
    Button,
    DialogShell,
    Field,
    FieldControl,
    InlineSection,
    ReactiveFormsModule,
  ],
  styles: `
    article {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px;
      border: 1px solid var(--line);
      border-radius: var(--radius-lg);
    }
    .meta {
      padding: 4px 8px;
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    h3 {
      margin: 0;
      font-size: 17px;
      font-weight: 700;
    }
    ol,
    ul {
      margin: 0;
      padding-left: 22px;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .two {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
    }
    @media (max-width: 600px) {
      .two {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .shots {
      list-style: none;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
      gap: 10px;
    }
    .shots li {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .shots img,
    .shots .missing {
      width: 100%;
      aspect-ratio: 16 / 10;
      object-fit: cover;
      border-radius: var(--radius-md);
      border: 1px solid var(--line-soft);
      background: var(--surface-sunken);
    }
    .source {
      padding: 4px 8px;
      display: flex;
      flex-wrap: wrap;
      gap: 4px 14px;
    }
    .again {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    .target {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: flex-end;
      padding: 10px 12px;
      border: 1px solid var(--line);
      border-radius: var(--radius-lg);
    }
    .target ah-field {
      flex: 1 1 160px;
    }
    .types {
      display: flex;
      gap: 6px;
      margin: 0;
      padding: 0;
      border: 0;
    }
    .types label {
      display: flex;
      gap: 6px;
      align-items: center;
      font-size: 13px;
    }
    .types input {
      accent-color: var(--accent);
    }
    .text {
      overflow-wrap: anywhere;
      white-space: pre-wrap;
    }
  `,
  template: `
    <ah-dialog
      icon="check"
      [heading]="heading()"
      [cancelLabel]="draft()?.status === 'created' ? 'Close' : 'Cancel'"
      [confirmLabel]="confirmLabel()"
      [busyLabel]="editing() !== null ? 'Saving…' : 'Creating…'"
      [busy]="busy()"
      [confirmDisabled]="
        (!canCreate() || editing() !== null) && draft()?.status !== 'created'
      "
      [error]="error()"
      (confirm)="confirm()"
    >
      <span ahDialogLead>{{ lead() }}</span>
      @if (draft(); as d) {
        @switch (d.status) {
          @case ('drafting') {
            <ah-banner
              variant="info"
              [heading]="'The agent is writing the ' + noun()"
              >This takes a short while. It shows here as soon as it is ready;
              you can close this meanwhile.</ah-banner
            >
            <div class="again">
              <button
                ahButton
                size="sm"
                type="button"
                [disabled]="busy()"
                (click)="discard()"
              >
                Stop and discard
              </button>
            </div>
          }
          @case ('failed') {
            <ah-banner
              variant="error"
              [heading]="'No ' + noun() + ' was written'"
              ><span class="text">{{
                d.failure ?? 'The agent did not finish.'
              }}</span></ah-banner
            >
            <div class="again">
              <button
                ahButton
                size="sm"
                type="button"
                [disabled]="busy()"
                (click)="rewrite()"
              >
                Try again
              </button>
              <button
                ahButton="ghost"
                size="sm"
                type="button"
                [disabled]="busy()"
                (click)="discard()"
              >
                Discard
              </button>
            </div>
          }
          @default {
            @if (d.story !== null || d.defect !== null) {
              <article [attr.aria-label]="'The ' + noun() + ': ' + title()">
                <div class="meta">
                  @if (d.projectKey !== null) {
                    <span class="ah-tag"
                      >{{ d.projectKey }} · {{ d.issueType }}</span
                    >
                  } @else {
                    <span class="ah-tag">No Jira project</span>
                  }
                  @if (d.status === 'created' && d.jiraKey !== null) {
                    <span class="ah-badge ah-badge--done"
                      ><i class="ah-badge__dot"></i>Created as
                      {{ d.jiraKey }}</span
                    >
                  } @else if (canCreate()) {
                    <span class="ah-badge ah-badge--done"
                      ><i class="ah-badge__dot"></i>Ready to create</span
                    >
                  }
                </div>
                @if (d.story; as s) {
                  <ah-inline-section
                    heading="Title"
                    [fields]="storyFields().title"
                    [editable]="canEdit()"
                    [editing]="editing() === 'title'"
                    [busy]="busy()"
                    (start)="startEdit('title')"
                    (cancelled)="editing.set(null)"
                    (save)="saveEdit($event)"
                  >
                    <h3 class="text">{{ s.title }}</h3>
                  </ah-inline-section>
                  <ah-inline-section
                    heading="User story"
                    [fields]="storyFields().story"
                    [editable]="canEdit()"
                    [editing]="editing() === 'story'"
                    [busy]="busy()"
                    (start)="startEdit('story')"
                    (cancelled)="editing.set(null)"
                    (save)="saveEdit($event)"
                  >
                    <span class="text">{{ sentence(s) }}</span>
                  </ah-inline-section>
                  @if (s.context !== null || d.status === 'ready') {
                    <ah-inline-section
                      heading="Context"
                      [fields]="storyFields().context"
                      [editable]="canEdit()"
                      [editing]="editing() === 'context'"
                      [busy]="busy()"
                      (start)="startEdit('context')"
                      (cancelled)="editing.set(null)"
                      (save)="saveEdit($event)"
                    >
                      <span
                        [class]="s.context === null ? 'ah-muted' : 'text'"
                        >{{ s.context ?? 'None' }}</span
                      >
                    </ah-inline-section>
                  }
                  @if (s.implementedFeature !== null || d.status === 'ready') {
                    <ah-inline-section
                      heading="Implemented feature"
                      [fields]="storyFields().implementedFeature"
                      [editable]="canEdit()"
                      [editing]="editing() === 'implementedFeature'"
                      [busy]="busy()"
                      (start)="startEdit('implementedFeature')"
                      (cancelled)="editing.set(null)"
                      (save)="saveEdit($event)"
                    >
                      <span
                        [class]="
                          s.implementedFeature === null ? 'ah-muted' : 'text'
                        "
                        >{{ s.implementedFeature ?? 'None' }}</span
                      >
                    </ah-inline-section>
                  }
                  <ah-inline-section
                    heading="Acceptance criteria"
                    [fields]="storyFields().acceptanceCriteria"
                    [editable]="canEdit()"
                    [editing]="editing() === 'acceptanceCriteria'"
                    [busy]="busy()"
                    (start)="startEdit('acceptanceCriteria')"
                    (cancelled)="editing.set(null)"
                    (save)="saveEdit($event)"
                  >
                    <ol>
                      @for (criterion of s.acceptanceCriteria; track $index) {
                        <li class="text">{{ criterion }}</li>
                      }
                    </ol>
                  </ah-inline-section>
                  <div class="two">
                    @for (list of storyLists; track list.key) {
                      @if (s[list.key].length > 0 || d.status === 'ready') {
                        <ah-inline-section
                          [heading]="list.label"
                          [fields]="storyFields()[list.key]"
                          [editable]="canEdit()"
                          [editing]="editing() === list.key"
                          [busy]="busy()"
                          (start)="startEdit(list.key)"
                          (cancelled)="editing.set(null)"
                          (save)="saveEdit($event)"
                        >
                          @if (s[list.key].length === 0) {
                            <span class="ah-muted">None</span>
                          } @else {
                            <ul>
                              @for (item of s[list.key]; track $index) {
                                <li class="text">{{ item }}</li>
                              }
                            </ul>
                          }
                        </ah-inline-section>
                      }
                    }
                  </div>
                } @else if (d.defect; as f) {
                  <ah-inline-section
                    heading="Title"
                    [fields]="defectFields().title"
                    [editable]="canEdit()"
                    [editing]="editing() === 'title'"
                    [busy]="busy()"
                    (start)="startEdit('title')"
                    (cancelled)="editing.set(null)"
                    (save)="saveEdit($event)"
                  >
                    <h3 class="text">{{ f.title }}</h3>
                  </ah-inline-section>
                  <ah-inline-section
                    heading="What goes wrong"
                    [fields]="defectFields().summary"
                    [editable]="canEdit()"
                    [editing]="editing() === 'summary'"
                    [busy]="busy()"
                    (start)="startEdit('summary')"
                    (cancelled)="editing.set(null)"
                    (save)="saveEdit($event)"
                  >
                    <span class="text">{{ f.summary }}</span>
                  </ah-inline-section>
                  <ah-inline-section
                    heading="Steps to reproduce"
                    [fields]="defectFields().stepsToReproduce"
                    [editable]="canEdit()"
                    [editing]="editing() === 'stepsToReproduce'"
                    [busy]="busy()"
                    (start)="startEdit('stepsToReproduce')"
                    (cancelled)="editing.set(null)"
                    (save)="saveEdit($event)"
                  >
                    <ol>
                      @for (step of f.stepsToReproduce; track $index) {
                        <li class="text">{{ step }}</li>
                      }
                    </ol>
                  </ah-inline-section>
                  <div class="two">
                    <ah-inline-section
                      heading="Expected"
                      [fields]="defectFields().expected"
                      [editable]="canEdit()"
                      [editing]="editing() === 'expected'"
                      [busy]="busy()"
                      (start)="startEdit('expected')"
                      (cancelled)="editing.set(null)"
                      (save)="saveEdit($event)"
                    >
                      <span class="text">{{ f.expected }}</span>
                    </ah-inline-section>
                    <ah-inline-section
                      heading="Actual"
                      [fields]="defectFields().actual"
                      [editable]="canEdit()"
                      [editing]="editing() === 'actual'"
                      [busy]="busy()"
                      (start)="startEdit('actual')"
                      (cancelled)="editing.set(null)"
                      (save)="saveEdit($event)"
                    >
                      <span class="text">{{ f.actual }}</span>
                    </ah-inline-section>
                  </div>
                  @if (f.environment !== null || d.status === 'ready') {
                    <ah-inline-section
                      heading="Environment"
                      [fields]="defectFields().environment"
                      [editable]="canEdit()"
                      [editing]="editing() === 'environment'"
                      [busy]="busy()"
                      (start)="startEdit('environment')"
                      (cancelled)="editing.set(null)"
                      (save)="saveEdit($event)"
                    >
                      <span
                        [class]="f.environment === null ? 'ah-muted' : 'text'"
                        >{{ f.environment ?? 'None' }}</span
                      >
                    </ah-inline-section>
                  }
                  @if (f.screenshots.length > 0) {
                    <ah-inline-section
                      heading="Screenshots"
                      [fields]="shotFields()"
                      [editable]="canEdit()"
                      [editing]="editing() === 'screenshots'"
                      [busy]="busy()"
                      (start)="startEdit('screenshots')"
                      (cancelled)="editing.set(null)"
                      (save)="saveEdit($event)"
                    >
                      <ul class="shots">
                        @for (shot of f.screenshots; track $index) {
                          <li>
                            @if (shotUrl(shot.image); as url) {
                              <img
                                [src]="url"
                                [alt]="'Screenshot ' + shot.image"
                              />
                            } @else {
                              <span class="missing" aria-hidden="true"></span>
                            }
                            <span class="text"
                              ><strong>{{ shot.image }}.</strong>
                              {{ shot.shows }}</span
                            >
                          </li>
                        }
                      </ul>
                    </ah-inline-section>
                  }
                  @if (f.openQuestions.length > 0 || d.status === 'ready') {
                    <ah-inline-section
                      heading="Open questions"
                      [fields]="defectFields().openQuestions"
                      [editable]="canEdit()"
                      [editing]="editing() === 'openQuestions'"
                      [busy]="busy()"
                      (start)="startEdit('openQuestions')"
                      (cancelled)="editing.set(null)"
                      (save)="saveEdit($event)"
                    >
                      @if (f.openQuestions.length === 0) {
                        <span class="ah-muted">None</span>
                      } @else {
                        <ul>
                          @for (q of f.openQuestions; track $index) {
                            <li class="text">{{ q }}</li>
                          }
                        </ul>
                      }
                    </ah-inline-section>
                  }
                }
                <div class="source ah-hint">
                  <span>From “{{ d.topicTitle }}”</span>
                  @if (editedText(); as edited) {
                    <span>{{ edited }}</span>
                  }
                  @if (d.jiraUrl !== null && d.jiraKey !== null) {
                    <a
                      [href]="d.jiraUrl"
                      target="_blank"
                      rel="noopener noreferrer"
                      >Open {{ d.jiraKey }} in Jira</a
                    >
                  }
                </div>
              </article>
            } @else if (d.status === 'created') {
              <ah-banner
                variant="info"
                [heading]="'Created as ' + (d.jiraKey ?? 'a Jira issue')"
                >The topic is linked to it and looked at.</ah-banner
              >
            }
            @if (d.status === 'ready') {
              @if (d.projectKey === null && editing() !== 'target') {
                <ah-banner
                  variant="notice"
                  heading="This draft has no Jira project yet"
                  >Set where it goes, then create it.</ah-banner
                >
              }
              @if (editing() === 'target') {
                <form
                  class="target"
                  aria-label="Where it goes in Jira"
                  (submit)="$event.preventDefault(); saveTarget()"
                >
                  <ah-field
                    label="Jira project"
                    required
                    [errorMessages]="projectMessages"
                  >
                    <input
                      ahInput
                      mono
                      autocomplete="off"
                      placeholder="PROJ"
                      [formControl]="project"
                    />
                  </ah-field>
                  @if (d.template === 'story') {
                    <fieldset class="types">
                      <legend class="ah-label">Issue type</legend>
                      @for (type of storyTypes; track type) {
                        <label
                          ><input
                            type="radio"
                            name="feedback-draft-target-type"
                            [checked]="targetType() === type"
                            (change)="targetType.set(type)"
                          />{{ type }}</label
                        >
                      }
                    </fieldset>
                  }
                  <span class="again">
                    <button
                      ahButton="ghost"
                      size="sm"
                      type="button"
                      [disabled]="busy()"
                      (click)="editing.set(null)"
                    >
                      Cancel
                    </button>
                    <button
                      ahButton="primary"
                      size="sm"
                      type="submit"
                      [disabled]="busy()"
                    >
                      {{ busy() ? 'Saving…' : 'Save' }}
                    </button>
                  </span>
                </form>
              }
              <div class="again">
                <span class="ah-hint">Not quite right?</span>
                <button
                  ahButton
                  size="sm"
                  type="button"
                  [disabled]="busy() || editing() !== null"
                  (click)="rewrite()"
                >
                  Write it again
                </button>
                <button
                  ahButton="ghost"
                  size="sm"
                  type="button"
                  [disabled]="busy() || editing() !== null"
                  (click)="startTarget()"
                >
                  {{
                    d.projectKey === null
                      ? 'Set the Jira project'
                      : 'Change project or type'
                  }}
                </button>
                <button
                  ahButton="ghost"
                  size="sm"
                  type="button"
                  [disabled]="busy() || editing() !== null"
                  (click)="discard()"
                >
                  Discard
                </button>
              </div>
              <span class="ah-hint"
                >Point at any part, or tab to it, to edit it. Created with
                Ahoy's Jira account; the topic is then linked to it and moves to
                Looked at.</span
              >
            }
          }
        }
      } @else if (replacement() !== null) {
        <ah-banner variant="notice" heading="The old draft was discarded"
          >The new one was not requested. Try again, or close this.</ah-banner
        >
        <div class="again">
          <button
            ahButton
            size="sm"
            type="button"
            [disabled]="busy()"
            (click)="rewrite()"
          >
            Try again
          </button>
        </div>
      } @else if (missing()) {
        <ah-banner variant="notice" heading="This draft was discarded"
          >Close this and draft the topic again if you need to.</ah-banner
        >
      } @else {
        <span class="ah-hint" role="status">Reading the draft…</span>
      }
    </ah-dialog>
  `,
})
export class FeedbackDraftReviewDialog {
  private readonly data = inject<FeedbackDraftReviewData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<FeedbackJiraDraft>>(DialogRef);
  private readonly toasts = inject(ToastService);
  private readonly access = inject(AccessControl);
  private readonly store = this.data.store;

  /** The draft this dialog shows; after "Write it again" the new draft of the same topic. */
  private readonly draftId = signal(this.data.draftId);
  /** Whether the draft could not be found when it was read: discarded meanwhile. */
  protected readonly missing = signal(false);
  /** What "Write it again" asks for, kept once the old draft is discarded so a failed request can be retried alone. */
  protected readonly replacement = signal<{
    readonly topicId: string;
    readonly ask: FeedbackDraftAsk;
  } | null>(null);
  /** The draft as the store has it now; null until it is read, or once discarded. */
  readonly draft = computed(
    () => this.store.drafts().get(this.draftId()) ?? null
  );
  private readonly topic = computed(() => {
    const draft = this.draft();
    return draft === null
      ? null
      : (this.store.topics().find((t) => t.id === draft.topicId) ?? null);
  });
  protected readonly busy = this.store.draftBusy;
  protected readonly noun = computed(() => {
    const draft = this.draft();
    if (draft === null) return 'draft';
    return draft.template === 'defect'
      ? 'defect'
      : draft.issueType === 'Task'
        ? 'task'
        : 'user story';
  });
  protected readonly heading = computed(() =>
    this.draft() === null ? 'Check the draft' : `Check the ${this.noun()}`
  );
  protected readonly title = computed(() => {
    const draft = this.draft();
    return draft?.story?.title ?? draft?.defect?.title ?? '';
  });
  /** Whether Create in Jira can be clicked: a ready draft with its content and a Jira project to put it in. */
  protected readonly canCreate = computed(() => {
    const draft = this.draft();
    return (
      draft !== null &&
      draft.status === 'ready' &&
      (draft.story !== null || draft.defect !== null) &&
      draft.projectKey !== null
    );
  });
  protected readonly confirmLabel = computed(() => {
    const draft = this.draft();
    if (draft?.status === 'created') return 'Done';
    return draft === null
      ? 'Create in Jira'
      : `Create ${FEEDBACK_ISSUE_NOUNS[draft.issueType]} in Jira`;
  });
  protected readonly lead = computed(() => {
    const draft = this.draft();
    if (draft === null)
      return this.missing() || this.replacement() !== null ? '' : 'One moment.';
    const spent =
      draft.run === null ? '' : ` · ${formatCap(draft.spentNanoAiu, 2)} AIU`;
    const by = `Asked for by ${authorLabel(draft.createdBy, this.access.nameOf(draft.createdBy))} on ${meetingDay(draft.createdAt)} at ${meetingTime(draft.createdAt)}`;
    return `Written by the agent${spent}. ${by}.`;
  });
  /** "Edited by Sam on 15 Oct at 09:40" once a person edited the draft by hand; null while it is the agent's. */
  protected readonly editedText = computed(() => {
    const draft = this.draft();
    if (draft === null || draft.editedBy === null || draft.editedAt === null)
      return null;
    const who = authorLabel(draft.editedBy, this.access.nameOf(draft.editedBy));
    return `Edited by ${who} on ${meetingDay(draft.editedAt)} at ${meetingTime(draft.editedAt)}`;
  });
  private readonly failure = signal<{
    error: ApiError;
    action: FeedbackDraftAction;
  } | null>(null);
  protected readonly error = computed(() => {
    const failure = this.failure();
    return failure === null
      ? null
      : feedbackDraftErrorView(failure.error, failure.action);
  });

  protected readonly sentence = storySentence;
  protected readonly storyLists = STORY_LISTS;
  protected readonly storyTypes: readonly FeedbackJiraIssueType[] = [
    'Story',
    'Task',
  ];
  protected readonly projectMessages = PROJECT_MESSAGES;
  protected readonly project = new FormControl('', {
    nonNullable: true,
    validators: [projectValidator],
  });
  protected readonly targetType = signal<FeedbackJiraIssueType>('Story');

  /** The section being edited, or null; one at a time. */
  protected readonly editing = signal<DraftSection | null>(null);
  /** Whether sections offer "Edit": a ready draft, nothing being sent, no section already open. */
  protected readonly canEdit = computed(() => {
    const draft = this.draft();
    return (
      draft?.status === 'ready' &&
      (draft.story !== null || draft.defect !== null) &&
      this.editing() === null &&
      !this.busy()
    );
  });
  protected readonly storyFields = computed(
    (): Record<StoryFieldKey | 'story', InlineField[]> => {
      const story = this.draft()?.story ?? null;
      const field = (
        key: StoryFieldKey,
        label: string,
        required: boolean,
        max: number
      ): InlineField => ({
        key,
        label,
        required,
        max,
        kind: STORY_FIELD_KINDS[key],
        singleLine: key === 'title' || key === 'role',
        text: story === null ? '' : storyFieldText(story, key),
      });
      return {
        title: [field('title', 'Title', true, STORY_TITLE_MAX)],
        story: [
          field('role', 'As a', true, STORY_TEXT_MAX),
          field('want', 'I want', true, STORY_TEXT_MAX),
          field('soThat', 'So that', true, STORY_TEXT_MAX),
        ],
        role: [],
        want: [],
        soThat: [],
        context: [field('context', 'Context', false, STORY_PROSE_MAX)],
        implementedFeature: [
          field(
            'implementedFeature',
            'Implemented feature',
            false,
            STORY_PROSE_MAX
          ),
        ],
        acceptanceCriteria: [
          field(
            'acceptanceCriteria',
            'Acceptance criteria',
            true,
            STORY_TEXT_MAX
          ),
        ],
        outOfScope: [
          field('outOfScope', 'Out of scope', false, STORY_TEXT_MAX),
        ],
        openQuestions: [
          field('openQuestions', 'Open questions', false, STORY_TEXT_MAX),
        ],
        dependencies: [
          field('dependencies', 'Dependencies', false, STORY_TEXT_MAX),
        ],
        testNotes: [field('testNotes', 'Test notes', false, STORY_TEXT_MAX)],
      };
    }
  );
  protected readonly defectFields = computed(
    (): Record<DefectFieldKey, InlineField[]> => {
      const defect = this.draft()?.defect ?? null;
      const field = (
        key: DefectFieldKey,
        label: string,
        required: boolean,
        max: number
      ): InlineField[] => [
        {
          key,
          label,
          required,
          max,
          kind: DEFECT_KINDS[key],
          singleLine: key === 'title',
          text: defect === null ? '' : defectFieldText(defect, key),
        },
      ];
      return {
        title: field('title', 'Title', true, DEFECT_TITLE_MAX),
        summary: field('summary', 'What goes wrong', true, DEFECT_SUMMARY_MAX),
        stepsToReproduce: field(
          'stepsToReproduce',
          'Steps to reproduce',
          true,
          DEFECT_TEXT_MAX
        ),
        expected: field('expected', 'Expected', true, DEFECT_TEXT_MAX),
        actual: field('actual', 'Actual', true, DEFECT_TEXT_MAX),
        environment: field(
          'environment',
          'Environment',
          false,
          DEFECT_TEXT_MAX
        ),
        openQuestions: field(
          'openQuestions',
          'Open questions',
          false,
          DEFECT_TEXT_MAX
        ),
      };
    }
  );
  /** One caption field per screenshot the report points at. */
  protected readonly shotFields = computed((): InlineField[] =>
    (this.draft()?.defect?.screenshots ?? []).map((shot, i) => ({
      key: defectShotKey(i),
      label: `Screenshot ${shot.image} shows`,
      required: true,
      max: DEFECT_SHOWS_MAX,
      kind: 'text',
      text: shot.shows,
    }))
  );

  constructor() {
    void this.read();
  }

  private async read(): Promise<void> {
    const result = await this.store.loadDraft(this.draftId());
    if (!result.ok) {
      if (result.error.kind === 'problem' && result.error.status === 404)
        this.missing.set(true);
      else this.failure.set({ error: result.error, action: 'edit' });
      return;
    }
    const images = this.topic()?.images ?? [];
    this.store.ensureImages(images.map((i) => i.id));
  }

  /** The object URL of the topic's `position`-th image (from 1), once loaded. */
  protected shotUrl(position: number): string | null {
    const image = this.topic()?.images[position - 1];
    return image === undefined
      ? null
      : (this.store.imageUrls().get(image.id) ?? null);
  }

  /** Create in Jira, or Done once created. */
  async confirm(): Promise<void> {
    const draft = this.draft();
    if (draft === null || this.busy()) return;
    if (draft.status === 'created') {
      this.ref.close(draft);
      return;
    }
    if (!this.canCreate() || this.editing() !== null) return;
    this.failure.set(null);
    const result = await this.store.createDraftIssue(draft.id);
    if (!result.ok) {
      this.failure.set({ error: result.error, action: 'create' });
      return;
    }
    this.toasts.show(
      `Created ${result.value.jiraKey ?? 'the issue'} in Jira. Topic moved to Looked at.`
    );
    this.ref.close(result.value);
  }

  /** "Write it again" or "Try again": discards this draft and asks for a new one; the dialog follows it. */
  async rewrite(): Promise<void> {
    const draft = this.draft();
    let pending = this.replacement();
    if (this.busy() || (draft === null && pending === null)) return;
    this.failure.set(null);
    if (draft !== null) {
      const discarded = await this.store.discardDraft(draft.id);
      if (!discarded.ok) {
        this.failure.set({ error: discarded.error, action: 'draft' });
        return;
      }
      pending = {
        topicId: draft.topicId,
        ask: {
          issueType: draft.issueType,
          projectKey: draft.projectKey,
          budgetNanoAiu: draft.run?.budgetNanoAiu ?? null,
        },
      };
      this.replacement.set(pending);
    }
    if (pending === null) return;
    const result = await this.store.requestDraft(pending.topicId, pending.ask);
    if (!result.ok) {
      this.failure.set({ error: result.error, action: 'draft' });
      return;
    }
    this.replacement.set(null);
    this.draftId.set(result.value.id);
  }

  /** Discards the draft (a run still writing it stops) and closes. */
  async discard(): Promise<void> {
    const draft = this.draft();
    if (draft === null || this.busy()) return;
    this.failure.set(null);
    const result = await this.store.discardDraft(draft.id);
    if (!result.ok) {
      this.failure.set({ error: result.error, action: 'discard' });
      return;
    }
    this.toasts.show('Draft discarded.');
    this.ref.close();
  }

  /** Starts editing one section, when no other section is open and nothing is being sent. */
  startEdit(section: DraftSection): void {
    if (!this.canEdit()) return;
    this.failure.set(null);
    this.editing.set(section);
  }

  /** Opens the project and issue type, filled with the draft's. */
  startTarget(): void {
    const draft = this.draft();
    if (draft === null || !this.canEdit()) return;
    this.project.setValue(
      draft.projectKey ?? this.store.defaultJiraProject() ?? ''
    );
    this.project.markAsUntouched();
    this.targetType.set(draft.issueType);
    this.failure.set(null);
    this.editing.set('target');
  }

  /** Saves the project and, for a story, Story or Task. 0 AIU. */
  async saveTarget(): Promise<void> {
    const draft = this.draft();
    if (draft === null || this.busy()) return;
    this.project.markAsTouched();
    const projectKey = normaliseProjectKey(this.project.value);
    if (projectKey === '' || this.project.invalid) {
      this.project.setErrors({ project: true });
      return;
    }
    const issueType =
      draft.template === 'story' ? this.targetType() : draft.issueType;
    const result = await this.store.editDraft(draft.id, {
      projectKey,
      ...(issueType !== draft.issueType ? { issueType } : {}),
    });
    if (!result.ok) {
      this.failure.set({ error: result.error, action: 'edit' });
      return;
    }
    this.editing.set(null);
  }

  /** Saves one section's edit into the whole draft (0 AIU); the section goes back to text once it is saved. */
  async saveEdit(edits: Readonly<Record<string, string>>): Promise<void> {
    const draft = this.draft();
    if (draft === null || this.busy()) return;
    this.failure.set(null);
    const body =
      draft.story !== null
        ? { story: withStoryEdit(draft.story, edits) as StoryTemplate }
        : draft.defect !== null
          ? { defect: withDefectEdit(draft.defect, edits) as DefectTemplate }
          : null;
    if (body === null) return;
    const result = await this.store.editDraft(draft.id, body);
    if (!result.ok) {
      this.failure.set({ error: result.error, action: 'edit' });
      return;
    }
    this.editing.set(null);
  }
}

/** The template a fresh draft of a topic would be written in, for the row's wording. */
export function draftTemplateOf(topic: FeedbackTopic): 'defect' | 'story' {
  return feedbackDraftTemplate(FEEDBACK_DEFAULT_JIRA_ISSUE_TYPE[topic.type]);
}

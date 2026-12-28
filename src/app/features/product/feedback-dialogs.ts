import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  Component,
  computed,
  DestroyRef,
  HostListener,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { ApiError } from '@core/api/api-error';
import {
  FEEDBACK_TOPIC_TYPES,
  type FeedbackImage,
  type FeedbackSection,
  type FeedbackTopic,
  type FeedbackTopicType,
} from '@core/api/types';
import {
  FEEDBACK_LABEL_NAME_MAX,
  FEEDBACK_TOPIC_DESCRIPTION_MAX,
  FEEDBACK_TOPIC_IMAGES_MAX,
  FEEDBACK_TOPIC_TITLE_MAX,
  FEEDBACK_TYPE_LABELS,
  isValidFeedbackJiraKey,
  shortFeedbackDate,
} from '@domain/feedback';
import { imageFileRefusal } from '@domain/meetings';
import { Button } from '@ui/button/button';
import {
  DIALOG_TITLE_ID,
  DialogShell,
  type DialogError,
} from '@ui/dialog/dialog';
import { Field, FieldControl } from '@ui/field/field';
import { Icon } from '@ui/icon/icon';
import { Skeleton } from '@ui/skeleton/skeleton';
import type { FeedbackStore } from './feedback-store';
import { conversationErrorView } from './product-errors';

function toDialogError(error: ApiError | null): DialogError | null {
  return error === null ? null : conversationErrorView(error);
}

/* -------------------------------------------------------------------------- */
/*  1. Add / Edit Feedback Topic Dialog                                       */
/* -------------------------------------------------------------------------- */

export interface FeedbackTopicDialogData {
  readonly store: FeedbackStore;
  readonly sectionId: string;
  readonly sectionName: string;
  readonly topic?: FeedbackTopic;
}

interface StagedImage {
  readonly file: File;
  readonly previewUrl: string;
}

@Component({
  selector: 'ah-feedback-topic-dialog',
  imports: [Button, DialogShell, Field, FieldControl, FormsModule, Icon],
  styles: `
    .form {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .type-row {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .type-choice {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: var(--radius-md);
      border: 1px solid var(--line);
      background: var(--surface);
      color: var(--ink);
      font: inherit;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
    }
    .type-choice:hover {
      background: var(--surface-hover);
    }
    .type-choice[aria-pressed='true'] {
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent-text);
      font-weight: 600;
    }
    .upload-zone {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px;
      border: 1px dashed var(--line-strong);
      border-radius: var(--radius-md);
      background: var(--surface-sunken);
    }
    .upload-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .file-input {
      display: none;
    }
    .thumbs {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .thumb {
      position: relative;
      width: 68px;
      height: 52px;
      border-radius: var(--radius-sm);
      overflow: hidden;
      border: 1px solid var(--line);
      background: var(--surface);
    }
    .thumb img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .thumb-remove {
      position: absolute;
      top: 2px;
      right: 2px;
      width: 20px;
      height: 20px;
      display: grid;
      place-items: center;
      border: 0;
      border-radius: var(--radius-sm);
      background: var(--surface-raised);
      color: var(--ink);
      cursor: pointer;
      padding: 0;
    }
    .thumb-remove:hover {
      background: var(--danger);
      color: var(--surface);
    }
    textarea.ah-input {
      min-height: 96px;
      resize: vertical;
    }
  `,
  template: `
    <ah-dialog
      [heading]="editing ? 'Edit topic' : 'Add topic to ' + data.sectionName"
      [confirmLabel]="editing ? 'Save changes' : 'Add topic'"
      busyLabel="Saving…"
      [busy]="saving()"
      [confirmDisabled]="!canSave()"
      [error]="dialogError()"
      (confirm)="save()"
    >
      <span ahDialogLead>
        {{
          editing
            ? 'Update the details or screenshots for this stakeholder topic.'
            : 'Describe what you noticed or need. Product reviews every topic here.'
        }}
      </span>
      <form class="form" (ngSubmit)="save()">
        <ah-field label="Topic title" required>
          <input
            ahInput
            id="fb-topic-title"
            name="title"
            type="text"
            [maxlength]="maxTitle"
            placeholder="Short summary of the issue or idea"
            [ngModel]="title()"
            (ngModelChange)="title.set($event)"
            required
          />
        </ah-field>

        <div class="ah-field">
          <span class="ah-label">What does this look like?</span>
          <div class="type-row" role="group" aria-label="Topic type">
            @for (kind of types; track kind) {
              <button
                type="button"
                class="type-choice"
                [attr.aria-pressed]="type() === kind"
                (click)="type.set(kind)"
              >
                {{ typeLabels[kind] }}
              </button>
            }
          </div>
        </div>

        @if (labels().length > 0) {
          <ah-field
            label="Label"
            hint="The part of FIO this is about. The product team can change it later."
          >
            <select
              ahInput
              id="fb-topic-label"
              name="labelId"
              [ngModel]="labelId()"
              (ngModelChange)="labelId.set($event)"
            >
              <option [ngValue]="null">No label</option>
              @for (label of labels(); track label.id) {
                <option [ngValue]="label.id">{{ label.name }}</option>
              }
            </select>
          </ah-field>
        }

        <ah-field
          label="Description"
          hint="Include steps, affected market, or expected outcome."
        >
          <textarea
            ahInput
            id="fb-topic-desc"
            name="description"
            placeholder="What happens today, and what should happen instead?"
            [maxlength]="maxDescription"
            [ngModel]="description()"
            (ngModelChange)="description.set($event)"
            (paste)="onPaste($event)"
          ></textarea>
        </ah-field>

        <div class="upload-zone">
          <div class="upload-head">
            <span class="ah-hint">
              Screenshots ({{ totalImageCount() }}/{{ maxImages }}) · paste or
              attach PNG, JPEG, WebP, or GIF
            </span>
            @if (totalImageCount() < maxImages) {
              <button
                ahButton
                size="sm"
                type="button"
                [disabled]="saving()"
                (click)="filePicker.click()"
              >
                Attach image
              </button>
              <input
                #filePicker
                class="file-input"
                type="file"
                tabindex="-1"
                aria-hidden="true"
                accept="image/png,image/jpeg,image/webp,image/gif"
                multiple
                (change)="onFilesPicked($event)"
              />
            }
          </div>
          @if (imageError(); as imgErr) {
            <span class="ah-error">{{ imgErr }}</span>
          }
          @if (shownImages().length > 0 || staged().length > 0) {
            <div class="thumbs">
              @for (img of shownImages(); track img.id) {
                <div class="thumb">
                  @if (imageUrl(img.id); as url) {
                    <img [src]="url" alt="Attached screenshot" />
                  }
                  <button
                    type="button"
                    class="thumb-remove"
                    aria-label="Remove screenshot"
                    [disabled]="saving()"
                    (click)="removeExisting(img.id)"
                  >
                    <ah-icon name="close" [size]="12" />
                  </button>
                </div>
              }
              @for (item of staged(); track item.previewUrl; let i = $index) {
                <div class="thumb">
                  <img [src]="item.previewUrl" alt="New screenshot preview" />
                  <button
                    type="button"
                    class="thumb-remove"
                    aria-label="Remove new screenshot"
                    [disabled]="saving()"
                    (click)="removeStaged(i)"
                  >
                    <ah-icon name="close" [size]="12" />
                  </button>
                </div>
              }
            </div>
          }
        </div>
      </form>
    </ah-dialog>
  `,
})
export class FeedbackTopicDialog {
  protected readonly data = inject<FeedbackTopicDialogData>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef<FeedbackTopic | undefined>);

  protected readonly editing = this.data.topic !== undefined;
  /** The topic as saved so far: set once Add creates it, so a retry after a failed upload does not create it again. */
  private readonly saved = signal<FeedbackTopic | undefined>(this.data.topic);
  protected readonly types = FEEDBACK_TOPIC_TYPES;
  protected readonly typeLabels = FEEDBACK_TYPE_LABELS;
  protected readonly maxTitle = FEEDBACK_TOPIC_TITLE_MAX;
  protected readonly maxDescription = FEEDBACK_TOPIC_DESCRIPTION_MAX;
  protected readonly maxImages = FEEDBACK_TOPIC_IMAGES_MAX;

  protected readonly title = signal(this.data.topic?.title ?? '');
  protected readonly description = signal(this.data.topic?.description ?? '');
  protected readonly type = signal<FeedbackTopicType>(
    this.data.topic?.type ?? 'defect'
  );
  protected readonly labels = this.data.store.labels;
  protected readonly labelId = signal<string | null>(
    this.data.topic?.labelId ?? null
  );
  protected readonly existingImages = signal<readonly FeedbackImage[]>(
    this.data.topic?.images ?? []
  );
  /** Screenshots taken off in this dialog; they go from the topic only when Save succeeds, so Cancel loses nothing. */
  private readonly removedIds = signal<ReadonlySet<string>>(new Set());
  protected readonly shownImages = computed(() =>
    this.existingImages().filter((i) => !this.removedIds().has(i.id))
  );
  protected readonly staged = signal<readonly StagedImage[]>([]);
  protected readonly imageError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<ApiError | null>(null);

  protected readonly dialogError = computed(() => toDialogError(this.error()));
  protected readonly totalImageCount = computed(
    () => this.shownImages().length + this.staged().length
  );
  protected readonly canSave = computed(
    () =>
      this.title().trim().length > 0 &&
      this.description().trim().length <= FEEDBACK_TOPIC_DESCRIPTION_MAX
  );

  constructor() {
    const existing = this.data.topic?.images ?? [];
    if (existing.length > 0) {
      this.data.store.ensureImages(existing.map((i) => i.id));
    }
    inject(DestroyRef).onDestroy(() => {
      for (const s of this.staged()) URL.revokeObjectURL(s.previewUrl);
    });
  }

  protected imageUrl(id: string): string | undefined {
    return this.data.store.imageUrls().get(id);
  }

  protected onFilesPicked(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files !== null) this.stageFiles([...input.files]);
    input.value = '';
  }

  protected onPaste(event: ClipboardEvent): void {
    const files = [...(event.clipboardData?.files ?? [])].filter((f) =>
      f.type.startsWith('image/')
    );
    if (files.length === 0) return;
    event.preventDefault();
    this.stageFiles(files);
  }

  private stageFiles(files: readonly File[]): void {
    this.imageError.set(null);
    const next = [...this.staged()];
    for (const file of files) {
      if (this.shownImages().length + next.length >= this.maxImages) {
        this.imageError.set(
          `At most ${this.maxImages} screenshots can be attached to a topic.`
        );
        break;
      }
      const refusal = imageFileRefusal(file);
      if (refusal !== null) {
        this.imageError.set(refusal);
        continue;
      }
      next.push({ file, previewUrl: URL.createObjectURL(file) });
    }
    this.staged.set(next);
  }

  protected removeStaged(index: number): void {
    const list = [...this.staged()];
    const [removed] = list.splice(index, 1);
    if (removed !== undefined) URL.revokeObjectURL(removed.previewUrl);
    this.staged.set(list);
  }

  protected removeExisting(imageId: string): void {
    this.imageError.set(null);
    this.removedIds.set(new Set([...this.removedIds(), imageId]));
  }

  protected async save(): Promise<void> {
    if (!this.canSave() || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    const previous = this.saved();
    const labelId = this.labelId();
    // Only a changed label is sent, so an edit never trips over a label deleted meanwhile.
    const labelChanged = labelId !== (previous?.labelId ?? null);
    const body = {
      title: this.title().trim(),
      description: this.description().trim(),
      type: this.type(),
      ...(labelChanged ? { labelId } : {}),
    };
    const written =
      previous === undefined
        ? await this.data.store.createTopic(this.data.sectionId, body)
        : await this.data.store.updateTopic(previous.id, body);
    if (!written.ok) {
      this.saving.set(false);
      this.error.set(written.error);
      return;
    }
    let latest = written.value;
    this.saved.set(latest);
    // Removals first, so the topic has room for the new screenshots; one that fails is retried on the next Save.
    for (const imageId of [...this.removedIds()]) {
      const removed = await this.data.store.deleteImage(latest.id, imageId);
      if (!removed.ok) {
        this.saving.set(false);
        this.error.set(removed.error);
        return;
      }
      this.existingImages.set(
        this.existingImages().filter((i) => i.id !== imageId)
      );
      this.removedIds.set(
        new Set([...this.removedIds()].filter((id) => id !== imageId))
      );
    }
    // Each upload leaves the staged list as it lands, so a retry sends only the screenshots still missing.
    for (const item of [...this.staged()]) {
      const uploaded = await this.data.store.addImage(latest.id, item.file);
      if (!uploaded.ok) {
        this.saving.set(false);
        this.error.set(uploaded.error);
        return;
      }
      latest = uploaded.value;
      this.saved.set(latest);
      URL.revokeObjectURL(item.previewUrl);
      this.staged.set(this.staged().filter((s) => s !== item));
      this.existingImages.set(latest.images);
      this.data.store.ensureImages(latest.images.map((i) => i.id));
    }
    this.saving.set(false);
    this.ref.close(latest);
  }
}

/* -------------------------------------------------------------------------- */
/*  2. Create / Rename Section Dialog                                         */
/* -------------------------------------------------------------------------- */

export interface FeedbackSectionDialogData {
  readonly store: FeedbackStore;
  readonly section?: FeedbackSection;
}

@Component({
  selector: 'ah-feedback-section-dialog',
  imports: [DialogShell, Field, FieldControl, FormsModule],
  styles: `
    .form {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
  `,
  template: `
    <ah-dialog
      [heading]="editing ? 'Rename section' : 'New feedback section'"
      [confirmLabel]="editing ? 'Save name' : 'Create section'"
      busyLabel="Saving…"
      [busy]="saving()"
      [confirmDisabled]="name().trim().length === 0"
      [error]="dialogError()"
      (confirm)="save()"
    >
      <span ahDialogLead>
        {{
          editing
            ? 'All topics in this section keep their history.'
            : 'Group stakeholder topics by quarter, theme, or release (for example, Q2 2027).'
        }}
      </span>
      <form class="form" (ngSubmit)="save()">
        <ah-field label="Section name" required>
          <input
            ahInput
            id="fb-section-name"
            name="name"
            type="text"
            maxlength="80"
            placeholder="e.g. Q2 2027"
            [ngModel]="name()"
            (ngModelChange)="name.set($event)"
            required
          />
        </ah-field>
      </form>
    </ah-dialog>
  `,
})
export class FeedbackSectionDialog {
  protected readonly data = inject<FeedbackSectionDialogData>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef<FeedbackSection | undefined>);

  protected readonly editing = this.data.section !== undefined;
  protected readonly name = signal(this.data.section?.name ?? '');
  protected readonly saving = signal(false);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly dialogError = computed(() => toDialogError(this.error()));

  protected async save(): Promise<void> {
    const trimmed = this.name().trim();
    if (trimmed.length === 0 || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    const res =
      this.data.section === undefined
        ? await this.data.store.createSection(trimmed)
        : await this.data.store.updateSection(this.data.section.id, {
            name: trimmed,
          });
    this.saving.set(false);
    if (!res.ok) {
      this.error.set(res.error);
      return;
    }
    this.ref.close(res.value);
  }
}

/* -------------------------------------------------------------------------- */
/*  3. Move Topic to Section Dialog                                           */
/* -------------------------------------------------------------------------- */

export interface FeedbackMoveDialogData {
  readonly store: FeedbackStore;
  readonly topic: FeedbackTopic;
  readonly sections: readonly FeedbackSection[];
}

@Component({
  selector: 'ah-feedback-move-dialog',
  imports: [DialogShell, Field, FieldControl, FormsModule],
  styles: `
    .form {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
  `,
  template: `
    <ah-dialog
      heading="Move topic to section"
      [subtitle]="data.topic.title"
      confirmLabel="Move topic"
      busyLabel="Moving…"
      [busy]="saving()"
      [confirmDisabled]="targetId() === ''"
      [error]="dialogError()"
      (confirm)="save()"
    >
      <form class="form" (ngSubmit)="save()">
        <ah-field label="Destination section">
          <select
            ahInput
            id="fb-move-section"
            name="sectionId"
            [ngModel]="targetId()"
            (ngModelChange)="targetId.set($event)"
          >
            @for (section of destinations; track section.id) {
              <option [value]="section.id">{{ section.name }}</option>
            }
          </select>
        </ah-field>
      </form>
    </ah-dialog>
  `,
})
export class FeedbackMoveDialog {
  protected readonly data = inject<FeedbackMoveDialogData>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef<FeedbackTopic | undefined>);

  protected readonly destinations = this.data.sections.filter(
    (s) => s.archivedAt === null && s.id !== this.data.topic.sectionId
  );
  protected readonly targetId = signal(this.destinations[0]?.id ?? '');
  protected readonly saving = signal(false);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly dialogError = computed(() => toDialogError(this.error()));

  protected async save(): Promise<void> {
    if (this.targetId() === '' || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    const res = await this.data.store.updateTopic(this.data.topic.id, {
      sectionId: this.targetId(),
    });
    this.saving.set(false);
    if (!res.ok) {
      this.error.set(res.error);
      return;
    }
    this.ref.close(res.value);
  }
}

/* -------------------------------------------------------------------------- */
/*  4. Link Existing Jira Issue Dialog                                        */
/* -------------------------------------------------------------------------- */

export interface FeedbackJiraDialogData {
  readonly store: FeedbackStore;
  readonly topic: FeedbackTopic;
}

/** "Already in Jira: link it…": links an existing issue and moves the topic to Looked at. Drafting a new one is the agent's (feedback-draft-dialogs). */
@Component({
  selector: 'ah-feedback-jira-dialog',
  imports: [DialogShell, Field, FieldControl, FormsModule],
  styles: `
    .form {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
  `,
  template: `
    <ah-dialog
      heading="Link existing Jira issue"
      confirmLabel="Link issue"
      busyLabel="Working…"
      [busy]="saving()"
      [confirmDisabled]="!canSave()"
      [error]="dialogError()"
      (confirm)="save()"
    >
      <span ahDialogLead>
        Links an existing Jira issue and moves this topic to Looked at.
      </span>
      <form class="form" (ngSubmit)="save()">
        <ah-field label="Jira issue key" hint="For example, PROJ-412." required>
          <input
            ahInput
            mono
            id="fb-jira-key"
            name="jiraKey"
            type="text"
            placeholder="PROJ-412"
            [ngModel]="jiraKey()"
            (ngModelChange)="jiraKey.set($event)"
            required
          />
        </ah-field>
      </form>
    </ah-dialog>
  `,
})
export class FeedbackJiraDialog {
  protected readonly data = inject<FeedbackJiraDialogData>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef<FeedbackTopic | undefined>);

  protected readonly jiraKey = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly dialogError = computed(() => toDialogError(this.error()));

  protected readonly canSave = computed(() =>
    isValidFeedbackJiraKey(this.jiraKey())
  );

  protected async save(): Promise<void> {
    if (!this.canSave() || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    const res = await this.data.store.setOutcome(this.data.topic.id, {
      bucket: 'looked',
      kind: 'jira',
      jiraKey: this.jiraKey().trim().toUpperCase(),
    });
    this.saving.set(false);
    if (!res.ok) {
      this.error.set(res.error);
      return;
    }
    this.ref.close(res.value);
  }
}

/* -------------------------------------------------------------------------- */
/*  5. Add Topic to Meeting Dialog                                            */
/* -------------------------------------------------------------------------- */

export interface FeedbackMeetingDialogData {
  readonly store: FeedbackStore;
  readonly topic: FeedbackTopic;
}

@Component({
  selector: 'ah-feedback-meeting-dialog',
  imports: [DialogShell, Field, FieldControl, FormsModule, Skeleton],
  styles: `
    .form {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
  `,
  template: `
    <ah-dialog
      heading="Add topic to a meeting"
      confirmLabel="Add to meeting"
      busyLabel="Adding…"
      [busy]="saving()"
      [confirmDisabled]="meetingId() === ''"
      [error]="dialogError()"
      (confirm)="save()"
    >
      <span ahDialogLead
        >Adds this topic to the meeting agenda. The topic stays in To look at
        until you decide an outcome.</span
      >
      <form class="form" (ngSubmit)="save()">
        @if (meetings() === null) {
          <ah-skeleton width="100%" [height]="36" />
        } @else if (available().length === 0) {
          <p class="ah-hint">
            No upcoming or in-progress meetings are available to add this topic
            to.
          </p>
        } @else {
          <ah-field label="Meeting">
            <select
              ahInput
              id="fb-meeting-select"
              name="meetingId"
              [ngModel]="meetingId()"
              (ngModelChange)="meetingId.set($event)"
            >
              @for (m of available(); track m.id) {
                <option [value]="m.id">
                  {{ m.title }} · {{ shortDate(m.startsAt) }}
                </option>
              }
            </select>
          </ah-field>
        }
      </form>
    </ah-dialog>
  `,
})
export class FeedbackMeetingDialog {
  protected readonly data = inject<FeedbackMeetingDialogData>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef<FeedbackTopic | undefined>);

  protected readonly shortDate = shortFeedbackDate;
  protected readonly meetings = this.data.store.meetings;
  protected readonly available = computed(() => {
    const linked = new Set(this.data.topic.meetings.map((m) => m.meetingId));
    return (this.meetings() ?? []).filter((m) => !linked.has(m.id));
  });
  protected readonly meetingId = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly dialogError = computed(() =>
    toDialogError(this.error() ?? this.data.store.meetingsError())
  );

  constructor() {
    void this.data.store.loadMeetings().then(() => {
      const first = this.available()[0];
      if (first !== undefined && this.meetingId() === '') {
        this.meetingId.set(first.id);
      }
    });
  }

  protected async save(): Promise<void> {
    if (this.meetingId() === '' || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    const res = await this.data.store.addToMeeting(
      this.data.topic.id,
      this.meetingId()
    );
    this.saving.set(false);
    if (!res.ok) {
      this.error.set(res.error);
      return;
    }
    this.ref.close(res.value);
  }
}

/* -------------------------------------------------------------------------- */
/*  6. Delete Topic Confirmation Dialog                                       */
/* -------------------------------------------------------------------------- */

export interface FeedbackDeleteDialogData {
  readonly store: FeedbackStore;
  readonly topic: FeedbackTopic;
}

@Component({
  selector: 'ah-feedback-delete-dialog',
  imports: [DialogShell],
  template: `
    <ah-dialog
      heading="Delete topic?"
      kind="danger"
      confirmLabel="Delete topic"
      busyLabel="Deleting…"
      [busy]="deleting()"
      [error]="dialogError()"
      (confirm)="confirm()"
    >
      <span ahDialogLead
        >This removes the topic and any attached screenshots from the section.
        Linked Jira issues or meetings stay untouched.</span
      >
      <p>
        <strong>{{ data.topic.title }}</strong>
      </p>
    </ah-dialog>
  `,
})
export class FeedbackDeleteDialog {
  protected readonly data = inject<FeedbackDeleteDialogData>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef<boolean>);

  protected readonly deleting = signal(false);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly dialogError = computed(() => toDialogError(this.error()));

  protected async confirm(): Promise<void> {
    if (this.deleting()) return;
    this.deleting.set(true);
    this.error.set(null);
    const res = await this.data.store.deleteTopic(this.data.topic.id);
    this.deleting.set(false);
    if (!res.ok) {
      this.error.set(res.error);
      return;
    }
    this.ref.close(true);
  }
}

/* -------------------------------------------------------------------------- */
/*  6b. Manage Labels Dialog                                                  */
/* -------------------------------------------------------------------------- */

export interface FeedbackLabelsDialogData {
  readonly store: FeedbackStore;
}

interface LabelDraft {
  readonly key: number;
  /** Null until the label exists on the server. */
  readonly id: string | null;
  readonly saved: string;
  readonly name: string;
  readonly deleted: boolean;
}

@Component({
  selector: 'ah-feedback-labels-dialog',
  imports: [Button, DialogShell, FormsModule, Icon],
  styles: `
    .list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .label-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .hash {
      flex: none;
      width: 12px;
      color: var(--ink-muted);
      font-weight: 700;
    }
    .label-row input {
      flex: 1;
      min-width: 0;
    }
    .uses {
      flex: none;
      min-width: 64px;
      font-size: 11.5px;
      color: var(--ink-muted);
    }
    .removed {
      flex: 1;
      color: var(--ink-muted);
      text-decoration: line-through;
    }
    .remove {
      flex: none;
      width: 28px;
      height: 28px;
      padding: 0;
      display: grid;
      place-items: center;
      border: 1px solid transparent;
      border-radius: var(--radius-sm);
      background: none;
      color: var(--ink-muted);
      cursor: pointer;
    }
    .remove:hover {
      border-color: var(--line);
      background: var(--surface-hover);
      color: var(--danger-text);
    }
    .empty {
      margin: 0;
      color: var(--ink-muted);
      font-size: 12.5px;
    }
    .add {
      margin-top: 10px;
    }
  `,
  template: `
    <ah-dialog
      heading="Labels"
      confirmLabel="Save labels"
      busyLabel="Saving…"
      [busy]="saving()"
      [confirmDisabled]="!canSave()"
      [error]="dialogError()"
      (confirm)="save()"
    >
      <span ahDialogLead>
        Labels are shared by every section. Deleting one leaves its topics
        without a label.
      </span>
      <div class="list">
        @for (row of rows(); track row.key) {
          <div class="label-row">
            <span class="hash" aria-hidden="true">#</span>
            @if (row.deleted) {
              <span class="removed">{{ row.saved }}</span>
              <button
                ahButton
                size="sm"
                type="button"
                (click)="setDeleted(row.key, false)"
              >
                Undo
              </button>
            } @else {
              <input
                class="ah-input"
                type="text"
                [maxlength]="maxName"
                placeholder="e.g. Invoicing"
                [attr.aria-label]="'Label name ' + ($index + 1)"
                [ngModel]="row.name"
                (ngModelChange)="rename(row.key, $event)"
              />
              <span class="uses">{{ usesLabel(row.id) }}</span>
              <button
                type="button"
                class="remove"
                [attr.aria-label]="'Delete label ' + (row.saved || row.name)"
                (click)="remove(row)"
              >
                <ah-icon name="close" [size]="12" />
              </button>
            }
          </div>
        } @empty {
          <p class="empty">No labels yet.</p>
        }
      </div>
      <button ahButton size="sm" type="button" class="add" (click)="add()">
        + Add label
      </button>
    </ah-dialog>
  `,
})
export class FeedbackLabelsDialog {
  protected readonly data = inject<FeedbackLabelsDialogData>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef<boolean>);
  protected readonly maxName = FEEDBACK_LABEL_NAME_MAX;

  private nextKey = 0;
  protected readonly rows = signal<readonly LabelDraft[]>(
    this.data.store.labels().map((l) => ({
      key: this.nextKey++,
      id: l.id,
      saved: l.name,
      name: l.name,
      deleted: false,
    }))
  );
  protected readonly saving = signal(false);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly dialogError = computed(() => toDialogError(this.error()));

  private readonly useCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const t of this.data.store.topics()) {
      if (t.labelId !== null) {
        counts.set(t.labelId, (counts.get(t.labelId) ?? 0) + 1);
      }
    }
    return counts;
  });

  protected readonly canSave = computed(() =>
    this.rows().every((r) => r.deleted || r.name.trim().length > 0)
  );

  protected usesLabel(id: string | null): string {
    const n = id === null ? 0 : (this.useCounts().get(id) ?? 0);
    return n === 1 ? '1 topic' : `${n} topics`;
  }

  protected add(): void {
    this.rows.update((rows) => [
      ...rows,
      { key: this.nextKey++, id: null, saved: '', name: '', deleted: false },
    ]);
  }

  protected rename(key: number, name: string): void {
    this.patch(key, { name });
  }

  protected remove(row: LabelDraft): void {
    if (row.id === null) {
      this.rows.update((rows) => rows.filter((r) => r.key !== row.key));
    } else {
      this.setDeleted(row.key, true);
    }
  }

  protected setDeleted(key: number, deleted: boolean): void {
    this.patch(key, { deleted });
  }

  private patch(key: number, change: Partial<LabelDraft>): void {
    this.rows.update((rows) =>
      rows.map((r) => (r.key === key ? { ...r, ...change } : r))
    );
  }

  /** Applies deletes, then renames, then new labels; on a failure what already landed stays saved. */
  protected async save(): Promise<void> {
    if (!this.canSave() || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    const store = this.data.store;
    const ordered = [
      ...this.rows().filter((r) => r.deleted),
      ...this.rows().filter((r) => !r.deleted),
    ];
    for (const row of ordered) {
      const name = row.name.trim();
      if (row.deleted && row.id !== null) {
        const res = await store.deleteLabel(row.id);
        if (!res.ok) return this.fail(res.error);
        this.rows.update((rows) => rows.filter((r) => r.key !== row.key));
      } else if (row.id === null) {
        const res = await store.createLabel(name);
        if (!res.ok) return this.fail(res.error);
        this.patch(row.key, { id: res.value.id, saved: res.value.name });
      } else if (name !== row.saved) {
        const res = await store.renameLabel(row.id, name);
        if (!res.ok) return this.fail(res.error);
        this.patch(row.key, { saved: res.value.name });
      }
    }
    this.saving.set(false);
    this.ref.close(true);
  }

  private fail(error: ApiError): void {
    this.saving.set(false);
    this.error.set(error);
  }
}

/* -------------------------------------------------------------------------- */
/*  7. Image Lightbox Dialog                                                  */
/* -------------------------------------------------------------------------- */

export interface FeedbackImageDialogData {
  readonly store: FeedbackStore;
  readonly images: readonly FeedbackImage[];
  readonly startIndex: number;
  readonly title: string;
}

@Component({
  selector: 'ah-feedback-image-dialog',
  imports: [Button, Icon],
  styles: `
    :host {
      display: contents;
    }
    .ah-dialog--overlay {
      width: 100%;
      max-width: none;
      max-height: calc(100dvh - 32px);
    }
    .stage {
      display: flex;
      flex-direction: column;
      gap: 12px;
      align-items: center;
    }
    .stage img {
      max-width: 100%;
      max-height: 68vh;
      object-fit: contain;
      border-radius: var(--radius-md);
      border: 1px solid var(--line);
      background: var(--surface-sunken);
    }
    .nav {
      display: flex;
      align-items: center;
      gap: 10px;
    }
  `,
  template: `
    <div class="ah ah-dialog ah-dialog--overlay">
      <div class="ah-dialog__head">
        <div class="ah-dialog__titles">
          <h2 class="ah-dialog__title" [id]="titleId">{{ data.title }}</h2>
          <span class="ah-hint">
            {{
              data.images.length > 1
                ? 'Screenshot ' + (index() + 1) + ' of ' + data.images.length
                : 'Screenshot'
            }}
          </span>
        </div>
        <button
          class="ah-dialog__close"
          type="button"
          aria-label="Close"
          (click)="ref.close()"
        >
          <ah-icon name="close" />
        </button>
      </div>
      <div class="ah-dialog__body">
        <div class="stage">
          @if (currentUrl(); as url) {
            <img [src]="url" [alt]="data.title + ' screenshot'" />
          } @else {
            <p class="ah-hint">Loading screenshot…</p>
          }
          @if (data.images.length > 1) {
            <div class="nav">
              <button ahButton size="sm" type="button" (click)="step(-1)">
                Previous
              </button>
              <span class="ah-hint">
                {{ index() + 1 }} / {{ data.images.length }}
              </span>
              <button ahButton size="sm" type="button" (click)="step(1)">
                Next
              </button>
            </div>
          }
        </div>
      </div>
      <div class="ah-dialog__foot">
        <button ahButton type="button" (click)="ref.close()">Close</button>
      </div>
    </div>
  `,
})
export class FeedbackImageDialog {
  protected readonly data = inject<FeedbackImageDialogData>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef<void>);
  protected readonly titleId =
    inject(DIALOG_TITLE_ID, { optional: true }) ?? 'ah-fb-image-title';

  protected readonly index = signal(
    Math.max(0, Math.min(this.data.startIndex, this.data.images.length - 1))
  );
  protected readonly currentUrl = computed(() => {
    const img = this.data.images[this.index()];
    return img === undefined
      ? undefined
      : this.data.store.imageUrls().get(img.id);
  });

  constructor() {
    this.data.store.ensureImages(this.data.images.map((i) => i.id));
  }

  protected step(delta: number): void {
    const len = this.data.images.length;
    if (len <= 1) return;
    this.index.set((this.index() + delta + len) % len);
  }

  @HostListener('document:keydown', ['$event'])
  protected onKey(event: KeyboardEvent): void {
    if (event.key === 'ArrowLeft') this.step(-1);
    else if (event.key === 'ArrowRight') this.step(1);
  }
}

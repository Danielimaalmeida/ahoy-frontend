import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  MEETING_NOTE_IMAGE_TYPES,
  MEETING_NOTE_KINDS,
  type MeetingNote,
  type MeetingStoryDraft,
  type MeetingTopic,
} from '@core/api/types';
import {
  acceptImages,
  authorLabel,
  dueLabel,
  MAX_IMAGES_PER_NOTE,
  meetingDay,
  meetingTime,
  NOTE_KIND_LABELS,
  noteShortcut,
  raisedByLabel,
  threadNotes,
  topicWhen,
  type NoteKind,
} from '@domain/meetings';
import { draftChip } from '@domain/story-drafts';
import { Button } from '@ui/button/button';
import { DialogService } from '@ui/dialog/dialog';
import { MeetingsStore } from './meetings-store';
import { MoveTopicDialog, type MoveTopicData } from './move-topic-dialog';
import { NoteImages } from './note-images';
import { StoryDraftDialog, type StoryDraftData } from './story-draft-dialog';
import { StoryDraftsStore } from './story-drafts-store';
import { StoryGrillDialog, type StoryGrillData } from './story-grill-dialog';
import { StoryReviewDialog, type StoryReviewData } from './story-review-dialog';

/** The longest note the API takes (`maxLength: 4000`). */
export const NOTE_MAX = 4000;

/**
 * One topic of a meeting (board `Meetings`): its title, who raised it and when, its notes oldest first, and a line to
 * add a note that grows as it is written (Enter adds, Shift+Enter starts a new line). While it can change, it can go up
 * or down, and its `⋯` menu renames it, moves it to any meeting running or planned (Move to…) or removes it with its
 * notes (after a second click). A note is edited in place (Edit, or a double click): its text and what it is. A removed
 * note can be brought back with Undo for a few seconds. A moved topic is read-only and links to where it went. Notes
 * are plain text; a note can be a decision, an action (with an owner and a due day, ticked done also after the meeting
 * ended) or a question, chosen beside the line or typed as `/d`, `/a`, `/q` before the text. A question shows open or
 * answered, with its answers under it: Answer opens a line under it (also after the meeting ended), the first answer
 * marks it answered, and Reopen marks it open again keeping the answers. Images (PNG, JPEG, WebP, GIF) are pasted into
 * the line, dropped on the topic or chosen with Add image, and go with the next note; Add image beside a note adds to
 * it. A topic that was not moved can be turned into a user story (also after the meeting ended); its draft's state
 * shows on a line of its own, with the way to check it, and the Jira issue once created.
 */
@Component({
  selector: 'ah-topic-card',
  imports: [
    Button,
    NgTemplateOutlet,
    NoteImages,
    ReactiveFormsModule,
    RouterLink,
  ],
  styles: `
    :host {
      display: block;
    }
    article {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--radius-lg);
      overflow: hidden;
    }
    article.moved {
      background: var(--surface-raised);
    }
    article.priority {
      border-color: var(--danger-line);
    }
    article.dropping {
      outline: 2px dashed var(--accent);
      outline-offset: -2px;
    }
    .head {
      display: flex;
      align-items: flex-start;
      gap: 8px 16px;
      padding: 11px 16px;
    }
    .title {
      flex: 1;
      min-width: 0;
      min-height: 28px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 10px;
    }
    @media (max-width: 640px) {
      .head {
        flex-wrap: wrap;
      }
    }
    h3 {
      margin: 0;
      font-size: 14px;
      font-weight: 700;
    }
    .moved h3 {
      color: var(--ink-soft);
    }
    .them {
      background: var(--status-sendback-bg);
      color: var(--status-sendback-fg);
    }
    .priority-tag {
      background: var(--status-halted-bg);
      color: var(--status-halted-fg);
    }
    .priority-btn[aria-pressed='true'] {
      background: var(--status-halted-bg);
      color: var(--status-halted-fg);
    }
    .actions {
      flex: none;
      margin-left: auto;
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      align-items: center;
    }
    .actions .ah-btn--ghost:disabled {
      background: transparent;
      border-color: transparent;
    }
    ul {
      margin: 0;
      padding: 0 16px 8px 34px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    li {
      padding: 2px 0;
    }
    /* The author, owner, due day and buttons go to the next line when they would squeeze the text. */
    .note {
      display: flex;
      flex-wrap: wrap;
      gap: 2px 8px;
      align-items: baseline;
    }
    .text {
      flex: 1 1 180px;
      min-width: 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .by {
      white-space: nowrap;
    }
    .kind {
      flex: none;
    }
    .kind-decision {
      background: var(--status-decision-bg);
      color: var(--status-decision-fg);
    }
    .kind-question {
      background: var(--status-input-bg);
      color: var(--status-input-fg);
    }
    .done .text {
      text-decoration: line-through;
      color: var(--ink-soft);
    }
    .overdue {
      color: var(--danger-text);
    }
    .done-box {
      margin: 0;
      flex: none;
      accent-color: var(--accent);
    }
    .remove-note,
    .add-image {
      opacity: 0;
    }
    li:hover > .note :is(.remove-note, .add-image),
    li:focus-within > .note :is(.remove-note, .add-image) {
      opacity: 1;
    }
    .status {
      flex: none;
      border-radius: 999px;
    }
    .answered {
      background: var(--status-done-bg);
      color: var(--status-done-fg);
    }
    .open {
      background: transparent;
      border: 1px solid currentColor;
      color: var(--status-input-fg);
    }
    ul.answers {
      padding: 4px 0 0 22px;
      list-style: none;
    }
    .reply {
      flex: none;
      align-self: center;
      color: var(--ink-soft);
    }
    .question-actions {
      display: flex;
      gap: 4px;
      padding: 2px 0 0 18px;
    }
    form.answer {
      padding: 6px 0 2px 18px;
      align-items: center;
    }
    form.answer .line {
      flex: 1 1 260px;
    }
    .pending {
      flex: 1 0 100%;
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .pending li {
      display: flex;
      align-items: center;
      gap: 2px;
      padding: 0 0 0 8px;
    }
    .image-hint {
      flex: 1 0 100%;
      margin: 0;
    }
    .closed-hint {
      padding: 0 16px 8px;
    }
    form {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      padding: 0 16px 12px;
    }
    form input,
    form select {
      height: 32px;
      background: var(--surface-raised);
      border-color: var(--line);
    }
    form select {
      flex: none;
      width: auto;
    }
    form .line {
      flex: 1 1 240px;
    }
    form .owner {
      flex: 0 1 160px;
    }
    form .due {
      flex: 0 1 150px;
    }
    /* A topic with no notes yet: the line for the first note is its empty state, light until it is used. */
    form.first .line {
      border-style: dashed;
      background: transparent;
    }
    form.first.collapsed select,
    form.first.collapsed .add-note-image {
      display: none;
    }
    .first-hint {
      flex: 1 0 100%;
      margin: 0;
    }
    .story {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 10px;
      align-items: center;
      padding: 0 16px 12px;
    }
    .edit-note {
      opacity: 0;
    }
    li:hover > .note .edit-note,
    li:focus-within > .note .edit-note {
      opacity: 1;
    }
    .text.editable {
      cursor: text;
    }
    /* A touch screen has no hover: the note's buttons show, or they could not be found. A laptop with a touch screen
       reports the mouse's hover, so a coarse pointer anywhere shows them too. */
    @media (hover: none), (any-pointer: coarse) {
      .remove-note,
      .add-image,
      .edit-note {
        opacity: 1;
      }
    }
    textarea.line {
      flex: 1 1 240px;
      min-height: 32px;
      max-height: 240px;
      resize: none;
      overflow-y: auto;
      padding-top: 6px;
      padding-bottom: 6px;
      background: var(--surface-raised);
      border-color: var(--line);
      line-height: 1.4;
      field-sizing: content;
    }
    form.edit {
      padding: 4px 0 4px;
      align-items: flex-start;
    }
    form.rename {
      flex: 1 1 240px;
      padding: 0;
      flex-wrap: nowrap;
    }
    form.rename input {
      flex: 1;
    }
    .removed {
      display: flex;
      gap: 8px;
      align-items: center;
      color: var(--ink-soft);
    }
    .menu-wrap {
      position: relative;
    }
    [role='menu'] {
      position: absolute;
      right: 0;
      top: calc(100% + 4px);
      z-index: 5;
      min-width: 180px;
      display: flex;
      flex-direction: column;
      padding: 4px;
      margin: 0;
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--radius-md);
      /* The design system raises only dialogs, toasts and the selected segment; this menu floats like a small popover. */
      box-shadow: 0 6px 20px rgb(0 0 0 / 12%);
      list-style: none;
    }
    [role='menu'] button {
      justify-content: flex-start;
      width: 100%;
    }
  `,
  host: {
    '(document:click)': 'closeMenuOutside($event)',
    '(keydown.escape)': 'menuOpen.set(false)',
  },
  template: `
    @let t = topic();
    <article
      [class.moved]="moved()"
      [class.priority]="t.priority === true && !moved()"
      [class.dropping]="dropping()"
      [attr.aria-labelledby]="'topic-' + t.id"
      (dragover)="dragOver($event)"
      (dragleave)="dropping.set(false)"
      (drop)="drop($event)"
    >
      <div class="head">
        <div class="title">
          @if (renaming()) {
            <form
              class="rename"
              (submit)="$event.preventDefault(); saveTitle()"
            >
              <label class="ah-sr" [for]="'title-' + t.id">Topic title</label>
              <input
                class="ah-input"
                type="text"
                autocomplete="off"
                maxlength="300"
                [id]="'title-' + t.id"
                [formControl]="title"
                (keydown.escape)="renaming.set(false)"
              />
              <button
                ahButton="primary"
                size="sm"
                type="submit"
                [disabled]="busy()"
              >
                Save
              </button>
              <button
                ahButton="ghost"
                size="sm"
                type="button"
                (click)="renaming.set(false)"
              >
                Cancel
              </button>
            </form>
            <h3 class="ah-sr" [id]="'topic-' + t.id">{{ t.title }}</h3>
          } @else {
            <h3 [id]="'topic-' + t.id" (dblclick)="startRename()">
              {{ t.title }}
            </h3>
          }
          @if (t.priority) {
            <span class="ah-tag priority-tag">↑ Priority</span>
          }
          <span
            class="ah-tag"
            [class.ah-tag--accent]="t.raisedBy === 'us'"
            [class.them]="t.raisedBy === 'them'"
            >{{ raisedBy() }}</span
          >
          <span class="ah-hint">{{ when() }}</span>
          @if (firstNote()) {
            <span class="ah-hint no-notes">· no notes yet</span>
          }
          @if (t.carriedFrom; as from) {
            <a
              class="ah-tag ah-tag--outline"
              [routerLink]="['/meetings', from.meetingId]"
              >From {{ day(from.meetingStartsAt) }}</a
            >
          }
        </div>
        <div class="actions">
          @if (t.movedTo; as to) {
            <span class="ah-hint">Moved to</span>
            <a [routerLink]="['/meetings', to.meetingId]">{{
              day(to.meetingStartsAt)
            }}</a>
          } @else if (moved()) {
            <span class="ah-hint"
              >Moved to a meeting that no longer has it</span
            >
          } @else if (editable()) {
            @if (confirming()) {
              <span class="ah-hint">{{ removeQuestion() }}</span>
              <button
                ahButton="danger-outline"
                size="sm"
                type="button"
                [disabled]="busy()"
                (click)="remove()"
              >
                Remove
              </button>
              <button
                ahButton="ghost"
                size="sm"
                type="button"
                (click)="confirming.set(false)"
              >
                Keep
              </button>
            } @else {
              <button
                ahButton="ghost"
                size="sm"
                type="button"
                class="priority-btn"
                [attr.aria-pressed]="t.priority === true"
                [attr.aria-label]="
                  (t.priority
                    ? 'Remove priority from '
                    : 'Mark as priority: ') + t.title
                "
                [attr.aria-disabled]="busy() ? 'true' : null"
                (click)="togglePriority()"
              >
                ↑ Priority
              </button>
              @if (!(first() && last())) {
                <button
                  ahButton="ghost"
                  size="sm"
                  type="button"
                  [attr.aria-label]="'Move ' + t.title + ' up'"
                  [disabled]="busy() || first()"
                  (click)="up()"
                >
                  ↑
                </button>
                <button
                  ahButton="ghost"
                  size="sm"
                  type="button"
                  [attr.aria-label]="'Move ' + t.title + ' down'"
                  [disabled]="busy() || last()"
                  (click)="down()"
                >
                  ↓
                </button>
              }
              <span class="menu-wrap">
                <button
                  ahButton="ghost"
                  size="sm"
                  type="button"
                  aria-haspopup="menu"
                  [attr.aria-expanded]="menuOpen()"
                  [attr.aria-controls]="'menu-' + t.id"
                  [attr.aria-label]="'More for ' + t.title"
                  [disabled]="busy()"
                  (click)="toggleMenu()"
                >
                  ⋯
                </button>
                @if (menuOpen()) {
                  <span
                    role="menu"
                    [id]="'menu-' + t.id"
                    [attr.aria-label]="'Actions for ' + t.title"
                  >
                    <button
                      ahButton="ghost"
                      size="sm"
                      type="button"
                      role="menuitem"
                      (click)="menuOpen.set(false); startRename()"
                    >
                      Rename
                    </button>
                    <button
                      ahButton="ghost"
                      size="sm"
                      type="button"
                      role="menuitem"
                      (click)="menuOpen.set(false); moveTo()"
                    >
                      Move to…
                    </button>
                    <button
                      ahButton="ghost"
                      size="sm"
                      type="button"
                      role="menuitem"
                      (click)="menuOpen.set(false); confirming.set(true)"
                    >
                      Remove
                    </button>
                  </span>
                }
              </span>
            }
          }
        </div>
      </div>
      @if (notes().length > 0) {
        <ul [attr.aria-label]="'Notes on ' + t.title">
          @for (note of notes(); track note.id) {
            @if (removing().has(note.id)) {
              <li class="removed" role="status">
                <span>Note removed.</span>
                <button
                  ahButton="ghost"
                  size="sm"
                  type="button"
                  [attr.aria-label]="'Undo removing: ' + note.text"
                  (click)="store.undoRemove(note.id)"
                >
                  Undo
                </button>
              </li>
            } @else if (editing() === note.id) {
              <li>
                <ng-container
                  *ngTemplateOutlet="editForm; context: { $implicit: note }"
                />
              </li>
            } @else {
              <li [class.done]="note.kind === 'action' && note.doneAt !== null">
                <span class="note">
                  @if (note.kind === 'action') {
                    <input
                      type="checkbox"
                      class="done-box"
                      [checked]="note.doneAt !== null"
                      [disabled]="busy() || moved()"
                      [attr.aria-label]="
                        (note.doneAt === null
                          ? 'Mark done: '
                          : 'Mark not done: ') + note.text
                      "
                      (change)="toggleDone(note, $event)"
                    />
                  }
                  @if (note.kind !== 'note') {
                    <span class="ah-tag kind" [class]="'kind-' + note.kind">{{
                      kindLabel[note.kind]
                    }}</span>
                  }
                  <span
                    class="text"
                    [class.editable]="editable()"
                    (dblclick)="editable() && startEdit(note)"
                    >{{ note.text }}</span
                  >
                  @if (note.kind === 'question') {
                    @if (note.doneAt !== null) {
                      <span class="ah-tag status answered">Answered</span>
                    } @else {
                      <span class="ah-tag status open">Open</span>
                    }
                  }
                  @if (note.kind === 'action') {
                    @if (note.owner !== null) {
                      <span class="ah-hint by">{{ note.owner }}</span>
                    }
                    @if (due(note); as d) {
                      <span class="ah-hint by" [class.overdue]="d.overdue">{{
                        d.text
                      }}</span>
                    }
                  }
                  <span class="ah-hint by" [attr.title]="note.createdBy"
                    >{{ author(note.createdBy, note.createdByName) }} ·
                    {{ time(note.createdAt) }}</span
                  >
                  @if (editable()) {
                    <button
                      ahButton="ghost"
                      size="sm"
                      type="button"
                      class="edit-note"
                      [attr.aria-label]="'Edit the note: ' + note.text"
                      [disabled]="busy()"
                      (click)="startEdit(note)"
                    >
                      Edit
                    </button>
                    @if (note.images.length < maxImages) {
                      <input
                        #picker
                        type="file"
                        multiple
                        hidden
                        [accept]="imageTypes"
                        (change)="addImagesTo(note, $event)"
                      />
                      <button
                        ahButton="ghost"
                        size="sm"
                        type="button"
                        class="add-image"
                        [attr.aria-label]="
                          'Add an image to the note: ' + note.text
                        "
                        [disabled]="busy()"
                        (click)="picker.click()"
                      >
                        Add image
                      </button>
                    }
                    <button
                      ahButton="ghost"
                      size="sm"
                      type="button"
                      class="remove-note"
                      [attr.aria-label]="'Remove the note: ' + note.text"
                      [disabled]="busy()"
                      (click)="removeNote(note)"
                    >
                      Remove
                    </button>
                  }
                </span>
                @if (note.images.length > 0) {
                  <ah-note-images [note]="note" [editable]="editable()" />
                }
                @if (note.kind === 'question') {
                  @let answers = answersOf().get(note.id) ?? [];
                  @if (answers.length > 0) {
                    <ul
                      class="answers"
                      [attr.aria-label]="'Answers to ' + note.text"
                    >
                      @for (a of answers; track a.id) {
                        @if (editing() === a.id) {
                          <li>
                            <ng-container
                              *ngTemplateOutlet="
                                editForm;
                                context: { $implicit: a }
                              "
                            />
                          </li>
                        } @else if (removing().has(a.id)) {
                          <li class="removed" role="status">
                            <span>Answer removed.</span>
                            <button
                              ahButton="ghost"
                              size="sm"
                              type="button"
                              [attr.aria-label]="'Undo removing: ' + a.text"
                              (click)="store.undoRemove(a.id)"
                            >
                              Undo
                            </button>
                          </li>
                        } @else {
                          <li>
                            <span class="note">
                              <svg
                                class="reply"
                                width="14"
                                height="14"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                stroke-width="2"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                                aria-hidden="true"
                              >
                                <path d="M5 4v7a4 4 0 0 0 4 4h10" />
                                <path d="M15 11l4 4-4 4" />
                              </svg>
                              <span
                                class="text"
                                [class.editable]="!moved()"
                                (dblclick)="!moved() && startEdit(a)"
                                >{{ a.text }}</span
                              >
                              <span
                                class="ah-hint by"
                                [attr.title]="a.createdBy"
                                >{{ author(a.createdBy, a.createdByName) }} ·
                                {{ time(a.createdAt) }}</span
                              >
                              @if (!moved()) {
                                <button
                                  ahButton="ghost"
                                  size="sm"
                                  type="button"
                                  class="edit-note"
                                  [attr.aria-label]="
                                    'Edit the answer: ' + a.text
                                  "
                                  [disabled]="busy()"
                                  (click)="startEdit(a)"
                                >
                                  Edit
                                </button>
                                @if (a.images.length < maxImages) {
                                  <input
                                    #answerPicker
                                    type="file"
                                    multiple
                                    hidden
                                    [accept]="imageTypes"
                                    (change)="addImagesTo(a, $event)"
                                  />
                                  <button
                                    ahButton="ghost"
                                    size="sm"
                                    type="button"
                                    class="add-image"
                                    [attr.aria-label]="
                                      'Add an image to the answer: ' + a.text
                                    "
                                    [disabled]="busy()"
                                    (click)="answerPicker.click()"
                                  >
                                    Add image
                                  </button>
                                }
                                <button
                                  ahButton="ghost"
                                  size="sm"
                                  type="button"
                                  class="remove-note"
                                  [attr.aria-label]="
                                    'Remove the answer: ' + a.text
                                  "
                                  [disabled]="busy()"
                                  (click)="removeNote(a)"
                                >
                                  Remove
                                </button>
                              }
                            </span>
                            @if (a.images.length > 0) {
                              <ah-note-images
                                [note]="a"
                                [editable]="!moved()"
                              />
                            }
                          </li>
                        }
                      }
                    </ul>
                  }
                  @if (!moved()) {
                    @if (answering() === note.id) {
                      <form
                        class="answer"
                        (submit)="$event.preventDefault(); addAnswer(note)"
                      >
                        <label class="ah-sr" [for]="'answer-' + note.id"
                          >Answer to: {{ note.text }}</label
                        >
                        <input
                          class="ah-input line"
                          type="text"
                          autocomplete="off"
                          placeholder="Write the answer"
                          [id]="'answer-' + note.id"
                          [maxlength]="noteMax"
                          [formControl]="answerText"
                          (paste)="pasteAnswer($event)"
                          (keydown.escape)="cancelAnswer()"
                        />
                        <button
                          ahButton="primary"
                          size="sm"
                          type="submit"
                          [disabled]="busy()"
                        >
                          Add answer
                        </button>
                        <input
                          #answerComposerPicker
                          type="file"
                          multiple
                          hidden
                          [accept]="imageTypes"
                          (change)="chooseForAnswer($event)"
                        />
                        <button
                          ahButton="ghost"
                          size="sm"
                          type="button"
                          [attr.aria-label]="
                            'Add an image to the answer to: ' + note.text
                          "
                          [disabled]="
                            busy() || answerPending().length >= maxImages
                          "
                          (click)="answerComposerPicker.click()"
                        >
                          Add image
                        </button>
                        <button
                          ahButton="default"
                          size="sm"
                          type="button"
                          (click)="cancelAnswer()"
                        >
                          Cancel
                        </button>
                        @if (answerPending().length > 0) {
                          <ul
                            class="pending"
                            [attr.aria-label]="
                              'Images for the answer to: ' + note.text
                            "
                          >
                            @for (file of answerPending(); track $index) {
                              <li class="ah-tag">
                                {{ file.name || 'Pasted image' }}
                                <button
                                  ahButton="ghost"
                                  size="sm"
                                  type="button"
                                  [attr.aria-label]="
                                    'Leave out ' +
                                    (file.name || 'the pasted image')
                                  "
                                  (click)="leaveOutOfAnswer($index)"
                                >
                                  ×
                                </button>
                              </li>
                            }
                          </ul>
                        }
                        <p class="ah-hint image-hint" role="status">
                          {{
                            answerHint() ??
                              'Enter adds it. The first answer marks the question answered; you can reopen it.'
                          }}
                        </p>
                      </form>
                    } @else {
                      <span class="question-actions">
                        <button
                          ahButton="ghost"
                          size="sm"
                          type="button"
                          [attr.aria-label]="'Answer: ' + note.text"
                          [disabled]="busy()"
                          (click)="startAnswer(note)"
                        >
                          Answer
                        </button>
                        @if (note.doneAt !== null) {
                          <button
                            ahButton="ghost"
                            size="sm"
                            type="button"
                            [attr.aria-label]="'Reopen: ' + note.text"
                            [disabled]="busy()"
                            (click)="store.setDone(note.id, false)"
                          >
                            Reopen
                          </button>
                        }
                      </span>
                    }
                  }
                }
              </li>
            }
          }
        </ul>
      }
      @if (!editable() && imageHint() !== null) {
        <p class="ah-hint image-hint closed-hint" role="status">
          {{ imageHint() }}
        </p>
      }
      @if (!moved()) {
        <div class="story">
          @if (draft(); as d) {
            @if (d.status === 'created' && d.jiraKey !== null) {
              <span class="ah-tag ah-tag--accent">{{ chip(d.status) }}</span>
              @if (d.jiraUrl !== null) {
                <a
                  [href]="d.jiraUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  >{{ d.jiraKey }}</a
                >
              } @else {
                <span class="ah-key">{{ d.jiraKey }}</span>
              }
            } @else {
              <span class="ah-tag">{{
                chip(d.status, d.mode === 'grill' && d.answers === null)
              }}</span>
              <button
                [ahButton]="
                  d.status === 'ready' || d.status === 'asking'
                    ? 'soft'
                    : 'ghost'
                "
                size="sm"
                type="button"
                [attr.aria-label]="reviewLabel(d)"
                (click)="d.status === 'asking' ? answer(d) : review(d)"
              >
                {{
                  d.status === 'ready'
                    ? 'Check the story'
                    : d.status === 'asking'
                      ? 'Answer questions'
                      : d.status === 'failed'
                        ? 'See why'
                        : 'Open'
                }}
              </button>
            }
          } @else {
            <button
              ahButton="ghost"
              size="sm"
              type="button"
              [attr.aria-label]="'Turn ' + t.title + ' into a user story'"
              [disabled]="drafts.busy()"
              (click)="turnIntoStory()"
            >
              Turn into a user story
            </button>
          }
        </div>
      }
      @if (editable()) {
        <form
          [class.first]="firstNote()"
          [class.collapsed]="collapsed()"
          (submit)="$event.preventDefault(); addNote()"
          (focusin)="composing.set(true)"
          (focusout)="leaveComposer($event)"
        >
          <label class="ah-sr" [for]="'kind-' + t.id"
            >Kind of note for {{ t.title }}</label
          >
          <select class="ah-input" [id]="'kind-' + t.id" [formControl]="kind">
            @for (k of kinds; track k) {
              <option [value]="k">{{ kindLabel[k] }}</option>
            }
          </select>
          <label class="ah-sr" [for]="'note-' + t.id"
            >Add a note to {{ t.title }}</label
          >
          <textarea
            class="ah-input line"
            rows="1"
            autocomplete="off"
            [placeholder]="placeholder()"
            [id]="'note-' + t.id"
            [maxlength]="noteMax"
            [formControl]="note"
            (paste)="paste($event)"
            (keydown.enter)="enterAdds($event)"
          ></textarea>
          @if (kindNow() === 'action') {
            <label class="ah-sr" [for]="'owner-' + t.id">Who does it</label>
            <input
              class="ah-input owner"
              type="text"
              autocomplete="off"
              placeholder="Owner"
              maxlength="200"
              [id]="'owner-' + t.id"
              [formControl]="owner"
            />
            <label class="ah-sr" [for]="'due-' + t.id">Due on</label>
            <input
              class="ah-input due"
              type="date"
              [id]="'due-' + t.id"
              [formControl]="dueOn"
            />
            <button ahButton="soft" size="sm" type="submit" [disabled]="busy()">
              Add action
            </button>
          }
          <input
            #composerPicker
            type="file"
            multiple
            hidden
            [accept]="imageTypes"
            (change)="choose($event)"
          />
          <button
            ahButton="ghost"
            size="sm"
            type="button"
            class="add-note-image"
            [attr.aria-label]="'Add an image to the next note on ' + t.title"
            [disabled]="busy() || pending().length >= maxImages"
            (click)="composerPicker.click()"
          >
            Add image
          </button>
          @if (pending().length > 0) {
            <ul
              class="pending"
              [attr.aria-label]="'Images for the next note on ' + t.title"
            >
              @for (file of pending(); track $index) {
                <li class="ah-tag">
                  {{ file.name || 'Pasted image' }}
                  <button
                    ahButton="ghost"
                    size="sm"
                    type="button"
                    [attr.aria-label]="
                      'Leave out ' + (file.name || 'the pasted image')
                    "
                    (click)="leaveOut($index)"
                  >
                    ×
                  </button>
                </li>
              }
            </ul>
          }
          @if (imageHint(); as hint) {
            <p class="ah-hint image-hint" role="status">{{ hint }}</p>
          }
          @if (firstNote() && !collapsed()) {
            <p class="ah-hint first-hint">
              Enter adds it · Shift+Enter for a new line · /d /a /q for a
              decision, action or question
            </p>
          }
        </form>
      }
    </article>

    <ng-template #editForm let-n>
      <form class="edit" (submit)="$event.preventDefault(); saveEdit(n)">
        @if (n.answerTo === null && !hasAnswers(n)) {
          <label class="ah-sr" [for]="'edit-kind-' + n.id"
            >What the note is</label
          >
          <select
            class="ah-input"
            [id]="'edit-kind-' + n.id"
            [formControl]="editKind"
          >
            @for (k of kinds; track k) {
              <option [value]="k">{{ kindLabel[k] }}</option>
            }
          </select>
        }
        <label class="ah-sr" [for]="'edit-' + n.id">Note text</label>
        <textarea
          class="ah-input line"
          rows="1"
          [id]="'edit-' + n.id"
          [maxlength]="noteMax"
          [formControl]="editText"
          (keydown.enter)="enterSaves($event, n)"
          (keydown.escape)="cancelEdit()"
        ></textarea>
        @if (editKindNow() === 'action' && n.answerTo === null) {
          <label class="ah-sr" [for]="'edit-owner-' + n.id">Who does it</label>
          <input
            class="ah-input owner"
            type="text"
            autocomplete="off"
            placeholder="Owner"
            maxlength="200"
            [id]="'edit-owner-' + n.id"
            [formControl]="editOwner"
          />
          <label class="ah-sr" [for]="'edit-due-' + n.id">Due on</label>
          <input
            class="ah-input due"
            type="date"
            [id]="'edit-due-' + n.id"
            [formControl]="editDue"
          />
        }
        <button ahButton="primary" size="sm" type="submit" [disabled]="busy()">
          Save
        </button>
        <button ahButton="ghost" size="sm" type="button" (click)="cancelEdit()">
          Cancel
        </button>
        <p class="ah-hint image-hint">
          Enter saves, Shift+Enter starts a new line, Esc cancels.
        </p>
      </form>
    </ng-template>
  `,
})
export class TopicCard {
  protected readonly store = inject(MeetingsStore);
  protected readonly drafts = inject(StoryDraftsStore);
  private readonly dialogs = inject(DialogService);

  /** The topic, with its notes. */
  readonly topic = input.required<MeetingTopic>();
  /** Whether the meeting takes changes (it has not ended). */
  readonly meetingOpen = input(true);
  /** Whether the topic is the first of the meeting (it cannot go up). */
  readonly first = input(false);
  /** Whether the topic is the last of the meeting (it cannot go down). */
  readonly last = input(false);

  protected readonly noteMax = NOTE_MAX;
  protected readonly note = new FormControl('', { nonNullable: true });
  protected readonly kind = new FormControl<NoteKind>('note', {
    nonNullable: true,
  });
  protected readonly owner = new FormControl('', { nonNullable: true });
  protected readonly dueOn = new FormControl('', { nonNullable: true });
  protected readonly kinds = MEETING_NOTE_KINDS;
  protected readonly kindLabel = NOTE_KIND_LABELS;
  /** The kind chosen beside the line, as a signal for the template. */
  protected readonly kindNow = toSignal(this.kind.valueChanges, {
    initialValue: this.kind.value,
  });
  /** What is typed on the line for the next note, as a signal for the template. */
  private readonly noteNow = toSignal(this.note.valueChanges, {
    initialValue: this.note.value,
  });
  /** Whether focus is on the line for the next note or beside it. */
  readonly composing = signal(false);
  /** Whether the topic can take notes and has none yet, so its line is the empty state. */
  protected readonly firstNote = computed(
    () => this.editable() && this.topic().notes.length === 0
  );
  /** Whether the first note's line rests light: not in use, empty, with no images and a plain note chosen. */
  protected readonly collapsed = computed(
    () =>
      this.firstNote() &&
      !this.composing() &&
      this.noteNow() === '' &&
      this.pending().length === 0 &&
      this.kindNow() === 'note'
  );
  protected readonly placeholder = computed(() =>
    this.kindNow() !== 'note'
      ? `Add a ${NOTE_KIND_LABELS[this.kindNow()].toLowerCase()}`
      : !this.firstNote()
        ? 'Add a note (/d decision, /a action, /q question)'
        : this.collapsed()
          ? 'Write a note…'
          : 'Write the first note. What was said, decided or agreed?'
  );
  /** The question whose answer line is open, if any. */
  readonly answering = signal<string | null>(null);
  protected readonly answerText = new FormControl('', { nonNullable: true });
  /** The images pasted or chosen for the answer being written. */
  readonly answerPending = signal<readonly File[]>([]);
  /** Why an image for the answer was left out. */
  readonly answerHint = signal<string | null>(null);
  /** Whether the person clicked Remove once and is asked to confirm. */
  readonly confirming = signal(false);
  /** The images pasted, dropped or chosen for the next note. */
  readonly pending = signal<readonly File[]>([]);
  /** Why an image pasted, dropped or chosen was left out. */
  readonly imageHint = signal<string | null>(null);
  /** Whether files are dragged over the topic. */
  protected readonly dropping = signal(false);
  protected readonly imageTypes = MEETING_NOTE_IMAGE_TYPES.join(',');
  protected readonly maxImages = MAX_IMAGES_PER_NOTE;

  protected readonly busy = this.store.busy;
  protected readonly moved = computed(() => this.topic().status === 'moved');
  protected readonly editable = computed(
    () => this.meetingOpen() && !this.moved()
  );
  /** The notes removed but still within Undo. */
  protected readonly removing = this.store.removing;
  /** Whether the `⋯` menu is open. */
  readonly menuOpen = signal(false);
  /** Whether the title is being renamed in place. */
  readonly renaming = signal(false);
  protected readonly title = new FormControl('', { nonNullable: true });
  /** The note being edited in place, if any. */
  readonly editing = signal<string | null>(null);
  protected readonly editText = new FormControl('', { nonNullable: true });
  protected readonly editKind = new FormControl<NoteKind>('note', {
    nonNullable: true,
  });
  protected readonly editOwner = new FormControl('', { nonNullable: true });
  protected readonly editDue = new FormControl('', { nonNullable: true });
  protected readonly editKindNow = toSignal(this.editKind.valueChanges, {
    initialValue: this.editKind.value,
  });
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly raisedBy = computed(() =>
    raisedByLabel(this.topic(), this.store.labels())
  );
  protected readonly when = computed(() => topicWhen(this.topic()));
  /** The topic's notes without the answers, and each question's answers, which show under it. */
  protected readonly thread = computed(() => threadNotes(this.topic().notes));
  protected readonly notes = computed(() => this.thread().notes);
  protected readonly answersOf = computed(() => this.thread().answers);
  protected readonly removeQuestion = computed(() => {
    const notes = this.topic().notes.length;
    return notes === 0
      ? 'Remove this topic?'
      : `Remove this topic and its ${notes === 1 ? 'note' : `${notes} notes`}?`;
  });

  /** The topic's story draft, if it has one that was not discarded. */
  protected readonly draft = computed(
    () => this.drafts.byTopic().get(this.topic().id) ?? null
  );

  protected readonly chip = draftChip;
  protected readonly day = meetingDay;
  protected readonly time = meetingTime;
  protected readonly author = authorLabel;

  /** "Check the story of Late fees", for a screen reader. */
  protected reviewLabel(draft: MeetingStoryDraft): string {
    const verb =
      draft.status === 'ready'
        ? 'Check the story of'
        : draft.status === 'asking'
          ? "Answer First Mate's questions about"
          : draft.status === 'failed'
            ? 'See why no story was written for'
            : 'Open the story being written for';
    return `${verb} ${this.topic().title}`;
  }

  /** Opens "Turn into a user story" for this topic. */
  turnIntoStory(): void {
    const m = this.store.meeting();
    if (m === null) return;
    this.dialogs.open<unknown, StoryDraftData>(StoryDraftDialog, {
      data: {
        drafts: this.drafts,
        topic: this.topic(),
        meeting: `${m.title}, ${meetingDay(m.startsAt)}`,
      },
      width: '640px',
    });
  }

  /** Opens the review of the topic's draft: check it and create it in Jira, or see why it failed. */
  review(draft: MeetingStoryDraft): void {
    this.dialogs.open<unknown, StoryReviewData>(StoryReviewDialog, {
      data: { drafts: this.drafts, store: this.store, draftId: draft.id },
      width: '720px',
    });
  }

  /** Opens a grill's questions, to answer them one at a time. */
  answer(draft: MeetingStoryDraft): void {
    this.dialogs.open<unknown, StoryGrillData>(StoryGrillDialog, {
      data: { drafts: this.drafts, draftId: draft.id },
      width: '720px',
    });
  }

  /** Opens or closes the `⋯` menu; an open menu puts the focus on its first item. */
  toggleMenu(): void {
    const open = !this.menuOpen();
    this.menuOpen.set(open);
    if (open)
      afterNextRender(
        () =>
          this.host.nativeElement
            .querySelector<HTMLButtonElement>('[role="menuitem"]')
            ?.focus(),
        { injector: this.injector }
      );
  }

  /** Closes the menu on a click anywhere outside it. */
  protected closeMenuOutside(event: Event): void {
    if (!this.menuOpen()) return;
    const target = event.target;
    const wrap = this.host.nativeElement.querySelector('.menu-wrap');
    if (target instanceof Node && wrap?.contains(target)) return;
    this.menuOpen.set(false);
  }

  /** Opens "Move … to…", to pick the meeting that takes the topic. */
  moveTo(): void {
    this.dialogs.open<unknown, MoveTopicData>(MoveTopicDialog, {
      data: { store: this.store, topic: this.topic() },
      width: '560px',
    });
  }

  /** Puts the title in a field to rename it; Enter saves, Esc cancels. */
  startRename(): void {
    if (!this.editable()) return;
    this.title.setValue(this.topic().title);
    this.renaming.set(true);
    afterNextRender(
      () => {
        const field = this.host.nativeElement.querySelector<HTMLInputElement>(
          `#title-${this.topic().id}`
        );
        field?.focus();
        field?.select();
      },
      { injector: this.injector }
    );
  }

  /** Saves the new title; a blank or unchanged one just closes the field. */
  async saveTitle(): Promise<void> {
    const title = this.title.value.trim();
    if (title === '' || title === this.topic().title) {
      this.renaming.set(false);
      return;
    }
    if (await this.store.renameTopic(this.topic().id, title))
      this.renaming.set(false);
  }

  /** Marks the topic as high priority (moving it to the top) or clears its priority. */
  togglePriority(): Promise<boolean> {
    if (this.busy()) return Promise.resolve(false);
    return this.store.setTopicPriority(
      this.topic().id,
      this.topic().priority !== true
    );
  }

  /** Whether a question has answers, so it stays a question. */
  protected hasAnswers(note: MeetingNote): boolean {
    return (this.answersOf().get(note.id) ?? []).length > 0;
  }

  /** Opens a note for editing in place, closing any other. */
  startEdit(note: MeetingNote): void {
    this.editing.set(note.id);
    this.editText.setValue(note.text);
    this.editKind.setValue(note.kind);
    this.editOwner.setValue(note.owner ?? '');
    this.editDue.setValue(note.dueOn ?? '');
    afterNextRender(
      () => {
        const field =
          this.host.nativeElement.querySelector<HTMLTextAreaElement>(
            `#edit-${note.id}`
          );
        field?.focus();
        field?.setSelectionRange(field.value.length, field.value.length);
      },
      { injector: this.injector }
    );
  }

  /** Closes the note being edited, dropping the change. */
  cancelEdit(): void {
    this.editing.set(null);
  }

  /** Saves the edited note: its text and, unless it is an answer, what it is; a blank text keeps it as it was. */
  async saveEdit(note: MeetingNote): Promise<void> {
    const text = this.editText.value.trim();
    if (text === '' || this.busy()) return;
    const kind = this.editKind.value;
    const extras =
      note.answerTo !== null
        ? undefined
        : {
            kind,
            owner: kind === 'action' ? this.editOwner.value : '',
            dueOn: kind === 'action' ? this.editDue.value : '',
          };
    const unchanged =
      text === note.text &&
      (extras === undefined ||
        (extras.kind === note.kind &&
          extras.owner.trim() === (note.owner ?? '') &&
          extras.dueOn === (note.dueOn ?? '')));
    if (unchanged) {
      this.cancelEdit();
      return;
    }
    const saved = await this.store.editNote(
      this.topic().id,
      note.id,
      text,
      extras
    );
    if (saved) this.cancelEdit();
  }

  /** Enter saves the edited note; Shift+Enter starts a new line. */
  protected enterSaves(event: Event, note: MeetingNote): void {
    if (event instanceof KeyboardEvent && (event.shiftKey || event.isComposing))
      return;
    event.preventDefault();
    void this.saveEdit(note);
  }

  /** Enter adds the note being written; Shift+Enter starts a new line. */
  protected enterAdds(event: Event): void {
    if (event instanceof KeyboardEvent && (event.shiftKey || event.isComposing))
      return;
    event.preventDefault();
    void this.addNote();
  }

  /** Hides a note now and removes it for good unless Undo is clicked within a few seconds. */
  protected removeNote(note: MeetingNote): void {
    this.store.removeNoteLater(this.topic().id, note.id);
  }

  /** Moves the topic one place up. */
  up(): Promise<void> {
    return this.store.reorder(this.topic().id, -1);
  }

  /** Moves the topic one place down. */
  down(): Promise<void> {
    return this.store.reorder(this.topic().id, 1);
  }

  /** When an action is due, against today. */
  protected due(note: MeetingNote) {
    return dueLabel(note.dueOn, this.store.today());
  }

  /** Ticks an action done, or not done again; the box follows the answer. */
  protected async toggleDone(note: MeetingNote, event: Event): Promise<void> {
    const box = event.target as HTMLInputElement;
    const done = box.checked;
    const changed = await this.store.setDone(note.id, done);
    if (!changed) box.checked = !done;
  }

  /**
   * Adds the typed note, of the kind chosen beside the line or typed as a shortcut (`/a Send the deck`); on success the
   * line clears for the next one and the kind goes back to a plain note.
   */
  async addNote(): Promise<void> {
    const typed = this.note.value.trim();
    const shortcut = noteShortcut(typed);
    const text = shortcut?.text ?? typed;
    const kind = shortcut?.kind ?? this.kind.value;
    const images = this.pending();
    if ((text === '' && images.length === 0) || this.busy()) return;
    const added = await this.store.addNote(
      this.topic().id,
      text !== '' ? text : images.length === 1 ? 'Image' : 'Images',
      { kind, owner: this.owner.value, dueOn: this.dueOn.value },
      images
    );
    if (!added) return;
    this.pending.set([]);
    this.imageHint.set(null);
    this.note.setValue('');
    this.owner.setValue('');
    this.dueOn.setValue('');
    this.kind.setValue('note');
  }

  /** Opens the answer line under a question, closing any other. */
  startAnswer(question: MeetingNote): void {
    this.answering.set(question.id);
    this.answerText.setValue('');
    this.answerPending.set([]);
    this.answerHint.set(null);
  }

  /** Closes the answer line, dropping what was typed. */
  cancelAnswer(): void {
    this.answering.set(null);
    this.answerText.setValue('');
    this.answerPending.set([]);
    this.answerHint.set(null);
  }

  /** Adds the typed answer, with its images; on success the answer line closes. */
  async addAnswer(question: MeetingNote): Promise<void> {
    const text = this.answerText.value.trim();
    const images = this.answerPending();
    if ((text === '' && images.length === 0) || this.busy()) return;
    const added = await this.store.answer(
      question.id,
      text !== '' ? text : images.length === 1 ? 'Image' : 'Images',
      images
    );
    if (added) this.cancelAnswer();
  }

  /** Takes the images pasted into the answer line; pasted text goes in as usual. */
  protected pasteAnswer(event: ClipboardEvent): void {
    const files = Array.from(event.clipboardData?.files ?? []);
    if (files.length === 0) return;
    event.preventDefault();
    this.takeForAnswer(files);
  }

  /** Takes the images chosen with Add image beside the answer line. */
  protected chooseForAnswer(event: Event): void {
    this.takeForAnswer(chosenFiles(event));
  }

  /** Leaves an image out of the answer being written. */
  protected leaveOutOfAnswer(index: number): void {
    this.answerPending.update((files) => files.filter((_, i) => i !== index));
  }

  private takeForAnswer(files: readonly File[]): void {
    const { images, refusal } = acceptImages(
      files,
      MAX_IMAGES_PER_NOTE - this.answerPending().length
    );
    this.answerHint.set(refusal);
    if (images.length > 0) this.answerPending.update((p) => [...p, ...images]);
  }

  /** Takes the images pasted into the line for the next note; pasted text goes in as usual. */
  protected paste(event: ClipboardEvent): void {
    const files = Array.from(event.clipboardData?.files ?? []);
    if (files.length === 0) return;
    event.preventDefault();
    this.take(files);
  }

  /** Lets files be dropped on a topic that takes notes. */
  protected dragOver(event: DragEvent): void {
    if (!this.editable() || !event.dataTransfer?.types.includes('Files'))
      return;
    event.preventDefault();
    this.dropping.set(true);
  }

  /** Takes the images dropped on the topic for the next note. */
  protected drop(event: DragEvent): void {
    this.dropping.set(false);
    if (!this.editable()) return;
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length === 0) return;
    event.preventDefault();
    this.take(files);
  }

  /** Keeps the line for the next note open while focus moves within it, and lets it rest when focus leaves. */
  protected leaveComposer(event: FocusEvent): void {
    const form = event.currentTarget;
    const to = event.relatedTarget;
    if (form instanceof HTMLElement && to instanceof Node && form.contains(to))
      return;
    this.composing.set(false);
  }

  /** Takes the images chosen with Add image beside the line for the next note. */
  protected choose(event: Event): void {
    this.take(chosenFiles(event));
  }

  /** Leaves an image out of the next note. */
  protected leaveOut(index: number): void {
    this.pending.update((files) => files.filter((_, i) => i !== index));
  }

  /** Adds the images chosen with Add image beside a note to that note. */
  protected async addImagesTo(note: MeetingNote, event: Event): Promise<void> {
    const { images, refusal } = acceptImages(
      chosenFiles(event),
      MAX_IMAGES_PER_NOTE - note.images.length
    );
    this.imageHint.set(refusal);
    if (images.length > 0) await this.store.addNoteImages(note.id, images);
  }

  private take(files: readonly File[]): void {
    const { images, refusal } = acceptImages(
      files,
      MAX_IMAGES_PER_NOTE - this.pending().length
    );
    this.imageHint.set(refusal);
    if (images.length > 0) this.pending.update((p) => [...p, ...images]);
  }

  /** Removes the topic and its notes, once confirmed. */
  async remove(): Promise<void> {
    await this.store.deleteTopic(this.topic().id);
    this.confirming.set(false);
  }
}

/** The files chosen in a file input, which is cleared so the same file can be chosen again. */
function chosenFiles(event: Event): readonly File[] {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return [];
  const files = Array.from(input.files ?? []);
  input.value = '';
  return files;
}

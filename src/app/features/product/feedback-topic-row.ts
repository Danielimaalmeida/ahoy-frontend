import {
  Component,
  computed,
  effect,
  ElementRef,
  HostListener,
  inject,
  input,
  output,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  FEEDBACK_TOPIC_TYPES,
  type FeedbackLabel,
  type FeedbackTopic,
  type FeedbackTopicType,
} from '@core/api/types';
import {
  authorInitials,
  FEEDBACK_LABEL_NAME_MAX,
  feedbackDraftCta,
  feedbackSnippet,
  FEEDBACK_TYPE_LABELS,
  firstNameOf,
  outcomePillView,
  shortFeedbackDate,
} from '@domain/feedback';
import { Button } from '@ui/button/button';
import { Icon } from '@ui/icon/icon';
import { clickedOutside, menuKey } from '@ui/menu/menu-keys';
import { FeedbackTopicDetail } from './feedback-topic-detail';
import type { FeedbackStore } from './feedback-store';

export type FeedbackRowAction =
  | { readonly kind: 'reclassify'; readonly type: FeedbackTopicType }
  | { readonly kind: 'set-label'; readonly labelId: string | null }
  | { readonly kind: 'create-label'; readonly name: string }
  | { readonly kind: 'manage-labels' }
  | { readonly kind: 'draft-jira' }
  | { readonly kind: 'review-draft'; readonly draftId: string }
  | { readonly kind: 'link-jira' }
  | { readonly kind: 'ask-agent' }
  | { readonly kind: 'add-to-meeting' }
  | { readonly kind: 'mark-looked' }
  | { readonly kind: 'mark-resolved' }
  | { readonly kind: 'mark-not-now' }
  | { readonly kind: 'reopen' }
  | { readonly kind: 'edit' }
  | { readonly kind: 'move' }
  | { readonly kind: 'delete' }
  | { readonly kind: 'open-image'; readonly index: number };

/**
 * One stakeholder feedback row in Option B ("Quiet metadata chips"): disclosure chevron, title + type pill (Product
 * reclassifies it; the picker keeps "{FirstName} said") + label chip, 1-line snippet, author line with thumbnails and
 * quiet muted CONV-* / meeting chips, and on the right edge the hover-only triage buttons, the Jira CTA or the live
 * outcome pill, and the overflow menu.
 */
@Component({
  selector: 'ah-feedback-topic-row',
  imports: [Button, FeedbackTopicDetail, Icon, RouterLink],
  host: {
    '[class.expanded]': 'expanded()',
    '(click)': 'onRowClick($event)',
  },
  styles: `
    :host {
      display: block;
      border-bottom: 1px solid var(--line-soft);
    }
    :host:first-child {
      border-top-left-radius: var(--radius-lg);
      border-top-right-radius: var(--radius-lg);
    }
    :host:last-child {
      border-bottom: 0;
      border-bottom-left-radius: var(--radius-lg);
      border-bottom-right-radius: var(--radius-lg);
    }
    :host(.expanded) {
      box-shadow: inset 2px 0 0 var(--accent);
    }
    .row {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 13px 16px;
      border-radius: inherit;
      cursor: pointer;
      transition: background 120ms ease;
    }
    :host(:not(.expanded)) .row:hover {
      background: var(--row-hover);
    }
    .chev {
      flex: none;
      width: 24px;
      height: 22px;
      padding: 0;
      display: grid;
      place-items: center;
      border: 0;
      border-radius: var(--radius-xs);
      background: none;
      color: var(--ink-muted);
      cursor: pointer;
    }
    .chev svg {
      transition: transform 140ms ease;
    }
    :host(.expanded) .chev {
      color: var(--accent-text);
    }
    :host(.expanded) .chev svg {
      transform: rotate(90deg);
    }
    .main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .title-line {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .title-btn {
      padding: 0;
      border: 0;
      background: none;
      color: var(--ink);
      font: inherit;
      font-size: 13.5px;
      font-weight: 700;
      text-align: left;
      cursor: pointer;
      overflow-wrap: anywhere;
    }
    .type-wrap {
      position: relative;
      display: inline-flex;
    }
    .type-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 21px;
      padding: 0 8px;
      border: 0;
      border-radius: var(--radius-pill);
      font: inherit;
      font-size: 11px;
      font-weight: 600;
      white-space: nowrap;
    }
    .type-pill::before {
      content: '';
      width: 6px;
      height: 6px;
      border-radius: var(--radius-pill);
      background: currentColor;
    }
    button.type-pill {
      cursor: pointer;
    }
    .defect {
      background: var(--status-halted-bg);
      color: var(--status-halted-fg);
    }
    .feature {
      background: var(--status-decision-bg);
      color: var(--status-decision-fg);
    }
    .unsure {
      background: var(--status-queued-bg);
      color: var(--status-queued-fg);
    }
    .caret {
      opacity: 0.7;
    }
    .label-wrap {
      position: relative;
      display: inline-flex;
    }
    .label-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 21px;
      max-width: 24ch;
      padding: 0 8px;
      border: 1px solid var(--line);
      border-radius: var(--radius-pill);
      background: var(--surface);
      color: var(--ink-soft);
      font: inherit;
      font-size: 11px;
      font-weight: 600;
      white-space: nowrap;
    }
    .label-chip .name {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .label-chip .hash {
      color: var(--ink-muted);
      font-weight: 700;
    }
    button.label-chip {
      cursor: pointer;
    }
    button.label-chip:hover {
      color: var(--ink);
    }
    .label-chip.empty {
      border-style: dashed;
      color: var(--ink-muted);
    }
    .row .label-chip.empty:not([aria-expanded='true']) {
      opacity: 0;
    }
    .row:hover .label-chip.empty,
    .row:focus-within .label-chip.empty {
      opacity: 1;
    }
    .snippet {
      margin: 0;
      max-width: 68ch;
      font-size: 12.5px;
      color: var(--ink-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .meta {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 2px;
      font-size: 11.5px;
      color: var(--ink-muted);
    }
    .avatar {
      width: 18px;
      height: 18px;
      display: inline-grid;
      place-items: center;
      border-radius: var(--radius-pill);
      background: var(--surface-sunken);
      color: var(--ink-soft);
      font-size: 9.5px;
      font-weight: 700;
    }
    .thumbs {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .thumb {
      width: 26px;
      height: 18px;
      padding: 0;
      border: 1px solid var(--line);
      border-radius: var(--radius-xs);
      background: var(--surface-sunken);
      overflow: hidden;
      cursor: zoom-in;
    }
    .thumb img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 19px;
      max-width: 26ch;
      padding: 0 7px;
      border-radius: var(--radius-pill);
      background: var(--surface-sunken);
      color: var(--ink-soft);
      font-size: 11px;
      font-weight: 600;
      text-decoration: none;
      white-space: nowrap;
    }
    .chip:hover {
      color: var(--ink);
    }
    .chip ah-icon {
      opacity: 0.75;
    }
    .chip span {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .mono {
      font-family: var(--font-mono);
    }
    .right {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .quick {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      opacity: 0;
      pointer-events: none;
      transition: opacity 120ms ease;
    }
    .row:hover .quick,
    .row:focus-within .quick {
      opacity: 1;
      pointer-events: auto;
    }
    .ghost {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 28px;
      padding: 0 9px;
      border: 1px solid transparent;
      border-radius: var(--radius-sm);
      background: none;
      color: var(--ink-soft);
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
    }
    .ghost:hover:not(:disabled) {
      border-color: var(--line);
      background: var(--surface-hover);
      color: var(--ink);
    }
    .ghost:disabled {
      cursor: default;
      opacity: 0.6;
    }
    .divider {
      width: 1px;
      height: 18px;
      margin: 0 4px;
      background: var(--line);
    }
    @media (hover: none) {
      .quick,
      .row .label-chip.empty:not([aria-expanded='true']) {
        opacity: 1;
        pointer-events: auto;
      }
    }
    .outcome {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 22px;
      padding: 0 9px;
      border-radius: var(--radius-pill);
      font-size: 11.5px;
      font-weight: 600;
      white-space: nowrap;
    }
    .outcome.progress {
      background: var(--status-running-bg);
      color: var(--status-running-fg);
    }
    .outcome.done {
      background: var(--status-done-bg);
      color: var(--status-done-fg);
    }
    .outcome.looked {
      background: var(--status-input-bg);
      color: var(--status-input-fg);
    }
    .outcome.neutral {
      background: var(--status-queued-bg);
      color: var(--status-queued-fg);
    }
    .menu-wrap {
      position: relative;
    }
    .menu-trigger {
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
    .menu-trigger:hover,
    .menu-trigger[aria-expanded='true'] {
      border-color: var(--line);
      background: var(--surface-hover);
      color: var(--ink);
    }
    .pop {
      position: absolute;
      top: calc(100% + 5px);
      right: 0;
      z-index: 50;
      min-width: 230px;
      padding: 5px;
      border: 1px solid var(--line);
      border-radius: var(--radius-md);
      background: var(--surface);
      box-shadow: var(--shadow-dialog);
      cursor: default;
    }
    .type-popover,
    .label-popover {
      left: 0;
      right: auto;
      min-width: 190px;
    }
    .label-popover {
      min-width: 220px;
    }
    .item .check {
      margin-left: auto;
      color: var(--accent-text);
    }
    .item.add,
    .item.add > :first-child {
      color: var(--accent-text);
      font-weight: 600;
    }
    .new-label {
      display: flex;
      gap: 6px;
      padding: 4px;
    }
    .new-label input {
      flex: 1;
      min-width: 0;
      height: 28px;
    }
    .pop-title {
      padding: 5px 9px 4px;
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--ink-muted);
    }
    .item {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 7px 9px;
      border: 0;
      border-radius: var(--radius-xs);
      background: none;
      color: var(--ink);
      font: inherit;
      font-size: 12.5px;
      font-weight: 500;
      text-align: left;
      cursor: pointer;
    }
    .item:hover,
    .item:focus-visible {
      background: var(--surface-hover);
    }
    .item > :first-child {
      flex: none;
      color: var(--ink-muted);
    }
    .hint {
      margin-left: auto;
      font-size: 11px;
      font-weight: 400;
      color: var(--ink-muted);
    }
    .item.danger,
    .item.danger > :first-child {
      color: var(--danger-text);
    }
    .item.danger:hover {
      background: var(--status-halted-bg);
    }
    hr {
      margin: 4px 2px;
      border: 0;
      border-top: 1px solid var(--line-soft);
    }
    @media (max-width: 780px) {
      .row {
        flex-wrap: wrap;
      }
      .main {
        flex-basis: calc(100% - 34px);
      }
      .right {
        margin-left: 34px;
      }
    }
  `,
  template: `
    <div class="row">
      <button
        type="button"
        class="chev"
        [attr.aria-expanded]="expanded()"
        [attr.aria-label]="
          (expanded() ? 'Collapse ' : 'Expand ') + topic().title
        "
        (click)="toggleExpand.emit()"
      >
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
          <path
            d="M6 3.5L10.5 8L6 12.5"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>

      <div class="main">
        <div class="title-line">
          <button type="button" class="title-btn" (click)="toggleExpand.emit()">
            {{ topic().title }}
          </button>

          <span class="type-wrap" #typeWrap>
            @if (isAdmin() && !archived()) {
              <button
                #typeTrigger
                type="button"
                class="type-pill"
                [class]="topic().type"
                [attr.aria-expanded]="typeMenuOpen()"
                [attr.aria-label]="
                  'Type: ' + typeLabels[topic().type] + '. Change type'
                "
                aria-haspopup="listbox"
                (click)="toggleTypeMenu($event)"
              >
                {{ typeLabels[topic().type] }}
                <svg
                  class="caret"
                  width="8"
                  height="8"
                  viewBox="0 0 8 8"
                  aria-hidden="true"
                >
                  <path d="M1 2.5h6L4 6z" fill="currentColor" />
                </svg>
              </button>
              @if (typeMenuOpen()) {
                <div
                  class="pop type-popover"
                  role="listbox"
                  aria-label="Change type"
                >
                  <div class="pop-title">Type</div>
                  @for (kind of types; track kind) {
                    <button
                      type="button"
                      class="item"
                      role="option"
                      [attr.aria-selected]="topic().type === kind"
                      (click)="pickType(kind)"
                    >
                      <span class="type-pill" [class]="kind">{{
                        typeLabels[kind]
                      }}</span>
                      @if (topic().stakeholderType === kind) {
                        <span class="hint">{{ firstName() }} said</span>
                      }
                      @if (topic().type === kind) {
                        <ah-icon name="check" [size]="12" />
                      }
                    </button>
                  }
                </div>
              }
            } @else {
              <span class="type-pill" [class]="topic().type">
                {{ typeLabels[topic().type] }}
              </span>
            }
          </span>

          @if (isAdmin() && !archived()) {
            <span class="label-wrap" #labelWrap>
              <button
                #labelTrigger
                type="button"
                class="label-chip"
                [class.empty]="label() === null"
                [attr.aria-expanded]="labelMenuOpen()"
                [attr.aria-label]="
                  label() === null
                    ? 'Add a label'
                    : 'Label: ' + label()!.name + '. Change label'
                "
                aria-haspopup="listbox"
                (click)="toggleLabelMenu($event)"
              >
                @if (label(); as current) {
                  <span class="hash" aria-hidden="true">#</span>
                  <span class="name">{{ current.name }}</span>
                  <svg
                    class="caret"
                    width="8"
                    height="8"
                    viewBox="0 0 8 8"
                    aria-hidden="true"
                  >
                    <path d="M1 2.5h6L4 6z" fill="currentColor" />
                  </svg>
                } @else {
                  + Label
                }
              </button>
              @if (labelMenuOpen()) {
                <div
                  class="pop label-popover"
                  role="listbox"
                  aria-label="Change label"
                >
                  <div class="pop-title">Label</div>
                  @for (option of labels(); track option.id) {
                    <button
                      type="button"
                      class="item"
                      role="option"
                      [attr.aria-selected]="topic().labelId === option.id"
                      (click)="pickLabel(option.id)"
                    >
                      {{ option.name }}
                      @if (topic().labelId === option.id) {
                        <ah-icon class="check" name="check" [size]="12" />
                      }
                    </button>
                  }
                  @if (labels().length > 0) {
                    <hr />
                  }
                  @if (topic().labelId !== null) {
                    <button
                      type="button"
                      class="item"
                      role="option"
                      aria-selected="false"
                      (click)="pickLabel(null)"
                    >
                      No label
                    </button>
                  }
                  @if (creatingLabel()) {
                    <form class="new-label" (submit)="submitNewLabel($event)">
                      <input
                        #newLabelInput
                        class="ah-input"
                        type="text"
                        aria-label="New label name"
                        placeholder="e.g. Invoicing"
                        [attr.maxlength]="labelMax"
                        [value]="newLabelName()"
                        (input)="newLabelName.set(newLabelInput.value)"
                      />
                      <button
                        ahButton="primary"
                        size="sm"
                        type="submit"
                        [disabled]="newLabelName().trim() === ''"
                      >
                        Add
                      </button>
                    </form>
                  } @else {
                    <button
                      type="button"
                      class="item add"
                      (click)="startNewLabel($event)"
                    >
                      + New label…
                    </button>
                  }
                  <button type="button" class="item" (click)="manageLabels()">
                    Manage labels…
                  </button>
                </div>
              }
            </span>
          } @else if (label(); as current) {
            <span class="label-chip">
              <span class="hash" aria-hidden="true">#</span>
              <span class="name">{{ current.name }}</span>
            </span>
          }
        </div>

        @if (!expanded() && snippet() !== '') {
          <p class="snippet">{{ snippet() }}</p>
        }

        <div class="meta">
          <span class="avatar" aria-hidden="true">{{ initials() }}</span>
          <span>{{ authorName() }} · {{ shortDate(topic().createdAt) }}</span>

          @if (!expanded()) {
            @if (topic().images.length > 0) {
              <span class="thumbs">
                @for (img of previewImages(); track img.id; let idx = $index) {
                  <button
                    type="button"
                    class="thumb"
                    [attr.aria-label]="'Open screenshot ' + (idx + 1)"
                    (click)="action.emit({ kind: 'open-image', index: idx })"
                  >
                    @if (imageUrl(img.id); as url) {
                      <img [src]="url" alt="" />
                    }
                  </button>
                }
                @if (topic().images.length > previewImages().length) {
                  <span>
                    +{{ topic().images.length - previewImages().length }}
                  </span>
                }
              </span>
            }

            @if (isAdmin()) {
              @for (conv of topic().conversations; track conv.id) {
                <a
                  class="chip quiet-chip"
                  [routerLink]="['/product', conv.id]"
                  [title]="conv.title"
                >
                  <ah-icon name="message" [size]="12" />
                  <span class="mono">{{ conv.key }}</span>
                </a>
              }
            }

            @for (meeting of topic().meetings; track meeting.meetingId) {
              <a
                class="chip quiet-chip"
                [routerLink]="['/meetings', meeting.meetingId]"
                [title]="meeting.meetingTitle"
              >
                <ah-icon name="calendar-plus" [size]="12" />
                <span>
                  {{ meeting.meetingTitle }}
                  {{ shortDate(meeting.meetingStartsAt) }}
                </span>
              </a>
            }
          }
        </div>
      </div>

      <div class="right">
        @if (isAdmin() && !archived()) {
          <span class="quick">
            @if (topic().bucket === 'to_look') {
              <button
                type="button"
                class="ghost"
                title="Mark as looked at, with no Jira"
                [attr.aria-label]="'Mark as looked at: ' + topic().title"
                [disabled]="busy()"
                (click)="action.emit({ kind: 'mark-looked' })"
              >
                <svg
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
                  <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                Looked at
              </button>
              <button
                type="button"
                class="ghost"
                title="Mark as resolved"
                [attr.aria-label]="'Mark as resolved: ' + topic().title"
                [disabled]="busy()"
                (click)="action.emit({ kind: 'mark-resolved' })"
              >
                <svg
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
                  <circle cx="12" cy="12" r="9" />
                  <path d="M8 12.5l2.7 2.7L16 9.8" />
                </svg>
                Resolved
              </button>
            } @else {
              @if (topic().outcome?.kind === 'looked_at') {
                <button
                  type="button"
                  class="ghost"
                  title="Mark as resolved"
                  [attr.aria-label]="'Mark as resolved: ' + topic().title"
                  [disabled]="busy()"
                  (click)="action.emit({ kind: 'mark-resolved' })"
                >
                  <svg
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
                    <circle cx="12" cy="12" r="9" />
                    <path d="M8 12.5l2.7 2.7L16 9.8" />
                  </svg>
                  Resolved
                </button>
              }
              <button
                type="button"
                class="ghost"
                title="Move back to To look at"
                [attr.aria-label]="'Move back to To look at: ' + topic().title"
                [disabled]="busy()"
                (click)="action.emit({ kind: 'reopen' })"
              >
                <ah-icon name="reset" [size]="12" />
                Move back
              </button>
            }
            <span class="divider" aria-hidden="true"></span>
          </span>
        }
        @if (topic().bucket === 'to_look') {
          @if (isAdmin() && !archived()) {
            @let cta = draftCta();
            <button
              ahButton
              size="sm"
              type="button"
              [disabled]="busy()"
              [attr.aria-busy]="cta.busy ? 'true' : null"
              (click)="onDraftCta()"
            >
              {{ cta.label }}
            </button>
          }
        } @else if (outcomeView(); as pill) {
          <span class="outcome" [class]="pill.tone">
            @if (pill.icon === 'check') {
              <ah-icon name="check" [size]="12" />
            } @else if (pill.icon === 'eye') {
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            }
            @if (pill.monoPrefix; as key) {
              <span class="mono">{{ key }}</span
              >{{ pill.rest }}
            } @else {
              {{ pill.label }}
            }
          </span>
        }

        @if (hasOverflowActions()) {
          <div class="menu-wrap" #menuWrap>
            <button
              #menuTrigger
              type="button"
              class="menu-trigger"
              aria-haspopup="menu"
              [attr.aria-expanded]="menuOpen()"
              [attr.aria-label]="'More actions for ' + topic().title"
              (click)="toggleMenu($event)"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                aria-hidden="true"
              >
                <g fill="currentColor">
                  <circle cx="3.2" cy="8" r="1.3" />
                  <circle cx="8" cy="8" r="1.3" />
                  <circle cx="12.8" cy="8" r="1.3" />
                </g>
              </svg>
            </button>

            @if (menuOpen()) {
              <div
                class="pop"
                role="menu"
                tabindex="-1"
                (keydown)="onMenuKey($event)"
              >
                @if (isAdmin() && !archived()) {
                  <button
                    #menuItem
                    type="button"
                    class="item"
                    role="menuitem"
                    (click)="emitMenu({ kind: 'ask-agent' })"
                  >
                    <ah-icon name="message" [size]="12" />
                    Ask the agent about it
                  </button>
                  <button
                    #menuItem
                    type="button"
                    class="item"
                    role="menuitem"
                    (click)="emitMenu({ kind: 'add-to-meeting' })"
                  >
                    <ah-icon name="calendar-plus" [size]="12" />
                    Add to a meeting
                  </button>

                  @if (topic().bucket === 'to_look') {
                    <button
                      #menuItem
                      type="button"
                      class="item"
                      role="menuitem"
                      (click)="emitMenu({ kind: 'link-jira' })"
                    >
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2.2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        aria-hidden="true"
                      >
                        <path
                          d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"
                        />
                        <path
                          d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"
                        />
                      </svg>
                      Already in Jira: link it…
                    </button>
                    <button
                      #menuItem
                      type="button"
                      class="item"
                      role="menuitem"
                      (click)="emitMenu({ kind: 'mark-not-now' })"
                    >
                      <ah-icon name="close" [size]="12" />
                      Not now
                      <span class="hint">leaves list</span>
                    </button>
                  }

                  @if (canEditOrDelete() || canMove()) {
                    <hr />
                  }
                }

                @if (canEditOrDelete()) {
                  <button
                    #menuItem
                    type="button"
                    class="item"
                    role="menuitem"
                    (click)="emitMenu({ kind: 'edit' })"
                  >
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2.2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path
                        d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"
                      />
                    </svg>
                    Edit topic
                  </button>
                }

                @if (!archived() && canMove()) {
                  <button
                    #menuItem
                    type="button"
                    class="item"
                    role="menuitem"
                    (click)="emitMenu({ kind: 'move' })"
                  >
                    <ah-icon name="send-back" [size]="12" />
                    Move to section…
                  </button>
                }

                @if (canEditOrDelete()) {
                  <button
                    #menuItem
                    type="button"
                    class="item danger"
                    role="menuitem"
                    (click)="emitMenu({ kind: 'delete' })"
                  >
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2.2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path
                        d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"
                      />
                    </svg>
                    Delete
                  </button>
                }
              </div>
            }
          </div>
        }
      </div>
    </div>

    @if (expanded()) {
      <ah-feedback-topic-detail
        class="detail"
        [topic]="topic()"
        [authorName]="authorName()"
        [imageUrls]="store().imageUrls()"
        [isAdmin]="isAdmin()"
        (openImage)="action.emit({ kind: 'open-image', index: $event })"
      />
    }
  `,
})
export class FeedbackTopicRow {
  readonly topic = input.required<FeedbackTopic>();
  readonly store = input.required<FeedbackStore>();
  readonly expanded = input(false);
  readonly isAdmin = input(false);
  readonly archived = input(false);
  readonly canMove = input(false);
  readonly busy = input(false);
  /** The board's shared labels, for the chip and its picker. */
  readonly labels = input<readonly FeedbackLabel[]>([]);

  readonly toggleExpand = output();
  readonly action = output<FeedbackRowAction>();

  private readonly menuWrap = viewChild<ElementRef<HTMLElement>>('menuWrap');
  private readonly menuTrigger =
    viewChild<ElementRef<HTMLButtonElement>>('menuTrigger');
  private readonly menuItems =
    viewChildren<ElementRef<HTMLButtonElement>>('menuItem');
  private readonly typeWrap = viewChild<ElementRef<HTMLElement>>('typeWrap');
  private readonly typeTrigger =
    viewChild<ElementRef<HTMLButtonElement>>('typeTrigger');
  private readonly labelWrap = viewChild<ElementRef<HTMLElement>>('labelWrap');
  private readonly labelTrigger =
    viewChild<ElementRef<HTMLButtonElement>>('labelTrigger');
  private readonly newLabelInput =
    viewChild<ElementRef<HTMLInputElement>>('newLabelInput');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly types = FEEDBACK_TOPIC_TYPES;
  protected readonly typeLabels = FEEDBACK_TYPE_LABELS;
  protected readonly shortDate = shortFeedbackDate;
  protected readonly labelMax = FEEDBACK_LABEL_NAME_MAX;

  protected readonly menuOpen = signal(false);
  protected readonly typeMenuOpen = signal(false);
  protected readonly labelMenuOpen = signal(false);
  protected readonly creatingLabel = signal(false);
  protected readonly newLabelName = signal('');

  protected readonly label = computed(() => {
    const id = this.topic().labelId;
    return id === null
      ? null
      : (this.labels().find((l) => l.id === id) ?? null);
  });

  protected readonly authorName = computed(() => {
    const t = this.topic();
    return (t.createdByName ?? '').trim() || t.createdBy;
  });
  protected readonly firstName = computed(() => {
    const t = this.topic();
    return firstNameOf(t.createdByName, t.createdBy);
  });
  protected readonly initials = computed(() => {
    const t = this.topic();
    return authorInitials(t.createdByName, t.createdBy);
  });
  protected readonly snippet = computed(() =>
    feedbackSnippet(this.topic().description)
  );
  protected readonly previewImages = computed(() =>
    this.topic().images.slice(0, 2)
  );
  protected readonly draftCta = computed(() =>
    feedbackDraftCta(this.topic().type, this.topic().jiraDraft)
  );
  protected readonly outcomeView = computed(() => {
    const outcome = this.topic().outcome;
    return outcome === null ? null : outcomePillView(outcome);
  });
  /** Everyone who can open the board keeps its topics; only archived sections are read-only. */
  protected readonly canEditOrDelete = computed(() => !this.archived());
  protected readonly hasOverflowActions = computed(() => !this.archived());

  constructor() {
    effect(() => {
      const ids = this.topic().images.map((i) => i.id);
      if (ids.length > 0) this.store().ensureImages(ids);
    });
  }

  protected imageUrl(id: string): string | undefined {
    return this.store().imageUrls().get(id);
  }

  /** The whole summary toggles, as in the mockup; its own controls (and keyboard users) use the chevron or title. */
  protected onRowClick(event: MouseEvent): void {
    // Mouse convenience only: the title and chevron buttons are the keyboard path.
    const target = event.target as Element | null;
    if (
      !target?.closest('.row') ||
      target.closest('button, a, input, [role="menu"], [role="listbox"]')
    ) {
      return;
    }
    this.toggleExpand.emit();
  }

  protected toggleMenu(event: Event): void {
    event.stopPropagation();
    this.typeMenuOpen.set(false);
    this.labelMenuOpen.set(false);
    this.menuOpen.update((v) => !v);
    if (this.menuOpen()) {
      queueMicrotask(() => this.menuItems()[0]?.nativeElement.focus());
    }
  }

  protected toggleTypeMenu(event: Event): void {
    event.stopPropagation();
    this.menuOpen.set(false);
    this.labelMenuOpen.set(false);
    this.typeMenuOpen.update((v) => !v);
  }

  protected toggleLabelMenu(event: Event): void {
    event.stopPropagation();
    this.menuOpen.set(false);
    this.typeMenuOpen.set(false);
    this.creatingLabel.set(false);
    this.newLabelName.set('');
    this.labelMenuOpen.update((v) => !v);
  }

  protected pickLabel(labelId: string | null): void {
    this.closeLabelMenu(true);
    if (labelId !== this.topic().labelId) {
      this.action.emit({ kind: 'set-label', labelId });
    }
  }

  protected startNewLabel(event: Event): void {
    event.stopPropagation();
    this.creatingLabel.set(true);
    queueMicrotask(() => this.newLabelInput()?.nativeElement.focus());
  }

  protected submitNewLabel(event: Event): void {
    event.preventDefault();
    const name = this.newLabelName().trim();
    if (name === '') return;
    this.closeLabelMenu(true);
    this.action.emit({ kind: 'create-label', name });
  }

  protected manageLabels(): void {
    this.closeLabelMenu(false);
    this.action.emit({ kind: 'manage-labels' });
  }

  protected pickType(kind: FeedbackTopicType): void {
    this.closeTypeMenu(true);
    if (kind !== this.topic().type) {
      this.action.emit({ kind: 'reclassify', type: kind });
    }
  }

  /** The row CTA: ask the agent for a draft, or open the one it is writing or wrote. */
  protected onDraftCta(): void {
    const draft = this.topic().jiraDraft;
    this.action.emit(
      draft === null
        ? { kind: 'draft-jira' }
        : { kind: 'review-draft', draftId: draft.id }
    );
  }

  protected emitMenu(act: FeedbackRowAction): void {
    this.menuOpen.set(false);
    this.action.emit(act);
  }

  protected onMenuKey(event: KeyboardEvent): void {
    menuKey(
      event,
      this.menuItems().map((r) => r.nativeElement),
      (refocus) => {
        this.menuOpen.set(false);
        if (refocus) this.menuTrigger()?.nativeElement.focus();
      }
    );
  }

  @HostListener('document:click', ['$event'])
  protected onDocumentClick(event: Event): void {
    if (
      this.menuOpen() &&
      clickedOutside(event, this.menuWrap()?.nativeElement ?? null)
    ) {
      this.menuOpen.set(false);
    }
    if (
      this.typeMenuOpen() &&
      clickedOutside(event, this.typeWrap()?.nativeElement ?? null)
    ) {
      this.typeMenuOpen.set(false);
    }
    if (
      this.labelMenuOpen() &&
      clickedOutside(event, this.labelWrap()?.nativeElement ?? null)
    ) {
      this.labelMenuOpen.set(false);
    }
  }

  /** Closes the label picker; focus goes back to its trigger when it was inside the picker (or `always`). */
  private closeLabelMenu(always: boolean): void {
    const wrap = this.labelWrap()?.nativeElement;
    const hadFocus =
      always || (wrap?.contains(document.activeElement) ?? false);
    this.labelMenuOpen.set(false);
    this.creatingLabel.set(false);
    this.newLabelName.set('');
    if (hadFocus) this.labelTrigger()?.nativeElement.focus();
  }

  /** Closes the type picker; focus goes back to its trigger when it was inside the picker (or `always`). */
  private closeTypeMenu(always: boolean): void {
    const wrap = this.typeWrap()?.nativeElement;
    const hadFocus =
      always || (wrap?.contains(document.activeElement) ?? false);
    this.typeMenuOpen.set(false);
    if (hadFocus) this.typeTrigger()?.nativeElement.focus();
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.typeMenuOpen()) this.closeTypeMenu(false);
    if (this.labelMenuOpen()) this.closeLabelMenu(false);
    if (this.menuOpen()) {
      this.menuOpen.set(false);
      if (this.host.nativeElement.contains(document.activeElement)) {
        this.menuTrigger()?.nativeElement.focus();
      }
    }
  }
}

import {
  Component,
  computed,
  effect,
  inject,
  Injector,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, type ParamMap, Router } from '@angular/router';
import {
  FEEDBACK_TOPIC_TYPES,
  type FeedbackJiraDraft,
  type FeedbackSection,
  type FeedbackTopic,
  type FeedbackTopicType,
} from '@core/api/types';
import { ApiClient } from '@core/api/api-client';
import { SetupStore } from '@core/stores/setup-store';
import {
  FEEDBACK_TYPE_LABELS,
  filterFeedbackTopics,
  sectionBucketCounts,
  type FeedbackBucketFilter,
  type FeedbackStateFilter,
  type FeedbackLabelFilter,
} from '@domain/feedback';
import { Banner } from '@ui/banner/banner';
import { Button } from '@ui/button/button';
import { DialogService } from '@ui/dialog/dialog';
import { EmptyState } from '@ui/empty-state/empty-state';
import { Icon } from '@ui/icon/icon';
import { Skeleton } from '@ui/skeleton/skeleton';
import { ToastService } from '@ui/toast/toast';
import {
  FeedbackDeleteDialog,
  type FeedbackDeleteDialogData,
  FeedbackImageDialog,
  type FeedbackImageDialogData,
  FeedbackJiraDialog,
  FeedbackLabelsDialog,
  type FeedbackLabelsDialogData,
  type FeedbackJiraDialogData,
  FeedbackMeetingDialog,
  type FeedbackMeetingDialogData,
  FeedbackMoveDialog,
  type FeedbackMoveDialogData,
  FeedbackSectionDialog,
  type FeedbackSectionDialogData,
  FeedbackTopicDialog,
  type FeedbackTopicDialogData,
} from './feedback-dialogs';
import {
  FeedbackDraftRequestDialog,
  FeedbackDraftReviewDialog,
  type FeedbackDraftRequestData,
  type FeedbackDraftReviewData,
} from './feedback-draft-dialogs';
import { FeedbackStore } from './feedback-store';
import { FeedbackTopicRow, type FeedbackRowAction } from './feedback-topic-row';
import { conversationErrorView } from './product-errors';
import { ProductStore, type PinRef } from './product-store';

/**
 * Product › Stakeholder feedback (`/product/feedback`): left Sections rail (224px) with active + archived sections
 * and right main canvas with bucket/type/search filters and inline-expandable Option B topic rows.
 *
 * Stakeholders (`!admin`) see the exact same layout with Product-only controls hidden (`+ New section`,
 * `Copy stakeholder link`, `Ask the agent`, Jira triage, `CONV-*` links).
 */
@Component({
  selector: 'ah-feedback-view',
  imports: [
    Banner,
    Button,
    EmptyState,
    FeedbackTopicRow,
    FormsModule,
    Icon,
    Skeleton,
  ],
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .layout {
      display: grid;
      grid-template-columns: 224px minmax(0, 1fr);
      gap: 20px;
      align-items: start;
    }
    .rail {
      display: flex;
      flex-direction: column;
      gap: 8px;
      position: sticky;
      top: calc(var(--app-bar-height) + var(--space-3));
    }
    .rail-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 4px 8px 2px;
    }
    .rail-label {
      margin: 0;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--ink-muted);
    }
    .sec-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .sec-row {
      position: relative;
    }
    .sec-btn {
      width: 100%;
      min-width: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 7px 10px;
      border-radius: var(--radius-md);
      border: 1px solid transparent;
      background: transparent;
      color: var(--ink);
      font: inherit;
      font-size: 13px;
      font-weight: 500;
      text-align: left;
      cursor: pointer;
    }
    .sec-btn:hover {
      background: var(--surface-hover);
    }
    .sec-btn[aria-current='true'] {
      background: var(--accent-soft);
      color: var(--accent-text);
      font-weight: 600;
    }
    .sec-btn.archived {
      color: var(--ink-muted);
    }
    .sec-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .sec-count {
      flex: none;
      font-size: 11px;
      font-weight: 600;
      padding: 1px 7px;
      border-radius: var(--radius-pill);
      background: var(--status-queued-bg);
      color: var(--status-queued-fg);
    }
    .sec-count.warm {
      background: var(--status-input-bg);
      color: var(--status-input-fg);
    }
    /* Row actions sit inside the item's right edge and replace the count on hover or keyboard focus. */
    .sec-actions {
      position: absolute;
      top: 50%;
      right: 6px;
      transform: translateY(-50%);
      display: flex;
      gap: 2px;
      opacity: 0;
    }
    .sec-row.has-actions:hover .sec-actions,
    .sec-row.has-actions:focus-within .sec-actions {
      opacity: 1;
    }
    .sec-row.has-actions:hover .sec-count,
    .sec-row.has-actions:focus-within .sec-count {
      visibility: hidden;
    }
    .rail-icon-btn {
      width: 24px;
      height: 24px;
      padding: 0;
      display: grid;
      place-items: center;
      border: 0;
      border-radius: var(--radius-xs);
      background: transparent;
      color: var(--ink-muted);
      cursor: pointer;
    }
    .rail-icon-btn:hover {
      background: var(--surface-hover);
      color: var(--ink);
    }
    .rail-new {
      display: flex;
      align-items: center;
      gap: 6px;
      width: 100%;
      padding: 7px 10px;
      border: 1px dashed var(--line-strong);
      border-radius: var(--radius-md);
      background: transparent;
      color: var(--ink-soft);
      font: inherit;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
    }
    .rail-new:hover {
      background: var(--surface-hover);
      color: var(--ink);
      border-color: var(--accent);
    }
    .rail-divider {
      height: 1px;
      background: var(--line-soft);
      margin: 6px 0 2px;
    }
    .rail-copy {
      margin-top: 6px;
    }

    /* Main canvas */
    .canvas {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .canvas-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .canvas-title-wrap {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .canvas-title-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .canvas-title {
      margin: 0;
      font-size: 18px;
      font-weight: 700;
      color: var(--ink);
    }
    .archived-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: var(--radius-pill);
      background: var(--status-queued-bg);
      color: var(--status-queued-fg);
      font-size: 11px;
      font-weight: 600;
    }
    .canvas-sub {
      margin: 0;
      font-size: 13px;
      color: var(--ink-muted);
    }
    .canvas-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    /* Filter bar */
    .filters {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .segmented {
      display: inline-flex;
      padding: 3px;
      gap: 2px;
      border-radius: var(--radius-pill);
      background: var(--surface);
      border: 1px solid var(--line);
    }
    .seg-btn {
      height: 26px;
      padding: 0 11px;
      border: 0;
      border-radius: var(--radius-pill);
      background: transparent;
      color: var(--ink-soft);
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .seg-btn:hover {
      color: var(--ink);
    }
    .seg-btn[aria-pressed='true'] {
      background: var(--accent-soft);
      color: var(--accent-text);
    }
    .type-select,
    .label-select,
    .search-input {
      height: 32px;
      padding-left: 10px;
      border-radius: var(--radius-sm);
      font-size: 12.5px;
    }
    .type-select,
    .label-select {
      width: auto;
    }
    .label-select {
      max-width: 200px;
    }
    .search-input {
      width: 220px;
      max-width: 100%;
      padding-right: 10px;
    }

    .list-card {
      overflow: visible;
    }
    .loading-rows {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 18px 16px;
    }
    @media (max-width: 860px) {
      .layout {
        grid-template-columns: 1fr;
      }
      .rail {
        position: static;
      }
      .sec-row.has-actions .sec-actions {
        opacity: 1;
      }
      .sec-row.has-actions .sec-count {
        visibility: visible;
      }
      .sec-row.has-actions .sec-btn {
        padding-right: 68px;
      }
      .search-input {
        width: 100%;
        flex: 1;
      }
    }
  `,
  template: `
    @if (loadFailure(); as problem) {
      <ah-banner
        [variant]="problem.variant"
        [heading]="problem.heading"
        [tech]="problem.tech ?? ''"
      >
        {{ problem.text }}
        <button ahButton size="sm" type="button" (click)="feedback.load()">
          Try again
        </button>
      </ah-banner>
    } @else {
      <div class="layout">
        <aside class="rail" aria-label="Feedback sections">
          <div class="rail-head">
            <h2 class="rail-label">Sections</h2>
          </div>

          @if (feedback.loading() && !feedback.loaded()) {
            <div class="loading-rows" aria-label="Loading sections">
              <ah-skeleton width="85%" />
              <ah-skeleton width="70%" />
            </div>
          } @else {
            <ul class="sec-list">
              @for (section of split().active; track section.id) {
                <li class="sec-row" [class.has-actions]="isAdmin()">
                  <button
                    type="button"
                    class="sec-btn"
                    [attr.aria-current]="
                      selectedSection()?.id === section.id ? 'true' : null
                    "
                    (click)="selectSection(section.id)"
                  >
                    <span class="sec-name">{{ section.name }}</span>
                    <span
                      class="sec-count"
                      [class.warm]="section.toLookCount > 0"
                    >
                      {{ section.toLookCount }}
                    </span>
                  </button>
                  @if (isAdmin()) {
                    <div class="sec-actions">
                      <button
                        type="button"
                        class="rail-icon-btn"
                        [attr.aria-label]="'Rename ' + section.name"
                        title="Rename section"
                        (click)="openSectionDialog(section)"
                      >
                        <svg
                          width="13"
                          height="13"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="2"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                          aria-hidden="true"
                        >
                          <path
                            d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"
                          />
                        </svg>
                      </button>
                      <button
                        type="button"
                        class="rail-icon-btn"
                        [attr.aria-label]="'Archive ' + section.name"
                        title="Archive section"
                        (click)="toggleArchive(section, true)"
                      >
                        <ah-icon name="lock" [size]="12" />
                      </button>
                    </div>
                  }
                </li>
              }
            </ul>

            @if (isAdmin()) {
              <button
                type="button"
                class="rail-new"
                (click)="openSectionDialog()"
              >
                <span>+ New section</span>
              </button>
            }

            @if (split().archived.length > 0) {
              <div class="rail-divider" role="separator"></div>
              <div class="rail-head">
                <h2 class="rail-label">Archived</h2>
              </div>
              <ul class="sec-list">
                @for (section of split().archived; track section.id) {
                  <li class="sec-row" [class.has-actions]="isAdmin()">
                    <button
                      type="button"
                      class="sec-btn archived"
                      [attr.aria-current]="
                        selectedSection()?.id === section.id ? 'true' : null
                      "
                      (click)="selectSection(section.id)"
                    >
                      <span class="sec-name">{{ section.name }}</span>
                      <span class="sec-count">{{ section.lookedCount }}</span>
                    </button>
                    @if (isAdmin()) {
                      <div class="sec-actions">
                        <button
                          type="button"
                          class="rail-icon-btn"
                          [attr.aria-label]="'Restore ' + section.name"
                          title="Restore section"
                          (click)="toggleArchive(section, false)"
                        >
                          <ah-icon name="reset" [size]="12" />
                        </button>
                      </div>
                    }
                  </li>
                }
              </ul>
            }

            @if (isAdmin() && selectedSection() !== null) {
              <div class="rail-copy">
                <button
                  ahButton
                  size="sm"
                  type="button"
                  (click)="copyStakeholderLink()"
                >
                  Copy stakeholder link
                </button>
              </div>
            }
          }
        </aside>

        <section class="canvas" aria-label="Section topics">
          @if (commandFailure(); as problem) {
            <ah-banner
              [variant]="problem.variant"
              [heading]="problem.heading"
              [tech]="problem.tech ?? ''"
            >
              {{ problem.text }}
              <button
                ahButton
                size="sm"
                type="button"
                (click)="feedback.dismissError()"
              >
                Dismiss
              </button>
            </ah-banner>
          }

          @if (feedback.loading() && !feedback.loaded()) {
            <div class="ah-panel loading-rows" aria-label="Loading topics">
              <ah-skeleton width="45%" [height]="22" />
              <ah-skeleton width="100%" [height]="52" />
              <ah-skeleton width="100%" [height]="52" />
            </div>
          } @else if (selectedSection(); as section) {
            <header class="canvas-head">
              <div class="canvas-title-wrap">
                <div class="canvas-title-row">
                  <h2 class="canvas-title">{{ section.name }}</h2>
                  @if (section.archivedAt !== null) {
                    <span class="archived-pill">
                      <ah-icon name="lock" [size]="12" />
                      <span>Archived · read-only</span>
                    </span>
                  }
                </div>
                <p class="canvas-sub">
                  {{ counts().toLook }} to look at
                  @if (counts().looked > 0) {
                    · {{ counts().open }} open · {{ counts().resolved }}
                    resolved
                  }
                </p>
              </div>

              <div class="canvas-actions">
                @if (isAdmin()) {
                  <button
                    ahButton
                    size="sm"
                    type="button"
                    [disabled]="askingAgent()"
                    (click)="askAgentAboutSection(section)"
                  >
                    <ah-icon name="message" [size]="12" />
                    <span>Ask the agent about this section</span>
                  </button>
                }
                @if (section.archivedAt === null) {
                  <button
                    ahButton="primary"
                    size="sm"
                    type="button"
                    (click)="openAddTopic(section)"
                  >
                    + Add topic
                  </button>
                }
              </div>
            </header>

            <div class="filters">
              <div
                class="segmented"
                role="group"
                aria-label="Filter topics by review state"
              >
                <button
                  type="button"
                  class="seg-btn"
                  [attr.aria-pressed]="bucketFilter() === 'to_look'"
                  (click)="bucketFilter.set('to_look')"
                >
                  To look at · {{ counts().toLook }}
                </button>
                <button
                  type="button"
                  class="seg-btn"
                  [attr.aria-pressed]="bucketFilter() === 'looked'"
                  (click)="bucketFilter.set('looked')"
                >
                  Looked at · {{ counts().looked }}
                </button>
                <button
                  type="button"
                  class="seg-btn"
                  [attr.aria-pressed]="bucketFilter() === 'all'"
                  (click)="bucketFilter.set('all')"
                >
                  All
                </button>
              </div>

              @if (bucketFilter() === 'looked') {
                <select
                  class="ah-input type-select"
                  aria-label="Filter by state"
                  [ngModel]="stateFilter()"
                  (ngModelChange)="stateFilter.set($event)"
                >
                  <option value="all">Any state</option>
                  <option value="open">Open · {{ counts().open }}</option>
                  <option value="resolved">
                    Resolved · {{ counts().resolved }}
                  </option>
                </select>
              }

              <select
                class="ah-input type-select"
                aria-label="Filter by type"
                [ngModel]="typeFilter()"
                (ngModelChange)="typeFilter.set($event)"
              >
                <option value="all">Any type</option>
                @for (kind of types; track kind) {
                  <option [value]="kind">{{ typeLabels[kind] }}</option>
                }
              </select>
              @if (feedback.labels().length > 0 || labelFilter() !== 'all') {
                <select
                  class="ah-input label-select"
                  aria-label="Filter by label"
                  [ngModel]="labelFilter()"
                  (ngModelChange)="labelFilter.set($event)"
                >
                  <option value="all">Any label</option>
                  @for (label of feedback.labels(); track label.id) {
                    <option [value]="label.id">{{ label.name }}</option>
                  }
                  <option value="none">No label</option>
                </select>
              }
              <input
                type="search"
                class="ah-input search-input"
                aria-label="Search topics"
                placeholder="Search…"
                [ngModel]="searchQuery()"
                (ngModelChange)="searchQuery.set($event)"
              />
            </div>

            @if (visibleTopics().length > 0) {
              <div class="ah-panel list-card">
                @for (topic of visibleTopics(); track topic.id) {
                  <ah-feedback-topic-row
                    [topic]="topic"
                    [store]="feedback"
                    [expanded]="expandedIds().has(topic.id)"
                    [isAdmin]="isAdmin()"
                    [archived]="section.archivedAt !== null"
                    [canMove]="canMoveTopics()"
                    [busy]="feedback.busy()"
                    [labels]="feedback.labels()"
                    (toggleExpand)="toggleExpanded(topic.id)"
                    (action)="onRowAction(topic, $event, section.name)"
                  />
                }
              </div>
            } @else if (counts().all === 0) {
              <div class="ah-panel">
                <ah-empty-state
                  icon="message"
                  heading="No topics in this section yet"
                  text="Stakeholders can add defects, feature ideas, or questions here with screenshots attached."
                >
                  @if (section.archivedAt === null) {
                    <button
                      ahButton="primary"
                      size="sm"
                      type="button"
                      (click)="openAddTopic(section)"
                    >
                      + Add topic
                    </button>
                  }
                </ah-empty-state>
              </div>
            } @else if (
              bucketFilter() === 'to_look' &&
              typeFilter() === 'all' &&
              labelFilter() === 'all' &&
              searchQuery().trim() === ''
            ) {
              <div class="ah-panel">
                <ah-empty-state
                  icon="check"
                  heading="Nothing left to look at"
                  text="Every topic in this section has been reviewed. Switch to Looked at or All to see past outcomes."
                >
                  <button
                    ahButton
                    size="sm"
                    type="button"
                    (click)="bucketFilter.set('looked')"
                  >
                    Show Looked at ({{ counts().looked }})
                  </button>
                </ah-empty-state>
              </div>
            } @else {
              <div class="ah-panel">
                <ah-empty-state
                  icon="compass"
                  heading="No matching topics"
                  text="Try clearing the search query or switching the type or bucket filter."
                >
                  <button
                    ahButton
                    size="sm"
                    type="button"
                    (click)="clearFilters()"
                  >
                    Clear filters
                  </button>
                </ah-empty-state>
              </div>
            }
          } @else {
            <div class="ah-panel">
              <ah-empty-state
                icon="document"
                heading="No feedback sections yet"
                text="Create a section such as Q1 2027 so stakeholders can start collecting topics."
              >
                @if (isAdmin()) {
                  <button
                    ahButton="primary"
                    size="sm"
                    type="button"
                    (click)="openSectionDialog()"
                  >
                    + New section
                  </button>
                }
              </ah-empty-state>
            </div>
          }
        </section>
      </div>
    }
  `,
})
export class FeedbackView {
  protected readonly feedback = inject(FeedbackStore);
  private readonly api = inject(ApiClient);
  private readonly product = inject(ProductStore);
  private readonly setup = inject(SetupStore);
  private readonly dialogs = inject(DialogService);
  private readonly toasts = inject(ToastService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly route = inject(ActivatedRoute);

  protected readonly types = FEEDBACK_TOPIC_TYPES;
  protected readonly typeLabels = FEEDBACK_TYPE_LABELS;

  protected readonly isAdmin = computed(
    () => this.setup.setup()?.canEdit === true
  );
  protected readonly split = this.feedback.splitSections;

  protected readonly selectedSectionId = signal<string | null>(null);
  protected readonly bucketFilter = signal<FeedbackBucketFilter>('to_look');
  protected readonly stateFilter = signal<FeedbackStateFilter>('all');
  protected readonly typeFilter = signal<FeedbackTopicType | 'all'>('all');
  protected readonly labelFilter = signal<FeedbackLabelFilter>('all');
  protected readonly searchQuery = signal('');
  protected readonly expandedIds = signal<ReadonlySet<string>>(new Set());
  protected readonly askingAgent = signal(false);

  protected readonly selectedSection = computed<FeedbackSection | null>(() => {
    const sections = this.feedback.sections();
    const chosen = this.selectedSectionId();
    if (chosen !== null) {
      const exact = sections.find((s) => s.id === chosen);
      if (exact !== undefined) return exact;
    }
    return this.split().active[0] ?? this.split().archived[0] ?? null;
  });

  protected readonly counts = computed(() => {
    const section = this.selectedSection();
    if (section === null)
      return { toLook: 0, looked: 0, open: 0, resolved: 0, all: 0 };
    return sectionBucketCounts(this.feedback.topics(), section.id);
  });

  protected readonly visibleTopics = computed(() => {
    const section = this.selectedSection();
    if (section === null) return [];
    return filterFeedbackTopics(this.feedback.topics(), {
      sectionId: section.id,
      bucket: this.bucketFilter(),
      type: this.typeFilter(),
      label: this.labelFilter(),
      state: this.bucketFilter() === 'looked' ? this.stateFilter() : 'all',
      query: this.searchQuery(),
      labelNames: new Map(this.feedback.labels().map((l) => [l.id, l.name])),
    });
  });

  protected readonly canMoveTopics = computed(
    () => this.split().active.length > 1
  );

  protected readonly loadFailure = computed(() => {
    const err = this.feedback.loadError();
    return err === null ? null : conversationErrorView(err);
  });

  protected readonly commandFailure = computed(() => {
    const err = this.feedback.commandError();
    return err === null ? null : conversationErrorView(err);
  });

  constructor() {
    // Refresh in the background on tab activation so links added from Conversations appear right away.
    if (!this.feedback.loading()) void this.feedback.load();

    // Honor ?section=, ?topic= and ?label= from shared links, and from every later change of the address: Angular
    // reuses this page between feedback URLs.
    this.route.queryParamMap
      .pipe(takeUntilDestroyed())
      .subscribe((params) => this.applyQuery(params));

    // Keep ?section= and ?label= in the URL so "everything about Invoicing in Q1" can be shared; a ?topic= of another
    // section is dropped.
    effect(() => {
      const label = this.labelFilter();
      const section = this.selectedSectionId();
      untracked(() => {
        const params = this.route.snapshot.queryParamMap;
        const nextLabel = label === 'all' ? null : label;
        const nextSection = section ?? params.get('section');
        const topicId = params.get('topic');
        const topic =
          topicId === null
            ? undefined
            : this.feedback.topics().find((t) => t.id === topicId);
        const nextTopic =
          topic !== undefined && topic.sectionId !== nextSection
            ? null
            : topicId;
        if (
          params.get('label') === nextLabel &&
          params.get('section') === nextSection &&
          topicId === nextTopic
        )
          return;
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: {
            label: nextLabel,
            section: nextSection,
            topic: nextTopic,
          },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      });
    });

    // When switching to an archived section with nothing in `to_look`, default to `all` so topics are immediately visible.
    effect(() => {
      const sec = this.selectedSection();
      if (sec !== null && sec.archivedAt !== null && sec.toLookCount === 0) {
        if (this.bucketFilter() === 'to_look') this.bucketFilter.set('all');
      }
    });
  }

  private linkedTopic: string | null = null;

  private applyQuery(params: ParamMap): void {
    const section = params.get('section');
    if (section !== null && section !== this.selectedSectionId())
      this.selectedSectionId.set(section);
    const label = params.get('label');
    const nextLabel = label === null || label === '' ? 'all' : label;
    if (nextLabel !== this.labelFilter()) this.labelFilter.set(nextLabel);
    const topicParam = params.get('topic');
    if (topicParam === null || topicParam === this.linkedTopic) return;
    this.linkedTopic = topicParam;
    this.expandedIds.set(new Set([topicParam]));
    // Once the linked topic is loaded, show it: its own section, and a filter that includes it.
    const linked = effect(
      () => {
        const topic = this.feedback.topics().find((t) => t.id === topicParam);
        if (topic === undefined) return;
        linked.destroy();
        untracked(() => {
          this.selectedSectionId.set(topic.sectionId);
          this.typeFilter.set('all');
          this.labelFilter.set('all');
          this.searchQuery.set('');
          this.bucketFilter.set(topic.bucket);
        });
      },
      { injector: this.injector }
    );
  }

  protected selectSection(sectionId: string): void {
    this.selectedSectionId.set(sectionId);
    const sec = this.feedback.sections().find((s) => s.id === sectionId);
    if (sec?.archivedAt !== null && sec?.toLookCount === 0) {
      this.bucketFilter.set('all');
    } else if (sec?.archivedAt === null) {
      this.bucketFilter.set('to_look');
    }
  }

  protected toggleExpanded(topicId: string): void {
    const next = new Set(this.expandedIds());
    if (next.has(topicId)) next.delete(topicId);
    else next.add(topicId);
    this.expandedIds.set(next);
  }

  protected clearFilters(): void {
    this.bucketFilter.set('all');
    this.typeFilter.set('all');
    this.labelFilter.set('all');
    this.stateFilter.set('all');
    this.searchQuery.set('');
  }

  protected openAddTopic(section: FeedbackSection): void {
    this.feedback.dismissError();
    const ref = this.dialogs.open<FeedbackTopic, FeedbackTopicDialogData>(
      FeedbackTopicDialog,
      {
        data: {
          store: this.feedback,
          sectionId: section.id,
          sectionName: section.name,
        },
        width: '560px',
      }
    );
    ref.closed.subscribe((created) => {
      if (created !== undefined) {
        this.toasts.show(`Added "${created.title}" to ${section.name}.`);
      }
    });
  }

  protected openSectionDialog(section?: FeedbackSection): void {
    this.feedback.dismissError();
    const ref = this.dialogs.open<FeedbackSection, FeedbackSectionDialogData>(
      FeedbackSectionDialog,
      {
        data: { store: this.feedback, section },
        width: '440px',
      }
    );
    ref.closed.subscribe((saved) => {
      if (saved === undefined) return;
      if (section === undefined) {
        this.selectedSectionId.set(saved.id);
        this.bucketFilter.set('to_look');
        this.toasts.show(`Section "${saved.name}" created.`);
      } else {
        this.toasts.show(`Section renamed to "${saved.name}".`);
      }
    });
  }

  protected async toggleArchive(
    section: FeedbackSection,
    archived: boolean
  ): Promise<void> {
    const res = await this.feedback.updateSection(section.id, { archived });
    if (res.ok) {
      this.toasts.show(
        archived
          ? `"${section.name}" archived (read-only).`
          : `"${section.name}" restored to active sections.`
      );
    }
  }

  protected async copyStakeholderLink(): Promise<void> {
    const section = this.selectedSection();
    if (section === null) return;
    const url = `${window.location.origin}/product/feedback?section=${encodeURIComponent(section.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      this.toasts.show(`Copied stakeholder link for ${section.name}.`);
    } catch {
      this.toasts.show(`Stakeholder link: ${url}`);
    }
  }

  protected async askAgentAboutSection(
    section: FeedbackSection
  ): Promise<void> {
    await this.startConversation(`Stakeholder feedback · ${section.name}`, {
      kind: 'feedback_section',
      ref: section.id,
    });
  }

  /**
   * Starts a conversation scoped to `pin` and opens it, only once the context is attached: a conversation that could
   * not be scoped would answer without the feedback, so it is dropped and the failure is shown here instead.
   */
  private async startConversation(
    title: string,
    pin: PinRef
  ): Promise<boolean> {
    if (this.askingAgent()) return false;
    this.askingAgent.set(true);
    try {
      const created = await this.product.create(title, null);
      if (!created.ok) {
        // This page shows only the feedback store's errors, so the conversation's failure is shown there.
        this.feedback.commandError.set(created.error);
        return false;
      }
      const id = created.value.id;
      await this.product.open(id);
      // The store's commands act on whichever conversation is open; if the person opened another meanwhile, stop.
      if (this.product.openId() !== id) {
        await this.dropConversation(id);
        return false;
      }
      const pinned =
        this.product.openError() === null
          ? await this.product.pin([pin])
          : null;
      if (pinned === null || !pinned.ok) {
        this.feedback.commandError.set(
          pinned === null ? this.product.openError() : pinned.error
        );
        // By id: the open conversation may no longer be this one.
        await this.dropConversation(id);
        return false;
      }
      if (this.product.openId() !== id) return false;
      void this.router.navigate(['/product', id]);
      return true;
    } finally {
      this.askingAgent.set(false);
    }
  }

  /** Deletes a conversation this page created, whichever one is open now, and refreshes the list that remembered it. */
  private async dropConversation(id: string): Promise<void> {
    if (this.product.openId() === id) await this.product.remove();
    else {
      await this.api.deleteConversation(id);
      await this.product.load();
    }
  }

  protected openLabelsDialog(): void {
    this.feedback.dismissError();
    const ref = this.dialogs.open<boolean, FeedbackLabelsDialogData>(
      FeedbackLabelsDialog,
      { data: { store: this.feedback }, width: '480px' }
    );
    ref.closed.subscribe((saved) => {
      if (saved !== true) return;
      const filter = this.labelFilter();
      if (
        filter !== 'all' &&
        filter !== 'none' &&
        this.labelName(filter) === null
      ) {
        this.labelFilter.set('all');
      }
      this.toasts.show('Labels saved.');
    });
  }

  private labelName(labelId: string | null): string | null {
    if (labelId === null) return null;
    return this.feedback.labels().find((l) => l.id === labelId)?.name ?? null;
  }

  protected async onRowAction(
    topic: FeedbackTopic,
    action: FeedbackRowAction,
    sectionName: string
  ): Promise<void> {
    switch (action.kind) {
      case 'open-image': {
        this.dialogs.open<undefined, FeedbackImageDialogData>(
          FeedbackImageDialog,
          {
            data: {
              store: this.feedback,
              images: topic.images,
              startIndex: action.index,
              title: topic.title,
            },
            width: '760px',
          }
        );
        return;
      }
      case 'reclassify': {
        const res = await this.feedback.updateTopic(topic.id, {
          type: action.type,
        });
        if (res.ok) {
          this.toasts.show(
            `Changed type to ${FEEDBACK_TYPE_LABELS[action.type]}.`
          );
        }
        return;
      }
      case 'draft-jira': {
        this.dialogs.open<FeedbackJiraDraft, FeedbackDraftRequestData>(
          FeedbackDraftRequestDialog,
          {
            data: { store: this.feedback, topic, section: sectionName },
            width: '560px',
          }
        );
        return;
      }
      case 'review-draft': {
        this.dialogs.open<FeedbackJiraDraft, FeedbackDraftReviewData>(
          FeedbackDraftReviewDialog,
          {
            data: { store: this.feedback, draftId: action.draftId },
            width: '720px',
          }
        );
        return;
      }
      case 'link-jira': {
        const ref = this.dialogs.open<FeedbackTopic, FeedbackJiraDialogData>(
          FeedbackJiraDialog,
          {
            data: {
              store: this.feedback,
              topic,
            },
            width: '500px',
          }
        );
        ref.closed.subscribe((updated) => {
          if (updated?.outcome?.jiraKey) {
            this.toasts.show(
              `${updated.outcome.jiraKey} linked. Topic moved to Looked at.`
            );
          }
        });
        return;
      }
      case 'ask-agent': {
        if (
          await this.startConversation(topic.title, {
            kind: 'feedback_item',
            ref: topic.id,
          })
        )
          await this.feedback.load();
        return;
      }
      case 'add-to-meeting': {
        const ref = this.dialogs.open<FeedbackTopic, FeedbackMeetingDialogData>(
          FeedbackMeetingDialog,
          {
            data: { store: this.feedback, topic },
            width: '480px',
          }
        );
        ref.closed.subscribe((updated) => {
          if (updated !== undefined) {
            this.toasts.show(
              'Added to meeting agenda. Topic stays in To look at.'
            );
          }
        });
        return;
      }
      case 'set-label': {
        const res = await this.feedback.updateTopic(topic.id, {
          labelId: action.labelId,
        });
        if (res.ok) {
          const name = this.labelName(action.labelId);
          this.toasts.show(
            name === null ? 'Label removed.' : `Labelled ${name}.`
          );
        }
        return;
      }
      case 'create-label': {
        const created = await this.feedback.createLabel(action.name);
        if (!created.ok) return;
        const res = await this.feedback.updateTopic(topic.id, {
          labelId: created.value.id,
        });
        if (res.ok) this.toasts.show(`Labelled ${created.value.name}.`);
        return;
      }
      case 'manage-labels': {
        this.openLabelsDialog();
        return;
      }
      case 'mark-looked': {
        const res = await this.feedback.setOutcome(topic.id, {
          bucket: 'looked',
          kind: 'looked_at',
        });
        if (res.ok) this.toasts.show('Marked as looked at.');
        return;
      }
      case 'mark-resolved': {
        const res = await this.feedback.setOutcome(topic.id, {
          bucket: 'looked',
          kind: 'resolved',
        });
        if (res.ok) this.toasts.show('Marked as resolved.');
        return;
      }
      case 'mark-not-now': {
        const res = await this.feedback.setOutcome(topic.id, {
          bucket: 'looked',
          kind: 'not_now',
        });
        if (res.ok) this.toasts.show('Moved to Looked at (Not now).');
        return;
      }
      case 'reopen': {
        const res = await this.feedback.setOutcome(topic.id, {
          bucket: 'to_look',
        });
        if (res.ok) this.toasts.show('Moved back to To look at.');
        return;
      }
      case 'edit': {
        const section = this.selectedSection();
        if (section === null) return;
        const ref = this.dialogs.open<FeedbackTopic, FeedbackTopicDialogData>(
          FeedbackTopicDialog,
          {
            data: {
              store: this.feedback,
              sectionId: section.id,
              sectionName: section.name,
              topic,
            },
            width: '560px',
          }
        );
        ref.closed.subscribe((updated) => {
          if (updated !== undefined) this.toasts.show('Topic updated.');
        });
        return;
      }
      case 'move': {
        const ref = this.dialogs.open<FeedbackTopic, FeedbackMoveDialogData>(
          FeedbackMoveDialog,
          {
            data: {
              store: this.feedback,
              topic,
              sections: this.feedback.sections(),
            },
            width: '440px',
          }
        );
        ref.closed.subscribe((moved) => {
          if (moved !== undefined) {
            const dest = this.feedback
              .sections()
              .find((s) => s.id === moved.sectionId);
            this.toasts.show(`Moved to ${dest?.name ?? 'another section'}.`);
          }
        });
        return;
      }
      case 'delete': {
        const ref = this.dialogs.open<boolean, FeedbackDeleteDialogData>(
          FeedbackDeleteDialog,
          {
            data: { store: this.feedback, topic },
            width: '440px',
          }
        );
        ref.closed.subscribe((deleted) => {
          if (deleted === true) this.toasts.show('Topic deleted.');
        });
        return;
      }
    }
  }
}

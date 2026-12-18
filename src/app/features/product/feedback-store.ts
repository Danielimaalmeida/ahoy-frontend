import {
  computed,
  DestroyRef,
  Injectable,
  inject,
  signal,
} from '@angular/core';
import { ApiClient } from '@core/api/api-client';
import type { ApiError, ApiResult } from '@core/api/api-error';
import type {
  CreateFeedbackTopicRequest,
  FeedbackJiraDraft,
  FeedbackJiraDraftSummary,
  FeedbackJiraIssueType,
  FeedbackLabel,
  FeedbackSection,
  FeedbackTopic,
  MeetingSummary,
  SetFeedbackOutcomeRequest,
  UpdateFeedbackJiraDraftRequest,
  UpdateFeedbackSectionRequest,
  UpdateFeedbackTopicRequest,
} from '@core/api/types';
import { CLOCK, type Timer } from '@core/realtime/clock';
import { sectionBucketCounts, splitFeedbackSections } from '@domain/feedback';
import { DRAFT_POLL_MS } from '@domain/story-drafts';

/** How to ask the agent for a draft: the issue type, the Jira project (null: the board's default) and the AIU cap. */
export interface FeedbackDraftAsk {
  readonly issueType: FeedbackJiraIssueType;
  readonly projectKey: string | null;
  readonly budgetNanoAiu: number | null;
}

/**
 * State and commands for Product › Stakeholder feedback (`/product/feedback`). Provided on `ProductShell` so the
 * top tab counter pill stays live across tabs and `AddContextDialog` can pick stakeholder topics and sections without
 * extra network traffic. Every command here is 0 AIU, except asking the agent for a Jira draft, which may spend AIU;
 * creating a draft in Jira writes to Jira. While a topic's draft is being written, it is read again every few seconds.
 */
@Injectable()
export class FeedbackStore {
  private readonly api = inject(ApiClient);
  private readonly clock = inject(CLOCK);
  private readonly pendingImages = new Set<string>();
  private destroyed = false;
  private pollTimer: Timer | null = null;
  /** Bumped when a command starts and ends: a board read that overlapped one is stale and is read again. */
  private generation = 0;
  /** Drafts discarded here: a read of one still in flight must not bring it back. */
  private readonly discarded = new Set<string>();

  readonly sections = signal<readonly FeedbackSection[]>([]);
  readonly topics = signal<readonly FeedbackTopic[]>([]);
  /** The shared labels a topic can be given, by name ignoring case. */
  readonly labels = signal<readonly FeedbackLabel[]>([]);
  readonly totalToLookCount = signal(0);
  readonly defaultJiraProject = signal<string | null>(null);

  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly loadError = signal<ApiError | null>(null);

  readonly busy = signal(false);
  readonly commandError = signal<ApiError | null>(null);

  readonly meetings = signal<readonly MeetingSummary[] | null>(null);
  readonly meetingsError = signal<ApiError | null>(null);

  /** The agent's Jira drafts read so far, by draft id; a topic's open one is its `jiraDraft`. */
  readonly drafts = signal<ReadonlyMap<string, FeedbackJiraDraft>>(new Map());
  /** Whether a draft command is in flight; its error shows in the draft dialog, not on the page. */
  readonly draftBusy = signal(false);

  /** Object URLs for loaded feedback screenshots, keyed by image id; revoked when the store is destroyed. */
  readonly imageUrls = signal<ReadonlyMap<string, string>>(new Map());

  readonly splitSections = computed(() =>
    splitFeedbackSections(this.sections())
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.stopPolling();
      for (const url of this.imageUrls().values()) {
        URL.revokeObjectURL(url);
      }
    });
  }

  /** Loads the full feedback board once or refreshes it. */
  async load(): Promise<void> {
    this.loading.set(true);
    const started = this.generation;
    const result = await this.api.getFeedbackBoard();
    if (started !== this.generation && !this.destroyed) {
      // A command ran while this read was out: its snapshot may predate it, so it would undo it.
      return this.load();
    }
    this.loading.set(false);
    if (!result.ok) {
      this.loadError.set(result.error);
      return;
    }
    this.loadError.set(null);
    this.loaded.set(true);
    this.sections.set(result.value.sections);
    this.topics.set(result.value.topics);
    this.labels.set(result.value.labels);
    this.totalToLookCount.set(result.value.totalToLookCount);
    this.defaultJiraProject.set(result.value.defaultJiraProject);
    this.poll();
  }

  /** Loads planned and running meetings once (or retries after failure) for "Add to a meeting". */
  async loadMeetings(): Promise<void> {
    if (this.meetings() !== null) return;
    const [planned, running] = await Promise.all([
      this.api.listMeetings({ status: 'planned' }),
      this.api.listMeetings({ status: 'in_progress' }),
    ]);
    if (!planned.ok || !running.ok) {
      this.meetingsError.set(
        planned.ok ? (running.ok ? null : running.error) : planned.error
      );
      return;
    }
    this.meetingsError.set(null);
    this.meetings.set(
      [...running.value.items, ...planned.value.items].sort((a, b) =>
        a.startsAt.localeCompare(b.startsAt)
      )
    );
  }

  /** Ensures object URLs are fetched for the given screenshot ids. */
  ensureImages(ids: readonly string[]): void {
    const existing = this.imageUrls();
    for (const id of ids) {
      if (existing.has(id) || this.pendingImages.has(id)) continue;
      this.pendingImages.add(id);
      void this.fetchImage(id);
    }
  }

  private async fetchImage(id: string): Promise<void> {
    const result = await this.api.getFeedbackImage(id);
    this.pendingImages.delete(id);
    if (!result.ok || this.destroyed) return;
    // Its topic or screenshot may have been deleted while this read was out.
    if (!this.topics().some((t) => t.images.some((i) => i.id === id))) return;
    const url = URL.createObjectURL(result.value);
    const next = new Map(this.imageUrls());
    next.set(id, url);
    this.imageUrls.set(next);
  }

  async createSection(name: string): Promise<ApiResult<FeedbackSection>> {
    const result = await this.command(() =>
      this.api.createFeedbackSection({ name: name.trim() })
    );
    if (result.ok) {
      this.sections.set([...this.sections(), result.value]);
      this.recountSections();
    }
    return result;
  }

  async updateSection(
    sectionId: string,
    body: UpdateFeedbackSectionRequest
  ): Promise<ApiResult<FeedbackSection>> {
    const result = await this.command(() =>
      this.api.updateFeedbackSection(sectionId, body)
    );
    if (result.ok) {
      this.sections.set(
        this.sections().map((s) => (s.id === sectionId ? result.value : s))
      );
      this.recountSections();
    }
    return result;
  }

  async deleteSection(sectionId: string): Promise<ApiResult<null>> {
    const result = await this.command(() =>
      this.api.deleteFeedbackSection(sectionId)
    );
    if (result.ok) {
      this.sections.set(this.sections().filter((s) => s.id !== sectionId));
      this.recountSections();
    }
    return result;
  }

  /** Adds a label to the shared list (Product team). 0 AIU. */
  async createLabel(name: string): Promise<ApiResult<FeedbackLabel>> {
    const result = await this.command(() =>
      this.api.createFeedbackLabel({ name: name.trim() })
    );
    if (result.ok) this.putLabel(result.value);
    return result;
  }

  /** Renames a label; its topics keep it. 0 AIU. */
  async renameLabel(
    labelId: string,
    name: string
  ): Promise<ApiResult<FeedbackLabel>> {
    const result = await this.command(() =>
      this.api.updateFeedbackLabel(labelId, { name: name.trim() })
    );
    if (result.ok) this.putLabel(result.value);
    return result;
  }

  /** Deletes a label; the topics that had it are left without one. 0 AIU. */
  async deleteLabel(labelId: string): Promise<ApiResult<null>> {
    const result = await this.command(() =>
      this.api.deleteFeedbackLabel(labelId)
    );
    if (result.ok) {
      this.labels.set(this.labels().filter((l) => l.id !== labelId));
      this.topics.set(
        this.topics().map((t) =>
          t.labelId === labelId ? { ...t, labelId: null } : t
        )
      );
    }
    return result;
  }

  private putLabel(label: FeedbackLabel): void {
    this.labels.set(
      [...this.labels().filter((l) => l.id !== label.id), label].sort(
        (a, b) =>
          a.name.toLowerCase().localeCompare(b.name.toLowerCase()) ||
          a.id.localeCompare(b.id)
      )
    );
  }

  /** Creates a topic in `sectionId`; its screenshots are uploaded one by one with `addImage`. */
  async createTopic(
    sectionId: string,
    body: CreateFeedbackTopicRequest
  ): Promise<ApiResult<FeedbackTopic>> {
    const result = await this.command(() =>
      this.api.createFeedbackTopic(sectionId, body)
    );
    if (result.ok) this.upsertTopic(result.value);
    return result;
  }

  async updateTopic(
    topicId: string,
    body: UpdateFeedbackTopicRequest
  ): Promise<ApiResult<FeedbackTopic>> {
    const result = await this.command(() =>
      this.api.updateFeedbackTopic(topicId, body)
    );
    if (result.ok) this.upsertTopic(result.value);
    return result;
  }

  async deleteTopic(topicId: string): Promise<ApiResult<null>> {
    const result = await this.command(() =>
      this.api.deleteFeedbackTopic(topicId)
    );
    if (result.ok) {
      const removed = this.topics().find((t) => t.id === topicId);
      this.topics.set(this.topics().filter((t) => t.id !== topicId));
      if (removed !== undefined) {
        const nextUrls = new Map(this.imageUrls());
        for (const img of removed.images) {
          const url = nextUrls.get(img.id);
          if (url !== undefined) {
            URL.revokeObjectURL(url);
            nextUrls.delete(img.id);
          }
        }
        this.imageUrls.set(nextUrls);
      }
      this.recountSections();
    }
    return result;
  }

  async setOutcome(
    topicId: string,
    body: SetFeedbackOutcomeRequest
  ): Promise<ApiResult<FeedbackTopic>> {
    const result = await this.command(() =>
      this.api.setFeedbackTopicOutcome(topicId, body)
    );
    if (result.ok) this.upsertTopic(result.value);
    return result;
  }

  /** Asks the agent to draft a topic as a Jira issue. May spend AIU, up to the cap; nothing goes to Jira. */
  async requestDraft(
    topicId: string,
    ask: FeedbackDraftAsk
  ): Promise<ApiResult<FeedbackJiraDraft>> {
    const result = await this.draftCommand(() =>
      this.api.requestFeedbackJiraDraft(topicId, {
        confirmSpend: true,
        issueType: ask.issueType,
        ...(ask.projectKey !== null ? { projectKey: ask.projectKey } : {}),
        ...(ask.budgetNanoAiu !== null
          ? { budgetNanoAiu: ask.budgetNanoAiu }
          : {}),
      })
    );
    if (result.ok) this.putDraft(result.value);
    return result;
  }

  /** Reads one draft, for the review dialog. */
  async loadDraft(draftId: string): Promise<ApiResult<FeedbackJiraDraft>> {
    const started = this.generation;
    const result = await this.api.getFeedbackJiraDraft(draftId);
    if (started !== this.generation && !this.destroyed) {
      // A command ran while this read was out: its snapshot may predate an edit, so it would undo it.
      return this.loadDraft(draftId);
    }
    if (this.discarded.has(draftId)) return result;
    if (result.ok) this.putDraft(result.value);
    else if (result.error.kind === 'problem' && result.error.status === 404)
      this.dropDraft(draftId);
    return result;
  }

  /** Saves a person's edit of a ready draft (its content, project or issue type) over the agent's. 0 AIU. */
  async editDraft(
    draftId: string,
    body: UpdateFeedbackJiraDraftRequest
  ): Promise<ApiResult<FeedbackJiraDraft>> {
    const result = await this.draftCommand(() =>
      this.api.updateFeedbackJiraDraft(draftId, body)
    );
    if (result.ok) this.putDraft(result.value);
    return result;
  }

  /** Discards a draft not yet in Jira; one still being written stops. */
  async discardDraft(draftId: string): Promise<ApiResult<null>> {
    const result = await this.draftCommand(() =>
      this.api.discardFeedbackJiraDraft(draftId)
    );
    if (result.ok) this.dropDraft(draftId);
    return result;
  }

  /** Creates a ready draft in Jira; the topic is then linked to it and looked at, so the board is read again. */
  async createDraftIssue(
    draftId: string
  ): Promise<ApiResult<FeedbackJiraDraft>> {
    const result = await this.draftCommand(() =>
      this.api.createFeedbackJiraDraftIssue(draftId)
    );
    if (result.ok) {
      this.putDraft(result.value);
      await this.load();
    }
    return result;
  }

  async addToMeeting(
    topicId: string,
    meetingId: string
  ): Promise<ApiResult<FeedbackTopic>> {
    const result = await this.command(() =>
      this.api.addFeedbackTopicToMeeting(topicId, { meetingId })
    );
    if (result.ok) this.upsertTopic(result.value);
    return result;
  }

  async addImage(
    topicId: string,
    file: Blob
  ): Promise<ApiResult<FeedbackTopic>> {
    const result = await this.command(() =>
      this.api.addFeedbackTopicImage(topicId, file)
    );
    if (result.ok) this.upsertTopic(result.value);
    return result;
  }

  async deleteImage(
    topicId: string,
    imageId: string
  ): Promise<ApiResult<null>> {
    const result = await this.command(() =>
      this.api.deleteFeedbackImage(imageId)
    );
    if (result.ok) {
      const url = this.imageUrls().get(imageId);
      if (url !== undefined) {
        URL.revokeObjectURL(url);
        const next = new Map(this.imageUrls());
        next.delete(imageId);
        this.imageUrls.set(next);
      }
      this.topics.set(
        this.topics().map((t) =>
          t.id === topicId
            ? { ...t, images: t.images.filter((i) => i.id !== imageId) }
            : t
        )
      );
    }
    return result;
  }

  dismissError(): void {
    this.commandError.set(null);
  }

  /** Keeps a draft read, and mirrors it on its topic: the open one, or none once it is in Jira. */
  private putDraft(draft: FeedbackJiraDraft): void {
    const next = new Map(this.drafts());
    next.set(draft.id, draft);
    this.drafts.set(next);
    const summary: FeedbackJiraDraftSummary | null =
      draft.status === 'created'
        ? null
        : { id: draft.id, status: draft.status, issueType: draft.issueType };
    this.setTopicDraft(draft.topicId, draft.id, summary);
    this.poll();
  }

  /** Forgets a discarded draft, and takes it off its topic. */
  private dropDraft(draftId: string): void {
    this.discarded.add(draftId);
    const draft = this.drafts().get(draftId);
    const next = new Map(this.drafts());
    next.delete(draftId);
    this.drafts.set(next);
    const topic = this.topics().find(
      (t) => t.id === draft?.topicId || t.jiraDraft?.id === draftId
    );
    if (topic !== undefined) this.setTopicDraft(topic.id, draftId, null);
    this.poll();
  }

  private setTopicDraft(
    topicId: string,
    draftId: string,
    summary: FeedbackJiraDraftSummary | null
  ): void {
    this.topics.set(
      this.topics().map((t) =>
        t.id !== topicId ||
        (summary === null && t.jiraDraft !== null && t.jiraDraft.id !== draftId)
          ? t
          : { ...t, jiraDraft: summary }
      )
    );
  }

  /** Reads each draft being written again in a few seconds, until none is. */
  private poll(): void {
    this.stopPolling();
    if (this.destroyed) return;
    const writing = this.topics().flatMap((t) =>
      t.jiraDraft?.status === 'drafting' ? [t.jiraDraft.id] : []
    );
    if (writing.length === 0) return;
    this.pollTimer = this.clock.schedule(DRAFT_POLL_MS, () => {
      this.pollTimer = null;
      void Promise.all(writing.map((id) => this.loadDraft(id))).then(() =>
        this.poll()
      );
    });
  }

  private stopPolling(): void {
    this.pollTimer?.cancel();
    this.pollTimer = null;
  }

  private async draftCommand<T>(
    send: () => Promise<ApiResult<T>>
  ): Promise<ApiResult<T>> {
    this.draftBusy.set(true);
    this.generation++;
    try {
      return await send();
    } finally {
      this.generation++;
      this.draftBusy.set(false);
    }
  }

  private upsertTopic(topic: FeedbackTopic): void {
    const list = this.topics();
    this.topics.set(
      list.some((t) => t.id === topic.id)
        ? list.map((t) => (t.id === topic.id ? topic : t))
        : [topic, ...list]
    );
    this.recountSections();
  }

  private recountSections(): void {
    const topics = this.topics();
    const updated = this.sections().map((s) => {
      const counts = sectionBucketCounts(topics, s.id);
      return {
        ...s,
        toLookCount: counts.toLook,
        lookedCount: counts.looked,
      };
    });
    this.sections.set(updated);
    this.totalToLookCount.set(
      updated
        .filter((s) => s.archivedAt === null)
        .reduce((sum, s) => sum + s.toLookCount, 0)
    );
  }

  private async command<T>(
    call: () => Promise<ApiResult<T>>
  ): Promise<ApiResult<T>> {
    this.busy.set(true);
    this.commandError.set(null);
    this.generation++;
    const result = await call();
    this.generation++;
    this.busy.set(false);
    if (!result.ok) this.commandError.set(result.error);
    return result;
  }
}

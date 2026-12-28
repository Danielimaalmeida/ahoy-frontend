import {
  Injectable,
  type OnDestroy,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormControl } from '@angular/forms';
import { ApiClient } from '@core/api/api-client';
import type { ApiResult } from '@core/api/api-error';
import type { DecisionAccepted, HumanDecision } from '@core/api/types';
import { CurrentUser } from '@core/auth/current-user';
import { commandErrorView } from '@core/commands/command-error';
import type { CommandOutcome } from '@core/commands/command-runner';
import { StoryStore } from '@core/stores/story-store';
import { formatAiu } from '@domain/aiu';
import { acceptDecisionImages } from '@domain/decision-images';
import { crewLabel } from '@domain/models';
import { ToastService } from '@ui/toast/toast';
import { modelLabel, slotsForPhase } from '../../context/crew';
import { VoyageContext } from '../../context/voyage-context';
import { maxTrimmed, requiredText } from '@ui/field/text-validators';
import { serverFieldError } from '../../dialogs/dialog-support';
import {
  DECISION_REASON_MAX,
  GATE_SUBJECT,
  PLAN_GATE,
  gateKind,
  type GateKind,
  decidedRecord,
  decisionBody,
  decisionToast,
  outcomeWord,
  packagesToReopen,
  reopenablePackages,
} from './decision-view';

/** The model slot whose crew member reworks what a gate of each kind sends back; another gate names none. */
const REVISION_SLOT: Readonly<
  Record<GateKind, 'planning' | 'implementation' | null>
> = {
  plan: 'planning',
  delivery: 'implementation',
  other: null,
};

/** Where a decision was started from, and so where its error shows: the panel (Approve) or a dialog. */
export type DecisionSurface = 'panel' | 'dialog';

/** A screenshot staged for the send-back: the id `decideHumanGate` claims it with, and a local preview of it. */
export interface DecisionShot {
  readonly id: string;
  readonly name: string;
  readonly sizeBytes: number;
  /** An object URL of the file the person chose, to show it small; null where the browser cannot make one. */
  readonly previewUrl: string | null;
}

/** Whether the answer to removing a screenshot says it is gone: removed now, or already (`404 not_found`). */
function isRemoved(result: ApiResult<null> | undefined): boolean {
  return (
    result !== undefined &&
    (result.ok ||
      (result.error.kind === 'problem' && result.error.code === 'not_found'))
  );
}

/** Someone decided the gate first (`409 decision_already_recorded`), as the conflict panel tells it. */
export interface DecisionConflict {
  /** What the user tried: "approve", "send back" or "reject", for "Your send-back wasn't recorded". */
  readonly attempted: HumanDecision;
  /** The text the user had written, kept for them to copy. */
  readonly text: string;
  /** Who decided first and what they did ("approved", "sent back", "rejected"); null when the history does not say. */
  readonly by: { readonly actor: string; readonly did: string } | null;
  /** The phase the voyage is in now, for "The voyage moved on to {phase}". */
  readonly phase: string;
}

/**
 * The reason a person is writing, by voyage, kept while the app is open: the Change link of the panel leaves for the Models
 * tab and the text must be there when they come back. Emptied when a decision goes through.
 */
@Injectable({ providedIn: 'root' })
export class PlanReasonDrafts {
  private readonly drafts = new Map<string, string>();

  /** The text written for `key`, or "". */
  get(key: string): string {
    return this.drafts.get(key) ?? '';
  }

  /** Keeps `text` for `key`; empty text forgets it. */
  set(key: string, text: string): void {
    if (text === '') this.drafts.delete(key);
    else this.drafts.set(key, text);
  }
}

/** The messages of the reason field. */
export const DECISION_REASON_MESSAGES: Readonly<Record<string, string>> = {
  required: 'A reason is required to send back or reject.',
  maxlength: `At most ${DECISION_REASON_MAX} characters.`,
};

/**
 * The plan decision of one open voyage, shared by the "Your decision" panel and the Send back and Reject dialogs (plan,
 * lane 4B): the picked card, the reason (one text for both, so what is written in the panel reaches the dialog and
 * survives a conflict), the last outcome of the command and what it came to. One per Plan tab; the context's
 * `CommandRunner` sends one command at a time with the version the user saw.
 *
 * The text is never lost: nothing here clears it but a decision that went through.
 */
@Injectable()
export class PlanDecision implements OnDestroy {
  private readonly context = inject(VoyageContext);
  private readonly api = inject(ApiClient);
  private readonly store = inject(StoryStore);
  private readonly toasts = inject(ToastService);
  private readonly drafts = inject(PlanReasonDrafts);
  private readonly last = signal<CommandOutcome<DecisionAccepted> | null>(null);
  private readonly surfaceSignal = signal<DecisionSurface>('panel');
  private readonly conflictSignal = signal<DecisionConflict | null>(null);
  private destroyed = false;
  /** A decision is on its way: the screenshots it names are not to be removed until it is answered. */
  private submitting = false;
  private discarding = false;

  /** Who is deciding, for "Recorded as {actor}". */
  readonly actor = inject(CurrentUser).id;
  /** The picked card; null until the person picks one, so nothing is approved by a stray click. */
  readonly choice = new FormControl<HumanDecision | null>(null);
  /** The reason: required while send back or reject is picked, at most 5000 characters. */
  readonly reason = new FormControl('', {
    nonNullable: true,
    validators: [
      maxTrimmed(DECISION_REASON_MAX),
      (control) => (this.needsReason() ? requiredText(control) : null),
    ],
  });

  /** The screenshots staged for the send-back so far, in the order the implementer is shown them. */
  readonly shots = signal<readonly DecisionShot[]>([]);
  /** Why the last screenshot could not be added; empty when it could. */
  readonly shotHint = signal('');
  /** A screenshot is being staged or removed. */
  readonly shotBusy = signal(false);

  /** A command is in flight. */
  readonly busy = this.context.commands.pending;
  /** The banner for the last command that did not go through (stale, ceiling, network…); a conflict has its own panel. */
  readonly error = computed(() => {
    const outcome = this.last();
    return outcome === null || this.conflictSignal() !== null
      ? null
      : commandErrorView(outcome);
  });
  /** Where the last command started, so only that surface shows {@link error}. */
  readonly surface = this.surfaceSignal.asReadonly();
  /** The server's message for the reason, from a `400 validation_failed`. */
  readonly reasonError = computed(() =>
    serverFieldError(this.last(), 'reason')
  );
  /** Someone decided first, if the last command found so. */
  readonly conflict = this.conflictSignal.asReadonly();

  /** Which words the open gate's decision takes: the plan's, the delivery's or the plain ones. */
  readonly kind = computed(() => gateKind(this.context.gateKey()));
  /** Whether the open gate is the plan's; any other gate gets the generic panel (its summary arrives in phase 7). */
  readonly isPlan = computed(() => this.context.gateKey() === PLAN_GATE);
  /** "plan", "delivery" or "work": what is sent back or rejected. */
  readonly subject = computed(() => GATE_SUBJECT[this.kind()]);
  /**
   * The crew member who revises what is sent back: the Cartographer for the plan, the Implementer for the delivery, else
   * "the crew".
   */
  readonly crew = computed(() => {
    const slot = REVISION_SLOT[this.kind()];
    return slot === null ? 'the crew' : crewLabel(slot);
  });
  /** The model slot a send-back runs on ("planning", "implementation"), for the Change link; null for another gate. */
  readonly revisionSlot = computed(() => REVISION_SLOT[this.kind()]);
  /** The revision slot's model and effort, "claude-sonnet-5 · high"; null until the models are read. */
  readonly model = computed(() => {
    const slot = this.planningSlot();
    return slot === null ? null : modelLabel(slot);
  });
  /** What is left of the budget in AIU, as the cost lines say it. */
  readonly remaining = computed(() =>
    formatAiu(this.context.remainingNanoAiu())
  );
  /** Who is billed. */
  readonly owner = computed(() => this.context.story()?.owner ?? '');
  /** The gate records of the voyage, oldest first; empty until read. */
  readonly records = computed(() => this.context.handle()?.gates.value() ?? []);
  /** The slot a revision runs on (planning for the plan, implementation for the delivery), and where its model comes from. */
  readonly planningSlot = computed(
    () =>
      slotsForPhase(
        this.context.models(),
        this.revisionSlot() ?? 'planning'
      )[0] ?? null
  );

  /** Whether a send-back of the open gate takes screenshots: only the delivery's does. */
  readonly takesShots = computed(() => this.kind() === 'delivery');

  /** The packages a delivery send-back can reopen, in plan order; empty at any other gate. */
  readonly reopenable = computed(() =>
    this.kind() === 'delivery' ? reopenablePackages(this.context.state()) : []
  );
  /** Whether the send-back offers the choice of packages: only when there are two or more to choose from. */
  readonly choosesPackages = computed(() => this.reopenable().length > 1);
  /** The packages the person unticked; every other one is reopened, so one that shows up later starts ticked. */
  private readonly unticked = signal<ReadonlySet<string>>(new Set());
  /** The ids of the packages the send-back reopens. */
  readonly chosenPackages = computed<ReadonlySet<string>>(() => {
    const off = this.unticked();
    return new Set(
      this.reopenable()
        .map((wp) => wp.id)
        .filter((id) => !off.has(id))
    );
  });
  /** Why the send-back cannot go out as the packages stand; empty when it can. */
  readonly packagesHint = computed(() =>
    this.choosesPackages() && this.chosenPackages().size === 0
      ? 'Tick at least one work package to reopen.'
      : ''
  );

  constructor() {
    const key = this.context.key();
    if (key !== null) {
      this.reason.setValue(this.drafts.get(key));
      this.reason.valueChanges.subscribe((text) => this.drafts.set(key, text));
    }
    // The screenshots of a gate that closed (approved, rejected, or decided by someone else) are not wanted any more.
    effect(() => {
      const open = this.takesShots();
      const idle = !this.shotBusy() && !this.busy();
      // The cleanup runs untracked: it reads and rewrites `shots`, and must not subscribe this effect to them.
      if (!open && idle && untracked(this.shots).length > 0)
        untracked(() => void this.discardShots());
    });
    // The reason is required only for send back and reject: check it again when the card changes.
    this.choice.valueChanges.subscribe(() =>
      this.reason.updateValueAndValidity()
    );
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    // A send-back in flight claims its screenshots: they are removed when it is answered, if it did not claim them.
    if (!this.submitting) void this.discardShots();
  }

  /**
   * Removes the staged, unsent screenshots from the API and the page. One the API could not remove stays in the list,
   * with a hint, so the person is not left with uploads the page no longer shows that still count toward the limits.
   */
  private async discardShots(): Promise<void> {
    if (this.discarding) return;
    this.discarding = true;
    try {
      const shots = this.shots();
      const results = await Promise.all(
        shots.map((shot) => this.api.deleteDecisionImage(shot.id))
      );
      const gone = new Set<string>();
      shots.forEach((shot, i) => {
        if (isRemoved(results[i])) {
          this.revoke(shot);
          gone.add(shot.id);
        }
      });
      this.shots.update((list) => list.filter((shot) => !gone.has(shot.id)));
      this.shotHint.set(
        gone.size < shots.length
          ? 'Some screenshots could not be removed. Remove them one by one.'
          : ''
      );
    } finally {
      this.discarding = false;
    }
  }

  /**
   * Stages each file as a screenshot at once, so it is on the API (a pending upload) before the send-back goes out. What
   * the limits refuse, or the API does, is said in {@link shotHint}.
   */
  async addImages(files: readonly File[]): Promise<void> {
    const key = this.context.key();
    if (key === null || files.length === 0 || !this.takesShots()) return;
    if (this.shotBusy() || this.busy()) {
      this.shotHint.set(
        'Wait for the current screenshot or decision to finish.'
      );
      return;
    }
    const staged = this.shots();
    const { images, refusal } = acceptDecisionImages(files, {
      count: staged.length,
      bytes: staged.reduce((sum, shot) => sum + shot.sizeBytes, 0),
    });
    this.shotHint.set(refusal ?? '');
    this.shotBusy.set(true);
    try {
      for (const image of images) {
        const result = await this.api.addDecisionImage(key, image);
        if (this.destroyed || !this.takesShots()) {
          if (result.ok) void this.api.deleteDecisionImage(result.value.id);
          return;
        }
        if (!result.ok) {
          this.shotHint.set(
            result.error.kind === 'problem' && result.error.detail
              ? result.error.detail
              : 'The screenshot could not be added. Try again.'
          );
          return;
        }
        this.shots.update((shots) => [
          ...shots,
          {
            id: result.value.id,
            name: image.name || 'Pasted screenshot',
            sizeBytes: image.size,
            previewUrl: this.preview(image),
          },
        ]);
      }
    } finally {
      this.shotBusy.set(false);
    }
  }

  /** Takes the screenshots pasted into the reason, when this gate's send-back takes them; pasted text goes in as usual. */
  paste(event: ClipboardEvent): void {
    const files = Array.from(event.clipboardData?.files ?? []);
    if (files.length === 0 || !this.takesShots()) return;
    // Text copied with an image (a cell of a sheet, a web page) is still pasted into the reason.
    if (!event.clipboardData?.types.includes('text/plain'))
      event.preventDefault();
    void this.addImages(files);
  }

  /** Ticks or unticks a work package for the send-back. */
  togglePackage(id: string): void {
    this.unticked.update((off) => {
      const next = new Set(off);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /** Takes a staged screenshot out of the send-back. */
  async removeImage(id: string): Promise<void> {
    if (this.shotBusy() || this.busy()) return;
    this.shotBusy.set(true);
    try {
      const result = await this.api.deleteDecisionImage(id);
      // A removal whose answer was lost and is tried again finds nothing: the screenshot is gone either way.
      if (!isRemoved(result)) {
        this.shotHint.set('The screenshot could not be removed.');
        return;
      }
      const gone = this.shots().find((shot) => shot.id === id);
      if (gone !== undefined) this.revoke(gone);
      this.shots.update((shots) => shots.filter((shot) => shot.id !== id));
      this.shotHint.set('');
    } finally {
      this.shotBusy.set(false);
    }
  }

  private preview(image: Blob): string | null {
    return typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(image)
      : null;
  }

  private revoke(shot: DecisionShot): void {
    if (shot.previewUrl !== null) URL.revokeObjectURL(shot.previewUrl);
  }

  /** Whether the picked card needs a reason (send back and reject do; Approve and no card do not). */
  private needsReason(): boolean {
    const choice = this.choice.value;
    return choice === 'send_back' || choice === 'reject';
  }

  /**
   * Whether the reason is there and within bounds for `decision`, marking the field so its error shows. An approval takes
   * no reason (the field is hidden), so whatever is left in it, however long, does not stop it.
   */
  reasonOk(decision: HumanDecision): boolean {
    if (decision === 'approve') return true;
    this.reason.markAsTouched();
    this.reason.updateValueAndValidity();
    return this.reason.valid;
  }

  /** Forgets the conflict panel and the last error, for a dialog that opens or another choice. */
  clearOutcome(): void {
    this.conflictSignal.set(null);
    this.last.set(null);
  }

  /**
   * Sends `decision` for the open gate with the version the user saw. On success the story answered goes to the store, the
   * toast says what is next and the form is emptied; on a conflict the text stays. Returns the outcome (`skipped` when a
   * command is in flight or the voyage has no open gate, which nothing is sent for).
   */
  async submit(
    decision: HumanDecision,
    surface: DecisionSurface
  ): Promise<CommandOutcome<DecisionAccepted>> {
    const key = this.context.key();
    const gate = this.context.gateKey();
    if (key === null || gate === null || this.shotBusy())
      return { kind: 'skipped' };
    if (this.choice.value !== decision) this.choice.setValue(decision);
    if (!this.reasonOk(decision)) return { kind: 'skipped' };
    if (decision === 'send_back' && this.packagesHint() !== '')
      return { kind: 'skipped' };
    const round = this.context.revisionRound();
    const ceiling = this.context.revisionCeiling();
    const seen = this.humanRecordIds();
    const crew = this.crew();
    const kind = this.kind();
    const text = this.reason.value.trim();
    const reason = this.reason.value;
    const imageIds = this.takesShots() ? this.shots().map((s) => s.id) : [];
    const packages = this.choosesPackages()
      ? packagesToReopen(this.reopenable(), this.chosenPackages())
      : [];
    this.surfaceSignal.set(surface);
    this.clearOutcome();
    this.submitting = true;
    let outcome: CommandOutcome<DecisionAccepted>;
    try {
      outcome = await this.context.commands.run(
        (expectedVersion) =>
          this.api.decideHumanGate(
            key,
            decisionBody(
              gate,
              decision,
              reason,
              expectedVersion,
              imageIds,
              packages
            )
          ),
        { onOk: (accepted) => this.store.accept(accepted.story) }
      );
    } finally {
      this.submitting = false;
    }
    if (outcome.kind === 'ok' && decision === 'send_back') this.forgetShots();
    // The person left while this was on its way: what it did not claim is removed now.
    if (this.destroyed) {
      void this.discardShots();
      return outcome;
    }
    if (outcome.kind === 'skipped') return outcome;
    this.last.set(outcome);
    if (outcome.kind === 'ok') {
      this.toasts.show(decisionToast(decision, crew, round, ceiling, kind));
      this.reason.reset('');
      this.choice.reset(null);
      this.unticked.set(new Set());
      void this.context.handle()?.gates.refresh();
    } else if (outcome.kind === 'decided') {
      this.conflictSignal.set(this.conflictOf(decision, text, seen, gate));
    }
    return outcome;
  }

  /** Empties the list once the send-back has claimed the screenshots; they are the implementer's now. */
  private forgetShots(): void {
    for (const shot of this.shots()) this.revoke(shot);
    this.shots.set([]);
    this.shotHint.set('');
  }

  /** The ids of the human decisions at the gate that are in the history now. */
  private humanRecordIds(): ReadonlySet<string> {
    return new Set(
      this.records()
        .filter((record) => record.source === 'human')
        .map((record) => record.id)
    );
  }

  /**
   * What the conflict panel says. The decision that got there first is the newest human record at the gate that the user
   * had not seen before sending; without one (the history is not read yet) the panel says "Someone".
   */
  private conflictOf(
    attempted: HumanDecision,
    text: string,
    seen: ReadonlySet<string>,
    gate: string
  ): DecisionConflict {
    const first = decidedRecord(this.records(), gate, { settledOnly: false });
    const did =
      first === null || seen.has(first.id) ? null : outcomeWord(first.outcome);
    return {
      attempted,
      text,
      by: first !== null && did !== null ? { actor: first.actor, did } : null,
      phase: this.context.story()?.phase ?? '',
    };
  }
}

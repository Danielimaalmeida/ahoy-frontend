/**
 * The screenshots staged for a delivery send-back, as `decision_images` of `ahoy-backend`: each is its uploader's, for
 * one story waiting at `delivery_accepted`, and `decideHumanGate` claims it once with a send-back; at most
 * {@link MAX_DECISION_IMAGES} and {@link MAX_DECISION_IMAGES_TOTAL_BYTES} bytes wait per person and story.
 */
import type { DecisionImage } from '@core/api/types';
import {
  MAX_DECISION_IMAGES,
  MAX_DECISION_IMAGE_BYTES,
  MAX_DECISION_IMAGES_TOTAL_BYTES,
} from '@domain/decision-images';
import { sniffImageType } from '@domain/meetings';
import { MockProblem } from './http';
import type { Voyage } from './voyage';

/** The gate a send-back with screenshots is decided at. */
const DECISION_IMAGE_GATE = 'delivery_accepted';

/** How long a staged image counts toward the limits (`openapi`: "older than a day … ignored"). */
const STAGED_IMAGE_TTL_MS = 24 * 60 * 60 * 1000;

interface StagedImage {
  readonly image: DecisionImage;
  readonly bytes: Uint8Array;
  readonly storyKey: string;
  readonly actor: string;
  claimed: boolean;
}

export class DecisionImages {
  private readonly staged = new Map<string, StagedImage>();
  private nextId = 1;

  constructor(private readonly nowIso: () => string) {}

  /** Stages an image of `bytes` for the send-back of `voyage`; its format comes from its bytes. */
  add(actor: string, voyage: Voyage, bytes: Uint8Array): DecisionImage {
    const mediaType = sniffImageType(bytes);
    if (bytes.length > MAX_DECISION_IMAGE_BYTES)
      throw new MockProblem(
        'validation_failed',
        `The image is larger than ${MAX_DECISION_IMAGE_BYTES} bytes`,
        { errors: [{ path: 'body', message: 'is too large' }] }
      );
    if (mediaType === null)
      throw new MockProblem(
        'validation_failed',
        'The file is not a PNG, JPEG, WebP or GIF image',
        { errors: [{ path: 'body', message: 'is not an image' }] }
      );
    const story = voyage.story;
    if (story.status !== 'awaiting_decision' || story.phase !== 'delivery_gate')
      throw new MockProblem(
        'invalid_state',
        `Story ${story.key} is not waiting at ${DECISION_IMAGE_GATE}`
      );
    // As the contract says, a staged image older than a day no longer counts toward either limit.
    const stale = Date.parse(this.nowIso()) - STAGED_IMAGE_TTL_MS;
    const waiting = [...this.staged.values()].filter(
      (s) =>
        !s.claimed &&
        s.storyKey === story.key &&
        s.actor === actor &&
        Date.parse(s.image.createdAt) > stale
    );
    if (waiting.length >= MAX_DECISION_IMAGES)
      throw new MockProblem(
        'invalid_state',
        `At most ${MAX_DECISION_IMAGES} screenshots wait for a send-back of ${story.key}`
      );
    const waitingBytes = waiting.reduce((sum, s) => sum + s.image.sizeBytes, 0);
    if (waitingBytes + bytes.length > MAX_DECISION_IMAGES_TOTAL_BYTES)
      throw new MockProblem(
        'invalid_state',
        `The screenshots waiting for a send-back of ${story.key} may add up to ${MAX_DECISION_IMAGES_TOTAL_BYTES} bytes`
      );
    const id = `00000000-0000-4000-a000-${(this.nextId++).toString(16).padStart(12, '0')}`;
    const image: DecisionImage = {
      id,
      mediaType,
      sizeBytes: bytes.length,
      createdAt: this.nowIso(),
    };
    this.staged.set(id, {
      image,
      bytes: bytes.slice(),
      storyKey: story.key,
      actor,
      claimed: false,
    });
    return image;
  }

  /** The bytes and format of a staged or sent image. */
  read(id: string): {
    readonly bytes: Uint8Array;
    readonly mediaType: DecisionImage['mediaType'];
  } {
    const staged = this.staged.get(id);
    if (staged === undefined)
      throw new MockProblem('not_found', `Image ${id} does not exist`);
    return { bytes: staged.bytes, mediaType: staged.image.mediaType };
  }

  /** Removes an image its uploader has not sent. */
  remove(actor: string, id: string): void {
    const staged = this.staged.get(id);
    if (staged === undefined)
      throw new MockProblem('not_found', `Image ${id} does not exist`);
    if (staged.actor !== actor)
      throw new MockProblem('forbidden', "The image is another person's");
    if (staged.claimed)
      throw new MockProblem(
        'invalid_state',
        'The image is already part of a send-back'
      );
    this.staged.delete(id);
  }

  /**
   * Checks that `ids` are the actor's own, for this story and unsent; then they belong to the send-back, and their
   * descriptions are given back in the order of `ids`.
   */
  claim(
    actor: string,
    storyKey: string,
    ids: readonly string[]
  ): readonly DecisionImage[] {
    const refuse = (message: string): never => {
      throw new MockProblem('validation_failed', message, {
        errors: [{ path: '/imageIds', message }],
      });
    };
    if (ids.length > MAX_DECISION_IMAGES)
      refuse(`At most ${MAX_DECISION_IMAGES} screenshots`);
    if (new Set(ids).size !== ids.length) refuse('A screenshot is repeated');
    const found = ids.map((id) => this.staged.get(id));
    const claimed: StagedImage[] = [];
    for (const staged of found) {
      if (
        staged === undefined ||
        staged.actor !== actor ||
        staged.storyKey !== storyKey ||
        staged.claimed
      )
        refuse('A screenshot is not yours, not of this story, or already sent');
      else claimed.push(staged);
    }
    const total = claimed.reduce((sum, s) => sum + s.image.sizeBytes, 0);
    if (total > MAX_DECISION_IMAGES_TOTAL_BYTES)
      refuse(
        `The screenshots may add up to ${MAX_DECISION_IMAGES_TOTAL_BYTES} bytes`
      );
    for (const staged of claimed) staged.claimed = true;
    return claimed.map((staged) => staged.image);
  }
}

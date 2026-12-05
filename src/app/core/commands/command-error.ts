import {
  isForbidden,
  isInvalidState,
  isLegacyStory,
  isNotFound,
  isRevisionCeilingReached,
  isUnauthenticated,
  isUnreachable,
  isValidationFailed,
  type ApiError,
} from '@core/api/api-error';
import type { CommandOutcome } from './command-runner';

/**
 * What a form shows for a command that did not go through: a `notice` when the voyage changed meanwhile, an `error`
 * otherwise. It has the shape of the dialog's and the banner's inputs, so it passes straight to either.
 */
export interface CommandErrorView {
  readonly variant: 'notice' | 'error';
  readonly heading: string;
  readonly text?: string;
  /** The technical line: `status · code · request id`, as far as they are known. */
  readonly tech?: string;
}

/** The heading of the `stale_version` banner (`vocabulary.md`). */
export const STALE_HEADING = 'This voyage changed since you opened it';

/** The heading for network and `503` failures. */
export const UNREACHABLE_HEADING = "Can't reach Ahoy";

/** The technical line of an error: `409 · stale_version · req-7`, `network`, `invalid_response · getStory: …`. */
export function techLine(error: ApiError): string {
  switch (error.kind) {
    case 'problem':
      return [
        String(error.status),
        error.code,
        ...(error.instance !== undefined ? [error.instance] : []),
      ].join(' · ');
    case 'network':
      return error.status !== undefined
        ? `${error.status} · network`
        : 'network';
    case 'invalid_response':
      return `invalid_response · ${error.what}`;
  }
}

/** The API's own words for a problem, when it sent a `detail`; otherwise `fallback`. */
export function detailOr(error: ApiError, fallback: string): string {
  return error.kind === 'problem' &&
    error.detail !== undefined &&
    error.detail.trim() !== ''
    ? error.detail.trim()
    : fallback;
}

/**
 * What to show for an API error a command or a page ran into (plan §5.5). The plain words come first, the technical
 * code last; a tooling failure (`invalid_response`) never reads like a verdict on the voyage.
 */
export function apiErrorView(error: ApiError): CommandErrorView {
  const tech = techLine(error);
  if (isUnreachable(error)) {
    return {
      variant: 'error',
      heading: UNREACHABLE_HEADING,
      text: "Ahoy didn't answer. Nothing you typed is lost: try again in a moment.",
      tech,
    };
  }
  if (error.kind === 'invalid_response') {
    return {
      variant: 'error',
      heading: 'Ahoy sent something unexpected',
      text: "The answer couldn't be read, so we can't tell whether it went through. Refresh to see the voyage as it is now.",
      tech,
    };
  }
  if (isUnauthenticated(error)) {
    return {
      variant: 'error',
      heading: 'Sign-in needed',
      text: 'Sign in again, then retry.',
      tech,
    };
  }
  if (isForbidden(error)) {
    return {
      variant: 'error',
      heading: "You can't do that here",
      text: detailOr(error, "Ask the voyage's owner."),
      tech,
    };
  }
  if (isNotFound(error)) {
    return {
      variant: 'error',
      heading: "This voyage doesn't exist",
      text: detailOr(error, 'It may have been removed.'),
      tech,
    };
  }
  if (isValidationFailed(error)) {
    return {
      variant: 'error',
      heading: 'Check the highlighted fields',
      text: detailOr(error, 'Ahoy refused some of the values.'),
      tech,
    };
  }
  if (isRevisionCeilingReached(error)) {
    return {
      variant: 'error',
      heading: 'No more revision rounds',
      text: detailOr(
        error,
        'The plan was sent back the maximum number of times.'
      ),
      tech,
    };
  }
  if (isLegacyStory(error)) {
    return {
      variant: 'error',
      heading: "This voyage can't be changed here",
      text: detailOr(error, 'It predates the current state model.'),
      tech,
    };
  }
  if (isInvalidState(error)) {
    return {
      variant: 'error',
      heading: "The voyage isn't in a state that allows this",
      text: detailOr(error, 'It may have moved on. It has been refreshed.'),
      tech,
    };
  }
  return {
    variant: 'error',
    heading: "That didn't go through",
    text: detailOr(error, 'Something went wrong. Try again.'),
    tech,
  };
}

/**
 * What a form shows after a command that did not go through, or null for `ok` and `skipped`. A `stale` outcome is the
 * `notice` "This voyage changed since you opened it": the story has been read again and the text is kept. `decided` and
 * `answered` get a plain banner here; the plan and questions tabs show their own panels for them.
 */
export function commandErrorView(
  outcome: CommandOutcome<unknown>
): CommandErrorView | null {
  switch (outcome.kind) {
    case 'ok':
    case 'skipped':
      return null;
    case 'stale':
      return {
        variant: 'notice',
        heading: STALE_HEADING,
        text: 'It has been refreshed with the latest changes. Your text is kept: check it and send again.',
        tech: techLine(outcome.error),
      };
    case 'decided':
      return {
        variant: 'error',
        heading: 'Someone already decided',
        text: detailOr(
          outcome.error,
          "Your decision wasn't recorded. Your text is kept."
        ),
        tech: techLine(outcome.error),
      };
    case 'answered':
      return {
        variant: 'error',
        heading: 'Someone already answered',
        text: detailOr(
          outcome.error,
          "Your answer wasn't recorded. Your text is kept."
        ),
        tech: techLine(outcome.error),
      };
    case 'other':
      return apiErrorView(outcome.error);
  }
}

/** An agent run that is not a story phase: a backlog item's refinement, a halted story's agent diagnosis or a knowledge review. */
export type AgentRunNoun = 'refinement' | 'diagnosis' | 'knowledge';

/** The words of each agent run when the server refuses it. */
const AGENT_RUN_WORDS: Readonly<
  Record<
    AgentRunNoun,
    {
      readonly unavailable: string;
      readonly unconfigured: string;
      readonly ended: string;
      readonly busyHeading: string;
      readonly busyText: string;
    }
  >
> = {
  refinement: {
    unavailable: "Refinement isn't available",
    unconfigured:
      "Ahoy has no refinement agent configured, or can't read its control repository.",
    ended: 'The refinement ended meanwhile. Its row has been refreshed.',
    busyHeading: 'This item already has a refinement in progress',
    busyText: 'Its row has been refreshed: cancel that one first.',
  },
  diagnosis: {
    unavailable: "Agent diagnosis isn't available",
    unconfigured:
      "Ahoy has no diagnosis agent configured, or can't read its control repository.",
    ended: 'The diagnosis ended meanwhile. The page has been refreshed.',
    busyHeading: 'This voyage cannot be diagnosed by an agent now',
    busyText:
      'It already has a diagnosis in progress, or it is not halted any more. The page has been refreshed.',
  },
  knowledge: {
    unavailable: "Knowledge review isn't available",
    unconfigured:
      "Ahoy has no knowledge agent configured, or can't read its control repository.",
    ended: 'The knowledge review ended meanwhile. The page has been refreshed.',
    busyHeading: 'This voyage cannot be reviewed now',
    busyText:
      'It already has a knowledge review in progress, or it is neither done nor halted any more. The page has been refreshed.',
  },
};

/**
 * What a dialog shows for an API error of a refinement, an agent diagnosis or a knowledge review. `409 invalid_state`
 * means the item or the voyage moved on meanwhile (one is already in progress, none is any more, or the voyage is not
 * in a state that allows it) and `503 unavailable` that the server has it not configured; everything else reads as any
 * other API error.
 */
export function agentRunErrorView(
  error: ApiError,
  action: 'request' | 'cancel',
  noun: AgentRunNoun
): CommandErrorView {
  if (error.kind !== 'problem') return apiErrorView(error);
  const words = AGENT_RUN_WORDS[noun];
  const detail = error.detail?.trim() ?? '';
  const tech = techLine(error);
  if (error.status === 503)
    return {
      variant: 'error',
      heading: words.unavailable,
      text: detail || words.unconfigured,
      tech,
    };
  if (!isInvalidState(error)) return apiErrorView(error);
  if (action === 'cancel')
    return {
      variant: 'notice',
      heading: 'Nothing to cancel any more',
      text: detail || words.ended,
      tech,
    };
  return {
    variant: 'notice',
    heading: words.busyHeading,
    text: detail || words.busyText,
    tech,
  };
}

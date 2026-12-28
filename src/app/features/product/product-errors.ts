import {
  isForbidden,
  isInvalidState,
  isNotFound,
  isUnauthenticated,
  isUnreachable,
  isValidationFailed,
  type ApiError,
} from '@core/api/api-error';
import { techLine, type CommandErrorView } from '@core/commands/command-error';

/** The API's own words for a problem, when it sent a `detail`; otherwise `fallback`. */
function detailOr(error: ApiError, fallback: string): string {
  return error.kind === 'problem' &&
    error.detail !== undefined &&
    error.detail.trim() !== ''
    ? error.detail.trim()
    : fallback;
}

/**
 * What the Product page shows for an API error: plain words first, the technical line last. A tooling failure
 * (`invalid_response`, a network error) never reads like something the agent said.
 */
export function conversationErrorView(error: ApiError): CommandErrorView {
  const tech = techLine(error);
  // Product conversations turned off answer `unavailable` with the reason; a gateway's has none.
  if (
    error.kind === 'problem' &&
    error.code === 'unavailable' &&
    error.detail !== undefined &&
    error.detail.trim() !== ''
  )
    return {
      variant: 'notice',
      heading: 'Not available right now',
      text: error.detail.trim(),
      tech,
    };
  if (isUnreachable(error))
    return {
      variant: 'error',
      heading: "Can't reach Ahoy",
      text: "Ahoy didn't answer. Nothing you typed is lost: try again in a moment.",
      tech,
    };
  if (error.kind === 'invalid_response')
    return {
      variant: 'error',
      heading: 'Ahoy sent something unexpected',
      text: "The answer couldn't be read, so we can't tell whether it went through. Refresh to see the conversation as it is now.",
      tech,
    };
  if (isUnauthenticated(error))
    return {
      variant: 'error',
      heading: 'Sign-in needed',
      text: 'Sign in again, then retry.',
      tech,
    };
  if (isForbidden(error))
    return {
      variant: 'error',
      heading: "You can't do that here",
      text: detailOr(error, 'Only the conversation’s owner can.'),
      tech,
    };
  if (isNotFound(error))
    return {
      variant: 'error',
      heading: "This conversation doesn't exist",
      text: detailOr(
        error,
        'It may have been deleted, or not shared with you. Pick another on the left.'
      ),
      tech,
    };
  if (isValidationFailed(error))
    return {
      variant: 'error',
      heading: 'Ahoy refused that',
      text: detailOr(error, 'Check what you typed and try again.'),
      tech,
    };
  if (isInvalidState(error))
    return {
      variant: 'notice',
      heading: 'Not right now',
      text: detailOr(error, 'The conversation changed. It has been refreshed.'),
      tech,
    };
  return {
    variant: 'error',
    heading: 'That did not go through',
    text: detailOr(error, 'Try again in a moment.'),
    tech,
  };
}

/** What the person was doing with an agent's Jira draft of a feedback topic when the API refused. */
export type FeedbackDraftAction = 'draft' | 'edit' | 'discard' | 'create';

const DRAFT_NOT_NOW: Readonly<Record<FeedbackDraftAction, string>> = {
  draft: "This topic can't be drafted now",
  edit: "This draft can't be changed now",
  discard: "This draft can't be discarded",
  create: "This draft can't go to Jira yet",
};

/**
 * What the feedback draft dialogs show for an API error. A 503 on a draft means the server has no drafting agent; on
 * Create it means Jira refused or could not be reached, and the draft is kept. A 409 means the topic or draft changed.
 */
export function feedbackDraftErrorView(
  error: ApiError,
  action: FeedbackDraftAction
): CommandErrorView {
  if (error.kind !== 'problem') return conversationErrorView(error);
  const tech = techLine(error);
  if (error.status === 503 && action === 'create')
    return {
      variant: 'error',
      heading: "Jira didn't take it",
      text: detailOr(
        error,
        "Jira refused it or couldn't be reached. The draft is kept: try again in a moment."
      ),
      tech,
    };
  if (error.status === 503 && action === 'draft')
    return {
      variant: 'error',
      heading: "Agent drafts aren't set up on this server",
      text: detailOr(error, 'Ask an admin to turn them on.'),
      tech,
    };
  if (error.status === 409)
    return {
      variant: 'notice',
      heading: DRAFT_NOT_NOW[action],
      text: detailOr(error, 'It changed meanwhile. Close this and look again.'),
      tech,
    };
  if (error.status === 404)
    return {
      variant: 'error',
      heading: "This draft or topic doesn't exist any more",
      text: detailOr(
        error,
        'Someone may have discarded or removed it. Close this and look again.'
      ),
      tech,
    };
  if (isForbidden(error))
    return {
      variant: 'error',
      heading: "You can't do that here",
      text: detailOr(error, 'Only the Product team can draft Jira issues.'),
      tech,
    };
  return conversationErrorView(error);
}

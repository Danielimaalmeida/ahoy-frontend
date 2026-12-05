/**
 * Acceptance evaluations in words (`ahoy-hosted` design §4 "Acceptance evaluation"): what an evaluation's verdict and
 * each criterion's result say, and the criteria the plan had joined to the results the agent handed in. Pure.
 */

/** An evaluation's verdict, as the API names it. */
export type EvaluationVerdict =
  'passed' | 'failed' | 'not_testable' | 'inconclusive';

/** One criterion's result, as the API names it. */
export type CriterionResultWord = 'passed' | 'failed' | 'not_testable';

/** The tone of an evaluation's tag: its verdict, or `busy` while the run is queued or running. */
export type EvaluationTone = EvaluationVerdict | 'busy';

/** What the page reads of an evaluation. */
export interface EvaluationFacts {
  readonly status: string;
  readonly slotKey: string;
  readonly criteria: readonly {
    readonly id: string;
    readonly text: string | null;
  }[];
  readonly result: {
    readonly verdict: EvaluationVerdict;
    readonly why: string;
    readonly criteria: readonly CriterionFacts[];
  } | null;
}

/** One criterion's result as the agent handed it in. */
export interface CriterionFacts {
  readonly id: string;
  readonly result: CriterionResultWord;
  readonly why: string;
  readonly steps: readonly { readonly action: string; readonly saw: string }[];
}

/** Whether an evaluation's run is queued or running: it has no verdict yet, and no second one can be asked for. */
export function evaluationInProgress(
  evaluation: { readonly status: string } | null
): boolean {
  return (
    evaluation !== null &&
    (evaluation.status === 'queued' || evaluation.status === 'running')
  );
}

/** An evaluation's verdict in words. */
export function verdictLabel(verdict: EvaluationVerdict): string {
  switch (verdict) {
    case 'passed':
      return 'Passed';
    case 'failed':
      return 'Failed';
    case 'not_testable':
      return 'Not testable';
    case 'inconclusive':
      return 'Inconclusive';
  }
}

/** A criterion's result in words; "No result" for one the agent handed nothing in for. */
export function criterionResultLabel(
  result: CriterionResultWord | null
): string {
  return result === null ? 'No result' : verdictLabel(result);
}

/**
 * The evaluation's tag and the line under it: "Evaluating…" while the run is queued or running, then its verdict with
 * the slot and why.
 */
export function evaluationView(evaluation: EvaluationFacts): {
  readonly label: string;
  readonly tone: EvaluationTone;
  readonly detail: string;
} {
  const on = `In ${evaluation.slotKey}`;
  if (evaluation.result === null)
    return {
      label: 'Evaluating…',
      tone: 'busy',
      detail: evaluation.status === 'queued' ? `${on}, queued` : on,
    };
  const { verdict, why } = evaluation.result;
  return {
    label: verdictLabel(verdict),
    tone: verdict,
    detail: why.trim() === '' ? on : `${on}: ${why.trim()}`,
  };
}

/** One row of the criteria list: what the plan says and what the agent found, or null for no result. */
export interface CriterionRow {
  readonly id: string;
  /** The criterion as the plan has it now; null once the plan no longer has it. */
  readonly text: string | null;
  readonly outcome: CriterionFacts | null;
}

/**
 * The criteria the evaluation tested, in the plan's order, each with what the agent found; a result for a criterion the
 * evaluation did not list comes after them, so nothing the agent handed in is hidden.
 */
export function criterionRows(
  evaluation: EvaluationFacts
): readonly CriterionRow[] {
  const found = new Map(
    (evaluation.result?.criteria ?? []).map((c) => [c.id, c])
  );
  const listed = new Set(evaluation.criteria.map((c) => c.id));
  return [
    ...evaluation.criteria.map((c) => ({
      id: c.id,
      text: c.text,
      outcome: found.get(c.id) ?? null,
    })),
    ...(evaluation.result?.criteria ?? [])
      .filter((c) => !listed.has(c.id))
      .map((c) => ({ id: c.id, text: null, outcome: c })),
  ];
}

/** How the criteria came out, in words: "3 passed, 1 failed, 1 not testable"; "" before there are results. */
export function criteriaTally(rows: readonly CriterionRow[]): string {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (row.outcome === null) continue;
    const word = criterionResultLabel(row.outcome.result).toLowerCase();
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return ['passed', 'failed', 'not testable']
    .filter((word) => counts.has(word))
    .map((word) => `${counts.get(word)} ${word}`)
    .join(', ');
}

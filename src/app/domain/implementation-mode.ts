/**
 * How a story is implemented (`ahoy-hosted` design D27, §6 "Implementation session"): one run per work package, the
 * default, or one session for all of them. The union is written out because `domain/` may not import `core/`;
 * `domain-types.spec.ts` checks it against the contract's `ImplementationMode`.
 */

/** The ways a story can be implemented, in the order the choices are shown. */
export const IMPLEMENTATION_MODES = ['standard', 'session'] as const;

/** `standard`: each work package is a run of its own. `session`: one run implements every package, led by one agent. */
export type ImplementationMode = (typeof IMPLEMENTATION_MODES)[number];

/** What a story without an implementation mode is implemented by: a server older than sessions sends none. */
export const DEFAULT_IMPLEMENTATION_MODE: ImplementationMode = 'standard';

/** The mode in words. */
export const IMPLEMENTATION_MODE_LABELS: Readonly<
  Record<ImplementationMode, string>
> = {
  standard: 'Standard',
  session: 'Session',
};

/** Each mode as a phrase that finishes "Implementation is now …" and, capitalised, names it in a summary. */
export const IMPLEMENTATION_MODE_PHRASES: Readonly<
  Record<ImplementationMode, string>
> = {
  standard: 'one run per work package',
  session: 'one session for every work package',
};

/** When a session still runs one package at a time (`ahoy-hosted` design §6); the run's log gives the real reason. */
export const IMPLEMENTATION_SESSION_FALLBACKS =
  'A session still runs one package at a time when a run of the story is active, a package is rework or has a CI fix ' +
  'to make, one package or more than 12 are left, the packages name two branches or two aliases name one repository, ' +
  'or they span more than four repositories. The run’s log says which.';

/** What each mode does, in one sentence, for the Models tab. */
export const IMPLEMENTATION_MODE_SUMMARIES: Readonly<
  Record<ImplementationMode, string>
> = {
  standard: 'Each work package is implemented in a run of its own.',
  session:
    'One run implements every work package: a lead agent settles the contract between the repositories, then hands each package to its implementer.',
};

/** Whether a value is one of {@link IMPLEMENTATION_MODES}. */
export function isImplementationMode(
  value: unknown
): value is ImplementationMode {
  return IMPLEMENTATION_MODES.some((mode) => mode === value);
}

/** The story's implementation mode; an absent one is `standard`. */
export function implementationModeOf(story: {
  readonly implementationMode?: ImplementationMode;
}): ImplementationMode {
  return story.implementationMode ?? DEFAULT_IMPLEMENTATION_MODE;
}

/** One choice of the implementation mode, as the cards of Set sail and the change dialog show it. */
export interface ImplementationModeChoice {
  readonly value: ImplementationMode;
  readonly title: string;
  readonly description: string;
}

/** The two choices with what each does and when a session falls back to one run per package. */
export const IMPLEMENTATION_MODE_CHOICES: readonly ImplementationModeChoice[] =
  [
    {
      value: 'standard',
      title: 'Standard · one run per work package',
      description:
        'Each work package is implemented in its own repository, in a run of its own, as before. The default.',
    },
    {
      value: 'session',
      title: 'Session · one run for every package',
      description:
        'A lead agent checks out every repository of the plan, settles the contract between them first and hands each ' +
        'package to its implementer. Rework and CI fixes still run one package at a time. A trial: kept only if it ' +
        'beats the standard mode.',
    },
  ];

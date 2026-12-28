import { describe, expect, it } from 'vitest';
import {
  DEFAULT_IMPLEMENTATION_MODE,
  IMPLEMENTATION_MODES,
  IMPLEMENTATION_MODE_CHOICES,
  IMPLEMENTATION_MODE_LABELS,
  IMPLEMENTATION_MODE_PHRASES,
  IMPLEMENTATION_MODE_SUMMARIES,
  IMPLEMENTATION_SESSION_FALLBACKS,
  implementationModeOf,
  isImplementationMode,
} from './implementation-mode';

describe('implementationModeOf', () => {
  it('reads an absent mode as standard, since a server older than sessions sends none', () => {
    expect(implementationModeOf({})).toBe('standard');
    expect(DEFAULT_IMPLEMENTATION_MODE).toBe('standard');
  });

  it('keeps the mode the story has', () => {
    expect(implementationModeOf({ implementationMode: 'session' })).toBe(
      'session'
    );
  });
});

describe('isImplementationMode', () => {
  it('accepts exactly the two modes of the contract', () => {
    expect(IMPLEMENTATION_MODES).toEqual(['standard', 'session']);
    expect(IMPLEMENTATION_MODES.every(isImplementationMode)).toBe(true);
    for (const value of ['Session', '', 'panel', null, undefined, 1])
      expect(isImplementationMode(value)).toBe(false);
  });

  it('has a label, a summary and a choice for every mode, standard first', () => {
    expect(Object.keys(IMPLEMENTATION_MODE_LABELS).sort()).toEqual(
      [...IMPLEMENTATION_MODES].sort()
    );
    expect(Object.keys(IMPLEMENTATION_MODE_SUMMARIES).sort()).toEqual(
      [...IMPLEMENTATION_MODES].sort()
    );
    expect(IMPLEMENTATION_MODE_CHOICES.map((c) => c.value)).toEqual([
      ...IMPLEMENTATION_MODES,
    ]);
  });

  it('says when a session still runs one package at a time', () => {
    const session = IMPLEMENTATION_MODE_CHOICES.find(
      (c) => c.value === 'session'
    );
    expect(session?.description).toMatch(/Rework and CI fixes still run one/);
    expect(IMPLEMENTATION_SESSION_FALLBACKS).toMatch(
      /rework.*more than 12.*two branches.*more than four repositories/
    );
  });

  it('words each mode so it finishes "Implementation is now …"', () => {
    expect(IMPLEMENTATION_MODE_PHRASES).toEqual({
      standard: 'one run per work package',
      session: 'one session for every work package',
    });
  });
});

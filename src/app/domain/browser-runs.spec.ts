import { describe, expect, it } from 'vitest';
import { runInProgress } from './browser-runs';

describe('runInProgress', () => {
  it('is true only while the run is queued or running', () => {
    expect(runInProgress('queued')).toBe(true);
    expect(runInProgress('running')).toBe(true);
    for (const status of ['succeeded', 'failed', 'cancelled', 'lost'])
      expect(runInProgress(status), status).toBe(false);
  });
});

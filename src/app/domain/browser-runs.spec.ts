import { describe, expect, it } from 'vitest';
import { apiRequestLine, runInProgress } from './browser-runs';

describe('runInProgress', () => {
  it('is true only while the run is queued or running', () => {
    expect(runInProgress('queued')).toBe(true);
    expect(runInProgress('running')).toBe(true);
    for (const status of ['succeeded', 'failed', 'cancelled', 'lost'])
      expect(runInProgress(status), status).toBe(false);
  });
});

describe('apiRequestLine', () => {
  const call = {
    account: 'admin',
    method: 'POST',
    url: 'https://api.test.example.com/items',
    status: 201,
    at: new Date(2026, 11, 10, 10, 2).toISOString(),
    withToken: true,
  };

  it('says when, as whom, what and the status of an API call', () => {
    expect(apiRequestLine(call)).toBe(
      '10:02 · admin · POST https://api.test.example.com/items · 201'
    );
  });

  it('says when no answer came and when the app had sent the account no token yet', () => {
    expect(apiRequestLine({ ...call, status: null, withToken: false })).toBe(
      '10:02 · admin · POST https://api.test.example.com/items · no answer · without a token'
    );
  });
});

import { fail, ok } from './api-error';
import { evidenceRead } from './evidence-read';

describe('evidenceRead', () => {
  it('returns the bytes when the evidence is available', () => {
    const bytes = new Blob(['image']);
    expect(evidenceRead(ok(bytes))).toEqual({ kind: 'ready', bytes });
  });

  it('marks evidence not found as gone', () => {
    expect(
      evidenceRead(
        fail({
          kind: 'problem',
          status: 404,
          code: 'not_found',
          title: 'Not found',
        })
      )
    ).toEqual({ kind: 'gone' });
  });

  it('preserves the technical line for other errors', () => {
    expect(evidenceRead(fail({ kind: 'network' }))).toEqual({
      kind: 'failed',
      tech: 'network',
    });
  });
});

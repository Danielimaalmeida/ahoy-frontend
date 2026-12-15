import { provideHttpClient, withFetch } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import addDecisionImage from '@testing/fixtures/addDecisionImage.json';
import addFollowUpImage from '@testing/fixtures/addFollowUpImage.json';
import getFollowUpGrill from '@testing/fixtures/getFollowUpGrill.json';
import requestFollowUpGrill from '@testing/fixtures/requestFollowUpGrill.json';
import addMeetingNoteImage from '@testing/fixtures/addMeetingNoteImage.json';
import getArtifactContent from '@testing/fixtures/getArtifactContent.json';
import getHealth from '@testing/fixtures/getHealth.json';
import getStory from '@testing/fixtures/getStory.json';
import problems from '@testing/fixtures/problems.json';
import { API_BASE } from './api-base';
import { ApiClient, REQUEST_TIMEOUT_MS } from './api-client';

/**
 * `ApiClient` over Angular's real `fetch` backend, with a fake `globalThis.fetch` that answers with real `Response`
 * objects. `HttpTestingController` replaces the backend, so it cannot show how the backend itself hands over a 304, a
 * `problem+json` body, a gateway page or a timeout; this does. Nothing here touches the network.
 */
describe('ApiClient over the real fetch backend', () => {
  interface Seen {
    readonly url: string;
    readonly init: RequestInit;
  }
  const originalFetch = globalThis.fetch;
  let seen: Seen[];

  /** Replaces `fetch` with `answer`, which sees each request. */
  function answerWith(
    answer: (url: string, init: RequestInit) => Promise<Response>
  ): void {
    const fake: typeof fetch = (input, init) => {
      const request = { url: String(input), init: init ?? {} };
      seen.push(request);
      return answer(request.url, request.init);
    };
    globalThis.fetch = fake;
  }

  const json = (body: unknown, status = 200, type = 'application/json') =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': type },
      })
    );

  beforeEach(() => {
    seen = [];
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withFetch()),
        { provide: API_BASE, useValue: '/api/v1' },
      ],
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
  });

  it('sends a GET with nothing but Accept: no Authorization, no actor', async () => {
    answerWith(() => json(getStory));
    const result = await TestBed.inject(ApiClient).getStory('PROJ-123');
    expect(result).toEqual({ ok: true, value: getStory });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe('/api/v1/stories/PROJ-123');
    expect(seen[0]?.init.method).toBe('GET');
    expect(Object.keys(seen[0]?.init.headers ?? {})).toEqual(['Accept']);
  });

  it('sends a POST as JSON with the Content-Type and nothing else added', async () => {
    answerWith(() =>
      json(
        { ...getStory, status: 'halted', haltReason: 'stopped_by_user' },
        202
      )
    );
    const body = { expectedVersion: 9, reason: 'Wrong repository.' };
    const result = await TestBed.inject(ApiClient).stopStory('PROJ-123', body);
    expect(result.ok).toBe(true);
    expect(seen[0]?.init.method).toBe('POST');
    expect(seen[0]?.init.body).toBe(JSON.stringify(body));
    expect(Object.keys(seen[0]?.init.headers ?? {}).sort()).toEqual([
      'Accept',
      'Content-Type',
    ]);
    expect(
      (seen[0]?.init.headers as Record<string, string>)['Content-Type']
    ).toBe('application/json');
  });

  it('reads the problem+json body of an error answer', async () => {
    const stale = problems.find((p) => p.code === 'stale_version')!;
    answerWith(() =>
      json(stale, 409, 'application/problem+json; charset=utf-8')
    );
    const result = await TestBed.inject(ApiClient).stopStory('PROJ-123', {
      expectedVersion: 8,
      reason: 'x',
    });
    expect(result).toEqual({
      ok: false,
      error: expect.objectContaining({
        kind: 'problem',
        status: 409,
        code: 'stale_version',
        currentVersion: 9,
      }),
    });
  });

  it.each([502, 503, 504])(
    'calls a gateway page (%i, HTML) a network failure with its status',
    async (status) => {
      answerWith(() =>
        Promise.resolve(
          new Response('<html><h1>Bad gateway</h1></html>', {
            status,
            headers: { 'Content-Type': 'text/html' },
          })
        )
      );
      expect(await TestBed.inject(ApiClient).getHealth()).toEqual({
        ok: false,
        error: { kind: 'network', status },
      });
    }
  );

  it('calls an HTML page that comes with a 200 an invalid response, not a value', async () => {
    answerWith(() =>
      Promise.resolve(
        new Response('<!doctype html><title>Sign in</title>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        })
      )
    );
    expect(await TestBed.inject(ApiClient).getHealth()).toEqual({
      ok: false,
      error: {
        kind: 'invalid_response',
        what: 'getHealth: the body is not valid JSON',
      },
    });
  });

  it('calls an error answer with a body that is not problem details an invalid response', async () => {
    answerWith(() => json({ message: 'nope' }, 401));
    expect(await TestBed.inject(ApiClient).getHealth()).toEqual({
      ok: false,
      error: {
        kind: 'invalid_response',
        what: 'getHealth: HTTP 401 without problem details',
      },
    });
  });

  it('calls a fetch that rejects (offline, refused, DNS) a network failure', async () => {
    answerWith(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(await TestBed.inject(ApiClient).getHealth()).toEqual({
      ok: false,
      error: { kind: 'network' },
    });
  });

  it('gives up on a request that never answers after the timeout, as a network failure', async () => {
    vi.useFakeTimers();
    answerWith(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(init.signal?.reason)
          );
        })
    );
    const pending = TestBed.inject(ApiClient).getHealth();
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
    let settled = false;
    void pending.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual({ ok: false, error: { kind: 'network' } });
  });

  it("answers a healthy API's health", async () => {
    answerWith(() => json(getHealth));
    expect(await TestBed.inject(ApiClient).getHealth()).toEqual({
      ok: true,
      value: getHealth,
    });
  });

  describe('note images', () => {
    const PNG = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
    ]);

    it('sends an image as its raw bytes with its own Content-Type, and gives the note back', async () => {
      answerWith(() => json(addMeetingNoteImage, 201));
      const image = new Blob([PNG], { type: 'image/png' });
      const result = await TestBed.inject(ApiClient).addMeetingNoteImage(
        addMeetingNoteImage.id,
        image
      );
      expect(result).toEqual({ ok: true, value: addMeetingNoteImage });
      expect(seen[0]?.url).toBe(
        `/api/v1/meeting-notes/${addMeetingNoteImage.id}/images`
      );
      expect(seen[0]?.init.method).toBe('POST');
      expect(seen[0]?.init.body).toBe(image);
      expect(
        (seen[0]?.init.headers as Record<string, string>)['Content-Type']
      ).toBe('image/png');
    });

    it('gives the bytes of an image as a Blob of its format', async () => {
      answerWith(() =>
        Promise.resolve(
          new Response(PNG, {
            status: 200,
            headers: { 'Content-Type': 'image/png', ETag: '"abc"' },
          })
        )
      );
      const result = await TestBed.inject(ApiClient).getMeetingNoteImage('i1');
      expect(seen[0]?.url).toBe('/api/v1/meeting-note-images/i1');
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.type).toBe('image/png');
      expect(result.value.size).toBe(PNG.length);
    });

    it('calls an answer that is not one of the four image formats an invalid response', async () => {
      answerWith(() =>
        Promise.resolve(
          new Response('<svg/>', {
            status: 200,
            headers: { 'Content-Type': 'image/svg+xml' },
          })
        )
      );
      const result = await TestBed.inject(ApiClient).getMeetingNoteImage('i1');
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.kind).toBe('invalid_response');
    });

    it('reads the problem details of a 404 although the body is asked for as bytes', async () => {
      const notFound = problems.find((p) => p.code === 'not_found')!;
      answerWith(() =>
        json(notFound, notFound.status, 'application/problem+json')
      );
      const result = await TestBed.inject(ApiClient).getMeetingNoteImage('i1');
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toEqual(
          expect.objectContaining({ kind: 'problem', code: 'not_found' })
        );
    });

    it("gives the bytes of a reproduction's screenshot or recording in the format the defect listed", async () => {
      const id = '7c0c8f0a-52f0-4b3b-9d49-0f6f5a8d1c01';
      answerWith(() =>
        Promise.resolve(
          new Response(PNG, {
            status: 200,
            headers: { 'Content-Type': 'image/png', ETag: '"abc"' },
          })
        )
      );
      const api = TestBed.inject(ApiClient);
      const result = await api.getDefectEvidence('PROJ-207', {
        id,
        mediaType: 'image/png',
      });
      expect(seen[0]?.url).toBe(`/api/v1/defects/PROJ-207/evidence/${id}`);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.type).toBe('image/png');
        expect(result.value.size).toBe(PNG.length);
      }
      // The same bytes asked for as a recording are refused: a video never shows what is not one.
      const wrong = await api.getDefectEvidence('PROJ-207', {
        id,
        mediaType: 'video/webm',
      });
      expect(wrong.ok).toBe(false);
      if (!wrong.ok) expect(wrong.error.kind).toBe('invalid_response');
    });

    it("gives the bytes of an evaluation's screenshot under the story's path", async () => {
      const id = '8d1d9f1b-63a7-4c4c-8e5a-1a7b6c9e2d01';
      answerWith(() =>
        Promise.resolve(
          new Response(PNG, {
            status: 200,
            headers: { 'Content-Type': 'image/png' },
          })
        )
      );
      const result = await TestBed.inject(ApiClient).getEvaluationEvidence(
        'PROJ-123',
        { id, mediaType: 'image/png' }
      );
      expect(seen[0]?.url).toBe(
        `/api/v1/stories/PROJ-123/evaluation-evidence/${id}`
      );
      expect(result.ok && result.value.type).toBe('image/png');
    });

    it('says not_found for evidence Ahoy no longer keeps', async () => {
      const notFound = problems.find((p) => p.code === 'not_found')!;
      answerWith(() =>
        json(notFound, notFound.status, 'application/problem+json')
      );
      const result = await TestBed.inject(ApiClient).getDefectEvidence(
        'PROJ-207',
        { id: '7c0c8f0a-52f0-4b3b-9d49-0f6f5a8d1c01', mediaType: 'image/png' }
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.error).toEqual(
          expect.objectContaining({ kind: 'problem', code: 'not_found' })
        );
    });

    it('removes an image with a 204 and no body', async () => {
      answerWith(() => Promise.resolve(new Response(null, { status: 204 })));
      expect(
        await TestBed.inject(ApiClient).deleteMeetingNoteImage('i1')
      ).toEqual({ ok: true, value: null });
      expect(seen[0]?.init.method).toBe('DELETE');
    });
  });

  describe('follow-up grills', () => {
    it('asks with confirmSpend, reads the grill and discards it with a 204', async () => {
      const client = TestBed.inject(ApiClient);
      answerWith(() => json(requestFollowUpGrill, 202));
      const body = {
        confirmSpend: true as const,
        brief: { text: 'Totals are rounded down.', criteria: [] },
      };
      expect(await client.requestFollowUpGrill('PROJ-97', body)).toEqual({
        ok: true,
        value: requestFollowUpGrill,
      });
      expect(seen[0]?.url).toBe('/api/v1/stories/PROJ-97/follow-up-grills');
      expect(seen[0]?.init.method).toBe('POST');
      expect(JSON.parse(String(seen[0]?.init.body))).toEqual(body);

      answerWith(() => json(getFollowUpGrill));
      expect(await client.getFollowUpGrill('g1')).toEqual({
        ok: true,
        value: getFollowUpGrill,
      });
      expect(seen[1]?.url).toBe('/api/v1/follow-up-grills/g1');

      answerWith(() => Promise.resolve(new Response(null, { status: 204 })));
      expect(await client.discardFollowUpGrill('g1')).toEqual({
        ok: true,
        value: null,
      });
      expect(seen[2]?.init.method).toBe('DELETE');
    });
  });

  describe('follow-up screenshots', () => {
    const PNG = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
    ]);

    it('sends a screenshot as its raw bytes with its own Content-Type, and gives the staged image back', async () => {
      answerWith(() => json(addFollowUpImage, 201));
      const image = new Blob([PNG], { type: 'image/png' });
      const result = await TestBed.inject(ApiClient).addFollowUpImage(
        'PROJ-97',
        image
      );
      expect(result).toEqual({ ok: true, value: addFollowUpImage });
      expect(seen[0]?.url).toBe('/api/v1/stories/PROJ-97/follow-up-images');
      expect(seen[0]?.init.method).toBe('POST');
      expect(seen[0]?.init.body).toBe(image);
      expect(
        (seen[0]?.init.headers as Record<string, string>)['Content-Type']
      ).toBe('image/png');
    });

    it('removes a screenshot with a 204 and no body', async () => {
      answerWith(() => Promise.resolve(new Response(null, { status: 204 })));
      expect(await TestBed.inject(ApiClient).deleteFollowUpImage('i1')).toEqual(
        { ok: true, value: null }
      );
      expect(seen[0]?.url).toBe('/api/v1/follow-up-images/i1');
      expect(seen[0]?.init.method).toBe('DELETE');
    });
  });

  describe('send-back screenshots', () => {
    const PNG = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);

    it('sends a screenshot as its raw bytes with its own Content-Type, and gives the staged image back', async () => {
      answerWith(() => json(addDecisionImage, 201));
      const image = new Blob([PNG], { type: 'image/png' });
      const result = await TestBed.inject(ApiClient).addDecisionImage(
        'PROJ-97',
        image
      );
      expect(result).toEqual({ ok: true, value: addDecisionImage });
      expect(seen[0]?.url).toBe('/api/v1/stories/PROJ-97/decision-images');
      expect(seen[0]?.init.method).toBe('POST');
      expect(seen[0]?.init.body).toBe(image);
      expect(
        (seen[0]?.init.headers as Record<string, string>)['Content-Type']
      ).toBe('image/png');
    });

    it('reads the bytes of a screenshot and removes one with a 204', async () => {
      const client = TestBed.inject(ApiClient);
      answerWith(() =>
        Promise.resolve(
          new Response(PNG, {
            status: 200,
            headers: { 'Content-Type': 'image/png' },
          })
        )
      );
      const read = await client.getDecisionImage('i1');
      expect(seen[0]?.url).toBe('/api/v1/decision-images/i1');
      expect(read.ok && read.value.type).toBe('image/png');

      answerWith(() => Promise.resolve(new Response(null, { status: 204 })));
      expect(await client.deleteDecisionImage('i1')).toEqual({
        ok: true,
        value: null,
      });
      expect(seen[1]?.url).toBe('/api/v1/decision-images/i1');
      expect(seen[1]?.init.method).toBe('DELETE');
    });
  });

  describe('artifact content', () => {
    const query = { path: 'implementation-plan.md' } as const;

    it('gives the text with its ETag and media type', async () => {
      answerWith(() =>
        Promise.resolve(
          new Response(getArtifactContent.text, {
            status: 200,
            headers: {
              'Content-Type': 'text/markdown; charset=utf-8',
              ETag: getArtifactContent.etag,
            },
          })
        )
      );
      expect(
        await TestBed.inject(ApiClient).getArtifactContent('PROJ-123', query)
      ).toEqual({
        ok: true,
        value: {
          kind: 'content',
          text: getArtifactContent.text,
          etag: getArtifactContent.etag,
          mediaType: 'text/markdown; charset=utf-8',
        },
      });
      expect(seen[0]?.url).toBe(
        '/api/v1/stories/PROJ-123/artifacts/content?path=implementation-plan.md'
      );
    });

    it("sends If-None-Match, and a 304 with no body is 'not modified'", async () => {
      answerWith(() =>
        Promise.resolve(
          new Response(null, {
            status: 304,
            headers: { ETag: getArtifactContent.etag },
          })
        )
      );
      const result = await TestBed.inject(ApiClient).getArtifactContent(
        'PROJ-123',
        {
          ...query,
          ifNoneMatch: getArtifactContent.etag,
        }
      );
      expect(result).toEqual({ ok: true, value: { kind: 'not_modified' } });
      expect(
        (seen[0]?.init.headers as Record<string, string>)['If-None-Match']
      ).toBe(getArtifactContent.etag);
    });

    it('decodes the text as UTF-8, accents included', async () => {
      answerWith(() =>
        Promise.resolve(
          new Response('Cliente: José — fatura nº 1', {
            status: 200,
            headers: { 'Content-Type': 'text/plain' },
          })
        )
      );
      const result = await TestBed.inject(ApiClient).getArtifactContent(
        'PROJ-123',
        query
      );
      expect(result).toEqual({
        ok: true,
        value: {
          kind: 'content',
          text: 'Cliente: José — fatura nº 1',
          etag: null,
          mediaType: 'text/plain',
        },
      });
    });

    it('reads the problem details of a 404 although the body is asked for as text', async () => {
      const notFound = problems.find((p) => p.code === 'not_found')!;
      answerWith(() => json(notFound, 404, 'application/problem+json'));
      expect(
        await TestBed.inject(ApiClient).getArtifactContent('PROJ-123', query)
      ).toEqual({
        ok: false,
        error: expect.objectContaining({
          kind: 'problem',
          status: 404,
          code: 'not_found',
        }),
      });
    });
  });
});

import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import getStoryEvaluations from '@testing/fixtures/getStoryEvaluations.json';
import getTestFiles from '@testing/fixtures/getTestFiles.json';
import { withField } from '@testing/fixtures/mutate';
import putTestFile from '@testing/fixtures/putTestFile.json';
import updateTestFileLimits from '@testing/fixtures/updateTestFileLimits.json';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { API_BASE } from './api-base';
import { ApiClient } from './api-client';
import {
  isStoryEvaluations,
  isTestFile,
  isTestFileLimits,
  isTestFilesPage,
} from './guards';

const BASE = '/api/v1';
const ENDED = getStoryEvaluations.evaluations[0]!;

describe("the test files' guards", () => {
  it('accept every fixture, and an evaluation with the files it used', () => {
    expect(isTestFilesPage(getTestFiles)).toBe(true);
    expect(isTestFile(putTestFile)).toBe(true);
    expect(isTestFileLimits(updateTestFileLimits)).toBe(true);
    expect(isStoryEvaluations(getStoryEvaluations)).toBe(true);
  });

  it('refuse a name with a path, an evaluation without its files and a file from an unknown source', () => {
    expect(isTestFile(withField(putTestFile, 'name', '../x.csv'))).toBe(false);
    const evaluations = (evaluation: unknown) =>
      withField(getStoryEvaluations, 'evaluations', [evaluation]);
    expect(
      isStoryEvaluations(evaluations(withField(ENDED, 'files', undefined)))
    ).toBe(false);
    expect(
      isStoryEvaluations(
        evaluations({
          ...ENDED,
          files: [{ ...ENDED.files[0]!, source: 'jira' }],
        })
      )
    ).toBe(false);
  });

  it.each(['a..csv', 'invoice...pdf', 'rows.csv..'])(
    'reject the unsafe name %s in library files and evaluation copies',
    (name) => {
      const file = withField(putTestFile, 'name', name);
      expect(isTestFile(file)).toBe(false);
      expect(isTestFilesPage(withField(getTestFiles, 'files', [file]))).toBe(
        false
      );
      const evaluation = {
        ...ENDED,
        files: [{ ...ENDED.files[0]!, name }],
      };
      expect(
        isStoryEvaluations(
          withField(getStoryEvaluations, 'evaluations', [evaluation])
        )
      ).toBe(false);
    }
  );

  it('accept safe names containing separated dots, underscores and hyphens', () => {
    expect(
      isTestFile(withField(putTestFile, 'name', 'invoice_2026.v2-final.pdf'))
    ).toBe(true);
  });
});

describe('ApiClient · test files', () => {
  let api: ApiClient;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE, useValue: BASE },
      ],
    });
    api = TestBed.inject(ApiClient);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends a file as its own bytes with its description and the word that it is fictional', async () => {
    const file = new Blob(['id\n1\n']);
    const put = api.putTestFile('rows.csv', 'One row.', true, file);
    const req = http.expectOne(
      (r) =>
        r.method === 'PUT' && r.url === `${BASE}/settings/test-files/rows.csv`
    );
    expect(req.request.body).toBe(file);
    expect(req.request.params.get('description')).toBe('One row.');
    expect(req.request.params.get('fictional')).toBe('true');
    expect(req.request.headers.get('Content-Type')).toBe(
      'application/octet-stream'
    );
    req.flush(putTestFile, { status: 201, statusText: 'Created' });
    expect((await put).ok).toBe(true);
  });

  it('downloads a file only in the type the page listed for it', async () => {
    const read = api.getTestFile({ name: 'rows.csv', mediaType: 'text/csv' });
    http
      .expectOne(`${BASE}/settings/test-files/rows.csv`)
      .flush(new Blob(['<html>']), {
        headers: { 'Content-Type': 'text/html' },
      });
    const result = await read;
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('invalid_response');

    const copy = api.getEvaluationFile('PROJ-123', ENDED.files[0]!);
    http
      .expectOne(
        `${BASE}/stories/PROJ-123/evaluation-files/${ENDED.files[0]!.id}`
      )
      .flush(new Blob(['[]']), {
        headers: { 'Content-Type': 'application/json' },
      });
    expect((await copy).ok).toBe(true);
  });
});

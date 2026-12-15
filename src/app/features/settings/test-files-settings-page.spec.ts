import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_BASE } from '@core/api/api-base';
import {
  bannerHeadings,
  buttonNamed,
  buttonsNamed,
  dialog,
  field,
  problem,
  removeOverlays,
  text,
  type,
} from '@testing/dom';
import { requestViolations } from '@testing/fixtures/contract';
import getTestFiles from '@testing/fixtures/getTestFiles.json';
import listTestFileSettingsEvents from '@testing/fixtures/listTestFileSettingsEvents.json';
import putTestFile from '@testing/fixtures/putTestFile.json';
import updateTestFileLimits from '@testing/fixtures/updateTestFileLimits.json';
import { ToastService } from '@ui/toast/toast';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestFilesSettingsPage } from './test-files-settings-page';

const BASE = '/api/v1';

describe('the Test files section of Team settings', () => {
  let fixture: ComponentFixture<TestFilesSettingsPage>;
  let http: HttpTestingController;
  let root: HTMLElement;

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
      await fixture.whenStable();
    }
  }

  const pageRead = () =>
    http.expectOne({ method: 'GET', url: `${BASE}/settings/test-files` });
  const historyRead = () =>
    http.expectOne(
      (r) => r.method === 'GET' && r.url === `${BASE}/settings/events`
    );

  async function answer(page: object = getTestFiles): Promise<void> {
    pageRead().flush(page);
    historyRead().flush(listTestFileSettingsEvents);
    await settle();
  }

  const toasts = () =>
    TestBed.inject(ToastService)
      .toasts()
      .map((t) => t.text);

  /** Picks `file` in the dialog's file chooser. */
  function pick(file: File): void {
    const input = dialog().querySelector<HTMLInputElement>('input[type=file]');
    if (input === null) throw new Error('no file input');
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [file],
    });
    input.dispatchEvent(new Event('change'));
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: API_BASE, useValue: BASE },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TestFilesSettingsPage);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await settle();
  });

  afterEach(() => {
    removeOverlays();
    http.verify();
  });

  it('lists the library with each file, its size and who changed it, the limits and its own history', async () => {
    const history = historyRead();
    expect(history.request.params.get('section')).toBe('test_files');
    pageRead().flush(getTestFiles);
    history.flush(listTestFileSettingsEvents);
    await settle();
    const rows = [...root.querySelectorAll('tbody tr')].map((r) => text(r));
    expect(rows[0]).toContain('invoice-3-lines.pdf');
    expect(rows[0]).toContain('A supplier invoice with 3 lines');
    expect(rows[0]).toContain('84 KiB');
    expect(rows[0]).toContain('Alex Example');
    expect(rows[1]).toContain('customers-50.csv');
    expect(rows[1]).toContain('6 KiB');
    expect(rows[1]).toContain('sam');
    expect(text(root)).toContain('2 of 200 files · 90 KiB of 200 MiB');
    const meter = root.querySelector('[role="meter"]');
    expect(meter?.getAttribute('aria-label')).toBe('Library size used');
    expect(meter?.getAttribute('aria-valuetext')).toBe('90 KiB of 200 MiB');
    const limit = (term: string) =>
      text(
        [...root.querySelectorAll('dt')].find((d) => text(d) === term)
          ?.nextElementSibling
      );
    expect(limit('Per file')).toBe('10 MiB');
    expect(limit('Library')).toBe('200 MiB and 200 files');
    expect(text(root)).toContain('CSV, JSON, XML, TXT, PDF');
    expect(
      [...root.querySelectorAll('[aria-label="Changes to Test files"] li')].map(
        (li) => text(li.querySelector('.history__text span'))
      )
    ).toEqual([
      'Replaced test file invoice-3-lines.pdf (84 KiB)',
      'Added test file customers-50.csv (6 KiB)',
    ]);
    expect(buttonsNamed(root, 'Edit limits')).toHaveLength(1);
    expect(bannerHeadings(root)).toEqual([]);
  });

  it('lets a member add and replace files but not change the limits', async () => {
    await answer({ ...getTestFiles, canEditLimits: false });
    expect(buttonsNamed(root, 'Edit limits')).toEqual([]);
    expect(buttonsNamed(root, 'Add test file')).toHaveLength(1);
    expect(buttonsNamed(root, 'Replace customers-50.csv')).toHaveLength(1);
  });

  it('says what an evaluation does without files when the library is empty', async () => {
    await answer({ ...getTestFiles, files: [], usedBytes: 0 });
    expect(text(root)).toContain('No test file yet');
    expect(text(root)).toContain('write a small CSV, JSON, XML or TXT file');
  });

  it('adds a file named after the one picked, only with the word that its data is fictional', async () => {
    await answer();
    buttonNamed(root, 'Add test file').click();
    await settle();
    pick(new File(['id;date\n1;31/02\n'], 'Orders invalid dates.csv'));
    await settle();
    const name = field(dialog(), 'Name');
    expect(name.value).toBe('Orders-invalid-dates.csv');
    type(name, 'orders-invalid-dates.csv');
    type(
      field<HTMLTextAreaElement>(dialog(), 'Description'),
      ' 12 orders, 3 with impossible dates. '
    );
    await settle();
    expect(buttonNamed(dialog(), 'Add file').disabled).toBe(true);
    dialog().querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    await settle();
    buttonNamed(dialog(), 'Add file').click();
    await settle();
    const put = http.expectOne(
      (r) =>
        r.method === 'PUT' &&
        r.url === `${BASE}/settings/test-files/orders-invalid-dates.csv`
    );
    expect(put.request.params.get('description')).toBe(
      '12 orders, 3 with impossible dates.'
    );
    expect(put.request.params.get('fictional')).toBe('true');
    expect(put.request.headers.get('Content-Type')).toBe(
      'application/octet-stream'
    );
    expect(put.request.body).toBeInstanceOf(Blob);
    put.flush(putTestFile, { status: 201, statusText: 'Created' });
    await settle();
    await answer();
    expect(toasts()).toContain('orders-invalid-dates.csv added.');
  });

  it('refuses a name the library does not take and a file over the size per file before sending', async () => {
    await answer({
      ...getTestFiles,
      limits: { ...getTestFiles.limits, fileBytes: 4 },
    });
    buttonNamed(root, 'Add test file').click();
    await settle();
    pick(new File(['too big'], 'notes.md'));
    await settle();
    expect(text(dialog())).toContain(
      'The file has 7 B; the library takes up to 4 B per file.'
    );
    expect(text(dialog())).toContain(
      'End the name in one of the types the library takes'
    );
    dialog().querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    await settle();
    expect(buttonNamed(dialog(), 'Add file').disabled).toBe(true);
  });

  it('regenerates an untouched name on each pick, including a change of file type', async () => {
    await answer();
    buttonNamed(root, 'Add test file').click();
    await settle();
    pick(new File(['id\n1\n'], 'rows.csv'));
    await settle();
    expect(field(dialog(), 'Name').value).toBe('rows.csv');
    pick(new File(['%PDF-1.7'], 'invoice.pdf'));
    await settle();
    expect(field(dialog(), 'Name').value).toBe('invoice.pdf');
    type(
      field<HTMLTextAreaElement>(dialog(), 'Description'),
      'A fictional invoice'
    );
    dialog().querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    await settle();
    expect(buttonNamed(dialog(), 'Add file').disabled).toBe(false);
  });

  it('keeps a name edited by the user when another file is picked', async () => {
    await answer();
    buttonNamed(root, 'Add test file').click();
    await settle();
    pick(new File(['id\n1\n'], 'rows.csv'));
    await settle();
    type(field(dialog(), 'Name'), 'custom.csv');
    pick(new File(['id\n2\n'], 'other.csv'));
    await settle();
    expect(field(dialog(), 'Name').value).toBe('custom.csv');
  });

  it('says what is still missing while Add file cannot send', async () => {
    await answer();
    buttonNamed(root, 'Add test file').click();
    await settle();
    expect(text(dialog())).toContain(
      'To send it, choose a file, say what it holds and confirm its data is fictional or anonymised.'
    );
    pick(new File(['id\n1\n'], 'rows.csv'));
    type(field<HTMLTextAreaElement>(dialog(), 'Description'), 'Two rows.');
    await settle();
    expect(text(dialog())).toContain(
      'To send it, confirm its data is fictional or anonymised.'
    );
  });

  it('refuses a file of another type than the name it replaces, before sending', async () => {
    await answer();
    buttonNamed(root, 'Replace customers-50.csv').click();
    await settle();
    pick(new File(['%PDF-1.7'], 'customers.pdf'));
    dialog().querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    await settle();
    expect(text(dialog())).toContain(
      'customers-50.csv is a .csv file: pick a .csv file'
    );
    expect(buttonNamed(dialog(), 'Replace file').disabled).toBe(true);
  });

  it('says that adding under a name the library has replaces it', async () => {
    await answer();
    buttonNamed(root, 'Add test file').click();
    await settle();
    pick(new File(['id\n1\n'], 'Customers-50.CSV'));
    await settle();
    expect(text(dialog())).toContain(
      'The library has customers-50.csv: adding replaces it, and it takes the name Customers-50.CSV.'
    );
    expect(buttonsNamed(dialog(), 'Replace file')).toHaveLength(1);
    expect(field<HTMLTextAreaElement>(dialog(), 'Description').value).toBe(
      '50 made-up customers, header row, comma-separated, UTF-8.'
    );
  });

  it('replaces a file under its own name and keeps its description to edit', async () => {
    await answer();
    buttonNamed(root, 'Replace customers-50.csv').click();
    await settle();
    expect(text(dialog().querySelector('h2'))).toContain(
      'Replace customers-50.csv'
    );
    expect(field<HTMLTextAreaElement>(dialog(), 'Description').value).toBe(
      '50 made-up customers, header row, comma-separated, UTF-8.'
    );
    pick(new File(['id\n1\n'], 'whatever.csv'));
    dialog().querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    await settle();
    buttonNamed(dialog(), 'Replace file').click();
    await settle();
    http
      .expectOne(
        (r) =>
          r.method === 'PUT' &&
          r.url === `${BASE}/settings/test-files/customers-50.csv`
      )
      .flush(putTestFile, { status: 200, statusText: 'OK' });
    await settle();
    await answer();
    expect(toasts()).toContain('customers-50.csv replaced.');
  });

  it('removes a file after a second click, and shows why when Ahoy refuses', async () => {
    await answer();
    buttonNamed(root, 'Remove customers-50.csv').click();
    await settle();
    expect(document.activeElement).toBe(
      buttonNamed(root, 'Remove customers-50.csv')
    );
    buttonNamed(root, 'Keep').click();
    await settle();
    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      'Remove customers-50.csv'
    );
    buttonNamed(root, 'Remove customers-50.csv').click();
    await settle();
    buttonNamed(root, 'Remove customers-50.csv').click();
    await settle();
    http
      .expectOne({
        method: 'DELETE',
        url: `${BASE}/settings/test-files/customers-50.csv`,
      })
      .flush(problem('not_found'), {
        status: 404,
        statusText: 'Not Found',
        headers: { 'content-type': 'application/problem+json' },
      });
    await settle();
    await answer();
    expect(bannerHeadings(root)).toContain('That is no longer there');
  });

  it('sets the limits in whole MiB with the version read', async () => {
    await answer();
    buttonNamed(root, 'Edit limits').click();
    await settle();
    const file = field(dialog(), 'Size per file');
    expect(file.value).toBe('10');
    type(file, '60');
    await settle();
    expect(text(dialog())).toContain('Type a whole number of MiB, 1 to 50.');
    type(file, '20');
    type(field(dialog(), 'Size of the library'), '500');
    await settle();
    buttonNamed(dialog(), 'Save').click();
    await settle();
    const put = http.expectOne({
      method: 'PUT',
      url: `${BASE}/settings/test-file-limits`,
    });
    expect(put.request.body).toEqual({
      fileBytes: 20 * 1024 * 1024,
      libraryBytes: 500 * 1024 * 1024,
      version: 0,
    });
    expect(requestViolations('updateTestFileLimits', put.request.body)).toEqual(
      []
    );
    put.flush(updateTestFileLimits);
    await settle();
    await answer();
    expect(toasts()).toContain('Test file limits saved.');
  });

  it('keeps a limit that is not whole MiB when its field is left as it was', async () => {
    await answer({
      ...getTestFiles,
      limits: { ...getTestFiles.limits, fileBytes: 1_500_000 },
    });
    buttonNamed(root, 'Edit limits').click();
    await settle();
    expect(field(dialog(), 'Size per file').value).toBe('1');
    type(field(dialog(), 'Size of the library'), '300');
    await settle();
    buttonNamed(dialog(), 'Save').click();
    await settle();
    const put = http.expectOne({
      method: 'PUT',
      url: `${BASE}/settings/test-file-limits`,
    });
    expect(put.request.body).toEqual({
      fileBytes: 1_500_000,
      libraryBytes: 300 * 1024 * 1024,
      version: 0,
    });
    put.flush(updateTestFileLimits);
    await settle();
    await answer();
  });

  it('parses explicitly edited limits even when their text equals the rounded original display', async () => {
    await answer({
      ...getTestFiles,
      limits: {
        ...getTestFiles.limits,
        fileBytes: 1_500_000,
        libraryBytes: 3_500_000,
      },
    });
    buttonNamed(root, 'Edit limits').click();
    await settle();
    const file = field(dialog(), 'Size per file');
    const library = field(dialog(), 'Size of the library');
    type(file, file.value);
    type(library, library.value);
    await settle();
    buttonNamed(dialog(), 'Save').click();
    await settle();
    const put = http.expectOne({
      method: 'PUT',
      url: `${BASE}/settings/test-file-limits`,
    });
    expect(put.request.body).toEqual({
      fileBytes: 1024 * 1024,
      libraryBytes: 3 * 1024 * 1024,
      version: 0,
    });
    put.flush(updateTestFileLimits);
    await settle();
    await answer();
  });
});

import { TestBed } from '@angular/core/testing';
import { PlanCode } from './plan-code';

const SAMPLE = [
  'walk hierarchy BFS (each part queried once):',
  "  fetch Docs (DokfId='ST')",
  '  for each doc:',
  '    if non-empty: stop',
  'if root missing: fail (DOCUMENT_NOT_FOUND)',
  'merge recursively:',
  '  emit <position num="ST<n>">',
].join('\n');

function render(source: string, language: string | null = null): HTMLElement {
  const fixture = TestBed.createComponent(PlanCode);
  fixture.componentRef.setInput('source', source);
  if (language !== null) fixture.componentRef.setInput('language', language);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('PlanCode', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('shows the header label, line count, numbered lines, indent guides and semantic tokens', () => {
    const root = render(SAMPLE);
    expect(root.querySelector('.plan-code__label')?.textContent?.trim()).toBe(
      'Pseudocode'
    );
    expect(root.querySelector('.plan-code__count')?.textContent?.trim()).toBe(
      '7 lines'
    );

    const lines = [...root.querySelectorAll('.plan-code__line')];
    expect(lines).toHaveLength(7);
    expect(
      lines.map((line) => line.querySelectorAll('.plan-code__guide').length)
    ).toEqual([0, 1, 1, 2, 0, 0, 1]);
    expect(
      lines
        .filter((line) => line.classList.contains('plan-code__line--break'))
        .map((line) =>
          line.querySelector('.plan-code__ln')?.textContent?.trim()
        )
    ).toEqual(['5', '6']);
    expect(
      lines
        .filter((line) => line.querySelector('.plan-code__text--head') !== null)
        .map((line) =>
          line.querySelector('.plan-code__ln')?.textContent?.trim()
        )
    ).toEqual(['1', '6']);

    expect(
      [...root.querySelectorAll('.plan-code__tok--keyword')].map(
        (el) => el.textContent
      )
    ).toEqual(['for each', 'if', 'stop', 'if', 'emit']);
    expect(root.querySelector('.plan-code__tok--danger')?.textContent).toBe(
      'fail'
    );
    expect(root.querySelector('.plan-code__tok--constant')?.textContent).toBe(
      'DOCUMENT_NOT_FOUND'
    );
    expect(root.querySelector('.plan-code__tok--string')?.textContent).toBe(
      "'ST'"
    );
    expect(root.querySelector('.plan-code__tok--tag')?.textContent).toBe(
      '<position num="ST<n>">'
    );
    expect(root.querySelector('.plan-code__tok--note')?.textContent).toBe(
      '(each part queried once)'
    );
  });

  it('preserves leading indentation and trailing spaces in rendered line text so manual selection copies code intact', () => {
    const snippet = 'if ready:\n  if valid: \n    emit result\n\n  stop';
    const root = render(snippet);
    const renderedLines = [...root.querySelectorAll('.plan-code__text')].map(
      (el) => el.textContent ?? ''
    );
    expect(renderedLines).toEqual([
      'if ready:',
      '  if valid: ',
      '    emit result',
      '\n',
      '  stop',
    ]);
  });

  it('displays a specific fence language in the header', () => {
    const root = render('select 1', 'sql');
    expect(root.querySelector('.plan-code__label')?.textContent?.trim()).toBe(
      'sql'
    );
    expect(root.querySelector('.plan-code__count')?.textContent?.trim()).toBe(
      '1 line'
    );
  });

  it('copies the raw source text to the clipboard and announces it', async () => {
    const written: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (value: string) => {
          written.push(value);
          return Promise.resolve();
        },
      },
    });
    const fixture = TestBed.createComponent(PlanCode);
    fixture.componentRef.setInput('source', SAMPLE);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    const button = root.querySelector<HTMLButtonElement>('.plan-code__copy')!;
    button.click();
    await Promise.resolve();
    fixture.detectChanges();

    expect(written).toEqual([SAMPLE]);
    expect(button.textContent?.trim()).toBe('Copied');
    expect(
      root.querySelector('.ah-sr[role="status"]')?.textContent?.trim()
    ).toBe('Copied to clipboard.');
  });

  it('shows an inline status message when clipboard access is refused', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: () => Promise.reject(new Error('denied')),
      },
    });
    const fixture = TestBed.createComponent(PlanCode);
    fixture.componentRef.setInput('source', SAMPLE);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    root.querySelector<HTMLButtonElement>('.plan-code__copy')!.click();
    await Promise.resolve();
    fixture.detectChanges();

    expect(root.querySelector('.plan-code__error')?.textContent?.trim()).toBe(
      "Couldn't copy — select text to copy"
    );
  });
});

import {
  parsePseudocode,
  pseudocodeLabel,
  tokenizePseudocodeLine,
} from './plan-pseudocode';

describe('plan pseudocode parser', () => {
  it('computes indentation depth, stage breaks and block headers for nested pseudocode', () => {
    const sample = [
      'walk tree BFS from root (each node visited once):',
      "  fetch Docs (kind='ST', order=ver)",
      '  for each doc with max version:',
      '    fetch Children (id=<docId>)',
      '    if non-empty: enqueue unseen, stop',
      'fetch payloads BFS:',
      '  for each payload: enqueue refs',
      'if root missing both: fail (NOT_FOUND / DOWNLOAD_FAILED)',
      'if root missing payload: synthesize <header id=root>',
      'merge recursively from root (tracking ancestor path):',
      "  keep parent's <position> elements as-is",
      '  emit <position num="ST<n>" name=(child else fallback)>',
    ].join('\n');

    const parsed = parsePseudocode(sample);
    expect(parsed.lineCount).toBe(12);
    expect(parsed.lines.map((l) => l.depth)).toEqual([
      0, 1, 1, 2, 2, 0, 1, 0, 0, 0, 1, 1,
    ]);
    expect(
      parsed.lines.filter((l) => l.opensBlock).map((l) => l.number)
    ).toEqual([1, 6, 10]);
    expect(
      parsed.lines.filter((l) => l.sectionBreak).map((l) => l.number)
    ).toEqual([6, 8, 10]);
  });

  it('highlights keywords, failure verbs, tags, strings, constants, notes and comments', () => {
    expect(
      tokenizePseudocodeLine(
        'if root missing: fail (DOCUMENT_NOT_FOUND / BOM_FAILED) # abort'
      )
    ).toEqual([
      { kind: 'keyword', text: 'if' },
      { kind: 'plain', text: ' root missing: ' },
      { kind: 'danger', text: 'fail' },
      { kind: 'plain', text: ' (' },
      { kind: 'constant', text: 'DOCUMENT_NOT_FOUND' },
      { kind: 'plain', text: ' / ' },
      { kind: 'constant', text: 'BOM_FAILED' },
      { kind: 'plain', text: ')' },
      { kind: 'comment', text: ' # abort' },
    ]);

    expect(
      tokenizePseudocodeLine(
        "walk tree (each part queried once): fetch (kind='ST', id=<docId>)"
      )
    ).toEqual([
      { kind: 'plain', text: 'walk tree ' },
      { kind: 'note', text: '(each part queried once)' },
      { kind: 'plain', text: ': fetch (kind=' },
      { kind: 'string', text: "'ST'" },
      { kind: 'plain', text: ', id=' },
      { kind: 'tag', text: '<docId>' },
      { kind: 'plain', text: ')' },
    ]);
  });

  it('does not mistake English apostrophes or comparisons for strings or XML tags', () => {
    expect(
      tokenizePseudocodeLine("keep parent's <position> if a < b && c > d")
    ).toEqual([
      { kind: 'plain', text: "keep parent's " },
      { kind: 'tag', text: '<position>' },
      { kind: 'plain', text: ' ' },
      { kind: 'keyword', text: 'if' },
      { kind: 'plain', text: ' a < b && c > d' },
    ]);
  });

  it('keeps nested angle brackets inside an XML tag intact', () => {
    expect(
      tokenizePseudocodeLine(
        'emit <position num="ST<n>" name=(child else fallback)>'
      )
    ).toEqual([
      { kind: 'keyword', text: 'emit' },
      { kind: 'plain', text: ' ' },
      {
        kind: 'tag',
        text: '<position num="ST<n>" name=(child else fallback)>',
      },
    ]);
  });

  it('does not treat // inside a quoted URL as a comment', () => {
    expect(
      tokenizePseudocodeLine('fetch "https://example.com/api" // real note')
    ).toEqual([
      { kind: 'plain', text: 'fetch ' },
      { kind: 'string', text: '"https://example.com/api"' },
      { kind: 'comment', text: ' // real note' },
    ]);
  });

  it('trims leading/trailing blank lines, dedents shared indentation, and avoids dividers before closing braces', () => {
    const parsed = parsePseudocode('\n    fn a() {\n        return 1\n    }\n');
    expect(parsed.lineCount).toBe(3);
    expect(
      parsed.lines.map((l) => [l.number, l.depth, l.sectionBreak])
    ).toEqual([
      [1, 0, false],
      [2, 1, false],
      [3, 0, false],
    ]);
  });

  it('preserves distinct depths and copyable indentation for one-space nesting', () => {
    const parsed = parsePseudocode('if ready:\n if valid:\n  emit result');
    expect(parsed.lines.map((l) => l.depth)).toEqual([0, 1, 2]);
    expect(parsed.lines.map((l) => l.indent)).toEqual(['', ' ', '  ']);
  });

  it('matches uppercase multiword keywords mid-line without misclassifying UPPER_SNAKE constants', () => {
    expect(
      tokenizePseudocodeLine('step: FOR EACH item ELSE IF FOR_EACH == ELSE_IF')
    ).toEqual([
      { kind: 'plain', text: 'step: ' },
      { kind: 'keyword', text: 'FOR EACH' },
      { kind: 'plain', text: ' item ' },
      { kind: 'keyword', text: 'ELSE IF' },
      { kind: 'plain', text: ' ' },
      { kind: 'constant', text: 'FOR_EACH' },
      { kind: 'plain', text: ' == ' },
      { kind: 'constant', text: 'ELSE_IF' },
    ]);

    expect(tokenizePseudocodeLine('step: For Each item')).toEqual([
      { kind: 'plain', text: 'step: For Each item' },
    ]);
  });

  it('recognizes inline comments after an unspaced comparison without mistaking it for an open tag', () => {
    expect(tokenizePseudocodeLine('if x<limit: stop // abort')).toEqual([
      { kind: 'keyword', text: 'if' },
      { kind: 'plain', text: ' x<limit: ' },
      { kind: 'keyword', text: 'stop' },
      { kind: 'comment', text: ' // abort' },
    ]);
  });

  it('preserves trailing whitespace on tokenized lines while keeping structural checks trimmed', () => {
    const parsed = parsePseudocode('const s = `hello \n  world  `;\n');
    expect(parsed.lines.map((l) => l.tokens)).toEqual([
      [{ kind: 'plain', text: 'const s = `hello ' }],
      [{ kind: 'plain', text: 'world  `;' }],
    ]);
    expect(parsed.lines.map((l) => l.indent)).toEqual(['', '  ']);
  });

  it('returns plain label "Pseudocode" for generic fences and preserves specific language hints', () => {
    expect(pseudocodeLabel(null)).toBe('Pseudocode');
    expect(pseudocodeLabel('')).toBe('Pseudocode');
    expect(pseudocodeLabel('text')).toBe('Pseudocode');
    expect(pseudocodeLabel('pseudo')).toBe('Pseudocode');
    expect(pseudocodeLabel('sql')).toBe('sql');
    expect(pseudocodeLabel('typescript')).toBe('typescript');
  });
});

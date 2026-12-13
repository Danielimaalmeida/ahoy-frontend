import { describe, expect, it } from 'vitest';
import {
  bytesLabel,
  describeTestFileEvent,
  fileKind,
  fileProblem,
  libraryPercent,
  MIB,
  mibOf,
  mibText,
  nameProblem,
  suggestedName,
  testFilesStateLabel,
  typeProblem,
} from './test-files';

const TYPES = ['csv', 'json', 'pdf'];

describe('test files in words', () => {
  it('says a size in B, KiB or MiB, never rounding up', () => {
    expect(bytesLabel(12)).toBe('12 B');
    expect(bytesLabel(1024)).toBe('1 KiB');
    expect(bytesLabel(1535)).toBe('1.4 KiB');
    expect(bytesLabel(86016)).toBe('84 KiB');
    expect(bytesLabel(MIB * 4 + MIB / 2)).toBe('4.5 MiB');
    expect(bytesLabel(MIB * 10 - 1)).toBe('9.9 MiB');
    expect(bytesLabel(200 * MIB)).toBe('200 MiB');
  });

  it('names a file by its extension and the library by how many files it has', () => {
    expect(fileKind('invoice.pdf')).toBe('PDF');
    expect(fileKind('noext')).toBe('FILE');
    expect(testFilesStateLabel(0)).toEqual({ label: 'None', off: true });
    expect(testFilesStateLabel(1)).toEqual({ label: '1 file', off: false });
    expect(testFilesStateLabel(3)).toEqual({ label: '3 files', off: false });
    expect(libraryPercent(50, 200)).toBe(25);
    expect(libraryPercent(500, 200)).toBe(100);
  });

  it('suggests a name the library takes from what the computer calls the file', () => {
    expect(suggestedName('Faturas março 2026.csv')).toBe(
      'Faturas-marco-2026.csv'
    );
    expect(suggestedName('.hidden.json')).toBe('hidden.json');
    expect(suggestedName('###')).toBeUndefined();
  });

  it('refuses a name with other characters, a path or a type the library does not take', () => {
    expect(nameProblem('rows.csv', TYPES)).toBeNull();
    expect(nameProblem('', TYPES)).toBe('Give the file a name.');
    expect(nameProblem('../rows.csv', TYPES)).toMatch(/letters, digits/);
    expect(nameProblem('a..csv', TYPES)).toMatch(/letters, digits/);
    expect(nameProblem('run.sh', TYPES)).toBe(
      'End the name in one of the types the library takes: .csv, .json, .pdf.'
    );
  });

  it('refuses an empty file or one over the size per file', () => {
    expect(fileProblem(0, 10)).toBe('The file is empty.');
    expect(fileProblem(11, 10)).toBe(
      'The file has 11 B; the library takes up to 10 B per file.'
    );
    expect(fileProblem(10, 10)).toBeNull();
  });

  it('refuses a picked file of another type than the name it goes under, JPEG and JPG alike', () => {
    expect(typeProblem('Rows.CSV', 'rows.csv')).toBeNull();
    expect(typeProblem('photo.jpeg', 'logo.jpg')).toBeNull();
    expect(typeProblem('scan.pdf', 'rows.csv')).toBe(
      'rows.csv is a .csv file: pick a .csv file, or add yours under a name of its own type.'
    );
  });

  it('reads a limit typed in whole MiB, and shows one in whole MiB', () => {
    expect(mibOf(' 20 ', 1, 50)).toEqual({ bytes: 20 * MIB });
    expect(mibOf('2.5', 1, 50)).toEqual({
      problem: 'Type a whole number of MiB, 1 to 50.',
    });
    expect(mibOf('51', 1, 50)).toHaveProperty('problem');
    expect(mibOf('0', 1, 50)).toHaveProperty('problem');
    expect(mibText(10 * MIB)).toBe('10');
    expect(mibText(100)).toBe('1');
  });

  it('says what each change to the library did', () => {
    expect(
      describeTestFileEvent('test_file.added', {
        name: 'a.csv',
        sizeBytes: 2048,
      })
    ).toBe('Added test file a.csv (2 KiB)');
    expect(describeTestFileEvent('test_file.replaced', { name: 'a.csv' })).toBe(
      'Replaced test file a.csv'
    );
    expect(describeTestFileEvent('test_file.removed', { name: 'a.csv' })).toBe(
      'Removed test file a.csv'
    );
    expect(
      describeTestFileEvent('test_file_settings.updated', {
        fileBytes: 20 * MIB,
        libraryBytes: 500 * MIB,
      })
    ).toBe('Set the limits: 20 MiB per file, 500 MiB for the library');
    expect(describeTestFileEvent('environment.created', {})).toBeNull();
  });
});

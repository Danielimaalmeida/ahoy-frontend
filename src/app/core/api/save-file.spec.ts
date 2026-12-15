import { afterEach, expect, it, vi } from 'vitest';
import { saveBlob } from './save-file';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('keeps a download URL available for a minute, then releases it once', () => {
  vi.useFakeTimers();
  const create = vi.fn(() => 'blob:large-download');
  const revoke = vi.fn();
  vi.stubGlobal(
    'URL',
    class extends URL {
      static override createObjectURL = create;
      static override revokeObjectURL = revoke;
    }
  );
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.isConnected).toBe(true);
      expect(this.download).toBe('invoice.pdf');
      expect(this.href).toBe('blob:large-download');
    });
  const blob = new Blob(['%PDF-1.7']);

  saveBlob(document, blob, 'invoice.pdf');

  expect(create).toHaveBeenCalledWith(blob);
  expect(click).toHaveBeenCalledOnce();
  expect(document.querySelector('a[download="invoice.pdf"]')).toBeNull();
  vi.advanceTimersByTime(1000);
  expect(revoke).not.toHaveBeenCalled();
  vi.advanceTimersByTime(58_999);
  expect(revoke).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:large-download');
  vi.advanceTimersByTime(60_000);
  expect(revoke).toHaveBeenCalledOnce();
});

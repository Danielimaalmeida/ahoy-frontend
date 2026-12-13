/** Hands bytes to the browser as a download named `filename`. */
export function saveBlob(
  document: Document,
  blob: Blob,
  filename: string
): void {
  const view = document.defaultView;
  if (view === null) return;
  const url = view.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  // Some browsers start the download after the click returns: let go of the bytes only once they have them.
  const revoke = view.URL.revokeObjectURL.bind(view.URL);
  view.setTimeout(() => revoke(url), 1000);
}

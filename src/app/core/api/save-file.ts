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
  // Large downloads can start well after the click returns; keep the URL available for a minute.
  const revoke = view.URL.revokeObjectURL.bind(view.URL);
  view.setTimeout(() => revoke(url), 60_000);
}

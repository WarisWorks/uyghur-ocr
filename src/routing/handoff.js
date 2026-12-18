/**
 * Hand files from one page to another during in-app navigation: an image
 * pasted on the landing page is parked here, then the OCR page takes it when
 * it mounts. In memory only; nothing is stored or sent anywhere.
 */
let pending = [];

export function setPendingFiles(files) {
  pending = Array.from(files ?? []);
}

/** Take the parked files (once: they are cleared). */
export function takePendingFiles() {
  const files = pending;
  pending = [];
  return files;
}

/** The first image file in a paste event's clipboard data, or null. */
export function imageFromPaste(event) {
  for (const item of event.clipboardData?.items ?? []) {
    if (item.type.startsWith('image/')) return item.getAsFile();
  }
  return null;
}

/**
 * Small byte helpers shared by the export writers. Environment-independent so
 * the writers run under Vitest as well as in the browser.
 */

const encoder = new TextEncoder();

/** @param {string} text @returns {Uint8Array} */
export function utf8(text) {
  return encoder.encode(text);
}

/** Latin-1 bytes for PDF syntax, which is ASCII by construction. */
export function ascii(text) {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
  return out;
}

/** @param {Uint8Array[]} chunks @returns {Uint8Array} */
export function concat(chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/**
 * Decode a data URL (or bare base64) to bytes.
 * @param {string} dataUrl
 * @returns {{bytes: Uint8Array, mime: string}}
 */
export function dataUrlToBytes(dataUrl) {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl);
  const mime = match?.[1] ?? 'application/octet-stream';
  const payload = match ? match[3] : dataUrl;
  const isBase64 = match ? Boolean(match[2]) : true;

  if (!isBase64) return { bytes: utf8(decodeURIComponent(payload)), mime };

  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { bytes, mime };
}

/**
 * Trigger a browser download of bytes or text.
 * @param {BlobPart} data
 * @param {string} filename
 * @param {string} type
 */
export function downloadBlob(data, filename, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoke on the next tick: Safari cancels the download if the URL goes first.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Every page's text in one file, each under a marker line, so a page can be
 * found in the file: a blank line alone is also a paragraph break. Pages that
 * gave no text keep their marker, so the numbering matches the source.
 *
 * @param {string[]} texts  one per page, in order
 * @returns {string}
 */
export function joinPagesForText(texts) {
  return `${texts.map((t, i) => `--- بەت ${i + 1} / Page ${i + 1} ---\n${(t ?? '').trim()}`).join('\n\n')}\n`;
}

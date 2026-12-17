/**
 * Web Share Target endpoint (see public/manifest.json).
 *
 * The service worker answers this POST on the device and keeps the shared
 * files there. This function only runs when no worker is active yet (first
 * visit, or a browser without one): it stores nothing and sends the user to
 * the OCR page, where they can pick the file again.
 */
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.statusCode = req.method === 'POST' ? 303 : 302;
  res.setHeader('Location', req.method === 'POST' ? '/ocr?shared=0' : '/ocr');
  res.end();
}

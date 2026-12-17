import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import handler from '../../../api/share-target.js';
import { consumeShareParam, responsesToFiles, takeSharedFiles, SHARE_CACHE } from '../share';

/** Minimal in-memory Cache Storage. */
function fakeCaches(entries) {
  const store = new Map(entries.map(([url, res]) => [url, res]));
  const cache = {
    keys: async () => [...store.keys()].map((url) => new Request(url)),
    match: async (req) => store.get(typeof req === 'string' ? req : req.url),
    delete: async (req) => store.delete(typeof req === 'string' ? req : req.url),
  };
  return { store, open: async (name) => (name === SHARE_CACHE ? cache : null) };
}

const parked = (name, type, body) => new Response(body, {
  headers: { 'Content-Type': type, 'X-File-Name': encodeURIComponent(name) },
});

describe('shared files', () => {
  it('restores files in share order and empties the cache', async () => {
    const caches = fakeCaches([
      ['http://x/__shared/10', parked('c.png', 'image/png', 'ccc')],
      ['http://x/__shared/2', parked('بەت.pdf', 'application/pdf', '%PDF')],
      ['http://x/__shared/0', parked('a.png', 'image/png', 'a')],
    ]);
    const files = await takeSharedFiles(caches);
    expect(files.map((f) => [f.name, f.type, f.size])).toEqual([
      ['a.png', 'image/png', 1],
      ['بەت.pdf', 'application/pdf', 4],
      ['c.png', 'image/png', 3],
    ]);
    expect(caches.store.size).toBe(0);
  });

  it('falls back to a generic name for a malformed header', async () => {
    const [file] = await responsesToFiles([new Response('x', { headers: { 'X-File-Name': '%E0%A4%A' } })]);
    expect(file.name).toBe('shared-1');
  });

  it('removes ?shared from the address bar only when present', () => {
    const calls = [];
    const history = { state: null, replaceState: (...args) => calls.push(args[2]) };
    expect(consumeShareParam({ href: 'https://a.b/?shared=2#top' }, history)).toBe(true);
    expect(consumeShareParam({ href: 'https://a.b/?x=1' }, history)).toBe(false);
    expect(calls).toEqual(['/#top']);
  });
});

describe('share target wiring', () => {
  it('manifest, service worker and fallback function agree', () => {
    const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8'));
    expect(manifest.share_target).toMatchObject({ action: '/api/share-target', method: 'POST', enctype: 'multipart/form-data' });
    const sw = readFileSync('public/sw.js', 'utf8');
    expect(sw).toContain("url.pathname === '/api/share-target'");
    expect(sw).toContain(`'${SHARE_CACHE}'`);
    expect(sw).toMatch(/keep = new Set\(\[[^\]]*SHARE_CACHE/);
  });

  it('the fallback function redirects without storing anything', () => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end() { this.ended = true; } };
    handler({ method: 'POST' }, res);
    expect(res.statusCode).toBe(303);
    expect(res.headers.Location).toBe('/ocr?shared=0');
    expect(res.ended).toBe(true);
  });
});

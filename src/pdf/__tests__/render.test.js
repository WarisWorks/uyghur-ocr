import { describe, expect, it } from 'vitest';
import { assetUrls } from '../render';

describe('assetUrls', () => {
  it('points pdf.js at its decoders and fonts under a versioned folder', () => {
    expect(assetUrls('6.3.289', '/')).toEqual({
      wasmUrl: '/pdfjs/6.3.289/wasm/',
      cMapUrl: '/pdfjs/6.3.289/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/pdfjs/6.3.289/standard_fonts/',
      iccUrl: '/pdfjs/6.3.289/iccs/',
    });
    expect(assetUrls('6.3.289', '/app').wasmUrl).toBe('/app/pdfjs/6.3.289/wasm/');
  });
});

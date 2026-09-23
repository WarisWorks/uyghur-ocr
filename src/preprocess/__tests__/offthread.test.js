import { describe, it, expect, afterEach, vi } from 'vitest';
import { rasterFromGray } from '../raster';
import { runPipeline } from '../pipeline';

function page() {
  const width = 40;
  const height = 20;
  const gray = new Array(width * height).fill(255);
  for (let x = 5; x < 35; x++) gray[10 * width + x] = 0;
  return rasterFromGray(width, height, gray);
}

describe('runPipelineOffThread', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('runs on the main thread when workers are unavailable', async () => {
    const { runPipelineOffThread } = await import('../offthread');
    const result = await runPipelineOffThread(page(), { preset: 'document' });
    expect(result.offThread).toBe(false);
    expect(result.image.data).toEqual(runPipeline(page(), { preset: 'document' }).image.data);
  });

  it('uses a worker when one is available, transferring pixels both ways', async () => {
    const posted = [];
    class FakeWorker {
      constructor() { this.onmessage = null; }
      postMessage(message, transfer) {
        posted.push({ message, transfer });
        const raster = { width: message.width, height: message.height, data: new Uint8ClampedArray(message.buffer) };
        const result = runPipeline(raster, message.options);
        const data = new Uint8ClampedArray(result.image.data);
        queueMicrotask(() => this.onmessage({
          data: { id: message.id, ok: true, width: result.image.width, height: result.image.height, buffer: data.buffer, steps: result.steps, stats: result.stats, skewAngle: result.skewAngle, preset: result.preset },
        }));
      }
      terminate() {}
    }
    vi.stubGlobal('Worker', FakeWorker);
    const { runPipelineOffThread } = await import('../offthread');

    const result = await runPipelineOffThread(page(), { preset: 'document' });
    expect(result.offThread).toBe(true);
    expect(posted[0].transfer).toHaveLength(1);
    expect(result.image.data).toEqual(runPipeline(page(), { preset: 'document' }).image.data);
  });

  it('falls back to the main thread when the worker reports an error', async () => {
    class FailingWorker {
      postMessage(message) {
        queueMicrotask(() => this.onmessage({ data: { id: message.id, ok: false, error: 'boom' } }));
      }
      terminate() {}
    }
    vi.stubGlobal('Worker', FailingWorker);
    const { runPipelineOffThread } = await import('../offthread');
    const result = await runPipelineOffThread(page(), { preset: 'document' });
    expect(result.offThread).toBe(false);
    expect(result.steps.length).toBeGreaterThan(0);
  });
});

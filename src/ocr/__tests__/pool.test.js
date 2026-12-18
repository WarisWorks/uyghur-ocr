import { describe, it, expect, vi, beforeEach } from 'vitest';

// A fake Tesseract: each worker takes a moment to "read", and records how
// many reads run at once.
const state = { created: 0, running: 0, peak: 0, failNext: false, terminated: 0 };
vi.mock('tesseract.js', () => ({
  PSM: { AUTO: '3', AUTO_ONLY: '2', SINGLE_COLUMN: '4', SINGLE_BLOCK: '6', SINGLE_LINE: '7', SINGLE_WORD: '8', SPARSE_TEXT: '11' },
  createWorker: vi.fn(async () => {
    state.created += 1;
    return {
      setParameters: async () => {},
      recognize: async () => {
        state.running += 1;
        state.peak = Math.max(state.peak, state.running);
        await new Promise((r) => setTimeout(r, 20));
        state.running -= 1;
        if (state.failNext) { state.failNext = false; throw new Error('out of memory'); }
        return { data: { text: 'ok', confidence: 90, blocks: [] } };
      },
      terminate: async () => { state.terminated += 1; },
    };
  }),
}));

const engine = await import('../engine');

beforeEach(async () => {
  await engine.terminateWorker();
  engine.setWorkerPoolSize(1);
  Object.assign(state, { created: 0, running: 0, peak: 0, failNext: false, terminated: 0 });
});

const read = () => engine.recognize('img', { language: 'eng', mode: 'line', recover: false });

describe('worker pool', () => {
  it('reuses one worker by default, one read at a time', async () => {
    await Promise.all([read(), read(), read()]);
    expect(state.created).toBe(1);
    expect(state.peak).toBe(1);
  });

  it('reads side by side up to the pool size, never more', async () => {
    engine.setWorkerPoolSize(3);
    const results = await Promise.all(Array.from({ length: 7 }, read));
    expect(results.every((r) => r.text === 'ok')).toBe(true);
    expect(state.created).toBe(3);
    expect(state.peak).toBe(3);
  });

  it('replaces a worker whose read failed, and the others carry on', async () => {
    engine.setWorkerPoolSize(2);
    state.failNext = true;
    const outcomes = await Promise.allSettled([read(), read(), read(), read()]);
    expect(outcomes.filter((o) => o.status === 'rejected')).toHaveLength(1);
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(3);
    expect(state.terminated).toBeGreaterThanOrEqual(1);
  });

  it('lets go of extra workers when the pool shrinks', async () => {
    engine.setWorkerPoolSize(3);
    await Promise.all(Array.from({ length: 3 }, read));
    engine.setWorkerPoolSize(1);
    await new Promise((r) => setTimeout(r, 0));
    expect(state.terminated).toBe(2);
    await read();
    expect(state.created).toBe(3);
  });

  it('clamps the size to 1–4', () => {
    engine.setWorkerPoolSize(10);
    expect(engine.getWorkerPoolSize()).toBe(4);
    engine.setWorkerPoolSize(0);
    expect(engine.getWorkerPoolSize()).toBe(1);
  });
});

describe('warmUpWorker', () => {
  it('starts one worker before the others, so the model is fetched once', async () => {
    await engine.warmUpWorker('eng');
    expect(state.created).toBe(1);
    engine.setWorkerPoolSize(3);
    await Promise.all(Array.from({ length: 3 }, read));
    expect(state.created).toBe(3);
  });
});

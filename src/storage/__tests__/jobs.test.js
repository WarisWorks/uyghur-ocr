import { describe, expect, it } from 'vitest';
import { jobSummary, worthSaving, saveJob, listJobs, loadJob, removeJob, MAX_JOBS } from '../jobs';

const page = (fields) => ({ text: '', reviewed: false, ...fields });

describe('saved jobs', () => {
  it('summarises a job for the continue list', () => {
    const s = jobSummary({
      id: 'a', name: 'kitab.pdf', updatedAt: 5, activePage: 2,
      pages: [page({ text: 'x', reviewed: true, thumb: 't' }), page({ text: 'y' }), page({})],
    });
    expect(s).toEqual({ id: 'a', name: 'kitab.pdf', updatedAt: 5, pageCount: 3, readCount: 2, reviewedCount: 1, activePage: 2, thumb: 't' });
  });

  it('saves only documents with work in them', () => {
    expect(worthSaving([page({}), page({ text: '  ' })])).toBe(false);
    expect(worthSaving([page({}), page({ text: 'bir' })])).toBe(true);
    expect(worthSaving([page({ reviewed: true })])).toBe(true);
  });

  // Node has no IndexedDB: these run against the in-memory fallback.
  it('keeps, lists, loads and removes jobs, newest first, up to the limit', async () => {
    for (let i = 0; i < MAX_JOBS + 2; i++) {
      await saveJob({ id: `j${i}`, name: `doc ${i}`, updatedAt: 100 + i, pages: [page({ text: 'x' })] });
    }
    const list = await listJobs();
    expect(list).toHaveLength(MAX_JOBS);
    expect(list[0].id).toBe(`j${MAX_JOBS + 1}`);
    expect((await loadJob('j3')).name).toBe('doc 3');
    await removeJob('j3');
    expect(await loadJob('j3')).toBeNull();
  });

  it('replaces a job saved again under the same id', async () => {
    await saveJob({ id: 'same', name: 'v1', updatedAt: 1000, pages: [] });
    await saveJob({ id: 'same', name: 'v2', updatedAt: 1001, pages: [] });
    expect((await listJobs()).filter((j) => j.id === 'same')).toHaveLength(1);
    expect((await loadJob('same')).name).toBe('v2');
  });
});

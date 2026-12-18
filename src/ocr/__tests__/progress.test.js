import { describe, expect, it } from 'vitest';
import { overallProgress, createProgressTracker, PHASE_RANGES } from '../progress';

describe('overallProgress', () => {
  it('maps a step into its slice of the bar', () => {
    expect(overallProgress('prepare', 0)).toBe(0);
    expect(overallProgress('read', 0)).toBe(PHASE_RANGES.read[0]);
    expect(overallProgress('read', 100)).toBe(PHASE_RANGES.read[1]);
    expect(overallProgress('recover', 100)).toBe(PHASE_RANGES.recover[1]);
  });

  it('clamps nonsense input', () => {
    expect(overallProgress('read', -5)).toBe(PHASE_RANGES.read[0]);
    expect(overallProgress('read', 250)).toBe(PHASE_RANGES.read[1]);
    expect(overallProgress('read', undefined)).toBe(PHASE_RANGES.read[0]);
  });
});

describe('createProgressTracker', () => {
  it('never moves backwards when a later step restarts at 0%', () => {
    const seen = [];
    const tracker = createProgressTracker((value, phase) => seen.push([value, phase]));
    tracker.report('prepare', 100);
    tracker.report('read', 50);
    tracker.report('read', 100);
    tracker.report('recover', 0);   // Tesseract starts again at 0 for skipped lines
    tracker.report('recover', 40);
    tracker.report('load', 10);     // engine restarting for a retry
    const values = seen.map(([value]) => value);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(seen.at(-1)[1]).toBe('load');
    expect(tracker.value).toBe(values.at(-1));
  });
});

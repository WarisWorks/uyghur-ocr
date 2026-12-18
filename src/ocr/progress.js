/**
 * One progress figure for a whole recognition run.
 *
 * Reading a page is several steps, and Tesseract reports 0–100% for each of
 * them separately: the main read, then re-reading lines it skipped, and
 * sometimes reading the original photo again. Shown raw, the bar ran to 100,
 * jumped back to 0 and ran again. Here each step owns a slice of the bar, and
 * the figure only ever moves forward within a run.
 */

/** Each step's slice of the bar, in percent. */
export const PHASE_RANGES = {
  prepare: [0, 8],    // cleaning up and straightening the image
  load: [8, 22],      // starting the engine (first run: downloading the model)
  read: [22, 88],     // the main read
  recover: [88, 97],  // re-reading lines the main read skipped
  retry: [88, 97],    // reading the original photo when the cleaned one gave almost nothing
};

export const PHASES = Object.keys(PHASE_RANGES);

const clamp = (value) => Math.min(100, Math.max(0, Number(value) || 0));

/** Where `percent` of `phase` sits on the overall bar. */
export function overallProgress(phase, percent) {
  const [from, to] = PHASE_RANGES[phase] ?? PHASE_RANGES.read;
  return Math.round(from + ((to - from) * clamp(percent)) / 100);
}

/**
 * A tracker for one run: `report(phase, percent)` calls
 * `onChange(overall, phase)` with an overall figure that never decreases.
 * A step reported out of order (the engine loading again for a retry) keeps
 * the bar where it is, but the label still says what is happening.
 */
export function createProgressTracker(onChange) {
  let best = 0;
  return {
    report(phase, percent = 0) {
      best = Math.max(best, overallProgress(phase, percent));
      onChange?.(best, phase);
    },
    get value() { return best; },
  };
}

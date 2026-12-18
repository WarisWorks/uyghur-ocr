import { useEffect, useState } from 'react';
import { ThinkingOrb } from '@/components/ui/thinking-orbs';
import { T, useT } from '@/i18n/language';

/**
 * What the reader sees while a page is being read: an animated orb, the step
 * in progress (Uyghur first, then English), and one steady percentage with a
 * bar under it. It takes the place of the "Extract text" button for the
 * duration, so there is no dimmed button whose width jumps as the digits
 * change.
 *
 * Uyghur labels: DRAFT, for native-speaker review.
 */
const STAGES = {
  prepare: { orb: 'shaping', ug: 'رەسىم تەييارلىنىۋاتىدۇ', en: 'Preparing the image' },
  load: { orb: 'searching', ug: 'تونۇش قورالى يۈكلىنىۋاتىدۇ', en: 'Loading the recognition engine' },
  read: { orb: 'working', ug: 'تېكىست ئوقۇلىۋاتىدۇ', en: 'Reading the text' },
  recover: { orb: 'solving', ug: 'ئۆتۈپ كەتكەن قۇرلار تەكشۈرۈلۈۋاتىدۇ', en: 'Checking for skipped lines' },
  retry: { orb: 'composing', ug: 'ئەسلى رەسىم قايتا ئوقۇلىۋاتىدۇ', en: 'Reading the original photo' },
};

/** Shown under the label the first time, when the model is downloaded. */
const FIRST_LOAD = {
  ug: 'تۇنجى قېتىمدا تىل مودېلى چۈشۈرۈلىدۇ',
  en: 'The first time, the language model is downloaded',
};

function usePrefersReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches);
  useEffect(() => {
    const media = window.matchMedia?.(query);
    if (!media) return undefined;
    const update = () => setReduced(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return reduced;
}

export default function ProcessingStatus({ phase, progress, batch, darkMode }) {
  const t = useT();
  const stage = STAGES[phase] ?? STAGES.prepare;
  const reducedMotion = usePrefersReducedMotion();
  const percent = Math.round(Math.min(100, Math.max(0, progress ?? 0)));

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="processing-status"
      data-phase={phase ?? 'prepare'}
      className="w-full max-w-xl mx-auto flex flex-col items-stretch gap-3"
    >
      <div
        className={`flex items-center gap-3 rounded-full ps-2 pe-6 py-2 min-h-[74px] border ${
          darkMode
            ? 'bg-[rgba(29,29,29,0.42)] border-[rgba(44,47,54,0.6)] shadow-[inset_0_0_50px_0_rgba(255,255,255,0.012)]'
            : 'bg-white border-slate-200 shadow-sm'
        }`}
      >
        <span className="shrink-0 [&_canvas]:!size-14" aria-hidden="true">
          <ThinkingOrb
            state={stage.orb}
            size={64}
            theme={darkMode ? 'dark' : 'light'}
            paused={reducedMotion}
          />
        </span>

        <span className="min-w-0 flex-1 flex flex-col leading-tight">
          <T v={stage} className={`text-base md:text-lg ${darkMode ? 'text-white/90' : 'text-slate-800'}`} />
          {batch && (
            <span className={`text-xs ${darkMode ? 'text-white/50' : 'text-slate-600'}`}>
              <T v={batch.done != null
                ? {
                  ug: `${batch.total} بەتتىن ${batch.done} سى تامام${batch.active?.length > 1 ? ` · بىراقلا ${batch.active.length} بەت ئوقۇلىۋاتىدۇ` : ''}`,
                  en: `${batch.done} of ${batch.total} pages done${batch.active?.length > 1 ? ` · reading ${batch.active.length} at once` : ''}`,
                }
                : { ug: `${batch.total} بەتنىڭ ${batch.current}-بېتى`, en: `page ${batch.current} of ${batch.total}` }} />
            </span>
          )}
          {phase === 'load' && (
            <T v={FIRST_LOAD} className={`mt-1 text-[11px] leading-snug ${darkMode ? 'text-white/60' : 'text-slate-600'}`} />
          )}
        </span>

        {/* A fixed-width, tabular figure so the pill never changes size. */}
        <span
          dir="ltr"
          className={`shrink-0 w-14 text-end text-lg font-semibold tabular-nums ${darkMode ? 'text-white/80' : 'text-slate-700'}`}
        >
          {percent}%
        </span>
      </div>

      <div
        className={`w-full rounded-full h-1.5 overflow-hidden ${darkMode ? 'bg-white/10' : 'bg-slate-200'}`}
        role="progressbar"
        aria-label={t(stage)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        {/* The page is right to left, so the bar fills from the right. */}
        <div
          className="h-full ms-0 rounded-full bg-gradient-to-l from-indigo-500 to-purple-500 transition-[width] duration-500 ease-out"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

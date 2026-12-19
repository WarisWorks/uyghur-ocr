import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { T, useT } from '../i18n/language';
import { autocorrectCopy as copy, fill } from '../content/ocr';

/**
 * The extracted text of one page, read-only, with the words the Imla check
 * flagged underlined in red. It stands in for the page image in the
 * side-by-side layout, so the misspelled words can be checked against the
 * text as recognised and then, with one switch, against the original file.
 *
 * `focus` is shared with the Imla panel: hovering a word in the panel's list
 * highlights it here and scrolls it into view; clicking a highlighted word here
 * calls `onFocus(word)` so the panel can bring that word's entry into view.
 *
 * Only this container scrolls, never the page, so the panel beside it stays put.
 */
export default function ExtractedTextView({
  text, issues, focus, onFocus, darkMode, emptyLabel = 'No text has been extracted for this page yet.',
  unsure = [], onPickUnsure, corrections = [], onResolveCorrection,
}) {
  const t = useT();
  const containerRef = useRef(null);
  /** The automatic correction whose pop-up is open: {span, top, left, forText}. */
  const [openState, setOpen] = useState(null);
  // A pop-up belongs to the text it was opened on: once the text changes it closes.
  const open = openState?.forText === text ? openState : null;
  const popupRef = useRef(null);

  // Plain runs and marked words, in order: spelling issues, and words the
  // engine was unsure of where they do not overlap a spelling issue.
  const segments = useMemo(() => {
    const overlaps = (a, list) => list.some((b) => a.start < b.end && b.start < a.end);
    const fixes = corrections.filter((span) => !overlaps(span, issues));
    const marks = [
      ...issues.map((issue) => ({ start: issue.start, end: issue.end, issue })),
      ...fixes.map((span) => ({ start: span.start, end: span.end, correction: span })),
      ...unsure
        .filter((span) => !overlaps(span, issues) && !overlaps(span, fixes))
        .map((span) => ({ start: span.start, end: span.end, unsure: span })),
    ].sort((a, b) => a.start - b.start);
    const out = [];
    let at = 0;
    for (const mark of marks) {
      if (mark.start < at) continue;
      if (mark.start > at) out.push({ text: text.slice(at, mark.start) });
      out.push({ text: text.slice(mark.start, mark.end), issue: mark.issue, unsure: mark.unsure, correction: mark.correction });
      at = mark.end;
    }
    if (at < text.length) out.push({ text: text.slice(at) });
    return out;
  }, [text, issues, unsure, corrections]);

  // The pop-up closes on Escape, on a click elsewhere, and when the text changes.
  useEffect(() => {
    if (!open) return undefined;
    popupRef.current?.querySelector('button')?.focus();
    const onKey = (event) => { if (event.key === 'Escape') setOpen(null); };
    const onDown = (event) => { if (!popupRef.current?.contains(event.target) && !event.target.closest?.('[data-correction]')) setOpen(null); };
    // It stands over the page where the word was: a scroll moves the word away.
    const onScroll = (event) => { if (!popupRef.current?.contains(event.target)) setOpen(null); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  // The pop-up is placed on the screen, not in the text box (which would cut
  // it off): under the word, or over it where there is no room below.
  const openCorrection = (span, element) => {
    const mark = element.getBoundingClientRect();
    const below = window.innerHeight - mark.bottom > 300;
    setOpen({
      forText: text,
      span,
      position: {
        ...(below ? { top: mark.bottom + 6 } : { bottom: window.innerHeight - mark.top + 6 }),
        left: Math.max(8, Math.min(mark.left, window.innerWidth - 296)),
      },
    });
  };
  const resolve = (replacement) => {
    const { span } = open;
    setOpen(null);
    onResolveCorrection?.(span, replacement);
  };

  // A word hovered in the list: scroll its first occurrence into view here.
  useEffect(() => {
    if (focus?.from !== 'list') return;
    const container = containerRef.current;
    const mark = container?.querySelector(`[data-word="${CSS.escape(focus.word)}"]`);
    if (!container || !mark) return;
    const box = container.getBoundingClientRect();
    const target = mark.getBoundingClientRect();
    if (target.top < box.top || target.bottom > box.bottom) {
      container.scrollTo({
        top: container.scrollTop + (target.top - box.top) - container.clientHeight / 3,
        behavior: 'smooth',
      });
    }
  }, [focus]);

  const markClass = (word) => {
    const focused = focus?.word === word;
    return `rounded px-0.5 cursor-pointer underline decoration-wavy decoration-red-400 underline-offset-[6px] transition-colors ${
      focused
        ? darkMode ? 'bg-red-500/40 text-white' : 'bg-red-200 text-red-900'
        : darkMode ? 'bg-red-500/15 text-red-200 hover:bg-red-500/30' : 'bg-red-50 text-red-700 hover:bg-red-100'
    }`;
  };

  return (
    <div
      ref={containerRef}
      data-testid="extracted-text-view"
      className={`relative rounded-xl border p-5 max-h-[75vh] min-h-[240px] overflow-y-auto ${
        darkMode ? 'bg-black/40 border-white/15 text-white' : 'bg-white border-slate-300 text-slate-800'
      }`}
    >
      {text.trim() ? (
        <p className="uyghur-text text-xl leading-[2.2] whitespace-pre-wrap break-words" dir="auto">
          {segments.map((segment, i) => (segment.correction ? (
            <span
              key={i}
              role="button"
              tabIndex={0}
              aria-haspopup="dialog"
              aria-expanded={open?.span === segment.correction}
              data-correction={segment.correction.kind}
              title={segment.correction.kind === 'corrected'
                ? fill(t(copy.markCorrected), { word: segment.correction.original })
                : t(copy.markUncertain)}
              className={`rounded px-0.5 cursor-pointer underline decoration-2 underline-offset-[6px] transition-colors ${
                segment.correction.kind === 'corrected'
                  ? darkMode ? 'decoration-emerald-400 bg-emerald-500/10 text-emerald-100 hover:bg-emerald-500/25' : 'decoration-emerald-600 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                  : darkMode ? 'decoration-dashed decoration-sky-400 bg-sky-500/10 text-sky-100 hover:bg-sky-500/25' : 'decoration-dashed decoration-sky-600 bg-sky-50 text-sky-900 hover:bg-sky-100'
              }`}
              onClick={(event) => openCorrection(segment.correction, event.currentTarget)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  openCorrection(segment.correction, event.currentTarget);
                }
              }}
            >
              {segment.text}
            </span>
          ) : segment.unsure ? (
            <span
              key={i}
              role="button"
              tabIndex={0}
              data-unsure={segment.unsure.confidence}
              title={fill(t(copy.unsureTitle), { n: segment.unsure.confidence })}
              className={`rounded px-0.5 cursor-pointer underline decoration-dotted decoration-2 decoration-amber-400 underline-offset-[6px] transition-colors ${
                darkMode ? 'bg-amber-500/10 text-amber-100 hover:bg-amber-500/25' : 'bg-amber-50 text-amber-900 hover:bg-amber-100'
              }`}
              onClick={() => onPickUnsure?.(segment.unsure)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onPickUnsure?.(segment.unsure);
                }
              }}
            >
              {segment.text}
            </span>
          ) : segment.issue ? (
            <span
              key={i}
              role="button"
              tabIndex={0}
              data-word={segment.issue.normalized}
              title={t(copy.spellingTitle)}
              className={markClass(segment.issue.normalized)}
              onClick={() => onFocus?.(segment.issue.normalized)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onFocus?.(segment.issue.normalized);
                }
              }}
            >
              {segment.text}
            </span>
          ) : (
            <span key={i}>{segment.text}</span>
          )))}
        </p>
      ) : (
        <p className={`text-sm text-center py-16 ${darkMode ? 'text-gray-400' : 'text-slate-600'}`}>{emptyLabel}</p>
      )}
      {open && createPortal(
        <div
          ref={popupRef}
          role="dialog"
          aria-label={t(open.span.kind === 'corrected' ? copy.legendCorrected : copy.legendUncertain)}
          data-testid="correction-popup"
          className={`fixed z-[60] w-72 rounded-xl border p-3 shadow-2xl text-sm ${darkMode ? 'bg-slate-900 border-white/15 text-gray-100' : 'bg-white border-slate-200 text-slate-800'}`}
          style={open.position}
        >
          {open.span.kind === 'corrected' ? (
            <dl className="space-y-1">
              <div className="flex items-baseline justify-between gap-3">
                <T v={copy.ocrRead} as="dt" className={darkMode ? 'text-gray-400' : 'text-slate-600'} />
                <dd className="uyghur-text text-lg" dir="auto" lang="ug">{open.span.original}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <T v={copy.changedTo} as="dt" className={darkMode ? 'text-gray-400' : 'text-slate-600'} />
                <dd className="uyghur-text text-lg" dir="auto" lang="ug">{open.span.correction}</dd>
              </div>
            </dl>
          ) : (
            <T v={copy.notInList} as="p" className={darkMode ? 'text-gray-300' : 'text-slate-700'} />
          )}
          {open.span.suggestions.length > 0 ? (
            <>
              <T v={open.span.kind === 'corrected' ? copy.otherSuggestions : copy.suggestions} as="p" className={`mt-2 text-xs ${darkMode ? 'text-gray-400' : 'text-slate-600'}`} />
              <div className="mt-1 flex flex-wrap gap-1.5" dir="rtl">
                {open.span.suggestions.map((word) => (
                  <button
                    key={word}
                    type="button"
                    onClick={() => resolve(word)}
                    lang="ug"
                    className={`min-h-9 px-2.5 rounded-lg border uyghur-text text-base ${darkMode ? 'border-white/15 bg-white/5 hover:bg-white/10' : 'border-slate-200 bg-white hover:bg-slate-100'}`}
                  >
                    {word}
                  </button>
                ))}
              </div>
            </>
          ) : open.span.kind === 'uncertain' && (
            <T v={copy.noSuggestions} as="p" className={`mt-2 text-xs ${darkMode ? 'text-gray-400' : 'text-slate-600'}`} />
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {open.span.kind === 'corrected' ? (
              <button type="button" onClick={() => resolve(open.span.original)} className="min-h-9 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium" data-testid="correction-undo">
                <T v={copy.undo} />
              </button>
            ) : (
              <button type="button" onClick={() => resolve(null)} className="min-h-9 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium">
                <T v={copy.keep} />
              </button>
            )}
            <button type="button" onClick={() => setOpen(null)} className={`min-h-9 px-3 rounded-lg text-xs ${darkMode ? 'bg-white/5 hover:bg-white/10' : 'bg-slate-100 hover:bg-slate-200'}`}>
              <T v={copy.close} />
            </button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

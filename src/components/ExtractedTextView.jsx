import { useEffect, useMemo, useRef } from 'react';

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
}) {
  const containerRef = useRef(null);

  // Plain runs and flagged words, in order. Issues come sorted and never overlap.
  const segments = useMemo(() => {
    const out = [];
    let at = 0;
    for (const issue of issues) {
      if (issue.start < at) continue;
      if (issue.start > at) out.push({ text: text.slice(at, issue.start) });
      out.push({ text: text.slice(issue.start, issue.end), issue });
      at = issue.end;
    }
    if (at < text.length) out.push({ text: text.slice(at) });
    return out;
  }, [text, issues]);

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
      className={`rounded-xl border p-5 max-h-[75vh] min-h-[240px] overflow-y-auto ${
        darkMode ? 'bg-black/40 border-white/15 text-white' : 'bg-white border-slate-300 text-slate-800'
      }`}
    >
      {text.trim() ? (
        <p className="uyghur-text text-xl leading-[2.2] whitespace-pre-wrap break-words" dir="auto">
          {segments.map((segment, i) => (segment.issue ? (
            <span
              key={i}
              role="button"
              tabIndex={0}
              data-word={segment.issue.normalized}
              title="Show in the spelling list"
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
        <p className={`text-sm text-center py-16 ${darkMode ? 'text-gray-500' : 'text-slate-500'}`}>{emptyLabel}</p>
      )}
    </div>
  );
}

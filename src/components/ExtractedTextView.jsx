import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';

/** Text direction from the first strong character, as `dir="auto"` would. */
function directionOf(text) {
  const match = /[A-Za-z\u00C0-\u024F\u0400-\u04FF]|[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/u.exec(text);
  return match && /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/u.test(match[0]) ? 'rtl' : match ? 'ltr' : 'rtl';
}

/**
 * The extracted text of one page as a live editor, with the words the Imla
 * check flagged highlighted in red. It stands in for the page image in the
 * side-by-side layout, so a misspelling can be checked against the text and
 * the scan, and corrected right there.
 *
 * It is a plain textarea (so typing, selection, IME and the browser's own undo
 * all behave as in the editor at the bottom) laid over a backdrop that repeats
 * the same text with the flagged words marked. Both use the same font, size,
 * padding, wrapping and scrollbar gutter, and the backdrop follows the
 * textarea's scroll, so the marks sit exactly under their words. The backdrop's
 * text is transparent: only its marks show.
 *
 * `focus` is shared with the Imla panel:
 *   from 'list'  a word hovered in the list: highlighted here and scrolled to;
 *   from 'pick'  a word clicked in the list: its next occurrence is selected
 *                here, ready to type over;
 *   from 'text'  set here, when the caret enters a flagged word, so the panel
 *                brings that word's entry into view.
 *
 * Only this box scrolls, never the page, so the panel beside it stays put.
 */
export default function ExtractedTextView({
  text, onChange, issues, focus, onFocus, darkMode,
  placeholder = 'No text has been extracted for this page yet.',
}) {
  const textareaRef = useRef(null);
  const backdropRef = useRef(null);
  const handledPick = useRef(null);
  const dir = useMemo(() => directionOf(text), [text]);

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
    // A trailing newline needs something after it to take up a line.
    out.push({ text: text.slice(at) + '\u200B' });
    return out;
  }, [text, issues]);

  const syncScroll = () => {
    if (backdropRef.current && textareaRef.current) {
      backdropRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };
  useLayoutEffect(syncScroll, [text, segments]);

  /** Scroll the editor so the mark starting at `start` (or for `word`) is in view. */
  const revealMark = (selector) => {
    const area = textareaRef.current;
    const mark = backdropRef.current?.querySelector(selector);
    if (!area || !mark) return;
    const top = mark.offsetTop;
    if (top < area.scrollTop || top + mark.offsetHeight > area.scrollTop + area.clientHeight) {
      area.scrollTop = Math.max(0, top - area.clientHeight / 3);
      syncScroll();
    }
  };

  useEffect(() => {
    if (!focus) return;
    if (focus.from === 'list') {
      revealMark(`[data-word="${CSS.escape(focus.word)}"]`);
      return;
    }
    if (focus.from !== 'pick' || handledPick.current === focus.n) return;
    // Select the next occurrence after the current selection, wrapping round.
    const area = textareaRef.current;
    const matches = issues.filter((issue) => issue.normalized === focus.word);
    if (!area || matches.length === 0) return; // maybe after a page switch
    handledPick.current = focus.n;
    const after = area.selectionEnd ?? 0;
    const target = matches.find((issue) => issue.start >= after && !(issue.start === area.selectionStart))
      ?? matches[0];
    area.focus({ preventScroll: true });
    area.setSelectionRange(target.start, target.end);
    revealMark(`[data-start="${target.start}"]`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, issues]);

  // The caret entering a flagged word points the panel at it.
  const onSelect = (event) => {
    const position = event.currentTarget.selectionStart;
    const issue = issues.find((candidate) => position >= candidate.start && position <= candidate.end);
    if (issue && focus?.word !== issue.normalized) onFocus?.(issue.normalized);
  };

  // Identical box metrics for the textarea and its backdrop.
  const shared = 'absolute inset-0 m-0 p-5 uyghur-text text-xl leading-[2.2] whitespace-pre-wrap break-words [overflow-wrap:anywhere] [scrollbar-gutter:stable]';

  const markClass = (word) => (
    focus?.word === word
      ? darkMode ? 'bg-red-500/45' : 'bg-red-200'
      : darkMode ? 'bg-red-500/20' : 'bg-red-100'
  );

  return (
    <div
      data-testid="extracted-text-view"
      className={`relative h-[60vh] min-h-[280px] rounded-xl border transition-colors focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/30 ${
        darkMode ? 'bg-black/40 border-white/15' : 'bg-white border-slate-300'
      }`}
    >
      <div
        ref={backdropRef}
        aria-hidden="true"
        dir={dir}
        className={`${shared} overflow-hidden text-transparent pointer-events-none select-none`}
      >
        {segments.map((segment, i) => (segment.issue ? (
          <mark
            key={i}
            data-word={segment.issue.normalized}
            data-start={segment.issue.start}
            className={`text-transparent rounded-sm underline decoration-wavy decoration-red-400 underline-offset-[7px] ${markClass(segment.issue.normalized)}`}
          >
            {segment.text}
          </mark>
        ) : (
          <span key={i}>{segment.text}</span>
        )))}
      </div>
      <textarea
        ref={textareaRef}
        value={text}
        onChange={(event) => onChange(event.target.value)}
        onScroll={syncScroll}
        onSelect={onSelect}
        placeholder={placeholder}
        dir={dir}
        spellCheck={false}
        aria-label="Extracted text — edit directly"
        data-testid="extracted-text-editor"
        className={`${shared} w-full h-full resize-none overflow-y-auto bg-transparent focus:outline-none caret-indigo-400 ${
          darkMode ? 'text-white placeholder:text-gray-500' : 'text-slate-800 placeholder:text-slate-400'
        }`}
      />
    </div>
  );
}

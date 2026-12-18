import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronUp, ChevronDown, Replace, ReplaceAll, Search } from 'lucide-react';
import { T, useT } from '../i18n/language';
import { findCopy as copy, fill } from '../content/ocr';
import { findInPages, nearestMatch, replaceSpans } from '../editing/find';

/**
 * Find and replace in the OCR text, on the page on screen or across every
 * page. Each change goes through `onReplaceInPage`, so it has an Undo step on
 * its page; going to a match is `onGoTo`, which shows it selected in the text.
 *
 * `focusSignal` changes when Ctrl+F asks for the search box.
 */
export default function FindReplacePanel({
  texts, activePage, darkMode, onGoTo, onReplaceInPage, getCaret, focusSignal,
}) {
  const t = useT();
  const isMultiPage = texts.length > 1;
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [scope, setScope] = useState('all');
  const [current, setCurrent] = useState(-1);
  const [notice, setNotice] = useState(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (focusSignal) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [focusSignal]);

  const options = { matchCase, wholeWord };
  const searchAll = isMultiPage && scope === 'all';
  const { matches, pageCount } = useMemo(() => {
    const result = findInPages(searchAll ? texts : texts.map((text, i) => (i === activePage ? text : '')), query, options);
    return result;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texts, query, matchCase, wholeWord, searchAll, activePage]);

  // A stale position (the text changed) is dropped rather than pointing at
  // the wrong place.
  const currentMatch = matches[current] ?? null;

  const go = (direction) => {
    if (!matches.length) return;
    let index;
    if (currentMatch) {
      index = (current + direction + matches.length) % matches.length;
    } else {
      const caret = getCaret?.() ?? { page: activePage, at: 0 };
      index = nearestMatch(matches, caret, direction);
    }
    setCurrent(index);
    setNotice(null);
    onGoTo(matches[index]);
  };

  const replaceOne = () => {
    if (!currentMatch) {
      go(1);
      return;
    }
    const { page, start, end } = currentMatch;
    const updated = replaceSpans(texts[page], [{ start, end }], replacement);
    onReplaceInPage(page, updated);
    // The next match is the one after the replaced text, found again on the
    // new text.
    const after = start + replacement.length;
    const nextTexts = texts.map((text, i) => (i === page ? updated : text));
    const next = findInPages(searchAll ? nextTexts : nextTexts.map((text, i) => (i === activePage ? text : '')), query, options).matches;
    const index = nearestMatch(next, { page, at: after }, 1);
    setCurrent(index);
    setNotice(null);
    if (index >= 0) setTimeout(() => onGoTo(next[index]), 0);
  };

  const replaceEverywhere = () => {
    if (!matches.length) return;
    const byPage = new Map();
    for (const m of matches) byPage.set(m.page, [...(byPage.get(m.page) ?? []), m]);
    for (const [page, spans] of byPage) onReplaceInPage(page, replaceSpans(texts[page], spans, replacement));
    setNotice(fill(t(copy.replaced), { n: matches.length }));
    setCurrent(-1);
  };

  const field = `w-full min-h-11 sm:min-h-10 rounded-xl px-3 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
    darkMode ? 'bg-black/40 text-white border border-white/10 placeholder:text-gray-500' : 'bg-white text-slate-900 border border-slate-200 placeholder:text-slate-400'
  }`;
  const muted = darkMode ? 'text-gray-400' : 'text-slate-500';
  const chip = darkMode ? 'bg-white/5 hover:bg-white/10 border-white/10 text-white' : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-800';
  const segment = (active) => `min-h-9 px-3 rounded-lg text-xs font-medium transition-colors ${
    active ? 'bg-indigo-600 text-white' : darkMode ? 'text-gray-300 hover:bg-white/10' : 'text-slate-600 hover:bg-slate-200'
  }`;
  const toggle = (on) => `min-h-9 px-3 rounded-lg border text-xs font-medium transition-colors ${
    on ? 'bg-indigo-600 border-indigo-600 text-white' : chip
  }`;

  let status = null;
  if (query) {
    if (!matches.length) status = t(copy.none);
    else if (currentMatch) status = fill(t(copy.position), { i: current + 1, n: matches.length });
    else if (searchAll && pageCount > 1) status = fill(t(copy.countPages), { n: matches.length, p: pageCount });
    else status = fill(t(copy.count), { n: matches.length });
  }

  return (
    <div className={`rounded-xl border p-4 space-y-3 ${darkMode ? 'bg-black/30 border-white/10' : 'bg-slate-50 border-slate-200'}`} data-testid="find-panel">
      <div className="space-y-2">
        <label className="block">
          <T v={copy.find} className={`block mb-1 text-xs font-medium ${muted}`} />
          <span className="relative block">
            <Search className={`w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3 ${muted}`} aria-hidden="true" />
            <input
              ref={inputRef}
              type="search"
              dir="auto"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setCurrent(-1); setNotice(null); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(e.shiftKey ? -1 : 1); } }}
              className={`${field} ps-9 uyghur-text`}
              data-testid="find-input"
            />
          </span>
        </label>
        <label className="block">
          <T v={copy.replaceWith} className={`block mb-1 text-xs font-medium ${muted}`} />
          <input
            type="text"
            dir="auto"
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            className={`${field} uyghur-text`}
            data-testid="replace-input"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-pressed={wholeWord} onClick={() => { setWholeWord(!wholeWord); setCurrent(-1); }} className={toggle(wholeWord)}>
          <T v={copy.wholeWord} />
        </button>
        <button type="button" aria-pressed={matchCase} onClick={() => { setMatchCase(!matchCase); setCurrent(-1); }} className={toggle(matchCase)} title={t(copy.matchCaseHint)}>
          <T v={copy.matchCase} />
        </button>
        {isMultiPage && (
          <div role="group" aria-label={t(copy.scope)} className={`flex items-center gap-0.5 rounded-lg p-0.5 ${darkMode ? 'bg-black/40' : 'bg-slate-100'}`}>
            <button type="button" aria-pressed={scope === 'all'} className={segment(scope === 'all')} onClick={() => { setScope('all'); setCurrent(-1); }}>
              {fill(t(copy.allPages), { n: texts.length })}
            </button>
            <button type="button" aria-pressed={scope === 'page'} className={segment(scope === 'page')} onClick={() => { setScope('page'); setCurrent(-1); }}>
              <T v={copy.thisPage} />
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className={`text-sm me-auto ${matches.length || !query ? muted : 'text-amber-500'}`} role="status" aria-live="polite" data-testid="find-status">
          {status}
        </span>
        <button type="button" onClick={() => go(-1)} disabled={!matches.length} className={`min-h-10 min-w-10 rounded-lg border flex items-center justify-center disabled:opacity-40 ${chip}`} title={t(copy.prev)} aria-label={t(copy.prev)}>
          <ChevronUp className="w-4 h-4" />
        </button>
        <button type="button" onClick={() => go(1)} disabled={!matches.length} className={`min-h-10 min-w-10 rounded-lg border flex items-center justify-center disabled:opacity-40 ${chip}`} title={t(copy.next)} aria-label={t(copy.next)}>
          <ChevronDown className="w-4 h-4" />
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={replaceOne} disabled={!matches.length} className={`min-h-10 px-4 rounded-xl border text-sm font-medium flex items-center gap-2 disabled:opacity-40 ${chip}`}>
          <Replace className="w-4 h-4" /> <T v={copy.replace} />
        </button>
        <button type="button" onClick={replaceEverywhere} disabled={!matches.length} className="min-h-10 px-4 rounded-xl text-sm font-medium flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-40" data-testid="replace-all">
          <ReplaceAll className="w-4 h-4" /> <T v={copy.replaceAll} />
        </button>
      </div>

      {notice && <p className="text-xs text-emerald-500" role="status">{notice}</p>}
      <T v={copy.hint} as="p" className={`text-[11px] ${muted} opacity-80`} />
    </div>
  );
}

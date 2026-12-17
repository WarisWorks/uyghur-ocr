import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  SpellCheck, Loader2, RefreshCw, X, BookPlus, EyeOff, ExternalLink, AlertTriangle, CheckCircle2, Columns2, Rows2,
} from 'lucide-react';
import {
  checkWords, findIssues, lookupForm, replaceAll, uniqueWords, IMLA_SITE_URL, ImlaError,
} from '../imla/client';
import { userDictionary } from '../correction';

/** Live re-check: wait this long after typing stops, and only for small edits. */
const LIVE_CHECK_DELAY_MS = 900;
const MAX_LIVE_WORDS = 64;

/** How many distinct misspelled words to list before "Show more". */
const PAGE_SIZE = 40;

const SOURCE_LABELS = {
  explicit: 'Known misspelling',
  script: 'Look-alike letter',
  dictionary: 'Not in dictionary',
  unknown: 'Not in dictionary',
};

function useDictionaryVersion() {
  return useSyncExternalStore(
    (listener) => userDictionary.subscribe(listener),
    () => userDictionary.size,
    () => 0,
  );
}

/**
 * State and actions of the "Check spelling with Imla" check: checks the
 * Uyghur words of the recognised text against Imla's spelling dictionary
 * (imla.idirak.com), on a button press.
 *
 * It lives in a hook, in App, rather than in the panel, so the panel can move
 * between the stacked layout and the side-by-side comparison layout without
 * losing its results.
 *
 * For a multi-page PDF it can check the page on screen or every page. Results
 * are grouped by word; a suggestion replaces every occurrence of that word in
 * the pages checked, through `onApplyToPage` so each page's Undo still works.
 * Results are kept per word, so after a fix the list updates at once without
 * asking Imla again; words added by later edits are counted as unchecked.
 */
export function useImlaSpellCheck({ pages, activePage, onApplyToPage, liveCheck = false }) {
  const isMultiPage = pages.length > 1;
  const [scope, setScope] = useState('all');
  const [results, setResults] = useState(null);
  const [checkedScope, setCheckedScope] = useState(null);
  const [status, setStatus] = useState('idle'); // idle | checking | done | error
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState(null);
  const [ignored, setIgnored] = useState(() => new Set());
  const [shown, setShown] = useState(PAGE_SIZE);
  const abortRef = useRef(null);
  const dictionaryVersion = useDictionaryVersion();

  const effectiveScope = isMultiPage ? scope : 'page';
  const pageIndexes = useMemo(
    () => (effectiveScope === 'all' ? pages.map((_, i) => i) : [activePage]),
    [effectiveScope, pages, activePage],
  );

  const runCheck = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const words = uniqueWords(pageIndexes.map((i) => pages[i]?.text ?? ''));
    setError(null);
    setShown(PAGE_SIZE);
    if (words.length === 0) {
      setResults(new Map());
      setCheckedScope(effectiveScope);
      setStatus('done');
      return;
    }
    setStatus('checking');
    setProgress({ done: 0, total: words.length });
    try {
      const checked = await checkWords(words, {
        signal: controller.signal,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      if (controller.signal.aborted) return;
      // Keep earlier answers too: a re-check after edits only adds to them.
      setResults((previous) => {
        const merged = new Map(previous ?? []);
        for (const [word, result] of checked) merged.set(word, result);
        return merged;
      });
      setCheckedScope(effectiveScope);
      setStatus('done');
    } catch (caught) {
      if (caught?.name === 'AbortError') {
        setStatus(results ? 'done' : 'idle');
        return;
      }
      setError(caught instanceof ImlaError ? caught.message : 'The spelling check failed. Please try again.');
      setStatus('error');
    }
  };

  const cancel = () => {
    abortRef.current?.abort();
    setStatus(results ? 'done' : 'idle');
  };

  // Misspelled words in the scope, grouped by word, with the pages they are on.
  const summary = useMemo(() => {
    if (!results) return null;
    const skip = new Set(ignored);
    const groups = new Map();
    let unchecked = 0;
    let occurrences = 0;
    for (const index of pageIndexes) {
      const found = findIssues(pages[index]?.text ?? '', results, { ignored: skip });
      unchecked += found.unchecked;
      for (const issue of found.issues) {
        if (userDictionary.has(issue.normalized)) continue;
        occurrences += 1;
        let group = groups.get(issue.normalized);
        if (!group) {
          group = { ...issue, count: 0, pageSet: new Set() };
          groups.set(issue.normalized, group);
        }
        group.count += 1;
        group.pageSet.add(index);
      }
    }
    const list = [...groups.values()]
      .map((group) => ({ ...group, pages: [...group.pageSet].sort((a, b) => a - b) }))
      .sort((a, b) => b.count - a.count || a.pages[0] - b.pages[0]);
    return { list, unchecked, occurrences };
    // `dictionaryVersion` stands in for the personal dictionary, read inside.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results, ignored, pageIndexes, pages, dictionaryVersion]);

  const fixWord = (group, replacement) => {
    // Imla offered the replacement, so it is a known word: record it as
    // checked rather than reporting it as an unchecked change.
    setResults((previous) => {
      const next = new Map(previous ?? []);
      const key = lookupForm(replacement);
      if (!next.has(key)) next.set(key, { word: key, normalized: key, correct: true, source: 'dictionary', suggestions: [] });
      return next;
    });
    for (const index of group.pages) {
      const before = pages[index]?.text ?? '';
      const { text, count } = replaceAll(before, group.normalized, replacement);
      if (count > 0) onApplyToPage(index, text);
    }
  };

  const ignoreWord = (group) => setIgnored((previous) => new Set(previous).add(group.normalized));
  const learnWord = (group) => userDictionary.learn(group.normalized);

  // The misspelled words of the page on screen, with their offsets: what the
  // extracted-text view highlights.
  const activePageIssues = useMemo(() => {
    if (!results) return [];
    return findIssues(pages[activePage]?.text ?? '', results, { ignored })
      .issues.filter((issue) => !userDictionary.has(issue.normalized));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results, ignored, pages, activePage, dictionaryVersion]);

  /**
   * The word pointed at in either place, so the list and the extracted text
   * can point to each other: `{ word, from: 'list' | 'text' }` or null.
   */
  const [focus, setFocus] = useState(null);

  // Live re-check. Once the user has run a check, and while they correct words
  // in the side-by-side editor (`liveCheck`), the words of the page on screen
  // that Imla has not seen yet are checked after a pause in typing. Without it
  // a corrected word would simply lose its mark, right or wrong. Larger
  // changes (a whole new page) still wait for the button.
  useEffect(() => {
    if (!liveCheck || !results || status === 'checking') return undefined;
    const missing = uniqueWords([pages[activePage]?.text ?? '']).filter((word) => !results.has(word));
    if (missing.length === 0 || missing.length > MAX_LIVE_WORDS) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      checkWords(missing, { signal: controller.signal })
        .then((checked) => {
          if (controller.signal.aborted) return;
          setResults((previous) => {
            const merged = new Map(previous ?? []);
            for (const [word, result] of checked) merged.set(word, result);
            return merged;
          });
        })
        .catch(() => {
          // Offline or Imla unavailable: the words stay unchecked, and the
          // panel keeps offering "check again".
        });
    }, LIVE_CHECK_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [liveCheck, results, status, pages, activePage]);

  const hasText = pageIndexes.some((i) => (pages[i]?.text ?? '').trim());
  const checking = status === 'checking';
  const stale = Boolean(summary && (summary.unchecked > 0 || checkedScope !== effectiveScope));

  return {
    isMultiPage, scope, setScope, effectiveScope, status, progress, error, shown, setShown,
    summary, hasText, checking, stale, hasResults: summary !== null, activePageIssues, focus, setFocus,
    runCheck, cancel, fixWord, ignoreWord, learnWord,
  };
}

/**
 * The panel for `useImlaSpellCheck`. It sits beside the local Text check panel
 * rather than replacing it: that one is instant and private, this one knows
 * ~441k words and Imla's table of common misspellings, but needs the network.
 *
 * `sideBySide` is the comparison layout, next to the page image: the panel
 * then fills its column and scrolls its list on its own. `onToggleLayout`, when
 * given, shows a button that switches between the two layouts.
 */
export default function ImlaSpellPanel({
  check, pages, activePage, darkMode, disabled = false, onGoToPage, sideBySide = false, onToggleLayout, onPickWord,
}) {
  const {
    isMultiPage, scope, setScope, effectiveScope, status, progress, error, shown, setShown,
    summary, hasText, hasResults, checking, stale, runCheck, cancel, fixWord, ignoreWord, learnWord,
    focus, setFocus,
  } = check;
  const listRef = useRef(null);

  // A word clicked in the extracted text: bring its entry into view, showing
  // more of the list first if it is past the part on screen.
  const focusedIndex = focus?.from === 'text' && summary
    ? summary.list.findIndex((group) => group.normalized === focus.word)
    : -1;
  useEffect(() => {
    if (focusedIndex < 0) return;
    if (focusedIndex >= shown) {
      setShown(focusedIndex + 1);
      return;
    }
    const item = listRef.current?.querySelector(`[data-word="${CSS.escape(focus.word)}"]`);
    item?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [focusedIndex, focus, shown, setShown]);

  const textClass = darkMode ? 'text-white' : 'text-slate-800';
  const mutedClass = darkMode ? 'text-gray-400' : 'text-slate-500';
  const cardClass = darkMode ? 'bg-white/5' : 'bg-white border border-slate-200';
  const chipClass = darkMode
    ? 'bg-white/5 hover:bg-white/10 border-white/10 text-white'
    : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-800';
  const segmentClass = (active) => `px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
    active
      ? 'bg-indigo-600 text-white'
      : darkMode ? 'text-gray-300 hover:bg-white/10' : 'text-slate-600 hover:bg-slate-200'
  }`;

  return (
    <div
      className={`rounded-xl border ${darkMode ? 'bg-black/30 border-white/10' : 'bg-slate-50 border-slate-200'} ${
        sideBySide ? 'flex flex-col lg:max-h-[calc(100vh-2rem)]' : 'mb-4'
      }`}
      data-testid="imla-panel"
      data-layout={sideBySide ? 'side-by-side' : 'stacked'}
    >
      <div className="px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <p className={`text-sm flex items-center gap-2 ${textClass}`}>
            <SpellCheck className="w-4 h-4 text-emerald-500" />
            <span className="font-medium">Imla spelling check</span>
            <span className={`text-xs ${mutedClass}`} dir="rtl" lang="ug">ئىملا تەكشۈرۈش</span>
          </p>
          <p dir="ltr" className={`mt-0.5 text-[11px] ${mutedClass}`}>
            Checks the Uyghur words against{' '}
            <a href={IMLA_SITE_URL} target="_blank" rel="noopener noreferrer" className="underline hover:text-indigo-400">
              Imla
            </a>
            &apos;s 441,000-word dictionary. Only the distinct words are sent to imla.idirak.com, never the image.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onToggleLayout && (
            <button
              type="button"
              onClick={onToggleLayout}
              title={sideBySide ? 'Show the results under the page again' : 'Show the results next to the page image, to compare'}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 ${chipClass}`}
            >
              {sideBySide ? <Rows2 className="w-3.5 h-3.5" /> : <Columns2 className="w-3.5 h-3.5" />}
              {sideBySide ? 'Stacked' : 'Side by side'}
            </button>
          )}
          {isMultiPage && (
            <div
              className={`flex items-center gap-0.5 rounded-lg p-0.5 ${darkMode ? 'bg-black/40' : 'bg-slate-100'}`}
              role="group"
              aria-label="Pages to check"
            >
              <button type="button" className={segmentClass(scope === 'page')} onClick={() => setScope('page')} disabled={checking}>
                This page
              </button>
              <button type="button" className={segmentClass(scope === 'all')} onClick={() => setScope('all')} disabled={checking}>
                All {pages.length} pages
              </button>
            </div>
          )}
          {checking ? (
            <button
              type="button"
              onClick={cancel}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 ${chipClass}`}
            >
              <X className="w-3.5 h-3.5" /> Cancel
            </button>
          ) : (
            <button
              type="button"
              onClick={runCheck}
              disabled={disabled || !hasText}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {hasResults ? <RefreshCw className="w-3.5 h-3.5" /> : <SpellCheck className="w-3.5 h-3.5" />}
              <span lang="ug">{hasResults ? 'قايتا تەكشۈرۈش' : 'ئىملا تەكشۈرۈش'}</span>
              <span>{hasResults ? 'Check again' : 'Check spelling with Imla'}</span>
            </button>
          )}
        </div>
      </div>

      {checking && (
        <div className="px-4 pb-4">
          <div dir="ltr" className={`flex items-center gap-2 text-xs ${mutedClass}`}>
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Checking {progress.done.toLocaleString()} / {progress.total.toLocaleString()} words…
          </div>
          <div className={`mt-2 w-full rounded-full h-1.5 overflow-hidden ${darkMode ? 'bg-white/10' : 'bg-slate-200'}`}>
            <div
              className="h-full bg-emerald-500 transition-all"
              style={{ width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%` }}
            />
          </div>
        </div>
      )}

      {status === 'error' && error && (
        <div className="px-4 pb-4">
          <p
            className={`text-xs rounded-lg px-3 py-2 flex items-start gap-2 ${
              darkMode ? 'bg-red-500/10 text-red-300' : 'bg-red-50 text-red-700 border border-red-200'
            }`}
            role="alert"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />
            {error}
          </p>
        </div>
      )}

      {summary && !checking && (
        <div className={`px-4 pb-4 space-y-3 ${sideBySide ? 'flex-1 min-h-0 overflow-y-auto' : ''}`}>
          <div dir="ltr" className={`text-xs flex items-center gap-2 flex-wrap ${mutedClass}`}>
            {summary.list.length === 0 ? (
              <span className="flex items-center gap-1.5 text-emerald-500">
                <CheckCircle2 className="w-4 h-4" />
                No spelling mistakes found{effectiveScope === 'all' ? ' in the document' : ' on this page'}.
              </span>
            ) : (
              <span>
                <span className={`font-medium ${textClass}`}>{summary.list.length}</span>{' '}
                misspelled word{summary.list.length === 1 ? '' : 's'} ({summary.occurrences} occurrence{summary.occurrences === 1 ? '' : 's'})
                {effectiveScope === 'all' ? ` across ${pages.length} pages` : isMultiPage ? ` on page ${activePage + 1}` : ''}
              </span>
            )}
            {stale && (
              <span className={darkMode ? 'text-amber-300' : 'text-amber-700'}>
                · {summary.unchecked > 0 ? `${summary.unchecked} word${summary.unchecked === 1 ? '' : 's'} changed since the check` : 'Not checked yet for these pages'}
                {' '}—{' '}
                <button type="button" onClick={runCheck} className="underline">check again</button>
              </span>
            )}
          </div>

          {summary.list.length > 0 && (
            <ul className="space-y-2" ref={listRef}>
              {summary.list.slice(0, shown).map((group) => (
                <li
                  key={group.normalized}
                  data-word={group.normalized}
                  onMouseEnter={() => setFocus({ word: group.normalized, from: 'list' })}
                  onMouseLeave={() => setFocus((current) => (current?.from === 'list' ? null : current))}
                  className={`rounded-lg p-3 transition-shadow ${cardClass} ${
                    focus?.word === group.normalized ? 'ring-2 ring-red-400/70' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="min-w-0 space-y-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        {/* With the side editor open, the word selects itself
                            there, ready to type the correction over it. */}
                        {(() => {
                          const wordClass = `text-lg leading-tight ${darkMode ? 'text-red-300' : 'text-red-600'} underline decoration-wavy decoration-red-400 underline-offset-4`;
                          const wordStyle = { fontFamily: "'ALKATIP Gezit', 'Noto Naskh Arabic', serif" };
                          return onPickWord ? (
                            <button
                              type="button"
                              dir="rtl"
                              lang="ug"
                              onClick={() => onPickWord(group)}
                              title="Select it in the text, to correct it there"
                              data-testid="pick-word"
                              className={`${wordClass} rounded hover:bg-red-500/10 cursor-text`}
                              style={wordStyle}
                            >
                              {group.original}
                            </button>
                          ) : (
                            <span dir="rtl" lang="ug" className={wordClass} style={wordStyle}>
                              {group.original}
                            </span>
                          );
                        })()}
                        <span className={`text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded ${darkMode ? 'bg-white/10 text-gray-300' : 'bg-slate-100 text-slate-600'}`}>
                          {SOURCE_LABELS[group.source] ?? 'Not in dictionary'}
                        </span>
                        <span dir="ltr" className={`text-[11px] ${mutedClass}`}>
                          ×{group.count}
                          {isMultiPage && effectiveScope === 'all' && (
                            <>
                              {' · page '}
                              {group.pages.slice(0, 6).map((index, i) => (
                                <span key={index}>
                                  {i > 0 && ', '}
                                  <button
                                    type="button"
                                    onClick={() => onGoToPage?.(index)}
                                    className="underline hover:text-indigo-400"
                                  >
                                    {index + 1}
                                  </button>
                                </span>
                              ))}
                              {group.pages.length > 6 && ` +${group.pages.length - 6}`}
                            </>
                          )}
                        </span>
                      </div>
                      {group.suggestions.length > 0 ? (
                        <div className="flex items-center gap-1.5 flex-wrap" dir="rtl">
                          {group.suggestions.map((suggestion) => (
                            <button
                              type="button"
                              key={suggestion.word}
                              onClick={() => fixWord(group, suggestion.word)}
                              data-testid="suggestion"
                              title={group.count > 1 ? `Replace all ${group.count} occurrences` : 'Replace'}
                              lang="ug"
                              className={`px-2.5 py-1 rounded-lg border text-base transition-colors ${chipClass}`}
                              style={{ fontFamily: "'ALKATIP Gezit', 'Noto Naskh Arabic', serif" }}
                            >
                              {suggestion.word}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p dir="ltr" className={`text-[11px] ${mutedClass}`}>No suggestion. Correct it in the text, or mark it as a word.</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => learnWord(group)}
                        title="It's a real word: add it to my dictionary"
                        className={`p-1.5 rounded-lg ${darkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-slate-100 text-slate-500'}`}
                      >
                        <BookPlus className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => ignoreWord(group)}
                        title="Ignore for now"
                        className={`p-1.5 rounded-lg ${darkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-slate-100 text-slate-500'}`}
                      >
                        <EyeOff className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {summary.list.length > shown && (
            <button
              type="button"
              onClick={() => setShown((n) => n + PAGE_SIZE)}
              className={`text-xs underline ${mutedClass}`}
            >
              Show {Math.min(PAGE_SIZE, summary.list.length - shown)} more of {summary.list.length - shown}
            </button>
          )}

          <p dir="ltr" className={`text-[11px] ${mutedClass} opacity-70 flex items-center gap-1 flex-wrap`}>
            Suggestions replace every occurrence and can be undone. Spelling data: UyghurEdit++ via
            <a href={IMLA_SITE_URL} target="_blank" rel="noopener noreferrer" className="underline inline-flex items-center gap-0.5">
              imla.idirak.com <ExternalLink className="w-3 h-3" />
            </a>
          </p>
        </div>
      )}
    </div>
  );
}

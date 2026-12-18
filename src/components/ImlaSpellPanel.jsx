import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  SpellCheck, Loader2, RefreshCw, X, BookPlus, EyeOff, ExternalLink, AlertTriangle, CheckCircle2, Columns2, Rows2,
} from 'lucide-react';
import {
  checkWords, findIssues, lookupForm, replaceAll, uniqueWords, IMLA_SITE_URL, ImlaError,
} from '../imla/client';
import { userDictionary } from '../correction';
import { T, useT } from '../i18n/language';
import { imla as copy, fill, plural } from '../content/ocr';

/** How many distinct misspelled words to list before "Show more". */
const PAGE_SIZE = 40;

const SOURCE_LABELS = {
  explicit: copy.sources.explicit,
  script: copy.sources.script,
  dictionary: copy.sources.dictionary,
  unknown: copy.sources.dictionary,
};

/** An Imla error as a {ug, en} pair where we know it, else the service's own words. */
function errorMessage(caught) {
  if (!(caught instanceof ImlaError)) return copy.failed;
  if (caught.message.startsWith('Could not reach')) return copy.unreachable;
  // The service answered but not with results (down, or refusing): say so
  // in the interface language, with its status for anyone reporting it.
  if (caught.status) {
    return { ug: fill(copy.serviceDown.ug, { status: caught.status }), en: fill(copy.serviceDown.en, { status: caught.status }) };
  }
  return copy.failed;
}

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
export function useImlaSpellCheck({ pages, activePage, onApplyToPage }) {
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
      setError(errorMessage(caught));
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
  check, pages, activePage, darkMode, disabled = false, onGoToPage, sideBySide = false, onToggleLayout, className = '', prominent = false,
}) {
  const {
    isMultiPage, scope, setScope, effectiveScope, status, progress, error, shown, setShown,
    summary, hasText, hasResults, checking, stale, runCheck, cancel, fixWord, ignoreWord, learnWord,
    focus, setFocus,
  } = check;
  const t = useT();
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

  const [aboutBefore, aboutAfter] = t(copy.about).split('{link}');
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
      } ${className}`}
      data-testid="imla-panel"
      data-layout={sideBySide ? 'side-by-side' : 'stacked'}
    >
      <div className="px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <p className={`text-sm flex items-center gap-2 ${textClass}`}>
            <SpellCheck className="w-4 h-4 text-emerald-500" />
            <T v={copy.title} className="font-medium" />
          </p>
          <p className={`mt-0.5 text-[11px] ${mutedClass}`}>
            {aboutBefore}
            <a href={IMLA_SITE_URL} target="_blank" rel="noopener noreferrer" className="underline hover:text-indigo-400">
              {t(copy.imlaName)}
            </a>
            {aboutAfter}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onToggleLayout && (
            <button
              type="button"
              onClick={onToggleLayout}
              title={t(sideBySide ? copy.stackedTitle : copy.sideBySideTitle)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 ${chipClass}`}
            >
              {sideBySide ? <Rows2 className="w-3.5 h-3.5" /> : <Columns2 className="w-3.5 h-3.5" />}
              <T v={sideBySide ? copy.stacked : copy.sideBySide} />
            </button>
          )}
          {isMultiPage && (
            <div
              className={`flex items-center gap-0.5 rounded-lg p-0.5 ${darkMode ? 'bg-black/40' : 'bg-slate-100'}`}
              role="group"
              aria-label={t(copy.pagesToCheck)}
            >
              <button type="button" className={segmentClass(scope === 'page')} onClick={() => setScope('page')} disabled={checking}>
                <T v={copy.thisPage} />
              </button>
              <button type="button" className={segmentClass(scope === 'all')} onClick={() => setScope('all')} disabled={checking}>
                {fill(t(copy.allPages), { n: pages.length })}
              </button>
            </div>
          )}
          {checking ? (
            <button
              type="button"
              onClick={cancel}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 ${chipClass}`}
            >
              <X className="w-3.5 h-3.5" /> <T v={copy.cancel} />
            </button>
          ) : (
            <button
              type="button"
              onClick={runCheck}
              disabled={disabled || !hasText}
              className={`rounded-lg font-medium bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 ${
                prominent && !hasResults ? 'min-h-11 px-5 py-2.5 text-sm shadow-lg shadow-emerald-600/25' : 'px-3 py-1.5 text-xs'
              }`}
            >
              {hasResults ? <RefreshCw className="w-3.5 h-3.5" /> : <SpellCheck className="w-3.5 h-3.5" />}
              <T v={hasResults ? copy.checkAgain : copy.check} />
            </button>
          )}
        </div>
      </div>

      {checking && (
        <div className="px-4 pb-4">
          <div className={`flex items-center gap-2 text-xs ${mutedClass}`}>
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            {fill(t(copy.checking), { done: progress.done.toLocaleString(), total: progress.total.toLocaleString() })}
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
            {t(error)}
          </p>
        </div>
      )}

      {summary && !checking && (
        <div className={`px-4 pb-4 space-y-3 ${sideBySide ? 'flex-1 min-h-0 overflow-y-auto' : ''}`}>
          <div className={`text-xs flex items-center gap-2 flex-wrap ${mutedClass}`}>
            {summary.list.length === 0 ? (
              <span className="flex items-center gap-1.5 text-emerald-500">
                <CheckCircle2 className="w-4 h-4" />
                <T v={effectiveScope === 'all' ? copy.noneInDocument : copy.noneOnPage} />
              </span>
            ) : (
              <span>
                {fill(t(copy.found), {
                  n: summary.list.length,
                  words: plural(summary.list.length, 'word'),
                  count: summary.occurrences,
                  times: plural(summary.occurrences, 'occurrence'),
                })}
                {effectiveScope === 'all'
                  ? fill(t(copy.acrossPages), { n: pages.length })
                  : isMultiPage ? fill(t(copy.onPage), { n: activePage + 1 }) : ''}
              </span>
            )}
            {stale && (
              <span className={darkMode ? 'text-amber-300' : 'text-amber-700'}>
                · {summary.unchecked > 0
                  ? fill(t(copy.changedSince), { n: summary.unchecked, words: plural(summary.unchecked, 'word') })
                  : t(copy.notCheckedYet)}
                {' '}—{' '}
                <button type="button" onClick={runCheck} className="underline"><T v={copy.checkAgainLink} /></button>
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
                        <span
                          dir="rtl"
                          lang="ug"
                          className={`text-lg leading-tight ${darkMode ? 'text-red-300' : 'text-red-600'} underline decoration-wavy decoration-red-400 underline-offset-4`}
                          style={{ fontFamily: "'ALKATIP Gezit', 'Noto Naskh Arabic', serif" }}
                        >
                          {group.original}
                        </span>
                        <span className={`text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded ${darkMode ? 'bg-white/10 text-gray-300' : 'bg-slate-100 text-slate-600'}`}>
                          {t(SOURCE_LABELS[group.source] ?? copy.sources.dictionary)}
                        </span>
                        <span className={`text-[11px] ${mutedClass}`}>
                          ×{group.count}
                          {isMultiPage && effectiveScope === 'all' && (
                            <>
                              {` · ${t(copy.pageWord)} `}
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
                              title={group.count > 1 ? fill(t(copy.replaceAll), { n: group.count }) : t(copy.replace)}
                              lang="ug"
                              className={`px-2.5 py-1 rounded-lg border text-base transition-colors ${chipClass}`}
                              style={{ fontFamily: "'ALKATIP Gezit', 'Noto Naskh Arabic', serif" }}
                            >
                              {suggestion.word}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <T v={copy.noSuggestion} as="p" className={`text-[11px] ${mutedClass}`} />
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => learnWord(group)}
                        title={t(copy.learn)}
                        aria-label={t(copy.learn)}
                        className={`p-2.5 sm:p-1.5 rounded-lg ${darkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-slate-100 text-slate-500'}`}
                      >
                        <BookPlus className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => ignoreWord(group)}
                        title={t(copy.ignore)}
                        aria-label={t(copy.ignore)}
                        className={`p-2.5 sm:p-1.5 rounded-lg ${darkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-slate-100 text-slate-500'}`}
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
              {fill(t(copy.showMore), { n: Math.min(PAGE_SIZE, summary.list.length - shown), rest: summary.list.length - shown })}
            </button>
          )}

          <p className={`text-[11px] ${mutedClass} opacity-70 flex items-center gap-1 flex-wrap`}>
            <T v={copy.footer} />
            <a href={IMLA_SITE_URL} target="_blank" rel="noopener noreferrer" className="underline inline-flex items-center gap-0.5">
              imla.idirak.com <ExternalLink className="w-3 h-3" />
            </a>
          </p>
        </div>
      )}
    </div>
  );
}

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  SpellCheck, Check, X, Sparkles, ChevronDown, ChevronUp, BookPlus, BookOpen, Download, Trash2,
} from 'lucide-react';
import { analyze, normalize, applyCorrections, userDictionary, ensureFullLexicon, getLexicon } from '../correction';
import { downloadBlob } from '../export/bytes';
import { T, useLanguage, useT } from '../i18n/language';
import { textCheck as copy, fill, plural, spellNote } from '../content/ocr';

/** Re-render when the personal dictionary changes; its size is the version. */
function useDictionarySize() {
  return useSyncExternalStore(
    (listener) => userDictionary.subscribe(listener),
    () => userDictionary.size,
    () => 0,
  );
}

/**
 * Load the 60k-word lexicon in the background the first time the panel shows.
 * Until it arrives (or if it cannot), analysis runs against the bundled seed;
 * the returned size changes when the swap happens, which re-runs analysis.
 */
function useLexiconSize() {
  const [size, setSize] = useState(() => getLexicon().size);
  useEffect(() => {
    let live = true;
    ensureFullLexicon().then((lexicon) => {
      if (live && lexicon) setSize(lexicon.size);
    });
    return () => { live = false; };
  }, []);
  return size;
}

/**
 * Non-destructive correction panel.
 *
 * Shows what the correction engine found and lets the user accept individual
 * suggestions. Nothing is applied without a click — see `analyze` in `@uyghurcommunity/spell`
 * for why that restraint matters given the size of the bundled lexicon.
 *
 * Every accepted suggestion, and every word the user marks as correct, goes
 * into the personal dictionary (`userDictionary` in `correction/index.js`), so the same
 * word is not flagged again and ranks first next time.
 */
/**
 * `embedded`: shown inside a tab of the tools panel, so always open, with no
 * collapse header and an empty state instead of disappearing. `onSummary`
 * receives the number of open suggestions and clean-ups, for a tab badge.
 */
export default function CorrectionPanel({ text, darkMode, onApply, embedded = false, onSummary }) {
  const t = useT();
  const { lang } = useLanguage();
  const [expandedState, setExpanded] = useState(false);
  const expanded = embedded || expandedState;
  const [dismissed, setDismissed] = useState(() => new Set());
  const dictionarySize = useDictionarySize();
  const lexiconSize = useLexiconSize();

  // Analysis is pure and reasonably cheap, but it runs over every word, so it
  // is recomputed only when the text — or what the lexicon knows — changes.
  // `dictionarySize` is not read inside: it stands in for the lexicon, which
  // the personal dictionary mutates in place.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const analysis = useMemo(() => analyze(text), [text, dictionarySize, lexiconSize]);

  const visibleIssues = analysis.issues.filter((issue) => !dismissed.has(issueKey(issue)));
  const normalizationCount = analysis.normalizations.reduce((sum, n) => sum + n.count, 0);
  const hasAnything = normalizationCount > 0 || visibleIssues.length > 0;
  const total = normalizationCount + visibleIssues.length;
  useEffect(() => { onSummary?.(total); }, [onSummary, total]);

  if (!hasAnything && dictionarySize === 0 && !embedded) return null;

  const textClass = darkMode ? 'text-white' : 'text-slate-800';
  const mutedClass = darkMode ? 'text-gray-400' : 'text-slate-600';
  const chipClass = darkMode
    ? 'bg-white/5 hover:bg-white/10 border-white/10'
    : 'bg-white hover:bg-slate-100 border-slate-200';

  const applyOne = (issue, suggestion) => {
    onApply(applyCorrections(analysis.text, [
      { start: issue.start, end: issue.end, replacement: suggestion.text },
    ]));
    if (issue.type === 'unknown-word') userDictionary.learn(suggestion.text);
  };

  // The flagged word is right; the lexicon just does not know it.
  const acceptAsWord = (issue) => {
    userDictionary.learn(issue.original);
  };

  const dismiss = (issue) => {
    setDismissed((previous) => new Set(previous).add(issueKey(issue)));
  };

  return (
    <div className={`${embedded ? '' : 'mb-4'} rounded-xl border ${
      darkMode ? 'bg-black/30 border-white/10' : 'bg-slate-50 border-slate-200'
    }`}>
      <button
        type="button"
        onClick={() => setExpanded(!expandedState)}
        disabled={embedded}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-start disabled:cursor-default"
      >
        <span className={`text-sm flex items-center gap-2 ${textClass}`}>
          <SpellCheck className="w-4 h-4 text-indigo-400" />
          <T v={copy.title} className="font-medium" />
          <span className={`text-xs ${mutedClass}`}>
            {normalizationCount > 0 && fill(t(copy.cleanups), { n: normalizationCount, cleanups: plural(normalizationCount, 'cleanup') })}
            {normalizationCount > 0 && visibleIssues.length > 0 && ' · '}
            {visibleIssues.length > 0 && fill(t(copy.suggestions), { n: visibleIssues.length, suggestions: plural(visibleIssues.length, 'suggestion') })}
            {!hasAnything && t(copy.noIssues)}
          </span>
        </span>
        {!embedded && (expanded ? <ChevronUp className={`w-4 h-4 ${mutedClass}`} /> : <ChevronDown className={`w-4 h-4 ${mutedClass}`} />)}
      </button>

      {expanded && (
        <div className="px-4 pb-4 space-y-4">

          {/* Lossless fixes. Safe to apply in one go, because none of them can
              change which letter was meant. */}
          {normalizationCount > 0 && (
            <div className={`rounded-lg p-3 ${darkMode ? 'bg-white/5' : 'bg-white border border-slate-200'}`}>
              <div className="flex items-start justify-between gap-3">
                <div className={`text-xs ${mutedClass} space-y-1`}>
                  <T v={copy.encoding} as="p" className={`font-medium ${textClass}`} />
                  <ul className="space-y-0.5">
                    {analysis.normalizations.map((change, i) => (
                      <li key={i}>
                        {change.from && (
                          <code className="px-1 rounded bg-black/20">{change.from}</code>
                        )}
                        {change.from && ' → '}
                        {change.to && <code className="px-1 rounded bg-black/20">{change.to}</code>}
                        {change.from ? ' · ' : ''}
                        {spellNote(change.note, lang)} ({change.count})
                      </li>
                    ))}
                  </ul>
                </div>
                <button
                  onClick={() => onApply(normalize(analysis.text))}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white shrink-0"
                >
                  <T v={copy.applyAll} />
                </button>
              </div>
              <T v={copy.encodingSafe} as="p" className={`mt-2 text-[11px] ${mutedClass}`} />
            </div>
          )}

          {/* Judgement calls. One at a time, always. */}
          {visibleIssues.length > 0 && (
            <div className="space-y-2">
              <p className={`text-xs font-medium ${textClass}`}>
                <T v={copy.suggestionsHeading} />
                <span className={`ms-2 font-normal ${mutedClass}`}>
                  {fill(t(copy.review), { n: lexiconSize.toLocaleString() })}
                </span>
              </p>

              {visibleIssues.slice(0, 30).map((issue) => (
                <div
                  key={issueKey(issue)}
                  className={`rounded-lg p-3 ${darkMode ? 'bg-white/5' : 'bg-white border border-slate-200'}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className={`text-sm uyghur-text ${textClass}`} dir="auto">
                        <span className={`px-1.5 py-0.5 rounded ${darkMode ? 'bg-amber-500/20 text-amber-300' : 'bg-amber-100 text-amber-900'}`}>
                          {issue.original}
                        </span>
                      </div>
                      {issue.note && (
                        <p className={`mt-1 text-[11px] ${mutedClass}`}>{spellNote(issue.note, lang)}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {issue.type === 'unknown-word' && (
                        <button
                          onClick={() => acceptAsWord(issue)}
                          className={`p-2.5 sm:p-1.5 rounded-lg ${mutedClass} hover:text-green-400`}
                          title={t(copy.addWord)}
                          aria-label={t(copy.addWord)}
                        >
                          <BookPlus className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => dismiss(issue)}
                        className={`p-2.5 sm:p-1.5 rounded-lg ${mutedClass} hover:text-red-400`}
                        title={t(copy.ignore)}
                        aria-label={t(copy.ignore)}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-2">
                    {issue.suggestions.map((suggestion) => (
                      <button
                        key={suggestion.text}
                        onClick={() => applyOne(issue, suggestion)}
                        title={suggestion.reason ? fill(t(copy.confused), { reason: spellNote(suggestion.reason, lang) }) : undefined}
                        className={`px-2.5 py-1.5 rounded-lg text-sm border flex items-center gap-2 transition-all ${chipClass} ${textClass}`}
                      >
                        <Check className="w-3 h-3 text-green-500" />
                        <span className="uyghur-text" dir="auto">{suggestion.text}</span>
                        {suggestion.reason && (
                          <Sparkles className="w-3 h-3 text-indigo-400 opacity-60" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              ))}

              {visibleIssues.length > 30 && (
                <p className={`text-xs ${mutedClass}`}>
                  {fill(t(copy.more), { n: visibleIssues.length - 30 })}
                </p>
              )}
            </div>
          )}

          <T v={copy.starterNote} as="p" className={`text-[11px] ${mutedClass}`} />

          {/* Personal dictionary: what has been learned, and the controls to
              inspect or forget it. Words only, kept in this browser. */}
          <div className={`flex items-center justify-between gap-3 flex-wrap rounded-lg px-3 py-2 text-xs ${
            darkMode ? 'bg-white/5' : 'bg-white border border-slate-200'
          }`}>
            <span className={`flex items-center gap-2 ${mutedClass}`}>
              <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
              <span>
                <T v={copy.dictionary} />
                {' · '}
                {fill(t(copy.learned), { n: dictionarySize, words: plural(dictionarySize, 'word') })}
              </span>
            </span>
            {dictionarySize > 0 && (
              <span className="flex items-center gap-1">
                <button
                  onClick={() => downloadBlob(userDictionary.export(), 'uyghur-ocr-dictionary.txt', 'text/plain;charset=utf-8')}
                  className={`p-2.5 sm:p-1.5 rounded-lg ${mutedClass} hover:text-indigo-400`}
                  title={t(copy.download)}
                  aria-label={t(copy.download)}
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => {
                    if (window.confirm(t(copy.forgetConfirm))) userDictionary.clear();
                  }}
                  className={`p-2.5 sm:p-1.5 rounded-lg ${mutedClass} hover:text-red-400`}
                  title={t(copy.forget)}
                  aria-label={t(copy.forget)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Stable identity for an issue, so dismissals survive re-analysis. */
function issueKey(issue) {
  return `${issue.type}:${issue.start}:${issue.original}`;
}

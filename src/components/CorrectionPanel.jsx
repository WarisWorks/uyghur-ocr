import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  SpellCheck, Check, X, Sparkles, ChevronDown, ChevronUp, BookPlus, BookOpen, Download, Trash2,
} from 'lucide-react';
import { analyze, normalize, applyCorrections, userDictionary, ensureFullLexicon, getLexicon } from '../correction';
import { downloadBlob } from '../export/bytes';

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
  const mutedClass = darkMode ? 'text-gray-400' : 'text-slate-500';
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
        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left disabled:cursor-default"
      >
        <span className={`text-sm flex items-center gap-2 ${textClass}`}>
          <SpellCheck className="w-4 h-4 text-indigo-400" />
          <span className="font-medium">Text check</span>
          <span className={`text-xs ${mutedClass}`}>
            {normalizationCount > 0 && `${normalizationCount} cleanup${normalizationCount === 1 ? '' : 's'}`}
            {normalizationCount > 0 && visibleIssues.length > 0 && ' · '}
            {visibleIssues.length > 0 && `${visibleIssues.length} suggestion${visibleIssues.length === 1 ? '' : 's'}`}
            {!hasAnything && 'No issues found'}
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
                  <p className={`font-medium ${textClass}`}>Encoding cleanup</p>
                  <ul className="space-y-0.5">
                    {analysis.normalizations.map((change, i) => (
                      <li key={i}>
                        {change.from && (
                          <code className="px-1 rounded bg-black/20">{change.from}</code>
                        )}
                        {change.from && ' → '}
                        {change.to && <code className="px-1 rounded bg-black/20">{change.to}</code>}
                        {change.from ? ' · ' : ''}
                        {change.note} ({change.count})
                      </li>
                    ))}
                  </ul>
                </div>
                <button
                  onClick={() => onApply(normalize(analysis.text))}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white shrink-0"
                >
                  Apply all
                </button>
              </div>
              <p className={`mt-2 text-[11px] ${mutedClass} opacity-70`}>
                These are safe: each is the same letter in a different encoding, so nothing can be lost.
              </p>
            </div>
          )}

          {/* Judgement calls. One at a time, always. */}
          {visibleIssues.length > 0 && (
            <div className="space-y-2">
              <p className={`text-xs font-medium ${textClass}`}>
                Suggestions
                <span className={`ml-2 font-normal ${mutedClass}`}>
                  Review each one — these are guesses, not corrections.
                  {' '}Checked against {lexiconSize.toLocaleString()} words.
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
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400">
                          {issue.original}
                        </span>
                      </div>
                      {issue.note && (
                        <p className={`mt-1 text-[11px] ${mutedClass}`}>{issue.note}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {issue.type === 'unknown-word' && (
                        <button
                          onClick={() => acceptAsWord(issue)}
                          className={`p-1.5 rounded-lg ${mutedClass} hover:text-green-400`}
                          title="This word is correct — add it to my dictionary"
                        >
                          <BookPlus className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => dismiss(issue)}
                        className={`p-1.5 rounded-lg ${mutedClass} hover:text-red-400`}
                        title="Ignore"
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
                        title={suggestion.reason ? `Likely confused: ${suggestion.reason}` : undefined}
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
                  …and {visibleIssues.length - 30} more. Fix these first and re-check.
                </p>
              )}
            </div>
          )}

          <p className={`text-[11px] ${mutedClass} opacity-70`}>
            The bundled Uyghur word list is a small starter set, so a word being flagged
            does not mean it is wrong. Nothing changes unless you choose it.
          </p>

          {/* Personal dictionary: what has been learned, and the controls to
              inspect or forget it. Words only, kept in this browser. */}
          <div className={`flex items-center justify-between gap-3 flex-wrap rounded-lg px-3 py-2 text-xs ${
            darkMode ? 'bg-white/5' : 'bg-white border border-slate-200'
          }`}>
            <span className={`flex items-center gap-2 ${mutedClass}`}>
              <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
              <span>
                <span className="uyghur-text">شەخسىي لۇغەت</span>
                {' · '}
                {dictionarySize} learned word{dictionarySize === 1 ? '' : 's'}
              </span>
            </span>
            {dictionarySize > 0 && (
              <span className="flex items-center gap-1">
                <button
                  onClick={() => downloadBlob(userDictionary.export(), 'uyghur-ocr-dictionary.txt', 'text/plain;charset=utf-8')}
                  className={`p-1.5 rounded-lg ${mutedClass} hover:text-indigo-400`}
                  title="Download my dictionary (one word per line)"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => {
                    if (window.confirm('Forget every learned word?')) userDictionary.clear();
                  }}
                  className={`p-1.5 rounded-lg ${mutedClass} hover:text-red-400`}
                  title="Forget all learned words"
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

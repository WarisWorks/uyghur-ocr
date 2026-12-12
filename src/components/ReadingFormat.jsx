import { useEffect, useRef, useState } from 'react';
import {
  BookOpenText, Undo2, PencilLine, Eye, RotateCcw, Copy, CheckCircle, AlertTriangle, SeparatorHorizontal, ChevronDown, ChevronUp,
  ScanLine, Wand2, Newspaper, Feather, CircleHelp,
} from 'lucide-react';
import { nextOverride } from '../reading/format';

/**
 * Uyghur labels for this feature. DRAFT — written for review by a native
 * speaker before release; the English labels beside them are authoritative
 * until then.
 */
export const READING_LABELS_UG = {
  title: 'ئوقۇشقا ماسلاشتۇرۇش',
  original: 'ئەسلى',
  auto: 'ئاپتوماتىك',
  prose: 'ماقالە / ھېكايە',
  poem: 'شېئىر',
  editCopy: 'ئوقۇش نۇسخىسىنى تەھرىرلەش',
  editedCopy: 'تەھرىرلەنگەن نۇسخا',
};

/** Short Uyghur descriptions shown on each mode button. DRAFT, as above. */
const MODE_HINTS_UG = {
  original: 'قۇرلار رەسىمدىكىدەك',
  auto: 'ئۆزى تاللايدۇ',
  prose: 'قۇرلار ئابزاسقا قوشۇلىدۇ',
  poem: 'مىسرالار ساقلىنىدۇ',
};

const MODES = [
  { id: 'original', icon: ScanLine, label: 'Original', hint: 'The OCR text, line for line, exactly as recognised' },
  { id: 'auto', icon: Wand2, label: 'Auto', hint: 'Uses the line boxes: joins clear prose, keeps verse and anything unclear' },
  { id: 'prose', icon: Newspaper, label: 'Article / Story', hint: 'Joins wrapped lines into paragraphs; keeps headings, lists and dialogue turns' },
  { id: 'poem', icon: Feather, label: 'Poem', hint: 'Keeps every verse line and the breaks between stanzas' },
];

/**
 * The mode switch, shown next to Text check. A radio group: arrow keys move
 * between modes, as with any radio group, and the active one is the single
 * tab stop.
 */
export function ReadingFormatControl({ mode, onChange, darkMode, pageLabel, onHelp }) {
  const refs = useRef([]);
  const index = Math.max(0, MODES.findIndex((m) => m.id === mode));

  const onKeyDown = (event) => {
    // Left and right follow the layout: in a right-to-left page the next
    // option sits to the left.
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const steps = {
      ArrowDown: 1, ArrowUp: -1, ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1,
    };
    let next;
    if (event.key in steps) next = (index + steps[event.key] + MODES.length) % MODES.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = MODES.length - 1;
    else return;
    event.preventDefault();
    onChange(MODES[next].id);
    refs.current[next]?.focus();
  };

  const textClass = darkMode ? 'text-white' : 'text-slate-800';
  const mutedClass = darkMode ? 'text-gray-400' : 'text-slate-500';

  return (
    <section className={`mb-4 rounded-2xl border p-4 ${
      darkMode ? 'bg-black/30 border-white/10' : 'bg-slate-50 border-slate-200'
    }`}>
      <div className="mb-3 flex items-center justify-between gap-3 flex-wrap">
        <h3 className={`flex items-center gap-2.5 ${textClass}`} id="reading-format-label">
          <span className="w-9 h-9 rounded-xl bg-indigo-500/15 flex items-center justify-center shrink-0">
            <BookOpenText className="w-5 h-5 text-indigo-400" />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="uyghur-text text-base font-semibold" lang="ug" dir="rtl">{READING_LABELS_UG.title}</span>
            <span className={`text-xs ${mutedClass}`}>
              Format for reading{pageLabel ? ` · ${pageLabel}` : ''}
            </span>
          </span>
        </h3>
        {onHelp && (
          <button
            type="button"
            onClick={onHelp}
            className={`px-3 py-2 rounded-xl text-sm flex items-center gap-1.5 transition-all ${
              darkMode ? 'text-indigo-300 hover:bg-white/10' : 'text-indigo-600 hover:bg-indigo-50'
            }`}
          >
            <CircleHelp className="w-4 h-4" />
            <span className="uyghur-text">بۇ نېمە؟</span>
            <span className="text-xs opacity-75" dir="ltr">What is this?</span>
          </button>
        )}
      </div>
      <div
        role="radiogroup"
        aria-labelledby="reading-format-label"
        className="grid grid-cols-2 md:grid-cols-4 gap-2.5"
        onKeyDown={onKeyDown}
      >
        {MODES.map((m, i) => {
          const active = m.id === mode;
          const Icon = m.icon;
          return (
            <button
              key={m.id}
              ref={(el) => { refs.current[i] = el; }}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(m.id)}
              title={m.hint}
              data-reading-mode={m.id}
              className={`relative min-h-[5.5rem] rounded-xl border-2 px-3 py-3 flex flex-col items-center justify-center gap-1 text-center transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 active:scale-[0.98] ${
                active
                  ? 'border-indigo-500 bg-gradient-to-br from-indigo-600 to-purple-600 text-white shadow-lg shadow-indigo-500/25'
                  : darkMode
                    ? 'border-white/10 bg-white/5 text-gray-200 hover:border-indigo-400/60 hover:bg-white/10'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-400 hover:bg-indigo-50'
              }`}
            >
              {active && <CheckCircle className="absolute top-2 end-2 w-4 h-4 text-white" aria-hidden="true" />}
              <Icon className={`w-6 h-6 ${active ? 'text-white' : 'text-indigo-400'}`} aria-hidden="true" />
              <span className="uyghur-text text-base font-semibold leading-tight" lang="ug" dir="rtl">{READING_LABELS_UG[m.id]}</span>
              <span className={`text-xs leading-tight ${active ? 'text-white/85' : mutedClass}`} dir="ltr">{m.label}</span>
              <span className={`uyghur-text text-[11px] leading-tight ${active ? 'text-white/75' : mutedClass}`} lang="ug" dir="rtl">
                {MODE_HINTS_UG[m.id]}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

const DECISION_LABEL = {
  space: 'joined with a space',
  word: 'joined into one word (line-end hyphen removed)',
  hyphen: 'joined, hyphen kept',
  line: 'kept as a line break',
  paragraph: 'kept as a paragraph break',
};
const SEPARATOR = { space: ' ', word: '', hyphen: '', line: '\n', paragraph: '\n\n' };
const JOINED = new Set(['space', 'word', 'hyphen']);

/**
 * The reading copy of the page, in place of the text box while a mode other
 * than Original is chosen.
 *
 * It starts as the formatter's output, which follows the OCR text. The
 * reader can also edit the reading copy itself; that edited copy is kept
 * apart from the OCR text (so the searchable PDF stays aligned with the
 * scan), and a later change to the OCR text is reported, never merged in
 * silently.
 */
export function ReadingPreview({
  result, copy, darkMode, modeLabel, onBack, onEdit, onToggleBreak, onResetBreaks, overrideCount,
  onEditCopy, onDiscardCopy, onKeepCopy,
}) {
  const [editBreaks, setEditBreaks] = useState(false);
  const [editingCopy, setEditingCopy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const copyAreaRef = useRef(null);
  const view = copy ?? { text: result.text, edited: false, stale: false };

  useEffect(() => {
    if (editingCopy) copyAreaRef.current?.focus();
  }, [editingCopy]);

  const mutedClass = darkMode ? 'text-gray-400' : 'text-slate-500';
  const textClass = darkMode ? 'text-white' : 'text-slate-800';
  const chipClass = darkMode ? 'bg-white/5 hover:bg-white/10 text-gray-300' : 'bg-white hover:bg-slate-100 border border-slate-200 text-slate-700';

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(view.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Copy failed:', err);
    }
  };

  const notes = reviewNotes(result);
  const needsLook = notes.filter((n) => n.attention).length;

  return (
    <div data-testid="reading-preview">
      <div className={`mb-3 flex items-center justify-between gap-2 flex-wrap text-xs ${mutedClass}`}>
        <span dir="ltr">
          <strong className={textClass}>{modeLabel}</strong> preview · the OCR text, its boxes and the PDF text layer are unchanged.
          {!result.changed && !view.edited && ' Nothing to change on this page.'}
        </span>
        <span className="flex items-center gap-2 flex-wrap">
          {onEditCopy && (
            <button
              type="button"
              onClick={() => setEditingCopy(!editingCopy)}
              aria-pressed={editingCopy}
              data-testid="edit-reading-copy"
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 ${editingCopy ? 'bg-indigo-500 text-white' : chipClass}`}
              title="Edit this reading copy directly. Your edits stay in the reading copy; the OCR text and the PDF are not changed."
            >
              {editingCopy ? <Eye className="w-3.5 h-3.5" /> : <PencilLine className="w-3.5 h-3.5" />}
              {editingCopy ? 'Done editing' : (
                <>
                  Edit reading copy
                  <span className="uyghur-text text-[11px] opacity-75" lang="ug" dir="rtl">{READING_LABELS_UG.editCopy}</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setEditBreaks(!editBreaks)}
            aria-pressed={editBreaks && !view.edited}
            disabled={view.edited || editingCopy}
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 disabled:opacity-40 ${editBreaks && !view.edited ? 'bg-indigo-500 text-white' : chipClass}`}
            title={view.edited
              ? 'Line-break controls work on the generated copy. Discard your edits to the reading copy to use them.'
              : 'Show a control at every original line end, to join it or keep the break'}
          >
            <SeparatorHorizontal className="w-3.5 h-3.5" /> Join or keep breaks
          </button>
          {overrideCount > 0 && !view.edited && (
            <button type="button" onClick={onResetBreaks} className={`px-3 py-1.5 rounded-lg ${chipClass}`}>
              Reset {overrideCount} change{overrideCount === 1 ? '' : 's'}
            </button>
          )}
          <button
            type="button"
            onClick={copyText}
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 ${copied ? 'bg-green-500/20 text-green-400' : chipClass}`}
          >
            {copied ? <CheckCircle className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied formatted text' : 'Copy formatted text'}
          </button>
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 ${chipClass}`}
              title="Edit the OCR text itself (used by the PDF and every export); the preview follows it."
            >
              <PencilLine className="w-3.5 h-3.5" /> Edit OCR text
            </button>
          )}
          <button
            type="button"
            onClick={onBack}
            className="px-3 py-1.5 rounded-lg flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white"
          >
            <Undo2 className="w-3.5 h-3.5" /> Back to original
          </button>
        </span>
      </div>

      {view.edited && (
        <div
          className={`mb-3 rounded-lg px-3 py-2 text-xs flex items-center justify-between gap-2 flex-wrap ${
            view.stale
              ? darkMode ? 'bg-amber-500/10 border border-amber-500/30 text-amber-300' : 'bg-amber-50 border border-amber-200 text-amber-800'
              : darkMode ? 'bg-indigo-500/10 text-indigo-200' : 'bg-indigo-50 text-indigo-800'
          }`}
          data-testid="reading-copy-status"
        >
          <span dir="ltr" className="flex items-center gap-2">
            {view.stale && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
            <span>
              <span className="uyghur-text" lang="ug" dir="rtl">{READING_LABELS_UG.editedCopy}</span>
              {' · '}
              {view.stale
                ? 'The OCR text or the format settings changed after you edited this reading copy. Your edits are kept as they were.'
                : 'You edited this reading copy. Copy and the formatted .txt use your version; the OCR text is unchanged.'}
            </span>
          </span>
          <span className="flex items-center gap-2">
            {view.stale && (
              <button type="button" onClick={onKeepCopy} className={`px-3 py-1.5 rounded-lg ${chipClass}`}>
                Keep my edits
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (window.confirm(view.stale
                  ? 'Rebuild the reading copy from the current OCR text? Your edits to the reading copy will be lost.'
                  : 'Discard your edits to the reading copy?')) {
                  onDiscardCopy();
                  setEditingCopy(false);
                }
              }}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 ${chipClass}`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {view.stale ? 'Rebuild from OCR text' : 'Discard my edits'}
            </button>
          </span>
        </div>
      )}

      {notes.length > 0 && !view.edited && (
        <div className={`mb-3 rounded-lg text-xs ${darkMode ? 'bg-white/5' : 'bg-white border border-slate-200'}`}>
          <button
            type="button"
            onClick={() => setShowReview(!showReview)}
            aria-expanded={showReview}
            className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left ${mutedClass}`}
          >
            <span className="flex items-center gap-2" dir="ltr">
              {needsLook > 0 && <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />}
              {needsLook > 0 ? `${needsLook} place${needsLook === 1 ? '' : 's'} left for you to review` : 'How this page was read'}
            </span>
            {showReview ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          {showReview && (
            <ul className={`px-3 pb-2 space-y-1 ${mutedClass}`} dir="ltr">
              {notes.map((note, i) => (
                <li key={i} className="flex gap-2">
                  <span className={note.attention ? 'text-amber-500' : 'text-indigo-400'}>•</span>
                  <span>
                    {note.message}
                    {note.quote && (
                      <> <bdi className={`uyghur-text px-1 rounded ${darkMode ? 'bg-black/30' : 'bg-slate-100'} ${textClass}`}>{note.quote}</bdi></>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* `unicode-bidi: plaintext` gives every paragraph its own direction
          from its first strong letter, so an English or Latin-script line
          on a Uyghur page reads left to right while the rest reads right to
          left. The strings themselves are never reordered. */}
      {editingCopy && (
        <div className={`rounded-xl p-4 border focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/30 ${
          darkMode ? 'bg-black/40 border-white/15' : 'bg-white border-slate-300'
        }`}>
          <textarea
            ref={copyAreaRef}
            value={view.text}
            onChange={(e) => onEditCopy(e.target.value)}
            dir="auto"
            lang="ug"
            spellCheck={false}
            aria-label={`Edit the ${modeLabel} reading copy`}
            data-testid="reading-copy-editor"
            className={`w-full h-80 min-h-40 bg-transparent uyghur-text leading-relaxed text-lg resize-y focus:outline-none [unicode-bidi:plaintext] ${textClass}`}
          />
        </div>
      )}
      <div
        hidden={editingCopy}
        className={`rounded-xl p-4 min-h-56 max-h-[32rem] overflow-y-auto ${darkMode ? 'bg-black/40' : 'bg-slate-50 border border-slate-200'}`}
      >
        {view.edited ? (
          <div
            dir="auto"
            lang="ug"
            className={`uyghur-text leading-relaxed text-lg whitespace-pre-wrap [unicode-bidi:plaintext] ${textClass}`}
            data-testid="reading-text"
            aria-label={`${modeLabel} reading copy, edited`}
          >
            {view.text}
          </div>
        ) : (
        <div
          dir="auto"
          lang="ug"
          className={`uyghur-text leading-relaxed text-lg whitespace-pre-wrap [unicode-bidi:plaintext] ${textClass}`}
          data-testid="reading-text"
          aria-label={`${modeLabel} reading copy`}
        >
          {result.pieces.map((piece) => {
            if (piece.type === 'line') {
              return (
                <span key={`l${piece.index}`}>
                  {piece.text}
                  {editBreaks && piece.droppedHyphen && (
                    <span className="line-through opacity-50" aria-label="removed line-end hyphen">{piece.droppedHyphen}</span>
                  )}
                </span>
              );
            }
            const joined = JOINED.has(piece.decision);
            const unsure = piece.reason === 'split-unsure' && !piece.overridden;
            const label = `Line end ${piece.from + 1}: ${DECISION_LABEL[piece.decision]}${piece.overridden ? ' (your choice)' : ''}. Press to ${describeNext(piece)}.`;
            return (
              <span key={`b${piece.id}`}>
                {editBreaks && (
                  <button
                    type="button"
                    onClick={() => onToggleBreak(piece.id, nextOverride(piece))}
                    aria-label={label}
                    title={label}
                    data-break={piece.id}
                    className={`inline-flex items-center justify-center align-middle mx-0.5 w-5 h-5 rounded text-[11px] leading-none font-sans focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                      unsure
                        ? 'bg-amber-500/25 text-amber-400 ring-1 ring-amber-500/50'
                        : piece.overridden
                          ? 'bg-indigo-500 text-white'
                          : darkMode ? 'bg-white/10 text-gray-300 hover:bg-white/20' : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                    }`}
                  >
                    {joined ? '⌒' : '↵'}
                  </button>
                )}
                {SEPARATOR[piece.decision]}
              </span>
            );
          })}
        </div>
        )}
      </div>
    </div>
  );
}

function describeNext(piece) {
  const next = nextOverride(piece);
  if (next === 'join-word') return 'join into one word without the hyphen';
  if (next === 'join-hyphen') return 'join keeping the hyphen';
  if (next === 'join') return 'join the lines';
  return 'keep the original line break';
}

/** Plain-language notes for what the formatter did and what it left alone. */
function reviewNotes(result) {
  const notes = [];
  for (const item of result.review) {
    switch (item.kind) {
      case 'columns':
        notes.push({ message: `Read as ${item.text} columns, ${result.direction === 'rtl' ? 'right' : 'left'} column first, top to bottom within each.` });
        break;
      case 'columns-unsure':
        notes.push({ attention: true, message: 'The page may have columns or side-by-side verse, but not clearly, so the original reading order was kept.' });
        break;
      case 'no-layout':
        notes.push({ message: 'This text has no line boxes (or no longer matches them line for line), so Auto keeps the original lines. Choose Article / Story or Poem to format it.' });
        break;
      case 'unsure-block':
        notes.push({ attention: true, message: `Lines ${item.lines[0] + 1}–${item.lines[item.lines.length - 1] + 1} are not clearly prose or verse, so they were kept as they are.` });
        break;
      case 'split-word':
        notes.push({ attention: true, message: 'Possible split word, kept on two lines:', quote: item.text });
        break;
      case 'isolated':
        notes.push({ attention: true, message: `Stray mark or number kept on its own line (line ${item.lines[0] + 1}):`, quote: item.text });
        break;
      case 'stray-mark':
        notes.push({ attention: true, message: `Stray mark left in place (line ${item.lines[0] + 1}):`, quote: item.text });
        break;
      default:
        break;
    }
  }
  return notes;
}

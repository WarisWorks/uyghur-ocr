import { useRef, useState } from 'react';
import {
  BookOpenText, Undo2, PencilLine, RotateCcw, Copy, CheckCircle, AlertTriangle, SeparatorHorizontal, ChevronDown, ChevronUp,
  ScanLine, Wand2, Newspaper, Feather, CircleHelp,
} from 'lucide-react';
import { nextOverride } from '../reading/format';
import { T, useT } from '../i18n/language';

/** Labels of the reading view, Uyghur and English. DRAFT Uyghur, as above. */
const RL = {
  title: { ug: 'ئوقۇشقا ماسلاشتۇرۇش', en: 'Format for reading' },
  whatIsThis: { ug: 'بۇ نېمە؟', en: 'What is this?' },
  readingCopy: { ug: 'ئوقۇش نۇسخىسى · يېزىپ تەھرىرلەڭ. OCR تېكىستى، ساندۇقلىرى ۋە PDF قاتلىمى تونۇلغان ھالىتىدە قالىدۇ.', en: 'reading copy · type to edit it. The OCR text, its boxes and the PDF text layer stay as recognised.' },
  nothing: { ug: 'بۇ بەتتە ئۆزگەرتىدىغان نەرسە يوق.', en: 'Nothing to change on this page.' },
  viewGroup: { ug: 'ئوقۇش نۇسخىسىنىڭ كۆرۈنۈشى', en: 'Reading copy view' },
  editText: { ug: 'تېكىستنى تەھرىرلەش', en: 'Edit text' },
  editTextTitle: { ug: 'ئوقۇش نۇسخىسىغا يېزىڭ. تۈزىتىشلىرىڭىز ئوقۇش نۇسخىسىدا قالىدۇ؛ OCR تېكىستى ۋە PDF ئۆزگەرمەيدۇ.', en: 'Type in the reading copy. Your edits stay in the reading copy; the OCR text and the PDF are not changed.' },
  breaks: { ug: 'قۇر ئۇلاش ياكى ئايرىش', en: 'Join or keep breaks' },
  breaksTitle: { ug: 'ھەر بىر ئەسلى قۇر ئاخىرىدا ئۇلاش ياكى ئايرىش كۇنۇپكىسى كۆرسىتىش', en: 'Show a control at every original line end, to join it or keep the break' },
  breaksOff: { ug: 'قۇر كۇنۇپكىلىرى ھاسىل قىلىنغان نۇسخىدا ئىشلەيدۇ. ئىشلىتىش ئۈچۈن تۈزىتىشلىرىڭىزنى تاشلاڭ.', en: 'Line-break controls work on the generated copy. Discard your edits to the reading copy to use them.' },
  reset: { ug: '{n} ئۆزگەرتىشنى ئەسلىگە قايتۇرۇش', en: 'Reset {n} change(s)' },
  copy: { ug: 'فورماتلانغان تېكىستنى كۆچۈرۈش', en: 'Copy formatted text' },
  copied: { ug: 'فورماتلانغان تېكىست كۆچۈرۈلدى', en: 'Copied formatted text' },
  editOcr: { ug: 'OCR تېكىستىنى تەھرىرلەش', en: 'Edit OCR text' },
  editOcrTitle: { ug: 'OCR تېكىستىنىڭ ئۆزىنى تەھرىرلەش (PDF ۋە ھەممە چىقىرىش ئۇنى ئىشلىتىدۇ)', en: 'Edit the OCR text itself (used by the PDF and every export); the preview follows it.' },
  back: { ug: 'ئەسلىگە قايتىش', en: 'Back to original' },
  editedNote: { ug: 'بۇ ئوقۇش نۇسخىسىنى تەھرىرلىدىڭىز. كۆچۈرۈش ۋە فورماتلانغان .txt سىزنىڭ نۇسخىڭىزنى ئىشلىتىدۇ؛ OCR تېكىستى ئۆزگەرمىدى.', en: 'You edited this reading copy. Copy and the formatted .txt use your version; the OCR text is unchanged.' },
  staleNote: { ug: 'تەھرىرلىگەندىن كېيىن OCR تېكىستى ياكى فورمات تەڭشىكى ئۆزگەردى. تۈزىتىشلىرىڭىز ساقلاندى.', en: 'The OCR text or the format settings changed after you edited this reading copy. Your edits are kept as they were.' },
  keep: { ug: 'تۈزىتىشلىرىمنى ساقلاش', en: 'Keep my edits' },
  rebuild: { ug: 'OCR تېكىستىدىن قايتا ياساش', en: 'Rebuild from OCR text' },
  discard: { ug: 'تۈزىتىشلىرىمنى تاشلاش', en: 'Discard my edits' },
  confirmRebuild: { ug: 'ئوقۇش نۇسخىسىنى ھازىرقى OCR تېكىستىدىن قايتا ياسامسىز؟ تۈزىتىشلىرىڭىز يوقىلىدۇ.', en: 'Rebuild the reading copy from the current OCR text? Your edits to the reading copy will be lost.' },
  confirmDiscard: { ug: 'ئوقۇش نۇسخىسىدىكى تۈزىتىشلىرىڭىزنى تاشلامسىز؟', en: 'Discard your edits to the reading copy?' },
  toReview: { ug: 'تەكشۈرۈشكە {n} ئورۇن قالدى', en: '{n} place(s) left for you to review' },
  howRead: { ug: 'بۇ بەت قانداق ئوقۇلدى', en: 'How this page was read' },
  typeHint: { ug: 'تېكىستنى چېكىپ ئوقۇش نۇسخىسىنى بىۋاسىتە تەھرىرلەڭ', en: 'Click the text to edit the reading copy directly' },
};
const fillN = (text, n) => String(text).replace('{n}', n);
const withN = (entry, n) => ({ ug: fillN(entry.ug, n), en: fillN(entry.en, n) });
import { FluidDropdown } from '@/components/ui/fluid-dropdown';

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
  editText: 'تېكىستنى تەھرىرلەش',
  breaks: 'قۇر ئۇلاش ياكى ئايرىش',
  typeHint: 'تېكىستنى چېكىپ بىۋاسىتە يېزىڭ',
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
  { id: 'original', icon: ScanLine, color: '#94a3b8', label: 'Original', short: 'Lines as in the image', hint: 'The OCR text, line for line, exactly as recognised' },
  { id: 'auto', icon: Wand2, color: '#A06CD5', label: 'Auto', short: 'Chooses for you', hint: 'Uses the line boxes: joins clear prose, keeps verse and anything unclear' },
  { id: 'prose', icon: Newspaper, color: '#4ECDC4', label: 'Article / Story', short: 'Lines joined into paragraphs', hint: 'Joins wrapped lines into paragraphs; keeps headings, lists and dialogue turns' },
  { id: 'poem', icon: Feather, color: '#F9C74F', label: 'Poem', short: 'Verse lines kept', hint: 'Keeps every verse line and the breaks between stanzas' },
];

/** The modes as dropdown options: Uyghur first, English second. */
const OPTIONS = MODES.map((m) => ({
  id: m.id,
  title: m.hint,
  icon: m.icon,
  color: m.color,
  // "Original" is the text as recognised; the rest are reading formats.
  dividerAfter: m.id === 'original',
  label: (
    <span className="flex flex-wrap items-baseline gap-x-2">
      <T v={{ ug: READING_LABELS_UG[m.id], en: m.label }} className="text-base" />
    </span>
  ),
  description: (
    <span className="flex flex-wrap items-baseline gap-x-2">
      <T v={{ ug: MODE_HINTS_UG[m.id], en: m.short }} />
    </span>
  ),
}));

/**
 * The mode switch, shown next to Text check: a dropdown (listbox), so the four
 * modes take one row and the chosen one is plain to see.
 */
export function ReadingFormatControl({ mode, onChange, darkMode, pageLabel, onHelp }) {
  const textClass = darkMode ? 'text-white' : 'text-slate-800';
  const mutedClass = darkMode ? 'text-gray-400' : 'text-slate-600';
  const active = mode !== 'original';

  return (
    <section
      data-reading-mode={mode}
      className={`mb-4 rounded-2xl border p-4 transition-colors ${
        active
          ? darkMode ? 'bg-indigo-500/10 border-indigo-500/40' : 'bg-indigo-50 border-indigo-300'
          : darkMode ? 'bg-black/30 border-white/10' : 'bg-slate-50 border-slate-200'
      }`}
    >
      <div className="mb-3 flex items-center justify-between gap-3 flex-wrap">
        <h3 className={`flex items-center gap-2.5 ${textClass}`} id="reading-format-label">
          <span className="w-9 h-9 rounded-xl bg-indigo-500/15 flex items-center justify-center shrink-0">
            <BookOpenText className="w-5 h-5 text-indigo-400" />
          </span>
          <span className="flex flex-col leading-tight">
            <T v={RL.title} className="text-base font-semibold" />
            <span className={`text-xs ${mutedClass}`}>
              {pageLabel}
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
            <T v={RL.whatIsThis} />
          </button>
        )}
      </div>
      <FluidDropdown
        options={OPTIONS}
        value={mode}
        onChange={onChange}
        labelledBy="reading-format-label"
        darkMode={darkMode}
        inline
      />
    </section>
  );
}

const DECISION_LABEL = {
  space: { ug: 'بوشلۇق بىلەن ئۇلاندى', en: 'joined with a space' },
  word: { ug: 'بىر سۆزگە ئۇلاندى (قۇر ئاخىرىدىكى سىزىقچە ئېلىندى)', en: 'joined into one word (line-end hyphen removed)' },
  hyphen: { ug: 'ئۇلاندى، سىزىقچە قالدى', en: 'joined, hyphen kept' },
  line: { ug: 'قۇر ئۈزۈلۈشى ساقلاندى', en: 'kept as a line break' },
  paragraph: { ug: 'ئابزاس ئۈزۈلۈشى ساقلاندى', en: 'kept as a paragraph break' },
};
const BREAK_LABEL = {
  ug: '{n}-قۇر ئاخىرى: {decision}{mine}. بېسىلسا: {next}.',
  en: 'Line end {n}: {decision}{mine}. Press to {next}.',
};
const YOUR_CHOICE = { ug: ' (سىزنىڭ تاللىشىڭىز)', en: ' (your choice)' };
const COPY_LABEL = {
  edit: { ug: '{mode} ئوقۇش نۇسخىسىنى تەھرىرلەش', en: 'Edit the {mode} reading copy' },
  edited: { ug: '{mode} ئوقۇش نۇسخىسى، تەھرىرلەنگەن', en: '{mode} reading copy, edited' },
  plain: { ug: '{mode} ئوقۇش نۇسخىسى', en: '{mode} reading copy' },
};
const REMOVED_HYPHEN = { ug: 'ئېلىنغان قۇر ئاخىرى سىزىقچىسى', en: 'removed line-end hyphen' };
const fillAll = (text, values) => String(text).replace(/\{(\w+)\}/g, (m, k) => (k in values ? values[k] : m));
const SEPARATOR = { space: ' ', word: '', hyphen: '', line: '\n', paragraph: '\n\n' };
const JOINED = new Set(['space', 'word', 'hyphen']);

/**
 * The reading copy of the page, in place of the text box while a mode other
 * than Original is chosen.
 *
 * It opens ready to type in, like the text box it replaces. A second view,
 * "Join or keep breaks", shows the formatter's decision at every original
 * line end, to change it.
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
  // 'edit': the reading copy, ready to type in. 'breaks': the generated copy
  // with a control at every original line end.
  const [panel, setPanel] = useState('edit');
  const t = useT();
  const [copied, setCopied] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const copyAreaRef = useRef(null);
  const view = copy ?? { text: result.text, edited: false, stale: false };
  // The break controls work on the generated copy, not on hand edits.
  const editBreaks = panel === 'breaks' && !view.edited;
  const editingCopy = !editBreaks && Boolean(onEditCopy);

  const mutedClass = darkMode ? 'text-gray-400' : 'text-slate-600';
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
        <span>
          <strong className={textClass}><T v={modeLabel} /></strong>{' '}
          <T v={RL.readingCopy} />
          {!result.changed && !view.edited && <> <T v={RL.nothing} /></>}
        </span>
        <span className="flex items-center gap-2 flex-wrap">
          {onEditCopy && (
            <span
              role="group"
              aria-label={t(RL.viewGroup)}
              className={`flex items-center gap-0.5 rounded-lg p-0.5 ${darkMode ? 'bg-black/40 border border-white/10' : 'bg-slate-100 border border-slate-200'}`}
            >
              <button
                type="button"
                onClick={() => { setPanel('edit'); setTimeout(() => copyAreaRef.current?.focus(), 0); }}
                aria-pressed={editingCopy}
                data-testid="reading-view-edit"
                className={`min-h-9 sm:min-h-0 px-2.5 py-1 rounded-md flex items-center gap-1.5 ${editingCopy ? 'bg-indigo-600 text-white' : darkMode ? 'text-gray-300 hover:bg-white/10' : 'text-slate-600 hover:bg-white'}`}
                title={t(RL.editTextTitle)}
              >
                <PencilLine className="w-3.5 h-3.5" />
                <T v={RL.editText} />
              </button>
              <button
                type="button"
                onClick={() => setPanel('breaks')}
                aria-pressed={editBreaks}
                disabled={view.edited}
                data-testid="reading-view-breaks"
                className={`min-h-9 sm:min-h-0 px-2.5 py-1 rounded-md flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed ${editBreaks ? 'bg-indigo-600 text-white' : darkMode ? 'text-gray-300 hover:bg-white/10' : 'text-slate-600 hover:bg-white'}`}
                title={t(view.edited ? RL.breaksOff : RL.breaksTitle)}
              >
                <SeparatorHorizontal className="w-3.5 h-3.5" />
                <T v={RL.breaks} />
              </button>
            </span>
          )}
          {overrideCount > 0 && !view.edited && (
            <button type="button" onClick={onResetBreaks} className={`min-h-9 sm:min-h-0 px-3 py-1.5 rounded-lg ${chipClass}`}>
              <T v={withN(RL.reset, overrideCount)} />
            </button>
          )}
          <button
            type="button"
            onClick={copyText}
            className={`min-h-9 sm:min-h-0 px-3 py-1.5 rounded-lg flex items-center gap-1.5 ${copied ? 'bg-green-500/20 text-green-400' : chipClass}`}
          >
            {copied ? <CheckCircle className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <T v={copied ? RL.copied : RL.copy} />
          </button>
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              className={`min-h-9 sm:min-h-0 px-3 py-1.5 rounded-lg flex items-center gap-1.5 ${chipClass}`}
              title={t(RL.editOcrTitle)}
            >
              <PencilLine className="w-3.5 h-3.5" /> <T v={RL.editOcr} />
            </button>
          )}
          <button
            type="button"
            onClick={onBack}
            className="min-h-9 sm:min-h-0 px-3 py-1.5 rounded-lg flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white"
          >
            <Undo2 className="w-3.5 h-3.5" /> <T v={RL.back} />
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
          <span className="flex items-center gap-2">
            {view.stale && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
            <T v={view.stale ? RL.staleNote : RL.editedNote} />
          </span>
          <span className="flex items-center gap-2">
            {view.stale && (
              <button type="button" onClick={onKeepCopy} className={`min-h-9 sm:min-h-0 px-3 py-1.5 rounded-lg ${chipClass}`}>
                <T v={RL.keep} />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (window.confirm(t(view.stale ? RL.confirmRebuild : RL.confirmDiscard))) {
                  onDiscardCopy();
                }
              }}
              className={`min-h-9 sm:min-h-0 px-3 py-1.5 rounded-lg flex items-center gap-1.5 ${chipClass}`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <T v={view.stale ? RL.rebuild : RL.discard} />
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
            className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-start ${mutedClass}`}
          >
            <span className="flex items-center gap-2">
              {needsLook > 0 && <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />}
              <T v={needsLook > 0 ? withN(RL.toReview, needsLook) : RL.howRead} />
            </span>
            {showReview ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          {showReview && (
            <ul className={`px-3 pb-2 space-y-1 ${mutedClass}`}>
              {notes.map((note, i) => (
                <li key={i} className="flex gap-2">
                  <span className={note.attention ? 'text-amber-500' : 'text-indigo-400'}>•</span>
                  <span>
                    <T v={note.message} />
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
            aria-label={fillAll(t(COPY_LABEL.edit), { mode: t(modeLabel) })}
            data-testid="reading-copy-editor"
            className={`w-full h-[55vh] min-h-72 bg-transparent uyghur-text leading-relaxed text-lg resize-y focus:outline-none cursor-text [unicode-bidi:plaintext] ${textClass}`}
          />
        </div>
      )}
      {editingCopy && (
        <p className={`mt-2 text-xs flex flex-wrap gap-x-2 ${mutedClass}`}>
          <T v={RL.typeHint} />
        </p>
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
            aria-label={fillAll(t(COPY_LABEL.edited), { mode: t(modeLabel) })}
          >
            {view.text}
          </div>
        ) : (
        <div
          dir="auto"
          lang="ug"
          className={`uyghur-text leading-relaxed text-lg whitespace-pre-wrap [unicode-bidi:plaintext] ${textClass}`}
          data-testid="reading-text"
          aria-label={fillAll(t(COPY_LABEL.plain), { mode: t(modeLabel) })}
        >
          {result.pieces.map((piece) => {
            if (piece.type === 'line') {
              return (
                <span key={`l${piece.index}`}>
                  {piece.text}
                  {editBreaks && piece.droppedHyphen && (
                    <span className="line-through opacity-50" aria-label={t(REMOVED_HYPHEN)}>{piece.droppedHyphen}</span>
                  )}
                </span>
              );
            }
            const joined = JOINED.has(piece.decision);
            const unsure = piece.reason === 'split-unsure' && !piece.overridden;
            const label = fillAll(t(BREAK_LABEL), {
              n: piece.from + 1,
              decision: t(DECISION_LABEL[piece.decision]),
              mine: piece.overridden ? t(YOUR_CHOICE) : '',
              next: t(describeNext(piece)),
            });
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
                        ? (darkMode ? 'bg-amber-500/25 text-amber-300 ring-1 ring-amber-500/50' : 'bg-amber-100 text-amber-900 ring-1 ring-amber-400')
                        : piece.overridden
                          ? 'bg-indigo-600 text-white'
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
  if (next === 'join-word') return { ug: 'سىزىقچىنى ئېلىپ بىر سۆزگە ئۇلاش', en: 'join into one word without the hyphen' };
  if (next === 'join-hyphen') return { ug: 'سىزىقچىنى قالدۇرۇپ ئۇلاش', en: 'join keeping the hyphen' };
  if (next === 'join') return { ug: 'قۇرلارنى ئۇلاش', en: 'join the lines' };
  return { ug: 'ئەسلى قۇر ئۈزۈلۈشىنى ساقلاش', en: 'keep the original line break' };
}

/** Plain-language notes for what the formatter did and what it left alone. */
export function reviewNotes(result) {
  const notes = [];
  for (const item of result.review) {
    switch (item.kind) {
      case 'columns':
        notes.push({
          message: result.direction === 'rtl'
            ? { ug: `${item.text} ئىستون دەپ ئوقۇلدى: ئوڭ ئىستون ئاۋۋال، ھەر ئىستون ئۈستىدىن ئاستىغا.`, en: `Read as ${item.text} columns, right column first, top to bottom within each.` }
            : { ug: `${item.text} ئىستون دەپ ئوقۇلدى: سول ئىستون ئاۋۋال، ھەر ئىستون ئۈستىدىن ئاستىغا.`, en: `Read as ${item.text} columns, left column first, top to bottom within each.` },
        });
        break;
      case 'columns-unsure':
        notes.push({ attention: true, message: { ug: 'بەتتە ئىستون ياكى يانمۇيان شېئىر بولۇشى مۇمكىن، ئەمما ئېنىق ئەمەس، شۇڭا ئەسلى ئوقۇش تەرتىپى ساقلاندى.', en: 'The page may have columns or side-by-side verse, but not clearly, so the original reading order was kept.' } });
        break;
      case 'no-layout':
        notes.push({ message: { ug: 'بۇ تېكىستنىڭ قۇر ئورۇنلىرى يوق (ياكى ئۇلارغا قۇرمۇقۇر ماس كەلمەيدۇ)، شۇڭا «ئاپتوماتىك» ئەسلى قۇرلارنى ساقلايدۇ. فورماتلاش ئۈچۈن «ماقالە / ھېكايە» ياكى «شېئىر» نى تاللاڭ.', en: 'This text has no line boxes (or no longer matches them line for line), so Auto keeps the original lines. Choose Article / Story or Poem to format it.' } });
        break;
      case 'unsure-block':
        notes.push({ attention: true, message: {
          ug: `${item.lines[0] + 1}–${item.lines[item.lines.length - 1] + 1}-قۇرلارنىڭ نەسىر ياكى شېئىر ئىكەنلىكى ئېنىق ئەمەس، شۇڭا ئۆز پېتى قالدى.`,
          en: `Lines ${item.lines[0] + 1}–${item.lines[item.lines.length - 1] + 1} are not clearly prose or verse, so they were kept as they are.`,
        } });
        break;
      case 'split-word':
        notes.push({ attention: true, message: { ug: 'بۆلۈنگەن سۆز بولۇشى مۇمكىن، ئىككى قۇردا قالدى:', en: 'Possible split word, kept on two lines:' }, quote: item.text });
        break;
      case 'isolated':
        notes.push({ attention: true, message: {
          ug: `ئارتۇقچە بەلگە ياكى سان ئايرىم قۇردا قالدى (${item.lines[0] + 1}-قۇر):`,
          en: `Stray mark or number kept on its own line (line ${item.lines[0] + 1}):`,
        }, quote: item.text });
        break;
      case 'stray-mark':
        notes.push({ attention: true, message: {
          ug: `ئارتۇقچە بەلگە ئورنىدا قالدى (${item.lines[0] + 1}-قۇر):`,
          en: `Stray mark left in place (line ${item.lines[0] + 1}):`,
        }, quote: item.text });
        break;
      default:
        break;
    }
  }
  return notes;
}

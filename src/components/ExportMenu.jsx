import { useEffect, useRef, useState } from 'react';
import { Download, FileText, FileDown, FileType, Hash, Database, Loader2 } from 'lucide-react';
import { useLanguage, useT } from '../i18n/language';
import { exportMenu as copy, fill } from '../content/ocr';

/**
 * Download menu: plain text, Word, Markdown, searchable PDF, and training data,
 * plus the formatted reading copy of the page while one is shown.
 *
 * Sits where the single download button was, with the same footprint; the
 * menu opens below it. Each item runs asynchronously (PDF pages are encoded,
 * line crops are cut) and shows its own spinner while it does.
 */
export default function ExportMenu({
  darkMode, onText, onDocx, onMarkdown, onPdf, onGroundTruth, canGroundTruth, pageCount,
  onFormattedText, formattedLabel,
}) {
  const t = useT();
  const { lang } = useLanguage();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(null);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => {
      if (!ref.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const run = async (id, action) => {
    setBusy(id);
    try {
      await action();
      setOpen(false);
    } finally {
      setBusy(null);
    }
  };

  const items = [
    {
      id: 'txt',
      icon: FileText,
      label: t(copy.text),
      hint: pageCount > 1 ? fill(t(copy.textAll), { n: pageCount }) : t(copy.textPlain),
      action: onText,
    },
    // The reading copy, offered only while one is shown, and named as such so
    // it is never mistaken for the OCR text.
    ...(onFormattedText ? [{
      id: 'formatted-txt',
      icon: FileText,
      label: t(copy.formatted),
      hint: fill(t(copy.formattedHint), { mode: t(formattedLabel) }),
      action: onFormattedText,
    }] : []),
    {
      id: 'docx',
      icon: FileType,
      label: t(copy.docx),
      hint: t(copy.docxHint),
      action: onDocx,
    },
    {
      id: 'md',
      icon: Hash,
      label: t(copy.md),
      hint: t(copy.mdHint),
      action: onMarkdown,
    },
    {
      id: 'pdf',
      icon: FileDown,
      label: t(copy.pdf),
      hint: t(copy.pdfHint),
      action: onPdf,
    },
    {
      id: 'gt',
      icon: Database,
      label: t(copy.gt),
      hint: canGroundTruth ? t(copy.gtHint) : t(copy.gtNeedsOcr),
      action: onGroundTruth,
      disabled: !canGroundTruth,
    },
  ];

  const buttonClass = darkMode ? 'bg-white/5 hover:bg-white/10 text-gray-400' : 'bg-slate-100 hover:bg-slate-200 text-slate-600';

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className={`p-2.5 rounded-xl transition-all ${open ? 'bg-indigo-500 text-white' : buttonClass}`}
        title={t(copy.download)}
        aria-label={t(copy.download)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Download className="w-4 h-4" />
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute z-30 mt-2 right-0 rtl:right-auto rtl:left-0 w-64 rounded-xl border p-1.5 shadow-2xl ${
            darkMode ? 'bg-slate-900 border-white/10' : 'bg-white border-slate-200'
          }`}
        >
          {items.map(({ id, icon: Icon, label, hint, action, disabled }) => (
            <button
              key={id}
              role="menuitem"
              disabled={disabled || busy !== null}
              onClick={() => run(id, action)}
              className={`w-full flex items-start gap-3 rounded-lg px-3 py-2.5 text-start transition-all disabled:opacity-50 ${
                darkMode ? 'hover:bg-white/5' : 'hover:bg-slate-50'
              }`}
            >
              {busy === id
                ? <Loader2 className="w-4 h-4 mt-0.5 animate-spin text-indigo-400 shrink-0" />
                : <Icon className="w-4 h-4 mt-0.5 text-indigo-400 shrink-0" />}
              <span className="min-w-0">
                <span lang={lang} className={`block text-sm ${lang === 'ug' ? 'uyghur-text' : ''} ${darkMode ? 'text-white' : 'text-slate-800'}`}>{label}</span>
                <span lang={lang} className={`block text-[11px] ${darkMode ? 'text-gray-500' : 'text-slate-500'}`}>{hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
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
/** Phone width: the menu becomes a sheet along the bottom of the screen. */
const PHONE = '(max-width: 639px)';
function useIsPhone() {
  return useSyncExternalStore(
    (listener) => {
      const query = window.matchMedia(PHONE);
      query.addEventListener('change', listener);
      return () => query.removeEventListener('change', listener);
    },
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
}

export default function ExportMenu({
  darkMode, onText, onDocx, onMarkdown, onPdf, onGroundTruth, canGroundTruth, pageCount,
  onFormattedText, formattedLabel,
}) {
  const t = useT();
  const { lang } = useLanguage();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(null);
  const ref = useRef(null);
  const menuRef = useRef(null);
  const buttonRef = useRef(null);
  const isPhone = useIsPhone();

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => {
      if (!ref.current?.contains(event.target) && !menuRef.current?.contains(event.target)) setOpen(false);
    };
    // Menu keys: arrows move between the items, Home/End jump to the ends,
    // Escape and Tab close it (Escape hands focus back to the button).
    const onKey = (event) => {
      const items = [...(menuRef.current?.querySelectorAll('[role=menuitem]:not([disabled])') ?? [])];
      const index = items.indexOf(document.activeElement);
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      } else if (event.key === 'Tab') {
        setOpen(false);
      } else if (items.length && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        const next = event.key === 'Home' ? 0
          : event.key === 'End' ? items.length - 1
            : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[next].focus();
      }
    };
    // Focus the first item when the menu opens.
    requestAnimationFrame(() => menuRef.current?.querySelector('[role=menuitem]:not([disabled])')?.focus());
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

  // On a phone the menu is a sheet along the bottom of the screen, rendered
  // into the body (a blurred card would otherwise hold a fixed element); from
  // 640px it drops down from the button.
  const menu = (
        <div
          ref={menuRef}
          role="menu"
          className={`fixed inset-x-3 bottom-3 z-[60] max-h-[70dvh] overflow-y-auto sm:overflow-visible sm:max-h-none sm:absolute sm:inset-x-auto sm:bottom-auto sm:mt-2 sm:right-0 sm:rtl:right-auto sm:rtl:left-0 sm:w-64 rounded-2xl sm:rounded-xl border p-1.5 shadow-2xl ${
            darkMode ? 'bg-slate-900 border-white/10' : 'bg-white border-slate-200'
          }`}
        >
          {items.map(({ id, icon: Icon, label, hint, action, disabled }) => (
            <button
              key={id}
              role="menuitem"
              tabIndex={-1}
              disabled={disabled || busy !== null}
              onClick={() => run(id, action)}
              className={`w-full flex items-start gap-3 rounded-lg px-3 py-3 sm:py-2.5 text-start transition-all disabled:opacity-50 ${
                darkMode ? 'hover:bg-white/5' : 'hover:bg-slate-50'
              }`}
            >
              {busy === id
                ? <Loader2 className="w-4 h-4 mt-0.5 animate-spin text-indigo-400 shrink-0" />
                : <Icon className="w-4 h-4 mt-0.5 text-indigo-400 shrink-0" />}
              <span className="min-w-0">
                <span lang={lang} className={`block text-sm ${lang === 'ug' ? 'uyghur-text' : ''} ${darkMode ? 'text-white' : 'text-slate-800'}`}>{label}</span>
                <span lang={lang} className={`block text-[11px] ${darkMode ? 'text-gray-400' : 'text-slate-600'}`}>{hint}</span>
              </span>
            </button>
          ))}
        </div>
  );

  return (
    <div className="relative" ref={ref}>
      <button
        ref={buttonRef}
        onClick={() => setOpen(!open)}
        className={`p-2.5 rounded-xl transition-all ${open ? 'bg-indigo-600 text-white' : buttonClass}`}
        title={t(copy.download)}
        aria-label={t(copy.download)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Download className="w-4 h-4" />
      </button>

      {open && !isPhone && menu}
      {open && isPhone && createPortal(
        <>
          <div className="fixed inset-0 z-50 bg-black/50" aria-hidden="true" />
          {menu}
        </>,
        document.body,
      )}
    </div>
  );
}

import { useRef } from 'react';
import { Keyboard, X } from 'lucide-react';
import { useDialogFocus } from '../ui/useDialogFocus';
import { textClass } from '../../ui/theme';
import { shortcuts } from '../../content/ocr';
import { T, useT } from '../../i18n/language';

/** The keyboard shortcuts dialog, opened from the header or with "?". */
export default function ShortcutsModal({ darkMode, onClose }) {
  const t = useT();
  const ref = useRef(null);
  useDialogFocus(ref);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        // Never taller than the screen: the title and close button stay in
        // place and the list scrolls (the bilingual rows wrap on phones).
        className={`w-full max-w-lg max-h-[calc(100dvh-2rem)] flex flex-col rounded-2xl p-6 focus:outline-none ${darkMode ? 'bg-slate-900 border border-white/10' : 'bg-white border border-slate-200'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4 shrink-0">
          <h2 id="shortcuts-title" className={`text-lg font-semibold flex items-center gap-2 ${textClass(darkMode)}`}>
            <Keyboard className="w-5 h-5 text-indigo-400" aria-hidden="true" />
            <T v={shortcuts.title} />
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(shortcuts.close)}
            className={`p-2 rounded-lg ${darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'}`}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <ul className="space-y-1 min-h-0 overflow-y-auto overscroll-contain -me-2 pe-2" data-testid="shortcuts-list">
          {shortcuts.items.map(({ key, ug, en }) => (
            <li key={key} className={`flex items-center justify-between gap-4 py-2 border-b ${darkMode ? 'border-white/5' : 'border-slate-100'}`}>
              <T v={{ ug, en }} className={`min-w-0 ${textClass(darkMode)}`} />
              <kbd dir="ltr" className={`shrink-0 px-2 py-1 rounded text-xs font-mono whitespace-pre ${darkMode ? 'bg-white/10 text-gray-200' : 'bg-slate-100 text-slate-700'}`}>{key}</kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

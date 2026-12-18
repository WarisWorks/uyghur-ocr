import { Keyboard, X } from 'lucide-react';
import { textClass, textMutedClass } from '../../ui/theme';
import { shortcuts } from '../../content/ocr';

/** The keyboard shortcuts dialog, opened from the header or with "?". */
export default function ShortcutsModal({ darkMode, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        // Never taller than the screen: the title and close button stay in
        // place and the list scrolls (the bilingual rows wrap on phones).
        className={`w-full max-w-lg max-h-[calc(100dvh-2rem)] flex flex-col rounded-2xl p-6 ${darkMode ? 'bg-slate-900 border border-white/10' : 'bg-white border border-slate-200'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4 shrink-0">
          <h2 id="shortcuts-title" className={`text-lg font-semibold flex items-center gap-2 ${textClass(darkMode)}`}>
            <Keyboard className="w-5 h-5 text-indigo-400" aria-hidden="true" />
            <span lang="ug" className="uyghur-text">{shortcuts.title.ug}</span>
            <span lang="en" className={`text-sm font-normal ${textMutedClass(darkMode)}`}>{shortcuts.title.en}</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={`${shortcuts.close.ug} · ${shortcuts.close.en}`}
            className={`p-2 rounded-lg ${darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'}`}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <ul className="space-y-1 min-h-0 overflow-y-auto overscroll-contain -me-2 pe-2" data-testid="shortcuts-list">
          {shortcuts.items.map(({ key, ug, en }) => (
            <li key={key} className={`flex items-center justify-between gap-4 py-2 border-b ${darkMode ? 'border-white/5' : 'border-slate-100'}`}>
              <span className="flex flex-col leading-tight min-w-0">
                <span lang="ug" className={`uyghur-text ${textClass(darkMode)}`}>{ug}</span>
                <span lang="en" dir="ltr" className={`text-xs text-right ${textMutedClass(darkMode)}`}>{en}</span>
              </span>
              <kbd dir="ltr" className={`shrink-0 px-2 py-1 rounded text-xs font-mono whitespace-pre ${darkMode ? 'bg-white/10 text-gray-200' : 'bg-slate-100 text-slate-700'}`}>{key}</kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

import { Keyboard, X } from 'lucide-react';
import { textClass, textMutedClass } from '../../ui/theme';

const SHORTCUTS = [
  { key: 'Ctrl + V', action: 'Paste image from clipboard' },
  { key: 'Ctrl + Enter', action: 'Process image (OCR)' },
  { key: 'Ctrl + C', action: 'Copy extracted text' },
  { key: 'Ctrl + S', action: 'Download text file' },
  { key: 'Ctrl + Z  /  Ctrl + Y', action: 'Undo / redo a change (outside the text box)' },
  { key: '[  /  ]', action: 'Previous / next page' },
  { key: '?', action: 'Show shortcuts' },
  { key: 'Esc', action: 'Close modals' },
];

/** The keyboard shortcuts dialog, opened from the header or with "?". */
export default function ShortcutsModal({ darkMode, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        className={`w-full max-w-md rounded-2xl p-6 ${darkMode ? 'bg-slate-900 border border-white/10' : 'bg-white border border-slate-200'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 id="shortcuts-title" className={`text-lg font-semibold flex items-center gap-2 ${textClass(darkMode)}`}>
            <Keyboard className="w-5 h-5 text-indigo-400" aria-hidden="true" />
            Keyboard Shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className={`p-2 rounded-lg ${darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'}`}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="space-y-3">
          {SHORTCUTS.map(({ key, action }) => (
            <div key={key} className={`flex items-center justify-between py-2 border-b ${darkMode ? 'border-white/5' : 'border-slate-100'}`}>
              <span className={textMutedClass(darkMode)}>{action}</span>
              <kbd className={`px-2 py-1 rounded text-xs font-mono ${darkMode ? 'bg-white/10' : 'bg-slate-100'}`}>{key}</kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

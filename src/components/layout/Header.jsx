import { Sparkles, WifiOff, CircleHelp, Keyboard, History, Sun, Moon, ScanText } from 'lucide-react';
import Link from '../../routing/Link';
import { ROUTES } from '../../routing/router';
import { header as copy } from '../../content/landing';
import { focusRing } from '../../ui/theme';

/**
 * The site header, the same on both pages. On the landing page it sits over
 * the hero video (`overlay`), as it always has; on the OCR page it is a
 * sticky bar above the tool.
 */
export default function Header({
  overlay, route, darkMode, isOnline, onGuide, onShortcuts, onHistory, onToggleTheme,
}) {
  const iconButton = `p-2.5 rounded-xl transition-all ${focusRing} focus-visible:ring-offset-0 ${darkMode ? 'hover:bg-white/10 text-white/70 hover:text-white' : 'hover:bg-black/10 text-slate-600 hover:text-slate-900'}`;
  const onOcr = route === 'ocr';

  return (
    <header
      className={overlay
        ? 'absolute top-0 left-0 right-0 z-40'
        : `sticky top-0 z-40 backdrop-blur-xl border-b ${darkMode ? 'bg-black/80 border-white/10' : 'bg-white/80 border-slate-200'}`}
    >
      <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to={ROUTES.home}
            className={`flex items-center gap-3 rounded-xl ${focusRing} focus-visible:ring-offset-0`}
            aria-label={copy.homeLink.en}
          >
            <span className="w-10 h-10 shrink-0 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl flex items-center justify-center shadow-lg">
              <Sparkles className="w-5 h-5 text-white" aria-hidden="true" />
            </span>
            <span className={`hidden min-[420px]:inline font-bold text-lg whitespace-nowrap ${darkMode ? 'text-white' : 'text-slate-900'}`}>Uyghur OCR</span>
          </Link>
          {!isOnline && (
            <span
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-amber-500/20 text-amber-300 border border-amber-500/30"
              title="You are offline. On-device OCR still works; the AI fallback needs a connection."
            >
              <WifiOff className="w-3 h-3" aria-hidden="true" />
              <span className="uyghur-text">تورسىز</span>
              <span className="opacity-70">Offline</span>
            </span>
          )}
        </div>

        <nav aria-label="Main" className="flex items-center gap-1 sm:gap-2">
          <Link
            to={ROUTES.ocr}
            aria-current={onOcr ? 'page' : undefined}
            className={`px-3 py-2 rounded-xl flex items-center gap-1.5 text-sm font-semibold transition-all border ${focusRing} focus-visible:ring-offset-0 ${
              onOcr
                ? 'border-indigo-500 bg-gradient-to-r from-indigo-600 to-purple-600 text-white'
                : darkMode ? 'border-white/20 bg-white/10 hover:bg-white/20 text-white' : 'border-black/10 bg-white/70 hover:bg-white text-slate-800'
            }`}
          >
            <ScanText className="w-4 h-4" aria-hidden="true" />
            <span className="uyghur-text hidden md:inline">{copy.ocrLink.ug}</span>
            <span>{copy.ocrLink.en}</span>
          </Link>
          <button
            type="button"
            onClick={onGuide}
            className={`px-3 py-2 rounded-xl flex items-center gap-1.5 text-sm font-medium transition-all border ${focusRing} focus-visible:ring-offset-0 ${darkMode ? 'border-white/20 bg-white/10 hover:bg-white/20 text-white' : 'border-black/10 bg-white/70 hover:bg-white text-slate-800'}`}
            title="How to use Uyghur OCR"
          >
            <CircleHelp className="w-4 h-4" aria-hidden="true" />
            <span className="uyghur-text">قوللانما</span>
            <span className="hidden sm:inline text-xs opacity-75">Guide</span>
          </button>
          <button
            type="button"
            onClick={onShortcuts}
            className={`${iconButton} hidden sm:block`}
            title="Keyboard Shortcuts (?)"
            aria-label="Keyboard shortcuts"
          >
            <Keyboard className="w-5 h-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onHistory}
            className={iconButton}
            title="History"
            aria-label="History"
          >
            <History className="w-5 h-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className={iconButton}
            title="Toggle Theme"
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {darkMode ? <Sun className="w-5 h-5" aria-hidden="true" /> : <Moon className="w-5 h-5" aria-hidden="true" />}
          </button>
        </nav>
      </div>
    </header>
  );
}

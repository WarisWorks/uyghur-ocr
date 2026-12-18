import { Sparkles, WifiOff, CircleHelp, Keyboard, History, Sun, Moon, ScanText } from 'lucide-react';
import Link from '../../routing/Link';
import { ROUTES } from '../../routing/router';
import { header as copy } from '../../content/landing';
import { focusRing } from '../../ui/theme';
import { T, useLanguage, useT } from '../../i18n/language';

/**
 * The site header, the same on both pages. On the landing page it sits over
 * the hero video (`overlay`); on the OCR page it is a sticky bar above the
 * tool. It carries the interface language switch.
 */
export default function Header({
  overlay, route, darkMode, isOnline, onGuide, onShortcuts, onHistory, onToggleTheme,
}) {
  const t = useT();
  const { lang, setLang } = useLanguage();
  const iconButton = `p-2.5 rounded-xl transition-all ${focusRing} focus-visible:ring-offset-0 ${darkMode ? 'hover:bg-white/10 text-white/70 hover:text-white' : 'hover:bg-black/10 text-slate-600 hover:text-slate-900'}`;
  const onOcr = route === 'ocr';
  const pill = `border ${darkMode ? 'border-white/20 bg-white/10 hover:bg-white/20 text-white' : 'border-black/10 bg-white/70 hover:bg-white text-slate-800'}`;

  return (
    <header
      className={overlay
        ? 'absolute top-0 left-0 right-0 z-40'
        : `sticky top-0 z-40 backdrop-blur-xl border-b ${darkMode ? 'bg-black/80 border-white/10' : 'bg-white/80 border-slate-200'}`}
    >
      <div className="max-w-6xl mx-auto px-3 sm:px-4 py-3 sm:py-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to={ROUTES.home}
            className={`flex items-center gap-3 rounded-xl ${focusRing} focus-visible:ring-offset-0`}
            // The visible name first, so voice control ("click Uyghur OCR") finds it.
            aria-label={`Uyghur OCR — ${t(copy.homeLink)}`}
          >
            <span className="w-10 h-10 shrink-0 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl flex items-center justify-center shadow-lg">
              <Sparkles className="w-5 h-5 text-white" aria-hidden="true" />
            </span>
            <span className={`hidden min-[460px]:inline font-bold text-lg whitespace-nowrap ${darkMode ? 'text-white' : 'text-slate-900'}`}>Uyghur OCR</span>
          </Link>
          {!isOnline && (
            <span
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-amber-500/20 text-amber-300 border border-amber-500/30"
              title={t(copy.offlineTitle)}
            >
              <WifiOff className="w-3 h-3" aria-hidden="true" />
              <T v={copy.offline} />
            </span>
          )}
        </div>

        <nav aria-label={t(copy.mainNav)} className="flex items-center gap-1 sm:gap-2">
          <Link
            to={ROUTES.ocr}
            aria-current={onOcr ? 'page' : undefined}
            className={`min-h-10 px-2.5 sm:px-3 py-2 rounded-xl flex items-center gap-1.5 text-sm font-semibold transition-all ${focusRing} focus-visible:ring-offset-0 ${
              onOcr ? 'border border-indigo-500 bg-gradient-to-r from-indigo-600 to-purple-600 text-white' : pill
            }`}
          >
            <ScanText className="w-4 h-4" aria-hidden="true" />
            <span className="hidden md:inline"><T v={copy.ocrLink} /></span>
            <span className="sr-only min-[400px]:not-sr-only md:hidden">OCR</span>
          </Link>
          <button
            type="button"
            onClick={onGuide}
            className={`min-h-10 min-w-10 px-2.5 sm:px-3 py-2 rounded-xl flex items-center justify-center gap-1.5 text-sm font-medium transition-all ${focusRing} focus-visible:ring-offset-0 ${pill}`}
            title={t(copy.guideTitle)}
          >
            <CircleHelp className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline"><T v={copy.guide} /></span>
          </button>

          {/* Interface language: one at a time. */}
          <div
            role="group"
            aria-label={`${copy.language.ug} · ${copy.language.en}`}
            className={`flex items-center rounded-xl p-0.5 text-xs font-semibold ${darkMode ? 'bg-white/10 border border-white/15' : 'bg-white/70 border border-black/10'}`}
            data-testid="language-switch"
          >
            {[
              { id: 'ug', label: 'ئۇ', title: 'ئۇيغۇرچە', className: 'uyghur-text text-sm leading-none' },
              { id: 'en', label: 'EN', title: 'English', className: '' },
            ].map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setLang(option.id)}
                aria-pressed={lang === option.id}
                title={option.title}
                lang={option.id}
                data-lang={option.id}
                className={`min-w-9 h-8 px-2 rounded-lg transition-colors ${focusRing} focus-visible:ring-offset-0 ${
                  lang === option.id
                    ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white'
                    : darkMode ? 'text-white/70 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className={option.className}>{option.label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onShortcuts}
            className={`${iconButton} hidden sm:block`}
            title={`${t(copy.shortcuts)} (?)`}
            aria-label={t(copy.shortcuts)}
          >
            <Keyboard className="w-5 h-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onHistory}
            className={iconButton}
            title={t(copy.history)}
            aria-label={t(copy.history)}
          >
            <History className="w-5 h-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className={iconButton}
            title={t(darkMode ? copy.toLight : copy.toDark)}
            aria-label={t(darkMode ? copy.toLight : copy.toDark)}
          >
            {darkMode ? <Sun className="w-5 h-5" aria-hidden="true" /> : <Moon className="w-5 h-5" aria-hidden="true" />}
          </button>
        </nav>
      </div>
    </header>
  );
}

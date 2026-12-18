import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { usePathname, routeFor, navigate, ROUTES } from './routing/router';
import { useDocumentMeta } from './routing/documentMeta';
import Header from './components/layout/Header';
import Footer from './components/layout/Footer';
import HomePage from './pages/HomePage';
import { loading as loadingCopy, header as headerCopy } from './content/landing';
import { T } from './i18n/language';

// The OCR page carries the engine (tesseract.js), pdf.js and the lexicon, so
// it is its own chunk, loaded only when /ocr is opened.
const OcrPage = lazy(() => import('./pages/OcrPage'));
// The Guide and the shortcuts dialog open on demand. They are fetched once
// the page is idle, so they still open at once (and offline), without
// weighing on the first screen.
const loadGuide = () => import('./components/Guide');
const loadShortcuts = () => import('./components/layout/ShortcutsModal');
const Guide = lazy(loadGuide);
const ShortcutsModal = lazy(loadShortcuts);
if (typeof window !== 'undefined') {
  const idle = window.requestIdleCallback ?? ((run) => setTimeout(run, 2000));
  idle(() => { loadGuide(); loadShortcuts(); });
}

/** The guide section named by the URL hash, '' for the guide's top, or null. */
function guideSectionFromHash() {
  const hash = typeof window === 'undefined' ? '' : window.location.hash.replace(/^#/, '');
  if (hash === 'guide') return '';
  return hash.startsWith('guide-') ? hash.slice('guide-'.length) : null;
}

function initialDarkMode() {
  try {
    const saved = localStorage.getItem('theme');
    return saved ? saved === 'dark' : true;
  } catch {
    return true;
  }
}

/**
 * The app shell: picks the page from the URL and owns what both pages share,
 * the header, footer, theme, Guide and shortcuts dialog.
 */
function App() {
  const route = routeFor(usePathname());
  const isHome = route === 'home';
  useDocumentMeta(route);

  const [darkMode, setDarkMode] = useState(initialDarkMode);
  const toggleTheme = () => {
    setDarkMode(!darkMode);
    localStorage.setItem('theme', !darkMode ? 'dark' : 'light');
  };

  // Offline indicator: on-device OCR keeps working, the AI fallback does not.
  const [isOnline, setIsOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const update = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  // History lives with the OCR tool; from the landing page the header's
  // History button opens the tool with the list showing.
  const [showHistory, setShowHistory] = useState(false);
  const openHistory = () => {
    setShowHistory(true);
    if (isHome) navigate(ROUTES.ocr);
  };

  const [showShortcuts, setShowShortcuts] = useState(false);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') setShowShortcuts(false);
      if (e.key === '?' && !e.shiftKey) setShowShortcuts(true);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // The guide lives at #guide (or #guide-<section>), so it can be linked to
  // and the back button closes it.
  const [guideSection, setGuideSection] = useState(() => guideSectionFromHash());
  useEffect(() => {
    const onHash = () => setGuideSection(guideSectionFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  // Opening adds one history entry, so Back closes the guide; moving between
  // its sections replaces that entry rather than adding more.
  const guideOpenedHere = useRef(false);
  const openGuide = useCallback((section) => {
    guideOpenedHere.current = true;
    window.location.hash = section ? `guide-${section}` : 'guide';
  }, []);
  const showGuideSection = (section) => {
    window.history.replaceState(window.history.state, '', `#guide-${section}`);
    setGuideSection(section);
  };
  const closeGuide = useCallback(() => {
    if (guideOpenedHere.current) {
      guideOpenedHere.current = false;
      window.history.back();
    } else {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      setGuideSection(null);
    }
  }, []);

  const header = (
    <Header
      overlay={isHome}
      route={route}
      darkMode={darkMode}
      isOnline={isOnline}
      onGuide={() => openGuide()}
      onShortcuts={() => setShowShortcuts(true)}
      onHistory={openHistory}
      onToggleTheme={toggleTheme}
    />
  );

  const bgClass = darkMode
    ? 'bg-black'
    : 'bg-gradient-to-br from-slate-100 to-indigo-100';

  return (
    <div className={`min-h-screen flex flex-col transition-colors duration-300 ${bgClass}`}>
      {/* Hidden until focused: the first Tab offers to jump past the header. */}
      <a
        href="#content"
        onClick={(event) => {
          event.preventDefault();
          const target = document.getElementById('content');
          target?.focus();
          target?.scrollIntoView({ block: 'start' });
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-[100] focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-indigo-700 focus:text-white focus:font-semibold focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-white"
      >
        <T v={headerCopy.skip} />
      </a>
      {isHome ? (
        <HomePage darkMode={darkMode} header={header} />
      ) : (
        <>
          {header}
          <Suspense
            fallback={(
              <main className={`flex-1 flex flex-col items-center justify-center gap-2 py-24 ${darkMode ? 'text-gray-400' : 'text-slate-600'}`} aria-busy="true">
                <Loader2 className="w-6 h-6 animate-spin text-indigo-400" aria-hidden="true" />
                <T v={loadingCopy} />
              </main>
            )}
          >
            <OcrPage
              darkMode={darkMode}
              isOnline={isOnline}
              openGuide={openGuide}
              showHistory={showHistory}
              setShowHistory={setShowHistory}
            />
          </Suspense>
        </>
      )}

      <Footer darkMode={darkMode} />

      <Suspense fallback={null}>
        {guideSection !== null && (
          <Guide section={guideSection} darkMode={darkMode} onClose={closeGuide} onSection={showGuideSection} />
        )}
        {showShortcuts && <ShortcutsModal darkMode={darkMode} onClose={() => setShowShortcuts(false)} />}
      </Suspense>
    </div>
  );
}

export default App;

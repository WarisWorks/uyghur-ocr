import { Upload, ChevronDown, Scan, ArrowRight } from 'lucide-react';
import Link from '../../routing/Link';
import { ROUTES } from '../../routing/router';
import { hero as copy } from '../../content/landing';

/**
 * The landing page hero, unchanged in look from the single-page site. Only
 * the button now opens the OCR page (→ instead of ↓), and a "Learn more"
 * link scrolls to the features.
 */
export default function Hero({ darkMode, header, onLearnMore }) {
  return (
    <section className="relative h-[70vh] min-h-[500px] w-full overflow-hidden">
      {/* Video Background */}
      <video
        key={darkMode ? 'dark' : 'light'}
        autoPlay
        loop
        muted
        playsInline
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover"
      >
        <source
          src={darkMode
            ? "https://pub-e996a69c756e4a53b179008287248f05.r2.dev/hero-27.mp4"
            : "https://pub-e996a69c756e4a53b179008287248f05.r2.dev/hero-13.mp4"
          }
          type="video/mp4"
        />
      </video>

      {/* Overlay */}
      <div className={`absolute inset-0 ${
        darkMode
          ? 'bg-gradient-to-b from-black/60 via-black/40 to-black'
          : 'bg-gradient-to-b from-white/40 via-white/20 to-white'
      }`} />

      {/* Header - positioned over video */}
      {header}

      {/* Hero Content */}
      <div className="relative z-10 h-full flex flex-col items-center justify-center text-center px-4 pt-16">
        <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full backdrop-blur-sm border text-xs mb-4 ${
          darkMode
            ? 'bg-white/10 border-white/20 text-white/90'
            : 'bg-black/10 border-black/20 text-slate-800'
        }`}>
          <Scan className="w-3.5 h-3.5" aria-hidden="true" />
          <span>AI-Powered Text Recognition</span>
        </div>

        <h1 className={`text-3xl md:text-5xl font-bold mb-3 leading-tight ${darkMode ? 'text-white' : 'text-slate-900'}`}>
          <span className="uyghur-text">رەسىمدىن تېكىست ئېلىش</span>
        </h1>

        <p className={`text-base md:text-lg mb-2 max-w-xl ${darkMode ? 'text-white/70' : 'text-slate-700'}`}>
          <span className="uyghur-text">ئۇيغۇرچە، ئەرەبچە، ئىنگلىزچە تېكىستنى ئاپتوماتىك تونۇش</span>
        </p>

        <p className={`text-sm mb-6 max-w-md ${darkMode ? 'text-white/50' : 'text-slate-600'}`}>
          Extract text from images and PDFs instantly — on your device, even offline
        </p>

        <Link
          to={ROUTES.ocr}
          className="group px-8 py-4 rounded-xl font-semibold flex items-center gap-3 transition-all duration-300 hover:scale-[1.02] hover:-translate-y-0.5 bg-slate-900 text-white border border-slate-900/80 hover:bg-slate-800 hover:border-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
        >
          <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center border border-white/20">
            <Upload className="w-5 h-5" aria-hidden="true" />
          </span>
          <span className="flex flex-col items-start">
            <span className="uyghur-text text-lg">باشلاش</span>
            <span className="text-xs text-white/70 font-normal">Get Started</span>
          </span>
          <ArrowRight className="w-5 h-5 ml-2 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>

        <a
          href="#features"
          onClick={onLearnMore}
          className={`mt-4 px-3 py-1.5 rounded-lg text-sm inline-flex items-center gap-2 underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
            darkMode ? 'text-white/70 hover:text-white' : 'text-slate-700 hover:text-slate-900'
          }`}
        >
          <span className="uyghur-text">{copy.learnMore.ug}</span>
          <span>{copy.learnMore.en}</span>
        </a>
      </div>

      {/* Scroll indicator */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 animate-bounce" aria-hidden="true">
        <ChevronDown className={`w-6 h-6 ${darkMode ? 'text-white/40' : 'text-slate-400'}`} />
      </div>
    </section>
  );
}

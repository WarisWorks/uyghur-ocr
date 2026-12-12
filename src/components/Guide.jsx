import { useEffect, useRef } from 'react';
import {
  X, Upload, SlidersHorizontal, ScanText, PencilLine, SpellCheck, BookOpenText, Languages, FileDown,
  Sparkles, WifiOff, Lightbulb, ScanLine, Wand2, Newspaper, Feather, Undo, Redo, Undo2, ImagePlus,
  Camera, FileText, Keyboard, History, ArrowRight,
} from 'lucide-react';

/**
 * The feature guide, opened from the header (#guide) or from a "What is
 * this?" link (#guide-<section>).
 *
 * Uyghur first, English beneath. The Uyghur is a DRAFT for review by a native
 * speaker, like the other Uyghur labels in the app.
 */

/** One step in the quick start. */
const QUICK_START = [
  { icon: Upload, ug: 'رەسىم ياكى PDF يۈكلەڭ', en: 'Upload a photo, scan or PDF' },
  { icon: ScanText, ug: '«تېكىست ئېلىش» نى بېسىڭ', en: 'Press “Extract text”' },
  { icon: PencilLine, ug: 'خاتالىقنى تۈزىتىڭ', en: 'Fix any mistakes' },
  { icon: FileDown, ug: 'چۈشۈرۈڭ ياكى كۆچۈرۈڭ', en: 'Download or copy' },
];

const READING_MODES = [
  {
    icon: ScanLine,
    ug: 'ئەسلى',
    en: 'Original',
    whatUg: 'تېكىست رەسىمدىكىدەك قۇرمۇقۇر قالىدۇ. تۈزىتىش ئۈچۈن ئەڭ ياخشى.',
    whatEn: 'Line for line, exactly as recognised. Best for correcting.',
    sample: 'ئادەم بۇ دۇنيادا ياخشىراق\nياشىشى ئۈچۈن چوقۇم ئوقۇ-\nشى كېرەك.',
  },
  {
    icon: Wand2,
    ug: 'ئاپتوماتىك',
    en: 'Auto',
    whatUg: 'ماقالىنى ئابزاسقا قوشىدۇ، شېئىرنى ئۆز پېتى قالدۇرىدۇ. ئېنىق بولمىسا ئۆزگەرتمەيدۇ.',
    whatEn: 'Joins clear prose, keeps verse and anything it is unsure of.',
    sample: null,
  },
  {
    icon: Newspaper,
    ug: 'ماقالە / ھېكايە',
    en: 'Article / Story',
    whatUg: 'قۇرلارنى ئابزاسقا ئۇلايدۇ، قۇر ئاخىرىدىكى سىزىقچىنى ئېلىۋېتىدۇ.',
    whatEn: 'Joins wrapped lines into paragraphs and removes line-end hyphens.',
    sample: 'ئادەم بۇ دۇنيادا ياخشىراق ياشىشى ئۈچۈن چوقۇم ئوقۇشى كېرەك.',
  },
  {
    icon: Feather,
    ug: 'شېئىر',
    en: 'Poem',
    whatUg: 'ھەر مىسرا ۋە كۇپلېتلار ئارىسىدىكى بوشلۇق ساقلىنىدۇ.',
    whatEn: 'Keeps every verse line and the gaps between stanzas.',
    sample: 'ئەقىل كۆركى تىلدۇر، بۇ تىل كۆركى سۆز،\nكىشى كۆركى يۈزدۇر، بۇ يۈز كۆركى كۆز.',
  },
];

const SECTIONS = [
  {
    id: 'upload',
    icon: Upload,
    ug: 'يۈكلەش',
    en: 'Upload',
    items: [
      { icon: ImagePlus, ug: 'رەسىمنى سۆرەپ تاشلاڭ، تاللاڭ ياكى Ctrl+V بىلەن چاپلاڭ.', en: 'Drag an image in, choose one, or paste it with Ctrl+V.' },
      { icon: Camera, ug: 'تېلېفوندا «كامېرا» بىلەن بىۋاسىتە رەسىمگە ئالالايسىز.', en: 'On a phone, take a photo directly with Camera.' },
      { icon: FileText, ug: 'PDF ياكى بىر قانچە رەسىم يۈكلىسىڭىز، ھەر بىرى ئايرىم بەت بولىدۇ.', en: 'A PDF or several images become pages you can read one by one or all at once.' },
    ],
  },
  {
    id: 'cleanup',
    icon: SlidersHorizontal,
    ug: 'رەسىمنى تازىلاش',
    en: 'Image cleanup',
    items: [
      { ug: 'تونۇشتىن بۇرۇن رەسىم ئاپتوماتىك تۈزلىنىدۇ، قىيسىقلىقى توغرىلىنىدۇ، تېكىست ئېنىقلىنىدۇ.', en: 'Before reading, the image is straightened and the text sharpened automatically.' },
      { ug: '«ئاپتوماتىك» كۆپىنچە ياخشى. نەتىجە ناچار بولسا «سكانېر»، «فوتو» ياكى «ئېكران» نى سىناپ بېقىڭ.', en: 'Auto is usually best. If a page reads badly, try Scan, Photo or Screen.' },
      { ug: 'يورۇقلۇق، سېلىشتۇرما ۋە ئايلاندۇرۇش تەڭشەكلىرىمۇ بار.', en: 'Brightness, contrast and rotation can be adjusted by hand.' },
    ],
  },
  {
    id: 'read',
    icon: ScanText,
    ug: 'تېكىست ئېلىش',
    en: 'Extract text',
    items: [
      { ug: 'تونۇش پۈتۈنلەي ئۈسكۈنىڭىزدە بولىدۇ: رەسىم ھېچقاياققا يوللانمايدۇ.', en: 'Recognition runs on your device: your image is not uploaded anywhere.' },
      { ug: 'ئۇيغۇرچە، ئەرەبچە ۋە ئىنگلىزچىنى تونۇيدۇ. تىلنى تاللاپ بېرىڭ.', en: 'Reads Uyghur, Arabic and English. Choose the language first.' },
      { ug: 'ئۆتكۈزۈۋېتىلگەن قۇرلار، شېئىر نومۇرلىرى ۋە ماۋزۇلار قايتا ئوقۇلىدۇ.', en: 'Lines the first pass skipped, verse numbers and headings are read again automatically.' },
    ],
  },
  {
    id: 'edit',
    icon: PencilLine,
    ug: 'تەھرىرلەش',
    en: 'Edit',
    items: [
      { icon: PencilLine, ug: 'نەتىجە رامكىسىنى چېكىپ، خۇددى خاتىرە دەپتىرىدەك بىۋاسىتە يېزىڭ.', en: 'Click the result box and type, like any text editor.' },
      { icon: Undo, ug: '«ئەمەلدىن قالدۇرۇش» ئاخىرقى ئۆزگەرتىشنى بىكار قىلىدۇ.', en: 'Undo takes back the last change.' },
      { icon: Redo, ug: '«قايتا ئىشلىتىش» بىكار قىلىنغاننى قايتۇرىدۇ.', en: 'Redo brings it back.' },
      { icon: ScanText, ug: '«رەسىم ئۈستىدە تۈزىتىش»: ھەر بىر سۆز رەسىمدىكى ئورنى بىلەن كۆرسىتىلىدۇ؛ ئىشەنچسىز سۆزلەر رەڭلىك.', en: 'Fix on image shows every word on the page; doubtful words are highlighted.' },
      { icon: Undo2, ug: '«ئەسلى نەتىجىگە قايتۇرۇش» بارلىق تۈزىتىشنى ئۆچۈرۈپ، تونۇلغان تېكىستنى قايتۇرىدۇ.', en: 'Restore discards your edits and brings back the recognised text.' },
    ],
  },
  {
    id: 'check',
    icon: SpellCheck,
    ug: 'تېكىست تەكشۈرۈش',
    en: 'Text check',
    items: [
      { ug: 'ئىملا خاتالىقلىرى ۋە OCR دا ئوخشاش كۆرۈنىدىغان ھەرپلەر (ە/ھ، ى/ي، ۇ/ۈ) تېپىلىدۇ.', en: 'Finds spelling slips and letters OCR confuses (ە/ھ, ى/ي, ۇ/ۈ).' },
      { ug: 'تەۋسىيەنى بىر چېكىپ قوبۇل قىلىڭ، ياكى «توغرا» دەپ شەخسىي لۇغەتكە قوشۇڭ.', en: 'Accept a suggestion with one click, or add a correct word to your own dictionary.' },
    ],
  },
  {
    id: 'reading',
    icon: BookOpenText,
    ug: 'ئوقۇشقا ماسلاشتۇرۇش',
    en: 'Format for reading',
    intro: {
      ug: 'كىتاب بېتىدە قۇرلار بەت كەڭلىكىدە ئۈزۈلىدۇ. بۇ ئىقتىدار ئوقۇشقا قۇلايلىق نۇسخا تەييارلايدۇ؛ ئەسلى تېكىست ئۆزگەرمەيدۇ.',
      en: 'A printed page breaks lines at the edge of the page. This makes a reading copy that flows; the recognised text itself is not changed.',
    },
    modes: true,
  },
  {
    id: 'script',
    icon: Languages,
    ug: 'يېزىق ئالماشتۇرۇش',
    en: 'Change script',
    items: [
      { ug: 'نەتىجىنى ئەرەب يېزىقى (UEY)، لاتىن يېزىقى (ULY) ياكى كىرىل يېزىقى (USY) غا ئالماشتۇرالايسىز.', en: 'Show the result in Arabic (UEY), Latin (ULY) or Cyrillic (USY) script.' },
    ],
  },
  {
    id: 'export',
    icon: FileDown,
    ug: 'چۈشۈرۈش',
    en: 'Export',
    items: [
      { ug: 'Text (.txt): ئاددىي تېكىست.', en: 'Text (.txt): plain text.' },
      { ug: 'Word (.docx) ۋە Markdown: ماۋزۇ، ئابزاس ۋە جەدۋەل ساقلىنىدۇ.', en: 'Word (.docx) and Markdown: headings, paragraphs and tables kept.' },
      { ug: 'Searchable PDF: بەت رەسىمى ئۆز پېتى، ئەمما ئىچىدىن ئىزدىگىلى ۋە كۆچۈرگىلى بولىدۇ.', en: 'Searchable PDF: looks like the scan, but you can search and copy its text.' },
      { ug: 'Training data: OCR مودېلىنى تەربىيىلەش ئۈچۈن قۇر رەسىملىرى.', en: 'Training data: line images for improving the OCR model.' },
    ],
  },
  {
    id: 'ai',
    icon: Sparkles,
    ug: 'AI بىلەن ئوقۇش',
    en: 'Read with AI',
    items: [
      { ug: 'بەت ناچار ئوقۇلسا، AI ئارقىلىق قايتا ئوقۇتۇش تاللىمىسى چىقىدۇ. ئۇ پەقەت سىز باسقاندا ئىشلەيدۇ ۋە تور تەلەپ قىلىدۇ.', en: 'When a page reads poorly you are offered an AI read. It only runs when you press it, and needs a connection.' },
    ],
  },
  {
    id: 'offline',
    icon: WifiOff,
    ug: 'تورسىز ۋە تارىخ',
    en: 'Offline and history',
    items: [
      { icon: WifiOff, ug: 'بىر قېتىم ئاچقاندىن كېيىن، تورسىزمۇ ئىشلەيدۇ. ئۇنى ئەپ سۈپىتىدە ئورنىتالايسىز.', en: 'After the first visit it works offline, and can be installed as an app.' },
      { icon: History, ug: 'ئىلگىرىكى نەتىجىلەر «تارىخ» تا ساقلىنىدۇ (پەقەت ئۈسكۈنىڭىزدە).', en: 'Past results are kept in History, on your device only.' },
      { icon: Keyboard, ug: 'تېزلەتمە كۇنۇپكىلارنى كۆرۈش ئۈچۈن ? نى بېسىڭ.', en: 'Press ? to see keyboard shortcuts.' },
    ],
  },
];

const TIPS = [
  { ug: 'بەتنى تۈز ۋە يورۇق يەردە رەسىمگە ئېلىڭ؛ سايە چۈشمىسۇن.', en: 'Photograph the page flat and in even light, without shadows.' },
  { ug: 'بىر رەسىمدە بىر بەت بولسۇن، بەتنىڭ ھەممىسى كۆرۈنسۇن.', en: 'One page per photo, with the whole page in frame.' },
  { ug: 'خەت ئۇششاق بولسا، يېقىنراق ئېلىڭ.', en: 'If the print is small, move closer.' },
];

export default function Guide({ section, darkMode, onClose, onSection }) {
  const panelRef = useRef(null);

  // Jump to the asked-for section, and close on Escape.
  useEffect(() => {
    const target = section ? document.getElementById(`guide-${section}`) : null;
    if (target) target.scrollIntoView({ block: 'start' });
    else panelRef.current?.scrollTo({ top: 0 });
    panelRef.current?.focus();
  }, [section]);

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  const text = darkMode ? 'text-white' : 'text-slate-900';
  const muted = darkMode ? 'text-gray-400' : 'text-slate-500';
  const card = darkMode ? 'bg-white/5 border-white/10' : 'bg-white border-slate-200';
  const chip = darkMode ? 'bg-white/5 hover:bg-white/10 border-white/10 text-gray-200' : 'bg-white hover:bg-indigo-50 border-slate-200 text-slate-700';

  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-title"
      className={`fixed inset-0 z-50 overflow-y-auto overscroll-contain focus:outline-none ${darkMode ? 'bg-slate-950' : 'bg-slate-50'}`}
    >
      <header className={`sticky top-0 z-10 border-b backdrop-blur ${darkMode ? 'bg-slate-950/90 border-white/10' : 'bg-slate-50/90 border-slate-200'}`}>
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <h2 id="guide-title" className={`flex items-center gap-2.5 ${text}`}>
            <BookOpenText className="w-6 h-6 text-indigo-400" />
            <span className="uyghur-text text-xl font-bold">قوللانما</span>
            <span className={`text-sm ${muted}`}>Guide</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            className={`min-h-11 px-4 rounded-xl border flex items-center gap-2 text-sm font-medium ${chip}`}
          >
            <X className="w-4 h-4" />
            <span className="uyghur-text">تاقاش</span>
            <span className="text-xs opacity-70">Close</span>
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6 space-y-6" dir="rtl">
        {/* Quick start */}
        <section aria-labelledby="guide-start" className={`rounded-2xl border p-5 ${card}`}>
          <h3 id="guide-start" className={`mb-4 ${text}`}>
            <span className="uyghur-text text-lg font-bold block">تۆت قەدەمدە باشلاڭ</span>
            <span className={`text-sm ${muted}`} dir="ltr">Start in four steps</span>
          </h3>
          <ol className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {QUICK_START.map((step, i) => (
              <li key={step.en} className={`relative rounded-xl border p-3 text-center ${darkMode ? 'border-white/10 bg-black/20' : 'border-slate-200 bg-slate-50'}`}>
                <span className="absolute top-2 start-2 w-6 h-6 rounded-full bg-indigo-500 text-white text-xs font-bold flex items-center justify-center">{i + 1}</span>
                <step.icon className="w-7 h-7 mx-auto mb-2 text-indigo-400" aria-hidden="true" />
                <span className={`uyghur-text block text-sm font-semibold ${text}`}>{step.ug}</span>
                <span className={`block text-xs mt-0.5 ${muted}`} dir="ltr">{step.en}</span>
              </li>
            ))}
          </ol>
        </section>

        {/* Contents */}
        <nav aria-label="Guide contents" className="flex flex-wrap gap-2">
          {SECTIONS.map((s) => (
            <a
              key={s.id}
              href={`#guide-${s.id}`}
              onClick={(event) => {
                if (!onSection) return;
                event.preventDefault();
                onSection(s.id);
              }}
              className={`px-3 py-2 rounded-xl border text-sm flex items-center gap-1.5 ${chip}`}
            >
              <s.icon className="w-4 h-4 text-indigo-400" aria-hidden="true" />
              <span className="uyghur-text">{s.ug}</span>
            </a>
          ))}
        </nav>

        {SECTIONS.map((s) => (
          <section key={s.id} id={`guide-${s.id}`} aria-labelledby={`guide-h-${s.id}`} className={`scroll-mt-20 rounded-2xl border p-5 ${card}`}>
            <h3 id={`guide-h-${s.id}`} className={`mb-3 flex items-center gap-3 ${text}`}>
              <span className="w-10 h-10 rounded-xl bg-indigo-500/15 flex items-center justify-center shrink-0">
                <s.icon className="w-5 h-5 text-indigo-400" aria-hidden="true" />
              </span>
              <span className="flex flex-col leading-tight">
                <span className="uyghur-text text-lg font-bold">{s.ug}</span>
                <span className={`text-sm ${muted}`} dir="ltr">{s.en}</span>
              </span>
            </h3>

            {s.intro && (
              <p className="mb-4">
                <span className={`uyghur-text block leading-relaxed ${text}`}>{s.intro.ug}</span>
                <span className={`block text-sm mt-1 ${muted}`} dir="ltr">{s.intro.en}</span>
              </p>
            )}

            {s.items && (
              <ul className="space-y-3">
                {s.items.map((item) => {
                  const Icon = item.icon ?? ArrowRight;
                  return (
                    <li key={item.en} className="flex items-start gap-3">
                      <Icon className="w-4 h-4 mt-1.5 shrink-0 text-indigo-400 rtl:-scale-x-100" aria-hidden="true" />
                      <span>
                        <span className={`uyghur-text block leading-relaxed ${text}`}>{item.ug}</span>
                        <span className={`block text-sm ${muted}`} dir="ltr">{item.en}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}

            {s.modes && (
              <div className="grid sm:grid-cols-2 gap-3">
                {READING_MODES.map((m) => (
                  <div key={m.en} className={`rounded-xl border p-4 ${darkMode ? 'border-white/10 bg-black/20' : 'border-slate-200 bg-slate-50'}`}>
                    <div className={`flex items-center gap-2 mb-2 ${text}`}>
                      <m.icon className="w-5 h-5 text-indigo-400" aria-hidden="true" />
                      <span className="uyghur-text font-semibold">{m.ug}</span>
                      <span className={`text-xs ${muted}`} dir="ltr">{m.en}</span>
                    </div>
                    <p className={`uyghur-text text-sm leading-relaxed ${text}`}>{m.whatUg}</p>
                    <p className={`text-xs mt-1 ${muted}`} dir="ltr">{m.whatEn}</p>
                    {m.sample && (
                      <pre className={`uyghur-text mt-3 whitespace-pre-wrap rounded-lg p-3 text-sm leading-relaxed font-[inherit] ${darkMode ? 'bg-black/40 text-gray-200' : 'bg-white text-slate-700 border border-slate-200'}`}>{m.sample}</pre>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        ))}

        {/* Tips */}
        <section aria-labelledby="guide-tips" className={`rounded-2xl border p-5 ${darkMode ? 'bg-amber-500/10 border-amber-500/30' : 'bg-amber-50 border-amber-200'}`}>
          <h3 id="guide-tips" className={`mb-3 flex items-center gap-2 ${text}`}>
            <Lightbulb className="w-5 h-5 text-amber-400" aria-hidden="true" />
            <span className="uyghur-text text-lg font-bold">ياخشى نەتىجە ئۈچۈن</span>
            <span className={`text-sm ${muted}`} dir="ltr">For the best results</span>
          </h3>
          <ul className="space-y-2">
            {TIPS.map((tip) => (
              <li key={tip.en}>
                <span className={`uyghur-text block ${text}`}>{tip.ug}</span>
                <span className={`block text-sm ${muted}`} dir="ltr">{tip.en}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="text-center pb-6">
          <button
            type="button"
            onClick={onClose}
            className="min-h-12 px-6 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-semibold inline-flex items-center gap-2 shadow-lg shadow-indigo-500/25"
          >
            <span className="uyghur-text">باشلايلى</span>
            <span className="text-sm opacity-80">Get started</span>
          </button>
        </div>
      </main>
    </div>
  );
}

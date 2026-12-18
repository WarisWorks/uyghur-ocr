/**
 * Labels of the OCR page's workspace (tabs and buttons), in one place for
 * review. Each entry is { ug, en }: Uyghur first, English second.
 *
 * DRAFT — the Uyghur is for native-speaker review.
 */

/** Tabs of the document pane (the text side). */
export const docTabs = {
  text: { ug: 'تېكىست', en: 'Text' },
  readingCopy: { ug: 'ئوقۇش نۇسخىسى', en: 'Reading copy' },
  flagged: { ug: 'خاتا سۆزلەر', en: 'Flagged words' },
  original: { ug: 'ئەسلى رەسىم', en: 'Original image' },
  compare: { ug: 'سېلىشتۇرۇش', en: 'Compare' },
};

/** Tabs of the tools pane, in the order of the work. */
export const toolTabs = {
  spelling: { ug: 'ئىملا تەكشۈرۈش', en: 'Spelling check' },
  quick: { ug: 'تېز تەكشۈرۈش', en: 'Quick check' },
  format: { ug: 'ئوقۇش شەكلى', en: 'Reading format' },
  ai: { ug: 'سۈنئىي ئەقىل', en: 'AI reading' },
};

/** The source bar's buttons. */
export const sourceBar = {
  readAgain: { ug: 'قايتا ئوقۇش', en: 'Read again' },
  allPages: { ug: 'بارلىق بەتلەر', en: 'All pages' },
  thisPage: { ug: 'بۇ بەت', en: 'This page' },
};

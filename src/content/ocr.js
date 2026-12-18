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

/** The keyboard shortcuts dialog. */
export const shortcuts = {
  title: { ug: 'قىسقا كۇنۇپكىلار', en: 'Keyboard shortcuts' },
  close: { ug: 'يېپىش', en: 'Close' },
  items: [
    { key: 'Ctrl + V', ug: 'رەسىمنى چاپلاش', en: 'Paste an image from the clipboard' },
    { key: 'Ctrl + Enter', ug: 'تېكىست ئېلىش (OCR)', en: 'Read the page (OCR)' },
    { key: 'Ctrl + C', ug: 'تېكىستنى كۆچۈرۈش', en: 'Copy the extracted text' },
    { key: 'Ctrl + S', ug: 'تېكىست ھۆججىتىنى چۈشۈرۈش', en: 'Download the text file' },
    { key: 'Ctrl + Z  /  Ctrl + Y', ug: 'ئەمەلدىن قالدۇرۇش / قايتا ئىشلىتىش', en: 'Undo / redo a change (outside the text box)' },
    { key: '[  /  ]', ug: 'ئالدىنقى / كېيىنكى بەت', en: 'Previous / next page' },
    { key: '?', ug: 'قىسقا كۇنۇپكىلارنى كۆرسىتىش', en: 'Show the shortcuts' },
    { key: 'Esc', ug: 'كۆزنەكنى يېپىش', en: 'Close dialogs' },
  ],
};

/** The legend of the Flagged view: what the two kinds of marks mean. */
export const flaggedLegend = {
  spelling: { ug: 'ئىملا خاتالىقى', en: 'Misspelled (Imla)' },
  unsure: { ug: 'ئىشەنچسىز ئوقۇلغان', en: 'Unsure reading' },
  unsureHint: {
    ug: 'سېرىق سۆزنى چېكىپ تېكىستتە تۈزىتىڭ',
    en: 'Click an amber word to fix it in the text',
  },
  runCheck: {
    ug: 'ئىملا تەكشۈرۈش خاتا يېزىلغان سۆزلەرنىمۇ بەلگىلەيدۇ',
    en: 'Run the spelling check to also mark misspelled words',
  },
};

/** Image Tools: straighten a photographed page. */
export const straighten = {
  label: { ug: 'بەتنى تۈزلەش', en: 'Straighten page' },
  hint: {
    ug: 'يانتۇ تارتىلغان بەتنى تېپىپ تۈز قىلىدۇ',
    en: 'Finds a page photographed at an angle and flattens it',
  },
  on: { ug: 'ئاپتوماتىك', en: 'Auto' },
  off: { ug: 'تاقاق', en: 'Off' },
  done: { ug: 'بەت تۈزلەندى', en: 'page straightened' },
};

/** Reading only part of the page. */
export const area = {
  select: { ug: 'بىر قىسمىنى تاللاش', en: 'Select an area to read' },
  hint: { ug: 'ئوقۇيدىغان قىسمىنى بەت ئۈستىدە سىزىپ تاللاڭ', en: 'Drag on the page to choose the part to read' },
  done: { ug: 'تامام', en: 'Done' },
  cancel: { ug: 'بىكار قىلىش', en: 'Cancel' },
  selected: { ug: 'پەقەت تاللانغان قىسمى ئوقۇلىدۇ', en: 'Only the selected area will be read' },
  change: { ug: 'ئۆزگەرتىش', en: 'Change area' },
  whole: { ug: 'پۈتۈن بەتنى ئوقۇش', en: 'Read the whole page' },
};

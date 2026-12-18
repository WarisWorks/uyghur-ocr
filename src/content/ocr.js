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

/**
 * The rest of the OCR page's interface (stage 1 of the language switch:
 * the page, the source card, Image Tools, the toolbar, the history list).
 */
export const ui = {
  pick: { ug: 'تىل تاللاڭ ۋە رەسىم يۈكلەڭ', en: 'Select language and upload images or a PDF' },
  pasteHint: { ug: 'Ctrl+V بىلەن چاپلاڭ', en: 'Ctrl+V to paste' },
  textLanguage: { ug: 'تېكىستنىڭ تىلى', en: 'Language of the text' },
  opening: { ug: 'ھۆججەت ئېچىلىۋاتىدۇ…', en: 'Opening file…' },
  imageTools: { ug: 'رەسىم قوراللىرى', en: 'Image Tools' },
  remove: { ug: 'بۇ ھۆججەتنى چىقىرىۋېتىش', en: 'Remove this file' },
  enhance: { ug: 'تازىلاش', en: 'Enhance' },
  layout: { ug: 'تېكىست ئورۇنلاشتۇرۇلۇشى', en: 'Text layout' },
  brightness: { ug: 'يورۇقلۇق', en: 'Brightness' },
  contrast: { ug: 'سېلىشتۇرما', en: 'Contrast' },
  rotation: { ug: 'ئايلاندۇرۇش', en: 'Rotation' },
  extract: { ug: 'تېكىست ئېلىش', en: 'Extract text' },
  allPages: { ug: 'بارلىق بەتلەر', en: 'All pages' },
  thisPage: { ug: 'بۇ بەت', en: 'This page' },
  page: { ug: 'بەت', en: 'Page' },
  readAll: { ug: 'ھەممە بەتنى قايتا ئوقۇش', en: 'Read every page again' },
  readOne: { ug: 'پەقەت كۆرۈنۈۋاتقان بەتنى ئوقۇش (Ctrl+Enter)', en: 'Read only the page on screen (Ctrl+Enter)' },
  readAgainTitle: {
    ug: 'بەتنى قايتا ئوقۇش (Ctrl+Enter)، مەسىلەن تىل ياكى رەسىم قوراللىرى ئۆزگەرگەندىن كېيىن',
    en: 'Read the page again (Ctrl+Enter), e.g. after changing the language or Image Tools',
  },
  pageRead: { ug: 'بەت ئوقۇلدى', en: 'Page read' },
  pagesRead: { ug: '{done} / {total} بەت ئوقۇلدى', en: '{done} of {total} pages read' },
  showOriginalPage: { ug: 'ئەسلى بەتنى كۆرسىتىش', en: 'Show the original page' },
  showProcessed: { ug: 'تازىلانغاننى كۆرسىتىش', en: 'Show processed' },
  showOriginal: { ug: 'ئەسلىنى كۆرسىتىش', en: 'Show original' },
  engineSees: { ug: 'تونۇش قورالى كۆرىدىغىنى', en: 'What the OCR engine sees' },
  enhancedAs: { ug: 'تازىلاش ئۇسۇلى:', en: 'Enhanced as' },
  straightenedBy: { ug: 'تۈزلەندى', en: 'straightened' },
  stepsApplied: { ug: '{n} قەدەم ئىشلىتىلدى', en: '{n} steps applied' },
  rendering: { ug: '{n}-بەت كۆرسىتىلىۋاتىدۇ…', en: 'Rendering page {n}…' },
  noImage: { ug: 'بۇ بەتنىڭ رەسىمى تارىختا ساقلانمىغان', en: 'Image not kept in history for this page' },
  notReadYet: { ug: '{n}-بەت تېخى ئوقۇلمىدى.', en: 'Page {n} has not been read yet.' },
  result: { ug: 'نەتىجە', en: 'Result' },
  words: { ug: '{n} سۆز', en: '{n} words' },
  chars: { ug: '{n} ھەرپ', en: '{n} chars' },
  confidence: { ug: 'ئىشەنچ {n}%', en: '{n}% confidence' },
  copy: { ug: 'كۆچۈرۈش', en: 'Copy' },
  copyOriginal: { ug: 'ئەسلىنى كۆچۈرۈش', en: 'Copy original' },
  copied: { ug: 'كۆچۈرۈلدى!', en: 'Copied!' },
  speak: { ug: 'ئاۋازلىق ئوقۇش', en: 'Text-to-Speech' },
  whatsapp: { ug: 'WhatsApp قا ھەمبەھىرلەش', en: 'Share to WhatsApp' },
  telegram: { ug: 'Telegram غا ھەمبەھىرلەش', en: 'Share to Telegram' },
  undo: { ug: 'ئەمەلدىن قالدۇرۇش', en: 'Undo' },
  redo: { ug: 'قايتا ئىشلىتىش', en: 'Redo' },
  undoTitle: { ug: 'ئاخىرقى ئۆزگەرتىشنى ئەمەلدىن قالدۇرۇش (تېكىست قۇتىسى سىرتىدا Ctrl+Z)', en: 'Undo the last change (Ctrl+Z outside the text box)' },
  redoTitle: { ug: 'قايتا ئىشلىتىش (تېكىست قۇتىسى سىرتىدا Ctrl+Shift+Z ياكى Ctrl+Y)', en: 'Redo (Ctrl+Shift+Z or Ctrl+Y outside the text box)' },
  edited: { ug: 'تۈزىتىلگەن', en: 'edited' },
  fixOnImage: { ug: 'رەسىم ئۈستىدە تۈزىتىش', en: 'Fix on image' },
  fixOnImageTitle: { ug: 'سۆزلەرنى بەت رەسىمى ئۈستىدە بىرمۇبىر تۈزىتىش', en: 'Fix words one by one on the page image' },
  restore: { ug: 'ئەسلى نەتىجىگە قايتۇرۇش', en: 'Restore' },
  restoreTitle: { ug: 'تېكىستنى تونۇلغان ھالىتىگە قايتۇرۇش', en: 'Restore the text as it was recognised' },
  restoreConfirm: {
    ug: 'بۇ بەتتىكى تۈزىتىشلىرىڭىزنى تاشلاپ، تونۇلغان تېكىستكە قايتامسىز؟',
    en: 'Discard your edits on this page and restore the recognised text?',
  },
  editHint: { ug: 'تېكىستنى چېكىپ بىۋاسىتە تۈزىتەلەيسىز', en: 'Click the text to edit it directly' },
  editLabel: { ug: 'ئېلىنغان تېكىست، تەھرىرلىگىلى بولىدۇ', en: 'Extracted text, editable' },
  howToEdit: { ug: 'تېكىستنى قانداق تۈزىتىمەن؟', en: 'How do I edit the text?' },
  flaggedOnPage: { ug: 'بۇ بەتتە {n} سۆز بەلگىلەندى · سۆزنى چېكىپ تىزىملىكتىن تېپىڭ', en: '{n} flagged on this page · click a word to find it in the list' },
  docTabsLabel: { ug: 'تېكىست ياكى بەتنى كۆرسىتىش', en: 'Show the text or the page' },
  toolTabsLabel: { ug: 'تېكىست قوراللىرى', en: 'Tools for the text' },
  readFirst: { ug: 'ئاۋۋال بۇ بەتنى ئوقۇڭ.', en: 'Read this page first.' },
  batchNoText: { ug: '{n} بەتتىن تېكىست چىقمىدى', en: '{n} of {total} pages gave no text' },
  batchEmpty: { ug: 'قۇرۇق', en: 'empty' },
  batchFailed: { ug: 'مەغلۇپ', en: 'failed' },
  batchAdvice: {
    ug: 'شۇ بەتلەرنىڭ يۇقىرىدا سكانېرنى كۆرسىتىدىغانلىقىنى تەكشۈرۈڭ. بەت ئاق ياكى رەسىم سۇس بولسا، Photo ياكى Scan تازىلاشنى ياكى AI نى سىناڭ. ئۇلار ئىزدىگىلى بولىدىغان PDF دا رەسىم بولۇپ قالىدۇ.',
    en: 'Check that those pages show the scan above. If a page looks blank or the photo is faint, try the Photo or Scan cleanup, or read it with AI. They stay in the searchable PDF as images.',
  },
  dismiss: { ug: 'يېپىش', en: 'Dismiss' },
  historyTitle: { ug: 'تارىخ', en: 'History' },
  historyEmpty: { ug: 'تېخى تارىخ يوق', en: 'No history yet' },
  historyImport: { ug: 'تارىخنى ئەكىرىش (.json)', en: 'Import history (.json)' },
  historyExport: { ug: 'تارىخنى چىقىرىش (.json)', en: 'Export history (.json)' },
  historyClear: { ug: 'تارىخنى تازىلاش', en: 'Clear history' },
  close: { ug: 'يېپىش', en: 'Close' },
  pagesCount: { ug: '{n} بەت', en: '{n} pages' },
};

/** Uyghur names for the cleanup presets and text layouts (English in the engine). */
export const presetNames = {
  auto: { ug: 'ئاپتوماتىك', en: 'Auto' },
  document: { ug: 'سكانېر', en: 'Scan' },
  photo: { ug: 'سۈرەت', en: 'Photo' },
  screenshot: { ug: 'ئېكران', en: 'Screen' },
  handwriting: { ug: 'قول يازمىسى', en: 'Handwriting' },
  none: { ug: 'تاقاق', en: 'Off' },
};
export const presetHints = {
  auto: { ug: 'رەسىمنى تەكشۈرۈپ ئۆزى تاللايدۇ', en: 'Inspect the image and choose' },
  document: { ug: 'سكانېر ۋە پاكىز بەتلەر', en: 'Flatbed scans and clean pages' },
  photo: { ug: 'تېلېفون سۈرىتى، تەكشى بولمىغان يورۇقلۇق', en: 'Phone photos, uneven lighting' },
  screenshot: { ug: 'ئېكران سۈرىتى ۋە رەقەملىك ھۆججەت', en: 'Screenshots and digital exports' },
  handwriting: { ug: 'قەلەم-سىياھ، قېلىنلىقى ئوخشىمىغان سىزىق', en: 'Pen and ink, variable stroke weight' },
  none: { ug: 'رەسىمنى ئۆزگەرتمەي ئەۋەتىش', en: 'Send the image untouched' },
};
export const layoutNames = {
  auto: { ug: 'بەت', en: 'Page' },
  columns: { ug: 'ئىستون', en: 'Columns' },
  block: { ug: 'بۆلەك', en: 'Block' },
  line: { ug: 'قۇر', en: 'Line' },
  word: { ug: 'سۆز', en: 'Word' },
  sparse: { ug: 'تارقاق', en: 'Sparse' },
};
export const layoutHints = {
  auto: { ug: 'تولۇق ئورۇنلاشتۇرۇش تەھلىلى (كۆڭۈلدىكى)', en: 'Full layout analysis (default)' },
  columns: { ug: 'گېزىت ۋە كىتاب — ئىستونلار يېزىق تەرتىپىدە', en: 'Newspapers and books — columns read in script order' },
  block: { ug: 'بىر خىل تېكىست بۆلىكى', en: 'One uniform block of text' },
  line: { ug: 'بىر قۇر — تاختا، ئىزاھات', en: 'A single line — signs, captions' },
  word: { ug: 'بىر سۆز', en: 'A single word' },
  sparse: { ug: 'تارقاق تېكىست، ئورۇنلاشتۇرۇش يوق', en: 'Scattered text, no layout' },
};

/** Fill {name} placeholders in a translated string. */
export function fill(text, values) {
  return String(text).replace(/\{(\w+)\}/g, (match, key) => (key in values ? values[key] : match));
}

import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  Upload, FileText, Copy, Loader2, X, CheckCircle,
  Languages, Instagram, Twitter, Youtube, Globe, Sparkles, History,
  Sun, Moon, Volume2, VolumeX, Keyboard, Trash2,
  MessageCircle, Send, RotateCcw, Contrast, ChevronDown, Scan, Coffee,
  Wand2, SlidersHorizontal, Sparkle, AlertTriangle, ScanText,
  ChevronLeft, ChevronRight, WifiOff, FileUp, FileDown, PencilLine, Undo2, Undo, Redo, CircleHelp,
  Image as ImageIcon,
} from 'lucide-react';
import { convertScript, scriptOf } from './utils/scriptConverter';
import { preprocessImage, downscaleToDataUrl, PRESET_LABELS, PRESETS } from './preprocess';
import { betterResult, letterCount, MIN_LETTERS, needsOriginalFallback } from './ocr/fallback';
import { recognize, terminateWorker, SEGMENTATION_MODES } from './ocr/engine';
import { allWords } from './ocr/document';
import {
  transcribeWithVisionModel,
  getFallbackAvailability,
  shouldSuggestFallback,
  FallbackError,
} from './ai';
import { userDictionary, getLexicon } from './correction';
import { openPdf, isPdfFile } from './pdf/render';
import { exportSearchablePdf, exportGroundTruth, exportDocx, exportMarkdown, downloadBlob, joinPagesForText } from './export';
import { directionFor } from './ocr/layout';
import {
  loadHistory, addHistoryItem, clearHistory as clearStoredHistory, importHistory, exportHistory,
} from './storage/history';
import FileUpload from './components/FileUpload';
import CorrectionPanel from './components/CorrectionPanel';
import ImlaSpellPanel, { useImlaSpellCheck } from './components/ImlaSpellPanel';
import ExtractedTextView from './components/ExtractedTextView';
import { ReadingFormatControl, ReadingPreview } from './components/ReadingFormat';
import Guide from './components/Guide';
import { formatForReading } from './reading/format';
import { readingCopy, editCopy, keepCopy } from './reading/copy';
import {
  record as recordEdit, undo as undoStep, redo as redoStep, canUndo, canRedo,
} from './editing/history';
import BoxEditor from './components/BoxEditor';
import PageStrip from './components/PageStrip';
import ScriptSwitch from './components/ScriptSwitch';
import ExportMenu from './components/ExportMenu';
import { consumeShareParam, takeSharedFiles } from './pwa/share';

/** Separator between pages in whole-document text exports. */
const PAGE_BREAK = '\n\n';


const newId = () => (typeof crypto !== 'undefined' && crypto.randomUUID
  ? crypto.randomUUID()
  : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/**
 * One page of the current document. A single photo is a one-page document; a
 * PDF or several images are many. Everything recognition produces lives on
 * the page it came from, so paging back and forth never loses work.
 *
 * @typedef {object} Page
 * @property {string} id
 * @property {string} name
 * @property {string|null} image          data URL; null until a PDF page is rendered
 * @property {(() => Promise<string>)|null} render  lazy renderer for PDF pages
 * @property {string|null} thumb
 * @property {string} text
 * @property {object|null} ocrResult
 * @property {object|null} preprocessInfo
 * @property {number|null} confidence
 * @property {object|null} aiResult
 * @property {object|null} doc            box-editor document, once edited
 */

function makePage(fields) {
  return {
    id: newId(),
    name: '',
    image: null,
    render: null,
    thumb: null,
    text: '',
    // 'ok' | 'empty' (read, but almost no text) | 'failed' (an error), once read.
    outcome: null,
    ocrResult: null,
    preprocessInfo: null,
    confidence: null,
    aiResult: null,
    doc: null,
    ...fields,
  };
}

const READING_MODE_NAMES = { auto: 'Auto', prose: 'Article / Story', poem: 'Poem' };

/** Uyghur labels for the edit bar. DRAFT — for native-speaker review. */
const EDIT_LABELS_UG = {
  edit: 'تەھرىرلەش',
  hint: 'تېكىستنى چېكىپ بىۋاسىتە تۈزىتەلەيسىز',
  edited: 'تۈزىتىلگەن',
  onImage: 'رەسىم ئۈستىدە تۈزىتىش',
  restore: 'ئەسلى نەتىجىگە قايتۇرۇش',
  undo: 'ئەمەلدىن قالدۇرۇش',
  redo: 'قايتا ئىشلىتىش',
};

/** "1–7, 9, 12" from a sorted list of page numbers. */
function pageList(numbers) {
  const out = [];
  for (let i = 0; i < numbers.length; i++) {
    let j = i;
    while (j + 1 < numbers.length && numbers[j + 1] === numbers[j] + 1) j++;
    out.push(j > i ? `${numbers[i]}–${numbers[j]}` : `${numbers[i]}`);
    i = j;
  }
  return out.join(', ');
}

/** How a read went, from its text: almost nothing read counts as empty. */
function pageOutcome(text) {
  return letterCount(text) < MIN_LETTERS ? 'empty' : 'ok';
}

/** The guide section named by the URL hash, '' for the guide's top, or null. */
function guideSectionFromHash() {
  const hash = typeof window === 'undefined' ? '' : window.location.hash.replace(/^#/, '');
  if (hash === 'guide') return '';
  return hash.startsWith('guide-') ? hash.slice('guide-'.length) : null;
}

function App() {
  // Document state: pages, and which one is on screen.
  const [pages, setPages] = useState([]);
  const [activePage, setActivePage] = useState(0);
  const [documentId, setDocumentId] = useState(null);
  const [documentName, setDocumentName] = useState('');
  const [isLoadingInput, setIsLoadingInput] = useState(false);
  const [inputError, setInputError] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [batch, setBatch] = useState(null); // {current, total} while reading every page
  const [copied, setCopied] = useState(false);
  const [language, setLanguage] = useState('uig');

  // New feature states
  const [darkMode, setDarkMode] = useState(true);
  const [history, setHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [historyNotice, setHistoryNotice] = useState(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  // What the last "read all pages" run left unread, shown until dismissed.
  const [batchSummary, setBatchSummary] = useState(null);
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
  const openGuide = (section) => {
    guideOpenedHere.current = true;
    window.location.hash = section ? `guide-${section}` : 'guide';
  };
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
  const [isDragging, setIsDragging] = useState(false);
  const [imageAdjustments, setImageAdjustments] = useState({
    brightness: 100,
    contrast: 100,
    rotation: 0
  });
  const [showImageTools, setShowImageTools] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));

  // Preprocessing + segmentation controls
  const [preprocessPreset, setPreprocessPreset] = useState('auto');
  const [segmentationMode, setSegmentationMode] = useState('auto');
  const [showPreprocessedPreview, setShowPreprocessedPreview] = useState(false);

  // AI fallback. Never invoked automatically — sending an image to a provider
  // is a deliberate act by the user, so it is always behind a button press.
  const [aiAvailability, setAiAvailability] = useState(null);
  const [isTranscribingWithAi, setIsTranscribingWithAi] = useState(false);
  const [aiError, setAiError] = useState(null);
  const [aiQuota, setAiQuota] = useState(null);

  // Word-level box editor
  const [showBoxEditor, setShowBoxEditor] = useState(false);

  // Format for reading, per page: {mode, overrides, forText}. A view of the
  // text, never stored in it — the OCR text and boxes stay as recognised.
  const [reading, setReading] = useState({});

  // Undo / redo per page, for the changes the text box's own undo cannot
  // reach (suggestions, the word editor, restore). Keyed by page id.
  const [editHistory, setEditHistory] = useState({});

  const fileInputRef = useRef(null);
  const textAreaRef = useRef(null);
  const cameraInputRef = useRef(null);
  const historyImportRef = useRef(null);
  const dropZoneRef = useRef(null);
  const mainContentRef = useRef(null);
  /** Open PDFs, closed when the document is cleared. */
  const openPdfsRef = useRef([]);
  /** Latest pages, for async work that outlives the render it started in. */
  const pagesRef = useRef(pages);
  useEffect(() => { pagesRef.current = pages; }, [pages]);

  // The page on screen, and its fields under their old names so the result
  // card reads exactly as before.
  const page = pages[activePage] ?? null;
  const image = page?.image ?? null;
  const text = page?.text ?? '';
  const ocrResult = page?.ocrResult ?? null;
  const preprocessInfo = page?.preprocessInfo ?? null;
  const confidence = page?.confidence ?? null;
  const aiResult = page?.aiResult ?? null;
  const hasDocument = pages.length > 0;
  const isMultiPage = pages.length > 1;

  const patchPage = useCallback((index, patch) => {
    setPages((prev) => prev.map((p, i) => (
      i === index ? { ...p, ...(typeof patch === 'function' ? patch(p) : patch) } : p
    )));
  }, []);

  /**
   * Change the page's text, recording the previous state for Undo. `kind`
   * 'typing' coalesces keystrokes into one step; `extra` carries fields that
   * change with the text (the word editor's document).
   */
  const setText = useCallback((value, kind = 'edit', extra = {}) => {
    if (!page) return;
    if (value === page.text && !('doc' in extra)) return;
    const before = { text: page.text ?? '', doc: page.doc ?? null };
    setEditHistory((prev) => ({ ...prev, [page.id]: recordEdit(prev[page.id], before, { kind }) }));
    patchPage(activePage, { text: value, ...extra });
  }, [page, activePage, patchPage]);

  /**
   * Change any page's text (not only the one on screen), with an Undo step on
   * that page. Used by the Imla spelling check, which can fix a word across
   * every page of a PDF at once.
   */
  const setPageText = useCallback((index, value) => {
    const target = pagesRef.current[index];
    if (!target || value === target.text) return;
    const before = { text: target.text ?? '', doc: target.doc ?? null };
    setEditHistory((prev) => ({ ...prev, [target.id]: recordEdit(prev[target.id], before, { kind: 'check' }) }));
    patchPage(index, { text: value });
  }, [patchPage]);

  // Imla spelling check. Its state lives here, not in the panel, so the panel
  // keeps its results when it moves into the side-by-side comparison layout.
  /** Show the Imla results next to the page image once there are any. */
  const [preferSideBySide, setPreferSideBySide] = useState(true);
  /** In that layout, what the file side shows: the original file or the extracted text. */
  const [compareView, setCompareView] = useState('original');
  const imlaCheck = useImlaSpellCheck({
    pages,
    activePage,
    onApplyToPage: setPageText,
    // Words corrected in the side-by-side editor are re-checked as you go.
    liveCheck: preferSideBySide && compareView === 'text',
  });
  const compareLayout = hasDocument && imlaCheck.hasResults && preferSideBySide;
  const showExtractedText = compareLayout && compareView === 'text';
  /** A misspelled word clicked in the list: select it in the side editor. */
  const pickWord = useCallback((group) => {
    if (!group.pages.includes(activePage)) setActivePage(group.pages[0]);
    imlaCheck.setFocus({ word: group.normalized, from: 'pick', n: Date.now() });
  }, [activePage, imlaCheck]);

  const pageHistory = page ? editHistory[page.id] : undefined;
  const stepEdit = useCallback((direction) => {
    if (!page) return;
    const step = (direction < 0 ? undoStep : redoStep)(editHistory[page.id], { text: page.text ?? '', doc: page.doc ?? null });
    if (!step) return;
    setEditHistory((prev) => ({ ...prev, [page.id]: step.history }));
    patchPage(activePage, { text: step.snapshot.text, doc: step.snapshot.doc ?? null });
  }, [page, activePage, patchPage, editHistory]);
  // Whether the page's text differs from what was recognised.
  const isEdited = Boolean(ocrResult?.text) && text !== ocrResult.text;

  // ── Format for reading (current page) ──────────────────────────────────
  const readingEntry = page ? reading[page.id] : undefined;
  const readingMode = readingEntry?.mode ?? 'original';
  // Join/keep choices belong to the text they were made on; once that text
  // is edited the line numbering may have shifted, so they lapse.
  const readingOverrides = useMemo(
    () => (readingEntry?.forText === text ? readingEntry.overrides : {}),
    [readingEntry, text],
  );
  const readingDirection = directionFor(ocrResult?.language ?? language);
  const formatted = useMemo(() => (readingMode === 'original' ? null : formatForReading({
    text,
    ocrLines: ocrResult?.lines,
    mode: readingMode,
    direction: readingDirection,
    overrides: readingOverrides,
    // Only to confirm a line-end hyphen splits one word: the local word list,
    // no network.
    isWord: (word) => getLexicon().analyze(word).known,
  })), [text, ocrResult, readingMode, readingDirection, readingOverrides]);
  // The reader's own edits to the reading copy, per mode: kept apart from
  // the OCR text, which feeds the PDF and must stay aligned with the scan.
  const copyEdit = readingEntry?.copies?.[readingMode] ?? null;
  const shownCopy = formatted ? readingCopy(formatted.text, copyEdit) : null;
  const setCopyEdit = (next) => {
    if (!page) return;
    setReading((prev) => {
      const entry = prev[page.id] ?? {};
      return { ...prev, [page.id]: { ...entry, copies: { ...entry.copies, [readingMode]: next } } };
    });
  };
  const setReadingMode = (mode) => {
    if (!page) return;
    setReading((prev) => ({ ...prev, [page.id]: { ...prev[page.id], mode } }));
  };
  const setBreakOverride = (id, value) => {
    if (!page) return;
    setReading((prev) => {
      const entry = prev[page.id] ?? {};
      const base = entry.forText === text ? entry.overrides : {};
      return { ...prev, [page.id]: { ...entry, forText: text, overrides: { ...base, [id]: value } } };
    });
  };
  const resetBreakOverrides = () => {
    if (!page) return;
    setReading((prev) => ({ ...prev, [page.id]: { ...prev[page.id], overrides: {}, forText: text } }));
  };

  const scrollToContent = () => {
    mainContentRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const languages = [
    { code: 'uig', name: 'ئۇيغۇرچە', nameEn: 'Uyghur' },
    { code: 'ara', name: 'ئەرەبچە', nameEn: 'Arabic' },
    { code: 'eng', name: 'ئىنگلىزچە', nameEn: 'English' },
    { code: 'rus', name: 'رۇسچە', nameEn: 'Russian' },
    { code: 'tur', name: 'تۈركچە', nameEn: 'Turkish' },
  ];

  // Load history (migrating the old localStorage copy on first run) and theme.
  useEffect(() => {
    let cancelled = false;
    loadHistory().then((items) => { if (!cancelled) setHistory(items); });
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme) {
      setDarkMode(savedTheme === 'dark');
    }
    return () => { cancelled = true; };
  }, []);

  // Ask the server once whether an AI fallback is configured, so the button is
  // only shown on deployments that can actually serve it.
  useEffect(() => {
    let cancelled = false;
    getFallbackAvailability().then((info) => {
      if (cancelled) return;
      setAiAvailability(info);
      setAiQuota(info.quota ?? null);
    });
    return () => { cancelled = true; };
  }, []);

  // Offline indicator: on-device OCR keeps working, the AI fallback does not.
  useEffect(() => {
    const update = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  // Release the OCR worker and any open PDFs when the app goes away.
  useEffect(() => () => {
    terminateWorker();
    openPdfsRef.current.forEach((pdf) => pdf.close().catch(() => {}));
  }, []);

  // Render a PDF page on demand when it comes on screen. Concurrent callers
  // for the same page share one render.
  const renderingRef = useRef(new Map());
  const ensurePageImage = useCallback(async (index) => {
    const target = pagesRef.current[index];
    if (!target) return null;
    if (target.image) return target.image;
    if (!target.render) return null;

    const inflight = renderingRef.current.get(target.id);
    if (inflight) return inflight;

    const job = target.render()
      .then((rendered) => {
        setPages((prev) => prev.map((p) => (p.id === target.id ? { ...p, image: rendered } : p)));
        return rendered;
      })
      .finally(() => renderingRef.current.delete(target.id));
    renderingRef.current.set(target.id, job);
    return job;
  }, []);

  useEffect(() => {
    if (page && !page.image && page.render) {
      ensurePageImage(activePage).catch((err) => setInputError(err.message));
    }
  }, [page, activePage, ensurePageImage]);

  // Save the current document to history. One entry per document, updated in
  // place on every run, so re-reading a page never duplicates it.
  const saveToHistory = useCallback(async (docPages) => {
    const withText = docPages.filter((p) => p.text?.trim());
    if (!withText.length) return;
    const first = docPages.find((p) => p.image) ?? docPages[0];
    const source = first.image ?? first.thumb;

    let thumbnail;
    let storedImage;
    try {
      if (source) {
        thumbnail = await downscaleToDataUrl(source, 320, 0.7);
        storedImage = await downscaleToDataUrl(source, 1600, 0.85);
      }
    } catch {
      // A history entry without a picture is still worth keeping.
    }

    const items = await addHistoryItem({
      id: documentId ?? newId(),
      fileName: documentName || 'image',
      language,
      text: docPages.map((p) => p.text).filter(Boolean).join(PAGE_BREAK),
      pages: docPages.length > 1 ? docPages.map((p, i) => ({ index: i + 1, text: p.text })) : undefined,
      thumbnail,
      image: storedImage,
      source: docPages.find((p) => p.ocrResult)?.ocrResult?.source ?? 'tesseract',
    });
    setHistory(items);
  }, [documentId, documentName, language]);

  // Toggle theme
  const toggleTheme = () => {
    setDarkMode(!darkMode);
    localStorage.setItem('theme', !darkMode ? 'dark' : 'light');
  };

  // Check if mobile device
  const isMobile = () => {
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
  };

  const resetDocumentState = () => {
    openPdfsRef.current.forEach((pdf) => pdf.close().catch(() => {}));
    openPdfsRef.current = [];
    setAiError(null);
    setInputError(null);
    setShowBoxEditor(false);
    setShowPreprocessedPreview(false);
    setBatch(null);
    setImageAdjustments({ brightness: 100, contrast: 100, rotation: 0 });
  };

  const readImageFile = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      let imageData = e.target.result;
      // Compress on mobile to avoid running the WASM heap out of memory.
      // The preprocessing pipeline upscales again where the text is too small,
      // so this costs little in accuracy.
      if (isMobile()) {
        try {
          imageData = await downscaleToDataUrl(imageData, 1400, 0.8);
        } catch (err) {
          console.warn('Downscale failed, using original:', err);
        }
      }
      resolve(imageData);
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });

  /**
   * Load one or more files as a document: every image is a page, every PDF
   * contributes one page per sheet. PDF pages render lazily.
   */
  const processFiles = async (fileList) => {
    const files = Array.from(fileList ?? []).filter((f) => f && (f.type.startsWith('image/') || isPdfFile(f)));
    if (!files.length) return;

    resetDocumentState();
    setIsLoadingInput(true);

    try {
      const loaded = [];
      const thumbJobs = [];

      for (const file of files) {
        if (isPdfFile(file)) {
          const pdf = await openPdf(file);
          openPdfsRef.current.push(pdf);
          for (let n = 1; n <= pdf.pageCount; n++) {
            const created = makePage({
              name: `${file.name} · ${n}`,
              render: () => pdf.renderPage(n),
            });
            loaded.push(created);
            thumbJobs.push({ id: created.id, run: () => pdf.renderThumbnail(n) });
          }
        } else {
          const data = await readImageFile(file);
          loaded.push(makePage({ name: file.name, image: data, thumb: data }));
        }
      }

      setPages(loaded);
      setActivePage(0);
      setDocumentId(newId());
      setDocumentName(files.length === 1 ? files[0].name : `${files[0].name} +${files.length - 1}`);

      // Fill in PDF thumbnails in the background, a few at a time.
      (async () => {
        let batchUpdates = {};
        for (let i = 0; i < thumbJobs.length; i++) {
          try {
            batchUpdates[thumbJobs[i].id] = await thumbJobs[i].run();
          } catch {
            // A page that will not render keeps its spinner; OCR will report it.
          }
          if (i % 8 === 7 || i === thumbJobs.length - 1) {
            const updates = batchUpdates;
            batchUpdates = {};
            setPages((prev) => prev.map((p) => (updates[p.id] ? { ...p, thumb: updates[p.id] } : p)));
          }
        }
      })();
    } catch (err) {
      console.error('Could not open input:', err);
      setInputError(err.message || 'Could not open this file.');
      setPages([]);
    } finally {
      setIsLoadingInput(false);
    }
  };

  // Handle image upload
  const handleImageUpload = (e) => {
    processFiles(e.target.files);
    e.target.value = '';
  };

  // Drag and Drop handlers
  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      processFiles(files);
    }
  };

  // Paste from clipboard
  const processFilesRef = useRef(processFiles);
  useEffect(() => { processFilesRef.current = processFiles; });

  // Files shared into the installed app arrive through the service worker.
  useEffect(() => {
    if (!consumeShareParam()) return;
    takeSharedFiles()
      .then((files) => { if (files.length) processFilesRef.current(files); })
      .catch((error) => console.warn('[pwa] could not read shared files', error));
  }, []);
  useEffect(() => {
    const handlePaste = (e) => {
      const items = e.clipboardData?.items;
      if (items) {
        for (const item of items) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) processFilesRef.current([file]);
            break;
          }
        }
      }
    };

    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, []);

  /**
   * Preprocess and recognise one page, storing everything on that page.
   * Retries once with a tighter size budget — on mobile the usual failure is
   * the WASM heap, not the image.
   */
  const recognizePage = async (index, { onProgress } = {}) => {
    const source = await ensurePageImage(index);
    if (!source) throw new Error('This page has no image to read.');

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        // 1. Preprocess. This also bakes in the brightness/contrast/rotation the
        //    user set — previously those only affected the CSS preview and were
        //    silently dropped before recognition.
        let ocrInput = source;
        let steps = [];
        let info = null;

        try {
          const prepared = await preprocessImage(source, {
            preset: preprocessPreset,
            adjustments: imageAdjustments,
            // Retrying means the first attempt exhausted memory, so cap harder.
            maxEdge: attempt > 0 ? 1600 : (isMobile() ? 2000 : 2600),
          });
          ocrInput = prepared.dataUrl;
          steps = prepared.steps;
          info = {
            preset: prepared.preset,
            steps: prepared.steps,
            skewAngle: prepared.skewAngle,
            dataUrl: prepared.dataUrl,
            width: prepared.width,
            height: prepared.height,
          };
        } catch (err) {
          // Preprocessing is an enhancement, never a gate: if it fails the
          // original image still goes to the engine.
          console.warn('Preprocessing failed, using original image:', err);
        }

        // 2. Recognize.
        let result = await recognize(ocrInput, {
          language,
          mode: segmentationMode,
          onProgress,
          imageSize: info ? { width: info.width, height: info.height } : undefined,
          preprocessSteps: steps,
        });

        // 3. Safety net: if preprocessing left almost nothing to read, read the
        //    original photo as well and keep the better of the two.
        if (info && needsOriginalFallback(result)) {
          const original = await recognize(source, { language, mode: segmentationMode, onProgress });
          if (betterResult(result, original) === 'original') {
            result = original;
            info = {
              ...info,
              fallback: true,
              // Word boxes are now in the original's coordinates; the box
              // editor and ground-truth export crop from dataUrl.
              dataUrl: source,
              width: undefined,
              height: undefined,
              steps: [...info.steps, 'read the original image: the processed one gave almost no text'],
            };
          }
        }

        const updated = {
          text: result.text,
          confidence: result.confidence,
          ocrResult: result,
          preprocessInfo: info,
          aiResult: null,
          doc: null,
        };
        patchPage(index, updated);
        // A fresh recognition starts the page's edit history over.
        const pageId = pagesRef.current[index]?.id;
        if (pageId) setEditHistory((prev) => ({ ...prev, [pageId]: undefined }));
        return { ...pagesRef.current[index], ...updated };
      } catch (error) {
        console.error('OCR Error:', error);
        if (attempt === 0) {
          console.log('Retrying with a smaller image...');
          await terminateWorker();
          continue;
        }
        throw error;
      }
    }
    return null;
  };

  // Process the page on screen.
  const processImage = async () => {
    if (!page || isProcessing) return;
    const index = activePage;

    setIsProcessing(true);
    setProgress(0);
    setAiError(null);
    setShowBoxEditor(false);

    try {
      const updated = await recognizePage(index, { onProgress: setProgress });
      patchPage(index, { outcome: pageOutcome(updated?.text) });
      const docPages = pagesRef.current.map((p, i) => (i === index ? updated : p));
      saveToHistory(docPages);
    } catch {
      patchPage(index, {
        outcome: 'failed',
        text: 'خاتالىق يۈز بەردى. رەسىمنى كىچىكلىتىپ قايتا سىناڭ.\nError occurred. Try with a smaller image.',
      });
    } finally {
      setIsProcessing(false);
      setProgress(0);
    }
  };

  // Read every page in order. Pages are kept as they finish, so stopping
  // halfway through a book still leaves the finished pages usable.
  const processAllPages = async () => {
    if (!pages.length || isProcessing) return;
    setIsProcessing(true);
    setAiError(null);
    setShowBoxEditor(false);

    const total = pagesRef.current.length;
    const empty = [];
    const failed = [];
    setBatchSummary(null);
    try {
      for (let index = 0; index < total; index++) {
        setBatch({ current: index + 1, total, index });
        setProgress(0);
        // A page restored from history without its image keeps its text.
        const target = pagesRef.current[index];
        if (!target?.image && !target?.render) continue;
        try {
          const updated = await recognizePage(index, { onProgress: setProgress });
          const outcome = pageOutcome(updated?.text);
          if (outcome === 'empty') empty.push(index + 1);
          patchPage(index, { outcome });
        } catch (err) {
          // One unreadable page must not stop the rest of the book, but it
          // must not pass for a finished page either.
          console.error(`Page ${index + 1} failed:`, err);
          failed.push(index + 1);
          patchPage(index, { outcome: 'failed' });
        }
        // Rendered PDF pages are large; drop the ones off screen once read.
        // They re-render on demand, and the processed copy stays for export.
        const current = pagesRef.current[index];
        if (current?.render && index !== activePage) patchPage(index, { image: null });
      }
      saveToHistory(pagesRef.current);
      setBatchSummary({ total, empty, failed });
    } finally {
      setIsProcessing(false);
      setProgress(0);
      setBatch(null);
    }
  };

  // Keyboard shortcuts
  const shortcutHandlersRef = useRef({});
  useEffect(() => {
    const handleKeyDown = (e) => {
      const handlers = shortcutHandlersRef.current;
      // Ctrl/Cmd + Enter to process
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && image && !isProcessing) {
        e.preventDefault();
        handlers.processImage();
      }
      // Ctrl/Cmd + C to copy (when text exists and not in textarea)
      if ((e.ctrlKey || e.metaKey) && e.key === 'c' && text && document.activeElement.tagName !== 'TEXTAREA') {
        handlers.copyToClipboard();
      }
      // Ctrl/Cmd + S to download
      if ((e.ctrlKey || e.metaKey) && e.key === 's' && text) {
        e.preventDefault();
        handlers.downloadText();
      }
      // Ctrl/Cmd + Z / Shift+Z / Y: the page's edit history, outside the text
      // box (inside it the browser's own undo handles typing).
      const inField = ['TEXTAREA', 'INPUT'].includes(document.activeElement?.tagName);
      if ((e.ctrlKey || e.metaKey) && !inField && ['z', 'Z', 'y'].includes(e.key)) {
        e.preventDefault();
        if (e.key === 'y' || e.shiftKey) handlers.redoEdit?.();
        else handlers.undoEdit?.();
      }
      // Escape to clear
      if (e.key === 'Escape') {
        setShowHistory(false);
        setShowShortcuts(false);
      }
      // ? to show shortcuts
      if (e.key === '?' && !e.shiftKey) {
        setShowShortcuts(true);
      }
      // [ and ] to page through a multi-page document
      if (document.activeElement.tagName !== 'TEXTAREA' && document.activeElement.tagName !== 'INPUT') {
        if (e.key === '[') setActivePage((i) => Math.max(0, i - 1));
        if (e.key === ']') setActivePage((i) => Math.min(pagesRef.current.length - 1, i + 1));
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [image, isProcessing, text]);

  // Escalate to the vision model. Always user-initiated: this is the only path
  // in the app that sends an image off the device.
  const runAiFallback = async () => {
    if (!image || isTranscribingWithAi) return;
    const index = activePage;

    setIsTranscribingWithAi(true);
    setAiError(null);

    try {
      // Send the preprocessed image where we have one — it is the same image
      // Tesseract saw, deskewed and cleaned, which helps the vision model too.
      const source = preprocessInfo?.dataUrl ?? image;

      const result = await transcribeWithVisionModel({ image: source, language });
      if (result.quota) setAiQuota(result.quota);

      if (!result.text.trim()) {
        setAiError('The model could not find any readable text in this image.');
        return;
      }

      patchPage(index, { text: result.text, confidence: null, aiResult: result, ocrResult: result, doc: null });
      saveToHistory(pagesRef.current.map((p, i) => (i === index ? { ...p, text: result.text, ocrResult: result } : p)));
    } catch (error) {
      console.error('AI fallback error:', error);
      if (error?.quota) setAiQuota(error.quota);
      setAiError(
        error instanceof FallbackError
          ? error.message
          : 'Could not reach the transcription service.',
      );
    } finally {
      setIsTranscribingWithAi(false);
    }
  };

  // Copy to clipboard
  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Copy failed:', err);
    }
  };

  const baseName = (documentName || 'ocr-text').replace(/\.[^.]+$/, '').replace(/\s*\+\d+$/, '') || 'ocr-text';

  // Download every page's text as one file.
  const downloadText = () => {
    const all = pages.length > 1 ? joinPagesForText(pages.map((p) => p.text)) : text;
    downloadBlob(all, `${baseName}.txt`, 'text/plain;charset=utf-8');
  };

  // The reading copy of the page on screen, as its own file.
  const downloadFormattedText = () => {
    if (!formatted) return;
    const suffix = isMultiPage ? `-page-${activePage + 1}` : '';
    downloadBlob(shownCopy.text, `${baseName}${suffix}-formatted.txt`, 'text/plain;charset=utf-8');
  };

  // Keep the newest handlers reachable from the window-level shortcut listener.
  useEffect(() => {
    shortcutHandlersRef.current = {
      processImage, copyToClipboard, downloadText, undoEdit: () => stepEdit(-1), redoEdit: () => stepEdit(1),
    };
  });

  /** Pages in the shape the export writers take. */
  const exportPages = () => pagesRef.current
    .filter((p) => p.text?.trim() && (p.preprocessInfo?.dataUrl || p.image))
    .map((p) => ({
      image: p.preprocessInfo?.dataUrl ?? p.image,
      text: p.text,
      // Boxes are only meaningful against the image they were measured on.
      result: p.preprocessInfo ? p.ocrResult : null,
      doc: p.doc,
    }));

  const downloadSearchablePdf = async () => {
    // Every page, so the PDF's page numbers are the source's: a page that gave
    // no text goes in as its image alone.
    const prepared = [];
    for (let index = 0; index < pagesRef.current.length; index++) {
      const p = pagesRef.current[index];
      const image = p.preprocessInfo?.dataUrl ?? p.image ?? await ensurePageImage(index).catch(() => null);
      if (!image) continue;
      prepared.push({
        image,
        text: p.text ?? '',
        result: p.preprocessInfo && p.text?.trim() ? p.ocrResult : null,
        doc: p.text?.trim() ? p.doc : null,
      });
    }
    if (!prepared.length) return;
    await exportSearchablePdf(prepared, { filename: `${baseName}.pdf`, title: baseName });
  };

  /** Pages for structured text exports: images are not needed, only text and boxes. */
  const structuredPages = () => pagesRef.current
    .filter((p) => p.text?.trim())
    .map((p) => ({ text: p.text, result: p.preprocessInfo ? p.ocrResult : null, doc: p.doc }));

  const downloadDocx = () => {
    const prepared = structuredPages();
    if (!prepared.length) return;
    exportDocx(prepared, { filename: `${baseName}.docx`, title: baseName, direction: directionFor(language) });
  };

  const downloadMarkdown = () => {
    const prepared = structuredPages();
    if (!prepared.length) return;
    exportMarkdown(prepared, { filename: `${baseName}.md`, direction: directionFor(language) });
  };

  const downloadGroundTruth = async () => {
    const prepared = exportPages();
    const { lines } = await exportGroundTruth(prepared, { filename: `${baseName}-ground-truth.zip`, language });
    if (!lines) alert('No lines with word boxes to export yet.');
  };

  // Whether any page carries word boxes. A cheap check on purpose — it runs on
  // every keystroke — while the export itself does the full alignment.
  const groundTruthAvailable = useMemo(
    () => pages.some((p) => p.text?.trim() && p.preprocessInfo && p.ocrResult?.lines?.some((l) => l.words?.length)),
    [pages],
  );

  // Text-to-Speech
  const speakText = () => {
    if ('speechSynthesis' in window) {
      if (isSpeaking) {
        window.speechSynthesis.cancel();
        setIsSpeaking(false);
      } else {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = language === 'uig' ? 'ug' : language === 'ara' ? 'ar' : language;
        utterance.onend = () => setIsSpeaking(false);
        window.speechSynthesis.speak(utterance);
        setIsSpeaking(true);
      }
    }
  };

  // Script conversion, applied to every page so the document stays in one script.
  const currentScript = scriptOf(text);
  const convertAllPages = (target) => {
    setPages((prev) => prev.map((p) => (p.text ? { ...p, text: convertScript(p.text, target) } : p)));
  };

  // Share functions
  const shareToWhatsApp = () => {
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  const shareToTelegram = () => {
    window.open(`https://t.me/share/url?text=${encodeURIComponent(text)}`, '_blank');
  };

  // Clear all
  const clearAll = () => {
    resetDocumentState();
    setPages([]);
    setActivePage(0);
    setDocumentId(null);
    setDocumentName('');
    setProgress(0);
  };

  // Clear history
  const clearHistory = async () => {
    setHistory(await clearStoredHistory());
  };

  const exportHistoryFile = async () => {
    const json = await exportHistory();
    downloadBlob(json, `uyghur-ocr-history-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
  };

  const importHistoryFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const { items, added, total } = await importHistory(await file.text());
      setHistory(items);
      setHistoryNotice(`Imported ${added} new of ${total} entries.`);
    } catch (err) {
      setHistoryNotice(err.message);
    }
  };

  // Load from history
  const loadFromHistory = (entry) => {
    resetDocumentState();
    const entryPages = entry.pages?.length ? entry.pages : [{ index: 1, text: entry.text }];
    setPages(entryPages.map((p, i) => makePage({
      name: `${entry.fileName} · ${i + 1}`,
      // Only the first page's picture is kept in history.
      image: i === 0 ? (entry.image ?? null) : null,
      thumb: i === 0 ? (entry.thumbnail ?? entry.image ?? null) : null,
      text: p.text,
    })));
    setActivePage(0);
    setDocumentId(entry.id);
    setDocumentName(entry.fileName);
    setLanguage(entry.language);
    setShowHistory(false);
  };

  // Words the user fixed in the box editor are words the lexicon should know.
  const applyBoxEdits = (newText, doc) => {
    setText(newText, 'words', { doc });
    const edited = allWords(doc).filter((w) => w.edited).map((w) => w.text);
    if (edited.length) userDictionary.learn(edited);
    setShowBoxEditor(false);
  };

  // Word and character count
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  const charCount = text.length;

  const bgClass = darkMode
    ? 'bg-black'
    : 'bg-gradient-to-br from-slate-100 to-indigo-100';

  const cardClass = darkMode
    ? 'bg-gradient-to-b from-white/[0.08] to-white/[0.02] border-white/10'
    : 'bg-white/80 border-slate-200 shadow-lg';

  const textClass = darkMode ? 'text-white' : 'text-slate-800';
  const textMutedClass = darkMode ? 'text-gray-400' : 'text-slate-500';
  const iconButtonClass = darkMode ? 'bg-white/5 hover:bg-white/10 text-gray-400' : 'bg-slate-100 hover:bg-slate-200 text-slate-600';
  // Full-size buttons for the edit bar: a visible border and room to tap.
  const editButtonBase = 'min-h-11 px-4 py-2.5 rounded-xl border text-sm font-medium flex items-center gap-2 transition-all active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400';
  const editButtonClass = `${editButtonBase} ${darkMode
    ? 'border-white/15 bg-white/5 text-gray-100 hover:border-indigo-400/60 hover:bg-white/10'
    : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-400 hover:bg-indigo-50'}`;

  const processedCount = pages.filter((p) => p.text).length;

  return (
    <div className={`min-h-screen flex flex-col transition-colors duration-300 ${bgClass}`}>

      {/* Hero Section with Video Background */}
      <section className="relative h-[70vh] min-h-[500px] w-full overflow-hidden">
        {/* Video Background */}
        <video
          key={darkMode ? 'dark' : 'light'}
          autoPlay
          loop
          muted
          playsInline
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
        <header className="absolute top-0 left-0 right-0 z-40">
          <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl flex items-center justify-center shadow-lg">
                <Sparkles className="w-5 h-5 text-white" />
              </div>
              <span className={`font-bold text-lg ${darkMode ? 'text-white' : 'text-slate-900'}`}>Uyghur OCR</span>
              {!isOnline && (
                <span
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-amber-500/20 text-amber-300 border border-amber-500/30"
                  title="You are offline. On-device OCR still works; the AI fallback needs a connection."
                >
                  <WifiOff className="w-3 h-3" />
                  <span className="uyghur-text">تورسىز</span>
                  <span className="opacity-70">Offline</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => openGuide()}
                className={`px-3 py-2 rounded-xl flex items-center gap-1.5 text-sm font-medium transition-all border ${darkMode ? 'border-white/20 bg-white/10 hover:bg-white/20 text-white' : 'border-black/10 bg-white/70 hover:bg-white text-slate-800'}`}
                title="How to use Uyghur OCR"
              >
                <CircleHelp className="w-4 h-4" />
                <span className="uyghur-text">قوللانما</span>
                <span className="hidden sm:inline text-xs opacity-75">Guide</span>
              </button>
              <button
                onClick={() => setShowShortcuts(true)}
                className={`p-2.5 rounded-xl transition-all ${darkMode ? 'hover:bg-white/10 text-white/70 hover:text-white' : 'hover:bg-black/10 text-slate-600 hover:text-slate-900'}`}
                title="Keyboard Shortcuts (?)"
              >
                <Keyboard className="w-5 h-5" />
              </button>
              <button
                onClick={() => setShowHistory(true)}
                className={`p-2.5 rounded-xl transition-all ${darkMode ? 'hover:bg-white/10 text-white/70 hover:text-white' : 'hover:bg-black/10 text-slate-600 hover:text-slate-900'}`}
                title="History"
              >
                <History className="w-5 h-5" />
              </button>
              <button
                onClick={toggleTheme}
                className={`p-2.5 rounded-xl transition-all ${darkMode ? 'hover:bg-white/10 text-white/70 hover:text-white' : 'hover:bg-black/10 text-slate-600 hover:text-slate-900'}`}
                title="Toggle Theme"
              >
                {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </header>

        {/* Hero Content */}
        <div className="relative z-10 h-full flex flex-col items-center justify-center text-center px-4 pt-16">
          <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full backdrop-blur-sm border text-xs mb-4 ${
            darkMode
              ? 'bg-white/10 border-white/20 text-white/90'
              : 'bg-black/10 border-black/20 text-slate-800'
          }`}>
            <Scan className="w-3.5 h-3.5" />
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

          <button
            onClick={scrollToContent}
            className="group px-8 py-4 rounded-xl font-semibold flex items-center gap-3 transition-all duration-300 hover:scale-[1.02] hover:-translate-y-0.5 bg-slate-900 text-white border border-slate-900/80 hover:bg-slate-800 hover:border-slate-700"
          >
            <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center border border-white/20">
              <Upload className="w-5 h-5" />
            </span>
            <span className="flex flex-col items-start">
              <span className="uyghur-text text-lg">باشلاش</span>
              <span className="text-xs text-white/70 font-normal">Get Started</span>
            </span>
            <ChevronDown className="w-5 h-5 ml-2" />
          </button>
        </div>

        {/* Scroll indicator */}
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 animate-bounce">
          <ChevronDown className={`w-6 h-6 ${darkMode ? 'text-white/40' : 'text-slate-400'}`} />
        </div>
      </section>

      {/* Main Content */}
      <main
        ref={mainContentRef}
        className={`flex-1 py-12 px-4 relative ${darkMode ? 'bg-black' : 'bg-slate-50'}`}
      >
        <div className={`${compareLayout ? 'max-w-7xl' : 'max-w-4xl'} mx-auto transition-[max-width] duration-300`}>
          {/* Section Header */}
          <div className="text-center mb-8">
            <h2 className={`text-2xl md:text-3xl font-bold mb-2 ${textClass}`}>
              <span className="uyghur-text">تىل تاللاڭ ۋە رەسىم يۈكلەڭ</span>
            </h2>
            <p className={`${textMutedClass} flex items-center justify-center gap-2`}>
              Select language and upload images or a PDF
              <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-400">Ctrl+V to paste</span>
            </p>
          </div>

          {/* Language Selector */}
          <div className="mb-6">
            <div className="flex items-center gap-2 flex-wrap justify-center">
              <Languages className="w-4 h-4 text-indigo-400" />
              {languages.map((lang) => (
                <button
                  key={lang.code}
                  onClick={() => setLanguage(lang.code)}
                  className={`px-4 py-2 rounded-full text-sm font-medium transition-all duration-300 ${
                    language === lang.code
                      ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-lg shadow-indigo-500/25'
                      : darkMode
                        ? 'bg-white/5 text-gray-400 hover:bg-white/10 border border-white/10'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
                  }`}
                >
                  <span className="uyghur-text">{lang.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Upload Area. After an Imla spelling check it shares a row with
              the check's results, so the page image and the misspelled words
              can be compared side by side (stacked again on narrow screens).
              The wrapper is always there, so switching layout never remounts
              the upload card. */}
          <div
            className={compareLayout ? 'grid grid-cols-1 lg:grid-cols-2 gap-6 items-start mb-6' : ''}
            data-testid="compare-layout"
            data-layout={compareLayout ? 'side-by-side' : 'stacked'}
          >
          <div
            ref={dropZoneRef}
            onDragEnter={handleDragEnter}
            onDragLeave={handleDragLeave}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            className={`rounded-3xl p-6 border backdrop-blur-xl transition-all duration-300 ${compareLayout ? 'min-w-0' : 'mb-6'} ${cardClass} ${
              isDragging ? 'border-indigo-500 bg-indigo-500/10 scale-[1.02]' : ''
            }`}
          >
            {!hasDocument ? (
              <div className={`border-2 border-dashed rounded-2xl transition-colors duration-300 ${
                isDragging
                  ? 'border-indigo-500 bg-indigo-500/5'
                  : darkMode ? 'border-white/20 hover:border-indigo-500/50' : 'border-slate-300 hover:border-indigo-400'
              }`}>
                {isLoadingInput ? (
                  <div className={`flex flex-col items-center justify-center gap-3 py-16 ${textMutedClass}`}>
                    <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
                    <span className="uyghur-text">ھۆججەت ئېچىلىۋاتىدۇ…</span>
                    <span className="text-xs">Opening file…</span>
                  </div>
                ) : (
                  <FileUpload
                    darkMode={darkMode}
                    onChange={(files) => processFiles(files)}
                    onCameraClick={() => cameraInputRef.current?.click()}
                  />
                )}
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleImageUpload}
                  accept="image/*,application/pdf"
                  multiple
                  className="hidden"
                />
                <input
                  type="file"
                  ref={cameraInputRef}
                  onChange={handleImageUpload}
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                />
                {inputError && (
                  <p className="px-6 pb-6 -mt-2 text-xs text-red-400 flex items-center justify-center gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {inputError}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {/* Image Tools */}
                <div className="flex items-center justify-between">
                  <button
                    onClick={() => setShowImageTools(!showImageTools)}
                    className={`px-3 py-1.5 rounded-lg text-sm flex items-center gap-2 transition-all ${
                      darkMode ? 'bg-white/5 hover:bg-white/10 text-gray-400' : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                    }`}
                  >
                    <Contrast className="w-4 h-4" />
                    <span>Image Tools</span>
                  </button>
                  <button
                    onClick={clearAll}
                    className="p-2 bg-red-500/80 hover:bg-red-500 text-white rounded-lg transition-all"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Image Adjustment Tools */}
                {showImageTools && (
                  <div className={`p-4 rounded-xl space-y-5 ${darkMode ? 'bg-black/30' : 'bg-slate-100'}`}>

                    {/* Enhancement preset */}
                    <div>
                      <label className={`text-sm ${textMutedClass} flex items-center gap-2 mb-2`}>
                        <Wand2 className="w-4 h-4" /> Enhance
                        <span className="text-xs opacity-60">
                          {PRESET_LABELS[preprocessPreset]?.hint}
                        </span>
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {PRESETS.map((preset) => (
                          <button
                            key={preset}
                            onClick={() => setPreprocessPreset(preset)}
                            title={PRESET_LABELS[preset]?.hint}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                              preprocessPreset === preset
                                ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow'
                                : darkMode
                                  ? 'bg-white/5 text-gray-400 hover:bg-white/10 border border-white/10'
                                  : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200'
                            }`}
                          >
                            {PRESET_LABELS[preset]?.label ?? preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Page segmentation mode */}
                    <div>
                      <label className={`text-sm ${textMutedClass} flex items-center gap-2 mb-2`}>
                        <SlidersHorizontal className="w-4 h-4" /> Text layout
                        <span className="text-xs opacity-60">
                          {SEGMENTATION_MODES.find((m) => m.id === segmentationMode)?.hint}
                        </span>
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {SEGMENTATION_MODES.map((mode) => (
                          <button
                            key={mode.id}
                            onClick={() => setSegmentationMode(mode.id)}
                            title={mode.hint}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                              segmentationMode === mode.id
                                ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow'
                                : darkMode
                                  ? 'bg-white/5 text-gray-400 hover:bg-white/10 border border-white/10'
                                  : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200'
                            }`}
                          >
                            {mode.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div>
                        <label className={`text-sm ${textMutedClass} flex items-center gap-2 mb-2`}>
                          <Sun className="w-4 h-4" /> Brightness: {imageAdjustments.brightness}%
                        </label>
                        <input
                          type="range"
                          min="50"
                          max="150"
                          value={imageAdjustments.brightness}
                          onChange={(e) => setImageAdjustments(prev => ({ ...prev, brightness: e.target.value }))}
                          className="w-full accent-indigo-500"
                        />
                      </div>
                      <div>
                        <label className={`text-sm ${textMutedClass} flex items-center gap-2 mb-2`}>
                          <Contrast className="w-4 h-4" /> Contrast: {imageAdjustments.contrast}%
                        </label>
                        <input
                          type="range"
                          min="50"
                          max="150"
                          value={imageAdjustments.contrast}
                          onChange={(e) => setImageAdjustments(prev => ({ ...prev, contrast: e.target.value }))}
                          className="w-full accent-indigo-500"
                        />
                      </div>
                      <div>
                        <label className={`text-sm ${textMutedClass} flex items-center gap-2 mb-2`}>
                          <RotateCcw className="w-4 h-4" /> Rotation: {imageAdjustments.rotation}°
                        </label>
                        <input
                          type="range"
                          min="0"
                          max="360"
                          value={imageAdjustments.rotation}
                          onChange={(e) => setImageAdjustments(prev => ({ ...prev, rotation: e.target.value }))}
                          className="w-full accent-indigo-500"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Page strip, for a PDF or several images */}
                <PageStrip
                  pages={pages}
                  activeIndex={activePage}
                  onSelect={(index) => { setActivePage(index); setShowBoxEditor(false); }}
                  darkMode={darkMode}
                  processingIndex={batch ? batch.index : (isProcessing ? activePage : null)}
                />

                {/* After reading every page: say plainly which gave no text. */}
                {batchSummary && (batchSummary.empty.length > 0 || batchSummary.failed.length > 0) && (
                  <div
                    role="alert"
                    data-testid="batch-summary"
                    className={`rounded-xl border px-4 py-3 flex items-start gap-3 ${
                      darkMode ? 'bg-amber-500/10 border-amber-500/30 text-amber-100' : 'bg-amber-50 border-amber-300 text-amber-900'
                    }`}
                  >
                    <AlertTriangle className="w-5 h-5 mt-0.5 shrink-0 text-amber-500" />
                    <div className="flex-1 text-sm space-y-1">
                      <p className="uyghur-text font-semibold">
                        {batchSummary.empty.length + batchSummary.failed.length} بەتتىن تېكىست چىقمىدى
                      </p>
                      <p>
                        {batchSummary.empty.length + batchSummary.failed.length} of {batchSummary.total} pages gave no text
                        {batchSummary.empty.length > 0 && <> · empty: {pageList(batchSummary.empty)}</>}
                        {batchSummary.failed.length > 0 && <> · failed: {pageList(batchSummary.failed)}</>}
                      </p>
                      <p className="text-xs opacity-80">
                        Check that those pages show the scan above. If a page looks blank or the photo is faint, try the
                        Photo or Scan cleanup, or read it with AI. They stay in the searchable PDF as images.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setBatchSummary(null)}
                      className="p-1.5 rounded-lg hover:bg-black/10"
                      aria-label="Dismiss"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* In the side-by-side layout, switch this side between the
                    original file and the extracted text, to check the flagged
                    words against either. */}
                {compareLayout && (
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div
                      className={`flex items-center gap-0.5 rounded-xl p-1 ${darkMode ? 'bg-black/40 border border-white/10' : 'bg-slate-100 border border-slate-200'}`}
                      role="tablist"
                      aria-label="Compare the spelling results with"
                    >
                      {[
                        { id: 'original', icon: <ImageIcon className="w-4 h-4" />, ug: 'ئەسلى ھۆججەت', en: 'Original file' },
                        { id: 'text', icon: <FileText className="w-4 h-4" />, ug: 'ئېلىنغان تېكىست', en: 'Extracted text' },
                      ].map(({ id, icon, ug, en }) => (
                        <button
                          key={id}
                          type="button"
                          role="tab"
                          aria-selected={compareView === id}
                          onClick={() => setCompareView(id)}
                          className={`px-3 py-1.5 rounded-lg text-sm flex items-center gap-2 transition-colors ${
                            compareView === id
                              ? 'bg-indigo-600 text-white shadow'
                              : darkMode ? 'text-gray-300 hover:bg-white/10' : 'text-slate-600 hover:bg-white'
                          }`}
                        >
                          {icon}
                          <span className="uyghur-text">{ug}</span>
                          <span className="text-xs opacity-75">{en}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {showExtractedText ? (
                  <div className="space-y-3">
                    {/* The edit bar of the editor below, compact: the same
                        page text, the same Undo history. */}
                    <div className={`rounded-2xl border px-4 py-3 ${darkMode ? 'bg-black/30 border-white/10' : 'bg-slate-50 border-slate-200'}`}>
                      <div className="flex items-center justify-between gap-3 flex-wrap">
                        <div className={`flex items-center gap-2.5 ${textClass}`}>
                          <span className="w-8 h-8 rounded-xl bg-indigo-500/15 flex items-center justify-center shrink-0">
                            <PencilLine className="w-4 h-4 text-indigo-400" />
                          </span>
                          <span className="flex flex-col leading-tight">
                            <span className="uyghur-text text-sm font-semibold">{EDIT_LABELS_UG.edit}</span>
                            <span className={`text-[11px] ${textMutedClass}`}>
                              <span className="uyghur-text">{EDIT_LABELS_UG.hint}</span> · Edit
                            </span>
                          </span>
                          {isEdited && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] bg-amber-500/15 text-amber-400">
                              <span className="uyghur-text">{EDIT_LABELS_UG.edited}</span> · edited
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => stepEdit(-1)}
                            disabled={!canUndo(pageHistory)}
                            className={`p-2 rounded-lg border disabled:opacity-40 disabled:cursor-not-allowed ${iconButtonClass} ${darkMode ? 'border-white/10' : 'border-slate-200'}`}
                            title="Undo the last change"
                            aria-label="Undo"
                          >
                            <Undo className="w-4 h-4 rtl:-scale-x-100" />
                          </button>
                          <button
                            type="button"
                            onClick={() => stepEdit(1)}
                            disabled={!canRedo(pageHistory)}
                            className={`p-2 rounded-lg border disabled:opacity-40 disabled:cursor-not-allowed ${iconButtonClass} ${darkMode ? 'border-white/10' : 'border-slate-200'}`}
                            title="Redo"
                            aria-label="Redo"
                          >
                            <Redo className="w-4 h-4 rtl:-scale-x-100" />
                          </button>
                          {isEdited && (
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm('Discard your edits on this page and restore the recognised text?')) {
                                  setText(ocrResult.text, 'restore');
                                }
                              }}
                              className={`p-2 rounded-lg border ${iconButtonClass} ${darkMode ? 'border-white/10' : 'border-slate-200'}`}
                              title="Restore the text as it was recognised"
                              aria-label="Restore"
                            >
                              <Undo2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p dir="ltr" className={`mt-2 text-[11px] ${textMutedClass}`}>
                        {imlaCheck.activePageIssues.length > 0
                          ? `${imlaCheck.activePageIssues.length} flagged on ${isMultiPage ? `page ${activePage + 1}` : 'this page'}. `
                          : 'Nothing flagged on this page. '}
                        Click a red word in the list to select it here, then type the correction. Corrected words are re-checked with Imla as you type.
                      </p>
                    </div>
                    <ExtractedTextView
                      text={text}
                      onChange={(value) => setText(value, 'typing')}
                      issues={imlaCheck.activePageIssues}
                      focus={imlaCheck.focus}
                      onFocus={(word) => imlaCheck.setFocus({ word, from: 'text' })}
                      darkMode={darkMode}
                      placeholder={isMultiPage ? `Page ${activePage + 1} has not been read yet.` : undefined}
                    />
                  </div>
                ) : (
                  <>
                {/* Image Preview */}
                <div className="relative overflow-hidden rounded-2xl">
                  {image ? (
                    <img
                      src={showPreprocessedPreview && preprocessInfo ? preprocessInfo.dataUrl : image}
                      alt="Uploaded"
                      className={`w-full ${compareLayout ? 'max-h-[75vh]' : 'max-h-[350px]'} object-contain rounded-xl`}
                      style={showPreprocessedPreview && preprocessInfo ? undefined : {
                        filter: `brightness(${imageAdjustments.brightness}%) contrast(${imageAdjustments.contrast}%)`,
                        transform: `rotate(${imageAdjustments.rotation}deg)`
                      }}
                    />
                  ) : (
                    <div className={`h-[240px] rounded-xl flex flex-col items-center justify-center gap-2 text-xs ${
                      darkMode ? 'bg-white/5 text-gray-500' : 'bg-slate-100 text-slate-500'
                    }`}>
                      {page?.render ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
                          <span>Rendering page {activePage + 1}…</span>
                        </>
                      ) : (
                        <>
                          <FileText className="w-5 h-5" />
                          <span>Image not kept in history for this page</span>
                        </>
                      )}
                    </div>
                  )}
                  {showPreprocessedPreview && preprocessInfo && (
                    <span className="absolute top-2 left-2 px-2 py-1 rounded-lg text-[11px] font-medium bg-black/70 text-white backdrop-blur-sm">
                      What the OCR engine sees
                    </span>
                  )}
                </div>
                  </>
                )}

                {/* What preprocessing did — shown after a run so the result is
                    explainable rather than magic. */}
                {preprocessInfo && (
                  <div className={`rounded-xl px-4 py-3 text-xs ${darkMode ? 'bg-black/30 text-gray-400' : 'bg-slate-100 text-slate-600'}`}>
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <span className="flex items-center gap-2">
                        <Wand2 className="w-3.5 h-3.5 text-indigo-400" />
                        Enhanced as <strong className="font-semibold">{PRESET_LABELS[preprocessInfo.preset]?.label ?? preprocessInfo.preset}</strong>
                        {preprocessInfo.skewAngle !== 0 && (
                          <> · straightened {preprocessInfo.skewAngle.toFixed(1)}°</>
                        )}
                        {ocrResult?.columns > 1 && (
                          <> · {ocrResult.columns} columns, read {['uig', 'ara'].includes(ocrResult.language) ? 'right to left' : 'left to right'}</>
                        )}
                      </span>
                      <button
                        onClick={() => setShowPreprocessedPreview(!showPreprocessedPreview)}
                        className={`px-2.5 py-1 rounded-lg transition-all ${
                          showPreprocessedPreview
                            ? 'bg-indigo-500 text-white'
                            : darkMode ? 'bg-white/5 hover:bg-white/10' : 'bg-white hover:bg-slate-200 border border-slate-200'
                        }`}
                      >
                        {showPreprocessedPreview ? 'Show original' : 'Show processed'}
                      </button>
                    </div>
                    <details className="mt-2">
                      <summary className="cursor-pointer opacity-70 hover:opacity-100">
                        {preprocessInfo.steps.length} steps applied
                      </summary>
                      <ul className="mt-1.5 space-y-0.5 ltr:pl-4 rtl:pr-4 list-disc opacity-80">
                        {preprocessInfo.steps.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ul>
                    </details>
                  </div>
                )}

                {/* Process Button */}
                <div className="flex justify-center gap-3 flex-wrap">
                  <button
                    onClick={() => (isMultiPage ? processAllPages() : processImage())}
                    disabled={isProcessing || (!isMultiPage && !image)}
                    className="px-8 py-4 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-50 text-white rounded-xl font-semibold flex items-center gap-3 transition-all duration-300 shadow-lg shadow-indigo-500/25 hover:scale-105 disabled:hover:scale-100"
                  >
                    {isProcessing ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        <span className="uyghur-text">تېكىست ئېلىنىۋاتىدۇ... {progress}%</span>
                        {batch && <span className="text-xs opacity-80">({batch.current}/{batch.total})</span>}
                      </>
                    ) : (
                      <>
                        <FileText className="w-5 h-5" />
                        {isMultiPage ? (
                          <>
                            <span className="uyghur-text">بارلىق بەتلەر</span>
                            <span className="text-xs opacity-70">All {pages.length} pages</span>
                          </>
                        ) : (
                          <>
                            <span className="uyghur-text">تېكىست ئېلىش</span>
                            <span className="text-xs opacity-70">(Ctrl+Enter)</span>
                          </>
                        )}
                      </>
                    )}
                  </button>
                  {isMultiPage && !isProcessing && (
                    <button
                      onClick={processImage}
                      disabled={!image}
                      className={`px-5 py-4 rounded-xl font-medium flex items-center gap-2 transition-all disabled:opacity-50 ${
                        darkMode
                          ? 'bg-white/5 hover:bg-white/10 text-white border border-white/10'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                      }`}
                      title="Read only the page on screen (Ctrl+Enter)"
                    >
                      <ScanText className="w-4 h-4" />
                      <span className="uyghur-text">بۇ بەت</span>
                      <span className="text-xs opacity-70">Page {activePage + 1}</span>
                    </button>
                  )}
                </div>

                {/* Progress Bar */}
                {isProcessing && (
                  <div className={`w-full rounded-full h-2 overflow-hidden ${darkMode ? 'bg-white/10' : 'bg-slate-200'}`}>
                    <div
                      className="h-full rounded-full transition-all duration-300 bg-gradient-to-r from-indigo-500 to-purple-500"
                      style={{
                        width: `${batch
                          ? ((batch.current - 1 + progress / 100) / batch.total) * 100
                          : progress}%`,
                      }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {compareLayout && (
            <div className="min-w-0 lg:sticky lg:top-4">
              <ImlaSpellPanel
                check={imlaCheck}
                pages={pages}
                activePage={activePage}
                darkMode={darkMode}
                disabled={isProcessing}
                onGoToPage={setActivePage}
                sideBySide
                onToggleLayout={() => setPreferSideBySide(false)}
                onPickWord={showExtractedText ? pickWord : undefined}
              />
            </div>
          )}
          </div>

          {/* Result Area */}
          {(text || (isMultiPage && processedCount > 0)) && (
            <div className={`rounded-3xl p-6 border backdrop-blur-xl ${cardClass}`}>
              {/* Result Header */}
              <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                    darkMode ? 'bg-green-500/20 border border-green-500/30' : 'bg-green-100 border border-green-200'
                  }`}>
                    <FileText className="w-5 h-5 text-green-500" />
                  </div>
                  <div>
                    <h2 className={`font-semibold flex items-center gap-2 ${textClass}`}>
                      <span className="uyghur-text">نەتىجە</span>
                      {isMultiPage && (
                        <span className={`flex items-center gap-1 text-xs font-normal ${textMutedClass}`} dir="ltr">
                          <button
                            onClick={() => setActivePage((i) => Math.max(0, i - 1))}
                            disabled={activePage === 0}
                            className="p-0.5 rounded disabled:opacity-30 hover:text-indigo-400"
                            title="Previous page ([)"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <span>{activePage + 1} / {pages.length}</span>
                          <button
                            onClick={() => setActivePage((i) => Math.min(pages.length - 1, i + 1))}
                            disabled={activePage === pages.length - 1}
                            className="p-0.5 rounded disabled:opacity-30 hover:text-indigo-400"
                            title="Next page (])"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      )}
                    </h2>
                    <div className={`text-xs ${textMutedClass} flex items-center gap-2`}>
                      <span>{wordCount} words</span>
                      <span>•</span>
                      <span>{charCount} chars</span>
                      {confidence !== null && confidence !== undefined && (
                        <>
                          <span>•</span>
                          <span className={confidence > 80 ? 'text-green-500' : confidence > 60 ? 'text-yellow-500' : 'text-red-500'}>
                            {confidence}% confidence
                          </span>
                        </>
                      )}
                      {aiResult && (
                        <>
                          <span>•</span>
                          <span className="text-indigo-400 flex items-center gap-1">
                            <Sparkle className="w-3 h-3" />
                            {aiResult.sourceLabel}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={speakText}
                    className={`p-2.5 rounded-xl transition-all ${
                      isSpeaking
                        ? 'bg-indigo-500 text-white'
                        : iconButtonClass
                    }`}
                    title="Text-to-Speech"
                  >
                    {isSpeaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  {/* Word editor. Offered only when the result carries geometry —
                      an AI transcription has no per-word boxes. */}
                  {ocrResult?.lines?.length > 0 && preprocessInfo && (
                    <button
                      onClick={() => setShowBoxEditor(!showBoxEditor)}
                      className={`p-2.5 rounded-xl transition-all ${
                        showBoxEditor
                          ? 'bg-indigo-500 text-white'
                          : iconButtonClass
                      }`}
                      title="Edit words on the image"
                    >
                      <ScanText className="w-4 h-4" />
                    </button>
                  )}
                  <ScriptSwitch current={currentScript} onChange={convertAllPages} darkMode={darkMode} />
                  <button
                    onClick={copyToClipboard}
                    className={`px-4 py-2 rounded-xl flex items-center gap-2 transition-all ${
                      copied
                        ? 'bg-green-500/20 text-green-400'
                        : iconButtonClass
                    }`}
                  >
                    {copied ? <CheckCircle className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span className="text-sm">{copied ? 'Copied!' : formatted ? 'Copy original' : 'Copy'}</span>
                  </button>
                  <ExportMenu
                    darkMode={darkMode}
                    pageCount={pages.length}
                    onText={downloadText}
                    onDocx={downloadDocx}
                    onMarkdown={downloadMarkdown}
                    onPdf={downloadSearchablePdf}
                    onGroundTruth={downloadGroundTruth}
                    canGroundTruth={groundTruthAvailable}
                    onFormattedText={formatted ? downloadFormattedText : null}
                    formattedLabel={formatted ? READING_MODE_NAMES[readingMode] : null}
                  />
                  <button
                    onClick={shareToWhatsApp}
                    className={`p-2.5 rounded-xl transition-all ${iconButtonClass}`}
                    title="Share to WhatsApp"
                  >
                    <MessageCircle className="w-4 h-4" />
                  </button>
                  <button
                    onClick={shareToTelegram}
                    className={`p-2.5 rounded-xl transition-all ${iconButtonClass}`}
                    title="Share to Telegram"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Word editor, when open. Keyed on the result so a fresh
                  recognition remounts it with a clean document rather than
                  mirroring the prop into state. */}
              {showBoxEditor && ocrResult && preprocessInfo && (
                <div className="mb-4">
                  <BoxEditor
                    key={`${page.id}-${ocrResult.durationMs}-${ocrResult.lines?.length ?? 0}`}
                    result={ocrResult}
                    imageUrl={preprocessInfo.dataUrl}
                    darkMode={darkMode}
                    onApply={applyBoxEdits}
                    onClose={() => setShowBoxEditor(false)}
                  />
                </div>
              )}

              {/* Local text checks first: they are free, instant and private,
                  and often remove the reason to escalate at all. */}
              <CorrectionPanel
                text={text}
                darkMode={darkMode}
                onApply={(value) => setText(value, 'check')}
              />

              {/* Spelling check against Imla's full dictionary. On a button
                  press only, because it sends the words to imla.idirak.com. */}
              {!compareLayout && pages.some((p) => (p.text ?? '').trim()) && (
                <ImlaSpellPanel
                  check={imlaCheck}
                  pages={pages}
                  activePage={activePage}
                  darkMode={darkMode}
                  disabled={isProcessing}
                  onGoToPage={setActivePage}
                  onToggleLayout={imlaCheck.hasResults ? () => setPreferSideBySide(true) : undefined}
                />
              )}

              {/* Format for reading: a separate reading copy of this page. */}
              {text.trim() && (
                <ReadingFormatControl
                  mode={readingMode}
                  onChange={setReadingMode}
                  darkMode={darkMode}
                  pageLabel={isMultiPage ? `page ${activePage + 1}` : null}
                  onHelp={() => openGuide('reading')}
                />
              )}

              {/* AI fallback. Offered only where the server reports a provider is
                  configured, and never triggered automatically. */}
              {aiAvailability?.available && (
                <div className={`mb-4 rounded-xl px-4 py-3 ${
                  shouldSuggestFallback(ocrResult)
                    ? darkMode ? 'bg-amber-500/10 border border-amber-500/30' : 'bg-amber-50 border border-amber-200'
                    : darkMode ? 'bg-black/30' : 'bg-slate-100'
                }`}>
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className={`text-xs ${textMutedClass} flex items-start gap-2`}>
                      {shouldSuggestFallback(ocrResult) ? (
                        <>
                          <AlertTriangle className="w-4 h-4 mt-px text-amber-500 shrink-0" />
                          <span>
                            <span className={darkMode ? 'text-amber-300' : 'text-amber-700'}>
                              This result looks unreliable.
                            </span>{' '}
                            {aiAvailability.label} reads handwriting and damaged scans far better
                            than the on-device engine.
                          </span>
                        </>
                      ) : (
                        <>
                          <Sparkle className="w-4 h-4 mt-px text-indigo-400 shrink-0" />
                          <span>Not quite right? Try a second opinion from {aiAvailability.label}.</span>
                        </>
                      )}
                    </div>

                    <button
                      onClick={runAiFallback}
                      disabled={isTranscribingWithAi || !image || !isOnline || aiQuota?.remaining === 0}
                      className="px-4 py-2 rounded-xl text-sm font-medium flex items-center gap-2 transition-all bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white disabled:opacity-50 shrink-0"
                    >
                      {isTranscribingWithAi ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Reading…</span>
                        </>
                      ) : (
                        <>
                          <Sparkle className="w-4 h-4" />
                          <span>Improve with AI</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Sending the image off the device is worth stating plainly,
                      once, at the point of decision. */}
                  <p className={`mt-2 text-[11px] ${textMutedClass} opacity-70 flex items-center justify-between gap-3 flex-wrap`}>
                    <span>Sends this image to {aiAvailability.label} for transcription. Nothing is stored.</span>
                    {aiQuota?.limit != null && (
                      <span
                        className={aiQuota.remaining === 0 ? 'text-amber-400' : ''}
                        title={`Resets ${new Date(aiQuota.resetAt).toLocaleString()}`}
                      >
                        {aiQuota.remaining} / {aiQuota.limit} AI reads left today
                      </span>
                    )}
                  </p>

                  {aiError && (
                    <p className="mt-2 text-xs text-red-400 flex items-center gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {aiError}
                    </p>
                  )}
                </div>
              )}

              {/* Text Area — or, while a reading format is chosen, its preview. */}
              {formatted && (
                <ReadingPreview
                  key={`${page.id}-${readingMode}`}
                  result={formatted}
                  copy={shownCopy}
                  onEditCopy={(value) => setCopyEdit(editCopy(copyEdit, formatted.text, value))}
                  onDiscardCopy={() => setCopyEdit(null)}
                  onKeepCopy={() => setCopyEdit(keepCopy(copyEdit, formatted.text))}
                  darkMode={darkMode}
                  modeLabel={READING_MODE_NAMES[readingMode]}
                  onBack={() => setReadingMode('original')}
                  onEdit={() => {
                    setReadingMode('original');
                    // The text box is shown again on the next render.
                    setTimeout(() => textAreaRef.current?.focus(), 0);
                  }}
                  onToggleBreak={setBreakOverride}
                  onResetBreaks={resetBreakOverrides}
                  overrideCount={Object.keys(readingOverrides).length}
                />
              )}
              <div hidden={Boolean(formatted)}>
                {/* Edit bar: says plainly that the result is editable, and puts
                    every way to edit it in one place, as full-size buttons. */}
                <div className={`mb-3 rounded-2xl border p-4 ${darkMode ? 'bg-black/30 border-white/10' : 'bg-slate-50 border-slate-200'}`}>
                  <div className="mb-3 flex items-center justify-between gap-3 flex-wrap">
                    <label htmlFor="result-text" className={`flex items-center gap-2.5 cursor-text ${textClass}`}>
                      <span className="w-9 h-9 rounded-xl bg-indigo-500/15 flex items-center justify-center shrink-0">
                        <PencilLine className="w-5 h-5 text-indigo-400" />
                      </span>
                      <span className="flex flex-col leading-tight">
                        <span className="uyghur-text text-base font-semibold">{EDIT_LABELS_UG.edit}</span>
                        <span className={`text-xs ${textMutedClass}`}>
                          <span className="uyghur-text">{EDIT_LABELS_UG.hint}</span> · Edit
                        </span>
                      </span>
                      {isEdited && (
                        <span className="px-2.5 py-1 rounded-full text-xs bg-amber-500/15 text-amber-400" data-testid="edited-badge">
                          <span className="uyghur-text">{EDIT_LABELS_UG.edited}</span> · edited
                        </span>
                      )}
                    </label>
                    <button
                      type="button"
                      onClick={() => openGuide('edit')}
                      className={`px-3 py-2 rounded-xl text-sm flex items-center gap-1.5 transition-all ${
                        darkMode ? 'text-indigo-300 hover:bg-white/10' : 'text-indigo-600 hover:bg-indigo-50'
                      }`}
                    >
                      <CircleHelp className="w-4 h-4" />
                      <span className="uyghur-text">قانداق ئىشلىتىمەن؟</span>
                      <span className="text-xs opacity-75" dir="ltr">How?</span>
                    </button>
                  </div>
                  <div className="flex items-stretch gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => stepEdit(-1)}
                      disabled={!canUndo(pageHistory)}
                      className={`${editButtonClass} disabled:opacity-40 disabled:cursor-not-allowed`}
                      title="Undo the last change (Ctrl+Z outside the text box)"
                      aria-label="Undo"
                    >
                      <Undo className="w-4 h-4 rtl:-scale-x-100" />
                      <span className="uyghur-text">{EDIT_LABELS_UG.undo}</span>
                      <span className="text-xs opacity-70">Undo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => stepEdit(1)}
                      disabled={!canRedo(pageHistory)}
                      className={`${editButtonClass} disabled:opacity-40 disabled:cursor-not-allowed`}
                      title="Redo (Ctrl+Shift+Z or Ctrl+Y outside the text box)"
                      aria-label="Redo"
                    >
                      <Redo className="w-4 h-4 rtl:-scale-x-100" />
                      <span className="uyghur-text">{EDIT_LABELS_UG.redo}</span>
                      <span className="text-xs opacity-70">Redo</span>
                    </button>
                    {ocrResult?.lines?.length > 0 && preprocessInfo && (
                      <button
                        type="button"
                        onClick={() => setShowBoxEditor(!showBoxEditor)}
                        aria-pressed={showBoxEditor}
                        className={showBoxEditor
                          ? `${editButtonBase} border-indigo-500 bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-lg shadow-indigo-500/25`
                          : editButtonClass}
                        title="Fix words one by one on the page image"
                      >
                        <ScanText className="w-4 h-4" />
                        <span className="uyghur-text">{EDIT_LABELS_UG.onImage}</span>
                        <span className="text-xs opacity-70">Fix on image</span>
                      </button>
                    )}
                    {isEdited && (
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm('Discard your edits on this page and restore the recognised text?')) {
                            setText(ocrResult.text, 'restore');
                          }
                        }}
                        className={editButtonClass}
                        title="Restore the text as it was recognised"
                      >
                        <Undo2 className="w-4 h-4" />
                        <span className="uyghur-text">{EDIT_LABELS_UG.restore}</span>
                        <span className="text-xs opacity-70">Restore</span>
                      </button>
                    )}
                  </div>
                </div>
                <div className={`rounded-xl p-4 border transition-colors focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/30 ${
                  darkMode ? 'bg-black/40 border-white/15 hover:border-white/30' : 'bg-white border-slate-300 hover:border-slate-400'
                }`}>
                  <textarea
                    id="result-text"
                    ref={textAreaRef}
                    value={text}
                    onChange={(e) => setText(e.target.value, 'typing')}
                    placeholder={isMultiPage && !text ? `Page ${activePage + 1} has not been read yet.` : undefined}
                    className={`w-full h-72 min-h-40 bg-transparent uyghur-text leading-relaxed text-lg resize-y focus:outline-none cursor-text ${textClass}`}
                    dir="auto"
                    spellCheck={false}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className={`py-6 border-t ${darkMode ? 'border-white/5 bg-black' : 'border-slate-200 bg-white'}`}>
        <div className="flex justify-center items-center gap-3">
          {[
            { href: 'https://instagram.com/uyghurai', icon: Instagram, hoverClass: 'hover:bg-gradient-to-br hover:from-purple-600 hover:to-pink-500' },
            { href: 'https://twitter.com/uyghurai', icon: Twitter, hoverClass: 'hover:bg-slate-800' },
            { href: 'https://youtube.com/@UyghurAI', icon: Youtube, hoverClass: 'hover:bg-red-600' },
            { href: 'https://idirak.com', icon: Globe, hoverClass: 'hover:bg-gradient-to-br hover:from-indigo-600 hover:to-purple-600' },
            { href: 'https://ko-fi.com/uyghurAI', icon: Coffee, hoverClass: 'hover:bg-yellow-500' },
          ].map(({ href, icon: Icon, hoverClass }) => (
            <a
              key={href}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-300 hover:scale-110 hover:text-white ${
                darkMode
                  ? `bg-white/5 text-gray-500 border border-white/5 ${hoverClass}`
                  : `bg-slate-100 text-slate-500 border border-slate-200 ${hoverClass}`
              }`}
            >
              <Icon className="w-5 h-5" />
            </a>
          ))}
        </div>
        <nav aria-label="Idirak network" className="mt-5 flex flex-wrap justify-center gap-3 text-sm text-slate-500">
          <strong lang="ug" dir="rtl">ئىدراك تورى</strong>
          <a href="https://www.idirak.com/">Idirak</a>
          <a href="https://www.idirak.com/projects">Projects</a>
          <a href="https://lughet.idirak.com/">Lughet</a>
          <a href="https://ogen.idirak.com/">Ogen</a>
          <a href="https://elipbe.idirak.com/">Elipbe</a>
          <a href="https://bilik.idirak.com/">Bilik</a>
        </nav>
      </footer>

      {/* History Modal */}
      {showHistory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setShowHistory(false)}>
          <div
            className={`w-full max-w-2xl max-h-[80vh] rounded-2xl p-6 overflow-hidden ${darkMode ? 'bg-slate-900 border border-white/10' : 'bg-white border border-slate-200'}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className={`text-lg font-semibold flex items-center gap-2 ${textClass}`}>
                <History className="w-5 h-5 text-indigo-400" />
                <span className="uyghur-text">تارىخ</span>
              </h3>
              <div className="flex gap-2">
                <button
                  onClick={() => historyImportRef.current?.click()}
                  className={`p-2 rounded-lg ${darkMode ? 'text-gray-400 hover:bg-white/10' : 'text-slate-500 hover:bg-slate-100'}`}
                  title="Import history (.json)"
                >
                  <FileUp className="w-4 h-4" />
                </button>
                <input
                  ref={historyImportRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={importHistoryFile}
                />
                {history.length > 0 && (
                  <>
                    <button
                      onClick={exportHistoryFile}
                      className={`p-2 rounded-lg ${darkMode ? 'text-gray-400 hover:bg-white/10' : 'text-slate-500 hover:bg-slate-100'}`}
                      title="Export history (.json) — readable by both UyghurAI OCR apps"
                    >
                      <FileDown className="w-4 h-4" />
                    </button>
                    <button
                      onClick={clearHistory}
                      className="p-2 rounded-lg text-red-400 hover:bg-red-500/10"
                      title="Clear history"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
                <button
                  onClick={() => setShowHistory(false)}
                  className={`p-2 rounded-lg ${darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'}`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            {historyNotice && (
              <p className={`mb-3 text-xs ${textMutedClass}`}>{historyNotice}</p>
            )}
            <div className="overflow-y-auto max-h-[60vh] space-y-3">
              {history.length === 0 ? (
                <p className={`text-center py-8 ${textMutedClass}`}>No history yet</p>
              ) : (
                history.map((entry) => (
                  <div
                    key={entry.id}
                    onClick={() => loadFromHistory(entry)}
                    className={`p-4 rounded-xl cursor-pointer transition-all ${
                      darkMode ? 'bg-white/5 hover:bg-white/10' : 'bg-slate-50 hover:bg-slate-100 border border-slate-200'
                    }`}
                  >
                    <div className="flex gap-4">
                      {(entry.thumbnail || entry.image) ? (
                        <img src={entry.thumbnail ?? entry.image} alt="" className="w-16 h-16 object-cover rounded-lg" />
                      ) : (
                        <div className={`w-16 h-16 rounded-lg flex items-center justify-center ${darkMode ? 'bg-white/5' : 'bg-slate-100'}`}>
                          <FileText className={`w-5 h-5 ${textMutedClass}`} />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm truncate uyghur-text ${textClass}`}>
                          {entry.text.substring(0, 100)}...
                        </p>
                        <p className={`text-xs mt-1 ${textMutedClass}`}>
                          {new Date(entry.createdAt).toLocaleString()}
                          {entry.pages?.length > 1 && ` · ${entry.pages.length} pages`}
                        </p>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {guideSection !== null && (
        <Guide section={guideSection} darkMode={darkMode} onClose={closeGuide} onSection={showGuideSection} />
      )}

      {/* Keyboard Shortcuts Modal */}
      {showShortcuts && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setShowShortcuts(false)}>
          <div
            className={`w-full max-w-md rounded-2xl p-6 ${darkMode ? 'bg-slate-900 border border-white/10' : 'bg-white border border-slate-200'}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className={`text-lg font-semibold flex items-center gap-2 ${textClass}`}>
                <Keyboard className="w-5 h-5 text-indigo-400" />
                Keyboard Shortcuts
              </h3>
              <button
                onClick={() => setShowShortcuts(false)}
                className={`p-2 rounded-lg ${darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              {[
                { key: 'Ctrl + V', action: 'Paste image from clipboard' },
                { key: 'Ctrl + Enter', action: 'Process image (OCR)' },
                { key: 'Ctrl + C', action: 'Copy extracted text' },
                { key: 'Ctrl + S', action: 'Download text file' },
                { key: 'Ctrl + Z  /  Ctrl + Y', action: 'Undo / redo a change (outside the text box)' },
                { key: '[  /  ]', action: 'Previous / next page' },
                { key: '?', action: 'Show shortcuts' },
                { key: 'Esc', action: 'Close modals' },
              ].map(({ key, action }) => (
                <div key={key} className={`flex items-center justify-between py-2 border-b ${darkMode ? 'border-white/5' : 'border-slate-100'}`}>
                  <span className={textMutedClass}>{action}</span>
                  <kbd className={`px-2 py-1 rounded text-xs font-mono ${darkMode ? 'bg-white/10' : 'bg-slate-100'}`}>{key}</kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;

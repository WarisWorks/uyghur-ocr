import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Upload, Camera, FileText, Copy, Download, Loader2, X, CheckCircle,
  Languages, Instagram, Twitter, Youtube, Globe, Sparkles, History,
  Sun, Moon, Volume2, VolumeX, RefreshCw, Keyboard, Trash2,
  MessageCircle, Send, RotateCcw, Contrast, ChevronDown, Scan, Coffee,
  Wand2, SlidersHorizontal, Sparkle, AlertTriangle, ScanText
} from 'lucide-react';
import { ulyToArabic, arabicToUly, detectScript } from './utils/scriptConverter';
import { preprocessImage, downscaleToDataUrl, PRESET_LABELS, PRESETS } from './preprocess';
import { recognize, terminateWorker, SEGMENTATION_MODES } from './ocr/engine';
import {
  transcribeWithVisionModel,
  getFallbackAvailability,
  shouldSuggestFallback,
  FallbackError,
} from './ai';
import FileUpload from './components/FileUpload';
import CorrectionPanel from './components/CorrectionPanel';
import BoxEditor from './components/BoxEditor';

function App() {
  // Core states
  const [image, setImage] = useState(null);
  const [text, setText] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [copied, setCopied] = useState(false);
  const [language, setLanguage] = useState('uig');

  // New feature states
  const [darkMode, setDarkMode] = useState(true);
  const [history, setHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [imageAdjustments, setImageAdjustments] = useState({
    brightness: 100,
    contrast: 100,
    rotation: 0
  });
  const [showImageTools, setShowImageTools] = useState(false);
  const [confidence, setConfidence] = useState(null);

  // Preprocessing + segmentation controls
  const [preprocessPreset, setPreprocessPreset] = useState('auto');
  const [segmentationMode, setSegmentationMode] = useState('auto');
  const [preprocessInfo, setPreprocessInfo] = useState(null);
  const [showPreprocessedPreview, setShowPreprocessedPreview] = useState(false);
  const [ocrResult, setOcrResult] = useState(null);

  // AI fallback. Never invoked automatically — sending an image to a provider
  // is a deliberate act by the user, so it is always behind a button press.
  const [aiAvailability, setAiAvailability] = useState(null);
  const [isTranscribingWithAi, setIsTranscribingWithAi] = useState(false);
  const [aiError, setAiError] = useState(null);
  const [aiResult, setAiResult] = useState(null);

  // Word-level box editor
  const [showBoxEditor, setShowBoxEditor] = useState(false);

  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const dropZoneRef = useRef(null);
  const mainContentRef = useRef(null);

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

  // Load history from localStorage
  useEffect(() => {
    const savedHistory = localStorage.getItem('ocrHistory');
    if (savedHistory) {
      setHistory(JSON.parse(savedHistory));
    }
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme) {
      setDarkMode(savedTheme === 'dark');
    }
  }, []);

  // Ask the server once whether an AI fallback is configured, so the button is
  // only shown on deployments that can actually serve it.
  useEffect(() => {
    let cancelled = false;
    getFallbackAvailability().then((info) => {
      if (!cancelled) setAiAvailability(info);
    });
    return () => { cancelled = true; };
  }, []);

  // Release the OCR worker when the app goes away. The engine keeps one alive
  // between runs so repeated recognitions on the same image stay fast.
  useEffect(() => () => { terminateWorker(); }, []);

  // Save history to localStorage
  const saveToHistory = useCallback((imageData, extractedText, lang) => {
    const newEntry = {
      id: Date.now(),
      image: imageData,
      text: extractedText,
      language: lang,
      date: new Date().toLocaleString()
    };
    const updatedHistory = [newEntry, ...history].slice(0, 20); // Keep last 20
    setHistory(updatedHistory);
    localStorage.setItem('ocrHistory', JSON.stringify(updatedHistory));
  }, [history]);

  // Toggle theme
  const toggleTheme = () => {
    setDarkMode(!darkMode);
    localStorage.setItem('theme', !darkMode ? 'dark' : 'light');
  };

  // Check if mobile device
  const isMobile = () => {
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
  };

  // Handle image upload
  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
  };

  const processFile = async (file) => {
    if (file && file.type.startsWith('image/')) {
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

        setImage(imageData);
        setText('');
        setConfidence(null);
        setOcrResult(null);
        setPreprocessInfo(null);
        setAiError(null);
        setAiResult(null);
        setImageAdjustments({ brightness: 100, contrast: 100, rotation: 0 });
      };
      reader.readAsDataURL(file);
    }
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
      processFile(files[0]);
    }
  };

  // Paste from clipboard
  useEffect(() => {
    const handlePaste = (e) => {
      const items = e.clipboardData?.items;
      if (items) {
        for (const item of items) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) processFile(file);
            break;
          }
        }
      }
    };

    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Ctrl/Cmd + Enter to process
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && image && !isProcessing) {
        e.preventDefault();
        processImage();
      }
      // Ctrl/Cmd + C to copy (when text exists and not in textarea)
      if ((e.ctrlKey || e.metaKey) && e.key === 'c' && text && document.activeElement.tagName !== 'TEXTAREA') {
        copyToClipboard();
      }
      // Ctrl/Cmd + S to download
      if ((e.ctrlKey || e.metaKey) && e.key === 's' && text) {
        e.preventDefault();
        downloadText();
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
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [image, isProcessing, text]);

  // Process image with OCR
  const processImage = async (retryCount = 0) => {
    if (!image) return;

    setIsProcessing(true);
    setProgress(0);
    setText('');
    setConfidence(null);
    setPreprocessInfo(null);
    setOcrResult(null);
    setAiError(null);
    setAiResult(null);
    setShowBoxEditor(false);

    try {
      // 1. Preprocess. This also bakes in the brightness/contrast/rotation the
      //    user set — previously those only affected the CSS preview and were
      //    silently dropped before recognition.
      let ocrInput = image;
      let steps = [];
      let info = null;

      try {
        const prepared = await preprocessImage(image, {
          preset: preprocessPreset,
          adjustments: imageAdjustments,
          // Retrying means the first attempt exhausted memory, so cap harder.
          maxEdge: retryCount > 0 ? 1600 : (isMobile() ? 2000 : 2600),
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
        setPreprocessInfo(info);
      } catch (err) {
        // Preprocessing is an enhancement, never a gate: if it fails the
        // original image still goes to the engine.
        console.warn('Preprocessing failed, using original image:', err);
      }

      // 2. Recognize.
      const result = await recognize(ocrInput, {
        language,
        mode: segmentationMode,
        onProgress: setProgress,
        imageSize: info ? { width: info.width, height: info.height } : undefined,
        preprocessSteps: steps,
      });

      setText(result.text);
      setConfidence(result.confidence);
      setOcrResult(result);
      saveToHistory(image, result.text, language);
    } catch (error) {
      console.error('OCR Error:', error);

      // Retry once with a tighter size budget — the usual cause on mobile is
      // the WASM heap, not the image itself.
      if (retryCount === 0) {
        console.log('Retrying with a smaller image...');
        await terminateWorker();
        setIsProcessing(false);
        return processImage(1);
      }

      setText('خاتالىق يۈز بەردى. رەسىمنى كىچىكلىتىپ قايتا سىناڭ.\nError occurred. Try with a smaller image.');
    } finally {
      setIsProcessing(false);
      setProgress(0);
    }
  };

  // Escalate to the vision model. Always user-initiated: this is the only path
  // in the app that sends an image off the device.
  const runAiFallback = async () => {
    if (!image || isTranscribingWithAi) return;

    setIsTranscribingWithAi(true);
    setAiError(null);

    try {
      // Send the preprocessed image where we have one — it is the same image
      // Tesseract saw, deskewed and cleaned, which helps the vision model too.
      const source = preprocessInfo?.dataUrl ?? image;

      const result = await transcribeWithVisionModel({ image: source, language });

      if (!result.text.trim()) {
        setAiError('The model could not find any readable text in this image.');
        return;
      }

      setText(result.text);
      setConfidence(null);
      setAiResult(result);
      setOcrResult(result);
      saveToHistory(image, result.text, language);
    } catch (error) {
      console.error('AI fallback error:', error);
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

  // Download as text file
  const downloadText = (format = 'txt') => {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ocr-text-${Date.now()}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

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

  // Script conversion
  const convertScript = () => {
    const currentScript = detectScript(text);
    if (currentScript === 'arabic') {
      setText(arabicToUly(text));
    } else {
      setText(ulyToArabic(text));
    }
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
    setImage(null);
    setText('');
    setProgress(0);
    setConfidence(null);
    setOcrResult(null);
    setPreprocessInfo(null);
    setShowPreprocessedPreview(false);
    setAiError(null);
    setAiResult(null);
    setShowBoxEditor(false);
    setImageAdjustments({ brightness: 100, contrast: 100, rotation: 0 });
  };

  // Clear history
  const clearHistory = () => {
    setHistory([]);
    localStorage.removeItem('ocrHistory');
  };

  // Load from history
  const loadFromHistory = (entry) => {
    setImage(entry.image);
    setText(entry.text);
    setLanguage(entry.language);
    setShowHistory(false);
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
            </div>

            <div className="flex items-center gap-2">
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
            Extract text from images instantly with advanced OCR technology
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
        <div className="max-w-4xl mx-auto">
          {/* Section Header */}
          <div className="text-center mb-8">
            <h2 className={`text-2xl md:text-3xl font-bold mb-2 ${textClass}`}>
              <span className="uyghur-text">تىل تاللاڭ ۋە رەسىم يۈكلەڭ</span>
            </h2>
            <p className={`${textMutedClass} flex items-center justify-center gap-2`}>
              Select language and upload image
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

          {/* Upload Area */}
          <div
            ref={dropZoneRef}
            onDragEnter={handleDragEnter}
            onDragLeave={handleDragLeave}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            className={`rounded-3xl p-6 mb-6 border backdrop-blur-xl transition-all duration-300 ${cardClass} ${
              isDragging ? 'border-indigo-500 bg-indigo-500/10 scale-[1.02]' : ''
            }`}
          >
            {!image ? (
              <div className={`border-2 border-dashed rounded-2xl transition-colors duration-300 ${
                isDragging
                  ? 'border-indigo-500 bg-indigo-500/5'
                  : darkMode ? 'border-white/20 hover:border-indigo-500/50' : 'border-slate-300 hover:border-indigo-400'
              }`}>
                <FileUpload
                  darkMode={darkMode}
                  onChange={(files) => {
                    if (files.length > 0) {
                      const file = files[0];
                      const reader = new FileReader();
                      reader.onload = (e) => {
                        setImage(e.target.result);
                        setText('');
                      };
                      reader.readAsDataURL(file);
                    }
                  }}
                  onCameraClick={() => cameraInputRef.current?.click()}
                />
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleImageUpload}
                  accept="image/*"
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

                {/* Image Preview */}
                <div className="relative overflow-hidden rounded-2xl">
                  <img
                    src={showPreprocessedPreview && preprocessInfo ? preprocessInfo.dataUrl : image}
                    alt="Uploaded"
                    className="w-full max-h-[350px] object-contain rounded-xl"
                    style={showPreprocessedPreview && preprocessInfo ? undefined : {
                      filter: `brightness(${imageAdjustments.brightness}%) contrast(${imageAdjustments.contrast}%)`,
                      transform: `rotate(${imageAdjustments.rotation}deg)`
                    }}
                  />
                  {showPreprocessedPreview && preprocessInfo && (
                    <span className="absolute top-2 left-2 px-2 py-1 rounded-lg text-[11px] font-medium bg-black/70 text-white backdrop-blur-sm">
                      What the OCR engine sees
                    </span>
                  )}
                </div>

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
                <div className="flex justify-center">
                  <button
                    onClick={() => processImage(0)}
                    disabled={isProcessing}
                    className="px-8 py-4 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-50 text-white rounded-xl font-semibold flex items-center gap-3 transition-all duration-300 shadow-lg shadow-indigo-500/25 hover:scale-105 disabled:hover:scale-100"
                  >
                    {isProcessing ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        <span className="uyghur-text">تېكىست ئېلىنىۋاتىدۇ... {progress}%</span>
                      </>
                    ) : (
                      <>
                        <FileText className="w-5 h-5" />
                        <span className="uyghur-text">تېكىست ئېلىش</span>
                        <span className="text-xs opacity-70">(Ctrl+Enter)</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Progress Bar */}
                {isProcessing && (
                  <div className={`w-full rounded-full h-2 overflow-hidden ${darkMode ? 'bg-white/10' : 'bg-slate-200'}`}>
                    <div
                      className="h-full rounded-full transition-all duration-300 bg-gradient-to-r from-indigo-500 to-purple-500"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Result Area */}
          {text && (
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
                    <h2 className={`font-semibold ${textClass}`}>
                      <span className="uyghur-text">نەتىجە</span>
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
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={speakText}
                    className={`p-2.5 rounded-xl transition-all ${
                      isSpeaking
                        ? 'bg-indigo-500 text-white'
                        : darkMode ? 'bg-white/5 hover:bg-white/10 text-gray-400' : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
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
                          : darkMode ? 'bg-white/5 hover:bg-white/10 text-gray-400' : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                      }`}
                      title="Edit words on the image"
                    >
                      <ScanText className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    onClick={convertScript}
                    className={`p-2.5 rounded-xl transition-all ${darkMode ? 'bg-white/5 hover:bg-white/10 text-gray-400' : 'bg-slate-100 hover:bg-slate-200 text-slate-600'}`}
                    title="Convert Script (ULY ↔ Arabic)"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                  <button
                    onClick={copyToClipboard}
                    className={`px-4 py-2 rounded-xl flex items-center gap-2 transition-all ${
                      copied
                        ? 'bg-green-500/20 text-green-400'
                        : darkMode ? 'bg-white/5 hover:bg-white/10 text-gray-400' : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                    }`}
                  >
                    {copied ? <CheckCircle className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span className="text-sm">{copied ? 'Copied!' : 'Copy'}</span>
                  </button>
                  <button
                    onClick={() => downloadText('txt')}
                    className={`p-2.5 rounded-xl transition-all ${darkMode ? 'bg-white/5 hover:bg-white/10 text-gray-400' : 'bg-slate-100 hover:bg-slate-200 text-slate-600'}`}
                    title="Download"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    onClick={shareToWhatsApp}
                    className={`p-2.5 rounded-xl transition-all ${darkMode ? 'bg-white/5 hover:bg-white/10 text-gray-400' : 'bg-slate-100 hover:bg-slate-200 text-slate-600'}`}
                    title="Share to WhatsApp"
                  >
                    <MessageCircle className="w-4 h-4" />
                  </button>
                  <button
                    onClick={shareToTelegram}
                    className={`p-2.5 rounded-xl transition-all ${darkMode ? 'bg-white/5 hover:bg-white/10 text-gray-400' : 'bg-slate-100 hover:bg-slate-200 text-slate-600'}`}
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
                    key={`${ocrResult.durationMs}-${ocrResult.lines?.length ?? 0}`}
                    result={ocrResult}
                    imageUrl={preprocessInfo.dataUrl}
                    darkMode={darkMode}
                    onApply={(newText) => { setText(newText); setShowBoxEditor(false); }}
                    onClose={() => setShowBoxEditor(false)}
                  />
                </div>
              )}

              {/* Local text checks first: they are free, instant and private,
                  and often remove the reason to escalate at all. */}
              <CorrectionPanel
                text={text}
                darkMode={darkMode}
                onApply={setText}
              />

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
                      disabled={isTranscribingWithAi}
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
                  <p className={`mt-2 text-[11px] ${textMutedClass} opacity-70`}>
                    Sends this image to {aiAvailability.label} for transcription. Nothing is stored.
                  </p>

                  {aiError && (
                    <p className="mt-2 text-xs text-red-400 flex items-center gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {aiError}
                    </p>
                  )}
                </div>
              )}

              {/* Text Area */}
              <div className={`rounded-xl p-4 ${darkMode ? 'bg-black/40' : 'bg-slate-50 border border-slate-200'}`}>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  className={`w-full h-56 bg-transparent uyghur-text leading-relaxed text-lg resize-none focus:outline-none ${textClass}`}
                  dir="auto"
                />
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
                {history.length > 0 && (
                  <button
                    onClick={clearHistory}
                    className="p-2 rounded-lg text-red-400 hover:bg-red-500/10"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  onClick={() => setShowHistory(false)}
                  className={`p-2 rounded-lg ${darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'}`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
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
                      <img src={entry.image} alt="" className="w-16 h-16 object-cover rounded-lg" />
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm truncate uyghur-text ${textClass}`}>
                          {entry.text.substring(0, 100)}...
                        </p>
                        <p className={`text-xs mt-1 ${textMutedClass}`}>{entry.date}</p>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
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

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera, X, Check, ChevronLeft, ChevronRight, Trash2, RotateCcw, Loader2, ImagePlus,
} from 'lucide-react';
import { T, useT } from '../i18n/language';
import { scannerCopy as copy, fill } from '../content/ocr';
import { findPage } from '../preprocess/perspective';
import { useDialogFocus } from './ui/useDialogFocus';

/** Longest edge of a captured page: plenty for OCR, light on a phone's memory. */
const CAPTURE_EDGE = 2400;
/** Width of the frames checked for a page outline while aiming. */
const DETECT_WIDTH = 360;
const DETECT_EVERY_MS = 450;

let nextShotId = 1;

/**
 * Scan a book with the phone: the back camera full screen, a live outline of
 * the page when one is found, and a shutter that takes page after page. The
 * shots line up in a tray to reorder, remove or retake before Done hands them
 * over as one document. Straightening happens later, when the pages are read.
 *
 * Where the camera cannot be opened from the page (no permission, an old
 * browser, a desktop without one), the phone's own camera is used for each
 * shot instead, through a file input.
 */
export default function BookScanner({ onDone, onClose }) {
  const t = useT();
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const detectCanvasRef = useRef(null);
  const inputRef = useRef(null);
  const dialogRef = useRef(null);
  useDialogFocus(dialogRef, { initial: '[data-testid=scanner-shutter]' });
  const [mode, setMode] = useState('starting'); // starting | live | fallback
  const [shots, setShots] = useState([]);
  const [retakeIndex, setRetakeIndex] = useState(null);
  const [outline, setOutline] = useState(null); // {corners, width, height}
  const [flash, setFlash] = useState(false);
  const [busy, setBusy] = useState(false);

  // Open the back camera.
  useEffect(() => {
    let cancelled = false;
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMode('fallback');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        setMode('live');
      } catch {
        if (!cancelled) setMode('fallback');
      }
    };
    start();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  // While aiming, look for the page now and then, for the outline.
  useEffect(() => {
    if (mode !== 'live') return undefined;
    const timer = setInterval(() => {
      const video = videoRef.current;
      if (!video || !video.videoWidth) return;
      const canvas = detectCanvasRef.current ?? (detectCanvasRef.current = document.createElement('canvas'));
      const scale = DETECT_WIDTH / video.videoWidth;
      canvas.width = DETECT_WIDTH;
      canvas.height = Math.round(video.videoHeight * scale);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      try {
        const page = findPage(ctx.getImageData(0, 0, canvas.width, canvas.height));
        setOutline(page ? { corners: page.corners, width: canvas.width, height: canvas.height } : null);
      } catch {
        setOutline(null);
      }
    }, DETECT_EVERY_MS);
    return () => clearInterval(timer);
  }, [mode]);

  const addShot = useCallback((url) => {
    setShots((prev) => {
      if (retakeIndex !== null && prev[retakeIndex]) {
        const next = [...prev];
        next[retakeIndex] = { id: nextShotId++, url };
        return next;
      }
      return [...prev, { id: nextShotId++, url }];
    });
    setRetakeIndex(null);
  }, [retakeIndex]);

  const capture = useCallback(() => {
    const video = videoRef.current;
    if (mode !== 'live' || !video?.videoWidth || busy) return;
    setBusy(true);
    const scale = Math.min(1, CAPTURE_EDGE / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    addShot(canvas.toDataURL('image/jpeg', 0.9));
    setFlash(true);
    setTimeout(() => setFlash(false), 150);
    setTimeout(() => setBusy(false), 250);
  }, [mode, busy, addShot]);

  const fromPhoneCamera = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => addShot(reader.result);
    reader.readAsDataURL(file);
  };

  const close = useCallback(() => {
    if (shots.length && !window.confirm(fill(t(copy.discardConfirm), { n: shots.length }))) return;
    onClose();
  }, [shots.length, onClose, t]);

  // Space or Enter takes a photo; Escape closes.
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); close(); }
      if ((event.key === ' ' || event.key === 'Enter') && event.target === document.body) {
        event.preventDefault();
        capture();
      }
    };
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [close, capture]);

  const move = (index, by) => {
    setShots((prev) => {
      const to = index + by;
      if (to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });
  };
  const remove = (index) => {
    setShots((prev) => prev.filter((_, i) => i !== index));
    setRetakeIndex(null);
  };

  // The outline is measured on a small frame; the SVG scales it over the video.
  const vw = outline?.width ?? 16;
  const vh = outline?.height ?? 9;
  const takeLabel = retakeIndex !== null ? fill(t(copy.retakeHint), { n: retakeIndex + 1 }) : t(copy.capture);

  return createPortal(
    <div ref={dialogRef} tabIndex={-1} className="fixed inset-0 z-[70] bg-black text-white flex flex-col focus:outline-none" role="dialog" aria-modal="true" aria-labelledby="scanner-title" data-testid="book-scanner">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <h2 id="scanner-title" className="font-semibold flex items-center gap-2">
          <Camera className="w-5 h-5 text-indigo-300" aria-hidden="true" />
          <T v={copy.title} />
        </h2>
        <button type="button" onClick={close} className="min-h-11 min-w-11 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center" aria-label={t(copy.close)} title={t(copy.close)}>
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* The camera, or the fallback. */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`absolute inset-0 w-full h-full object-contain ${mode === 'live' ? '' : 'invisible'}`}
          data-testid="scanner-video"
        />
        {mode === 'live' && outline && (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox={`0 0 ${vw} ${vh}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true" data-testid="scanner-outline">
            <polygon
              points={outline.corners.map(([x, y]) => `${x},${y}`).join(' ')}
              fill="rgba(99,102,241,0.15)"
              stroke="rgb(129,140,248)"
              strokeWidth={vw / 150}
              strokeLinejoin="round"
            />
          </svg>
        )}
        {flash && <div className="absolute inset-0 bg-white/70" aria-hidden="true" />}
        {mode === 'starting' && (
          <p className="flex items-center gap-2 text-sm text-white/70"><Loader2 className="w-4 h-4 animate-spin" /> <T v={copy.starting} /></p>
        )}
        {mode === 'fallback' && (
          <div className="max-w-sm px-6 text-center space-y-4" data-testid="scanner-fallback">
            <T v={copy.noCamera} as="p" className="text-sm text-white/80 leading-relaxed" />
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="min-h-12 px-6 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 font-semibold inline-flex items-center gap-2"
            >
              <ImagePlus className="w-5 h-5" /> <T v={copy.addPhoto} />
            </button>
          </div>
        )}
        <input ref={inputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={fromPhoneCamera} data-testid="scanner-input" />
        {mode === 'live' && (
          <p className="absolute top-3 inset-x-4 text-center text-xs text-white/80 drop-shadow" role="status">
            {outline ? <T v={copy.pageFound} className="text-indigo-200 font-medium" /> : <T v={copy.hint} />}
          </p>
        )}
      </div>

      {/* The pages taken, in order. */}
      {shots.length > 0 && (
        <ol className="flex gap-2 overflow-x-auto px-4 pt-3 pb-1" aria-label={t(copy.title)} data-testid="scanner-tray">
          {shots.map((shot, index) => (
            <li key={shot.id} data-shot-id={shot.id} className={`relative shrink-0 w-20 rounded-lg overflow-hidden border-2 ${retakeIndex === index ? 'border-amber-400' : 'border-white/20'}`}>
              <img src={shot.url} alt={fill(t(copy.page), { n: index + 1 })} className="w-full h-24 object-cover" />
              <span className="absolute top-1 start-1 px-1.5 rounded bg-black/70 text-[11px] font-semibold">{index + 1}</span>
              <span className="flex bg-black/80">
                <button type="button" onClick={() => move(index, -1)} disabled={index === 0} className="flex-1 min-h-9 flex items-center justify-center disabled:opacity-30" aria-label={t(copy.earlier)} title={t(copy.earlier)}>
                  <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
                </button>
                <button type="button" onClick={() => setRetakeIndex(retakeIndex === index ? null : index)} className={`flex-1 min-h-9 flex items-center justify-center ${retakeIndex === index ? 'text-amber-300' : ''}`} aria-label={t(copy.retake)} title={t(copy.retake)} aria-pressed={retakeIndex === index}>
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => remove(index)} className="flex-1 min-h-9 flex items-center justify-center text-red-300" aria-label={t(copy.remove)} title={t(copy.remove)}>
                  <Trash2 className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => move(index, 1)} disabled={index === shots.length - 1} className="flex-1 min-h-9 flex items-center justify-center disabled:opacity-30" aria-label={t(copy.later)} title={t(copy.later)}>
                  <ChevronRight className="w-4 h-4 rtl:rotate-180" />
                </button>
              </span>
            </li>
          ))}
        </ol>
      )}

      {/* Shutter and Done. */}
      <div className="px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] grid grid-cols-3 items-center gap-3">
        <span className="text-[11px] text-white/60 leading-snug"><T v={copy.straightenNote} /></span>
        <span className="flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={mode === 'live' ? capture : () => inputRef.current?.click()}
            disabled={mode === 'starting' || busy}
            className={`w-[4.5rem] h-[4.5rem] rounded-full border-4 flex items-center justify-center transition-transform active:scale-95 disabled:opacity-40 ${
              retakeIndex !== null ? 'border-amber-300 bg-amber-400/30' : 'border-white bg-white/20 hover:bg-white/30'
            }`}
            aria-label={takeLabel}
            title={takeLabel}
            data-testid="scanner-shutter"
          >
            <Camera className="w-7 h-7" />
          </button>
          {retakeIndex !== null && (
            <button type="button" onClick={() => setRetakeIndex(null)} className="text-[11px] text-amber-200 underline underline-offset-2">
              <T v={copy.cancelRetake} />
            </button>
          )}
        </span>
        <span className="flex justify-end">
          <button
            type="button"
            onClick={() => onDone(shots.map((s) => s.url))}
            disabled={!shots.length}
            className="min-h-12 px-4 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 font-semibold flex items-center gap-2 whitespace-nowrap disabled:opacity-40"
            data-testid="scanner-done"
            title={fill(t(copy.doneTitle), { n: shots.length })}
          >
            <Check className="w-5 h-5" />
            {fill(t(copy.done), { n: shots.length })}
          </button>
        </span>
      </div>
    </div>,
    document.body,
  );
}

import { useEffect, useRef } from 'react';
import { Loader2, FileText } from 'lucide-react';

/**
 * Horizontal page strip for multi-page input (a PDF, or several images).
 *
 * Each thumbnail shows its page number and a status dot, so a long document
 * reads at a glance as "done up to here". Only shown when there is more than
 * one page; a single image keeps the original single-preview layout.
 */
/** `processingIndex`: the page being read; or an array of them when pages are read side by side. */
export default function PageStrip({ pages, activeIndex, onSelect, darkMode, processingIndex }) {
  const processing = Array.isArray(processingIndex) ? processingIndex : [processingIndex];
  const activeRef = useRef(null);

  // Keep the active page in view as the user pages through a long document.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [activeIndex]);

  if (pages.length < 2) return null;

  const done = pages.filter((p) => p.text && p.outcome !== 'empty' && p.outcome !== 'failed').length;
  const unread = pages.filter((p) => p.outcome === 'empty' || p.outcome === 'failed').length;

  return (
    <div className="space-y-2">
      <div className={`flex items-center justify-between text-xs ${darkMode ? 'text-gray-400' : 'text-slate-500'}`}>
        <span className="flex items-center gap-1.5">
          <FileText className="w-3.5 h-3.5 text-indigo-400" />
          <span className="uyghur-text">{pages.length} بەت</span>
          <span className="opacity-60">· {pages.length} pages</span>
        </span>
        <span>
          {done}/{pages.length} done
          {unread > 0 && <span className="text-amber-400"> · {unread} with no text</span>}
        </span>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Pages">
        {pages.map((page, index) => {
          const active = index === activeIndex;
          const status = processing.includes(index)
            ? 'processing'
            : page.outcome === 'failed' ? 'failed'
              : page.outcome === 'empty' ? 'empty'
                : page.text ? 'done' : 'pending';
          return (
            <button
              key={page.id}
              ref={active ? activeRef : undefined}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelect(index)}
              title={status === 'failed' ? `${page.name} — could not be read`
                : status === 'empty' ? `${page.name} — no text found` : page.name}
              data-status={status}
              className={`relative shrink-0 w-14 h-[4.5rem] rounded-lg overflow-hidden border-2 transition-all ${
                active
                  ? 'border-indigo-500 shadow-lg shadow-indigo-500/25'
                  : darkMode ? 'border-white/10 opacity-70 hover:opacity-100' : 'border-slate-200 opacity-80 hover:opacity-100'
              } ${darkMode ? 'bg-white/5' : 'bg-white'}`}
            >
              {page.thumb ? (
                <img src={page.thumb} alt="" className="w-full h-full object-cover" loading="lazy" />
              ) : (
                <span className="w-full h-full flex items-center justify-center">
                  <Loader2 className={`w-3.5 h-3.5 animate-spin ${darkMode ? 'text-gray-500' : 'text-slate-400'}`} />
                </span>
              )}
              <span className="absolute bottom-0.5 right-0.5 px-1 rounded text-[10px] font-medium bg-black/70 text-white">
                {index + 1}
              </span>
              {status !== 'pending' && (
                <span
                  className={`absolute top-1 left-1 w-2 h-2 rounded-full ${
                    status === 'processing' ? 'bg-indigo-400 animate-pulse'
                      : status === 'failed' ? 'bg-red-500'
                        : status === 'empty' ? 'bg-amber-400' : 'bg-green-500'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

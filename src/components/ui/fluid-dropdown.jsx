import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import { useGlide } from './useGlide';

/**
 * Fluid dropdown: a select with a springy open/close, a highlight that glides
 * to the hovered or chosen option, and coloured icons that light up on hover.
 *
 * Adapted from the "fluid dropdown" component for this app: options come in
 * as props, it is a controlled component (value / onChange), it follows the
 * listbox pattern for keyboard and screen-reader use (arrow keys, Home/End,
 * Enter/Space, Escape, type-ahead free), and it follows the app's light and
 * dark themes and right-to-left layout.
 *
 * @param {object} props
 * @param {Array<{id: string, icon?: React.ElementType, color?: string,
 *   label: React.ReactNode, description?: React.ReactNode, title?: string,
 *   dividerAfter?: boolean}>} props.options
 * @param {string} props.value                the selected option's id
 * @param {(id: string) => void} props.onChange
 * @param {string} [props.labelledBy]         id of the element that names the control
 * @param {boolean} [props.darkMode]
 * @param {string} [props.className]
 * @param {boolean} [props.inline]  open the list in the page flow, pushing what
 *   follows down, instead of floating over it. Use it inside a scrolling or
 *   clipped container, where a floating list would be cut off.
 */

function useClickAway(ref, handler, active) {
  useEffect(() => {
    if (!active) return undefined;
    const listener = (event) => {
      if (!ref.current || ref.current.contains(event.target)) return;
      handler(event);
    };
    document.addEventListener('mousedown', listener);
    document.addEventListener('touchstart', listener);
    return () => {
      document.removeEventListener('mousedown', listener);
      document.removeEventListener('touchstart', listener);
    };
  }, [ref, handler, active]);
}

function OptionIcon({ icon: Icon, color, lit }) {
  if (!Icon) return null;
  return (
    <span
      className={`relative w-5 h-5 shrink-0 flex items-center justify-center transition-transform duration-200 ${lit ? 'scale-[1.15]' : ''}`}
      aria-hidden="true"
    >
      <Icon className="w-5 h-5" style={lit ? { color } : undefined} />
    </span>
  );
}

/** Delay between the options appearing one after another, in ms. */
const STAGGER_MS = 45;

export function FluidDropdown({
  options, value, onChange, labelledBy, darkMode = true, className = '', inline = false,
}) {
  const id = useId();
  const listId = `${id}-list`;
  const optionId = (optionKey) => `${id}-opt-${optionKey}`;
  const [isOpen, setIsOpen] = useState(false);
  const [activeId, setActiveId] = useState(value);
  const [hoveredId, setHoveredId] = useState(null);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const highlightRef = useRef(null);

  const selected = options.find((o) => o.id === value) ?? options[0];
  const highlightedId = hoveredId ?? activeId ?? selected?.id;
  // One highlight that glides between the options.
  useGlide(listRef, highlightRef, isOpen && highlightedId ? `[data-option="${CSS.escape(highlightedId)}"]` : null);

  const close = useCallback((returnFocus = true) => {
    setIsOpen(false);
    setHoveredId(null);
    if (returnFocus) buttonRef.current?.focus();
  }, []);
  useClickAway(rootRef, () => close(false), isOpen);

  const open = () => {
    setActiveId(selected?.id);
    setIsOpen(true);
  };

  // Move focus into the list when it opens, so the keyboard drives it.
  useEffect(() => {
    if (isOpen) listRef.current?.focus();
  }, [isOpen]);

  const choose = (optionKey) => {
    onChange(optionKey);
    close();
  };

  const move = (delta) => {
    const index = Math.max(0, options.findIndex((o) => o.id === (activeId ?? selected?.id)));
    const next = options[(index + delta + options.length) % options.length];
    setHoveredId(null);
    setActiveId(next.id);
  };

  const onButtonKeyDown = (event) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      event.preventDefault();
      open();
    }
  };

  const onListKeyDown = (event) => {
    switch (event.key) {
      case 'ArrowDown': event.preventDefault(); move(1); break;
      case 'ArrowUp': event.preventDefault(); move(-1); break;
      case 'Home': event.preventDefault(); setActiveId(options[0].id); break;
      case 'End': event.preventDefault(); setActiveId(options.at(-1).id); break;
      case 'Enter':
      case ' ': event.preventDefault(); if (activeId) choose(activeId); break;
      case 'Escape': event.preventDefault(); close(); break;
      case 'Tab': close(false); break;
      default:
    }
  };

  const triggerClass = darkMode
    ? `bg-neutral-900 text-neutral-200 border-white/10 hover:bg-neutral-800 ${isOpen ? 'bg-neutral-800 border-indigo-500/60' : ''}`
    : `bg-white text-slate-800 border-slate-300 hover:bg-slate-50 ${isOpen ? 'border-indigo-400' : ''}`;
  const panelClass = darkMode ? 'border-neutral-800 bg-neutral-900' : 'border-slate-200 bg-white';
  const highlightClass = darkMode ? 'bg-neutral-800' : 'bg-indigo-50';
  const dividerClass = darkMode ? 'border-neutral-700' : 'border-slate-200';
  const mutedClass = darkMode ? 'text-neutral-400' : 'text-slate-600';

  return (
    <>
      <div ref={rootRef} className={`relative w-full ${className}`}>
        <button
          ref={buttonRef}
          type="button"
          onClick={() => (isOpen ? close() : open())}
          onKeyDown={onButtonKeyDown}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-controls={listId}
          aria-labelledby={labelledBy ? `${labelledBy} ${id}-value` : undefined}
          className={`w-full min-h-14 px-4 py-3 rounded-xl border text-base font-medium flex items-center justify-between gap-3 transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${triggerClass}`}
        >
          <span id={`${id}-value`} className="flex items-center gap-3 min-w-0 text-start">
            <span style={{ color: selected?.color }} className="flex">
              <OptionIcon icon={selected?.icon} color={selected?.color} lit />
            </span>
            <span className="min-w-0">{selected?.label}</span>
          </span>
          <span
            className={`flex items-center justify-center w-5 h-5 shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''} ${mutedClass}`}
            aria-hidden="true"
          >
            <ChevronDown className="w-4 h-4" />
          </span>
        </button>

        {/* Opens with a quick drop (CSS); closes at once, so a choice feels
            immediate and the old list cannot be clicked again. */}
          {isOpen && (
            <div
              className={inline ? 'relative mt-2' : 'absolute inset-x-0 top-full mt-2 z-50'}
            >
              <div
                className={`animate-pop-open w-full rounded-[14px] border p-1 shadow-xl shadow-black/20 ${panelClass}`}
              >
                <ul
                  ref={listRef}
                  id={listId}
                  role="listbox"
                  tabIndex={-1}
                  aria-labelledby={labelledBy}
                  aria-activedescendant={activeId ? optionId(activeId) : undefined}
                  onKeyDown={onListKeyDown}
                  className="relative py-1 focus:outline-none"
                >
                  <span
                    ref={highlightRef}
                    className={`glide absolute top-0 left-0 rounded-lg pointer-events-none ${highlightClass}`}
                    style={{ opacity: 0 }}
                    aria-hidden="true"
                  />
                  {options.map((option, index) => {
                    const isSelected = option.id === selected?.id;
                    const isLit = option.id === highlightedId;
                    return (
                      <li
                        key={option.id}
                        role="presentation"
                        // A divider is drawn as this item's lower border: a
                        // separator element is not allowed inside a listbox.
                        className={`animate-rise-in ${option.dividerAfter ? `pb-1.5 mb-1.5 border-b ${dividerClass}` : ''}`}
                        style={{ animationDelay: `${index * STAGGER_MS}ms` }}
                      >
                        <div
                          id={optionId(option.id)}
                          role="option"
                          aria-selected={isSelected}
                          data-option={option.id}
                          title={option.title}
                          onClick={() => choose(option.id)}
                          onMouseEnter={() => setHoveredId(option.id)}
                          onMouseLeave={() => setHoveredId(null)}
                          className={`relative flex items-start gap-3 px-3 py-3 rounded-lg cursor-pointer select-none transition-colors duration-150 ${
                            isLit || isSelected ? (darkMode ? 'text-neutral-100' : 'text-slate-900') : mutedClass
                          }`}
                        >
                          <span className="relative mt-0.5">
                            <OptionIcon icon={option.icon} color={option.color} lit={isLit || isSelected} />
                          </span>
                          <span className="relative min-w-0 flex-1 text-start">
                            <span className="block text-sm font-medium">{option.label}</span>
                            {option.description && (
                              <span className={`block mt-0.5 text-xs ${mutedClass}`}>{option.description}</span>
                            )}
                          </span>
                          {isSelected && (
                            <Check className="relative w-4 h-4 mt-0.5 shrink-0 text-indigo-400" aria-hidden="true" />
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          )}
      </div>
    </>
  );
}

export default FluidDropdown;

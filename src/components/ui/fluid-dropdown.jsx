import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import { ChevronDown, Check } from 'lucide-react';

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
    <motion.span
      className="relative w-5 h-5 shrink-0 flex items-center justify-center"
      initial={false}
      animate={{ scale: lit ? 1.15 : 1 }}
      aria-hidden="true"
    >
      <Icon className="w-5 h-5" style={lit ? { color } : undefined} />
    </motion.span>
  );
}

const listVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { when: 'beforeChildren', staggerChildren: 0.05 } },
};
const itemVariants = {
  hidden: { opacity: 0, y: -8 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.25, ease: [0.25, 0.1, 0.25, 1] } },
};
const spring = { type: 'spring', stiffness: 500, damping: 32, mass: 1 };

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

  const selected = options.find((o) => o.id === value) ?? options[0];
  const highlightedId = hoveredId ?? activeId ?? selected?.id;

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
  const mutedClass = darkMode ? 'text-neutral-400' : 'text-slate-500';

  return (
    <MotionConfig reducedMotion="user">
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
          <motion.span
            animate={{ rotate: isOpen ? 180 : 0 }}
            transition={{ duration: 0.2 }}
            className={`flex items-center justify-center w-5 h-5 shrink-0 ${mutedClass}`}
            aria-hidden="true"
          >
            <ChevronDown className="w-4 h-4" />
          </motion.span>
        </button>

        <AnimatePresence>
          {isOpen && (
            <motion.div
              initial={{ opacity: 1, height: 0 }}
              animate={{ opacity: 1, height: 'auto', transition: spring }}
              // Close quickly, and ignore clicks while closing, so a choice
              // feels immediate and the old list cannot be clicked again.
              exit={{ opacity: 0, height: 0, pointerEvents: 'none', transition: { duration: 0.15, ease: 'easeOut' } }}
              className={inline ? 'relative mt-2 overflow-hidden' : 'absolute inset-x-0 top-full mt-2 z-50 overflow-hidden'}
            >
              <motion.div
                className={`w-full border p-1 shadow-xl shadow-black/20 ${panelClass}`}
                initial={{ borderRadius: 8 }}
                animate={{ borderRadius: 14, transition: { duration: 0.2 } }}
                style={{ transformOrigin: 'top' }}
              >
                <motion.ul
                  ref={listRef}
                  id={listId}
                  role="listbox"
                  tabIndex={-1}
                  aria-labelledby={labelledBy}
                  aria-activedescendant={activeId ? optionId(activeId) : undefined}
                  onKeyDown={onListKeyDown}
                  className="py-1 focus:outline-none"
                  variants={listVariants}
                  initial="hidden"
                  animate="visible"
                >
                  {options.map((option) => {
                    const isSelected = option.id === selected?.id;
                    const isLit = option.id === highlightedId;
                    return (
                      <motion.li key={option.id} variants={itemVariants} role="presentation">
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
                          {/* One highlight that glides between options. */}
                          {isLit && (
                            <motion.span
                              layoutId={`${id}-highlight`}
                              className={`absolute inset-0 rounded-lg ${highlightClass}`}
                              transition={{ type: 'spring', bounce: 0.15, duration: 0.45 }}
                              aria-hidden="true"
                            />
                          )}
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
                        {option.dividerAfter && (
                          <div className={`mx-3 my-1.5 border-t ${dividerClass}`} role="separator" />
                        )}
                      </motion.li>
                    );
                  })}
                </motion.ul>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

export default FluidDropdown;

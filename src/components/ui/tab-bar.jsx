import { useRef } from 'react';
import { motion } from 'motion/react';

/**
 * A row of tabs with a highlight that glides to the chosen one.
 *
 * Follows the tabs pattern: role="tablist", one tab stop (the chosen tab),
 * arrow keys move between tabs (left/right follow the page's direction),
 * Home/End jump to the ends. Each tab controls the panel with the id
 * `${idPrefix}-panel-${tab.id}`; render those panels with `role="tabpanel"`
 * and `aria-labelledby={`${idPrefix}-tab-${tab.id}`}`.
 *
 * @param {object} props
 * @param {Array<{id: string, icon?: React.ElementType, ug: string, en: string,
 *   badge?: number|string|null, badgeTone?: 'red'|'green'|'amber'|'indigo', title?: string}>} props.tabs
 * @param {string} props.value
 * @param {(id: string) => void} props.onChange
 * @param {string} props.idPrefix
 * @param {string} props.label     accessible name of the tab list
 * @param {boolean} [props.darkMode]
 */
export function TabBar({ tabs, value, onChange, idPrefix, label, darkMode = true, className = '' }) {
  const refs = useRef({});

  const onKeyDown = (event) => {
    const index = tabs.findIndex((t) => t.id === value);
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const steps = { ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1 };
    let next;
    if (event.key in steps) next = (index + steps[event.key] + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    onChange(tabs[next].id);
    refs.current[tabs[next].id]?.focus();
  };

  const tones = {
    red: 'bg-red-500 text-white',
    green: 'bg-emerald-500 text-white',
    amber: 'bg-amber-500 text-black',
    indigo: darkMode ? 'bg-white/15 text-white' : 'bg-indigo-100 text-indigo-700',
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={`flex flex-wrap items-stretch gap-1 rounded-2xl p-1 ${
        darkMode ? 'bg-black/40 border border-white/10' : 'bg-slate-100 border border-slate-200'
      } ${className}`}
    >
      {tabs.map((tab) => {
        const active = tab.id === value;
        const Icon = tab.icon;
        return (
          <button
            key={tab.id}
            ref={(el) => { refs.current[tab.id] = el; }}
            id={`${idPrefix}-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={`${idPrefix}-panel-${tab.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.id)}
            title={tab.title}
            className={`relative flex-1 min-w-fit min-h-14 px-3 py-2 rounded-xl font-medium flex items-center justify-center gap-2.5 whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
              active
                ? 'text-white'
                : darkMode ? 'text-gray-400 hover:text-gray-100 hover:bg-white/5' : 'text-slate-600 hover:text-slate-900 hover:bg-white'
            }`}
          >
            {active && (
              <motion.span
                layoutId={`${idPrefix}-tab-highlight`}
                className="absolute inset-0 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 shadow-lg shadow-indigo-500/25"
                transition={{ type: 'spring', bounce: 0.18, duration: 0.4 }}
                aria-hidden="true"
              />
            )}
            {Icon && <Icon className="relative w-5 h-5 shrink-0" aria-hidden="true" />}
            {/* Uyghur on top, English under it: tabs grow taller, not wider. */}
            <span className="relative flex flex-col items-start leading-tight">
              <span className="uyghur-text text-base" lang="ug">{tab.ug}</span>
              <span className={`text-[11px] ${active ? 'text-white/80' : 'opacity-70'}`} lang="en" dir="ltr">{tab.en}</span>
            </span>
            {tab.badge != null && tab.badge !== 0 && (
              <span
                className={`relative min-w-5 h-5 px-1.5 rounded-full text-[11px] font-semibold leading-5 text-center tabular-nums ${tones[tab.badgeTone ?? 'indigo']}`}
                aria-label={`${tab.badge} items`}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export default TabBar;

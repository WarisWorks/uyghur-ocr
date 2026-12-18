import { SCRIPTS } from '../utils/scriptConverter';
import { useT } from '../i18n/language';

const LABEL = { ug: 'نەتىجىنىڭ يېزىقى', en: 'Output script' };
const HINTS = {
  uey: { ug: 'ئەرەب يېزىقى', en: 'Arabic script' },
  uly: { ug: 'لاتىن يېزىقى', en: 'Latin script' },
  usy: { ug: 'كىرىل يېزىقى', en: 'Cyrillic script' },
};

/**
 * UEY / ULY / USY output switch.
 *
 * Replaces the single "convert" toggle, which could only flip between Arabic
 * and Latin and had to guess which way to go. The highlighted segment is the
 * script the text is in now; choosing another converts to it.
 */
export default function ScriptSwitch({ current, onChange, darkMode }) {
  const t = useT();
  return (
    <div
      className={`inline-flex items-center rounded-xl p-0.5 ${darkMode ? 'bg-white/5' : 'bg-slate-100'}`}
      role="radiogroup"
      aria-label={t(LABEL)}
    >
      {SCRIPTS.map((script) => {
        const active = current === script.id;
        return (
          <button
            key={script.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => !active && onChange(script.id)}
            title={`${t(HINTS[script.id])} — ${script.name}`}
            className={`px-3 py-2.5 sm:px-2.5 sm:py-1.5 rounded-lg text-[11px] font-semibold tracking-wide transition-all ${
              active
                ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow'
                : darkMode ? 'text-gray-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {script.label}
          </button>
        );
      })}
    </div>
  );
}

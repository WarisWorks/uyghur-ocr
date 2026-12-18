/**
 * The interface language: Uyghur (the default, right to left) or English
 * (left to right). One language at a time; every label is a {ug, en} pair in
 * the content files, and these helpers pick the half for the chosen language.
 *
 * The choice is remembered, and the page's `lang` and `dir` follow it. The
 * recognised text itself is never affected: its direction comes from its own
 * script (dir="auto" on the text boxes).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export const LANGUAGES = ['ug', 'en'];
const STORAGE_KEY = 'ui.lang';

/** The remembered language, or Uyghur. */
export function initialLanguage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return LANGUAGES.includes(saved) ? saved : 'ug';
  } catch {
    return 'ug';
  }
}

/** Set the document's language and direction (also before React renders). */
export function applyLanguage(lang, doc = typeof document === 'undefined' ? null : document) {
  if (!doc) return;
  doc.documentElement.lang = lang;
  doc.documentElement.dir = lang === 'ug' ? 'rtl' : 'ltr';
}

/** The half of a {ug, en} pair for `lang`; a plain string is returned as it is. */
export function pick(entry, lang) {
  if (entry == null) return '';
  if (typeof entry === 'string' || typeof entry === 'number') return entry;
  return entry[lang] ?? entry.en ?? entry.ug ?? '';
}

const LanguageContext = createContext({ lang: 'ug', setLang: () => {} });

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(initialLanguage);
  useEffect(() => { applyLanguage(lang); }, [lang]);
  const setLang = useCallback((next) => {
    if (!LANGUAGES.includes(next)) return;
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* not remembered */ }
    setLangState(next);
  }, []);
  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}

/** `t({ug, en})` → the text in the interface language. */
export function useT() {
  const { lang } = useLanguage();
  return useCallback((entry) => pick(entry, lang), [lang]);
}

/**
 * A {ug, en} pair as text in the interface language: Uyghur in the Alkatip
 * font, with its `lang` set for screen readers.
 */
export function T({ v, as: Tag = 'span', className = '', ...rest }) {
  const { lang } = useLanguage();
  return (
    <Tag lang={lang} className={`${lang === 'ug' ? 'uyghur-text' : ''} ${className}`.trim() || undefined} {...rest}>
      {pick(v, lang)}
    </Tag>
  );
}

/**
 * Shared class names for the light and dark themes, so the landing page and
 * the OCR tool draw from the same design system.
 */

/** The card look of the upload box and result area. */
export const cardClass = (darkMode) => (darkMode
  ? 'bg-gradient-to-b from-white/[0.08] to-white/[0.02] border-white/10'
  : 'bg-white/80 border-slate-200 shadow-lg');

export const textClass = (darkMode) => (darkMode ? 'text-white' : 'text-slate-800');
export const textMutedClass = (darkMode) => (darkMode ? 'text-gray-400' : 'text-slate-600');

/** A visible keyboard focus ring that does not show on mouse clicks. */
export const focusRing = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2';
export const focusRingOffset = (darkMode) => (darkMode ? 'focus-visible:ring-offset-black' : 'focus-visible:ring-offset-white');

/** The purple gradient of primary buttons. */
export const primaryButton = 'bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white shadow-lg shadow-indigo-500/25';

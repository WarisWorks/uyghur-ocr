import { useEffect, useRef } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keyboard focus for a modal dialog: focus moves into it when it opens, Tab
 * and Shift+Tab cycle inside it, and focus returns to whatever had it before
 * (the button that opened it) when it closes.
 *
 * @param {React.RefObject<HTMLElement>} ref  the dialog element
 * @param {{initial?: string}} [options]  selector of the element to focus
 *   first; by default the dialog itself (give it tabIndex={-1})
 */
export function useDialogFocus(ref, { initial } = {}) {
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return undefined;
    const opener = document.activeElement;
    const first = initial ? dialog.querySelector(initial) : null;
    first?.focus({ preventScroll: true });
    // A first element that cannot take focus yet (disabled while loading):
    // the dialog itself, so focus is inside it all the same.
    if (!first || document.activeElement !== first) dialog.focus();

    const onKey = (event) => {
      if (event.key !== 'Tab') return;
      const items = [...dialog.querySelectorAll(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
      if (!items.length) { event.preventDefault(); return; }
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === firstItem || active === dialog || !dialog.contains(active))) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && (active === lastItem || !dialog.contains(active))) {
        event.preventDefault();
        firstItem.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** A dialog's panel element with useDialogFocus applied (for dialogs rendered inline). */
export function DialogPanel({ children, initial, ...props }) {
  const ref = useRef(null);
  useDialogFocus(ref, { initial });
  return <div ref={ref} tabIndex={-1} {...props}>{children}</div>;
}

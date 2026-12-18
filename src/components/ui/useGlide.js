import { useLayoutEffect, useRef } from 'react';

/**
 * Move one highlight element over the chosen item of a group, gliding from
 * the last one (the CSS class `glide` animates it). Placed with transform and
 * size, measured against `containerRef`, which must be positioned.
 *
 * Writes the highlight's style directly, so a move costs no extra render. It
 * re-measures after every render (a badge or a label in another language can
 * change the items' widths) and when the container is resized; only a change
 * of the chosen item animates.
 *
 * @param {React.RefObject<HTMLElement>} containerRef
 * @param {React.RefObject<HTMLElement>} highlightRef
 * @param {string|null} selector  finds the chosen item inside the container
 */
export function useGlide(containerRef, highlightRef, selector) {
  const last = useRef(null);
  const placeRef = useRef(() => {});

  // After every render: glide when the chosen item changed, else re-measure.
  useLayoutEffect(() => {
    placeRef.current = (animate) => {
      const container = containerRef.current;
      const highlight = highlightRef.current;
      if (!container || !highlight) return;
      const target = selector ? container.querySelector(selector) : null;
      if (!target) {
        highlight.style.opacity = '0';
        last.current = null;
        return;
      }
      const jump = !animate || last.current === null || last.current === selector;
      if (jump) highlight.style.transition = 'none';
      highlight.style.opacity = '1';
      highlight.style.transform = `translate(${target.offsetLeft}px, ${target.offsetTop}px)`;
      highlight.style.width = `${target.offsetWidth}px`;
      highlight.style.height = `${target.offsetHeight}px`;
      if (jump) {
        // Apply the jump now, so later moves animate again.
        void highlight.offsetWidth;
        highlight.style.transition = '';
      }
      last.current = selector;
    };
    placeRef.current(true);
  });

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => placeRef.current(false));
    observer.observe(container);
    return () => observer.disconnect();
  }, [containerRef]);
}

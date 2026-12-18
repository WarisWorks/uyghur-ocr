import { useRef, useState } from 'react';
import { regionFromPoints } from '../utils/cropImage';

/**
 * The page image with a selection box on it: drag to choose the part of the
 * page to read (mouse, pen or finger). Outside the box the page is dimmed.
 *
 * The overlay sits exactly on the image (the wrapper is sized by the image),
 * so positions are fractions of the image itself.
 *
 * @param {object} props
 * @param {string} props.src
 * @param {import('../utils/cropImage').Region|null} props.region
 * @param {boolean} props.editing   whether dragging draws a new box
 * @param {(region: import('../utils/cropImage').Region|null) => void} props.onChange
 * @param {string} [props.imgClassName]
 * @param {object} [props.imgStyle]
 */
export default function RegionSelector({ src, region, editing, onChange, alt, imgClassName = '', imgStyle }) {
  const boxRef = useRef(null);
  const [drag, setDrag] = useState(null); // { start, current } as fractions

  const toFraction = (event) => {
    const rect = boxRef.current.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  };

  const onPointerDown = (event) => {
    if (!editing || event.button > 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const point = toFraction(event);
    setDrag({ start: point, current: point });
  };
  const onPointerMove = (event) => {
    if (!drag) return;
    setDrag({ ...drag, current: toFraction(event) });
  };
  const onPointerUp = () => {
    if (!drag) return;
    const next = regionFromPoints(drag.start, drag.current);
    setDrag(null);
    if (next) onChange(next);
  };

  const shown = drag ? regionFromPoints(drag.start, drag.current) : region;

  return (
    <div className="flex justify-center">
      <div
        ref={boxRef}
        className={`relative inline-block max-w-full select-none ${editing ? 'cursor-crosshair touch-none' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => setDrag(null)}
        data-testid="region-selector"
        data-editing={editing ? 'true' : 'false'}
      >
        <img src={src} alt={alt} draggable={false} className={`block max-w-full ${imgClassName}`} style={imgStyle} />
        {shown && (
          <>
            {/* The page outside the selection, dimmed. */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <mask id="region-mask">
                  <rect x="0" y="0" width="1" height="1" fill="white" />
                  <rect x={shown.x} y={shown.y} width={shown.w} height={shown.h} fill="black" />
                </mask>
              </defs>
              <rect x="0" y="0" width="1" height="1" fill="rgba(0,0,0,0.55)" mask="url(#region-mask)" />
            </svg>
            <div
              className="absolute border-2 border-indigo-400 rounded-sm shadow-[0_0_0_1px_rgba(0,0,0,0.4)] pointer-events-none"
              style={{
                left: `${shown.x * 100}%`,
                top: `${shown.y * 100}%`,
                width: `${shown.w * 100}%`,
                height: `${shown.h * 100}%`,
              }}
              data-testid="region-box"
            />
          </>
        )}
      </div>
    </div>
  );
}

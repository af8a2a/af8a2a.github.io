import { useCallback, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

interface Props {
  before: string;
  after: string;
  beforeLabel?: string;
  afterLabel?: string;
  /** Initial divider position, 0–100. */
  initial?: number;
  alt?: string;
}

/** Drag (or use arrow keys) to compare two renders of the same frame. */
export default function ImageCompare({ before, after, beforeLabel = 'Before', afterLabel = 'After', initial = 50, alt = '' }: Props) {
  const [pos, setPos] = useState(initial);
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const update = useCallback((clientX: number) => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect) return;
    setPos(Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100)));
  }, []);

  const onDown = (e: PointerEvent) => {
    dragging.current = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    update(e.clientX);
  };
  const onMove = (e: PointerEvent) => dragging.current && update(e.clientX);
  const onUp = () => (dragging.current = false);
  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 2;
    if (e.key === 'ArrowLeft') setPos((p) => Math.max(0, p - step));
    if (e.key === 'ArrowRight') setPos((p) => Math.min(100, p + step));
  };

  return (
    <figure className="not-prose my-6">
      <div
        ref={box}
        className="relative cursor-ew-resize touch-none overflow-hidden rounded-lg border border-line select-none"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <img src={after} alt={alt} className="block w-full" draggable={false} />
        <img
          src={before}
          alt=""
          className="absolute inset-0 block size-full object-cover"
          style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
          draggable={false}
        />
        <span className="absolute top-3 left-3 rounded bg-black/60 px-2 py-0.5 text-xs text-white">{beforeLabel}</span>
        <span className="absolute top-3 right-3 rounded bg-black/60 px-2 py-0.5 text-xs text-white">{afterLabel}</span>
        <div className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white/90" style={{ left: `${pos}%` }} />
        {/* The handle is clamped so it stays fully visible at the edges. */}
        <div
          role="slider"
          tabIndex={0}
          aria-label="Comparison position"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(pos)}
          onKeyDown={onKey}
          style={{ left: `clamp(18px, ${pos}%, calc(100% - 18px))` }}
          className="absolute top-1/2 flex size-9 -translate-1/2 items-center justify-center rounded-full bg-white text-sm font-bold text-bg shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          ⇆
        </div>
      </div>
    </figure>
  );
}

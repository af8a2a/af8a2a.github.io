import { useCallback, useEffect, useRef, useState, type PointerEvent, type WheelEvent } from 'react';
import type { DecodedTexture } from '../../../lib/frame-capture/decode';
import { formatValue } from '../../../lib/frame-capture/model';
import { TextureView, type DiffMode, type ViewParams } from '../../../lib/frame-capture/texture-view';

export interface DisplaySettings {
  mask: [boolean, boolean, boolean, boolean];
  mode: 'color' | 'range';
  diffMode: DiffMode;
  exposureEV: number;
  rangeMin: number;
  rangeMax: number;
}

interface View {
  scale: number;
  offsetX: number;
  offsetY: number;
  fit: boolean;
}

interface Props {
  texture: DecodedTexture | null;
  prevTexture?: DecodedTexture | null;
  display: DisplaySettings;
  loading: boolean;
  message?: string;
}

const MIN_SCALE = 0.05;
const MAX_SCALE = 64;

/** Canvas with zoom (wheel), pan (drag), fit (double-click) and a texel readout under the cursor. */
export default function TextureViewport({ texture, prevTexture = null, display, loading, message }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewerRef = useRef<TextureView | null>(null);
  const [glError, setGlError] = useState<string | null>(null);
  const [view, setView] = useState<View>({ scale: 1, offsetX: 0, offsetY: 0, fit: true });
  const [hover, setHover] = useState<{ x: number; y: number; v: number[]; dv?: number[] } | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  const dpr = () => Math.min(window.devicePixelRatio || 1, 2);

  const fitView = useCallback((tex: DecodedTexture | null): View => {
    const canvas = canvasRef.current;
    if (!canvas || !tex) return { scale: 1, offsetX: 0, offsetY: 0, fit: true };
    const pad = 12 * dpr();
    const scale = Math.min((canvas.width - pad * 2) / tex.width, (canvas.height - pad * 2) / tex.height);
    return {
      scale,
      offsetX: (canvas.width - tex.width * scale) / 2,
      offsetY: (canvas.height - tex.height * scale) / 2,
      fit: true,
    };
  }, []);

  // Create the WebGL viewer once.
  useEffect(() => {
    try {
      viewerRef.current = new TextureView(canvasRef.current!);
    } catch (e) {
      setGlError(e instanceof Error ? e.message : String(e));
    }
    return () => viewerRef.current?.destroy();
  }, []);

  // Track container size.
  useEffect(() => {
    const wrap = wrapRef.current!;
    const ro = new ResizeObserver(() => {
      const canvas = canvasRef.current!;
      const r = wrap.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(r.width * dpr()));
      canvas.height = Math.max(1, Math.round(r.height * dpr()));
      setView((v) => (v.fit ? fitView(textureRef.current) : { ...v }));
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [fitView]);

  const textureRef = useRef(texture);
  const prevTextureRef = useRef(prevTexture);
  const lastSize = useRef<string>('');
  useEffect(() => {
    textureRef.current = texture;
    viewerRef.current?.setTexture(texture);
    // Re-fit only when the texture size changes, so stepping through passes keeps the zoom.
    const size = texture ? `${texture.width}x${texture.height}` : '';
    if (size !== lastSize.current) {
      lastSize.current = size;
      setView((v) => (v.fit || size ? fitView(texture) : v));
    } else {
      setView((v) => ({ ...v }));
    }
  }, [texture, fitView]);

  useEffect(() => {
    prevTextureRef.current = prevTexture;
    viewerRef.current?.setPrevTexture(prevTexture);
  }, [prevTexture]);

  // Draw whenever anything visual changes.
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const id = requestAnimationFrame(() => {
      const params: ViewParams = { ...display, scale: view.scale, offsetX: view.offsetX, offsetY: view.offsetY };
      viewer.render(params);
    });
    return () => cancelAnimationFrame(id);
  }, [display, view, texture, prevTexture]);

  const onWheel = (e: WheelEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const r = canvas.getBoundingClientRect();
    const mx = (e.clientX - r.left) * dpr();
    const my = (e.clientY - r.top) * dpr();
    setView((v) => {
      const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * Math.pow(1.0015, -e.deltaY)));
      const k = scale / v.scale;
      return { scale, offsetX: mx - (mx - v.offsetX) * k, offsetY: my - (my - v.offsetY) * k, fit: false };
    });
  };

  // Wheel must be non-passive to stop the page from scrolling while zooming.
  useEffect(() => {
    const canvas = canvasRef.current!;
    const block = (e: globalThis.WheelEvent) => e.preventDefault();
    canvas.addEventListener('wheel', block, { passive: false });
    return () => canvas.removeEventListener('wheel', block);
  }, []);

  const drag = useRef<{ x: number; y: number } | null>(null);
  const onDown = (e: PointerEvent<HTMLCanvasElement>) => {
    drag.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const r = canvas.getBoundingClientRect();
    if (drag.current) {
      const dx = (e.clientX - drag.current.x) * dpr();
      const dy = (e.clientY - drag.current.y) * dpr();
      drag.current = { x: e.clientX, y: e.clientY };
      setView((v) => ({ ...v, offsetX: v.offsetX + dx, offsetY: v.offsetY + dy, fit: false }));
    }
    const tex = textureRef.current;
    if (!tex) return setHover(null);
    const v = viewRef.current;
    const x = Math.floor(((e.clientX - r.left) * dpr() - v.offsetX) / v.scale);
    const y = Math.floor(((e.clientY - r.top) * dpr() - v.offsetY) / v.scale);
    if (x < 0 || y < 0 || x >= tex.width || y >= tex.height) return setHover(null);
    const i = (y * tex.width + x) * 4;
    const cur = Array.from(tex.data.subarray(i, i + 4));
    const prev = prevTextureRef.current;
    const dv =
      prev && prev.width === tex.width && prev.height === tex.height
        ? cur.map((val, c) => val - prev.data[i + c])
        : undefined;
    setHover({ x, y, v: cur, dv });
  };
  const onUp = () => (drag.current = null);

  const zoomTo = (scale: number) => {
    const canvas = canvasRef.current!;
    const tex = textureRef.current;
    if (!tex) return;
    setView({
      scale,
      offsetX: (canvas.width - tex.width * scale) / 2,
      offsetY: (canvas.height - tex.height * scale) / 2,
      fit: false,
    });
  };

  return (
    <div className="relative flex h-full min-h-[260px] flex-col">
      <div ref={wrapRef} className="relative min-h-0 flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          className="absolute inset-0 size-full cursor-crosshair touch-none active:cursor-grabbing"
          onWheel={onWheel}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onPointerLeave={() => setHover(null)}
          onDoubleClick={() => setView(fitView(textureRef.current))}
          aria-label="Texture view. Scroll to zoom, drag to pan, double-click to fit."
        />
        {(loading || message || glError) && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-muted">
            <span className="rounded bg-bg/70 px-3 py-1.5">{glError ?? (loading ? 'Loading texture…' : message)}</span>
          </div>
        )}
        <div className="absolute top-2 right-2 flex gap-1 text-[11px]">
          <button type="button" onClick={() => setView(fitView(textureRef.current))} className="rounded bg-bg/70 px-2 py-0.5 text-muted hover:text-ink">
            Fit
          </button>
          <button type="button" onClick={() => zoomTo(1)} className="rounded bg-bg/70 px-2 py-0.5 text-muted hover:text-ink">
            1:1
          </button>
          <span className="rounded bg-bg/70 px-2 py-0.5 font-mono text-faint">{Math.round((view.scale / dpr()) * 100)}%</span>
        </div>
      </div>
      <div className="flex h-7 shrink-0 items-center gap-4 border-t border-line px-3 font-mono text-[11px] text-faint">
        {texture && <span>{texture.width}×{texture.height}</span>}
        {hover ? (
          <>
            <span className="text-muted">
              ({hover.x}, {hover.y})
            </span>
            {['R', 'G', 'B', 'A'].map((c, i) => (
              <span key={c} className={display.mask[i] ? 'text-ink' : ''}>
                {c} {formatValue(hover.v[i])}
                {display.diffMode !== 'off' && hover.dv && display.mask[i] && (
                  <span className="text-accent"> ({hover.dv[i] >= 0 ? '+' : ''}{formatValue(hover.dv[i])})</span>
                )}
              </span>
            ))}
          </>
        ) : (
          texture && <span>悬停查看像素值 · 滚轮缩放 · 拖动平移 · 双击适配</span>
        )}
        {texture && texture.nonFinite > 0 && <span className="ml-auto text-[#ff6bff]">{texture.nonFinite} NaN/Inf</span>}
      </div>
    </div>
  );
}

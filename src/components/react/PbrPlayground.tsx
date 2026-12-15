import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { createFullscreenRenderer, type Backend, type FullscreenRenderer } from '../../lib/gfx/fullscreen';
import { PBR_VEC4_COUNT, pbrGLSL, pbrWGSL } from '../../lib/gfx/pbr-shaders';

/** Linear-space base colors (F0 for metals). */
const PRESETS = [
  { name: 'Gold', color: [1.0, 0.71, 0.29], metallic: 1, roughness: 0.25 },
  { name: 'Copper', color: [0.95, 0.64, 0.54], metallic: 1, roughness: 0.35 },
  { name: 'Iron', color: [0.56, 0.57, 0.58], metallic: 1, roughness: 0.5 },
  { name: 'Plastic', color: [0.6, 0.05, 0.04], metallic: 0, roughness: 0.3 },
  { name: 'Rubber', color: [0.08, 0.08, 0.09], metallic: 0, roughness: 0.85 },
] as const;

type Rgb = readonly [number, number, number];

const toCss = ([r, g, b]: Rgb) => `rgb(${[r, g, b].map((c) => Math.round(Math.pow(c, 1 / 2.2) * 255)).join(' ')})`;

interface Props {
  /** Force the WebGL2 path (handy for comparing backends). */
  preferWebGL?: boolean;
}

export default function PbrPlayground({ preferWebGL = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [backend, setBackend] = useState<Backend | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fps, setFps] = useState(0);

  const [color, setColor] = useState<Rgb>(PRESETS[0].color);
  const [roughness, setRoughness] = useState<number>(PRESETS[0].roughness);
  const [metallic, setMetallic] = useState<number>(PRESETS[0].metallic);
  const [exposure, setExposure] = useState(1.0);
  const [autoRotate, setAutoRotate] = useState(true);

  // The render loop reads parameters from a ref so React state changes never rebuild the GPU pipeline.
  const params = useRef({ color, roughness, metallic, exposure, autoRotate, angle: 0.6 });
  params.current = { ...params.current, color, roughness, metallic, exposure, autoRotate };

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setAutoRotate(false);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current!;
    let renderer: FullscreenRenderer | null = null;
    let raf = 0;
    let visible = true;
    let disposed = false;
    const uniforms = new Float32Array(PBR_VEC4_COUNT * 4);

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && renderer && !raf) raf = requestAnimationFrame(frame);
    });
    io.observe(canvas);

    let last = performance.now();
    let acc = 0;
    let frames = 0;
    function frame(now: number) {
      raf = 0;
      if (!renderer || disposed) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      acc += dt;
      frames++;
      if (acc >= 0.5) {
        setFps(Math.round(frames / acc));
        acc = 0;
        frames = 0;
      }

      const p = params.current;
      if (p.autoRotate) p.angle += dt * 0.5;
      const [r, g, b] = p.color;
      uniforms.set([canvas.width, canvas.height, now / 1000, p.roughness]);
      uniforms.set([r, g, b, p.metallic], 4);
      uniforms.set([Math.cos(p.angle) * 0.8, 0.65, Math.sin(p.angle) * 0.8, p.exposure], 8);
      renderer.draw(uniforms);

      if (visible) raf = requestAnimationFrame(frame);
    }

    createFullscreenRenderer(canvas, { wgsl: pbrWGSL, glsl: pbrGLSL, vec4Count: PBR_VEC4_COUNT }, { preferWebGL })
      .then((r) => {
        if (disposed) return r.destroy();
        renderer = r;
        setBackend(r.backend);
        raf = requestAnimationFrame(frame);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      renderer?.destroy();
    };
  }, [preferWebGL]);

  // Drag horizontally on the canvas to move the light.
  const drag = useRef<number | null>(null);
  const onDown = (e: PointerEvent<HTMLCanvasElement>) => {
    drag.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
    setAutoRotate(false);
  };
  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (drag.current === null) return;
    params.current.angle += (e.clientX - drag.current) * 0.01;
    drag.current = e.clientX;
  };
  const onUp = () => (drag.current = null);

  const applyPreset = (p: (typeof PRESETS)[number]) => {
    setColor(p.color);
    setMetallic(p.metallic);
    setRoughness(p.roughness);
  };

  return (
    <figure className="not-prose my-8 overflow-hidden rounded-[10px] border border-line bg-card">
      <div className="relative aspect-[16/10] bg-black sm:aspect-[16/9]">
        <canvas
          ref={canvasRef}
          className="absolute inset-0 size-full cursor-grab touch-none active:cursor-grabbing"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          aria-label="Real-time PBR sphere. Drag horizontally to move the light."
        />
        <div className="pointer-events-none absolute top-3 left-3 flex gap-2 font-mono text-[11px]">
          {backend && (
            <span className={`rounded px-2 py-0.5 ${backend === 'webgpu' ? 'bg-accent/20 text-accent' : 'bg-warm/20 text-warm'}`}>
              {backend === 'webgpu' ? 'WebGPU' : 'WebGL2 fallback'}
            </span>
          )}
          {backend && <span className="rounded bg-black/50 px-2 py-0.5 text-muted">{fps} fps</span>}
        </div>
        {!backend && !error && <div className="absolute inset-0 flex items-center justify-center text-sm text-muted">Initializing GPU…</div>}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-warm">
            无法初始化 GPU：{error}
          </div>
        )}
      </div>

      <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
        <div>
          <p className="mb-2 text-xs tracking-wider text-faint uppercase">Material</p>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => {
              const active = p.color === color;
              return (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => applyPreset(p)}
                  aria-pressed={active}
                  className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                    active ? 'border-accent text-ink' : 'border-line text-muted hover:text-ink'
                  }`}
                >
                  <span className="size-3.5 rounded-full ring-1 ring-white/20" style={{ background: toCss(p.color) }} />
                  {p.name}
                </button>
              );
            })}
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm text-muted">
            <input type="checkbox" checked={autoRotate} onChange={(e) => setAutoRotate(e.target.checked)} className="accent-[#8fb4e6]" />
            自动旋转光源（也可以在画面上拖动）
          </label>
        </div>

        <div className="space-y-3">
          <Slider label="Roughness" value={roughness} onChange={setRoughness} />
          <Slider label="Metallic" value={metallic} onChange={setMetallic} />
          <Slider label="Exposure" value={exposure} onChange={setExposure} min={0.2} max={3} />
        </div>
      </div>
    </figure>
  );
}

function Slider({
  label,
  value,
  onChange,
  min = 0,
  max = 1,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex justify-between text-xs">
        <span className="tracking-wider text-faint uppercase">{label}</span>
        <span className="font-mono text-muted">{value.toFixed(2)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={0.01}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[#8fb4e6]"
      />
    </label>
  );
}

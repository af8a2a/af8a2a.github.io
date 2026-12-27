import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { createFullscreenRenderer, type Backend, type FullscreenRenderer } from '../../lib/gfx/fullscreen';
import { GF2_PBR_VEC4_COUNT, gf2PbrGLSL, gf2PbrWGSL } from '../../lib/gfx/gf2-pbr-shaders';

type Rgb = readonly [number, number, number];

interface MaterialPreset {
  id: number;
  name: string;
  rampTag: string;
  desc: string;
  color: Rgb;
  roughness: number;
  metallic: number;
  anisotropy: number;
  stocking: number;
  defaultPleats: boolean;
}

const PRESETS: readonly MaterialPreset[] = [
  {
    id: 0,
    name: '肌肤 SSS',
    rampTag: 'Ramp 6594',
    desc: '暖橘红明暗交界线次表面散射 + 等亮度球谐防阴影死黑 + 顺光单侧干净边缘光',
    color: [0.95, 0.78, 0.71],
    roughness: 0.52,
    metallic: 0.0,
    anisotropy: 0.0,
    stocking: 0.0,
    defaultPleats: false,
  },
  {
    id: 1,
    name: '白灯笼袖布料',
    rampTag: 'Ramp 6588',
    desc: '冷灰紫暗部色阶避免白布发脏，结合褶皱形态可直观对比 RT1.z 角色豁免屏幕空间凹腔 SSAO',
    color: [0.91, 0.91, 0.93],
    roughness: 0.62,
    metallic: 0.0,
    anisotropy: 0.0,
    stocking: 0.0,
    defaultPleats: true,
  },
  {
    id: 2,
    name: '黑皮长靴 (各向异性)',
    rampTag: 'Ramp 6586 · PS 6776',
    desc: 'Burley 各向异性 GGX 纵向拉丝皮革高光 + 峰值归一化阶跃暖铜色带',
    color: [0.075, 0.075, 0.09],
    roughness: 0.28,
    metallic: 0.14,
    anisotropy: -0.62,
    stocking: 0.0,
    defaultPleats: false,
  },
  {
    id: 3,
    name: '白丝薄纱 (菲涅耳)',
    rampTag: 'Ramp 6590 · PS 6820',
    desc: '正面 pow(NoV, p) 透出底层暖肤色、掠射角纤维变厚收白 + 柔粉白各向异性丝光',
    color: [0.88, 0.86, 0.90],
    roughness: 0.38,
    metallic: 0.0,
    anisotropy: -0.35,
    stocking: 1.0,
    defaultPleats: false,
  },
  {
    id: 4,
    name: '步枪烤蓝金属 (虹彩)',
    rampTag: 'Ramp 3778 · PS 6774',
    desc: '峰值归一化 GGX 将高光裙边映射到 Row 1 的蓝→青→金→紫红薄膜干涉色环，粗糙度仍物理控制光斑宽度',
    color: [0.54, 0.56, 0.60],
    roughness: 0.24,
    metallic: 0.92,
    anisotropy: 0.0,
    stocking: 0.0,
    defaultPleats: false,
  },
];

const CHANNELS = [
  { id: 0, label: '完整合成' },
  { id: 1, label: '漫反射 (Row 0)' },
  { id: 2, label: '镜面高光 (Row 1)' },
  { id: 3, label: 'SH + 边缘光 (Row 2)' },
] as const;

const toCss = ([r, g, b]: Rgb) => `rgb(${[r, g, b].map((c) => Math.round(Math.pow(c, 1 / 2.2) * 255)).join(' ')})`;

interface Props {
  preferWebGL?: boolean;
}

export default function Gf2StylizedPbrDemo({ preferWebGL = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [backend, setBackend] = useState<Backend | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fps, setFps] = useState(0);

  const [presetId, setPresetId] = useState(0);
  const [color, setColor] = useState<Rgb>(PRESETS[0].color);
  const [roughness, setRoughness] = useState(PRESETS[0].roughness);
  const [metallic, setMetallic] = useState(PRESETS[0].metallic);
  const [anisotropy, setAnisotropy] = useState(PRESETS[0].anisotropy);
  const [stocking, setStocking] = useState(PRESETS[0].stocking);
  const [exposure, setExposure] = useState(1.05);

  const [viewMode, setViewMode] = useState<'dual' | 'split'>('dual');
  const [splitPos, setSplitPos] = useState(0.5);
  const [pleated, setPleated] = useState(PRESETS[0].defaultPleats);
  const [channelView, setChannelView] = useState(0);
  const [autoRotate, setAutoRotate] = useState(true);

  // 6 decoupled GF2 stylized PBR engineering switches (ablation controls)
  const [useDiffRamp, setUseDiffRamp] = useState(true);
  const [useSpecRamp, setUseSpecRamp] = useState(true);
  const [useRimRamp, setUseRimRamp] = useState(true);
  const [useNormSH, setUseNormSH] = useState(true);
  const [useFabric, setUseFabric] = useState(true);
  const [useAoOutline, setUseAoOutline] = useState(true);

  const params = useRef({
    presetId,
    color,
    roughness,
    metallic,
    anisotropy,
    stocking,
    exposure,
    viewMode,
    splitPos,
    pleated,
    channelView,
    autoRotate,
    useDiffRamp,
    useSpecRamp,
    useRimRamp,
    useNormSH,
    useFabric,
    useAoOutline,
    angle: 0.68,
    elevation: 0.52,
  });
  params.current = {
    ...params.current,
    presetId,
    color,
    roughness,
    metallic,
    anisotropy,
    stocking,
    exposure,
    viewMode,
    splitPos,
    pleated,
    channelView,
    autoRotate,
    useDiffRamp,
    useSpecRamp,
    useRimRamp,
    useNormSH,
    useFabric,
    useAoOutline,
  };

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setAutoRotate(false);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current!;
    let renderer: FullscreenRenderer | null = null;
    let raf = 0;
    let visible = true;
    let disposed = false;
    const uniforms = new Float32Array(GF2_PBR_VEC4_COUNT * 4);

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
      if (p.autoRotate) p.angle += dt * 0.55;
      const cosEl = Math.cos(p.elevation);
      const lx = Math.sin(p.angle) * cosEl;
      const ly = Math.sin(p.elevation);
      const lz = Math.cos(p.angle) * cosEl;

      uniforms.set([canvas.width, canvas.height, now / 1000, p.roughness], 0);
      uniforms.set([p.color[0], p.color[1], p.color[2], p.metallic], 4);
      uniforms.set([lx, ly, lz, p.exposure], 8);
      uniforms.set([p.presetId, p.anisotropy, p.stocking, p.viewMode === 'dual' ? -1.0 : p.splitPos], 12);
      uniforms.set([+p.useDiffRamp, +p.useSpecRamp, +p.useRimRamp, +p.useNormSH], 16);
      uniforms.set([+p.useFabric, +p.useAoOutline, p.pleated ? 1.0 : 0.0, p.channelView], 20);
      renderer.draw(uniforms);

      if (visible) raf = requestAnimationFrame(frame);
    }

    createFullscreenRenderer(canvas, { wgsl: gf2PbrWGSL, glsl: gf2PbrGLSL, vec4Count: GF2_PBR_VEC4_COUNT }, { preferWebGL })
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

  // Drag on canvas: in split mode near the split line drags the divider; otherwise rotates light azimuth & elevation!
  const dragMode = useRef<{ kind: 'light' | 'split'; x: number; y: number } | null>(null);
  const onDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(rect.width, 1);
    if (viewMode === 'split' && Math.abs(relX - splitPos) < 0.045) {
      dragMode.current = { kind: 'split', x: e.clientX, y: e.clientY };
    } else {
      dragMode.current = { kind: 'light', x: e.clientX, y: e.clientY };
      setAutoRotate(false);
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!dragMode.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (dragMode.current.kind === 'split') {
      const relX = (e.clientX - rect.left) / Math.max(rect.width, 1);
      setSplitPos(Math.min(0.94, Math.max(0.06, relX)));
    } else {
      params.current.angle += (e.clientX - dragMode.current.x) * 0.011;
      params.current.elevation = Math.min(1.35, Math.max(-0.35, params.current.elevation - (e.clientY - dragMode.current.y) * 0.008));
      dragMode.current.x = e.clientX;
      dragMode.current.y = e.clientY;
    }
  };
  const onUp = () => (dragMode.current = null);

  const applyPreset = (p: MaterialPreset) => {
    setPresetId(p.id);
    setColor(p.color);
    setRoughness(p.roughness);
    setMetallic(p.metallic);
    setAnisotropy(p.anisotropy);
    setStocking(p.stocking);
    setPleated(p.defaultPleats);
  };

  const setAllFeatures = (on: boolean) => {
    setUseDiffRamp(on);
    setUseSpecRamp(on);
    setUseRimRamp(on);
    setUseNormSH(on);
    setUseFabric(on);
    setUseAoOutline(on);
  };

  const activePreset = PRESETS[presetId] ?? PRESETS[0];
  const allOn = useDiffRamp && useSpecRamp && useRimRamp && useNormSH && useFabric && useAoOutline;

  return (
    <figure className="not-prose my-8 overflow-hidden rounded-[10px] border border-line bg-card text-ink">
      {/* Top bar: mode + breakdown channel selector */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-bg/50 px-3.5 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex overflow-hidden rounded-md border border-line bg-bg" role="group" aria-label="Comparison layout">
            <button
              type="button"
              onClick={() => setViewMode('dual')}
              aria-pressed={viewMode === 'dual'}
              className={`px-2.5 py-1 transition-colors ${viewMode === 'dual' ? 'bg-accent/20 font-medium text-accent' : 'text-muted hover:text-ink'}`}
            >
              双球并排
            </button>
            <button
              type="button"
              onClick={() => setViewMode('split')}
              aria-pressed={viewMode === 'split'}
              className={`border-l border-line px-2.5 py-1 transition-colors ${viewMode === 'split' ? 'bg-accent/20 font-medium text-accent' : 'text-muted hover:text-ink'}`}
            >
              同球分割
            </button>
          </div>

          <div className="flex overflow-hidden rounded-md border border-line bg-bg" role="group" aria-label="Geometry mode">
            <button
              type="button"
              onClick={() => setPleated(false)}
              aria-pressed={!pleated}
              className={`px-2.5 py-1 transition-colors ${!pleated ? 'bg-white/10 text-ink' : 'text-muted hover:text-ink'}`}
            >
              光滑材质球
            </button>
            <button
              type="button"
              onClick={() => setPleated(true)}
              aria-pressed={pleated}
              className={`border-l border-line px-2.5 py-1 transition-colors ${pleated ? 'bg-white/10 text-ink' : 'text-muted hover:text-ink'}`}
            >
              褶皱服饰球
            </button>
          </div>
        </div>

        <div className="flex flex-wrap overflow-hidden rounded-md border border-line bg-bg" role="group" aria-label="BRDF component isolate">
          {CHANNELS.map((ch, idx) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => setChannelView(ch.id)}
              aria-pressed={channelView === ch.id}
              className={`${idx > 0 ? 'border-l border-line' : ''} px-2.5 py-1 transition-colors ${
                channelView === ch.id ? 'bg-accent/20 font-medium text-accent' : 'text-muted hover:text-ink'
              }`}
            >
              {ch.label}
            </button>
          ))}
        </div>
      </div>

      {/* Real-time WebGPU / WebGL2 Canvas */}
      <div className="relative aspect-[16/10] bg-black sm:aspect-[2/1]">
        <canvas
          ref={canvasRef}
          className="absolute inset-0 size-full cursor-grab touch-none active:cursor-grabbing"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          aria-label="Standard Scene PBR vs GF2 Stylized Character PBR comparison sphere. Drag to rotate directional light."
        />

        {/* Left & Right viewport badges */}
        <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap items-center gap-2 text-[11px]">
          <span className="rounded bg-black/65 px-2 py-0.5 font-medium text-muted ring-1 ring-white/10">
            左：标准场景 PBR (Cook-Torrance GGX + Raw SH + SSAO)
          </span>
          {backend && (
            <span className={`rounded px-1.5 py-0.5 font-mono ${backend === 'webgpu' ? 'bg-accent/20 text-accent' : 'bg-warm/20 text-warm'}`}>
              {backend === 'webgpu' ? 'WebGPU' : 'WebGL2'} · {fps} fps
            </span>
          )}
        </div>
        <div className="pointer-events-none absolute top-3 right-3 text-right text-[11px]">
          <span className="rounded bg-accent/20 px-2 py-0.5 font-medium text-accent ring-1 ring-accent/30">
            右：少前 2 角色定制 PBR ({activePreset.rampTag})
          </span>
        </div>

        <div className="pointer-events-none absolute bottom-2.5 left-3 hidden rounded bg-black/55 px-2 py-0.5 text-[11px] text-faint sm:block">
          拖动画面旋转主光（支持转至大背光测试等亮度 SH）{viewMode === 'split' ? ' · 拖动中线对比同球轮廓' : ''}
        </div>
        <div className="pointer-events-none absolute right-3 bottom-[54px] hidden font-mono text-[10px] text-faint sm:block">
          Active 3-Row Ramp LUT
        </div>

        {!backend && !error && <div className="absolute inset-0 flex items-center justify-center text-sm text-muted">Initializing GPU…</div>}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-warm">
            无法初始化 GPU：{error}
          </div>
        )}
      </div>

      {/* Control Deck */}
      <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-[1.15fr_1fr]">
        {/* Left column: Lisbeth measured presets + 6 GF2 ablation switches */}
        <div className="space-y-4">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wider text-faint uppercase">实测材质预设 (gf2_Lisbeth.rdc)</span>
              <span className="font-mono text-[11px] text-accent">{activePreset.rampTag}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => {
                const active = p.id === presetId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p)}
                    aria-pressed={active}
                    className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                      active ? 'border-accent bg-accent/10 text-ink' : 'border-line text-muted hover:text-ink'
                    }`}
                  >
                    <span className="size-3 rounded-full ring-1 ring-white/25" style={{ background: toCss(p.color) }} />
                    {p.name}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted">{activePreset.desc}</p>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wider text-faint uppercase">少前 2 角色定制 PBR 特性消融开关</span>
              <button
                type="button"
                onClick={() => setAllFeatures(!allOn)}
                className="text-[11px] text-accent hover:underline"
              >
                {allOn ? '全部关闭 (= 退化为标准 PBR)' : '全部开启'}
              </button>
            </div>
            <div className="grid gap-1.5 text-xs sm:grid-cols-2">
              <Toggle
                checked={useDiffRamp}
                onChange={setUseDiffRamp}
                title="Row 0: 漫反射 / SSS 色带"
                sub="v = 0.125 · 暖橘红次表面或冷灰布料暗部"
              />
              <Toggle
                checked={useSpecRamp}
                onChange={setUseSpecRamp}
                title="Row 1: 峰值归一化 GGX"
                sub="v = 0.375 · (D·V)/(D_peak·V_peak) 阶跃/虹彩"
              />
              <Toggle
                checked={useRimRamp}
                onChange={setUseRimRamp}
                title="Row 2: 顺光侧 EnvBRDF 边缘光"
                sub="v = 0.625 · 裁掉背光侧 360° 泛灰菲涅耳"
              />
              <Toggle
                checked={useNormSH}
                onChange={setUseNormSH}
                title="等亮度球谐归一化 (Norm SH)"
                sub="保留机库冷暖色温但抹平背光/下巴死黑"
              />
              <Toggle
                checked={useFabric}
                onChange={setUseFabric}
                title="织物/皮革特化 (各向异性+丝袜)"
                sub="PS 6776 Burley 拉丝高光与 Denier 透肤"
              />
              <Toggle
                checked={useAoOutline}
                onChange={setUseAoOutline}
                title="RT1.z 豁免 SSAO + 自适应描边"
                sub="仅向地板投射接触 AO，自身褶皱不发脏"
              />
            </div>
          </div>
        </div>

        {/* Right column: continuous PBR & lighting parameters */}
        <div className="flex flex-col justify-between space-y-3 rounded-lg border border-line/70 bg-bg/35 p-3.5">
          <div className="space-y-2.5">
            <Slider label="Roughness (粗糙度仍物理控制光斑宽度)" value={roughness} onChange={setRoughness} min={0.06} max={0.95} />
            <Slider label="Metallic (金属度 / F0 反射率)" value={metallic} onChange={setMetallic} min={0} max={1} />
            <Slider label="Anisotropy (各向异性拉丝 · PS 6776)" value={anisotropy} onChange={setAnisotropy} min={-0.8} max={0.8} />
            <Slider label="Stocking Denier (丝袜透肤菲涅耳 · PS 6820)" value={stocking} onChange={setStocking} min={0} max={1} />
            <Slider label="Exposure (曝光)" value={exposure} onChange={setExposure} min={0.4} max={2.4} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-2.5 text-xs text-muted">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={autoRotate} onChange={(e) => setAutoRotate(e.target.checked)} className="accent-[#8fb4e6]" />
              自动旋转主方向光
            </label>
            <button
              type="button"
              onClick={() => {
                setAutoRotate(false);
                params.current.angle = Math.PI * 0.92;
                params.current.elevation = 0.22;
              }}
              className="rounded border border-line px-2 py-0.5 text-[11px] text-muted transition-colors hover:border-accent hover:text-ink"
              title="将主光源切到大逆光角度，直观对比左侧死黑阴影与右侧等亮度球谐 + 顺光边缘光"
            >
              一键测试大逆光角度
            </button>
          </div>
        </div>
      </div>
    </figure>
  );
}

function Toggle({
  checked,
  onChange,
  title,
  sub,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  title: string;
  sub: string;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-2 rounded-md border px-2.5 py-1.5 transition-colors ${
        checked ? 'border-accent/40 bg-accent/10 text-ink' : 'border-line/70 bg-bg/30 text-muted'
      }`}
    >
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 accent-[#8fb4e6]" />
      <span className="min-w-0 leading-tight">
        <span className="block font-medium">{title}</span>
        <span className="mt-0.5 block text-[11px] text-faint">{sub}</span>
      </span>
    </label>
  );
}

function Slider({
  label,
  value,
  onChange,
  min,
  max,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex justify-between text-xs">
        <span className="text-muted">{label}</span>
        <span className="font-mono text-ink">{value > 0 && min < 0 ? `+${value.toFixed(2)}` : value.toFixed(2)}</span>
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

import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type KeyboardEvent, type ReactNode, type SetStateAction } from 'react';
import { TextureCache, type DecodedTexture } from '../../../lib/frame-capture/decode';
import { buildTree, findPreviousSnapshot, textureChoices, validateCapture, type TextureChoice } from '../../../lib/frame-capture/model';
import type { DiffMode } from '../../../lib/frame-capture/texture-view';
import type { CaptureResource, FrameCapture, Snapshot } from '../../../lib/frame-capture/types';
import PassDetails from './PassDetails';
import PassTree from './PassTree';
import TextureViewport, { type DisplaySettings } from './TextureViewport';

interface Props {
  /** URL of capture.json (absolute or site-relative). */
  src: string;
  /** Height of the widget; ignored on narrow screens where it stacks. */
  height?: number | string;
  /** Pass position to select first. Defaults to the last pass with a texture. */
  initialPass?: number;
  /** Resource name or id to show first on `initialPass`, e.g. "Color" or "GBuffer1". */
  initialResource?: string;
  /** Initial Δ comparison mode ('off' | 'highlight' | 'abs'). */
  initialDiffMode?: DiffMode;
  /** Link to the full-page viewer, shown in the header when embedded. */
  fullPageHref?: string;
}

const CHANNELS = ['R', 'G', 'B', 'A'] as const;
const DIFF_MODES: { id: DiffMode; label: string; title: string }[] = [
  { id: 'off', label: '原图', title: '显示当前步纹理 (快捷键 D 切换)' },
  { id: 'highlight', label: 'Δ 高亮', title: '压暗未变化背景，高亮本步新增/修改像素并勾勒轮廓 (D)' },
  { id: 'abs', label: '|Δ|', title: '仅显示与上一次写入该缓冲之间的绝对差值 |Current - Prev| (D)' },
];

// Share fetched capture documents and decoded textures across embedded widgets on the same page.
const capturePromises = new Map<string, Promise<FrameCapture>>();
const sharedTextureCache = new TextureCache(48);

function loadCapture(url: string): Promise<FrameCapture> {
  const hit = capturePromises.get(url);
  if (hit) return hit;
  const p = fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
      return r.json();
    })
    .then(validateCapture);
  p.catch(() => capturePromises.delete(url));
  capturePromises.set(url, p);
  return p;
}

export default function FrameDebugger({
  src,
  height = 640,
  initialPass,
  initialResource,
  initialDiffMode = 'off',
  fullPageHref,
}: Props) {
  const [capture, setCapture] = useState<FrameCapture | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pos, setPos] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [texKey, setTexKey] = useState<string | null>(null);
  const [texture, setTexture] = useState<DecodedTexture | null>(null);
  const [prevTexture, setPrevTexture] = useState<DecodedTexture | null>(null);
  const [loading, setLoading] = useState(false);
  const [texError, setTexError] = useState<string | null>(null);
  const [autoRange, setAutoRange] = useState(true);
  const [display, setDisplay] = useState<DisplaySettings>({
    mask: [true, true, true, false],
    mode: 'color',
    diffMode: initialDiffMode,
    exposureEV: 0,
    rangeMin: 0,
    rangeMax: 1,
  });

  const cache = sharedTextureCache;
  const baseUrl = useMemo(() => (typeof window === 'undefined' ? src : new URL(src, window.location.href).href), [src]);

  // Load capture.json (shared across embedded instances)
  useEffect(() => {
    let cancelled = false;
    loadCapture(baseUrl)
      .then((c) => {
        if (cancelled) return;
        setCapture(c);
        const lastWithTexture = c.passes.map((p) => p.snapshots.length > 0).lastIndexOf(true);
        const startPos = Math.min(c.passes.length - 1, Math.max(0, initialPass ?? lastWithTexture));
        setPos(startPos);
        if (initialResource) {
          const resMap = new Map<string, CaptureResource>(c.resources.map((r) => [r.id, r]));
          const match = textureChoices(c, startPos, resMap).find(
            (ch) => ch.snapshot.resource === initialResource || ch.resource?.name === initialResource,
          );
          if (match) setTexKey(match.key);
        }
      })
      .catch((e: unknown) => !cancelled && setError(`无法加载抓帧数据：${e instanceof Error ? e.message : String(e)}`));
    return () => {
      cancelled = true;
    };
  }, [baseUrl, initialPass, initialResource]);

  const resources = useMemo(() => new Map<string, CaptureResource>((capture?.resources ?? []).map((r) => [r.id, r])), [capture]);
  const tree = useMemo(() => (capture ? buildTree(capture.passes) : []), [capture]);
  const choices = useMemo(() => (capture ? textureChoices(capture, pos, resources) : []), [capture, pos, resources]);

  // Keep the same resource selected while stepping through passes when possible (like Unity's Frame Debugger).
  const lastResource = useRef<string | null>(null);
  const choice: TextureChoice | undefined =
    choices.find((c) => c.key === texKey) ??
    choices.find((c) => c.role === 'output' && c.snapshot.resource === lastResource.current) ??
    choices.find((c) => c.role === 'output') ??
    choices[0];

  const prevSnap = useMemo(() => {
    if (!capture || !choice || choice.role !== 'output') return undefined;
    const found = findPreviousSnapshot(capture, pos, choice.snapshot.resource);
    if (!found) return undefined;
    if (found.snapshot.width !== choice.snapshot.width || found.snapshot.height !== choice.snapshot.height) return undefined;
    return found;
  }, [capture, pos, choice]);

  const imageUrl = (snap: Snapshot) => new URL(snap.image, baseUrl).href;

  // Reset display defaults when switching to a different kind of texture.
  const lastChoiceKind = useRef<string>('');
  useEffect(() => {
    if (!choice) return;
    lastResource.current = choice.snapshot.resource;
    const s = choice.snapshot;
    const kind = `${s.resource}|${s.encoding}|${s.channels ?? 4}`;
    if (kind === lastChoiceKind.current) return;
    lastChoiceKind.current = kind;
    const ch = s.channels ?? 4;
    setDisplay((d) => ({
      ...d,
      mode: s.encoding === 'linear' ? 'range' : 'color',
      mask: ch === 1 ? [true, false, false, false] : ch === 2 ? [true, true, false, false] : [true, true, true, false],
    }));
    setAutoRange(true);
  }, [choice]);

  // Load / decode the shown texture; prefetch the next pass's matching output.
  const choiceKey = choice
    ? `${choice.snapshot.image}|${choice.snapshot.encoding}|${choice.snapshot.channels ?? 4}|${choice.snapshot.scale?.join(',') ?? ''}|${choice.snapshot.bias?.join(',') ?? ''}`
    : '';
  useEffect(() => {
    if (!choice || !capture) {
      setTexture(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setTexError(null);
    cache
      .get(imageUrl(choice.snapshot), choice.snapshot)
      .then((t) => !cancelled && setTexture(t))
      .catch((e: unknown) => !cancelled && setTexError(e instanceof Error ? e.message : String(e)))
      .finally(() => !cancelled && setLoading(false));
    const nextPass = capture.passes[pos + 1];
    const nextSnap = nextPass?.snapshots.find((s) => s.resource === choice.snapshot.resource) ?? nextPass?.snapshots[0];
    if (nextSnap) cache.get(imageUrl(nextSnap), nextSnap).catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choiceKey, capture]);

  // Load previous snapshot for Δ Prev comparison when available.
  const prevKey = prevSnap
    ? `${prevSnap.snapshot.image}|${prevSnap.snapshot.encoding}|${prevSnap.snapshot.channels ?? 4}|${prevSnap.snapshot.scale?.join(',') ?? ''}|${prevSnap.snapshot.bias?.join(',') ?? ''}`
    : '';
  useEffect(() => {
    if (!prevSnap) {
      setPrevTexture(null);
      return;
    }
    let cancelled = false;
    cache
      .get(imageUrl(prevSnap.snapshot), prevSnap.snapshot)
      .then((t) => !cancelled && setPrevTexture(t))
      .catch(() => !cancelled && setPrevTexture(null));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prevKey]);

  // Auto-step playback timer (Unity Frame Debugger style single-step replay).
  useEffect(() => {
    if (!playing || !capture) return;
    const timer = window.setInterval(() => {
      setPos((cur) => {
        if (cur >= capture.passes.length - 1) {
          setPlaying(false);
          return cur;
        }
        return cur + 1;
      });
      setTexKey(null);
    }, 650);
    return () => window.clearInterval(timer);
  }, [playing, capture]);

  // Auto range from the decoded data and active channels.
  useEffect(() => {
    if (!texture || !autoRange) return;
    const active = display.mask.map((on, i) => (on ? i : -1)).filter((i) => i >= 0 && (i < 3 || display.mask.filter(Boolean).length === 1));
    const idx = active.length ? active : [0];
    const lo = Math.min(...idx.map((i) => texture.min[i]));
    const hi = Math.max(...idx.map((i) => texture.max[i]));
    setDisplay((d) => ({ ...d, rangeMin: lo, rangeMax: hi > lo ? hi : lo + 1 }));
  }, [texture, autoRange, display.mask]);

  const select = useCallback(
    (p: number, stopPlayback = true) => {
      if (!capture) return;
      if (stopPlayback) setPlaying(false);
      setPos(Math.max(0, Math.min(capture.passes.length - 1, p)));
      setTexKey(null);
    },
    [capture],
  );

  const togglePlay = useCallback(() => {
    if (!capture) return;
    setPlaying((p) => {
      if (!p && pos >= capture.passes.length - 1) {
        setPos(0);
        setTexKey(null);
      }
      return !p;
    });
  }, [capture, pos]);

  const cycleDiff = useCallback(() => {
    setDisplay((d) => {
      const order: DiffMode[] = ['off', 'highlight', 'abs'];
      const next = order[(order.indexOf(d.diffMode) + 1) % order.length];
      return { ...d, diffMode: next };
    });
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('input, select, textarea')) return;
    const map: Record<string, number> = {
      ArrowDown: 1,
      ArrowRight: 1,
      ArrowUp: -1,
      ArrowLeft: -1,
      j: 1,
      k: -1,
      PageDown: 10,
      PageUp: -10,
    };
    if (e.key in map) {
      e.preventDefault();
      select(pos + map[e.key]);
    } else if (e.key === 'Home') {
      e.preventDefault();
      select(0);
    } else if (e.key === 'End' && capture) {
      e.preventDefault();
      select(capture.passes.length - 1);
    } else if (e.key === ' ' && !target.closest('button')) {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'd' || e.key === 'D') {
      e.preventDefault();
      cycleDiff();
    } else if (/^[1-4]$/.test(e.key)) {
      const i = Number(e.key) - 1;
      setDisplay((d) => {
        const mask = [...d.mask] as DisplaySettings['mask'];
        mask[i] = !mask[i];
        return mask.some(Boolean) ? { ...d, mask } : d;
      });
    }
  };

  if (error) return <Frame height={height}><div className="flex h-full items-center justify-center p-6 text-sm text-warm">{error}</div></Frame>;
  if (!capture) return <Frame height={height}><div className="flex h-full items-center justify-center text-sm text-muted">Loading capture…</div></Frame>;

  const pass = capture.passes[pos];
  const viewable = new Set(choices.map((c) => c.snapshot.resource));
  const effectiveDisplay: DisplaySettings = prevSnap ? display : { ...display, diffMode: 'off' };
  const message = !choice
    ? pass.active
      ? '这个 Pass 没有可显示的纹理（只写 Buffer，或纹理不是 2D）'
      : '这个 Pass 本帧未执行（IsActive = false）'
    : texError ?? undefined;
  const src2 = capture.source;

  return (
    <Frame height={height}>
      <div className="flex h-full flex-col outline-none" tabIndex={0} onKeyDown={onKeyDown} aria-label="Frame debugger">
        {/* Header */}
        <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-4 py-2 text-[12px]">
          <span className="font-medium text-ink">{capture.title ?? 'Frame Capture'}</span>
          {capture.synthetic && (
            <span className="rounded bg-warm/15 px-1.5 py-0.5 text-[11px] text-warm" title="Images and numbers in this capture are generated, not measured.">
              合成示例数据
            </span>
          )}
          <span className="text-faint">
            {src2.pipeline} · {src2.camera} · {src2.width}×{src2.height}
            {src2.graphicsApi ? ` · ${src2.graphicsApi}` : ''}
            {src2.unityVersion ? ` · Unity ${src2.unityVersion}` : ''}
          </span>
          <span className="ml-auto text-faint">
            {capture.passes.length} steps{capture.frameGpuMs !== undefined ? ` · ${capture.frameGpuMs.toFixed(2)} ms GPU` : ''}
          </span>
          {fullPageHref && (
            <a href={fullPageHref} className="text-accent hover:underline">
              全屏打开 ↗
            </a>
          )}
        </header>

        {/* Unity Frame Debugger Single-Step Transport Bar */}
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b border-line bg-bg/45 px-3 py-1.5 text-[12px]">
          <div className="flex items-center overflow-hidden rounded-md border border-line bg-bg" role="group" aria-label="Single-step transport">
            <button
              type="button"
              onClick={() => select(0)}
              disabled={pos === 0}
              title="跳到第一步 (Home)"
              aria-label="First step"
              className="px-2 py-1 font-mono text-[11px] text-muted transition-colors hover:bg-white/5 hover:text-ink disabled:opacity-35"
            >
              |◀
            </button>
            <button
              type="button"
              onClick={() => select(pos - 1)}
              disabled={pos === 0}
              title="单步后退 (← / ↑ / K)"
              aria-label="Previous step"
              className="border-l border-line px-2.5 py-1 font-mono text-[11px] text-ink transition-colors hover:bg-white/5 disabled:opacity-35"
            >
              ◀
            </button>
            <button
              type="button"
              onClick={togglePlay}
              aria-pressed={playing}
              title={playing ? '暂停单步回放 (Space)' : '自动单步回放整帧 (Space)'}
              aria-label={playing ? 'Pause auto-step' : 'Play auto-step'}
              className={`border-l border-line px-2.5 py-1 font-mono text-[11px] transition-colors ${
                playing ? 'bg-accent/20 text-accent' : 'text-muted hover:bg-white/5 hover:text-ink'
              }`}
            >
              {playing ? '⏸' : '⏵'}
            </button>
            <button
              type="button"
              onClick={() => select(pos + 1)}
              disabled={pos >= capture.passes.length - 1}
              title="单步前进 (→ / ↓ / J)"
              aria-label="Next step"
              className="border-l border-line px-2.5 py-1 font-mono text-[11px] text-ink transition-colors hover:bg-white/5 disabled:opacity-35"
            >
              ▶
            </button>
            <button
              type="button"
              onClick={() => select(capture.passes.length - 1)}
              disabled={pos >= capture.passes.length - 1}
              title="跳到最后一步 (End)"
              aria-label="Last step"
              className="border-l border-line px-2 py-1 font-mono text-[11px] text-muted transition-colors hover:bg-white/5 hover:text-ink disabled:opacity-35"
            >
              ▶|
            </button>
          </div>

          <input
            type="range"
            min={0}
            max={Math.max(0, capture.passes.length - 1)}
            step={1}
            value={pos}
            onChange={(e) => select(Number(e.target.value))}
            aria-label="Frame event timeline scrubber"
            className="min-w-[120px] flex-1 accent-[#8fb4e6]"
          />

          <div className="flex min-w-0 items-center gap-2 font-mono text-[11px]">
            <span className="rounded bg-accent/15 px-1.5 py-0.5 text-accent">
              Step {pos + 1}/{capture.passes.length}
            </span>
            {pass.eventId && <span className="rounded bg-white/5 px-1.5 py-0.5 text-muted">{pass.eventId}</span>}
            <span className="hidden max-w-[18rem] truncate font-sans text-muted @3xl:inline" title={pass.name}>
              {pass.name}
            </span>
          </div>
        </div>

        <div className="@container min-h-0 flex-1">
          <div className="grid h-full grid-rows-[200px_minmax(320px,1fr)_auto] @2xl:grid-cols-[250px_minmax(0,1fr)] @2xl:grid-rows-[minmax(0,1fr)_minmax(0,34%)] @6xl:grid-cols-[260px_minmax(0,1fr)_300px] @6xl:grid-rows-1">
            {/* Pass tree */}
            <aside className="min-h-0 border-b border-line @2xl:col-start-1 @2xl:row-span-2 @2xl:row-start-1 @2xl:border-r @2xl:border-b-0 @6xl:row-span-1">
              <PassTree tree={tree} selected={pos} onSelect={select} />
            </aside>

            {/* Viewport + toolbar */}
            <section className="flex min-h-0 min-w-0 flex-col @2xl:col-start-2 @2xl:row-start-1">
              <Toolbar
                choices={choices}
                choice={choice}
                onChoice={setTexKey}
                display={display}
                setDisplay={setDisplay}
                autoRange={autoRange}
                setAutoRange={setAutoRange}
                prevPos={prevSnap?.producerPos}
              />
              {!pass.active && (
                <div className="border-b border-warm/30 bg-warm/10 px-3 py-1.5 text-[12px] text-warm">
                  这个 Pass 本帧未执行（IsActive = false）{choice ? '，下面显示的是它的输入纹理' : ''}。
                </div>
              )}
              <div className="min-h-0 flex-1">
                <TextureViewport
                  texture={choice ? texture : null}
                  prevTexture={choice && prevSnap ? prevTexture : null}
                  display={effectiveDisplay}
                  loading={loading && !!choice}
                  message={message}
                />
              </div>
            </section>

            {/* Details */}
            <aside className="min-h-0 overflow-y-auto border-t border-line [scrollbar-width:thin] @2xl:col-start-2 @2xl:row-start-2 @6xl:col-start-3 @6xl:row-start-1 @6xl:border-t-0 @6xl:border-l">
              <PassDetails
                pass={pass}
                resources={resources}
                choice={choice}
                viewable={viewable}
                onViewResource={(id) => {
                  const c = choices.find((x) => x.snapshot.resource === id);
                  if (c) setTexKey(c.key);
                }}
              />
            </aside>
          </div>
        </div>
      </div>
    </Frame>
  );
}

function Frame({ height, children }: { height: number | string; children: ReactNode }) {
  return (
    <div
      className="not-prose my-6 overflow-hidden rounded-[10px] border border-line bg-card/70 text-ink max-[672px]:h-auto!"
      style={{ height: typeof height === 'number' ? `${height}px` : height }}
    >
      {children}
    </div>
  );
}

function Toolbar({
  choices,
  choice,
  onChoice,
  display,
  setDisplay,
  autoRange,
  setAutoRange,
  prevPos,
}: {
  choices: TextureChoice[];
  choice?: TextureChoice;
  onChoice: (key: string) => void;
  display: DisplaySettings;
  setDisplay: Dispatch<SetStateAction<DisplaySettings>>;
  autoRange: boolean;
  setAutoRange: (v: boolean) => void;
  prevPos?: number;
}) {
  const outputs = choices.filter((c) => c.role === 'output');
  const inputs = choices.filter((c) => c.role === 'input');
  const label = (c: TextureChoice) => c.resource?.name ?? c.snapshot.resource;
  const hasPrev = prevPos !== undefined;

  const toggleChannel = (i: number, solo: boolean) =>
    setDisplay((d) => {
      const isSolo = d.mask.filter(Boolean).length === 1 && d.mask[i];
      // Shift-click soloes a channel; shift-clicking the soloed channel again restores RGB.
      const mask = solo
        ? ((isSolo ? [true, true, true, false] : [0, 1, 2, 3].map((j) => j === i)) as DisplaySettings['mask'])
        : ([...d.mask] as DisplaySettings['mask']);
      if (!solo) mask[i] = !mask[i];
      return mask.some(Boolean) ? { ...d, mask } : d;
    });

  const num = (v: number) => (Number.isFinite(v) ? Number(v.toPrecision(5)) : 0);

  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 border-b border-line px-3 py-2 text-[12px]">
      <select
        value={choice?.key ?? ''}
        onChange={(e) => onChoice(e.target.value)}
        disabled={choices.length === 0}
        className="max-w-[14rem] min-w-0 rounded-md border border-line bg-bg px-2 py-1 text-ink"
        aria-label="Texture"
      >
        {choices.length === 0 && <option value="">No texture</option>}
        {outputs.length > 0 && (
          <optgroup label="Outputs">
            {outputs.map((c) => (
              <option key={c.key} value={c.key}>
                {label(c)}
              </option>
            ))}
          </optgroup>
        )}
        {inputs.length > 0 && (
          <optgroup label="Inputs">
            {inputs.map((c) => (
              <option key={c.key} value={c.key}>
                {label(c)} (from #{c.producerPos})
              </option>
            ))}
          </optgroup>
        )}
      </select>

      <div className="flex overflow-hidden rounded-md border border-line" role="group" aria-label="Channels (shift-click to solo)">
        {CHANNELS.map((c, i) => (
          <button
            key={c}
            type="button"
            onClick={(e) => toggleChannel(i, e.shiftKey)}
            aria-pressed={display.mask[i]}
            title={`${c} channel (${i + 1}); shift-click to solo`}
            className={`w-7 py-1 font-mono font-bold transition-colors ${
              display.mask[i] ? ['bg-[#e06c6c]/25 text-[#ff9a9a]', 'bg-[#6cc46c]/25 text-[#9be69b]', 'bg-[#6c8ee0]/25 text-[#a3bcff]', 'bg-white/15 text-ink'][i] : 'text-faint hover:text-muted'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div
        className={`flex overflow-hidden rounded-md border border-line ${hasPrev ? '' : 'opacity-45'}`}
        role="group"
        aria-label="Single-step delta comparison"
        title={hasPrev ? `对比该缓冲在 Step #${prevPos + 1} 时的快照 (快捷键 D)` : '该缓冲在此步之前尚无历史快照可做差分'}
      >
        {DIFF_MODES.map((m) => {
          const active = (hasPrev ? display.diffMode : 'off') === m.id;
          return (
            <button
              key={m.id}
              type="button"
              disabled={!hasPrev && m.id !== 'off'}
              onClick={() => setDisplay((d) => ({ ...d, diffMode: m.id }))}
              aria-pressed={active}
              title={hasPrev ? `${m.title}（对比 Step #${prevPos + 1}）` : '该缓冲在此步为首次写入'}
              className={`px-2 py-1 text-[11px] transition-colors ${
                active ? 'bg-accent/20 font-medium text-accent' : 'text-muted hover:text-ink disabled:hover:text-muted'
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      <div className="flex overflow-hidden rounded-md border border-line" role="group" aria-label="Display mode">
        {(['color', 'range'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setDisplay((d) => ({ ...d, mode: m }))}
            aria-pressed={display.mode === m}
            className={`px-2 py-1 ${display.mode === m ? 'bg-accent/20 text-accent' : 'text-muted hover:text-ink'}`}
            title={m === 'color' ? 'Linear color × exposure, sRGB display' : 'Remap [min, max] to black…white'}
          >
            {m === 'color' ? 'Color' : 'Range'}
          </button>
        ))}
      </div>

      {display.mode === 'color' ? (
        <label className="flex items-center gap-2 text-muted">
          EV
          <input
            type="range"
            min={-10}
            max={10}
            step={0.1}
            value={display.exposureEV}
            onChange={(e) => setDisplay((d) => ({ ...d, exposureEV: Number(e.target.value) }))}
            onDoubleClick={() => setDisplay((d) => ({ ...d, exposureEV: 0 }))}
            className="w-24 accent-[#8fb4e6]"
          />
          <span className="w-10 font-mono text-[11px] text-ink">{display.exposureEV > 0 ? '+' : ''}{display.exposureEV.toFixed(1)}</span>
        </label>
      ) : (
        <div className="flex items-center gap-1.5 text-muted">
          <input
            type="number"
            step="any"
            value={num(display.rangeMin)}
            onChange={(e) => {
              setAutoRange(false);
              setDisplay((d) => ({ ...d, rangeMin: Number(e.target.value) }));
            }}
            className="w-20 rounded border border-line bg-bg px-1.5 py-0.5 font-mono text-[11px] text-ink"
            aria-label="Range min"
          />
          <span>…</span>
          <input
            type="number"
            step="any"
            value={num(display.rangeMax)}
            onChange={(e) => {
              setAutoRange(false);
              setDisplay((d) => ({ ...d, rangeMax: Number(e.target.value) }));
            }}
            className="w-20 rounded border border-line bg-bg px-1.5 py-0.5 font-mono text-[11px] text-ink"
            aria-label="Range max"
          />
          <button
            type="button"
            onClick={() => setAutoRange(true)}
            aria-pressed={autoRange}
            className={`rounded px-2 py-0.5 ${autoRange ? 'bg-accent/20 text-accent' : 'text-muted hover:text-ink'}`}
            title="Fit range to the texture's min/max for the active channels"
          >
            Auto
          </button>
        </div>
      )}
    </div>
  );
}

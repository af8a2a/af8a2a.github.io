import { useEffect, useMemo, useRef, useState } from 'react';

const round2 = (v: number) => Math.round(v * 100) / 100;

type ViewMode = 'runtime' | 'capacity';

interface RuntimePoint {
  id: string;
  label: string;
  shortLabel: string;
  series: string;
  ms: number;
  fpsText: string;
  psnr: number;
  resolution: string;
  topology: string;
  paramsText: string;
  backend: string;
  note: string;
  /** Offset for non-overlapping inline SVG label */
  dx: number;
  dy: number;
  anchor?: 'start' | 'end' | 'middle';
  leader?: boolean;
}

interface CapacitySeries {
  id: string;
  label: string;
  color: string;
  isPrimaryFrontier?: boolean;
  /** PSNR (dB) at [2x16 (640 MACs), 2x32 (1792 MACs), 4x64 (13824 MACs)] */
  psnr: [number, number, number];
  note: string;
  endDy?: number;
}

const RUNTIME_SERIES: { id: string; label: string; color: string }[] = [
  { id: '720p-persample', label: '720p Per-Sample (CoopVec)', color: '#60a5fa' },
  { id: '720p-decoupled', label: '720p Froxel / 动态风解耦', color: '#34d399' },
  { id: '1080p-realtime', label: '1080p 实时 / 动态风解耦', color: '#a78bfa' },
  { id: '4k-froxel', label: '4K 稀疏 Froxel 解耦', color: '#f59e0b' },
  { id: 'baseline-uncoupled', label: '动态风未解耦基线 (Dominated)', color: '#f87171' },
];

/**
 * All data points verified against Metallic RTX 5060 benchmarks & Tools/CloudNeural/README.md:
 * - d30edd84: 720p 431-448 FPS (2.23-2.32 ms), 1080p 244-257 FPS (3.89-4.10 ms)
 * - de1f26a5: 720p Froxel 2x32 Portable 407 FPS (2.46 ms), 4K Froxel 4x64 Quality 98 FPS (10.20 ms, 0.65 ms Froxel build)
 * - db6906e5: wind=10 m/s 720p 11.51 -> 2.35 ms, 1080p 4.12 ms (-124 MiB VRAM)
 */
const RUNTIME_POINTS: RuntimePoint[] = [
  {
    id: '720p-ps-2x16',
    label: '720p Per-Sample · 2×16 Perf',
    shortLabel: '720p 2×16 Perf',
    series: '720p-persample',
    ms: 2.23,
    fpsText: '448 FPS',
    psnr: 41.08,
    resolution: '1280×720',
    topology: '2×16 (640 MACs · 1.33 KiB)',
    paramsText: '680 params',
    backend: 'CoopVec FP16',
    note: '超低开销起点（720p 431–448 FPS 实测上界）',
    dx: 10,
    dy: 16,
    anchor: 'start',
  },
  {
    id: '720p-ps-2x32',
    label: '720p Per-Sample · 2×32 Balanced',
    shortLabel: '720p 2×32 Balanced',
    series: '720p-persample',
    ms: 2.32,
    fpsText: '431 FPS',
    psnr: 41.75,
    resolution: '1280×720',
    topology: '2×32 (1,792 MACs · 3.64 KiB)',
    paramsText: '1,864 params',
    backend: 'CoopVec FP16',
    note: '帕累托拐点：仅 +0.09 ms 换取 +0.67 dB 综合精度（积云 +2.25 dB）',
    dx: -6,
    dy: -48,
    anchor: 'start',
    leader: true,
  },
  {
    id: '720p-wind-decoupled',
    label: '720p 动态风 10m/s · 3 层解耦 (2×32)',
    shortLabel: '720p 动态风解耦 (2.35 ms)',
    series: '720p-decoupled',
    ms: 2.35,
    fpsText: '426 FPS',
    psnr: 41.75,
    resolution: '1280×720',
    topology: '2×32 (1,792 MACs · 3.64 KiB)',
    paramsText: '1,864 params',
    backend: '3-Tier Wind Slice + EVNCS',
    note: '448B 参数环 + 4 相位云影 + 5 相位硬件三线性 IBL（较未解耦提速 4.90×）',
    dx: 8,
    dy: 42,
    anchor: 'start',
    leader: true,
  },
  {
    id: '720p-froxel-portable',
    label: '720p Froxel 160×90×64 · 2×32 Portable',
    shortLabel: '720p Froxel Portable (407 FPS)',
    series: '720p-decoupled',
    ms: 2.46,
    fpsText: '407 FPS',
    psnr: 41.75,
    resolution: '1280×720',
    topology: '2×32 (1,792 MACs · 3.64 KiB)',
    paramsText: '1,864 params',
    backend: 'Portable Packed-FP16 (HFMA2)',
    note: '零硬件扩展依赖，Froxel 构建仅 0.65 ms，天空一致性 54.80 dB',
    dx: 16,
    dy: 20,
    anchor: 'start',
    leader: true,
  },
  {
    id: '1080p-ps-2x16',
    label: '1080p Per-Sample · 2×16 Perf',
    shortLabel: '1080p 2×16 Perf',
    series: '1080p-realtime',
    ms: 3.89,
    fpsText: '257 FPS',
    psnr: 41.08,
    resolution: '1920×1080',
    topology: '2×16 (640 MACs · 1.33 KiB)',
    paramsText: '680 params',
    backend: 'CoopVec FP16',
    note: '1080p 逐样本轻量档（244–257 FPS 实测上界）',
    dx: 10,
    dy: 15,
    anchor: 'start',
  },
  {
    id: '1080p-ps-2x32',
    label: '1080p Per-Sample · 2×32 Balanced',
    shortLabel: '1080p 2×32 (244 FPS)',
    series: '1080p-realtime',
    ms: 4.10,
    fpsText: '244 FPS',
    psnr: 41.75,
    resolution: '1920×1080',
    topology: '2×32 (1,792 MACs · 3.64 KiB)',
    paramsText: '1,864 params',
    backend: 'CoopVec FP16',
    note: '1080p 默认均衡档，落在 ≤ 4.17 ms (240+ FPS) 理想象限内',
    dx: 14,
    dy: -20,
    anchor: 'start',
    leader: true,
  },
  {
    id: '1080p-wind-decoupled',
    label: '1080p 动态风 10m/s · 3 层解耦 (2×32)',
    shortLabel: '1080p 动态风解耦 (4.12 ms)',
    series: '1080p-realtime',
    ms: 4.12,
    fpsText: '243 FPS',
    psnr: 41.75,
    resolution: '1920×1080',
    topology: '2×32 (1,792 MACs · 3.64 KiB)',
    paramsText: '1,864 params',
    backend: '3-Tier Wind Slice + EVNCS',
    note: '1080p + 10 m/s 动态风场下仍保持 ≤ 4.17 ms，并节省 124 MiB VRAM',
    dx: 14,
    dy: 18,
    anchor: 'start',
    leader: true,
  },
  {
    id: '4k-froxel-4x64',
    label: '4K Froxel 160×90×64 · 4×64 Quality',
    shortLabel: '4K Froxel 4×64 Quality (98 FPS)',
    series: '4k-froxel',
    ms: 10.20,
    fpsText: '98 FPS',
    psnr: 43.01,
    resolution: '3840×2160 (4K)',
    topology: '4×64 (13,824 MACs · 27.52 KiB)',
    paramsText: '14,088 params',
    backend: 'O(1) 0.65 ms Froxel Build',
    note: '帕累托最高精度顶点：4K 分辨率下以 0.65 ms 恒定神经构建开销跑满 4×64 模型',
    dx: -12,
    dy: -10,
    anchor: 'end',
  },
  {
    id: '720p-wind-baseline',
    label: '720p 动态风 10m/s · 未解耦全量重建基线',
    shortLabel: '720p 动态风未解耦基线 (11.51 ms)',
    series: 'baseline-uncoupled',
    ms: 11.51,
    fpsText: '87 FPS',
    psnr: 41.75,
    resolution: '1280×720',
    topology: '2×32 (每帧重算 CloudShadow + IBL)',
    paramsText: '1,864 params',
    backend: 'Software 8-Tap IBL + Sync Shadow',
    note: '被严格支配（Dominated）：720p 耗时甚至高于 4K 4×64 Froxel Quality (10.20 ms)',
    dx: -12,
    dy: 38,
    anchor: 'end',
    leader: true,
  },
];

const CAPACITY_TIERS = [
  { name: 'Performance (2×16)', short: '2×16 Perf', macs: 640, params: 680, fp16KiB: 1.33, matmuls: 3, qatDelta: '+0.0037 dB' },
  { name: 'Balanced (2×32 · 默认)', short: '2×32 Balanced', macs: 1792, params: 1864, fp16KiB: 3.64, matmuls: 3, qatDelta: '-0.0019 dB' },
  { name: 'Quality (4×64)', short: '4×64 Quality', macs: 13824, params: 14088, fp16KiB: 27.52, matmuls: 5, qatDelta: '+0.0022 dB' },
] as const;

const CAPACITY_SERIES: CapacitySeries[] = [
  {
    id: 'overall-hdr',
    label: '综合未见集 HDR (Pareto 主线)',
    color: '#f59e0b',
    isPrimaryFrontier: true,
    psnr: [41.08, 41.75, 43.01],
    note: '6 个未见独立 3D 云场 (76,800 查询) 综合 CoopVec FP16 HDR PSNR',
    endDy: 1,
  },
  {
    id: 'wispy',
    label: '薄卷碎云 (Wispy)',
    color: '#60a5fa',
    psnr: [46.96, 48.64, 50.73],
    note: '光学厚度 σ_t·H ∈ [0.2, 6] 的半透明边缘与高空碎云',
    endDy: -5,
  },
  {
    id: 'cumulus',
    label: '晴空积云 (Cumulus)',
    color: '#34d399',
    psnr: [46.85, 49.10, 49.89],
    note: '平底花椰菜顶晴空积云（2×32 相比 2×16 大幅跃升 +2.25 dB）',
    endDy: 6,
  },
  {
    id: 'stratocumulus',
    label: '层积云 (Stratocumulus)',
    color: '#38bdf8',
    psnr: [42.98, 44.69, 46.52],
    note: '蜂窝状连绵层积云层',
    endDy: 0,
  },
  {
    id: 'overcast',
    label: '厚阴天层云 (Overcast)',
    color: '#a78bfa',
    psnr: [40.72, 42.02, 44.32],
    note: '光学厚度 σ_t·H ∈ [10, 200] 的连续异质厚阴天云盖',
    endDy: -2,
  },
  {
    id: 'cb-anvil',
    label: '积雨云砧 (CB / Anvil)',
    color: '#f472b6',
    psnr: [40.40, 40.98, 41.87],
    note: '光学厚度 σ_t·H ∈ [35, 200] 的深对流积雨云塔与顶部云砧',
    endDy: 4,
  },
  {
    id: 'voxel-hero',
    label: '3D Voxel Hero 云体',
    color: '#fb923c',
    psnr: [36.19, 36.31, 37.38],
    note: '6 面全开放有限 AABB 孤立体素英雄云（全向天空边界难度最高）',
    endDy: 0,
  },
  {
    id: 'psi-env',
    label: 'Ψ 三方向环境传输',
    color: '#94a3b8',
    psnr: [30.54, 30.89, 32.48],
    note: '天顶 / 地平线 / 地面三通道无量纲传输率分项 PSNR',
    endDy: 0,
  },
  {
    id: 'phi-ms',
    label: 'Φ_MS 双头太阳多散射',
    color: '#64748b',
    psnr: [26.73, 27.71, 29.39],
    note: '直照 / 间接双头高阶太阳多散射分项对数空间 PSNR',
    endDy: 0,
  },
];

interface TooltipState {
  id: string;
  x: number;
  y: number;
  /** Approximate inline label rect so tooltip also avoids covering the active dot's label */
  labelRect?: { left: number; top: number; right: number; bottom: number };
  title: string;
  color: string;
  isPareto: boolean;
  rows: { k: string; v: string }[];
  note: string;
}

interface PlotDotCoord {
  id: string;
  x: number;
  y: number;
}

function rectPointDist(left: number, top: number, right: number, bottom: number, px: number, py: number): number {
  const dx = Math.max(left - px, 0, px - right);
  const dy = Math.max(top - py, 0, py - bottom);
  return Math.hypot(dx, dy);
}

function rectsOverlap(
  aL: number,
  aT: number,
  aR: number,
  aB: number,
  bL: number,
  bT: number,
  bR: number,
  bB: number,
): boolean {
  return aL < bR && aR > bL && aT < bB && aB > bT;
}

/**
 * Choose a floating card position that strictly keeps clear of the active dot
 * (and its local cluster neighbors) while minimizing overlap with all other dots.
 */
function solveNonOccludingTooltipPos(
  active: TooltipState,
  cardW: number,
  cardH: number,
  containerW: number,
  svgH: number,
  plotBounds: { left: number; top: number; right: number; bottom: number },
  allDots: PlotDotCoord[],
): { left: number; top: number } {
  const { x: cx, y: cy } = active;
  const GAP = 22;

  const rawCandidates: [number, number][] = [
    [cx + GAP, cy - cardH - 12], // Right-Above
    [cx + GAP, cy + 16], // Right-Below
    [cx - cardW - GAP, cy - cardH - 12], // Left-Above
    [cx - cardW - GAP, cy + 16], // Left-Below
    [cx + GAP + 4, cy - cardH / 2], // Right-Middle
    [cx - cardW - GAP - 4, cy - cardH / 2], // Left-Middle
    [cx - cardW / 2, cy - cardH - GAP], // Directly Above (using measured cardH)
    [cx - cardW / 2, cy + GAP], // Directly Below
    [plotBounds.right - cardW - 6, plotBounds.top + 6], // Top-Right Plot Corner
    [plotBounds.right - cardW - 6, plotBounds.bottom - cardH - 6], // Bottom-Right Plot Corner
    [plotBounds.left + 8, plotBounds.top + 26], // Top-Left Plot Corner
    [plotBounds.left + 8, plotBounds.bottom - cardH - 6], // Bottom-Left Plot Corner
  ];

  const minX = 6;
  const maxX = Math.max(6, containerW - cardW - 6);
  // Allow slight negative top (-44px) on compact viewports so upward placement still clears middle-row dots
  const minY = -44;
  const maxY = Math.max(4, svgH - cardH - 6);

  let bestPos = { left: minX, top: 8 };
  let bestScore = Infinity;

  for (const [rx, ry] of rawCandidates) {
    const left = Math.min(Math.max(minX, rx), maxX);
    const top = Math.min(Math.max(minY, ry), maxY);
    const right = left + cardW;
    const bottom = top + cardH;

    let score = 0;

    // 1. Hard keep-out radius (20 px) around the hovered/selected dot itself
    const activeDist = rectPointDist(left, top, right, bottom, cx, cy);
    if (activeDist < 20) {
      score += 1_000_000 * (21 - activeDist);
    }

    // 2. Avoid occluding other dots — especially tight cluster neighbors within 60 px
    for (const d of allDots) {
      if (d.id === active.id) continue;
      const dist = rectPointDist(left, top, right, bottom, d.x, d.y);
      if (dist < 13) {
        const isClusterNeighbor = Math.hypot(d.x - cx, d.y - cy) < 64;
        score += isClusterNeighbor ? 60_000 : 2_800;
      }
    }

    // 3. Avoid covering the active dot's own inline SVG text label
    if (active.labelRect) {
      const lr = active.labelRect;
      if (rectsOverlap(left, top, right, bottom, lr.left, lr.top, lr.right, lr.bottom)) {
        score += 4_500;
      }
    }

    // 4. Prefer staying within the SVG vertical box when zero-occlusion is achievable inside it
    if (top < 4) {
      score += 600 + (4 - top) * 8;
    }

    // 5. Gentle proximity tie-breaker so the card appears naturally near the inspected point
    const centerDist = Math.hypot(left + cardW / 2 - cx, top + cardH / 2 - cy);
    score += centerDist * 0.45;

    if (score < bestScore) {
      bestScore = score;
      bestPos = { left, top };
    }
  }

  return bestPos;
}

/**
 * AAII-inspired Interactive Pareto Frontier Chart for Metallic EVNCS.
 * Features logarithmic cost X-axis, shaded "Most attractive quadrant",
 * dotted Pareto frontier envelope, click-to-highlight series legend, and 2 perspective tabs.
 */
export default function ParetoFrontierChart() {
  const containerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<ViewMode>('runtime');
  const [activeSeries, setActiveSeries] = useState<string | null>(null);
  const [width, setWidth] = useState(720);
  const [hoveredTooltip, setHoveredTooltip] = useState<TooltipState | null>(null);
  const [pinnedTooltip, setPinnedTooltip] = useState<TooltipState | null>(null);
  const [cardSize, setCardSize] = useState<{ w: number; h: number }>({ w: 260, h: 176 });

  const activeTooltip = hoveredTooltip ?? pinnedTooltip;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      setWidth(Math.max(340, Math.floor(entry.contentRect.width)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = tooltipRef.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (w > 0 && h > 0 && (Math.abs(w - cardSize.w) > 1 || Math.abs(h - cardSize.h) > 1)) {
      setCardSize({ w, h });
    }
  }, [activeTooltip, cardSize.w, cardSize.h]);

  const switchMode = (next: ViewMode) => {
    setMode(next);
    setActiveSeries(null);
    setHoveredTooltip(null);
    setPinnedTooltip(null);
  };

  const toggleSeries = (id: string) => {
    setActiveSeries((prev) => (prev === id ? null : id));
  };

  const handlePointClick = (next: TooltipState) => {
    setPinnedTooltip((prev) => (prev?.id === next.id ? null : next));
  };

  // Compute true mathematical Pareto frontier for runtime scatter (min ms, max psnr)
  const runtimeFrontier = useMemo(() => {
    const sorted = [...RUNTIME_POINTS].sort((a, b) => a.ms - b.ms || b.psnr - a.psnr);
    const frontier: RuntimePoint[] = [];
    let bestPsnr = -Infinity;
    for (const pt of sorted) {
      if (pt.psnr > bestPsnr + 1e-6) {
        frontier.push(pt);
        bestPsnr = pt.psnr;
      }
    }
    return frontier;
  }, []);

  const runtimeFrontierIds = useMemo(() => new Set(runtimeFrontier.map((p) => p.id)), [runtimeFrontier]);

  const compact = width < 560;
  const svgHeight = mode === 'runtime' ? (compact ? 370 : 400) : compact ? 400 : 430;
  const margin =
    mode === 'runtime'
      ? { top: 22, right: 24, bottom: 52, left: 54 }
      : { top: 22, right: compact ? 28 : 156, bottom: 52, left: 54 };
  const plotW = Math.max(200, width - margin.left - margin.right);
  const plotH = Math.max(180, svgHeight - margin.top - margin.bottom);

  // --- Scales for Mode 1: Runtime (Log10 ms -> Linear PSNR) ---
  const rtMinX = 1.9;
  const rtMaxX = 14.5;
  const rtMinY = 40.6;
  const rtMaxY = 43.45;
  const rtSweetMaxX = 4.17;
  const rtSweetMinY = 41.5;

  const scaleRtX = (ms: number) =>
    round2(margin.left + ((Math.log10(ms) - Math.log10(rtMinX)) / (Math.log10(rtMaxX) - Math.log10(rtMinX))) * plotW);
  const scaleRtY = (psnr: number) =>
    round2(margin.top + (1 - (psnr - rtMinY) / (rtMaxY - rtMinY)) * plotH);

  // --- Scales for Mode 2: Capacity (Log10 MACs -> Linear PSNR) ---
  const capMinX = 480;
  const capMaxX = 18500;
  const capMinY = 25.0;
  const capMaxY = 52.5;
  const capSweetMaxX = 2500;
  const capSweetMinY = 41.0;

  const scaleCapX = (macs: number) =>
    round2(margin.left + ((Math.log10(macs) - Math.log10(capMinX)) / (Math.log10(capMaxX) - Math.log10(capMinX))) * plotW);
  const scaleCapY = (psnr: number) =>
    round2(margin.top + (1 - (psnr - capMinY) / (capMaxY - capMinY)) * plotH);

  const seriesColorMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of RUNTIME_SERIES) m.set(s.id, s.color);
    for (const s of CAPACITY_SERIES) m.set(s.id, s.color);
    return m;
  }, []);

  const allDots = useMemo<PlotDotCoord[]>(() => {
    if (mode === 'runtime') {
      return RUNTIME_POINTS.map((pt) => ({
        id: pt.id,
        x: scaleRtX(pt.ms),
        y: scaleRtY(pt.psnr),
      }));
    }
    const coords: PlotDotCoord[] = [];
    for (const s of CAPACITY_SERIES) {
      if (activeSeries !== null && activeSeries !== s.id) continue;
      CAPACITY_TIERS.forEach((tier, idx) => {
        coords.push({
          id: `${s.id}-${idx}`,
          x: scaleCapX(tier.macs),
          y: scaleCapY(s.psnr[idx]),
        });
      });
    }
    return coords;
  }, [mode, activeSeries, plotW, plotH, margin.left, margin.top]);

  const tooltipPos = useMemo(() => {
    if (!activeTooltip) return null;
    return solveNonOccludingTooltipPos(
      activeTooltip,
      cardSize.w,
      cardSize.h,
      width,
      svgHeight,
      {
        left: margin.left,
        top: margin.top,
        right: margin.left + plotW,
        bottom: margin.top + plotH,
      },
      allDots,
    );
  }, [activeTooltip, cardSize.w, cardSize.h, width, svgHeight, margin.left, margin.top, plotW, plotH, allDots]);

  const runtimeParetoPath = useMemo(() => {
    if (runtimeFrontier.length === 0) return '';
    const first = runtimeFrontier[0];
    const startX = margin.left;
    const startY = scaleRtY(first.psnr - 0.12);
    const pts = [`M ${startX.toFixed(1)} ${startY.toFixed(1)}`];
    for (const pt of runtimeFrontier) {
      pts.push(`L ${scaleRtX(pt.ms).toFixed(1)} ${scaleRtY(pt.psnr).toFixed(1)}`);
    }
    return pts.join(' ');
  }, [runtimeFrontier, plotW, plotH, margin.left, margin.top]);

  const capacityParetoPath = useMemo(() => {
    const primary = CAPACITY_SERIES[0];
    const startX = margin.left;
    const startY = scaleCapY(primary.psnr[0] - 0.35);
    const pts = [`M ${startX.toFixed(1)} ${startY.toFixed(1)}`];
    CAPACITY_TIERS.forEach((tier, idx) => {
      pts.push(`L ${scaleCapX(tier.macs).toFixed(1)} ${scaleCapY(primary.psnr[idx]).toFixed(1)}`);
    });
    return pts.join(' ');
  }, [plotW, plotH, margin.left, margin.top]);

  const legendItems = mode === 'runtime' ? RUNTIME_SERIES : CAPACITY_SERIES;

  return (
    <figure className="not-prose my-8 rounded-[10px] border border-line bg-card/60 p-4 sm:p-5">
      {/* Title + Perspective Switcher */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <figcaption className="font-medium text-ink">
            {mode === 'runtime'
              ? 'EVNCS 神经渲染帕累托前沿：实机整帧耗时 vs 未见集保真度'
              : 'EVNCS 神经容量帕累托前沿：单次推理算力 vs 各云型未见集 PSNR'}
          </figcaption>
          <p className="mt-0.5 text-xs text-muted">
            {mode === 'runtime'
              ? '横轴对数刻度（越左越快） · 纵轴 6 个未见 3D 云场综合 HDR PSNR（越高越准）'
              : '横轴对数刻度（640 → 1,792 → 13,824 MACs / Eval） · 纵轴各云型与分通道 CoopVec FP16 PSNR'}
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-md bg-bg/70 p-1 text-xs" role="tablist" aria-label="Pareto view mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'runtime'}
            onClick={() => switchMode('runtime')}
            className={`rounded px-2.5 py-1 transition-colors ${
              mode === 'runtime' ? 'bg-accent/20 font-medium text-accent' : 'text-muted hover:text-ink'
            }`}
          >
            实机帧时前沿 (ms)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'capacity'}
            onClick={() => switchMode('capacity')}
            className={`rounded px-2.5 py-1 transition-colors ${
              mode === 'capacity' ? 'bg-accent/20 font-medium text-accent' : 'text-muted hover:text-ink'
            }`}
          >
            算力与云型前沿 (MACs)
          </button>
        </div>
      </div>

      {/* AAII-style Top Annotation Key + Click-to-Highlight Series Bar */}
      <div className="mb-3 space-y-2 border-b border-line/70 pb-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-4 rounded-[3px] border border-emerald-400/35 bg-emerald-400/15" />
            <span>
              Most attractive quadrant（{mode === 'runtime' ? '≤ 4.17 ms / ≥ 240 FPS 且 ≥ 41.5 dB' : '≤ 2,500 MACs 且 ≥ 41.0 dB'}）
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <svg width="22" height="8" className="overflow-visible" aria-hidden="true">
              <line
                x1="1"
                y1="4"
                x2="21"
                y2="4"
                stroke="#e6ebf2"
                strokeWidth="2.2"
                strokeDasharray="1 4.5"
                strokeLinecap="round"
              />
            </svg>
            <span>Pareto line（非支配帕累托前沿）</span>
          </span>
          {(activeSeries || pinnedTooltip) && (
            <button
              type="button"
              onClick={() => {
                setActiveSeries(null);
                setPinnedTooltip(null);
              }}
              className="ml-auto rounded bg-white/8 px-2 py-0.5 text-[11px] text-ink hover:bg-white/14"
            >
              重置选中
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="rounded bg-bg/80 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-faint uppercase">
            Click to highlight
          </span>
          {legendItems.map((item) => {
            const dimmed = activeSeries !== null && activeSeries !== item.id;
            const selected = activeSeries === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleSeries(item.id)}
                aria-pressed={selected}
                className={`inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 transition-opacity ${
                  selected ? 'bg-white/10 text-ink ring-1 ring-white/25' : 'text-muted hover:text-ink'
                } ${dimmed ? 'opacity-35' : 'opacity-100'}`}
              >
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Responsive SVG Canvas */}
      <div ref={containerRef} className="relative w-full select-none">
        <svg
          width={width}
          height={svgHeight}
          viewBox={`0 0 ${width} ${svgHeight}`}
          className="block overflow-visible font-sans"
          onMouseLeave={() => setHoveredTooltip(null)}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setPinnedTooltip(null);
            }
          }}
        >
          {mode === 'runtime' ? (
            <>
              {/* Shaded Quadrants (AAII signature layout) */}
              {(() => {
                const sweetX = scaleRtX(rtSweetMaxX);
                const sweetY = scaleRtY(rtSweetMinY);
                return (
                  <g onClick={() => setPinnedTooltip(null)}>
                    <rect
                      x={margin.left}
                      y={margin.top}
                      width={Math.max(0, sweetX - margin.left)}
                      height={Math.max(0, sweetY - margin.top)}
                      fill="rgba(52, 211, 153, 0.095)"
                      stroke="rgba(52, 211, 153, 0.22)"
                      strokeDasharray="3 3"
                    />
                    <rect
                      x={sweetX}
                      y={sweetY}
                      width={Math.max(0, margin.left + plotW - sweetX)}
                      height={Math.max(0, margin.top + plotH - sweetY)}
                      fill="rgba(10, 12, 16, 0.36)"
                    />
                    <text
                      x={margin.left + 8}
                      y={margin.top + 16}
                      fill="#6ee7b7"
                      fillOpacity={0.78}
                      fontSize={10.5}
                      fontWeight={500}
                    >
                      理想甜点象限 (≥ 240 FPS · ≥ 41.5 dB)
                    </text>
                  </g>
                );
              })()}

              {/* Horizontal Y Gridlines & Ticks */}
              {[40.8, 41.2, 41.6, 42.0, 42.4, 42.8, 43.2].map((yv) => {
                const y = scaleRtY(yv);
                return (
                  <g key={yv} className="pointer-events-none">
                    <line
                      x1={margin.left}
                      y1={y}
                      x2={margin.left + plotW}
                      y2={y}
                      stroke="rgba(160, 175, 200, 0.13)"
                      strokeWidth={1}
                    />
                    <text x={margin.left - 8} y={y + 4} textAnchor="end" fill="#9aa6b8" fontSize={11}>
                      {yv.toFixed(1)}
                    </text>
                  </g>
                );
              })}

              {/* Logarithmic X Ticks */}
              {[2, 2.5, 3, 4, 5, 6, 8, 10, 12, 14].map((xv) => {
                const x = scaleRtX(xv);
                return (
                  <g key={xv} className="pointer-events-none">
                    <line
                      x1={x}
                      y1={margin.top}
                      x2={x}
                      y2={margin.top + plotH}
                      stroke="rgba(160, 175, 200, 0.08)"
                      strokeWidth={1}
                    />
                    <line
                      x1={x}
                      y1={margin.top + plotH}
                      x2={x}
                      y2={margin.top + plotH + 5}
                      stroke="#6b7686"
                      strokeWidth={1}
                    />
                    <text x={x} y={margin.top + plotH + 18} textAnchor="middle" fill="#9aa6b8" fontSize={11}>
                      {xv} ms
                    </text>
                  </g>
                );
              })}

              {/* Axes Baseline + Watermark */}
              <g className="pointer-events-none">
                <line
                  x1={margin.left}
                  y1={margin.top + plotH}
                  x2={margin.left + plotW}
                  y2={margin.top + plotH}
                  stroke="#6b7686"
                  strokeWidth={1}
                />
                <line
                  x1={margin.left}
                  y1={margin.top}
                  x2={margin.left}
                  y2={margin.top + plotH}
                  stroke="#6b7686"
                  strokeWidth={1}
                />
                <text
                  x={margin.left + plotW - 6}
                  y={margin.top + 16}
                  textAnchor="end"
                  fill="#9aa6b8"
                  fillOpacity={0.55}
                  fontSize={11}
                  fontWeight={600}
                >
                  Metallic EVNCS · RTX 5060
                </text>
                <text
                  x={margin.left + plotW / 2}
                  y={svgHeight - 8}
                  textAnchor="middle"
                  fill="#c9d2de"
                  fontSize={12}
                  fontWeight={500}
                >
                  整帧 GPU 耗时（毫秒，对数刻度 · 越左越快）
                </text>
                <text
                  transform={`translate(15, ${margin.top + plotH / 2}) rotate(-90)`}
                  textAnchor="middle"
                  fill="#c9d2de"
                  fontSize={12}
                  fontWeight={500}
                >
                  未见集综合 HDR PSNR (dB)
                </text>

                {/* Dotted Pareto Frontier Envelope */}
                <path
                  d={runtimeParetoPath}
                  fill="none"
                  stroke="#e6ebf2"
                  strokeOpacity={0.88}
                  strokeWidth={2.4}
                  strokeDasharray="1 5.5"
                  strokeLinecap="round"
                />
              </g>

              {/* Subtle dashed tether from active dot to non-occluding floating tooltip */}
              {activeTooltip && tooltipPos && (
                <line
                  x1={activeTooltip.x}
                  y1={activeTooltip.y}
                  x2={Math.min(Math.max(tooltipPos.left + 16, activeTooltip.x), tooltipPos.left + cardSize.w - 16)}
                  y2={
                    tooltipPos.top + cardSize.h < activeTooltip.y
                      ? tooltipPos.top + cardSize.h
                      : tooltipPos.top > activeTooltip.y
                        ? tooltipPos.top
                        : activeTooltip.y
                  }
                  stroke={activeTooltip.color}
                  strokeOpacity={0.45}
                  strokeWidth={1.1}
                  strokeDasharray="3 3"
                  className="pointer-events-none"
                />
              )}

              {/* Leader Lines & Scatter Points */}
              {RUNTIME_POINTS.map((pt) => {
                const cx = scaleRtX(pt.ms);
                const cy = scaleRtY(pt.psnr);
                const color = seriesColorMap.get(pt.series) ?? '#8fb4e6';
                const isFrontier = runtimeFrontierIds.has(pt.id);
                const isDimmed = activeSeries !== null && activeSeries !== pt.series;
                const isActive = activeTooltip?.id === pt.id;
                const labelX = cx + pt.dx;
                const labelY = cy + pt.dy;
                const estLabelW = pt.shortLabel.length * 6.8;
                const labelRect =
                  pt.anchor === 'end'
                    ? { left: labelX - estLabelW, top: labelY - 12, right: labelX, bottom: labelY + 4 }
                    : { left: labelX, top: labelY - 12, right: labelX + estLabelW, bottom: labelY + 4 };

                const statePayload: TooltipState = {
                  id: pt.id,
                  x: cx,
                  y: cy,
                  labelRect,
                  title: pt.label,
                  color,
                  isPareto: isFrontier,
                  rows: [
                    { k: '整帧耗时 / 帧率', v: `${pt.ms.toFixed(2)} ms (${pt.fpsText})` },
                    { k: '未见集 HDR PSNR', v: `${pt.psnr.toFixed(2)} dB` },
                    { k: '分辨率 · 拓扑', v: `${pt.resolution} · ${pt.topology.split(' ')[0]}` },
                    { k: '执行路径', v: pt.backend },
                  ],
                  note: pt.note,
                };

                return (
                  <g
                    key={pt.id}
                    style={{ opacity: isDimmed ? 0.18 : 1, transition: 'opacity 160ms ease' }}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredTooltip(statePayload)}
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePointClick(statePayload);
                    }}
                  >
                    {pt.leader && !compact && (
                      <line
                        x1={cx}
                        y1={cy}
                        x2={labelX + (pt.anchor === 'end' ? 4 : -4)}
                        y2={labelY - 3}
                        stroke={color}
                        strokeOpacity={isActive ? 0.85 : 0.45}
                        strokeWidth={isActive ? 1.4 : 1}
                        className="pointer-events-none"
                      />
                    )}
                    {isFrontier && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={9.5}
                        fill="none"
                        stroke={color}
                        strokeOpacity={0.35}
                        strokeWidth={1.5}
                        className="pointer-events-none"
                      />
                    )}
                    {isActive && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={10.5}
                        fill="none"
                        stroke="#f8fafc"
                        strokeOpacity={0.95}
                        strokeWidth={1.8}
                        className="pointer-events-none"
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isActive ? 6.6 : isFrontier ? 6 : 5.2}
                      fill={color}
                      stroke={isActive ? '#ffffff' : '#0f1115'}
                      strokeWidth={1.6}
                    />
                    {(!compact || isFrontier || pt.id === '720p-wind-baseline' || pt.id === '1080p-wind-decoupled') && (
                      <text
                        x={labelX}
                        y={labelY}
                        textAnchor={pt.anchor ?? 'start'}
                        fill={isActive ? '#ffffff' : isFrontier ? '#f1f5f9' : '#cbd5e1'}
                        fontSize={11}
                        fontWeight={isActive || isFrontier ? 600 : 400}
                      >
                        {pt.shortLabel}
                      </text>
                    )}
                  </g>
                );
              })}
            </>
          ) : (
            <>
              {/* Mode 2: Neural Capacity & Per-Archetype Scaling */}
              {(() => {
                const sweetX = scaleCapX(capSweetMaxX);
                const sweetY = scaleCapY(capSweetMinY);
                return (
                  <g onClick={() => setPinnedTooltip(null)}>
                    <rect
                      x={margin.left}
                      y={margin.top}
                      width={Math.max(0, sweetX - margin.left)}
                      height={Math.max(0, sweetY - margin.top)}
                      fill="rgba(52, 211, 153, 0.095)"
                      stroke="rgba(52, 211, 153, 0.22)"
                      strokeDasharray="3 3"
                    />
                    <rect
                      x={sweetX}
                      y={sweetY}
                      width={Math.max(0, margin.left + plotW - sweetX)}
                      height={Math.max(0, margin.top + plotH - sweetY)}
                      fill="rgba(10, 12, 16, 0.36)"
                    />
                    <text
                      x={margin.left + 8}
                      y={margin.top + 16}
                      fill="#6ee7b7"
                      fillOpacity={0.78}
                      fontSize={10.5}
                      fontWeight={500}
                    >
                      甜点象限 (≤ 2.5k MACs · &lt; 4 KiB)
                    </text>
                  </g>
                );
              })()}

              {/* Y Gridlines */}
              {[25, 30, 35, 40, 45, 50].map((yv) => {
                const y = scaleCapY(yv);
                return (
                  <g key={yv} className="pointer-events-none">
                    <line
                      x1={margin.left}
                      y1={y}
                      x2={margin.left + plotW}
                      y2={y}
                      stroke="rgba(160, 175, 200, 0.13)"
                      strokeWidth={1}
                    />
                    <text x={margin.left - 8} y={y + 4} textAnchor="end" fill="#9aa6b8" fontSize={11}>
                      {yv}
                    </text>
                  </g>
                );
              })}

              {/* Log X Ticks */}
              {[
                { v: 640, t: '640 (2×16)' },
                { v: 1000, t: '1k' },
                { v: 1792, t: '1.8k (2×32)' },
                { v: 3500, t: '3.5k' },
                { v: 7000, t: '7k' },
                { v: 13824, t: '13.8k (4×64)' },
              ].map(({ v, t }) => {
                const x = scaleCapX(v);
                const isTier = v === 640 || v === 1792 || v === 13824;
                return (
                  <g key={v} className="pointer-events-none">
                    <line
                      x1={x}
                      y1={margin.top}
                      x2={x}
                      y2={margin.top + plotH}
                      stroke={isTier ? 'rgba(160, 175, 200, 0.18)' : 'rgba(160, 175, 200, 0.07)'}
                      strokeDasharray={isTier ? '3 3' : undefined}
                      strokeWidth={1}
                    />
                    <line
                      x1={x}
                      y1={margin.top + plotH}
                      x2={x}
                      y2={margin.top + plotH + 5}
                      stroke="#6b7686"
                      strokeWidth={1}
                    />
                    <text
                      x={x}
                      y={margin.top + plotH + 18}
                      textAnchor="middle"
                      fill={isTier ? '#e6ebf2' : '#9aa6b8'}
                      fontSize={10.5}
                      fontWeight={isTier ? 600 : 400}
                    >
                      {compact && isTier ? t.split(' ')[0] : t}
                    </text>
                  </g>
                );
              })}

              {/* Axes Baseline & Titles */}
              <g className="pointer-events-none">
                <line
                  x1={margin.left}
                  y1={margin.top + plotH}
                  x2={margin.left + plotW}
                  y2={margin.top + plotH}
                  stroke="#6b7686"
                  strokeWidth={1}
                />
                <line
                  x1={margin.left}
                  y1={margin.top}
                  x2={margin.left}
                  y2={margin.top + plotH}
                  stroke="#6b7686"
                  strokeWidth={1}
                />
                <text
                  x={margin.left + plotW / 2}
                  y={svgHeight - 8}
                  textAnchor="middle"
                  fill="#c9d2de"
                  fontSize={12}
                  fontWeight={500}
                >
                  单次 MLP 推理算力（MACs / Eval，对数刻度 · 15 轮 QAT CoopVec FP16）
                </text>
                <text
                  transform={`translate(15, ${margin.top + plotH / 2}) rotate(-90)`}
                  textAnchor="middle"
                  fill="#c9d2de"
                  fontSize={12}
                  fontWeight={500}
                >
                  未见 3D 云体 PSNR (dB)
                </text>
              </g>

              {/* Subtle dashed tether from active dot to non-occluding floating tooltip */}
              {activeTooltip && tooltipPos && (
                <line
                  x1={activeTooltip.x}
                  y1={activeTooltip.y}
                  x2={Math.min(Math.max(tooltipPos.left + 16, activeTooltip.x), tooltipPos.left + cardSize.w - 16)}
                  y2={
                    tooltipPos.top + cardSize.h < activeTooltip.y
                      ? tooltipPos.top + cardSize.h
                      : tooltipPos.top > activeTooltip.y
                        ? tooltipPos.top
                        : activeTooltip.y
                  }
                  stroke={activeTooltip.color}
                  strokeOpacity={0.45}
                  strokeWidth={1.1}
                  strokeDasharray="3 3"
                  className="pointer-events-none"
                />
              )}

              {/* Series Trajectories */}
              {CAPACITY_SERIES.map((s) => {
                const isDimmed = activeSeries !== null && activeSeries !== s.id;
                const isHighlighted = activeSeries === s.id;
                const pts = CAPACITY_TIERS.map((tier, idx) => ({
                  id: `${s.id}-${idx}`,
                  x: scaleCapX(tier.macs),
                  y: scaleCapY(s.psnr[idx]),
                  val: s.psnr[idx],
                  tier,
                }));
                const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

                return (
                  <g key={s.id} style={{ opacity: isDimmed ? 0.14 : 1, transition: 'opacity 160ms ease' }}>
                    {!s.isPrimaryFrontier && (
                      <path
                        d={pathD}
                        fill="none"
                        stroke={s.color}
                        strokeOpacity={isHighlighted ? 0.9 : 0.45}
                        strokeWidth={isHighlighted ? 2.2 : 1.4}
                        className="pointer-events-none"
                      />
                    )}
                    {s.isPrimaryFrontier && (
                      <path
                        d={capacityParetoPath}
                        fill="none"
                        stroke="#e6ebf2"
                        strokeOpacity={0.92}
                        strokeWidth={2.5}
                        strokeDasharray="1 5.5"
                        strokeLinecap="round"
                        className="pointer-events-none"
                      />
                    )}

                    {pts.map((p, idx) => {
                      const isActive = activeTooltip?.id === p.id;
                      const statePayload: TooltipState = {
                        id: p.id,
                        x: p.x,
                        y: p.y,
                        title: `${s.label.split(' (')[0]} · ${p.tier.short}`,
                        color: s.color,
                        isPareto: Boolean(s.isPrimaryFrontier),
                        rows: [
                          { k: '未见集 PSNR (FP16)', v: `${p.val.toFixed(2)} dB` },
                          { k: '单次推理算力', v: `${p.tier.macs.toLocaleString()} MACs (${p.tier.matmuls} MatMuls)` },
                          { k: '参数量 / FP16 体积', v: `${p.tier.params.toLocaleString()} (${p.tier.fp16KiB} KiB)` },
                          { k: 'FP16 vs FP32 偏差', v: p.tier.qatDelta },
                        ],
                        note: s.note,
                      };

                      return (
                        <g
                          key={p.id}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredTooltip(statePayload)}
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePointClick(statePayload);
                          }}
                        >
                          <circle cx={p.x} cy={p.y} r={9} fill="transparent" />
                          {s.isPrimaryFrontier && (
                            <circle
                              cx={p.x}
                              cy={p.y}
                              r={8.5}
                              fill="none"
                              stroke={s.color}
                              strokeOpacity={0.35}
                              strokeWidth={1.4}
                              className="pointer-events-none"
                            />
                          )}
                          {isActive && (
                            <circle
                              cx={p.x}
                              cy={p.y}
                              r={9.5}
                              fill="none"
                              stroke="#f8fafc"
                              strokeOpacity={0.95}
                              strokeWidth={1.8}
                              className="pointer-events-none"
                            />
                          )}
                          <circle
                            cx={p.x}
                            cy={p.y}
                            r={isActive ? 6.2 : s.isPrimaryFrontier || isHighlighted ? 5.6 : 4.2}
                            fill={s.color}
                            stroke={isActive ? '#ffffff' : '#0f1115'}
                            strokeWidth={1.4}
                          />
                          {(isHighlighted || (s.isPrimaryFrontier && idx < 2)) && (
                            <text
                              x={p.x}
                              y={p.y - 10}
                              textAnchor="middle"
                              fill="#f8fafc"
                              fontSize={10.5}
                              fontWeight={600}
                              className="pointer-events-none"
                            >
                              {p.val.toFixed(2)} dB
                            </text>
                          )}
                        </g>
                      );
                    })}

                    {/* Right-hand Direct Series Label */}
                    {!compact && (
                      <text
                        x={pts[2].x + 10}
                        y={pts[2].y + 3 + (s.endDy ?? 0)}
                        textAnchor="start"
                        fill={s.isPrimaryFrontier ? '#fef08a' : '#cbd5e1'}
                        fontSize={10.5}
                        fontWeight={s.isPrimaryFrontier || isHighlighted ? 600 : 400}
                        className="cursor-pointer"
                        onClick={() => toggleSeries(s.id)}
                      >
                        {s.label.split(' (')[0]} ({pts[2].val.toFixed(1)} dB)
                      </text>
                    )}
                  </g>
                );
              })}
            </>
          )}
        </svg>

        {/* Non-Occluding Floating Tooltip Card */}
        {activeTooltip && tooltipPos && (
          <div
            ref={tooltipRef}
            className="pointer-events-none absolute z-20 w-64 rounded-lg border border-white/15 bg-[#141923]/95 px-3 py-2.5 text-xs shadow-xl backdrop-blur-sm transition-[left,top] duration-100 ease-out"
            style={{
              left: tooltipPos.left,
              top: tooltipPos.top,
            }}
          >
            <div className="mb-1 flex items-center gap-2">
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: activeTooltip.color }}
              />
              <span className="truncate font-semibold text-ink">{activeTooltip.title}</span>
            </div>
            {activeTooltip.isPareto && (
              <div className="mb-1 inline-block rounded bg-emerald-400/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                ● Pareto Frontier 非支配前沿配置
              </div>
            )}
            <dl className="space-y-0.5 border-t border-white/10 pt-1">
              {activeTooltip.rows.map((r) => (
                <div key={r.k} className="flex justify-between gap-2">
                  <dt className="text-muted">{r.k}</dt>
                  <dd className="font-mono text-ink">{r.v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-1 border-t border-white/10 pt-1 text-[11px] leading-snug text-muted">
              {activeTooltip.note}
            </p>
          </div>
        )}
      </div>

      <p className="mt-2 text-xs text-faint">
        数据来源：Metallic RTX 5060 实机基准测试与 6 个未见独立 3D 云体（76,800 查询，768-Bounce 无偏 MC 真值）验证集 · 悬停或点击散点查看详情（再次点击取消固定）
      </p>
    </figure>
  );
}

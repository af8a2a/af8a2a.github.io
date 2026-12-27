import { useEffect, useRef, useState } from 'react';
import * as Plot from '@observablehq/plot';

export interface Gf2MeshDatum {
  id: string;
  label: string;
  category: 'focal' | 'outfit' | 'card';
  tris: number;
  verts: number;
  edgeMm: number;
  nDotG: number;
  negNormalPct: number;
  bones: number;
  maxInf: number;
  outlineLevels: number;
  texSpec: string;
  cullAndPass: string;
  uv1: boolean;
}

const MESH_DATA: readonly Gf2MeshDatum[] = [
  {
    id: 'cloth1',
    label: 'Cloth1 · 上装胸甲/白袖/裙主体',
    category: 'outfit',
    tris: 20386,
    verts: 15561,
    edgeMm: 8.3,
    nDotG: 0.99,
    negNormalPct: 0.3,
    bones: 49,
    maxInf: 4,
    outlineLevels: 3,
    texSpec: '2048² BC7 (DA + N + RMO)',
    cullAndPass: '2× NoCull + 1× Back (Opaque)',
    uv1: false,
  },
  {
    id: 'cloth2',
    label: 'Cloth2 · 过膝黑皮靴/高跟/护腕',
    category: 'outfit',
    tris: 18696,
    verts: 12491,
    edgeMm: 9.3,
    nDotG: 0.99,
    negNormalPct: 0.1,
    bones: 68,
    maxInf: 4,
    outlineLevels: 3,
    texSpec: '2048² BC7 (DA + N + RMO)',
    cullAndPass: '3× Back + 1× NoCull (Aniso GGX)',
    uv1: false,
  },
  {
    id: 'body',
    label: 'Body · 素体皮肤与手指甲',
    category: 'outfit',
    tris: 15694,
    verts: 9154,
    edgeMm: 7.4,
    nDotG: 1.0,
    negNormalPct: 0.6,
    bones: 94,
    maxInf: 4,
    outlineLevels: 5,
    texSpec: '1024² Body + 256² Nails',
    cullAndPass: '2× Back (Skin + Nails 禁描边)',
    uv1: false,
  },
  {
    id: 'hair',
    label: 'Hair · 前刘海(46束) + 后发(107束)',
    category: 'focal',
    tris: 13829,
    verts: 10191,
    edgeMm: 14.7,
    nDotG: 0.76,
    negNormalPct: 24.6,
    bones: 51,
    maxInf: 4,
    outlineLevels: 32,
    texSpec: '2048² BC1 + 1024² Spc (UV1)',
    cullAndPass: 'Bangs Back + Main NoCull + Stencil',
    uv1: true,
  },
  {
    id: 'cloth3',
    label: 'Cloth3 · 大披风与浅灰内衬',
    category: 'outfit',
    tris: 12706,
    verts: 8063,
    edgeMm: 17.8,
    nDotG: 0.99,
    negNormalPct: 0.1,
    bones: 55,
    maxInf: 4,
    outlineLevels: 3,
    texSpec: '2048² BC7 (DA + N + RMO)',
    cullAndPass: '1× Back + 1× NoCull (Opaque)',
    uv1: false,
  },
  {
    id: 'cloth5',
    label: 'Cloth5 · 金色立体螺旋编绳(232股)',
    category: 'focal',
    tris: 12402,
    verts: 8966,
    edgeMm: 3.5,
    nDotG: 0.97,
    negNormalPct: 0.0,
    bones: 9,
    maxInf: 3,
    outlineLevels: 1,
    texSpec: '256² 高频平铺 Tile (D + N + RMO)',
    cullAndPass: '1× Back (Opaque · 真实微几何)',
    uv1: false,
  },
  {
    id: 'cloth4',
    label: 'Cloth4 · 放射状毛领片(518 Cards)',
    category: 'card',
    tris: 10608,
    verts: 9718,
    edgeMm: 18.4,
    nDotG: 0.98,
    negNormalPct: 0.5,
    bones: 6,
    maxInf: 2,
    outlineLevels: 1,
    texSpec: '2048² BC7 (Alpha Feather)',
    cullAndPass: '2-Pass Back→Front Transparent',
    uv1: false,
  },
  {
    id: 'weapon',
    label: 'Weapon · Kar98k 步枪木托与枪机',
    category: 'outfit',
    tris: 4993,
    verts: 4959,
    edgeMm: 5.4,
    nDotG: 1.0,
    negNormalPct: 0.0,
    bones: 5,
    maxInf: 1,
    outlineLevels: 1,
    texSpec: '1024² (BC1 D + BC7 N/RMO)',
    cullAndPass: '1× NoCull (烤蓝虹彩 Ramp 3778)',
    uv1: false,
  },
  {
    id: 'face',
    label: 'Face · 脸部 + 5层毫米堆叠五官',
    category: 'focal',
    tris: 4188,
    verts: 2664,
    edgeMm: 4.0,
    nDotG: 0.94,
    negNormalPct: 11.6,
    bones: 3,
    maxInf: 1,
    outlineLevels: 32,
    texSpec: '1024² Face/SDF(UV1) + 512² Eye',
    cullAndPass: '5 SubMeshes (SDF + Add + Mul + Eye)',
    uv1: true,
  },
  {
    id: 'cloth2_hat',
    label: 'Cloth2_Hat · 军帽与漆皮帽檐',
    category: 'outfit',
    tris: 2638,
    verts: 1901,
    edgeMm: 12.9,
    nDotG: 0.99,
    negNormalPct: 0.6,
    bones: 1,
    maxInf: 1,
    outlineLevels: 3,
    texSpec: '共享 Cloth2 2048² 图集',
    cullAndPass: '1× Back (单骨刚性挂载)',
    uv1: false,
  },
  {
    id: 'cloth8',
    label: 'Cloth8 · 白丝蕾丝口与衬裙薄纱',
    category: 'card',
    tris: 1428,
    verts: 904,
    edgeMm: 21.6,
    nDotG: 1.0,
    negNormalPct: 0.0,
    bones: 33,
    maxInf: 4,
    outlineLevels: 1,
    texSpec: '1024² BC7 + 无缝平铺 UV1',
    cullAndPass: '2-Pass Back→Front (丝袜 Fresnel)',
    uv1: true,
  },
  {
    id: 'lace_emblems',
    label: 'Cloth6/9/10/11 · 蕾丝窄带与刺绣帽徽',
    category: 'card',
    tris: 904,
    verts: 674,
    edgeMm: 18.2,
    nDotG: 1.0,
    negNormalPct: 0.0,
    bones: 26,
    maxInf: 4,
    outlineLevels: 1,
    texSpec: '512²~1024² 高频条带平铺',
    cullAndPass: 'AlphaClip 镂空 + 2-Pass 蕾丝条',
    uv1: false,
  },
  {
    id: 'cloth7_gem',
    label: 'Cloth7 · 领口视差蓝宝石(多面体)',
    category: 'focal',
    tris: 96,
    verts: 244,
    edgeMm: 3.2,
    nDotG: 1.0,
    negNormalPct: 0.0,
    bones: 1,
    maxInf: 1,
    outlineLevels: 1,
    texSpec: '256² Base + 128² 钻石视差折射',
    cullAndPass: '1× Back (11-SRV 双 MatCap 珠宝)',
    uv1: false,
  },
];

type MetricKey = 'tris' | 'edgeMm' | 'negNormalPct' | 'bones';

const METRICS: readonly {
  key: MetricKey;
  tab: string;
  axisLabel: string;
  reverseSort: boolean;
  format: (d: Gf2MeshDatum) => string;
  note: string;
}[] = [
  {
    key: 'tris',
    tab: '三角面分配 (118.6k)',
    axisLabel: 'Triangle Count (LOD0) →',
    reverseSort: true,
    format: (d) => `${d.tris.toLocaleString()} tris`,
    note: '金色编织肩绳 (12.4k) 与毛领片 (10.6k) 合计占近 20% 面数，而脸与五官仅用 4,188 面就实现了特写级精度。',
  },
  {
    key: 'edgeMm',
    tab: '中位边长精度 (mm)',
    axisLabel: 'Median Triangle Edge Length (mm, 越小越精细) →',
    reverseSort: false,
    format: (d) => `${d.edgeMm.toFixed(1)} mm`,
    note: '面数绝不均摊：视觉焦点微件 (宝石 3.2mm / 编绳 3.5mm / 脸部 4.0mm) 精度是毛片与蕾丝条带 (18~21.6mm) 的 5~6 倍。',
  },
  {
    key: 'negNormalPct',
    tab: '法线重塑幅度 (N·G < 0)',
    axisLabel: '手工球面/体积法线偏转至几何背面占比 (%) →',
    reverseSort: true,
    format: (d) => `${d.negNormalPct.toFixed(1)}% (N·G=${d.nDotG.toFixed(2)})`,
    note: '仅头发 (24.6%, N·G=0.76) 与脸部 (11.6%, N·G=0.94) 做球面化融合法线；服装与身体严格保持写实几何法线 (<0.6%)。',
  },
  {
    key: 'bones',
    tab: '活跃骨骼与描边分级',
    axisLabel: 'Active Skinning Bones (括号为顶点色描边权重分级数) →',
    reverseSort: true,
    format: (d) => `${d.bones} 骨 (max ${d.maxInf} · 描边 ${d.outlineLevels} 级)`,
    note: '全部柔性部件严格遵守 ≤4 骨骼/顶点，刚性挂件 (军帽/宝石/步枪) 单骨挂载；脸与头发拥有 32 级细腻描边收细梯度。',
  },
];

const COLOR_MAP: Record<Gf2MeshDatum['category'], string> = {
  focal: '#e0b07a', // Warm gold: focal micro-geometry, face, hair
  outfit: '#8fb4e6', // Cool accent blue: main PBR outfit, body, weapon
  card: '#9d8fe6', // Lavender: layered fur cards & sheer lace strips
};

export default function Gf2MeshBudgetChart() {
  const host = useRef<HTMLDivElement>(null);
  const [metric, setMetric] = useState<MetricKey>('tris');
  const [width, setWidth] = useState(680);

  const cfg = METRICS.find((m) => m.key === metric) ?? METRICS[0];

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(320, Math.floor(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const vals = MESH_DATA.map((d) => d[metric]);
    const maxV = Math.max(...vals, 1);
    const narrow = width < 600;

    const chart = Plot.plot({
      width,
      height: MESH_DATA.length * 34 + 54,
      marginLeft: narrow ? 10 : 250,
      marginRight: narrow ? 115 : 165,
      style: { background: 'transparent', color: '#c9d3e0', fontSize: '12px', fontFamily: 'inherit' },
      x: {
        label: cfg.axisLabel,
        grid: true,
        nice: true,
        domain: [0, maxV * 1.16],
      },
      y: { label: null, axis: narrow ? null : 'left' },
      marks: [
        Plot.barX(MESH_DATA, {
          x: metric,
          y: 'label',
          sort: { y: 'x', reverse: cfg.reverseSort },
          fill: (d: Gf2MeshDatum) => COLOR_MAP[d.category],
          fillOpacity: 0.86,
          rx: 3,
          tip: { fill: '#1b2230', stroke: '#3a4558' },
          title: (d: Gf2MeshDatum) =>
            `${d.label}\n面数: ${d.tris.toLocaleString()} Tris (${d.verts.toLocaleString()} Verts) · 中位边长: ${d.edgeMm} mm\n法线 N·G: ${d.nDotG.toFixed(2)} (反向 ${d.negNormalPct}%)${d.uv1 ? ' · 启用 UV1' : ''}\n贴图: ${d.texSpec}\n状态: ${d.cullAndPass}`,
        }),
        Plot.text(MESH_DATA, {
          x: metric,
          y: 'label',
          text: (d: Gf2MeshDatum) => cfg.format(d),
          dx: 6,
          textAnchor: 'start',
          fill: '#e6ebf2',
        }),
        ...(narrow
          ? [
              Plot.text(MESH_DATA, {
                x: 0,
                y: 'label',
                text: 'label',
                dx: 6,
                textAnchor: 'start' as const,
                fill: '#0f1115',
                fontWeight: 600,
              }),
            ]
          : []),
        Plot.ruleX([0], { stroke: '#6b7686' }),
      ],
    });
    el.replaceChildren(chart);
    return () => chart.remove();
  }, [metric, cfg, width]);

  return (
    <figure className="not-prose my-8 rounded-[10px] border border-line bg-card/60 p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <figcaption className="font-medium text-ink">
            莉丝贝特 (Lisbeth LOD0) 全身 16 组网格实测工程指标对比
          </figcaption>
          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-muted">
            <span className="flex items-center gap-1.5">
              <span className=" inline-block size-2.5 rounded-sm bg-[#e0b07a]" />
              焦点微几何 / 脸部与发片
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-sm bg-[#8fb4e6]" />
              主体 PBR 服饰 / 素体 / 武器
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-sm bg-[#9d8fe6]" />
              双面插片毛领 / 高频平铺薄纱蕾丝
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-1 rounded-md bg-bg/65 p-1 text-xs" role="group" aria-label="Mesh metric selector">
          {METRICS.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => setMetric(m.key)}
              aria-pressed={metric === m.key}
              className={`rounded px-2.5 py-1 transition-colors ${
                metric === m.key ? 'bg-accent/20 font-medium text-accent' : 'text-muted hover:text-ink'
              }`}
            >
              {m.tab}
            </button>
          ))}
        </div>
      </div>

      <div ref={host} className="min-h-56 w-full" />
      <p className="mt-2 text-xs leading-relaxed text-faint">
        悬停柱条可查看贴图规格、UV1 开关与剔除状态 · {cfg.note}
      </p>
    </figure>
  );
}

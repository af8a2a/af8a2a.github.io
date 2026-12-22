import { useEffect, useRef, useState } from 'react';
import * as Plot from '@observablehq/plot';

export interface FrameTimeDatum {
  /** Row label (sample or pass name). */
  name: string;
  /** GPU frame time in milliseconds. */
  ms: number;
  /** Optional longer description shown in the tooltip. */
  detail?: string;
}

interface Props {
  data: FrameTimeDatum[];
  title?: string;
  /** Hardware / resolution note shown under the chart. */
  caption?: string;
  /** Selectable frame-rate budgets. */
  targets?: number[];
}

const ACCENT = '#8fb4e6';
const WARM = '#e0b07a';

/** Horizontal bar chart of GPU frame times with a switchable fps budget line. */
export default function FrameTimeChart({ data, title, caption, targets = [30, 60, 120] }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const hasTargets = targets.length > 0;
  const [fps, setFps] = useState(hasTargets ? (targets.includes(60) ? 60 : targets[0]) : 0);
  const [width, setWidth] = useState(640);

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
    const budget = hasTargets ? 1000 / fps : Infinity;
    const maxMs = Math.max(...data.map((d) => d.ms), 0.01);
    const narrow = width < 560;
    const chart = Plot.plot({
      width,
      height: data.length * 34 + 50,
      marginLeft: narrow ? 8 : 230,
      marginRight: 70,
      style: { background: 'transparent', color: '#c9d3e0', fontSize: '12px', fontFamily: 'inherit' },
      x: {
        label: 'GPU time (ms) →',
        grid: true,
        nice: true,
        domain: [0, (hasTargets ? Math.max(budget, maxMs) : maxMs) * 1.12],
      },
      y: { label: null, axis: narrow ? null : 'left' },
      marks: [
        Plot.barX(data, {
          x: 'ms',
          y: 'name',
          sort: { y: 'x', reverse: !hasTargets },
          fill: (d: FrameTimeDatum) => (!hasTargets || d.ms <= budget ? ACCENT : WARM),
          fillOpacity: 0.85,
          rx: 3,
          tip: { fill: '#1f2735', stroke: '#3a4558' },
          title: (d: FrameTimeDatum) =>
            hasTargets ? `${d.detail ?? d.name}\n${d.ms} ms · ${(1000 / d.ms).toFixed(0)} fps` : `${d.detail ?? d.name}\n${d.ms} ms`,
        }),
        Plot.text(data, {
          x: 'ms',
          y: 'name',
          text: (d: FrameTimeDatum) => `${d.ms} ms`,
          dx: 6,
          textAnchor: 'start',
          fill: '#e6ebf2',
        }),
        // On narrow screens draw labels inside the bars instead of a y axis.
        ...(narrow
          ? [Plot.text(data, { x: 0, y: 'name', text: 'name', dx: 6, textAnchor: 'start' as const, fill: '#0f1115', fontWeight: 600 })]
          : []),
        ...(hasTargets
          ? [
              Plot.ruleX([budget], { stroke: '#e6ebf2', strokeOpacity: 0.7, strokeDasharray: '4 4' }),
              Plot.text([budget], { x: (v: number) => v, frameAnchor: 'top', dy: -2, text: () => `${fps} fps`, fill: '#e6ebf2', textAnchor: 'start', dx: 4 }),
            ]
          : []),
        Plot.ruleX([0], { stroke: '#6b7686' }),
      ],
    });
    el.replaceChildren(chart);
    return () => chart.remove();
  }, [data, fps, hasTargets, width]);

  const within = hasTargets ? data.filter((d) => d.ms <= 1000 / fps).length : 0;

  return (
    <figure className="not-prose my-8 rounded-[10px] border border-line bg-card/60 p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        {title && <figcaption className="font-medium text-ink">{title}</figcaption>}
        {hasTargets && (
          <div className="flex items-center gap-1 rounded-md bg-bg/60 p-1 text-xs" role="group" aria-label="Frame budget">
            {targets.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFps(t)}
                aria-pressed={fps === t}
                className={`rounded px-2.5 py-1 transition-colors ${fps === t ? 'bg-accent/20 text-accent' : 'text-muted hover:text-ink'}`}
              >
                {t} fps
              </button>
            ))}
          </div>
        )}
      </div>
      <div ref={host} className="min-h-40 w-full" />
      {(hasTargets || caption) && (
        <p className="mt-2 text-xs text-faint">
          {hasTargets && `${within}/${data.length} 个样例在 ${fps} fps 预算（${(1000 / fps).toFixed(2)} ms）内`}
          {hasTargets && caption ? ' · ' : ''}
          {caption ?? ''}
        </p>
      )}
    </figure>
  );
}

import { formatBytesSize, formatValue, type TextureChoice } from '../../../lib/frame-capture/model';
import type { CapturePass, CaptureResource } from '../../../lib/frame-capture/types';
import { TYPE_BADGE } from './PassTree';

interface Props {
  pass: CapturePass;
  resources: Map<string, CaptureResource>;
  choice?: TextureChoice;
  /** Resource ids that have something viewable for this pass. */
  viewable: Set<string>;
  onViewResource: (id: string) => void;
}

export default function PassDetails({ pass, resources, choice, viewable, onViewResource }: Props) {
  const badge = TYPE_BADGE[pass.type] ?? TYPE_BADGE.unsafe;
  const snap = choice?.snapshot;
  const res = choice?.resource;

  return (
    <div className="space-y-5 p-4 text-[13px]">
      <section>
        <div className="flex items-center gap-2">
          <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${badge.className}`}>{pass.type.toUpperCase()}</span>
          <span className="font-mono text-[11px] text-faint">Step #{pass.index + 1}</span>
          {pass.eventId && <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-muted">{pass.eventId}</span>}
        </div>
        <h3 className="mt-1.5 text-base font-semibold break-words text-ink">{pass.name}</h3>
        {pass.passType && pass.passType !== pass.name && <p className="mt-0.5 font-mono text-[11px] break-all text-faint">{pass.passType}</p>}
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {pass.group && <Row k="Group" v={pass.group} />}
          <Row k="State" v={pass.active ? (pass.culled ? 'Culled' : 'Executed') : 'Inactive (bypassed)'} />
          {pass.drawCount !== undefined && <Row k="Draws" v={String(pass.drawCount)} mono />}
          {pass.geometry && <Row k="Mesh" v={pass.geometry} mono />}
          {pass.shaders && <Row k="Shader" v={pass.shaders} mono />}
          {pass.renderState && <Row k="Pipeline" v={pass.renderState} mono />}
          {pass.asyncCompute && <Row k="Queue" v="Async compute" />}
          <Row k="GPU" v={pass.gpuMs !== undefined ? `${pass.gpuMs.toFixed(3)} ms` : '—'} />
        </dl>
        {pass.notes &&
          (pass.notes.length > 240 ? (
            <details className="mt-2 rounded border border-line/60 bg-bg/40 px-2.5 py-1.5 text-xs text-muted">
              <summary className="cursor-pointer text-faint hover:text-ink">Notes ({pass.notes.length} chars)</summary>
              <p className="mt-1.5 break-words">{pass.notes}</p>
            </details>
          ) : (
            <p className="mt-2 text-xs leading-relaxed text-muted">{pass.notes}</p>
          ))}
      </section>

      <ResourceList title="Writes" ids={pass.writes} resources={resources} viewable={viewable} active={res?.id} onView={onViewResource} />
      <ResourceList title="Reads" ids={pass.reads} resources={resources} viewable={viewable} active={res?.id} onView={onViewResource} />

      {snap && (
        <section>
          <h4 className="mb-2 text-[11px] font-semibold tracking-wider text-faint uppercase">Shown texture</h4>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <Row k="Resource" v={res?.name ?? snap.resource} />
            <Row k="Role" v={choice!.role === 'output' ? 'Output of this pass' : `Input (written by pass #${choice!.producerPos})`} />
            {res?.format && <Row k="Format" v={res.format} mono />}
            {res && <Row k="Size" v={formatBytesSize(res)} mono />}
            {(snap.width !== res?.width || snap.height !== res?.height) && <Row k="Captured" v={`${snap.width}×${snap.height}`} mono />}
            <Row k="Encoding" v={snap.encoding} mono />
            {snap.min && snap.max && (
              <Row
                k="Range"
                mono
                v={snap.min
                  .slice(0, snap.channels ?? 4)
                  .map((m, i) => `${'RGBA'[i]} ${formatValue(m)} … ${formatValue(snap.max![i])}`)
                  .join('\n')}
              />
            )}
          </dl>
        </section>
      )}
    </div>
  );
}

function Row({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <>
      <dt className="text-faint">{k}</dt>
      <dd className={`break-words whitespace-pre-line text-muted ${mono ? 'font-mono text-[11px] leading-5' : ''}`}>{v}</dd>
    </>
  );
}

function ResourceList({
  title,
  ids,
  resources,
  viewable,
  active,
  onView,
}: {
  title: string;
  ids: string[];
  resources: Map<string, CaptureResource>;
  viewable: Set<string>;
  active?: string;
  onView: (id: string) => void;
}) {
  if (ids.length === 0) return null;
  return (
    <section>
      <h4 className="mb-1.5 text-[11px] font-semibold tracking-wider text-faint uppercase">
        {title} <span className="font-normal">({ids.length})</span>
      </h4>
      <ul className="divide-y divide-line/60 rounded-md border border-line">
        {ids.map((id) => {
          const r = resources.get(id);
          const canView = viewable.has(id);
          return (
            <li key={id}>
              <button
                type="button"
                disabled={!canView}
                onClick={() => onView(id)}
                className={`flex w-full items-baseline gap-2 px-2.5 py-1.5 text-left ${canView ? 'hover:bg-white/5' : 'cursor-default'} ${
                  active === id ? 'bg-accent/10' : ''
                }`}
                title={canView ? 'Show this texture' : undefined}
              >
                <span className={`min-w-0 flex-1 truncate ${canView ? 'text-ink' : 'text-muted'}`}>{r?.name ?? id}</span>
                <span className="shrink-0 font-mono text-[10px] text-faint">
                  {r?.kind === 'texture' ? r.format ?? '' : r?.kind ?? ''} {formatBytesSize(r)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

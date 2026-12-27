import { useEffect, useMemo, useRef, useState } from 'react';
import { groupGpuMs, type TreeGroup, type TreeNode } from '../../../lib/frame-capture/model';
import type { PassType } from '../../../lib/frame-capture/types';

export const TYPE_BADGE: Record<PassType, { label: string; className: string; title: string }> = {
  raster: { label: 'R', className: 'bg-accent/15 text-accent', title: 'Raster pass' },
  compute: { label: 'C', className: 'bg-warm/15 text-warm', title: 'Compute pass' },
  unsafe: { label: 'U', className: 'bg-white/10 text-muted', title: 'Unsafe pass (native command buffer)' },
  graph: { label: 'G', className: 'bg-[#b48ee6]/15 text-[#c7a8f0]', title: 'Graph recording pass' },
};

const ms = (v?: number) => (v === undefined ? '' : v < 0.01 ? '<0.01' : v.toFixed(2));

interface Props {
  tree: TreeNode[];
  selected: number;
  onSelect: (pos: number) => void;
}

export default function PassTree({ tree, selected, onSelect }: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const listRef = useRef<HTMLDivElement>(null);

  const allGroupKeys = useMemo(() => {
    const keys: string[] = [];
    const walk = (nodes: TreeNode[]) => {
      for (const n of nodes) {
        if (n.kind === 'group') {
          keys.push(n.key);
          walk(n.children);
        }
      }
    };
    walk(tree);
    return keys;
  }, [tree]);

  // Keep the selected row visible (and auto-expand ancestor groups if needed) when stepping.
  useEffect(() => {
    setCollapsed((prev) => {
      let changed = false;
      const next = new Set(prev);
      const expandContaining = (nodes: TreeNode[]) => {
        for (const n of nodes) {
          if (n.kind === 'group' && containsPos(n, selected)) {
            if (next.delete(n.key)) changed = true;
            expandContaining(n.children);
          }
        }
      };
      expandContaining(tree);
      return changed ? next : prev;
    });
    requestAnimationFrame(() => {
      const row = listRef.current?.querySelector<HTMLElement>(`[data-pos="${selected}"]`);
      row?.scrollIntoView({ block: 'nearest' });
    });
  }, [selected, tree]);

  const toggle = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const render = (nodes: TreeNode[], depth: number) =>
    nodes.map((node) => {
      const pad = { paddingLeft: `${8 + depth * 14}px` };
      if (node.kind === 'group') {
        const open = !collapsed.has(node.key);
        const containsSelected = !open && containsPos(node, selected);
        return (
          <div key={node.key} role="group">
            <button
              type="button"
              onClick={() => toggle(node.key)}
              style={pad}
              className={`flex w-full items-center gap-1.5 py-1 pr-2 text-left text-[13px] hover:bg-white/5 ${containsSelected ? 'text-accent' : 'text-ink'}`}
              aria-expanded={open}
            >
              <span className={`inline-block w-3 text-faint transition-transform ${open ? 'rotate-90' : ''}`}>▸</span>
              <span className="min-w-0 flex-1 truncate font-medium">{node.name}</span>
              <span className="font-mono text-[11px] text-faint">{ms(groupGpuMs(node))}</span>
            </button>
            {open && render(node.children, depth + 1)}
          </div>
        );
      }
      const { pass, pos } = node;
      const badge = TYPE_BADGE[pass.type] ?? TYPE_BADGE.unsafe;
      const isSel = pos === selected;
      return (
        <button
          key={node.key}
          type="button"
          data-pos={pos}
          onClick={() => onSelect(pos)}
          style={pad}
          aria-current={isSel ? 'true' : undefined}
          className={`flex w-full items-center gap-1.5 py-1 pr-2 text-left text-[13px] ${
            isSel ? 'bg-accent/20 text-ink' : 'text-muted hover:bg-white/5 hover:text-ink'
          } ${pass.active ? '' : 'opacity-45'}`}
          title={pass.active ? [pass.eventId, pass.passType ?? pass.name].filter(Boolean).join(' · ') : `${pass.name} (inactive)`}
        >
          <span className="w-5 shrink-0 text-right font-mono text-[10px] text-faint">{pos + 1}</span>
          <span className={`flex size-4 shrink-0 items-center justify-center rounded-sm font-mono text-[10px] font-bold ${badge.className}`} title={badge.title}>
            {badge.label}
          </span>
          <span className={`min-w-0 flex-1 truncate ${pass.active ? '' : 'line-through'}`}>{pass.name}</span>
          {pass.snapshots.length > 0 && <span className="font-mono text-[10px] text-faint" title="Captured textures">{pass.snapshots.length}</span>}
          <span className="w-10 text-right font-mono text-[11px] text-faint">{ms(pass.gpuMs)}</span>
        </button>
      );
    });

  return (
    <div className="flex h-full flex-col">
      {allGroupKeys.length > 0 && (
        <div className="flex items-center justify-between border-b border-line/60 px-2.5 py-1 text-[11px] text-faint">
          <span>事件层级 (Event Hierarchy)</span>
          <button
            type="button"
            onClick={() => setCollapsed((prev) => (prev.size > 0 ? new Set() : new Set(allGroupKeys)))}
            className="text-muted hover:text-ink"
          >
            {collapsed.size > 0 ? '展开全部' : '折叠分组'}
          </button>
        </div>
      )}
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto py-1 [scrollbar-width:thin]" role="tree" aria-label="Render passes">
        {render(tree, 0)}
      </div>
    </div>
  );
}

function containsPos(group: TreeGroup, pos: number): boolean {
  return group.children.some((c) => (c.kind === 'pass' ? c.pos === pos : containsPos(c, pos)));
}

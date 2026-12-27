import type { CapturePass, CaptureResource, FrameCapture, Snapshot } from './types';
import { CAPTURE_FORMAT, CAPTURE_VERSION } from './types';

export interface TreeGroup {
  kind: 'group';
  key: string;
  name: string;
  children: TreeNode[];
}
export interface TreePass {
  kind: 'pass';
  key: string;
  /** Position in capture.passes. */
  pos: number;
  pass: CapturePass;
}
export type TreeNode = TreeGroup | TreePass;

/**
 * Build a Frame-Debugger-style hierarchy that preserves execution order: consecutive passes sharing a
 * group path nest under the same node; a group that reappears later becomes a new node.
 */
export function buildTree(passes: CapturePass[]): TreeNode[] {
  const root: TreeGroup = { kind: 'group', key: '', name: '', children: [] };
  let counter = 0;
  passes.forEach((pass, pos) => {
    let node = root;
    for (const segment of (pass.group ?? '').split('/').filter(Boolean)) {
      const last = node.children[node.children.length - 1];
      if (last && last.kind === 'group' && last.name === segment) {
        node = last;
      } else {
        const group: TreeGroup = { kind: 'group', key: `g${counter++}`, name: segment, children: [] };
        node.children.push(group);
        node = group;
      }
    }
    node.children.push({ kind: 'pass', key: `p${pos}`, pos, pass });
  });
  return root.children;
}

/** Summed GPU time of all passes below a group (undefined when none report timing). */
export function groupGpuMs(group: TreeGroup): number | undefined {
  let sum = 0;
  let any = false;
  const walk = (n: TreeNode) => {
    if (n.kind === 'pass') {
      if (n.pass.gpuMs !== undefined) {
        sum += n.pass.gpuMs;
        any = true;
      }
    } else n.children.forEach(walk);
  };
  walk(group);
  return any ? sum : undefined;
}

export interface TextureChoice {
  key: string;
  role: 'output' | 'input';
  snapshot: Snapshot;
  resource?: CaptureResource;
  /** Position of the pass that produced the snapshot. */
  producerPos: number;
}

/**
 * Textures that can be shown for the pass at `pos`: its own snapshots (outputs), plus for every
 * texture it reads, the most recent snapshot of that resource from an earlier pass (inputs).
 */
export function textureChoices(capture: FrameCapture, pos: number, resources: Map<string, CaptureResource>): TextureChoice[] {
  const pass = capture.passes[pos];
  const outputs: TextureChoice[] = pass.snapshots.map((s) => ({
    key: `out:${s.resource}`,
    role: 'output',
    snapshot: s,
    resource: resources.get(s.resource),
    producerPos: pos,
  }));
  const inputs: TextureChoice[] = [];
  for (const id of pass.reads) {
    if (pass.snapshots.some((s) => s.resource === id)) continue;
    for (let p = pos - 1; p >= 0; p--) {
      const snap = capture.passes[p].snapshots.find((s) => s.resource === id);
      if (snap) {
        inputs.push({ key: `in:${id}`, role: 'input', snapshot: snap, resource: resources.get(id), producerPos: p });
        break;
      }
    }
  }
  return [...outputs, ...inputs];
}

/**
 * Most recent snapshot of `resourceId` written by an earlier pass (`< pos`), used for single-step Δ comparison.
 */
export function findPreviousSnapshot(
  capture: FrameCapture,
  pos: number,
  resourceId: string,
): { snapshot: Snapshot; producerPos: number } | undefined {
  for (let p = pos - 1; p >= 0; p--) {
    const snap = capture.passes[p].snapshots.find((s) => s.resource === resourceId);
    if (snap) return { snapshot: snap, producerPos: p };
  }
  return undefined;
}

export function validateCapture(json: unknown): FrameCapture {
  const c = json as Partial<FrameCapture>;
  if (!c || c.format !== CAPTURE_FORMAT) throw new Error(`Not a ${CAPTURE_FORMAT} file`);
  if (c.version !== CAPTURE_VERSION) throw new Error(`Unsupported capture version ${c.version} (viewer supports ${CAPTURE_VERSION})`);
  if (!Array.isArray(c.passes) || !Array.isArray(c.resources) || !c.source) throw new Error('Capture is missing passes/resources/source');
  for (const p of c.passes) {
    p.reads ??= [];
    p.writes ??= [];
    p.snapshots ??= [];
  }
  return c as FrameCapture;
}

export function formatBytesSize(r?: CaptureResource): string {
  if (!r) return '';
  if (r.kind === 'texture') {
    const dims = [r.width, r.height].filter(Boolean).join('×');
    const extra = r.depth && r.depth > 1 ? `×${r.depth}` : '';
    return `${dims}${extra}`;
  }
  if (r.kind === 'buffer' && r.count !== undefined) return `${r.count}${r.stride ? ` × ${r.stride} B` : ''}`;
  return '';
}

export function formatValue(v: number): string {
  if (!Number.isFinite(v)) return String(v);
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e5)) return v.toExponential(3);
  return v.toFixed(4);
}

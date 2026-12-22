import { decodePng } from './png';
import type { Snapshot } from './types';

export type Vec4 = [number, number, number, number];

/** A snapshot decoded to linear float RGBA texels, rows top-to-bottom. */
export interface DecodedTexture {
  width: number;
  height: number;
  data: Float32Array;
  /** Per-channel min / max over finite texels. */
  min: Vec4;
  max: Vec4;
  /** Count of NaN / ±Inf texel values. */
  nonFinite: number;
}

const srgbLut = (() => {
  const lut = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    lut[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  return lut;
})();

/** Decode a snapshot PNG according to its encoding (see types.ts). */
export async function decodeSnapshot(buffer: ArrayBuffer, snap: Snapshot): Promise<DecodedTexture> {
  const png = await decodePng(buffer);
  const { width, height, channels: pc } = png;
  const n = width * height;
  const out = new Float32Array(n * 4);
  const maxSample = png.bitDepth === 16 ? 65535 : 255;
  const src = png.data;

  // Map PNG channel layout onto RGBA: gray -> R, gray+alpha -> R + A.
  const read = (p: number, c: number): number | undefined => {
    const base = p * pc;
    if (pc === 4) return src[base + c];
    if (pc === 3) return c < 3 ? src[base + c] : undefined;
    if (pc === 2) return c === 0 ? src[base] : c === 3 ? src[base + 1] : undefined;
    return c === 0 ? src[base] : undefined;
  };

  if (snap.encoding === 'rgbe') {
    if (png.bitDepth !== 8 || pc !== 4) throw new Error('rgbe snapshots must be 8-bit RGBA');
    for (let p = 0; p < n; p++) {
      const e = src[p * 4 + 3];
      const f = e === 0 ? 0 : Math.pow(2, e - 136); // 2^(E-128) / 256
      out[p * 4] = e === 0 ? 0 : (src[p * 4] + 0.5) * f;
      out[p * 4 + 1] = e === 0 ? 0 : (src[p * 4 + 1] + 0.5) * f;
      out[p * 4 + 2] = e === 0 ? 0 : (src[p * 4 + 2] + 0.5) * f;
      out[p * 4 + 3] = 1;
    }
  } else if (snap.encoding === 'srgb8') {
    for (let p = 0; p < n; p++) {
      for (let c = 0; c < 4; c++) {
        const s = read(p, c);
        out[p * 4 + c] = s === undefined ? (c === 3 ? 1 : 0) : c === 3 ? s / maxSample : srgbLut[s];
      }
    }
  } else {
    const scale = snap.scale ?? [1, 1, 1, 1];
    const bias = snap.bias ?? [0, 0, 0, 0];
    for (let p = 0; p < n; p++) {
      for (let c = 0; c < 4; c++) {
        const s = read(p, c);
        out[p * 4 + c] = s === undefined ? (c === 3 ? 1 : 0) : (s / maxSample) * scale[c] + bias[c];
      }
    }
  }

  // Channels the source format doesn't have: zero color, opaque alpha.
  const chans = snap.channels ?? 4;
  if (chans < 4) {
    for (let p = 0; p < n; p++) {
      for (let c = chans; c < 3; c++) out[p * 4 + c] = 0;
      out[p * 4 + 3] = 1;
    }
  }

  if (snap.topDown === false) flipRows(out, width, height);

  const min: Vec4 = [Infinity, Infinity, Infinity, Infinity];
  const max: Vec4 = [-Infinity, -Infinity, -Infinity, -Infinity];
  let nonFinite = 0;
  for (let i = 0; i < out.length; i++) {
    const v = out[i];
    if (!Number.isFinite(v)) {
      nonFinite++;
      continue;
    }
    const c = i & 3;
    if (v < min[c]) min[c] = v;
    if (v > max[c]) max[c] = v;
  }
  for (let c = 0; c < 4; c++) {
    if (min[c] === Infinity) min[c] = max[c] = 0;
  }

  return { width, height, data: out, min, max, nonFinite };
}

function flipRows(data: Float32Array, width: number, height: number) {
  const row = width * 4;
  const tmp = new Float32Array(row);
  for (let y = 0; y < height >> 1; y++) {
    const a = y * row;
    const b = (height - 1 - y) * row;
    tmp.set(data.subarray(a, a + row));
    data.copyWithin(a, b, b + row);
    data.set(tmp, b);
  }
}

/** Small LRU cache of decoded snapshots keyed by URL + decode parameters. */
export class TextureCache {
  private map = new Map<string, Promise<DecodedTexture>>();
  constructor(private capacity = 16) {}

  get(url: string, snap: Snapshot): Promise<DecodedTexture> {
    const key = `${url}|${snap.encoding}|${snap.channels ?? 4}|${snap.topDown ?? true}|${snap.scale?.join(',') ?? ''}|${snap.bias?.join(',') ?? ''}`;
    const hit = this.map.get(key);
    if (hit) {
      this.map.delete(key);
      this.map.set(key, hit);
      return hit;
    }
    const promise = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`${r.status} ${r.statusText}: ${url}`);
        return r.arrayBuffer();
      })
      .then((buf) => decodeSnapshot(buf, snap));
    promise.catch(() => this.map.delete(key));
    this.map.set(key, promise);
    while (this.map.size > this.capacity) this.map.delete(this.map.keys().next().value!);
    return promise;
  }
}

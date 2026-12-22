// Generates a SYNTHETIC frame capture (format "vivid-frame-capture" v1) for demoing the web Frame Debugger
// before a real VividRP capture is published. Everything here is computed by a tiny CPU ray tracer;
// pass names mimic a deferred pipeline, timings are illustrative. The capture is flagged `synthetic: true`.
//
//   node scripts/make-synthetic-capture.mjs [outDir]
//
// Default outDir: public/captures/synthetic-demo

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT = path.resolve(process.argv[2] ?? 'public/captures/synthetic-demo');
const W = 640;
const H = 360;

// ---------------------------------------------------------------- math
const v3 = (x, y, z) => [x, y, z];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const mulv = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.sqrt(dot(a, a));
const norm = (a) => mul(a, 1 / len(a));
const mix = (a, b, t) => add(mul(a, 1 - t), mul(b, t));
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const reflect = (d, n) => sub(d, mul(n, 2 * dot(d, n)));

function hash(x, y, i) {
  let h = (x * 374761393 + y * 668265263 + i * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ---------------------------------------------------------------- scene
const L = norm(v3(0.5, 0.8, 0.35));
const LIGHT = v3(3.2, 3.07, 2.88);
const spheres = [
  { c: v3(-0.85, 0.6, 0), r: 0.6, albedo: v3(1.0, 0.71, 0.29), rough: 0.25, metal: 1 },
  { c: v3(0.75, 0.45, 0.35), r: 0.45, albedo: v3(0.6, 0.05, 0.04), rough: 0.35, metal: 0 },
  { c: v3(0.15, 0.3, -0.9), r: 0.3, albedo: v3(0.8, 0.8, 0.8), rough: 0.7, metal: 0 },
];

function intersect(ro, rd, maxT = 1e9) {
  let best = null;
  let tBest = maxT;
  for (const s of spheres) {
    const oc = sub(ro, s.c);
    const b = dot(oc, rd);
    const h = b * b - (dot(oc, oc) - s.r * s.r);
    if (h < 0) continue;
    const t = -b - Math.sqrt(h);
    if (t > 1e-4 && t < tBest) {
      tBest = t;
      const p = add(ro, mul(rd, t));
      best = { t, p, n: norm(sub(p, s.c)), albedo: s.albedo, rough: s.rough, metal: s.metal };
    }
  }
  if (rd[1] < -1e-6) {
    const t = -ro[1] / rd[1];
    if (t > 1e-4 && t < tBest) {
      const p = add(ro, mul(rd, t));
      if (Math.abs(p[0]) < 8 && Math.abs(p[2]) < 8) {
        const check = (Math.floor(p[0] * 2) + Math.floor(p[2] * 2)) & 1;
        best = { t, p, n: v3(0, 1, 0), albedo: check ? v3(0.5, 0.5, 0.52) : v3(0.3, 0.31, 0.33), rough: 0.8, metal: 0 };
      }
    }
  }
  return best;
}

function sky(d) {
  const horizon = v3(0.72, 0.8, 0.95);
  const zenith = v3(0.18, 0.32, 0.62);
  let c = d[1] >= 0 ? mix(horizon, zenith, Math.sqrt(d[1])) : mix(horizon, v3(0.15, 0.14, 0.13), Math.min(1, -d[1] * 4));
  const cs = dot(d, L);
  if (cs > Math.cos((1.2 * Math.PI) / 180)) c = add(c, mul(LIGHT, 12));
  c = add(c, mul(LIGHT, Math.pow(Math.max(cs, 0), 300) * 0.6));
  return c;
}

// ---------------------------------------------------------------- camera
const camPos = v3(0, 1.3, 4.2);
const camPrev = v3(-0.04, 1.3, 4.2); // previous-frame camera, for motion vectors
const target = v3(0, 0.45, 0);
const NEAR = 0.1;
const tanHalf = Math.tan((40 * Math.PI) / 360);
function basis(pos) {
  const fw = norm(sub(target, pos));
  const rt = norm(cross(fw, v3(0, 1, 0)));
  return { fw, rt, up: cross(rt, fw) };
}
const B = basis(camPos);
const BP = basis(camPrev);
function primaryRay(x, y) {
  const u = ((x + 0.5) / W) * 2 - 1;
  const v = 1 - ((y + 0.5) / H) * 2;
  return norm(add(add(mul(B.rt, u * tanHalf * (W / H)), mul(B.up, v * tanHalf)), B.fw));
}
function projectUV(p, pos, b) {
  const d = sub(p, pos);
  const z = dot(d, b.fw);
  return [(dot(d, b.rt) / (z * tanHalf * (W / H))) * 0.5 + 0.5, (dot(d, b.up) / (z * tanHalf)) * 0.5 + 0.5];
}

// ---------------------------------------------------------------- render all buffers
const N = W * H;
const depth = new Float32Array(N);
const gb0 = new Float32Array(N * 4);
const gb1 = new Float32Array(N * 4);
const gb2 = new Float32Array(N * 4);
const motion = new Float32Array(N * 4);
const ssShadow = new Float32Array(N);
const ao = new Float32Array(N);
const lit = new Float32Array(N * 4);
const hits = new Array(N);

for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const rd = primaryRay(x, y);
    const h = intersect(camPos, rd);
    hits[i] = h ? { ...h, rd } : { rd };
    if (!h) continue;
    const zEye = dot(sub(h.p, camPos), B.fw);
    depth[i] = NEAR / zEye; // reversed-Z, infinite far plane
    gb0.set([h.albedo[0], h.albedo[1], h.albedo[2], 1], i * 4);
    gb1.set([h.n[0] * 0.5 + 0.5, h.n[1] * 0.5 + 0.5, h.n[2] * 0.5 + 0.5, 1], i * 4);
    gb2.set([h.rough, h.metal, 0, 1], i * 4);
    const uvNow = projectUV(h.p, camPos, B);
    const uvPrev = projectUV(h.p, camPrev, BP);
    motion.set([uvNow[0] - uvPrev[0], uvNow[1] - uvPrev[1], 0, 1], i * 4);

    const shadowHit = intersect(add(h.p, mul(h.n, 1e-3)), L);
    ssShadow[i] = shadowHit ? 0 : 1;

    // Ambient occlusion: cosine-weighted hemisphere rays, 1 m radius.
    const t = Math.abs(h.n[1]) < 0.99 ? norm(cross(h.n, v3(0, 1, 0))) : v3(1, 0, 0);
    const bt = cross(h.n, t);
    let occ = 0;
    const RAYS = 12;
    for (let k = 0; k < RAYS; k++) {
      const r1 = hash(x, y, k * 2);
      const r2 = hash(x, y, k * 2 + 1);
      const phi = 2 * Math.PI * r1;
      const sr = Math.sqrt(r2);
      const dir = norm(add(add(mul(t, Math.cos(phi) * sr), mul(bt, Math.sin(phi) * sr)), mul(h.n, Math.sqrt(1 - r2))));
      if (intersect(add(h.p, mul(h.n, 1e-3)), dir, 1.0)) occ++;
    }
    ao[i] = 1 - occ / RAYS;
  }
}

// Deferred lighting (GGX direct + simple image-based ambient with one reflection ray).
for (let i = 0; i < N; i++) {
  const h = hits[i];
  if (!h.p) continue;
  const v = mul(h.rd, -1);
  const n = h.n;
  const rough = Math.max(0.04, h.rough);
  const hv = norm(add(v, L));
  const NoV = Math.max(dot(n, v), 1e-4);
  const NoL = Math.max(dot(n, L), 0);
  const NoH = Math.max(dot(n, hv), 0);
  const VoH = Math.max(dot(v, hv), 0);
  const a2 = rough ** 4;
  const dd = NoH * NoH * (a2 - 1) + 1;
  const D = a2 / (Math.PI * dd * dd);
  const k = (rough + 1) ** 2 / 8;
  const G = (NoV / (NoV * (1 - k) + k)) * (NoL / (NoL * (1 - k) + k));
  const F0 = mix(v3(0.04, 0.04, 0.04), h.albedo, h.metal);
  const F = add(F0, mul(sub(v3(1, 1, 1), F0), Math.pow(1 - VoH, 5)));
  const spec = mul(F, (D * G) / Math.max(4 * NoV * NoL, 1e-4));
  const kd = mul(sub(v3(1, 1, 1), F), 1 - h.metal);
  const diffuse = mulv(kd, mul(h.albedo, 1 / Math.PI));
  let c = mul(mulv(add(diffuse, spec), LIGHT), NoL * ssShadow[i]);

  const occl = ao[i];
  const irr = mix(v3(0.18, 0.17, 0.16), v3(0.45, 0.55, 0.75), n[1] * 0.5 + 0.5);
  c = add(c, mul(mulv(irr, mulv(h.albedo, v3(1 - h.metal, 1 - h.metal, 1 - h.metal))), occl));
  const r = reflect(h.rd, n);
  const rh = intersect(add(h.p, mul(n, 1e-3)), r);
  const env = rh ? mul(rh.albedo, 0.35) : mul(sky(r), 1 / (1 + rough * 6));
  c = add(c, mul(mulv(env, F0), occl * (1 - rough * 0.6)));
  lit.set([c[0], c[1], c[2], 1], i * 4);
}

const sceneLit = lit.slice();
const sceneSky = lit.slice();
for (let i = 0; i < N; i++) {
  if (hits[i].p) continue;
  const s = sky(hits[i].rd);
  sceneSky.set([s[0], s[1], s[2], 1], i * 4);
}

// HZB mip 0: half resolution, farthest depth (reversed-Z -> min).
const HW = W / 2;
const HH = H / 2;
const hzb = new Float32Array(HW * HH);
for (let y = 0; y < HH; y++)
  for (let x = 0; x < HW; x++) {
    const d = (xx, yy) => depth[(y * 2 + yy) * W + x * 2 + xx];
    hzb[y * HW + x] = Math.min(d(0, 0), d(1, 0), d(0, 1), d(1, 1));
  }

// Orthographic shadow map from the light.
const SM = 512;
const shadowMap = new Float32Array(SM * SM);
{
  const fw = mul(L, -1);
  const rt = norm(cross(v3(0, 1, 0), fw));
  const up = cross(fw, rt);
  for (let y = 0; y < SM; y++)
    for (let x = 0; x < SM; x++) {
      const u = ((x + 0.5) / SM) * 2 - 1;
      const v = 1 - ((y + 0.5) / SM) * 2;
      const ro = add(add(add(v3(0, 0.3, 0), mul(L, 10)), mul(rt, u * 3.5)), mul(up, v * 3.5));
      const h = intersect(ro, fw, 20);
      shadowMap[y * SM + x] = h ? 1 - h.t / 20 : 0;
    }
}

// Bloom: half-res bright pass + separable blur.
const bloom = new Float32Array(HW * HH * 4);
for (let y = 0; y < HH; y++)
  for (let x = 0; x < HW; x++)
    for (let c = 0; c < 3; c++) {
      let s = 0;
      for (const [xx, yy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) s += sceneSky[((y * 2 + yy) * W + x * 2 + xx) * 4 + c];
      bloom[(y * HW + x) * 4 + c] = Math.max(0, s / 4 - 1.0);
    }
function blur(buf, w, h, radius) {
  const tmp = new Float32Array(buf.length);
  const weights = Array.from({ length: radius * 2 + 1 }, (_, k) => Math.exp(-((k - radius) ** 2) / (2 * (radius / 2) ** 2)));
  const wsum = weights.reduce((a, b) => a + b, 0);
  for (const [dx, dy, src, dst] of [[1, 0, buf, tmp], [0, 1, tmp, buf]])
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        for (let c = 0; c < 3; c++) {
          let s = 0;
          for (let k = -radius; k <= radius; k++) {
            const xx = Math.min(w - 1, Math.max(0, x + k * dx));
            const yy = Math.min(h - 1, Math.max(0, y + k * dy));
            s += src[(yy * w + xx) * 4 + c] * weights[k + radius];
          }
          dst[(y * w + x) * 4 + c] = s / wsum;
        }
}
blur(bloom, HW, HH, 10);
for (let i = 0; i < HW * HH; i++) bloom[i * 4 + 3] = 1;

// Tonemapping (ACES fit) to an sRGB target.
const final = new Float32Array(N * 4);
const aces = (x) => clamp01((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14));
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const b = ((y >> 1) * HW + (x >> 1)) * 4;
    for (let c = 0; c < 3; c++) final[i * 4 + c] = aces((sceneSky[i * 4 + c] + bloom[b + c] * 0.08) * 0.9);
    final[i * 4 + 3] = 1;
  }

// ---------------------------------------------------------------- PNG + encodings
const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function encodePng(w, h, channels, bitDepth, samples) {
  const colorType = { 1: 0, 2: 4, 3: 2, 4: 6 }[channels];
  const bps = bitDepth / 8;
  const bpp = channels * bps;
  const stride = w * bpp;
  // Unfiltered big-endian rows first, then pick the PNG filter per row with the smallest sum of |bytes|.
  const rows = Buffer.alloc(h * stride);
  for (let i = 0; i < w * h * channels; i++) {
    if (bps === 1) rows[i] = samples[i];
    else rows.writeUInt16BE(samples[i], i * 2);
  }
  const raw = Buffer.alloc(h * (stride + 1));
  const cand = Array.from({ length: 5 }, () => Buffer.alloc(stride));
  for (let y = 0; y < h; y++) {
    const cur = rows.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? rows.subarray((y - 1) * stride, y * stride) : null;
    let best = 0;
    let bestScore = Infinity;
    for (let f = 0; f < 5; f++) {
      const out = cand[f];
      let score = 0;
      for (let x = 0; x < stride; x++) {
        const a = x >= bpp ? cur[x - bpp] : 0;
        const b = prev ? prev[x] : 0;
        const c = prev && x >= bpp ? prev[x - bpp] : 0;
        let pred = 0;
        if (f === 1) pred = a;
        else if (f === 2) pred = b;
        else if (f === 3) pred = (a + b) >> 1;
        else if (f === 4) {
          const p = a + b - c;
          const pa = Math.abs(p - a);
          const pb = Math.abs(p - b);
          const pc = Math.abs(p - c);
          pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        }
        const v = (cur[x] - pred) & 0xff;
        out[x] = v;
        score += v < 128 ? v : 256 - v;
      }
      if (score < bestScore) {
        bestScore = score;
        best = f;
      }
    }
    raw[y * (stride + 1)] = best;
    cand[best].copy(raw, y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = bitDepth;
  ihdr[9] = colorType;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** values: Float32Array with `ch` floats per texel (1, 2 or 4). Returns snapshot fields. */
function writeSnapshot(file, w, h, values, ch, encoding, extra = {}) {
  const n = w * h;
  const min = [0, 0, 0, 1];
  const max = [0, 0, 0, 1];
  for (let c = 0; c < ch && c < 4; c++) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let p = 0; p < n; p++) {
      const v = values[p * ch + c];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    min[c] = lo;
    max[c] = hi;
  }
  const snap = { width: w, height: h, encoding, channels: ch === 4 ? (extra.channels ?? 4) : ch, topDown: true, min, max, ...extra };
  let png;
  if (encoding === 'srgb8') {
    const s = new Uint8Array(n * 4);
    const enc = (x) => Math.round(255 * clamp01(x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055));
    for (let p = 0; p < n; p++) {
      for (let c = 0; c < 3; c++) s[p * 4 + c] = enc(values[p * 4 + c]);
      s[p * 4 + 3] = Math.round(255 * clamp01(values[p * 4 + 3]));
    }
    png = encodePng(w, h, 4, 8, s);
  } else if (encoding === 'rgbe') {
    const s = new Uint8Array(n * 4);
    for (let p = 0; p < n; p++) {
      const r = values[p * 4];
      const g = values[p * 4 + 1];
      const b = values[p * 4 + 2];
      const m = Math.max(r, g, b);
      if (m < 1e-32) continue;
      const e = Math.floor(Math.log2(m)) + 1; // m = f * 2^e, f in [0.5, 1)
      const f = 256 / Math.pow(2, e);
      s[p * 4] = Math.min(255, Math.floor(r * f));
      s[p * 4 + 1] = Math.min(255, Math.floor(g * f));
      s[p * 4 + 2] = Math.min(255, Math.floor(b * f));
      s[p * 4 + 3] = e + 128;
    }
    png = encodePng(w, h, 4, 8, s);
  } else {
    // linear: 8-bit for UNorm data (scale 1, bias 0), 16-bit with measured range otherwise.
    const bits = extra.bits ?? 16;
    delete snap.bits;
    const maxS = bits === 16 ? 65535 : 255;
    const scale = [1, 1, 1, 1];
    const bias = [0, 0, 0, 0];
    if (bits === 16)
      for (let c = 0; c < ch; c++) {
        bias[c] = min[c];
        scale[c] = max[c] - min[c] || 1;
      }
    const pngCh = ch === 1 ? 1 : ch === 2 ? 3 : 4; // 2-channel data goes into RGB (B = 0)
    const s = bits === 16 ? new Uint16Array(n * pngCh) : new Uint8Array(n * pngCh);
    for (let p = 0; p < n; p++)
      for (let c = 0; c < pngCh; c++) {
        const v = c < ch ? values[p * ch + c] : 0;
        s[p * pngCh + c] = Math.round(maxS * clamp01((v - bias[c]) / scale[c]));
      }
    png = encodePng(w, h, pngCh, bits, s);
    Object.assign(snap, { scale, bias });
  }
  fs.writeFileSync(path.join(OUT, 'textures', file), png);
  return { image: `textures/${file}`, ...snap };
}

// ---------------------------------------------------------------- capture.json
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'textures'), { recursive: true });

const res = (id, kind, extra = {}) => ({ id, name: id, kind, ...extra });
const tex2d = (id, w, h, format, extra = {}) => res(id, 'texture', { width: w, height: h, dimension: 'Tex2D', format, ...extra });
const resources = [
  res('CameraConstants', 'buffer', { count: 1, stride: 1024 }),
  tex2d('CameraDepth', W, H, 'D32_SFloat'),
  tex2d('GBuffer0', W, H, 'R8G8B8A8_SRGB'),
  tex2d('GBuffer1', W, H, 'A2B10G10R10_UNormPack32'),
  tex2d('GBuffer2', W, H, 'R8G8B8A8_UNorm'),
  tex2d('MotionVectors', W, H, 'R16G16_SFloat'),
  tex2d('HZB', HW, HH, 'R32_SFloat', { mipCount: 9 }),
  tex2d('ShadowMap', SM, SM, 'D32_SFloat'),
  tex2d('ScreenSpaceShadow', W, H, 'R8_UNorm'),
  tex2d('AmbientOcclusion', W, H, 'R8_UNorm'),
  tex2d('SSRHitBuffer', W, H, 'R16G16B16A16_SFloat'),
  tex2d('SceneColor', W, H, 'R16G16B16A16_SFloat'),
  tex2d('BloomTexture', HW, HH, 'B10G11R11_UFloatPack32'),
  tex2d('CameraTarget', W, H, 'R8G8B8A8_SRGB'),
  tex2d('BackBuffer', W, H, 'B8G8R8A8_SRGB', { imported: true }),
  res('OpaqueRenderList', 'renderList'),
];

const snap = (resource, file, ...args) => ({ resource, ...writeSnapshot(file, ...args) });
const one = (src) => Float32Array.from(src);

const passes = [
  { name: 'Setup Camera Constants', type: 'unsafe', group: 'Setup', gpuMs: 0.01, reads: [], writes: ['CameraConstants'], snapshots: [] },
  {
    name: 'Depth Prepass', type: 'raster', group: 'Opaque', gpuMs: 0.18,
    reads: ['CameraConstants', 'OpaqueRenderList'], writes: ['CameraDepth'],
    snapshots: [snap('CameraDepth', '01_CameraDepth.png', W, H, one(depth), 1, 'linear', { isDepth: true })],
  },
  {
    name: 'GBuffer', type: 'raster', group: 'Opaque', gpuMs: 0.62,
    reads: ['CameraConstants', 'OpaqueRenderList', 'CameraDepth'], writes: ['GBuffer0', 'GBuffer1', 'GBuffer2', 'CameraDepth'],
    snapshots: [
      snap('GBuffer0', '02_GBuffer0.png', W, H, gb0, 4, 'srgb8'),
      snap('GBuffer1', '02_GBuffer1.png', W, H, gb1, 4, 'linear', { bits: 8 }),
      snap('GBuffer2', '02_GBuffer2.png', W, H, gb2, 4, 'linear', { bits: 8 }),
    ],
  },
  {
    name: 'Motion Vectors', type: 'raster', group: 'Opaque', gpuMs: 0.09,
    reads: ['CameraConstants', 'CameraDepth'], writes: ['MotionVectors'],
    snapshots: [snap('MotionVectors', '03_MotionVectors.png', W, H, Float32Array.from({ length: N * 2 }, (_, k) => motion[(k >> 1) * 4 + (k & 1)]), 2, 'linear')],
  },
  {
    name: 'HZB Build', type: 'compute', group: 'Opaque/GPU Driven', gpuMs: 0.05,
    reads: ['CameraDepth'], writes: ['HZB'],
    snapshots: [snap('HZB', '04_HZB.png', HW, HH, hzb, 1, 'linear', { isDepth: true })],
  },
  {
    name: 'Shadow Caster', type: 'raster', group: 'Lighting/Shadows', gpuMs: 0.34,
    reads: ['OpaqueRenderList'], writes: ['ShadowMap'],
    snapshots: [snap('ShadowMap', '05_ShadowMap.png', SM, SM, shadowMap, 1, 'linear', { isDepth: true })],
  },
  {
    name: 'Shadow Resolve', type: 'compute', group: 'Lighting/Shadows', gpuMs: 0.21,
    reads: ['CameraDepth', 'ShadowMap', 'CameraConstants'], writes: ['ScreenSpaceShadow'],
    snapshots: [snap('ScreenSpaceShadow', '06_ScreenSpaceShadow.png', W, H, ssShadow, 1, 'linear', { bits: 8 })],
  },
  {
    name: 'XeGTAO', type: 'compute', group: 'Lighting', gpuMs: 0.41, asyncCompute: true,
    reads: ['CameraDepth', 'GBuffer1'], writes: ['AmbientOcclusion'],
    snapshots: [snap('AmbientOcclusion', '07_AmbientOcclusion.png', W, H, ao, 1, 'linear', { bits: 8 })],
  },
  {
    name: 'Screen Space Reflections', type: 'compute', group: 'Lighting', active: false,
    reads: ['CameraDepth', 'GBuffer1', 'GBuffer2'], writes: ['SSRHitBuffer'], snapshots: [],
    notes: 'Disabled in the active Volume profile, so IsActive() returned false.',
  },
  {
    name: 'Deferred Lighting', type: 'compute', group: 'Lighting', gpuMs: 0.88,
    reads: ['GBuffer0', 'GBuffer1', 'GBuffer2', 'CameraDepth', 'ScreenSpaceShadow', 'AmbientOcclusion'], writes: ['SceneColor'],
    snapshots: [snap('SceneColor', '09_SceneColor.png', W, H, sceneLit, 4, 'rgbe', { channels: 3 })],
  },
  {
    name: 'Sky', type: 'raster', group: 'Lighting', gpuMs: 0.07,
    reads: ['CameraDepth', 'CameraConstants'], writes: ['SceneColor'],
    snapshots: [snap('SceneColor', '10_SceneColor.png', W, H, sceneSky, 4, 'rgbe', { channels: 3 })],
  },
  {
    name: 'Bloom', type: 'compute', group: 'PostProcessing', gpuMs: 0.16,
    reads: ['SceneColor'], writes: ['BloomTexture'],
    snapshots: [snap('BloomTexture', '11_BloomTexture.png', HW, HH, bloom, 4, 'rgbe', { channels: 3 })],
  },
  {
    name: 'Tonemapping', type: 'raster', group: 'PostProcessing', gpuMs: 0.12,
    reads: ['SceneColor', 'BloomTexture'], writes: ['CameraTarget'],
    snapshots: [snap('CameraTarget', '12_CameraTarget.png', W, H, final, 4, 'srgb8')],
  },
  {
    name: 'Final Blit', type: 'unsafe', group: 'Final', gpuMs: 0.03,
    reads: ['CameraTarget'], writes: ['BackBuffer'], snapshots: [],
    notes: 'The back buffer is not captured; see CameraTarget for the final image.',
  },
].map((p, index) => ({ index, active: true, ...p, passType: `Synthetic.${p.name.replace(/\W/g, '')}Pass` }));

const capture = {
  format: 'vivid-frame-capture',
  version: 1,
  title: 'Synthetic deferred frame',
  description: 'Generated by scripts/make-synthetic-capture.mjs (CPU ray tracer). Not a VividRP capture.',
  synthetic: true,
  capturedAt: new Date().toISOString(),
  source: { pipeline: 'Synthetic', camera: 'Main Camera', width: W, height: H, graph: 'SyntheticDeferred' },
  frameGpuMs: Number(passes.reduce((s, p) => s + (p.gpuMs ?? 0), 0).toFixed(2)),
  resources,
  passes,
};
fs.writeFileSync(path.join(OUT, 'capture.json'), JSON.stringify(capture, null, 2));

const total = fs.readdirSync(path.join(OUT, 'textures')).reduce((s, f) => s + fs.statSync(path.join(OUT, 'textures', f)).size, 0);
console.log(`Wrote ${OUT} (${passes.length} passes, ${(total / 1024).toFixed(0)} KB of textures)`);

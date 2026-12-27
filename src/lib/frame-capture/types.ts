/**
 * Frame capture format, version 1 ("vivid-frame-capture").
 *
 * A capture is a folder:
 *   capture.json            this document
 *   textures/*.png          one PNG per snapshot (paths are relative to capture.json)
 *
 * Producer: VividRP `Tools > VividRP > Frame Capture` (Custom_URP/Editor/FrameCapture).
 * Consumer: src/components/react/frame-debugger/FrameDebugger.tsx.
 * Keep both sides in sync; bump `version` on breaking changes.
 */

export const CAPTURE_FORMAT = 'vivid-frame-capture';
export const CAPTURE_VERSION = 1;

export type PassType = 'raster' | 'compute' | 'unsafe' | 'graph';

export interface FrameCapture {
  format: typeof CAPTURE_FORMAT;
  version: typeof CAPTURE_VERSION;
  title?: string;
  description?: string;
  /** True when the data is generated for demonstration rather than captured from a renderer. */
  synthetic?: boolean;
  /** Hide from production /frame-debugger/ listings while the companion article is a draft. */
  draft?: boolean;
  /** ISO 8601 timestamp. */
  capturedAt: string;
  source: CaptureSource;
  /** Whole-frame GPU time, if measured. */
  frameGpuMs?: number;
  resources: CaptureResource[];
  /** In execution (graph) order. */
  passes: CapturePass[];
}

export interface CaptureSource {
  /** e.g. "VividRP". */
  pipeline: string;
  pipelineVersion?: string;
  unityVersion?: string;
  graphicsApi?: string;
  /** Render graph asset name. */
  graph?: string;
  scene?: string;
  camera: string;
  /** Camera target size in pixels. */
  width: number;
  height: number;
}

export type ResourceKind = 'texture' | 'buffer' | 'renderList' | 'accelerationStructure';

export interface CaptureResource {
  /** Unique within the capture; referenced by passes and snapshots. */
  id: string;
  /** Display name (graph port / resource name). */
  name: string;
  kind: ResourceKind;
  // Textures
  width?: number;
  height?: number;
  /** Slices for arrays / depth for 3D. */
  depth?: number;
  /** "Tex2D" | "Tex2DArray" | "Tex3D" | "Cube" | ... */
  dimension?: string;
  /** Unity GraphicsFormat name, e.g. "R16G16B16A16_SFloat", "D32_SFloat_S8_UInt". */
  format?: string;
  mipCount?: number;
  msaaSamples?: number;
  // Buffers
  count?: number;
  stride?: number;
  /** Imported from outside the graph (camera target, history, persistent). */
  imported?: boolean;
  /** Camera-owned history resource. */
  history?: boolean;
}

export interface CapturePass {
  /** Position in the graph (0-based, includes inactive passes). */
  index: number;
  name: string;
  type: PassType;
  /** Slash-separated tree path, e.g. "Lighting/Shadows". Empty or missing = top level. */
  group?: string;
  /** False when IsActive() returned false (bypass rules applied, nothing executed). */
  active: boolean;
  /** Culled by the render graph compiler. */
  culled?: boolean;
  asyncCompute?: boolean;
  /** Average GPU time of this pass. */
  gpuMs?: number;
  /** Resource ids. */
  reads: string[];
  writes: string[];
  /** Textures written by this pass, captured right after it executed. */
  snapshots: Snapshot[];
  /** C# type name of the pass. */
  passType?: string;
  /** Optional GPU debugger event ID or range, e.g. "EID 3239" or "EID 1155..1373". */
  eventId?: string;
  /** Number of draw calls or compute dispatches grouped in this step. */
  drawCount?: number;
  /** Draw geometry summary, e.g. "9,330 indices (3,110 tris)". */
  geometry?: string;
  /** Bound shader stages summary, e.g. "VS 6782 / PS 6783". */
  shaders?: string;
  /** Key pipeline state (blend, depth, stencil, MRT), e.g. "Stencil == 201, ZWrite Off". */
  renderState?: string;
  notes?: string;
}

/**
 * How PNG samples map back to texel values.
 *
 * - "srgb8":  8-bit RGBA. RGB are sRGB-encoded color, A is linear. Value = srgbToLinear(n).
 * - "linear": 8- or 16-bit PNG. Value per channel = n * scale[c] + bias[c], where n = sample / (2^bits − 1).
 *             Defaults scale = 1, bias = 0. Used for UNorm data, depth and signed/float data
 *             (the producer stores the range it measured in scale/bias).
 * - "rgbe":   8-bit RGBA, Radiance RGBE shared exponent for positive HDR color.
 *             Value = (m + 0.5) / 256 · 2^(E − 128) for m in R,G,B (E = A); A == 0 → 0. No alpha.
 */
export type SnapshotEncoding = 'srgb8' | 'linear' | 'rgbe';

export interface Snapshot {
  /** Resource id. */
  resource: string;
  /** PNG path relative to capture.json. */
  image: string;
  /** Image size; may be smaller than the resource if the producer downsampled. */
  width: number;
  height: number;
  encoding: SnapshotEncoding;
  /** For "linear": per-channel RGBA scale and bias. */
  scale?: [number, number, number, number];
  bias?: [number, number, number, number];
  /** Number of meaningful channels in the source format (1–4). Missing channels are 0 (alpha 1). */
  channels?: 1 | 2 | 3 | 4;
  /** Depth (or depth-stencil, depth part only) texture. */
  isDepth?: boolean;
  /** Rows are stored top-to-bottom (true) or bottom-to-top as in Unity texture memory (false). Default true. */
  topDown?: boolean;
  /** Measured per-channel min / max of the source values (after decode), for auto range. */
  min?: [number, number, number, number];
  max?: [number, number, number, number];
}

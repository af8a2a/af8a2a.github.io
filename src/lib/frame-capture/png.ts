/**
 * Minimal PNG decoder that keeps exact sample values.
 *
 * Browsers decode PNGs to 8-bit premultiplied RGBA when going through <img>/canvas, which destroys
 * 16-bit data and the color of fully transparent texels (common in G-buffers). Captures need the raw
 * samples, so we inflate and unfilter ourselves.
 *
 * Supports: color types 0 (gray), 2 (RGB), 4 (gray+alpha), 6 (RGBA); bit depth 8 or 16; no interlace.
 */

export interface DecodedPng {
  width: number;
  height: number;
  /** Samples per pixel: 1, 2, 3 or 4. */
  channels: 1 | 2 | 3 | 4;
  bitDepth: 8 | 16;
  /** Interleaved samples, rows top-to-bottom. Uint16Array for 16-bit images. */
  data: Uint8Array | Uint16Array;
}

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const CHANNELS: Record<number, 1 | 2 | 3 | 4> = { 0: 1, 2: 3, 4: 2, 6: 4 };

export async function decodePng(buffer: ArrayBuffer): Promise<DecodedPng> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  for (let i = 0; i < 8; i++) if (bytes[i] !== SIGNATURE[i]) throw new Error('Not a PNG file');

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  const idat: Uint8Array[] = [];

  let pos = 8;
  while (pos + 8 <= bytes.length) {
    const length = view.getUint32(pos);
    const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
    const data = bytes.subarray(pos + 8, pos + 8 + length);
    if (type === 'IHDR') {
      width = view.getUint32(pos + 8);
      height = view.getUint32(pos + 12);
      bitDepth = bytes[pos + 16];
      colorType = bytes[pos + 17];
      if (bytes[pos + 20] !== 0) throw new Error('Interlaced PNGs are not supported');
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + length;
  }

  const channels = CHANNELS[colorType];
  if (!channels) throw new Error(`Unsupported PNG color type ${colorType}`);
  if (bitDepth !== 8 && bitDepth !== 16) throw new Error(`Unsupported PNG bit depth ${bitDepth}`);

  const raw = await inflate(idat);
  const bpp = channels * (bitDepth / 8);
  const stride = width * bpp;
  if (raw.length < height * (stride + 1)) throw new Error('Truncated PNG data');

  const out = new Uint8Array(height * stride);
  unfilter(raw, out, width, height, bpp);

  if (bitDepth === 8) return { width, height, channels, bitDepth: 8, data: out };

  // PNG stores 16-bit samples big-endian.
  const samples = new Uint16Array(out.length / 2);
  for (let i = 0, j = 0; i < samples.length; i++, j += 2) samples[i] = (out[j] << 8) | out[j + 1];
  return { width, height, channels, bitDepth: 16, data: samples };
}

async function inflate(chunks: Uint8Array[]): Promise<Uint8Array> {
  // PNG IDAT is a zlib stream, which is what DecompressionStream('deflate') expects.
  const stream = new Blob(chunks as BlobPart[]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function unfilter(raw: Uint8Array, out: Uint8Array, width: number, height: number, bpp: number) {
  const stride = width * bpp;
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    const prev = dst - stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[dst + x - bpp] : 0;
      const b = y > 0 ? out[prev + x] : 0;
      const c = x >= bpp && y > 0 ? out[prev + x - bpp] : 0;
      let v = raw[src + x];
      switch (filter) {
        case 0:
          break;
        case 1:
          v += a;
          break;
        case 2:
          v += b;
          break;
        case 3:
          v += (a + b) >> 1;
          break;
        case 4: {
          const p = a + b - c;
          const pa = Math.abs(p - a);
          const pb = Math.abs(p - b);
          const pc = Math.abs(p - c);
          v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
          break;
        }
        default:
          throw new Error(`Bad PNG filter type ${filter}`);
      }
      out[dst + x] = v & 0xff;
    }
  }
}

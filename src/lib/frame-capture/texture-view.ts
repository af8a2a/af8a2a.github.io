import type { DecodedTexture } from './decode';

export type DisplayMode = 'color' | 'range';
export type DiffMode = 'off' | 'highlight' | 'abs';

export interface ViewParams {
  /** RGBA channel toggles. */
  mask: [boolean, boolean, boolean, boolean];
  /** color: linear × 2^EV, then sRGB. range: (v − min) / (max − min), shown as-is. */
  mode: DisplayMode;
  /** Compare current texture against previous step's snapshot of the same resource. */
  diffMode: DiffMode;
  exposureEV: number;
  rangeMin: number;
  rangeMax: number;
  /** Device pixels per texel. */
  scale: number;
  /** Device-pixel position of the texture's top-left corner within the canvas. */
  offsetX: number;
  offsetY: number;
}

const VS = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uTex;
uniform sampler2D uPrevTex;
uniform int uHasTex;
uniform int uHasPrev;
uniform int uDiffMode;
uniform ivec2 uSize;
uniform vec2 uCanvas;
uniform vec2 uOffset;
uniform float uScale;
uniform vec4 uMask;
uniform int uMode;
uniform float uExposure;
uniform vec2 uRange;
out vec4 outColor;

vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

bool texelChanged(ivec2 ipx, float eps) {
  ivec2 c = clamp(ipx, ivec2(0), uSize - ivec2(1));
  vec4 a = texelFetch(uTex, c, 0);
  vec4 b = texelFetch(uPrevTex, c, 0);
  vec4 d = abs(a - b) * uMask;
  return max(max(d.r, d.g), max(d.b, d.a)) > eps;
}

void main() {
  vec2 frag = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y);
  vec2 px = (frag - uOffset) / uScale;
  vec3 bg = vec3(0.055, 0.063, 0.078);
  if (uHasTex == 0 || px.x < 0.0 || px.y < 0.0 || px.x >= float(uSize.x) || px.y >= float(uSize.y)) {
    outColor = vec4(bg, 1.0);
    return;
  }

  ivec2 ipx = ivec2(px);
  vec4 t = texelFetch(uTex, ipx, 0);
  if (any(isnan(t)) || any(isinf(t))) {
    outColor = vec4(1.0, 0.0, 1.0, 1.0); // NaN / Inf -> magenta, like most GPU debuggers
    return;
  }

  int activeDiff = (uHasPrev == 1) ? uDiffMode : 0;
  vec4 sampleVal = t;
  if (activeDiff == 2) {
    vec4 prev = texelFetch(uPrevTex, ipx, 0);
    sampleVal = abs(t - prev);
  }

  float span = max(uRange.y - uRange.x, 1e-20);
  vec4 v = activeDiff == 2
    ? (uMode == 0 ? sampleVal * uExposure : sampleVal / span)
    : (uMode == 0 ? vec4(sampleVal.rgb * uExposure, sampleVal.a) : (sampleVal - uRange.x) / span);
  float count = dot(uMask, vec4(1.0));
  vec3 c;
  float alpha = 1.0;

  if (count == 1.0) {
    // A single channel is shown as grayscale.
    float g = dot(v, uMask);
    c = (uMode == 0 && uMask.a == 0.0) ? toSrgb(vec3(g)) : clamp(vec3(g), 0.0, 1.0);
  } else {
    c = v.rgb * uMask.rgb;
    c = uMode == 0 ? toSrgb(c) : clamp(c, 0.0, 1.0);
    if (uMask.a > 0.0 && activeDiff != 2) alpha = clamp(v.a, 0.0, 1.0);
  }

  // Checkerboard shows through where alpha is used.
  vec2 q = floor(frag / 8.0);
  vec3 checker = mod(q.x + q.y, 2.0) < 1.0 ? vec3(0.16) : vec3(0.22);
  c = mix(checker, c, alpha);

  // Single-step spotlight mode: dim unchanged pixels and outline newly modified pixels of this step.
  if (activeDiff == 1) {
    float eps = uMode == 0 ? 0.0005 : max(uRange.y - uRange.x, 1e-6) * 0.0005;
    bool changed = texelChanged(ipx, eps);
    if (!changed) {
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(luma), c, 0.25) * 0.22;
    } else {
      bool edge = !texelChanged(ipx + ivec2(1, 0), eps)
               || !texelChanged(ipx - ivec2(1, 0), eps)
               || !texelChanged(ipx + ivec2(0, 1), eps)
               || !texelChanged(ipx - ivec2(0, 1), eps);
      if (edge) c = mix(c, vec3(0.38, 0.86, 1.0), 0.48);
    }
  }

  // Pixel grid when zoomed in far enough to see individual texels.
  if (uScale >= 14.0) {
    vec2 f = fract(px) * uScale;
    if (f.x < 1.0 || f.y < 1.0) c *= 0.6;
  }
  outColor = vec4(c, 1.0);
}`;

/** WebGL2 viewer for float RGBA textures with optional previous-step delta comparison. */
export class TextureView {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private texture: WebGLTexture;
  private prevTexture: WebGLTexture;
  private size: [number, number] = [0, 0];
  private prevSize: [number, number] = [0, 0];
  private hasTex = false;
  private hasPrev = false;
  private loc: Record<string, WebGLUniformLocation | null> = {};

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader error');
      return s;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link error');
    this.program = program;
    for (const name of [
      'uTex',
      'uPrevTex',
      'uHasTex',
      'uHasPrev',
      'uDiffMode',
      'uSize',
      'uCanvas',
      'uOffset',
      'uScale',
      'uMask',
      'uMode',
      'uExposure',
      'uRange',
    ]) {
      this.loc[name] = gl.getUniformLocation(program, name);
    }

    this.vao = gl.createVertexArray()!;
    const initTex = () => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    this.texture = initTex();
    this.prevTexture = initTex();
  }

  setTexture(tex: DecodedTexture | null) {
    const gl = this.gl;
    this.hasTex = !!tex;
    if (!tex) return;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, tex.width, tex.height, 0, gl.RGBA, gl.FLOAT, tex.data);
    this.size = [tex.width, tex.height];
  }

  setPrevTexture(tex: DecodedTexture | null) {
    const gl = this.gl;
    this.hasPrev = !!tex;
    if (!tex) {
      this.prevSize = [0, 0];
      return;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.prevTexture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, tex.width, tex.height, 0, gl.RGBA, gl.FLOAT, tex.data);
    this.prevSize = [tex.width, tex.height];
  }

  render(p: ViewParams) {
    const { gl, loc } = this;
    const canDiff = this.hasTex && this.hasPrev && this.size[0] === this.prevSize[0] && this.size[1] === this.prevSize[1];
    const diffInt = p.diffMode === 'highlight' ? 1 : p.diffMode === 'abs' ? 2 : 0;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.prevTexture);
    gl.uniform1i(loc.uTex, 0);
    gl.uniform1i(loc.uPrevTex, 1);
    gl.uniform1i(loc.uHasTex, this.hasTex ? 1 : 0);
    gl.uniform1i(loc.uHasPrev, canDiff ? 1 : 0);
    gl.uniform1i(loc.uDiffMode, diffInt);
    gl.uniform2i(loc.uSize, this.size[0], this.size[1]);
    gl.uniform2f(loc.uCanvas, this.canvas.width, this.canvas.height);
    gl.uniform2f(loc.uOffset, p.offsetX, p.offsetY);
    gl.uniform1f(loc.uScale, p.scale);
    gl.uniform4f(loc.uMask, +p.mask[0], +p.mask[1], +p.mask[2], +p.mask[3]);
    gl.uniform1i(loc.uMode, p.mode === 'color' ? 0 : 1);
    gl.uniform1f(loc.uExposure, Math.pow(2, p.exposureEV));
    gl.uniform2f(loc.uRange, p.rangeMin, p.rangeMax);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  destroy() {
    const gl = this.gl;
    gl.deleteTexture(this.texture);
    gl.deleteTexture(this.prevTexture);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
  }
}

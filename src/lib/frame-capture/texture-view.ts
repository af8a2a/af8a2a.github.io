import type { DecodedTexture } from './decode';

export type DisplayMode = 'color' | 'range';

export interface ViewParams {
  /** RGBA channel toggles. */
  mask: [boolean, boolean, boolean, boolean];
  /** color: linear × 2^EV, then sRGB. range: (v − min) / (max − min), shown as-is. */
  mode: DisplayMode;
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
uniform int uHasTex;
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

void main() {
  vec2 frag = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y);
  vec2 px = (frag - uOffset) / uScale;
  vec3 bg = vec3(0.055, 0.063, 0.078);
  if (uHasTex == 0 || px.x < 0.0 || px.y < 0.0 || px.x >= float(uSize.x) || px.y >= float(uSize.y)) {
    outColor = vec4(bg, 1.0);
    return;
  }

  vec4 t = texelFetch(uTex, ivec2(px), 0);
  if (any(isnan(t)) || any(isinf(t))) {
    outColor = vec4(1.0, 0.0, 1.0, 1.0); // NaN / Inf -> magenta, like most GPU debuggers
    return;
  }

  vec4 v = uMode == 0 ? vec4(t.rgb * uExposure, t.a) : (t - uRange.x) / max(uRange.y - uRange.x, 1e-20);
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
    if (uMask.a > 0.0) alpha = clamp(v.a, 0.0, 1.0);
  }

  // Checkerboard shows through where alpha is used.
  vec2 q = floor(frag / 8.0);
  vec3 checker = mod(q.x + q.y, 2.0) < 1.0 ? vec3(0.16) : vec3(0.22);
  c = mix(checker, c, alpha);

  // Pixel grid when zoomed in far enough to see individual texels.
  if (uScale >= 14.0) {
    vec2 f = fract(px) * uScale;
    if (f.x < 1.0 || f.y < 1.0) c *= 0.6;
  }
  outColor = vec4(c, 1.0);
}`;

/** WebGL2 viewer for float RGBA textures. */
export class TextureView {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private texture: WebGLTexture;
  private size: [number, number] = [0, 0];
  private hasTex = false;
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
    for (const name of ['uTex', 'uHasTex', 'uSize', 'uCanvas', 'uOffset', 'uScale', 'uMask', 'uMode', 'uExposure', 'uRange']) {
      this.loc[name] = gl.getUniformLocation(program, name);
    }

    this.vao = gl.createVertexArray()!;
    this.texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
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

  render(p: ViewParams) {
    const { gl, loc } = this;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(loc.uTex, 0);
    gl.uniform1i(loc.uHasTex, this.hasTex ? 1 : 0);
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
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
  }
}

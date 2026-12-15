/**
 * Minimal full-screen shader renderer: WebGPU first, WebGL2 fallback.
 *
 * Both backends draw one full-screen triangle and expose the same uniform block,
 * an array of vec4f, so a demo only has to provide a WGSL and a GLSL fragment shader.
 *
 * WGSL contract:
 *   @group(0) @binding(0) var<uniform> U: array<vec4f, N>;   (or a struct of N vec4f)
 *   @fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f
 *   (`p.xy` is in pixels with the origin at the TOP-left)
 *
 * GLSL ES 3.0 contract:
 *   layout(std140) uniform Params { vec4 u[N]; };
 *   out vec4 outColor;   (`gl_FragCoord.xy` has its origin at the BOTTOM-left)
 */

export type Backend = 'webgpu' | 'webgl2';

export interface FullscreenRenderer {
  backend: Backend;
  /** Upload uniforms (length must be a multiple of 4) and draw one frame. */
  draw(uniforms: Float32Array): void;
  destroy(): void;
}

export interface ShaderSources {
  wgsl: string;
  glsl: string;
  /** Number of vec4 uniforms. */
  vec4Count: number;
}

const WGSL_VS = /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  return vec4f(p[i], 0.0, 1.0);
}
`;

const GLSL_VS = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

export async function createFullscreenRenderer(
  canvas: HTMLCanvasElement,
  src: ShaderSources,
  opts: { preferWebGL?: boolean } = {},
): Promise<FullscreenRenderer> {
  if (!opts.preferWebGL && 'gpu' in navigator) {
    try {
      const r = await createWebGPU(canvas, src);
      if (r) return r;
    } catch (err) {
      console.warn('[gfx] WebGPU init failed, falling back to WebGL2:', err);
    }
  }
  return createWebGL2(canvas, src);
}

async function createWebGPU(canvas: HTMLCanvasElement, src: ShaderSources): Promise<FullscreenRenderer | null> {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) return null;
  const device = await adapter.requestDevice();
  const context = canvas.getContext('webgpu');
  if (!context) return null;

  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'opaque' });

  const module = device.createShaderModule({ code: WGSL_VS + src.wgsl });
  const info = await module.getCompilationInfo();
  const errors = info.messages.filter((m) => m.type === 'error');
  if (errors.length) throw new Error(errors.map((m) => `${m.lineNum}:${m.linePos} ${m.message}`).join('\n'));

  const pipeline = await device.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module, entryPoint: 'vs' },
    fragment: { module, entryPoint: 'fs', targets: [{ format }] },
    primitive: { topology: 'triangle-list' },
  });

  const ubo = device.createBuffer({ size: src.vec4Count * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: ubo } }],
  });

  let lost = false;
  device.lost.then(() => (lost = true));

  return {
    backend: 'webgpu',
    draw(uniforms) {
      if (lost) return;
      device.queue.writeBuffer(ubo, 0, uniforms.buffer, uniforms.byteOffset, uniforms.byteLength);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          { view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
    },
    destroy() {
      ubo.destroy();
      context.unconfigure();
      device.destroy();
    },
  };
}

function createWebGL2(canvas: HTMLCanvasElement, src: ShaderSources): FullscreenRenderer {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
  if (!gl) throw new Error('Neither WebGPU nor WebGL2 is available in this browser.');

  const compile = (type: number, code: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, code);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader compile failed');
    return s;
  };
  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl.VERTEX_SHADER, GLSL_VS));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, src.glsl));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link failed');

  const blockIndex = gl.getUniformBlockIndex(program, 'Params');
  gl.uniformBlockBinding(program, blockIndex, 0);
  const ubo = gl.createBuffer();
  gl.bindBuffer(gl.UNIFORM_BUFFER, ubo);
  gl.bufferData(gl.UNIFORM_BUFFER, src.vec4Count * 16, gl.DYNAMIC_DRAW);
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo);
  const vao = gl.createVertexArray();

  return {
    backend: 'webgl2',
    draw(uniforms) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(program);
      gl.bindBuffer(gl.UNIFORM_BUFFER, ubo);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, uniforms);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    destroy() {
      gl.deleteBuffer(ubo);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    },
  };
}

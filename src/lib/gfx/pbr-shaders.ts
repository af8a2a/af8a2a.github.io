/**
 * Analytic sphere + floor lit by one directional light and a procedural environment.
 * Cook-Torrance GGX specular, Smith-Schlick G, Schlick Fresnel, Lambert diffuse,
 * split-sum IBL with Karis' analytic EnvBRDF approximation, ACES (Narkowicz) tonemap.
 *
 * Uniforms (3 × vec4):
 *   u[0] = (resolution.x, resolution.y, time, roughness)
 *   u[1] = (baseColor.rgb (linear), metallic)
 *   u[2] = (lightDir.xyz (towards light), exposure)
 */

export const PBR_VEC4_COUNT = 3;

export const pbrWGSL = /* wgsl */ `
@group(0) @binding(0) var<uniform> U: array<vec4f, 3>;

const PI = 3.14159265;

fn env(d: vec3f) -> vec3f {
  let t = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  var c = mix(vec3f(0.015, 0.016, 0.02), vec3f(0.09, 0.12, 0.17), t);
  // Overhead softbox and a warm side strip give the specular lobe something to reflect.
  c += vec3f(1.6) * smoothstep(0.82, 0.97, d.y);
  let side = normalize(vec3f(-0.9, 0.25, 0.35));
  c += vec3f(1.0, 0.78, 0.55) * 2.5 * pow(max(dot(d, side), 0.0), 48.0);
  return c;
}

fn irradiance(n: vec3f) -> vec3f {
  let up = max(n.y, 0.0);
  return mix(vec3f(0.025, 0.026, 0.03), vec3f(0.14, 0.17, 0.22), n.y * 0.5 + 0.5) + vec3f(0.35) * up * up;
}

fn envBRDFApprox(F0: vec3f, rough: f32, NoV: f32) -> vec3f {
  let c0 = vec4f(-1.0, -0.0275, -0.572, 0.022);
  let c1 = vec4f(1.0, 0.0425, 1.04, -0.04);
  let r = rough * c0 + c1;
  let a004 = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
  let AB = vec2f(-1.04, 1.04) * a004 + r.zw;
  return F0 * AB.x + AB.y;
}

fn aces(x: vec3f) -> vec3f {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
}

fn sphereShadow(p: vec3f, l: vec3f) -> f32 {
  let s = -dot(p, l);
  if (s < 0.0) { return 1.0; }
  let dist = length(p + s * l);
  return mix(0.25, 1.0, smoothstep(0.8, 1.35, dist));
}

fn shade(uv: vec2f) -> vec3f {
  let ro = vec3f(0.0, 0.45, 3.4);
  let fw = normalize(-ro);
  let rt = normalize(cross(fw, vec3f(0.0, 1.0, 0.0)));
  let up = cross(rt, fw);
  let rd = normalize(uv.x * rt + uv.y * up + 2.0 * fw);

  let l = normalize(U[2].xyz);
  let bg = env(rd) * 0.22 + vec3f(0.012);

  let b = dot(ro, rd);
  let h = b * b - (dot(ro, ro) - 1.0);
  if (h < 0.0) {
    if (rd.y >= 0.0) { return bg; }
    let tf = (-1.0 - ro.y) / rd.y;
    let p = ro + rd * tf;
    let ao = 1.0 - 0.6 * exp(-dot(p.xz, p.xz) * 1.5);
    let lit = max(l.y, 0.0) * sphereShadow(p, l) * 0.9 + 0.25;
    let floorCol = vec3f(0.06, 0.065, 0.075) * lit * ao;
    return mix(floorCol, bg, smoothstep(3.0, 10.0, tf));
  }

  let t = -b - sqrt(h);
  let p = ro + rd * t;
  let n = normalize(p);
  let v = -rd;

  let rough = clamp(U[0].w, 0.03, 1.0);
  let metal = clamp(U[1].w, 0.0, 1.0);
  let base = U[1].xyz;

  let hv = normalize(v + l);
  let NoV = max(dot(n, v), 1e-4);
  let NoL = max(dot(n, l), 0.0);
  let NoH = max(dot(n, hv), 0.0);
  let VoH = max(dot(v, hv), 0.0);

  let a = rough * rough;
  let a2 = a * a;
  let dd = NoH * NoH * (a2 - 1.0) + 1.0;
  let D = a2 / (PI * dd * dd);
  let k = (rough + 1.0) * (rough + 1.0) / 8.0;
  let G = (NoV / (NoV * (1.0 - k) + k)) * (NoL / (NoL * (1.0 - k) + k));
  let F0 = mix(vec3f(0.04), base, metal);
  let F = F0 + (vec3f(1.0) - F0) * pow(1.0 - VoH, 5.0);

  let spec = D * G * F / max(4.0 * NoV * NoL, 1e-4);
  let kd = (vec3f(1.0) - F) * (1.0 - metal);
  let lightCol = vec3f(1.0, 0.97, 0.92) * 3.0;
  var col = (kd * base / PI + spec) * lightCol * NoL;

  let r = reflect(-v, n);
  let prefiltered = mix(env(r), irradiance(r), smoothstep(0.0, 0.9, rough));
  col += prefiltered * envBRDFApprox(F0, rough, NoV);
  col += irradiance(n) * base * (1.0 - metal);
  return col;
}

fn hash(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(12.9898, 78.233))) * 43758.5453);
}

@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let res = U[0].xy;
  var uv = (pos.xy * 2.0 - res) / res.y;
  uv.y = -uv.y;
  var col = aces(shade(uv) * U[2].w);
  col = pow(col, vec3f(1.0 / 2.2));
  col += (hash(pos.xy) - 0.5) / 255.0;
  return vec4f(col, 1.0);
}
`;

export const pbrGLSL = /* glsl */ `#version 300 es
precision highp float;
layout(std140) uniform Params { vec4 u[3]; };
out vec4 outColor;

const float PI = 3.14159265;

vec3 env(vec3 d) {
  float t = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 c = mix(vec3(0.015, 0.016, 0.02), vec3(0.09, 0.12, 0.17), t);
  c += vec3(1.6) * smoothstep(0.82, 0.97, d.y);
  vec3 side = normalize(vec3(-0.9, 0.25, 0.35));
  c += vec3(1.0, 0.78, 0.55) * 2.5 * pow(max(dot(d, side), 0.0), 48.0);
  return c;
}

vec3 irradiance(vec3 n) {
  float up = max(n.y, 0.0);
  return mix(vec3(0.025, 0.026, 0.03), vec3(0.14, 0.17, 0.22), n.y * 0.5 + 0.5) + vec3(0.35) * up * up;
}

vec3 envBRDFApprox(vec3 F0, float rough, float NoV) {
  const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022);
  const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);
  vec4 r = rough * c0 + c1;
  float a004 = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
  vec2 AB = vec2(-1.04, 1.04) * a004 + r.zw;
  return F0 * AB.x + AB.y;
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

float sphereShadow(vec3 p, vec3 l) {
  float s = -dot(p, l);
  if (s < 0.0) return 1.0;
  float dist = length(p + s * l);
  return mix(0.25, 1.0, smoothstep(0.8, 1.35, dist));
}

vec3 shade(vec2 uv) {
  vec3 ro = vec3(0.0, 0.45, 3.4);
  vec3 fw = normalize(-ro);
  vec3 rt = normalize(cross(fw, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(rt, fw);
  vec3 rd = normalize(uv.x * rt + uv.y * up + 2.0 * fw);

  vec3 l = normalize(u[2].xyz);
  vec3 bg = env(rd) * 0.22 + vec3(0.012);

  float b = dot(ro, rd);
  float h = b * b - (dot(ro, ro) - 1.0);
  if (h < 0.0) {
    if (rd.y >= 0.0) return bg;
    float tf = (-1.0 - ro.y) / rd.y;
    vec3 p = ro + rd * tf;
    float ao = 1.0 - 0.6 * exp(-dot(p.xz, p.xz) * 1.5);
    float lit = max(l.y, 0.0) * sphereShadow(p, l) * 0.9 + 0.25;
    vec3 floorCol = vec3(0.06, 0.065, 0.075) * lit * ao;
    return mix(floorCol, bg, smoothstep(3.0, 10.0, tf));
  }

  float t = -b - sqrt(h);
  vec3 p = ro + rd * t;
  vec3 n = normalize(p);
  vec3 v = -rd;

  float rough = clamp(u[0].w, 0.03, 1.0);
  float metal = clamp(u[1].w, 0.0, 1.0);
  vec3 base = u[1].xyz;

  vec3 hv = normalize(v + l);
  float NoV = max(dot(n, v), 1e-4);
  float NoL = max(dot(n, l), 0.0);
  float NoH = max(dot(n, hv), 0.0);
  float VoH = max(dot(v, hv), 0.0);

  float a = rough * rough;
  float a2 = a * a;
  float dd = NoH * NoH * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * dd * dd);
  float k = (rough + 1.0) * (rough + 1.0) / 8.0;
  float G = (NoV / (NoV * (1.0 - k) + k)) * (NoL / (NoL * (1.0 - k) + k));
  vec3 F0 = mix(vec3(0.04), base, metal);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - VoH, 5.0);

  vec3 spec = D * G * F / max(4.0 * NoV * NoL, 1e-4);
  vec3 kd = (1.0 - F) * (1.0 - metal);
  vec3 lightCol = vec3(1.0, 0.97, 0.92) * 3.0;
  vec3 col = (kd * base / PI + spec) * lightCol * NoL;

  vec3 r = reflect(-v, n);
  vec3 prefiltered = mix(env(r), irradiance(r), smoothstep(0.0, 0.9, rough));
  col += prefiltered * envBRDFApprox(F0, rough, NoV);
  col += irradiance(n) * base * (1.0 - metal);
  return col;
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  vec2 res = u[0].xy;
  vec2 uv = (gl_FragCoord.xy * 2.0 - res) / res.y;
  vec3 col = aces(shade(uv) * u[2].w);
  col = pow(col, vec3(1.0 / 2.2));
  col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  outColor = vec4(col, 1.0);
}
`;

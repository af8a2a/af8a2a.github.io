/**
 * Real-time material sphere comparison:
 *   Left  = Standard Scene PBR (Cook-Torrance GGX, Lambert NoL, full-contrast L2 SH, 360° EnvBRDF, cavity SSAO)
 *   Right = GF2 Character Stylized PBR (PS 6774 / PS 6776 reconstructed from gf2_Lisbeth.rdc):
 *           - Row 0 (v = 0.125): Diffuse & SSS terminator Ramp LUT
 *           - Row 1 (v = 0.375): Peak-normalized GGX specular ((D*V)/(D_peak*V_peak)) Ramp LUT
 *           - Row 2 (v = 0.625): Light-side directional EnvBRDF rim Ramp LUT
 *           - Normalized-luminance L2 SH (preserves probe hue gradient, flattens shadow luminance drop)
 *           - Burley anisotropic GGX + Sheer Stocking Denier Fresnel (pow(NoV, p))
 *           - RT1.z >= 0.495 character SSAO exemption (casts floor GTAO without self-darkening) + adaptive outline
 *
 * Uniforms (6 × vec4f):
 *   U[0] = (res.x, res.y, time, roughness)
 *   U[1] = (baseColor.r, baseColor.g, baseColor.b, metallic)
 *   U[2] = (lightDir.x, lightDir.y, lightDir.z, exposure)
 *   U[3] = (presetId [0..4], anisotropy [-0.85..0.85], stockingStrength [0..1], splitPos [<0: side-by-side, 0..1: split])
 *   U[4] = (useDiffuseRamp, useSpecRamp, useRimRamp, useNormalizedSH)
 *   U[5] = (useFabricOptical, useAoExemptAndOutline, shapeMode [0: smooth, 1: pleated folds], channelView [0..3])
 */

export const GF2_PBR_VEC4_COUNT = 6;

export const gf2PbrWGSL = /* wgsl */ `
@group(0) @binding(0) var<uniform> U: array<vec4f, 6>;

const PI: f32 = 3.14159265;
const LUMA_WEIGHTS: vec3f = vec3f(0.212673, 0.715152, 0.072175);

// Measured 8-stop linear curves from gf2_Lisbeth.rdc 256x16 RGBA16F Ramp LUTs:
// Preset 0: Ramp 6594 (Body/Face Skin SSS)
const R0_SKIN = array<vec3f, 8>(
  vec3f(0.198, 0.099, 0.099), vec3f(0.354, 0.125, 0.125), vec3f(0.511, 0.173, 0.167), vec3f(0.774, 0.612, 0.536),
  vec3f(0.820, 0.737, 0.687), vec3f(0.875, 0.805, 0.774), vec3f(0.924, 0.883, 0.859), vec3f(0.974, 0.957, 0.949)
);
const R1_SKIN = array<vec3f, 8>(
  vec3f(0.000, 0.000, 0.000), vec3f(0.212, 0.130, 0.104), vec3f(0.421, 0.263, 0.208), vec3f(0.632, 0.394, 0.316),
  vec3f(0.843, 0.523, 0.421), vec3f(0.983, 0.652, 0.542), vec3f(0.983, 0.767, 0.694), vec3f(0.991, 0.883, 0.843)
);

// Preset 1: Ramp 6588 (White Puffy Sleeves / Ruffled Petticoat — cool lavender shadow tint)
const R0_CLOTH = array<vec3f, 8>(
  vec3f(0.142, 0.139, 0.184), vec3f(0.165, 0.155, 0.228), vec3f(0.265, 0.228, 0.315), vec3f(0.425, 0.365, 0.420),
  vec3f(0.595, 0.525, 0.565), vec3f(0.745, 0.665, 0.715), vec3f(0.855, 0.795, 0.835), vec3f(0.945, 0.915, 0.935)
);
const R1_CLOTH = array<vec3f, 8>(
  vec3f(0.000, 0.000, 0.000), vec3f(0.164, 0.180, 0.208), vec3f(0.437, 0.453, 0.476), vec3f(0.797, 0.797, 0.797),
  vec3f(0.836, 0.836, 0.836), vec3f(0.875, 0.875, 0.875), vec3f(0.916, 0.916, 0.916), vec3f(0.957, 0.957, 0.957)
);

// Preset 2: Ramp 3820/6586 (Thigh-High Leather Boots & Dark Armor — crisp cel step + warm copper sheen)
const R0_LEATHER = array<vec3f, 8>(
  vec3f(0.049, 0.049, 0.054), vec3f(0.058, 0.056, 0.064), vec3f(0.316, 0.289, 0.280), vec3f(0.431, 0.415, 0.415),
  vec3f(0.542, 0.536, 0.536), vec3f(0.659, 0.646, 0.646), vec3f(0.785, 0.785, 0.785), vec3f(0.920, 0.920, 0.920)
);
const R1_LEATHER = array<vec3f, 8>(
  vec3f(0.000, 0.000, 0.000), vec3f(0.140, 0.155, 0.185), vec3f(0.437, 0.425, 0.410), vec3f(0.820, 0.755, 0.665),
  vec3f(0.865, 0.815, 0.745), vec3f(0.905, 0.870, 0.820), vec3f(0.940, 0.920, 0.885), vec3f(0.980, 0.965, 0.945)
);

// Preset 3: Ramp 6590 (Sheer Stocking & Lace — soft rose-ivory specular + lifted shadow floor)
const R0_STOCKING = array<vec3f, 8>(
  vec3f(0.198, 0.190, 0.215), vec3f(0.280, 0.263, 0.288), vec3f(0.395, 0.365, 0.382), vec3f(0.515, 0.488, 0.492),
  vec3f(0.625, 0.598, 0.585), vec3f(0.735, 0.715, 0.695), vec3f(0.840, 0.825, 0.805), vec3f(0.940, 0.930, 0.920)
);
const R1_STOCKING = array<vec3f, 8>(
  vec3f(0.060, 0.055, 0.060), vec3f(0.263, 0.255, 0.285), vec3f(0.485, 0.442, 0.480), vec3f(0.760, 0.605, 0.645),
  vec3f(0.949, 0.735, 0.770), vec3f(0.965, 0.805, 0.835), vec3f(0.978, 0.875, 0.892), vec3f(0.990, 0.940, 0.955)
);

// Preset 4: Ramp 3778 (Rifle Blued-Steel Metal — thin-film iridescent specular ring in Row 1!)
const R0_METAL = array<vec3f, 8>(
  vec3f(0.035, 0.038, 0.045), vec3f(0.125, 0.128, 0.135), vec3f(0.260, 0.262, 0.270), vec3f(0.410, 0.412, 0.418),
  vec3f(0.545, 0.545, 0.550), vec3f(0.675, 0.675, 0.678), vec3f(0.805, 0.805, 0.805), vec3f(0.930, 0.930, 0.930)
);
const R1_METAL = array<vec3f, 8>(
  vec3f(0.000, 0.000, 0.000), vec3f(0.115, 0.135, 0.175), vec3f(0.320, 0.435, 0.680), vec3f(0.440, 0.760, 0.690),
  vec3f(0.920, 0.865, 0.490), vec3f(0.945, 0.695, 0.655), vec3f(0.915, 0.920, 0.930), vec3f(0.985, 0.985, 0.985)
);

// Row 2 (v = 0.625): sharp light-side EnvBRDF Fresnel step shared across GF2 character ramps
const R2_RIM = array<f32, 8>(0.0, 0.18, 0.94, 0.95, 0.96, 0.97, 0.98, 0.99);

fn evalCurve8(c0: vec3f, c1: vec3f, c2: vec3f, c3: vec3f, c4: vec3f, c5: vec3f, c6: vec3f, c7: vec3f, u: f32) -> vec3f {
  var arr = array<vec3f, 8>(c0, c1, c2, c3, c4, c5, c6, c7);
  let t = clamp(u, 0.0, 1.0) * 7.0;
  let i = i32(min(floor(t), 6.0));
  return mix(arr[i], arr[i + 1], t - f32(i));
}

fn sampleRow0(preset: i32, u: f32) -> vec3f {
  if (preset == 0) { var a = R0_SKIN; return evalCurve8(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], u); }
  if (preset == 1) { var a = R0_CLOTH; return evalCurve8(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], u); }
  if (preset == 2) { var a = R0_LEATHER; return evalCurve8(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], u); }
  if (preset == 3) { var a = R0_STOCKING; return evalCurve8(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], u); }
  var a = R0_METAL;
  return evalCurve8(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], u);
}

fn sampleRow1(preset: i32, u: f32) -> vec3f {
  if (preset == 0) { var a = R1_SKIN; return evalCurve8(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], u); }
  if (preset == 1) { var a = R1_CLOTH; return evalCurve8(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], u); }
  if (preset == 2) { var a = R1_LEATHER; return evalCurve8(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], u); }
  if (preset == 3) { var a = R1_STOCKING; return evalCurve8(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], u); }
  var a = R1_METAL;
  return evalCurve8(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], u);
}

fn sampleRow2(u: f32) -> f32 {
  var a = R2_RIM;
  let t = clamp(u, 0.0, 1.0) * 7.0;
  let i = i32(min(floor(t), 6.0));
  return mix(a[i], a[i + 1], t - f32(i));
}

// Barracks hangar environment cubemap & high-contrast L2 SH probe
fn envSky(d: vec3f) -> vec3f {
  let t = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  var c = mix(vec3f(0.014, 0.016, 0.022), vec3f(0.11, 0.15, 0.22), t);
  // Overhead hangar strip skylight + warm industrial side bay bounce
  c += vec3f(1.35, 1.45, 1.65) * smoothstep(0.78, 0.96, d.y);
  let bay = normalize(vec3f(-0.85, 0.22, 0.45));
  c += vec3f(1.15, 0.82, 0.52) * 2.1 * pow(max(dot(d, bay), 1e-4), 36.0);
  let coolRim = normalize(vec3f(0.80, 0.35, -0.45));
  c += vec3f(0.45, 0.65, 0.95) * 1.1 * pow(max(dot(d, coolRim), 1e-4), 24.0);
  return c;
}

fn evalHangarSH(n: vec3f) -> vec3f {
  // High-contrast top-lit hangar probe: bright cool zenith, warm left bounce, dark floor
  let skyWeight = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
  var sh = mix(vec3f(0.022, 0.020, 0.026), vec3f(0.24, 0.29, 0.38), skyWeight * skyWeight);
  sh += vec3f(0.09, 0.06, 0.035) * max(-n.x * 0.7 + n.z * 0.3, 0.0);
  sh += vec3f(0.03, 0.05, 0.085) * max(n.x * 0.7 - n.z * 0.3, 0.0);
  return max(sh, vec3f(0.001));
}

fn evalHangarAvgIrradiance() -> vec3f {
  // Isotropic mean (L0 + 0.3333 * L2_z) reconstructed per PS 6774 line 179
  return vec3f(0.168, 0.184, 0.222);
}

fn envBRDFTerms(rough: f32, NoV: f32) -> vec2f {
  let c0 = vec4f(-1.0, -0.0275, -0.572, 0.022);
  let c1 = vec4f(1.0, 0.0425, 1.04, -0.04);
  let r = rough * c0 + c1;
  let a004 = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
  // x = F0 scale, y = white grazing Fresnel bias (matches PS 6774 r11.yx)
  return vec2f(-1.04, 1.04) * a004 + r.zw;
}

fn smithJointApproxVis(NoL: f32, NoV: f32, a: f32) -> f32 {
  let oneMinusA = 1.0 - a;
  let termV = NoV * (NoL * oneMinusA + a);
  let termL = NoL * (NoV * oneMinusA + a);
  return min(0.5 / max(termV + termL, 1e-4), 1.0);
}

fn sphereShadow(p: vec3f, l: vec3f) -> f32 {
  let s = -dot(p, l);
  if (s < 0.0) { return 1.0; }
  let dist = length(p + s * l);
  return mix(0.18, 1.0, smoothstep(0.78, 1.32, dist));
}

fn aces(x: vec3f) -> vec3f {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
}

fn shadeView(uv: vec2f, stylized: bool) -> vec3f {
  let ro = vec3f(0.0, 0.36, 3.15);
  let fw = normalize(-ro);
  let camRight = normalize(cross(fw, vec3f(0.0, 1.0, 0.0)));
  let camUp = cross(camRight, fw);
  let rd = normalize(uv.x * camRight + uv.y * camUp + 2.05 * fw);

  let l = normalize(U[2].xyz);
  let bg = envSky(rd) * 0.20 + vec3f(0.013, 0.015, 0.020);

  let b = dot(ro, rd);
  let h = b * b - (dot(ro, ro) - 1.0);
  if (h < 0.0) {
    if (rd.y >= -1e-4) { return bg; }
    let tf = (-1.0 - ro.y) / rd.y;
    let fp = ro + rd * tf;
    // Notice: BOTH spheres cast real XeGTAO contact shadow onto the hangar floor!
    let floorGtao = 1.0 - 0.68 * exp(-dot(fp.xz, fp.xz) * 1.65);
    let floorLit = max(l.y, 0.0) * sphereShadow(fp, l) * 0.95 + 0.22;
    let checker = 0.92 + 0.08 * step(0.0, sin(fp.x * 3.0) * sin(fp.z * 3.0));
    let floorCol = vec3f(0.058, 0.064, 0.078) * checker * floorLit * floorGtao;
    return mix(floorCol, bg, smoothstep(2.8, 9.5, tf));
  }

  let t = -b - sqrt(h);
  let p = ro + rd * t;
  let nGeo = normalize(p);
  let v = -rd;

  let preset = i32(floor(U[3].x + 0.5));
  let rough = clamp(U[0].w, 0.05, 1.0);
  let metal = clamp(U[1].w, 0.0, 1.0);
  let baseInput = U[1].xyz;
  let shapeMode = U[5].z;
  let channelView = i32(floor(U[5].w + 0.5));

  let useDiffRamp = stylized && (U[4].x > 0.5);
  let useSpecRamp = stylized && (U[4].y > 0.5);
  let useRimRamp = stylized && (U[4].z > 0.5);
  let useNormSH = stylized && (U[4].w > 0.5);
  let useFabric = stylized && (U[5].x > 0.5);
  let useAoOutline = stylized && (U[5].y > 0.5);

  // Build spherical tangent frame (east-west X, north-south Y along leather/fabric grain)
  var tangent = normalize(cross(vec3f(0.0, 1.0, 0.0), nGeo));
  if (length(cross(vec3f(0.0, 1.0, 0.0), nGeo)) < 1e-3) {
    tangent = vec3f(1.0, 0.0, 0.0);
  }
  var bitangent = normalize(cross(nGeo, tangent));

  // Optional draped cloth / crevice normal perturbation + screen-space cavity AO
  var n = nGeo;
  var cavitySSAO = clamp(1.0 - 0.34 * smoothstep(-0.05, -0.95, nGeo.y), 0.52, 1.0);
  if (shapeMode > 0.5) {
    let phi = atan2(nGeo.x, nGeo.z);
    let mask = clamp(1.0 - nGeo.y * nGeo.y, 0.0, 1.0);
    let wave = sin(phi * 7.0 + nGeo.y * 2.4);
    let dWave = cos(phi * 7.0 + nGeo.y * 2.4);
    n = normalize(nGeo - tangent * (dWave * 0.30 * mask));
    tangent = normalize(tangent - n * dot(tangent, n));
    bitangent = normalize(cross(n, tangent));
    let foldOcc = 0.50 * pow(max(-wave * mask, 1e-5), 1.25);
    cavitySSAO = clamp(cavitySSAO - foldOcc, 0.22, 1.0);
  }

  let NoVGeo = max(dot(nGeo, v), 0.0);
  let NoV = max(dot(n, v), 1e-4);
  let NoL = max(dot(n, l), 0.0);
  let hv = normalize(v + l);
  let NoH = max(dot(n, hv), 0.0);
  let VoH = max(dot(v, hv), 1e-4);

  // PS 6776 / PS 6820 Sheer Stocking Denier Fresnel: center reveals warm skin, grazing thickens to fabric color
  var albedo = baseInput;
  let stocking = U[3].z;
  if (useFabric && stocking > 0.01) {
    let skinCore = vec3f(0.86, 0.67, 0.59);
    let fabricEdge = baseInput * 0.88 + vec3f(0.04);
    let denierFactor = pow(max(NoV, 1e-4), 1.65);
    let sheerColor = mix(fabricEdge, mix(baseInput, skinCore, 0.72), denierFactor);
    albedo = mix(baseInput, sheerColor, stocking);
  }

  let diffuseColor = albedo * (1.0 - metal);
  let F0 = mix(vec3f(0.04), albedo, metal);
  let om = max(1.0 - VoH, 0.0);
  let om2 = om * om;
  let F = F0 + (vec3f(1.0) - F0) * (om2 * om2 * om);

  // 1. Direct Diffuse: Standard Lambert NoL vs GF2 Row 0 (v = 0.125) Ramp
  // Note: divide Lambert by PI is folded into Unity directional light color (= PI * 1.05) so Ramp(u)=u matches 1:1
  let lightColor = vec3f(1.0, 0.97, 0.93) * 2.15;
  var diffTerm = vec3f(NoL);
  if (useDiffRamp) {
    diffTerm = sampleRow0(preset, NoL);
  }
  let directDiffuse = diffuseColor * diffTerm * lightColor;

  // 2. Direct Specular: Isotropic / Burley Anisotropic GGX + PS 6774 Row 1 Peak-Normalized Remapping
  let a = rough * rough;
  let aniso = select(0.0, U[3].y, useFabric);
  let ax = max(a * (1.0 + aniso), 0.002);
  let ay = max(a * (1.0 - aniso), 0.002);
  let XoH = dot(tangent, hv);
  let YoH = dot(bitangent, hv);
  let dAniso = (XoH * XoH) / (ax * ax) + (YoH * YoH) / (ay * ay) + NoH * NoH;
  let D = min(1.0 / (PI * ax * ay * max(dAniso * dAniso, 1e-6)), 2048.0);
  let Vis = smithJointApproxVis(NoL, NoV, a);

  var specLobe = vec3f(D * Vis) * F;
  if (useSpecRamp) {
    let DPeak = min(1.0 / (PI * ax * ay), 2048.0);
    let VisPeak = smithJointApproxVis(VoH, VoH, a);
    let uSpec = clamp((D * Vis) / max(DPeak * VisPeak, 1e-5), 0.0, 1.0);
    let rampSpec = sampleRow1(preset, uSpec);
    specLobe = min(DPeak * VisPeak * rampSpec, vec3f(10.0)) * F;
  }
  // PS 6774 line 255: specular is multiplied by diffuseatten / NoL ramp envelope so dark side has no light leak
  var specEnvelope = vec3f(NoL);
  if (useDiffRamp) {
    specEnvelope = diffTerm;
  }
  let directSpec = specLobe * specEnvelope * lightColor;

  // 3. Indirect Diffuse: Raw Hangar L2 SH vs PS 6774 Normalized-Luminance SH
  let rawSH = evalHangarSH(n);
  var sh = rawSH;
  if (useNormSH) {
    let avgIrr = evalHangarAvgIrradiance();
    let lumaSH = max(dot(rawSH, LUMA_WEIGHTS), 1e-3);
    let lumaAvg = dot(avgIrr, LUMA_WEIGHTS);
    sh = (rawSH / lumaSH) * lumaAvg;
  }
  let indirectDiffuse = diffuseColor * sh;

  // 4. Indirect Specular & Rim: 360° EnvBRDF vs PS 6774 Row 2 Light-Side Directional Rim
  let r = reflect(-v, n);
  let prefiltered = mix(envSky(r), evalHangarSH(r) * 1.35, smoothstep(0.0, 0.92, rough));
  let ab = envBRDFTerms(rough, NoV);
  var grazingRim = ab.y;
  if (useRimRamp) {
    let lProj = dot(l, camRight);
    let sideSign = select(-1.0, 1.0, lProj >= 0.0);
    let sideDir = camRight * sideSign;
    let uRim = clamp(ab.y * clamp(dot(n, sideDir), 0.0, 1.0) * 1.35, 0.0, 1.0);
    grazingRim = sampleRow2(uRim) * 0.55;
  }
  let indirectSpec = prefiltered * (F0 * ab.x + vec3f(grazingRim));

  // 5. Screen-Space Cavity / Contact AO: applied to Standard Scene PBR, exempted when RT1.z >= 0.495!
  let aoFactor = select(cavitySSAO, 1.0, useAoOutline);

  var col = vec3f(0.0);
  if (channelView == 1) {
    col = directDiffuse * aoFactor;
  } else if (channelView == 2) {
    col = directSpec;
  } else if (channelView == 3) {
    col = (indirectDiffuse + indirectSpec) * aoFactor;
  } else {
    col = (directDiffuse + indirectDiffuse) * aoFactor + directSpec + indirectSpec * mix(0.5, 1.0, aoFactor);
  }

  // Blend silhouette outline smoothly over outer 6% rim when enabled
  if (useAoOutline && NoVGeo < 0.21 && channelView == 0) {
    let lightSide = clamp(dot(normalize(vec2f(nGeo.x, nGeo.z) + vec2f(1e-4)), normalize(vec2f(l.x, l.z) + vec2f(1e-4))) * 0.5 + 0.5, 0.0, 1.0);
    let warmCoolOutline = mix(vec3f(0.11, 0.09, 0.13), vec3f(0.30, 0.20, 0.18), lightSide);
    let outlineCol = warmCoolOutline * (albedo * 0.75 + vec3f(0.12));
    col = mix(outlineCol, col, smoothstep(0.15, 0.21, NoVGeo));
  }

  return col;
}

fn drawRampOverlay(px: vec2f, res: vec2f, colIn: vec3f) -> vec3f {
  // Mini 3-row Ramp LUT swatch in bottom-right corner (Row 0, Row 1, Row 2)
  let scale = clamp(res.y / 420.0, 1.0, 2.2);
  let barW = floor(144.0 * scale + 0.5);
  let rowH = floor(9.0 * scale + 0.5);
  let totalH = rowH * 3.0;
  let pad = floor(12.0 * scale + 0.5);
  let x0 = res.x - barW - pad;
  let y0 = res.y - totalH - pad;

  if (px.x < x0 - 2.0 || px.x > x0 + barW + 2.0 || px.y < y0 - 2.0 || px.y > y0 + totalH + 2.0) {
    return colIn;
  }
  if (px.x < x0 || px.x > x0 + barW || px.y < y0 || px.y > y0 + totalH) {
    return vec3f(0.22, 0.25, 0.30);
  }
  let u = clamp((px.x - x0) / barW, 0.0, 1.0);
  let ry = px.y - y0;
  let preset = i32(floor(U[3].x + 0.5));
  var c = vec3f(u * 0.35);
  if (ry < rowH) {
    if (U[4].x > 0.5) { c = sampleRow0(preset, u); }
  } else if (ry < rowH * 2.0) {
    if (U[4].y > 0.5) { c = sampleRow1(preset, u); }
  } else {
    if (U[4].z > 0.5) { c = vec3f(sampleRow2(u)); }
  }
  // Row separator lines
  if (abs(ry - rowH) < 0.6 || abs(ry - rowH * 2.0) < 0.6) {
    c *= 0.25;
  }
  return pow(max(clamp(c, vec3f(0.0), vec3f(1.0)), vec3f(1e-5)), vec3f(1.0 / 2.2));
}

fn hash(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(12.9898, 78.233))) * 43758.5453);
}

@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let res = U[0].xy;
  let splitPos = U[3].w;
  var linearCol = vec3f(0.0);
  var dividerDist = 1e5;

  if (splitPos < 0.0) {
    // Side-by-side dual spheres
    let halfW = res.x * 0.5;
    let isRight = pos.x >= halfW;
    let localX = select(pos.x, pos.x - halfW, isRight);
    let halfRes = vec2f(halfW, res.y);
    let denom = min(halfRes.x * 1.14, halfRes.y);
    var uv = (vec2f(localX, pos.y) * 2.0 - halfRes) / max(denom, 1.0);
    uv.y = -uv.y;
    linearCol = shadeView(uv, isRight);
    dividerDist = abs(pos.x - halfW);
  } else {
    // 1:1 split-screen single centered sphere
    let splitX = clamp(splitPos, 0.04, 0.96) * res.x;
    let isRight = pos.x >= splitX;
    let denom = min(res.x * 0.85, res.y);
    var uv = (pos.xy * 2.0 - res) / max(denom, 1.0);
    uv.y = -uv.y;
    linearCol = shadeView(uv, isRight);
    dividerDist = abs(pos.x - splitX);
  }

  var col = pow(max(aces(linearCol * U[2].w), vec3f(1e-5)), vec3f(1.0 / 2.2));
  if (dividerDist < 1.0) {
    col = mix(col, vec3f(0.56, 0.71, 0.90), 0.75);
  }
  col = drawRampOverlay(pos.xy, res, col);
  col += (hash(pos.xy) - 0.5) / 255.0;
  return vec4f(col, 1.0);
}
`;

export const gf2PbrGLSL = /* glsl */ `#version 300 es
precision highp float;
layout(std140) uniform Params { vec4 u[6]; };
out vec4 outColor;

const float PI = 3.14159265;
const vec3 LUMA_WEIGHTS = vec3(0.212673, 0.715152, 0.072175);

const vec3 R0_SKIN[8] = vec3[8](
  vec3(0.198, 0.099, 0.099), vec3(0.354, 0.125, 0.125), vec3(0.511, 0.173, 0.167), vec3(0.774, 0.612, 0.536),
  vec3(0.820, 0.737, 0.687), vec3(0.875, 0.805, 0.774), vec3(0.924, 0.883, 0.859), vec3(0.974, 0.957, 0.949)
);
const vec3 R1_SKIN[8] = vec3[8](
  vec3(0.000, 0.000, 0.000), vec3(0.212, 0.130, 0.104), vec3(0.421, 0.263, 0.208), vec3(0.632, 0.394, 0.316),
  vec3(0.843, 0.523, 0.421), vec3(0.983, 0.652, 0.542), vec3(0.983, 0.767, 0.694), vec3(0.991, 0.883, 0.843)
);

const vec3 R0_CLOTH[8] = vec3[8](
  vec3(0.142, 0.139, 0.184), vec3(0.165, 0.155, 0.228), vec3(0.265, 0.228, 0.315), vec3(0.425, 0.365, 0.420),
  vec3(0.595, 0.525, 0.565), vec3(0.745, 0.665, 0.715), vec3(0.855, 0.795, 0.835), vec3(0.945, 0.915, 0.935)
);
const vec3 R1_CLOTH[8] = vec3[8](
  vec3(0.000, 0.000, 0.000), vec3(0.164, 0.180, 0.208), vec3(0.437, 0.453, 0.476), vec3(0.797, 0.797, 0.797),
  vec3(0.836, 0.836, 0.836), vec3(0.875, 0.875, 0.875), vec3(0.916, 0.916, 0.916), vec3(0.957, 0.957, 0.957)
);

const vec3 R0_LEATHER[8] = vec3[8](
  vec3(0.049, 0.049, 0.054), vec3(0.058, 0.056, 0.064), vec3(0.316, 0.289, 0.280), vec3(0.431, 0.415, 0.415),
  vec3(0.542, 0.536, 0.536), vec3(0.659, 0.646, 0.646), vec3(0.785, 0.785, 0.785), vec3(0.920, 0.920, 0.920)
);
const vec3 R1_LEATHER[8] = vec3[8](
  vec3(0.000, 0.000, 0.000), vec3(0.140, 0.155, 0.185), vec3(0.437, 0.425, 0.410), vec3(0.820, 0.755, 0.665),
  vec3(0.865, 0.815, 0.745), vec3(0.905, 0.870, 0.820), vec3(0.940, 0.920, 0.885), vec3(0.980, 0.965, 0.945)
);

const vec3 R0_STOCKING[8] = vec3[8](
  vec3(0.198, 0.190, 0.215), vec3(0.280, 0.263, 0.288), vec3(0.395, 0.365, 0.382), vec3(0.515, 0.488, 0.492),
  vec3(0.625, 0.598, 0.585), vec3(0.735, 0.715, 0.695), vec3(0.840, 0.825, 0.805), vec3(0.940, 0.930, 0.920)
);
const vec3 R1_STOCKING[8] = vec3[8](
  vec3(0.060, 0.055, 0.060), vec3(0.263, 0.255, 0.285), vec3(0.485, 0.442, 0.480), vec3(0.760, 0.605, 0.645),
  vec3(0.949, 0.735, 0.770), vec3(0.965, 0.805, 0.835), vec3(0.978, 0.875, 0.892), vec3(0.990, 0.940, 0.955)
);

const vec3 R0_METAL[8] = vec3[8](
  vec3(0.035, 0.038, 0.045), vec3(0.125, 0.128, 0.135), vec3(0.260, 0.262, 0.270), vec3(0.410, 0.412, 0.418),
  vec3(0.545, 0.545, 0.550), vec3(0.675, 0.675, 0.678), vec3(0.805, 0.805, 0.805), vec3(0.930, 0.930, 0.930)
);
const vec3 R1_METAL[8] = vec3[8](
  vec3(0.000, 0.000, 0.000), vec3(0.115, 0.135, 0.175), vec3(0.320, 0.435, 0.680), vec3(0.440, 0.760, 0.690),
  vec3(0.920, 0.865, 0.490), vec3(0.945, 0.695, 0.655), vec3(0.915, 0.920, 0.930), vec3(0.985, 0.985, 0.985)
);

const float R2_RIM[8] = float[8](0.0, 0.18, 0.94, 0.95, 0.96, 0.97, 0.98, 0.99);

vec3 sampleRow0(int preset, float val) {
  float t = clamp(val, 0.0, 1.0) * 7.0;
  int i = int(min(floor(t), 6.0));
  float f = t - float(i);
  if (preset == 0) return mix(R0_SKIN[i], R0_SKIN[i + 1], f);
  if (preset == 1) return mix(R0_CLOTH[i], R0_CLOTH[i + 1], f);
  if (preset == 2) return mix(R0_LEATHER[i], R0_LEATHER[i + 1], f);
  if (preset == 3) return mix(R0_STOCKING[i], R0_STOCKING[i + 1], f);
  return mix(R0_METAL[i], R0_METAL[i + 1], f);
}

vec3 sampleRow1(int preset, float val) {
  float t = clamp(val, 0.0, 1.0) * 7.0;
  int i = int(min(floor(t), 6.0));
  float f = t - float(i);
  if (preset == 0) return mix(R1_SKIN[i], R1_SKIN[i + 1], f);
  if (preset == 1) return mix(R1_CLOTH[i], R1_CLOTH[i + 1], f);
  if (preset == 2) return mix(R1_LEATHER[i], R1_LEATHER[i + 1], f);
  if (preset == 3) return mix(R1_STOCKING[i], R1_STOCKING[i + 1], f);
  return mix(R1_METAL[i], R1_METAL[i + 1], f);
}

float sampleRow2(float val) {
  float t = clamp(val, 0.0, 1.0) * 7.0;
  int i = int(min(floor(t), 6.0));
  return mix(R2_RIM[i], R2_RIM[i + 1], t - float(i));
}

vec3 envSky(vec3 d) {
  float t = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 c = mix(vec3(0.014, 0.016, 0.022), vec3(0.11, 0.15, 0.22), t);
  c += vec3(1.35, 1.45, 1.65) * smoothstep(0.78, 0.96, d.y);
  vec3 bay = normalize(vec3(-0.85, 0.22, 0.45));
  c += vec3(1.15, 0.82, 0.52) * 2.1 * pow(max(dot(d, bay), 1e-4), 36.0);
  vec3 coolRim = normalize(vec3(0.80, 0.35, -0.45));
  c += vec3(0.45, 0.65, 0.95) * 1.1 * pow(max(dot(d, coolRim), 1e-4), 24.0);
  return c;
}

vec3 evalHangarSH(vec3 n) {
  float skyWeight = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 sh = mix(vec3(0.022, 0.020, 0.026), vec3(0.24, 0.29, 0.38), skyWeight * skyWeight);
  sh += vec3(0.09, 0.06, 0.035) * max(-n.x * 0.7 + n.z * 0.3, 0.0);
  sh += vec3(0.03, 0.05, 0.085) * max(n.x * 0.7 - n.z * 0.3, 0.0);
  return max(sh, vec3(0.001));
}

vec3 evalHangarAvgIrradiance() {
  return vec3(0.168, 0.184, 0.222);
}

vec2 envBRDFTerms(float rough, float NoV) {
  const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022);
  const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);
  vec4 r = rough * c0 + c1;
  float a004 = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
  return vec2(-1.04, 1.04) * a004 + r.zw;
}

float smithJointApproxVis(float NoL, float NoV, float a) {
  float oneMinusA = 1.0 - a;
  float termV = NoV * (NoL * oneMinusA + a);
  float termL = NoL * (NoV * oneMinusA + a);
  return min(0.5 / max(termV + termL, 1e-4), 1.0);
}

float sphereShadow(vec3 p, vec3 l) {
  float s = -dot(p, l);
  if (s < 0.0) return 1.0;
  float dist = length(p + s * l);
  return mix(0.18, 1.0, smoothstep(0.78, 1.32, dist));
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec3 shadeView(vec2 uv, bool stylized) {
  vec3 ro = vec3(0.0, 0.36, 3.15);
  vec3 fw = normalize(-ro);
  vec3 camRight = normalize(cross(fw, vec3(0.0, 1.0, 0.0)));
  vec3 camUp = cross(camRight, fw);
  vec3 rd = normalize(uv.x * camRight + uv.y * camUp + 2.05 * fw);

  vec3 l = normalize(u[2].xyz);
  vec3 bg = envSky(rd) * 0.20 + vec3(0.013, 0.015, 0.020);

  float b = dot(ro, rd);
  float h = b * b - (dot(ro, ro) - 1.0);
  if (h < 0.0) {
    if (rd.y >= -1e-4) return bg;
    float tf = (-1.0 - ro.y) / rd.y;
    vec3 fp = ro + rd * tf;
    float floorGtao = 1.0 - 0.68 * exp(-dot(fp.xz, fp.xz) * 1.65);
    float floorLit = max(l.y, 0.0) * sphereShadow(fp, l) * 0.95 + 0.22;
    float checker = 0.92 + 0.08 * step(0.0, sin(fp.x * 3.0) * sin(fp.z * 3.0));
    vec3 floorCol = vec3(0.058, 0.064, 0.078) * checker * floorLit * floorGtao;
    return mix(floorCol, bg, smoothstep(2.8, 9.5, tf));
  }

  float t = -b - sqrt(h);
  vec3 p = ro + rd * t;
  vec3 nGeo = normalize(p);
  vec3 v = -rd;

  int preset = int( floor(u[3].x + 0.5) );
  float rough = clamp(u[0].w, 0.05, 1.0);
  float metal = clamp(u[1].w, 0.0, 1.0);
  vec3 baseInput = u[1].xyz;
  float shapeMode = u[5].z;
  int channelView = int( floor(u[5].w + 0.5) );

  bool useDiffRamp = stylized && (u[4].x > 0.5);
  bool useSpecRamp = stylized && (u[4].y > 0.5);
  bool useRimRamp = stylized && (u[4].z > 0.5);
  bool useNormSH = stylized && (u[4].w > 0.5);
  bool useFabric = stylized && (u[5].x > 0.5);
  bool useAoOutline = stylized && (u[5].y > 0.5);

  vec3 upAxis = vec3(0.0, 1.0, 0.0);
  vec3 cUp = cross(upAxis, nGeo);
  vec3 tangent = length(cUp) < 1e-3 ? vec3(1.0, 0.0, 0.0) : normalize(cUp);
  vec3 bitangent = normalize(cross(nGeo, tangent));

  vec3 n = nGeo;
  float cavitySSAO = clamp(1.0 - 0.34 * smoothstep(-0.05, -0.95, nGeo.y), 0.52, 1.0);
  if (shapeMode > 0.5) {
    float phi = atan(nGeo.x, nGeo.z);
    float mask = clamp(1.0 - nGeo.y * nGeo.y, 0.0, 1.0);
    float wave = sin(phi * 7.0 + nGeo.y * 2.4);
    float dWave = cos(phi * 7.0 + nGeo.y * 2.4);
    n = normalize(nGeo - tangent * (dWave * 0.30 * mask));
    tangent = normalize(tangent - n * dot(tangent, n));
    bitangent = normalize(cross(n, tangent));
    float foldOcc = 0.50 * pow(max(-wave, 0.0) * mask + 1e-5, 1.25);
    cavitySSAO = clamp(cavitySSAO - foldOcc, 0.22, 1.0);
  }

  float NoVGeo = max(dot(nGeo, v), 0.0);
  float NoV = max(dot(n, v), 1e-4);
  float NoL = max(dot(n, l), 0.0);
  vec3 hv = normalize(v + l);
  float NoH = max(dot(n, hv), 0.0);
  float VoH = max(dot(v, hv), 1e-4);

  vec3 albedo = baseInput;
  float stocking = u[3].z;
  if (useFabric && stocking > 0.01) {
    vec3 skinCore = vec3(0.86, 0.67, 0.59);
    vec3 fabricEdge = baseInput * 0.88 + vec3(0.04);
    float denierFactor = pow(max(NoV, 1e-4), 1.65);
    vec3 sheerColor = mix(fabricEdge, mix(baseInput, skinCore, 0.72), denierFactor);
    albedo = mix(baseInput, sheerColor, stocking);
  }

  vec3 diffuseColor = albedo * (1.0 - metal);
  vec3 F0 = mix(vec3(0.04), albedo, metal);
  float om = max(1.0 - VoH, 0.0);
  float om2 = om * om;
  vec3 F = F0 + (1.0 - F0) * (om2 * om2 * om);

  vec3 lightColor = vec3(1.0, 0.97, 0.93) * 2.15;
  vec3 diffTerm = useDiffRamp ? sampleRow0(preset, NoL) : vec3(NoL);
  vec3 directDiffuse = diffuseColor * diffTerm * lightColor;

  float a = rough * rough;
  float aniso = useFabric ? u[3].y : 0.0;
  float ax = max(a * (1.0 + aniso), 0.002);
  float ay = max(a * (1.0 - aniso), 0.002);
  float XoH = dot(tangent, hv);
  float YoH = dot(bitangent, hv);
  float dAniso = (XoH * XoH) / (ax * ax) + (YoH * YoH) / (ay * ay) + NoH * NoH;
  float D = min(1.0 / (PI * ax * ay * max(dAniso * dAniso, 1e-6)), 2048.0);
  float Vis = smithJointApproxVis(NoL, NoV, a);

  vec3 specLobe = vec3(D * Vis) * F;
  if (useSpecRamp) {
    float DPeak = min(1.0 / (PI * ax * ay), 2048.0);
    float VisPeak = smithJointApproxVis(VoH, VoH, a);
    float uSpec = clamp((D * Vis) / max(DPeak * VisPeak, 1e-5), 0.0, 1.0);
    vec3 rampSpec = sampleRow1(preset, uSpec);
    specLobe = min(DPeak * VisPeak * rampSpec, vec3(10.0)) * F;
  }
  vec3 specEnvelope = useDiffRamp ? diffTerm : vec3(NoL);
  vec3 directSpec = specLobe * specEnvelope * lightColor;

  vec3 rawSH = evalHangarSH(n);
  vec3 sh = rawSH;
  if (useNormSH) {
    vec3 avgIrr = evalHangarAvgIrradiance();
    float lumaSH = max(dot(rawSH, LUMA_WEIGHTS), 1e-3);
    float lumaAvg = dot(avgIrr, LUMA_WEIGHTS);
    sh = (rawSH / lumaSH) * lumaAvg;
  }
  vec3 indirectDiffuse = diffuseColor * sh;

  vec3 r = reflect(-v, n);
  vec3 prefiltered = mix(envSky(r), evalHangarSH(r) * 1.35, smoothstep(0.0, 0.92, rough));
  vec2 ab = envBRDFTerms(rough, NoV);
  float grazingRim = ab.y;
  if (useRimRamp) {
    float lProj = dot(l, camRight);
    float sideSign = lProj >= 0.0 ? 1.0 : -1.0;
    vec3 sideDir = camRight * sideSign;
    float uRim = clamp(ab.y * clamp(dot(n, sideDir), 0.0, 1.0) * 1.35, 0.0, 1.0);
    grazingRim = sampleRow2(uRim) * 0.55;
  }
  vec3 indirectSpec = prefiltered * (F0 * ab.x + vec3(grazingRim));

  float aoFactor = useAoOutline ? 1.0 : cavitySSAO;

  vec3 col;
  if (channelView == 1) {
    col = directDiffuse * aoFactor;
  } else if (channelView == 2) {
    col = directSpec;
  } else if (channelView == 3) {
    col = (indirectDiffuse + indirectSpec) * aoFactor;
  } else {
    col = (directDiffuse + indirectDiffuse) * aoFactor + directSpec + indirectSpec * mix(0.5, 1.0, aoFactor);
  }

  if (useAoOutline && NoVGeo < 0.21 && channelView == 0) {
    float lightSide = clamp(dot(normalize(vec2(nGeo.x, nGeo.z) + vec2(1e-4)), normalize(vec2(l.x, l.z) + vec2(1e-4))) * 0.5 + 0.5, 0.0, 1.0);
    vec3 warmCoolOutline = mix(vec3(0.11, 0.09, 0.13), vec3(0.30, 0.20, 0.18), lightSide);
    vec3 outlineCol = warmCoolOutline * (albedo * 0.75 + vec3(0.12));
    col = mix(outlineCol, col, smoothstep(0.15, 0.21, NoVGeo));
  }

  return col;
}

vec3 drawRampOverlay(vec2 pxTopDown, vec2 res, vec3 colIn) {
  float scale = clamp(res.y / 420.0, 1.0, 2.2);
  float barW = floor(144.0 * scale + 0.5);
  float rowH = floor(9.0 * scale + 0.5);
  float totalH = rowH * 3.0;
  float pad = floor(12.0 * scale + 0.5);
  float x0 = res.x - barW - pad;
  float y0 = res.y - totalH - pad;

  if (pxTopDown.x < x0 - 2.0 || pxTopDown.x > x0 + barW + 2.0 || pxTopDown.y < y0 - 2.0 || pxTopDown.y > y0 + totalH + 2.0) {
    return colIn;
  }
  if (pxTopDown.x < x0 || pxTopDown.x > x0 + barW || pxTopDown.y < y0 || pxTopDown.y > y0 + totalH) {
    return vec3(0.22, 0.25, 0.30);
  }
  float uVal = clamp((pxTopDown.x - x0) / barW, 0.0, 1.0);
  float ry = pxTopDown.y - y0;
  int preset = int(floor(u[3].x + 0.5));
  vec3 c;
  if (ry < rowH) {
    c = (u[4].x > 0.5) ? sampleRow0(preset, uVal) : vec3(uVal * 0.35);
  } else if (ry < rowH * 2.0) {
    c = (u[4].y > 0.5) ? sampleRow1(preset, uVal) : vec3(uVal * 0.35);
  } else {
    c = (u[4].z > 0.5) ? vec3(sampleRow2(uVal)) : vec3(uVal * 0.35);
  }
  if (abs(ry - rowH) < 0.6 || abs(ry - rowH * 2.0) < 0.6) {
    c *= 0.25;
  }
  return pow(max(clamp(c, 0.0, 1.0), vec3(1e-5)), vec3(1.0 / 2.2));
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  vec2 res = u[0].xy;
  vec2 posTop = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y);
  float splitPos = u[3].w;
  vec3 linearCol = vec3(0.0);
  float dividerDist = 1e5;

  if (splitPos < 0.0) {
    float halfW = res.x * 0.5;
    bool isRight = posTop.x >= halfW;
    float localX = isRight ? (posTop.x - halfW) : posTop.x;
    vec2 halfRes = vec2(halfW, res.y);
    float denom = min(halfRes.x * 1.14, halfRes.y);
    vec2 uv = (vec2(localX, gl_FragCoord.y) * 2.0 - halfRes) / max(denom, 1.0);
    linearCol = shadeView(uv, isRight);
    dividerDist = abs(posTop.x - halfW);
  } else {
    float splitX = clamp(splitPos, 0.04, 0.96) * res.x;
    bool isRight = posTop.x >= splitX;
    float denom = min(res.x * 0.85, res.y);
    vec2 uv = (gl_FragCoord.xy * 2.0 - res) / max(denom, 1.0);
    linearCol = shadeView(uv, isRight);
    dividerDist = abs(posTop.x - splitX);
  }

  vec3 col = pow(max(aces(linearCol * u[2].w), vec3(1e-5)), vec3(1.0 / 2.2));
  if (dividerDist < 1.0) {
    col = mix(col, vec3(0.56, 0.71, 0.90), 0.75);
  }
  col = drawRampOverlay(posTop, res, col);
  col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  outColor = vec4(col, 1.0);
}
`;

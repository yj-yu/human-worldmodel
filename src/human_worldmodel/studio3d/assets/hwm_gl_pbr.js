(function (root) {
  'use strict';

  const MathLib = (root && root.HWMStudio && root.HWMStudio.Math)
    || (typeof require === 'function' ? require('./hwm_math.js') : null);

  const MATERIAL_MODES = Object.freeze({
    PBR_STANDARD: 0,
    DERMAL_SSS: 1,
    MUSCLE_STRIATED: 2,
    BONE_CORTICAL: 3,
    ORGAN_PARENCHYMA: 4,
    FEM_VON_MISES: 5,
    NEURAL_CONNECTOME: 6,
    CELL_MEMBRANE_GLASS: 7,
    CELL_ORGANELLE: 8,
    CELL_NUCLEUS: 9,
    PATHWAY_NODE: 10,
    PATHWAY_LINK: 11,
  });

  const VS_PBR_SOURCE = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUV;
layout(location = 3) in float aStress;

uniform mat4 uModel;
uniform mat4 uViewProj;
uniform mat3 uNormalMatrix;

uniform int uMaterialMode;
uniform float uTime;
uniform float uActivation;
uniform float uFemDeform;
uniform int uOrganPulseMode;
uniform float uHeartRateBpm;
uniform float uRespRateBpm;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUV;
out float vStress;
out vec3 vLocalPos;

void main() {
  vec3 pos = aPosition;
  vec3 nrm = normalize(aNormal);

  // Mode 2: Striated muscle belly contractile bulge pinned at tendon insertions (aUV.y = 0, 1)
  if (uMaterialMode == 2) {
    float belly = sin(clamp(aUV.y, 0.0, 1.0) * 3.14159265);
    float bulge = uActivation * 0.011 * belly * (0.85 + 0.15 * sin(uTime * 3.2 + aPosition.y * 8.0));
    pos += nrm * bulge * (0.4 + 0.6 * aStress);
  }

  // Mode 4: Physiological organ kinematics (1 = asymmetric cardiac systole, 2 = pulmonary breathing)
  if (uMaterialMode == 4) {
    if (uOrganPulseMode == 1) {
      float freq = clamp(uHeartRateBpm, 35.0, 210.0) / 60.0;
      float phase = fract(uTime * freq);
      float systole = exp(-pow((phase - 0.16) / 0.075, 2.0));
      float dicrotic = 0.22 * exp(-pow((phase - 0.36) / 0.09, 2.0));
      float squeeze = (systole + dicrotic) * (0.35 + 0.65 * clamp(aStress, 0.0, 1.0));
      pos.x *= (1.0 - 0.068 * squeeze);
      pos.z *= (1.0 - 0.062 * squeeze);
      pos.y *= (1.0 - 0.025 * squeeze);
    } else if (uOrganPulseMode == 2) {
      float rFreq = clamp(uRespRateBpm, 8.0, 48.0) / 60.0;
      float breath = 0.5 + 0.5 * sin(uTime * rFreq * 6.2831853);
      pos.x *= (1.0 + 0.048 * breath);
      pos.z *= (1.0 + 0.042 * breath);
      pos.y *= (1.0 + 0.022 * breath);
    }
  }

  // Mode 5: FEM axial compression + incompressible Poisson (nu = 0.42) radial bulge
  if (uMaterialMode == 5 && uFemDeform > 0.0001) {
    float eps = clamp(uFemDeform, 0.0, 0.36);
    float radial = 1.0 + 0.42 * eps * (0.45 + 0.55 * clamp(aStress, 0.0, 1.0));
    pos.y *= (1.0 - eps);
    pos.x *= radial;
    pos.z *= radial;
  }

  vec4 worldPos = uModel * vec4(pos, 1.0);
  vWorldPos = worldPos.xyz;
  vNormal = normalize(uNormalMatrix * nrm);
  vUV = aUV;
  vStress = aStress;
  vLocalPos = pos;

  gl_Position = uViewProj * worldPos;
}
`;

  const FS_PBR_SOURCE = `#version 300 es
precision highp float;
precision highp int;

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUV;
in float vStress;
in vec3 vLocalPos;

uniform vec3 uCameraPos;
uniform vec3 uBaseColor;
uniform vec3 uEmissiveColor;
uniform float uEmissiveIntensity;
uniform float uMetallic;
uniform float uRoughness;
uniform float uOpacity;
uniform float uClearcoat;
uniform float uScaleFade;
uniform float uHighlight;
uniform float uFloorY;

uniform int uMaterialMode;
uniform float uTime;
uniform float uActivation;
uniform float uFatigue;
uniform float uBoneTScore;
uniform float uLiverPdff;
uniform float uFemStressScale;
uniform float uFemDeform;
uniform float uNeuralDrive;
uniform float uCnsFatigue;

out vec4 fragColor;

const float PI = 3.14159265359;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float valueNoise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);
  return mix(nxy0, nxy1, f.z);
}

vec3 turboColormap(float t) {
  float x = clamp(t, 0.0, 1.0);
  const vec4 kRedVec4 = vec4(0.13572138, 4.61539260, -42.66032258, 132.13108234);
  const vec4 kGreenVec4 = vec4(0.09140261, 2.19418839, 4.84296658, -14.18503333);
  const vec4 kBlueVec4 = vec4(0.10667330, 12.64194608, -60.58204836, 110.36276771);
  const vec2 kRedVec2 = vec2(-152.94239396, 59.28637943);
  const vec2 kGreenVec2 = vec2(4.27729857, 2.82956604);
  const vec2 kBlueVec2 = vec2(-89.90310912, 27.34824973);
  vec4 v4 = vec4(1.0, x, x * x, x * x * x);
  vec2 v2 = v4.zw * v4.z;
  return clamp(vec3(
    dot(v4, kRedVec4) + dot(v2, kRedVec2),
    dot(v4, kGreenVec4) + dot(v2, kGreenVec2),
    dot(v4, kBlueVec4) + dot(v2, kBlueVec2)
  ), 0.0, 1.0);
}

float distributionGGX(vec3 N, vec3 H, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float NdotH = max(dot(N, H), 0.0);
  float NdotH2 = NdotH * NdotH;
  float denom = (NdotH2 * (a2 - 1.0) + 1.0);
  return a2 / max(PI * denom * denom, 0.0001);
}

float geometrySchlickGGX(float NdotV, float roughness) {
  float r = roughness + 1.0;
  float k = (r * r) / 8.0;
  return NdotV / max(NdotV * (1.0 - k) + k, 0.0001);
}

float geometrySmith(vec3 N, vec3 V, vec3 L, float roughness) {
  float NdotV = max(dot(N, V), 0.0);
  float NdotL = max(dot(N, L), 0.0);
  return geometrySchlickGGX(NdotV, roughness) * geometrySchlickGGX(NdotL, roughness);
}

vec3 fresnelSchlick(float cosTheta, vec3 F0) {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

vec3 evalStudioIBL(vec3 R, float rough) {
  vec3 sky = mix(vec3(0.035, 0.055, 0.095), vec3(0.14, 0.21, 0.31), clamp(R.y * 0.5 + 0.5, 0.0, 1.0));
  float specExp = mix(42.0, 4.0, rough * rough);
  float overhead = pow(max(dot(R, normalize(vec3(0.0, 0.96, 0.28))), 0.0), specExp);
  float keyBox = pow(max(dot(R, normalize(vec3(0.58, 0.65, 0.49))), 0.0), specExp * 0.8);
  float rimBox = pow(max(dot(R, normalize(vec3(-0.35, 0.45, -0.82))), 0.0), specExp * 0.7);
  return sky
    + vec3(0.95, 0.97, 1.00) * overhead * 0.68
    + vec3(1.00, 0.94, 0.86) * keyBox * 0.58
    + vec3(0.45, 0.88, 1.00) * rimBox * 0.52;
}

vec3 evalDirectLight(vec3 N, vec3 V, vec3 L, vec3 radiance, vec3 albedo, float metallic, float rough, float clearcoat, float wrapFactor, vec3 sssTint) {
  vec3 H = normalize(V + L);
  float rawNdotL = dot(N, L);
  float NdotL = max(rawNdotL, 0.0);
  float NdotV = max(dot(N, V), 0.001);

  vec3 F0 = mix(vec3(0.04), albedo, metallic);
  float D = distributionGGX(N, H, rough);
  float G = geometrySmith(N, V, L, rough);
  vec3 F = fresnelSchlick(max(dot(H, V), 0.0), F0);

  vec3 spec = (D * G * F) / max(4.0 * NdotV * NdotL, 0.001);
  vec3 kD = (vec3(1.0) - F) * (1.0 - metallic);
  vec3 diff = kD * albedo / PI;

  vec3 color = (diff + spec) * radiance * NdotL;

  if (wrapFactor > 0.001) {
    float wrapDiff = clamp((rawNdotL + wrapFactor) / (1.0 + wrapFactor), 0.0, 1.0);
    float backScatter = pow(clamp(dot(V, -L + N * 0.35), 0.0, 1.0), 3.0) * wrapFactor;
    color += sssTint * albedo * radiance * (max(0.0, wrapDiff - NdotL) * 0.55 + backScatter * 0.42);
  }

  if (clearcoat > 0.01) {
    float Dc = distributionGGX(N, H, 0.14);
    float Fc = 0.04 + 0.96 * pow(1.0 - max(dot(H, V), 0.0), 5.0);
    color += vec3(Dc * Fc * clearcoat * 0.32) * radiance * NdotL;
  }

  return color;
}

vec3 acesFilmic(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) {
    N = -N;
  }
  vec3 V = normalize(uCameraPos - vWorldPos);
  float NdotV = max(dot(N, V), 0.001);
  float fresnelRim = pow(1.0 - NdotV, 2.2);

  vec3 albedo = uBaseColor;
  float rough = clamp(uRoughness, 0.06, 0.98);
  float metal = clamp(uMetallic, 0.0, 1.0);
  float clearcoat = clamp(uClearcoat, 0.0, 1.0);
  float alpha = clamp(uOpacity * uScaleFade, 0.0, 1.0);
  vec3 emissive = uEmissiveColor * uEmissiveIntensity;
  float wrapFactor = 0.0;
  vec3 sssTint = vec3(0.85, 0.35, 0.29);

  if (uMaterialMode == 0) {
    // Standard PBR + subtle studio floor metric rings encoded in vStress
    if (vStress > 0.05) {
      emissive += vec3(0.18, 0.58, 0.85) * vStress * 0.42;
    }
  } else if (uMaterialMode == 1) {
    // Dermal subsurface scattering & Fresnel silhouette transparency
    wrapFactor = 0.62;
    sssTint = vec3(0.847, 0.353, 0.290); // #D85A4A hemoglobin tint
    rough = clamp(uRoughness, 0.30, 0.55);
    clearcoat = max(clearcoat, 0.22);
    float pore = valueNoise3(vWorldPos * 62.0);
    albedo = mix(albedo * 0.94, albedo * 1.05, pore);
    emissive += vec3(0.24, 0.52, 0.72) * pow(1.0 - NdotV, 2.6) * 0.28;
    alpha = mix(alpha * 0.34, min(alpha * 1.45, 0.88), pow(1.0 - NdotV, 1.85));
  } else if (uMaterialMode == 2) {
    // Striated skeletal muscle fibers + silvery tendons + fatigue thermal ramp
    float fiber = 0.5 + 0.5 * sin(vUV.x * 165.0 + valueNoise3(vWorldPos * 28.0) * 3.5);
    float microBundle = 0.5 + 0.5 * sin(vUV.x * 46.0);
    float tendonMask = smoothstep(0.14, 0.02, vUV.y) + smoothstep(0.86, 0.98, vUV.y);
    tendonMask = clamp(tendonMask, 0.0, 1.0);
    vec3 restedColor = mix(albedo * 0.76, albedo * 1.12, fiber * 0.65 + microBundle * 0.35);
    vec3 fatiguedColor = vec3(0.92, 0.54, 0.16);
    float fatHeat = clamp(uFatigue * (0.35 + 0.65 * vStress), 0.0, 1.0);
    vec3 muscleCol = mix(restedColor, fatiguedColor, fatHeat * 0.78);
    albedo = mix(muscleCol, vec3(0.83, 0.81, 0.77), tendonMask * 0.82);
    rough = mix(mix(0.36, 0.26, uActivation), 0.52, tendonMask);
    clearcoat = mix(0.28, 0.08, tendonMask);
    wrapFactor = 0.30;
    emissive += mix(vec3(0.55, 0.12, 0.08), vec3(0.96, 0.48, 0.12), fatHeat) * (uActivation * 0.18 + fatHeat * 0.32) * (1.0 - tendonMask);
  } else if (uMaterialMode == 3) {
    // Cortical ivory bone with BMD T-score porosity & micro-grain
    float grain = valueNoise3(vWorldPos * 42.0) * 0.65 + valueNoise3(vWorldPos * 115.0) * 0.35;
    float osteoFactor = clamp((-uBoneTScore) / 3.0, 0.0, 1.0);
    float pores = smoothstep(0.62 - osteoFactor * 0.22, 0.78, valueNoise3(vWorldPos * 95.0));
    albedo = mix(albedo * (0.90 + 0.16 * grain), albedo * 0.68, pores * (0.25 + 0.55 * osteoFactor));
    rough = clamp(uRoughness + osteoFactor * 0.22 + pores * 0.14, 0.32, 0.88);
    wrapFactor = 0.14;
    sssTint = vec3(0.86, 0.78, 0.62);
  } else if (uMaterialMode == 4) {
    // Wet serous organ parenchyma + optional hepatic PDFF steatosis color ramp
    rough = min(rough, 0.24);
    clearcoat = max(clearcoat, 0.80);
    wrapFactor = 0.38;
    if (uLiverPdff >= 0.0) {
      float pdffNorm = clamp((uLiverPdff - 3.0) / 19.0, 0.0, 1.0);
      vec3 healthyLiver = vec3(0.45, 0.15, 0.15);
      vec3 mildSteatosis = vec3(0.64, 0.34, 0.18);
      vec3 highSteatosis = vec3(0.84, 0.64, 0.24);
      vec3 steatotic = pdffNorm < 0.5
        ? mix(healthyLiver, mildSteatosis, pdffNorm * 2.0)
        : mix(mildSteatosis, highSteatosis, (pdffNorm - 0.5) * 2.0);
      float lobule = valueNoise3(vWorldPos * 48.0);
      albedo = mix(steatotic * 0.92, steatotic * 1.08, lobule);
      emissive += vec3(0.28, 0.16, 0.04) * pdffNorm * 0.22;
    } else {
      float surfaceTex = valueNoise3(vWorldPos * 36.0);
      albedo = mix(albedo * 0.90, albedo * 1.10, surfaceTex);
    }
  } else if (uMaterialMode == 5) {
    // Scientific FEM von Mises Turbo colormap + engineering contour isolines
    float sNorm = clamp(vStress * max(uFemStressScale, 0.15), 0.0, 1.0);
    vec3 turbo = turboColormap(sNorm);
    float isoFrac = fract(sNorm * 10.0);
    float isoLine = 1.0 - smoothstep(0.0, 0.06, min(isoFrac, 1.0 - isoFrac));
    albedo = mix(turbo, vec3(0.04, 0.06, 0.10), isoLine * 0.45);
    rough = 0.58;
    clearcoat = 0.06;
    emissive += turbo * (0.16 + 0.38 * pow(sNorm, 1.4));
  } else if (uMaterialMode == 6) {
    // Neural Connectome: uMetallic < 0.5 => translucent cortex with gyri/sulci AO; >= 0.5 => glowing DTI tracts
    if (metal < 0.5) {
      float gyri = clamp(vStress, 0.0, 1.0);
      albedo = mix(albedo * 0.55, albedo * 1.16, gyri);
      rough = 0.30;
      clearcoat = 0.55;
      emissive += vec3(0.20, 0.62, 0.94) * (fresnelRim * 0.58 + gyri * 0.14);
      alpha = mix(alpha * 0.52, min(alpha * 1.35, 0.92), pow(1.0 - NdotV, 1.6));
    } else {
      float speed = 0.65 + 1.15 * clamp(uNeuralDrive, 0.4, 1.5) * (1.0 - 0.45 * clamp(uCnsFatigue, 0.0, 1.0));
      float wave = fract(vUV.y * 2.5 - uTime * speed + vStress * 1.7);
      float pulse = exp(-pow((wave - 0.5) / 0.12, 2.0));
      float dim = 1.0 - 0.38 * clamp(uCnsFatigue, 0.0, 1.0);
      albedo = uBaseColor;
      rough = 0.20;
      metal = 0.15;
      emissive += uBaseColor * (0.35 + 1.45 * pulse) * dim + vec3(0.85, 0.96, 1.0) * pulse * 0.48 * dim;
    }
  } else if (uMaterialMode == 7) {
    // Glass-like membrane cutaway. The lipid heads catch more light than the sheets.
    float head = smoothstep(0.55, 0.8, vStress);
    float textureScale = valueNoise3(vWorldPos * 78.0);
    float ripple = valueNoise3(vWorldPos * 32.0);
    float edge = pow(1. - clamp(NdotV,0.,1.),1.8);
    albedo = mix(vec3(0.015,0.078,0.11),vec3(0.09,0.38,0.39),head);
    albedo *= .62+.38*textureScale+.15*ripple;
    rough = .26;
    clearcoat = .42;
    alpha *= mix(.032+.54*edge+.042*textureScale,1.,head);
    emissive = vec3(.018,.19,.25)*(.10+.9*edge+.2*head);
  } else if (uMaterialMode == 8) {
    // Cristae and organelles. The material tag on each vertex distinguishes
    // folded interiors from the outer membranes and ribosomes.
    float ridges=smoothstep(.74,.92,vStress);
    float variation=.82+.22*valueNoise3(113.*vWorldPos)+.14*valueNoise3(413.*vWorldPos);
    albedo = mix(uBaseColor, vec3(1.,.59,.17),ridges*.82)*variation;
    float inner=1.-smoothstep(.06,.32,abs(vStress-.50));
    albedo*=1.-.35*inner;
    rough=.31;
    clearcoat=.32;
    wrapFactor=.16;
    emissive *= .042+.09*ridges;
  } else if (uMaterialMode == 9) {
    float grain=valueNoise3(vWorldPos * 161.);
    float pore=smoothstep(.67,.8,valueNoise3(vWorldPos*80.));
    float core=step(.68,vStress);
    albedo=mix(uBaseColor*vec3(.89,.68,1.45),vec3(.72,.45,.93),core)*(.52+.5*grain+.27*pore);
    alpha *= mix(.29+.54*fresnelRim+.1*grain+.36*pore,1.,core);
    emissive*=.08;
    rough=.32;
    clearcoat=.22;
  } else if (uMaterialMode == 10) {
    float orbit=smoothstep(.92,1.,vStress);
    albedo=pow(uBaseColor,vec3(2.2))*.50;
    emissive=albedo*(.09+.44*fresnelRim+.26*uEmissiveIntensity+1.15*orbit);
    metal=.2;
    rough=.28;
    clearcoat=.36;
  } else if (uMaterialMode == 11) {
    float wave=fract(vUV.y-uTime*.55);
    float pulse=smoothstep(.78,.96,wave)*(1.-smoothstep(.96,1.,wave));
    vec3 hue=mix(vec3(.94,.27,.16),vec3(.13,.65,.84),step(.6,vStress));
    float dashed=mix(smoothstep(.16,.24,fract(vUV.y*13.)),1.,step(.6,vStress));
    fragColor=vec4(hue+vec3(.44)*pulse,(.50+.47*pulse)*dashed*alpha);
    return;
  }


  // 3-Point Clinical Studio + Crisp Teal Rim Lighting Rig
  vec3 Lkey  = normalize(vec3(0.55, 0.71, 0.44));
  vec3 Lfill = normalize(vec3(-0.79, 0.26, 0.55));
  vec3 Lrim  = normalize(vec3(0.24, 0.50, -0.83));

  vec3 Lo = vec3(0.0);
  Lo += evalDirectLight(N, V, Lkey,  vec3(1.00, 0.957, 0.902) * 2.55, albedo, metal, rough, clearcoat, wrapFactor, sssTint);
  Lo += evalDirectLight(N, V, Lfill, vec3(0.722, 0.831, 0.961) * 0.95, albedo, metal, rough, clearcoat, wrapFactor, sssTint);
  Lo += evalDirectLight(N, V, Lrim,  vec3(0.486, 0.910, 1.000) * 1.85, albedo, metal, rough, clearcoat, wrapFactor, sssTint);

  // Analytic Studio Softbox HDR IBL + floor contact AO
  vec3 R = reflect(-V, N);
  vec3 ibl = evalStudioIBL(R, rough);
  vec3 F0 = mix(vec3(0.04), albedo, metal);
  vec3 Fenv = fresnelSchlick(NdotV, F0);
  vec3 kDenv = (vec3(1.0) - Fenv) * (1.0 - metal);
  float hemi = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
  float floorAO = smoothstep(0.0, 0.28, max(0.0, vWorldPos.y - uFloorY));
  float ao = mix(0.68, 1.0, floorAO) * mix(0.75, 1.0, hemi);
  vec3 ambient = (kDenv * albedo * mix(vec3(0.07, 0.10, 0.16), vec3(0.22, 0.28, 0.38), hemi) + Fenv * ibl * (1.0 - rough * 0.55)) * ao;

  // Interactive selection highlight rim (preserve scientific FEM Turbo colormap fidelity)
  float selStrength = (uMaterialMode == 5) ? (0.25 * pow(1.0 - NdotV, 3.6)) : (0.35 + 1.15 * fresnelRim);
  vec3 selGlow = vec3(0.22, 0.84, 1.00) * uHighlight * selStrength;

  vec3 linearColor = ambient + Lo + emissive + selGlow;
  if (uMaterialMode >= 7) {
    linearColor = (ambient*.58 + Lo*.52 + emissive + selGlow*.27);
  }
  vec3 mapped = acesFilmic(linearColor);
  vec3 srgb = pow(max(mapped, vec3(0.0)), vec3(1.0 / 2.2));

  fragColor = vec4(srgb, alpha);
}
`;

  const VS_PARTICLE_SOURCE = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aInstPos;
layout(location = 3) in vec4 aInstColor;
layout(location = 4) in vec4 aInstParams;

uniform mat4 uModel;
uniform mat4 uViewProj;
uniform float uTime;
uniform float uScaleFade;

out vec3 vNormal;
out vec4 vColor;
out float vGlow;

void main() {
  float baseScale = aInstParams.x;
  float phase = aInstParams.y;
  float pulseAmp = aInstParams.z;
  float glowBoost = aInstParams.w;

  float pulse = 1.0 + pulseAmp * sin(uTime * 5.2 + phase);
  vec3 localPos = aInstPos + aPosition * (baseScale * pulse);
  vec4 worldPos = uModel * vec4(localPos, 1.0);

  vNormal = normalize(mat3(uModel) * aNormal);
  vColor = vec4(aInstColor.rgb, aInstColor.a * uScaleFade);
  vGlow = glowBoost;

  gl_Position = uViewProj * worldPos;
}
`;

  const FS_PARTICLE_SOURCE = `#version 300 es
precision highp float;
precision highp int;

in vec3 vNormal;
in vec4 vColor;
in float vGlow;

out vec4 fragColor;

void main() {
  vec3 N = normalize(vNormal);
  float core = 0.55 + 0.45 * max(dot(N, normalize(vec3(0.35, 0.72, 0.60))), 0.0);
  vec3 col = vColor.rgb * (core + 0.55 * vGlow);
  vec3 mapped = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
  fragColor = vec4(pow(mapped, vec3(1.0 / 2.2)), clamp(vColor.a, 0.0, 1.0));
}
`;

  function buildIcosphereSub0() {
    const t = (1.0 + Math.sqrt(5.0)) * 0.5;
    const baseVerts = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
    ];
    const verts = [];
    for (let i = 0; i < baseVerts.length; i++) {
      const v = baseVerts[i];
      const len = Math.hypot(v[0], v[1], v[2]);
      verts.push(v[0] / len, v[1] / len, v[2] / len);
    }
    const baseFaces = [
      0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11,
      1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
      3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9,
      4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
    ];
    const positions = new Float32Array(verts);
    return {
      positions,
      normals: new Float32Array(positions),
      indices: new Uint16Array(baseFaces),
    };
  }

  function generateCylindricalUVs(positions, bounds) {
    const nVerts = Math.floor(positions.length / 3);
    const uvs = new Float32Array(nVerts * 2);
    const minY = bounds.min[1];
    const spanY = Math.max(bounds.size[1], 1e-5);
    const cx = bounds.center[0];
    const cz = bounds.center[2];
    for (let i = 0; i < nVerts; i++) {
      const x = positions[i * 3] - cx;
      const y = positions[i * 3 + 1];
      const z = positions[i * 3 + 2] - cz;
      uvs[i * 2] = Math.atan2(z, x) / (Math.PI * 2.0) + 0.5;
      uvs[i * 2 + 1] = MathLib.clamp((y - minY) / spanY, 0.0, 1.0);
    }
    return uvs;
  }

  class PBRRenderer {
    constructor(canvas, opts) {
      this.canvas = canvas;
      this.opts = opts || {};
      this.gl = null;
      this.ctx2d = null;
      this.webgl2 = false;
      this.isFallback = false;
      this.contextLost = false;
      this.rendererName = 'uninitialized';
      this.shaderErrors = [];
      this.pbrProgram = null;
      this.pbrUniforms = {};
      this.particleProgram = null;
      this.particleUniforms = {};
      this.icoBase = buildIcosphereSub0();
      this.activeScale = 1;
      this.loadedMeshes = [];
      this.stats = {
        drawCalls: 0,
        triangleCount: 0,
        particleCount: 0,
        frameCount: 0,
        viewport: [0, 0],
      };
      this.onContextRestored = null;
      this._initContext();
    }

    _initContext() {
      if (!this.canvas || typeof this.canvas.getContext !== 'function') {
        this.webgl2 = false;
        this.isFallback = true;
        this.rendererName = 'headless-mock';
        return;
      }

      const gl = this.canvas.getContext('webgl2', {
        antialias: true,
        alpha: true,
        depth: true,
        preserveDrawingBuffer: true,
      });

      if (!gl) {
        this.webgl2 = false;
        this.isFallback = true;
        this.rendererName = 'canvas2d-fallback';
        this.ctx2d = this.canvas.getContext('2d');
        return;
      }

      this.gl = gl;
      this.webgl2 = true;
      this.isFallback = false;

      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      this.rendererName = dbg
        ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || gl.getParameter(gl.RENDERER))
        : String(gl.getParameter(gl.RENDERER) || 'WebGL2');

      // The anatomical atlas and body use their own programs. Only the
      // procedural scene needs these shaders, including the particle pass.
      this._programsPending = Boolean(this.opts.lazyPrograms);
      if (!this._programsPending) this._compilePrograms();

      if (typeof this.canvas.addEventListener === 'function') {
        this.canvas.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          this.contextLost = true;
        });
        this.canvas.addEventListener('webglcontextrestored', () => {
          this.contextLost = false;
          this._compilePrograms();
          if (typeof this.onContextRestored === 'function') {
            this.onContextRestored();
          }
        });
      }
    }

    _compileShader(type, source, label) {
      const gl = this.gl;
      const sh = gl.createShader(type);
      gl.shaderSource(sh, source);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh) || 'unknown shader compile error';
        this.shaderErrors.push(`${label}: ${log}`);
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    }

    _linkProgram(vsSrc, fsSrc, label) {
      const gl = this.gl;
      const vs = this._compileShader(gl.VERTEX_SHADER, vsSrc, `${label}.VS`);
      const fs = this._compileShader(gl.FRAGMENT_SHADER, fsSrc, `${label}.FS`);
      if (!vs || !fs) return null;
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        const log = gl.getProgramInfoLog(prog) || 'unknown link error';
        this.shaderErrors.push(`${label}.LINK: ${log}`);
        gl.deleteProgram(prog);
        return null;
      }
      return prog;
    }

    _compilePrograms() {
      const gl = this.gl;
      if (!gl) return;
      this._programsPending = false;
      this.shaderErrors = [];
      this.pbrProgram = this._linkProgram(VS_PBR_SOURCE, FS_PBR_SOURCE, 'PBR');
      this.particleProgram = this._linkProgram(VS_PARTICLE_SOURCE, FS_PARTICLE_SOURCE, 'Particle');

      if (this.pbrProgram) {
        const uNames = [
          'uModel', 'uViewProj', 'uNormalMatrix',
          'uCameraPos', 'uBaseColor', 'uEmissiveColor', 'uEmissiveIntensity',
          'uMetallic', 'uRoughness', 'uOpacity', 'uClearcoat', 'uScaleFade',
          'uHighlight', 'uFloorY',
          'uMaterialMode', 'uTime', 'uActivation', 'uFatigue', 'uBoneTScore',
          'uLiverPdff', 'uFemStressScale', 'uFemDeform', 'uOrganPulseMode',
          'uHeartRateBpm', 'uRespRateBpm', 'uNeuralDrive', 'uCnsFatigue',
        ];
        this.pbrUniforms = {};
        for (let i = 0; i < uNames.length; i++) {
          this.pbrUniforms[uNames[i]] = gl.getUniformLocation(this.pbrProgram, uNames[i]);
        }
      }

      if (this.particleProgram) {
        const pNames = ['uModel', 'uViewProj', 'uTime', 'uScaleFade'];
        this.particleUniforms = {};
        for (let i = 0; i < pNames.length; i++) {
          this.particleUniforms[pNames[i]] = gl.getUniformLocation(this.particleProgram, pNames[i]);
        }
      }
    }

    uploadMesh(geometry) {
      const positions = geometry.positions instanceof Float32Array
        ? geometry.positions
        : new Float32Array(geometry.positions);
      const vertexCount = Math.floor(positions.length / 3);
      const bounds = geometry.bounds || MathLib.computeBounds(positions);

      let indices = geometry.indices;
      if (!indices) {
        indices = vertexCount > 65535 ? new Uint32Array(vertexCount) : new Uint16Array(vertexCount);
        for (let i = 0; i < vertexCount; i++) indices[i] = i;
      } else if (!(indices instanceof Uint16Array) && !(indices instanceof Uint32Array)) {
        indices = vertexCount > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
      }
      const indexCount = indices.length;
      const triangleCount = Math.floor(indexCount / 3);

      const normals = geometry.normals && geometry.normals.length === positions.length
        ? (geometry.normals instanceof Float32Array ? geometry.normals : new Float32Array(geometry.normals))
        : MathLib.computeSmoothNormals(positions, indices);

      const uvs = geometry.uvs && geometry.uvs.length === vertexCount * 2
        ? (geometry.uvs instanceof Float32Array ? geometry.uvs : new Float32Array(geometry.uvs))
        : generateCylindricalUVs(positions, bounds);

      const hasStress = Boolean(geometry.stress && geometry.stress.length === vertexCount);
      const stress = hasStress
        ? (geometry.stress instanceof Float32Array ? geometry.stress : new Float32Array(geometry.stress))
        : null;

      if (!this.gl) {
        return {
          vao: null,
          buffers: [],
          indexCount,
          indexType: indices instanceof Uint32Array ? 5125 : 5123,
          vertexCount,
          triangleCount,
          hasStress,
          bounds,
        };
      }

      const gl = this.gl;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);

      const buffers = [];
      const bindBuf = (loc, data, size) => {
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
        buffers.push(buf);
      };

      bindBuf(0, positions, 3);
      bindBuf(1, normals, 3);
      bindBuf(2, uvs, 2);
      if (geometry.fibers) bindBuf(4, geometry.fibers, 4);
      if (hasStress) {
        bindBuf(3, stress, 1);
      } else {
        gl.disableVertexAttribArray(3);
        gl.vertexAttrib1f(3, 0.0);
      }

      const ebo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
      buffers.push(ebo);

      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);

      return {
        vao,
        buffers,
        indexCount,
        indexType: indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
        vertexCount,
        triangleCount,
        hasStress,
        bounds,
      };
    }

    uploadGeometry(geometry) {
      return this.uploadMesh(geometry);
    }

    disposeMesh(gpuMesh) {
      if (!gpuMesh || !this.gl) return;
      const gl = this.gl;
      if (gpuMesh.vao) gl.deleteVertexArray(gpuMesh.vao);
      if (gpuMesh.buffers) {
        for (let i = 0; i < gpuMesh.buffers.length; i++) {
          gl.deleteBuffer(gpuMesh.buffers[i]);
        }
      }
      gpuMesh.vao = null;
      gpuMesh.buffers = [];
    }

    createParticleSystem(maxCount) {
      const count = Math.max(1, maxCount | 0);
      const posData = new Float32Array(count * 3);
      const colorData = new Float32Array(count * 4);
      const paramData = new Float32Array(count * 4);

      const sys = {
        maxCount: count,
        activeCount: 0,
        posData,
        colorData,
        paramData,
        modelMatrix: MathLib.Mat4.identity(),
        scaleFade: 1.0,
        vao: null,
        posBuf: null,
        colorBuf: null,
        paramBuf: null,
        buffers: [],
        baseIndexCount: this.icoBase.indices.length,
        upload: () => this.updateParticleSystem(sys),
      };

      if (!this.gl) return sys;

      const gl = this.gl;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);

      const vPos = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vPos);
      gl.bufferData(gl.ARRAY_BUFFER, this.icoBase.positions, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

      const vNrm = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vNrm);
      gl.bufferData(gl.ARRAY_BUFFER, this.icoBase.normals, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

      const ebo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.icoBase.indices, gl.STATIC_DRAW);

      const posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, posData, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(2, 1);

      const colorBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, colorBuf);
      gl.bufferData(gl.ARRAY_BUFFER, colorData, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(3, 1);

      const paramBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, paramBuf);
      gl.bufferData(gl.ARRAY_BUFFER, paramData, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(4, 1);

      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);

      sys.vao = vao;
      sys.posBuf = posBuf;
      sys.colorBuf = colorBuf;
      sys.paramBuf = paramBuf;
      sys.buffers = [vPos, vNrm, ebo, posBuf, colorBuf, paramBuf];
      return sys;
    }

    updateParticleSystem(sys) {
      if (!this.gl || !sys || !sys.posBuf || sys.activeCount <= 0) return;
      const gl = this.gl;
      const n = Math.min(sys.activeCount, sys.maxCount);
      gl.bindBuffer(gl.ARRAY_BUFFER, sys.posBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, sys.posData.subarray(0, n * 3));
      gl.bindBuffer(gl.ARRAY_BUFFER, sys.colorBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, sys.colorData.subarray(0, n * 4));
      gl.bindBuffer(gl.ARRAY_BUFFER, sys.paramBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, sys.paramData.subarray(0, n * 4));
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }

    _syncCanvasSize() {
      if (!this.canvas) return [800, 600];
      const dpr = this.motionQuality || Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
      const cssW = this.canvas.clientWidth || this.canvas.width || 960;
      const cssH = this.canvas.clientHeight || this.canvas.height || 640;
      const targetW = Math.max(1, Math.round(cssW * dpr));
      const targetH = Math.max(1, Math.round(cssH * dpr));
      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
      }
      return [targetW, targetH];
    }

    _drawItem(item, viewProj, camPos, frameState) {
      const gl = this.gl;
      const u = this.pbrUniforms;
      const gpuMesh = item.gpuMesh;
      if (!gpuMesh || !gpuMesh.vao) return;

      const model = item.modelMatrix || MathLib.Mat4.identity();
      const normMat = MathLib.Mat4.normalMatrix3(model);
      const baseColor = item.baseColor || [0.75, 0.78, 0.82];
      const emissiveColor = item.emissiveColor || [0.0, 0.0, 0.0];

      gl.uniformMatrix4fv(u.uModel, false, model);
      gl.uniformMatrix4fv(u.uViewProj, false, viewProj);
      gl.uniformMatrix3fv(u.uNormalMatrix, false, normMat);
      gl.uniform3fv(u.uCameraPos, camPos);
      gl.uniform3fv(u.uBaseColor, baseColor);
      gl.uniform3fv(u.uEmissiveColor, emissiveColor);
      gl.uniform1f(u.uEmissiveIntensity, item.emissiveIntensity || 0.0);
      gl.uniform1f(u.uMetallic, item.metallic !== undefined ? item.metallic : 0.05);
      gl.uniform1f(u.uRoughness, item.roughness !== undefined ? item.roughness : 0.42);
      gl.uniform1f(u.uOpacity, item.opacity !== undefined ? item.opacity : 1.0);
      gl.uniform1f(u.uClearcoat, item.clearcoat !== undefined ? item.clearcoat : 0.15);
      gl.uniform1f(u.uScaleFade, item.scaleFade !== undefined ? item.scaleFade : 1.0);
      gl.uniform1f(u.uHighlight, item.highlight || 0.0);
      gl.uniform1f(u.uFloorY, frameState.floorY !== undefined ? frameState.floorY : 0.0);

      gl.uniform1i(u.uMaterialMode, item.materialMode | 0);
      gl.uniform1f(u.uTime, frameState.time || 0.0);
      gl.uniform1f(u.uActivation, item.activation !== undefined ? item.activation : 0.25);
      gl.uniform1f(u.uFatigue, item.fatigue !== undefined ? item.fatigue : 0.15);
      gl.uniform1f(u.uBoneTScore, item.boneTScore !== undefined ? item.boneTScore : 0.2);
      gl.uniform1f(u.uLiverPdff, item.liverPdff !== undefined ? item.liverPdff : -1.0);
      gl.uniform1f(u.uFemStressScale, item.femStressScale !== undefined ? item.femStressScale : 1.0);
      gl.uniform1f(u.uFemDeform, item.femDeform !== undefined ? item.femDeform : 0.0);
      gl.uniform1i(u.uOrganPulseMode, item.organPulseMode | 0);
      gl.uniform1f(u.uHeartRateBpm, item.heartRateBpm !== undefined ? item.heartRateBpm : 60.0);
      gl.uniform1f(u.uRespRateBpm, item.respRateBpm !== undefined ? item.respRateBpm : 14.0);
      gl.uniform1f(u.uNeuralDrive, item.neuralDrive !== undefined ? item.neuralDrive : 0.94);
      gl.uniform1f(u.uCnsFatigue, item.cnsFatigue !== undefined ? item.cnsFatigue : 0.20);

      gl.bindVertexArray(gpuMesh.vao);
      if (!gpuMesh.hasStress) {
        gl.vertexAttrib1f(3, 0.0);
      }

      if (item.twoPassTransparent && !item.doubleSided) {
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.FRONT);
        gl.drawElements(gl.TRIANGLES, gpuMesh.indexCount, gpuMesh.indexType, 0);
        gl.cullFace(gl.BACK);
        gl.drawElements(gl.TRIANGLES, gpuMesh.indexCount, gpuMesh.indexType, 0);
        this.stats.drawCalls += 2;
        this.stats.triangleCount += gpuMesh.triangleCount * 2;
      } else {
        if (item.doubleSided) {
          gl.disable(gl.CULL_FACE);
        } else {
          gl.enable(gl.CULL_FACE);
          gl.cullFace(gl.BACK);
        }
        gl.drawElements(gl.TRIANGLES, gpuMesh.indexCount, gpuMesh.indexType, 0);
        this.stats.drawCalls += 1;
        this.stats.triangleCount += gpuMesh.triangleCount;
      }
    }

    _renderCanvas2DFallback(frameState) {
      const [w, h] = this._syncCanvasSize();
      Object.assign(this.stats,{moving:false,drawCalls:0,triangleCount:0,cutTriangles:0,particleCount:0});
      this.stats.viewport = [w, h];
      this.stats.frameCount += 1;
      if (!this.ctx2d) return;
      const ctx = this.ctx2d;
      ctx.fillStyle = '#060A12';
      ctx.fillRect(0, 0, w, h);

      const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.45, Math.max(w, h) * 0.45);
      grad.addColorStop(0, '#13233E');
      grad.addColorStop(1, '#060A12');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.5, Math.min(w, h) * 0.24, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#E2E8F0';
      ctx.font = '600 18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('WebGL2 Unavailable — Canvas2D Diagnostic Mode', w * 0.5, h * 0.47);
      ctx.fillStyle = '#38BDF8';
      ctx.font = '14px ui-monospace, monospace';
      ctx.fillText(`Active Scale: L${frameState.activeScale || this.activeScale}`, w * 0.5, h * 0.53);
    }

    renderFrame(camera, drawItems, particleSystems, frameState) {
      const fs = frameState || {};
      if (fs.activeScale !== undefined) this.activeScale = fs.activeScale;
      if (fs.loadedMeshes) this.loadedMeshes = fs.loadedMeshes;

      if (this._programsPending && !this.contextLost) this._compilePrograms();
      if (!this.gl || this.contextLost || !this.pbrProgram) {
        this._renderCanvas2DFallback(fs);
        return;
      }

      const gl = this.gl;
      this.motionQuality=0;
      const [w, h] = this._syncCanvasSize();
      const aspect = Math.max(w / Math.max(h, 1), 1e-4);
      const viewProj = camera.getViewProjMatrix(aspect);
      const camPos = camera.getEyePosition();

      this.stats.drawCalls = 0;
      this.stats.triangleCount = 0;
      this.stats.particleCount = 0;
      this.stats.viewport = [w, h];
      this.stats.frameCount += 1;

      // CRITICAL: Restore depthMask before clearing!
      gl.viewport(0, 0, w, h);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      const opaque = [];
      const translucent = [];
      const additive = [];

      const items = drawItems || [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (!it || !it.gpuMesh) continue;
        const effOp = (it.opacity !== undefined ? it.opacity : 1.0) * (it.scaleFade !== undefined ? it.scaleFade : 1.0);
        if (effOp <= 0.004) continue;
        if (it.additive) {
          additive.push(it);
        } else if (effOp >= 0.985 && it.materialMode !== MATERIAL_MODES.DERMAL_SSS && it.materialMode !== MATERIAL_MODES.CELL_MEMBRANE_GLASS) {
          opaque.push(it);
        } else {
          const m = it.modelMatrix || MathLib.Mat4.identity();
          const c = it.gpuMesh.bounds ? it.gpuMesh.bounds.center : [0, 0, 0];
          const wc = MathLib.Vec3.transformMat4(c, m);
          const dx = camPos[0] - wc[0], dy = camPos[1] - wc[1], dz = camPos[2] - wc[2];
          translucent.push({ item: it, distSq: dx * dx + dy * dy + dz * dz });
        }
      }

      gl.useProgram(this.pbrProgram);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);

      // Pass 1: Opaque geometry
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      for (let i = 0; i < opaque.length; i++) {
        this._drawItem(opaque[i], viewProj, camPos, fs);
      }

      // Pass 2: Back-to-front sorted translucent geometry
      if (translucent.length > 0) {
        translucent.sort((a, b) => b.distSq - a.distSq);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        for (let i = 0; i < translucent.length; i++) {
          this._drawItem(translucent[i].item, viewProj, camPos, fs);
        }
      }

      // Pass 3: Additive emissive meshes + GPU instanced particles
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);

      for (let i = 0; i < additive.length; i++) {
        this._drawItem(additive[i], viewProj, camPos, fs);
      }

      const pSystems = particleSystems || [];
      if (this.particleProgram && pSystems.length > 0) {
        gl.useProgram(this.particleProgram);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        const pu = this.particleUniforms;
        gl.uniformMatrix4fv(pu.uViewProj, false, viewProj);
        gl.uniform1f(pu.uTime, fs.time || 0.0);

        for (let i = 0; i < pSystems.length; i++) {
          const ps = pSystems[i];
          if (!ps || !ps.vao || ps.activeCount <= 0 || ps.scaleFade <= 0.004) continue;
          gl.uniformMatrix4fv(pu.uModel, false, ps.modelMatrix);
          gl.uniform1f(pu.uScaleFade, ps.scaleFade);
          gl.bindVertexArray(ps.vao);
          gl.drawElementsInstanced(
            gl.TRIANGLES,
            ps.baseIndexCount,
            gl.UNSIGNED_SHORT,
            0,
            Math.min(ps.activeCount, ps.maxCount)
          );
          this.stats.drawCalls += 1;
          this.stats.particleCount += Math.min(ps.activeCount, ps.maxCount);
          this.stats.triangleCount += Math.floor(ps.baseIndexCount / 3) * Math.min(ps.activeCount, ps.maxCount);
        }
      }

      // Restore clean WebGL state
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
    }

    getDiagnostics() {
      return {
        renderer: this.rendererName,
        webgl2: this.webgl2,
        contextLost: this.contextLost,
        shaderErrors: this.shaderErrors.slice(),
        drawCalls: this.stats.drawCalls,
        activeScale: this.activeScale,
        loadedMeshes: this.loadedMeshes.slice(),
        triangleCount: this.stats.triangleCount,
        cutTriangles: this.stats.cutTriangles || 0,
        particleCount: this.stats.particleCount,
        viewport: this.stats.viewport.slice(),
        frameCount: this.stats.frameCount,
      };
    }
  }

  const API = {
    MATERIAL_MODES,
    VS_PBR_SOURCE,
    FS_PBR_SOURCE,
    VS_PARTICLE_SOURCE,
    FS_PARTICLE_SOURCE,
    PBRRenderer,
  };

  if (typeof root !== 'undefined' && root) {
    root.HWMStudio = root.HWMStudio || {};
    root.HWMStudio.PBR = API;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));

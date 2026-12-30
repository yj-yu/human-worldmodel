(function (root) {
  'use strict';

  const MathLib = (root && root.HWMStudio && root.HWMStudio.Math)
    || (typeof require === 'function' ? require('./hwm_math.js') : null);
  const PBR = (root && root.HWMStudio && root.HWMStudio.PBR)
    || (typeof require === 'function' ? require('./hwm_gl_pbr.js') : null);
  const Geom = (root && root.HWMStudio && root.HWMStudio.AnatomyGeom)
    || (typeof require === 'function' ? require('./hwm_anatomy_geom.js') : null);

  const M = PBR.MATERIAL_MODES;

  const CAMERA_PRESETS = Object.freeze({
    L1:           { scale: 1, subFocus: null,        label: 'L1 Full-Body Surface',     target: [0.00,  0.92,  0.00],  radius: 2.55, yaw: 0.22,  pitch: 0.08, fovDeg: 40, scaleBar: '1.0 m' },
    L2:           { scale: 2, subFocus: null,        label: 'L2 Musculoskeletal',       target: [0.00,  0.90,  0.00],  radius: 1.72, yaw: 0.34,  pitch: 0.10, fovDeg: 40, scaleBar: '0.5 m' },
    L3:           { scale: 3, subFocus: null,        label: 'L3 Organs & Hemodynamics', target: [0.00,  1.22,  0.02],  radius: 0.72, yaw: 0.20,  pitch: 0.06, fovDeg: 38, scaleBar: '10 cm' },
    L3_heart:     { scale: 3, subFocus: 'heart',     label: 'Heart & Aorta CFD',        target: [0.02,  1.30,  0.03],  radius: 0.32, yaw: 0.28,  pitch: 0.08, fovDeg: 36, scaleBar: '5 cm' },
    L3_liver:     { scale: 3, subFocus: 'liver',     label: 'Liver PDFF & Kidneys',     target: [-0.03, 1.16,  0.01],  radius: 0.40, yaw: -0.22, pitch: 0.05, fovDeg: 36, scaleBar: '5 cm' },
    L3_l4_l5_fem: { scale: 3, subFocus: 'l4_l5_fem', label: 'L4-L5 Disc FEM',           target: [0.00,  1.0125, -0.0365], radius: 0.18, yaw: 0.55,  pitch: 0.28, fovDeg: 35, scaleBar: '2 cm' },
    L3_knee_fem:  { scale: 3, subFocus: 'knee_fem',  label: 'Knee Cartilage FEM',       target: [0.095, 0.478,  0.010],   radius: 0.19, yaw: 0.42,  pitch: 0.58, fovDeg: 35, scaleBar: '2 cm' },
    L4:           { scale: 4, subFocus: null,        label: 'L4 Neural & Connectome',   target: [0.00,  1.56,  0.00],  radius: 0.48, yaw: 0.38,  pitch: 0.16, fovDeg: 38, scaleBar: '5 cm' },
    L5:           { scale: 5, subFocus: null,        label: 'L5 Cellular Micro-World',  target: [0.00,  0.00,  0.00],  radius: 0.92, yaw: 0.45,  pitch: 0.24, fovDeg: 40, scaleBar: '10 µm' },
  });

  const LAYER_DEFAULTS_BY_SCALE = Object.freeze({
    1: { skin: 0.62, skeleton: 0.45, muscles: 0.55, organs: 0.40, vasculature: 0.35, nervous: 0.25 },
    2: { skin: 0.10, skeleton: 1.00, muscles: 0.88, organs: 0.18, vasculature: 0.15, nervous: 0.20 },
    3: { skin: 0.06, skeleton: 0.30, muscles: 0.12, organs: 1.00, vasculature: 1.00, nervous: 0.12 },
    4: { skin: 0.08, skeleton: 0.24, muscles: 0.05, organs: 0.06, vasculature: 0.15, nervous: 1.00 },
    5: { skin: 0.00, skeleton: 0.00, muscles: 0.00, organs: 0.00, vasculature: 0.00, nervous: 0.00 },
  });

  const FEM_LAYER_OVERRIDE = Object.freeze({
    skin: 0.00, skeleton: 0.45, muscles: 0.05, organs: 0.08, vasculature: 0.08, nervous: 0.12,
  });

  const L5_PATHWAY_SPECS = Object.freeze([
    { id: 'insulin_receptor', componentId: 'pathway_insulin_receptor', labelEn: 'Insulin Receptor (INSR)', labelKo: '인슐린 수용체 (INSR)', pos: [-0.17,  0.14, 0.14], color: [0.13, 0.83, 0.93] },
    { id: 'glut4',            componentId: 'pathway_glut4',            labelEn: 'GLUT4 Glucose Transporter', labelKo: 'GLUT4 포도당 수송체', pos: [-0.15, -0.04, 0.19], color: [0.02, 0.71, 0.83] },
    { id: 'ampk',             componentId: 'pathway_ampk',             labelEn: 'AMPK Energy Sensor', labelKo: 'AMPK 에너지 센서', pos: [ 0.02, -0.13, 0.16], color: [0.20, 0.83, 0.60] },
    { id: 'mtor',             componentId: 'pathway_mtor',             labelEn: 'mTORC1 Anabolic Axis', labelKo: 'mTORC1 동화 경로', pos: [ 0.19,  0.11, 0.11], color: [0.38, 0.65, 0.98] },
    { id: 'nfkb',             componentId: 'pathway_nfkb',             labelEn: 'NF-κB Inflammatory Axis', labelKo: 'NF-κB 염증 경로', pos: [ 0.15, -0.05, 0.19], color: [0.97, 0.44, 0.44] },
    { id: 'nrf2',             componentId: 'pathway_nrf2',             labelEn: 'NRF2 Antioxidant Defense', labelKo: 'NRF2 항산화 방어', pos: [-0.07,  0.18, 0.14], color: [0.98, 0.75, 0.14] },
  ]);

  const L5_MITO_POSITIONS = Object.freeze([
    { pos: [-0.16, -0.06,  0.05], rot: [0.25,  0.40,  0.30] },
    { pos: [ 0.17, -0.08,  0.03], rot: [-0.20, -0.55, -0.25] },
    { pos: [-0.151, -0.172, 0.012], rot: [0.35,  0.80, -0.15] },
    { pos: [ 0.16,  0.15, -0.085], rot: [-0.15,  0.30,  0.40] },
  ]);

  function evalCubicSpline(pts, t) {
    const n = pts.length;
    if (n === 2) {
      return [
        MathLib.lerp(pts[0][0], pts[1][0], t),
        MathLib.lerp(pts[0][1], pts[1][1], t),
        MathLib.lerp(pts[0][2], pts[1][2], t),
      ];
    }
    const scaled = MathLib.clamp(t, 0.0, 1.0) * (n - 1);
    const i = Math.min(Math.floor(scaled), n - 2);
    const u = scaled - i;
    return [
      MathLib.lerp(pts[i][0], pts[i + 1][0], u),
      MathLib.lerp(pts[i][1], pts[i + 1][1], u),
      MathLib.lerp(pts[i][2], pts[i + 1][2], u),
    ];
  }

  function buildSpineGeometry() {
    const parts = [];
    // 24 articulated vertebrae (C1-C7, T1-T12, L1-L5) + 22 non-L4L5 intervertebral discs
    const specs = [];
    // Lumbar L5 -> L1 (y: 0.99 -> 1.14, lordosis)
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      specs.push({
        y: MathLib.lerp(0.995, 1.135, t),
        z: -0.040 + 0.010 * Math.sin(t * Math.PI),
        scale: 1.08 - 0.06 * t,
        region: 'lumbar',
      });
    }
    // Thoracic T12 -> T1 (y: 1.16 -> 1.43, kyphosis)
    for (let i = 0; i < 12; i++) {
      const t = i / 11;
      specs.push({
        y: MathLib.lerp(1.160, 1.430, t),
        z: -0.038 - 0.020 * Math.sin(t * Math.PI),
        scale: 0.98 - 0.14 * t,
        region: 'thoracic',
      });
    }
    // Cervical C7 -> C1 (y: 1.452 -> 1.555, cervical lordosis)
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      specs.push({
        y: MathLib.lerp(1.452, 1.555, t),
        z: -0.036 + 0.014 * Math.sin(t * Math.PI * 0.85),
        scale: 0.80 - 0.10 * t,
        region: 'cervical',
      });
    }

    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      const v = Geom.createVertebra(sp.scale, sp.region);
      parts.push(Geom.transformGeometry(v, { translate: [0.0, sp.y, sp.z] }));
      // Add subtle disc cushion between adjacent vertebrae EXCEPT L4-L5 (i === 0 -> 1, rendered by fem_l4_l5_disc)
      if (i > 0 && i !== 1) {
        const prev = specs[i - 1];
        const dy = (sp.y + prev.y) * 0.5;
        const dz = (sp.z + prev.z) * 0.5;
        const dRad = 0.015 * sp.scale;
        const disc = Geom.createCapsule([0, dy - 0.003, dz], [0, dy + 0.003, dz], dRad, dRad, 12, 2, {
          scaleX: 1.25,
          scaleZ: 0.95,
          stress: 0.2,
        });
        parts.push(disc);
      }
    }
    return Geom.mergeGeometries(parts);
  }

  function buildRibcageGeometry() {
    const parts = [];
    // 12 pairs of curved ribs
    for (let r = 0; r < 12; r++) {
      const t = r / 11;
      const yLevel = MathLib.lerp(1.425, 1.175, t);
      const halfW = 0.095 + 0.056 * Math.sin(t * Math.PI * 0.88 + 0.25);
      const depth = 0.088 + 0.022 * Math.sin(t * Math.PI * 0.9);
      const droop = 0.025 + 0.048 * t;
      parts.push(Geom.createRibPair(r, yLevel, halfW, depth, droop));
    }
    // Manubrium & Sternum
    const sternum = Geom.createLoftedSpline([
      { y: 1.245, cx: 0, cz: 0.102, rx: 0.010, rz: 0.006, stress: 0.2 },
      { y: 1.290, cx: 0, cz: 0.108, rx: 0.021, rz: 0.007, stress: 0.2 },
      { y: 1.375, cx: 0, cz: 0.104, rx: 0.022, rz: 0.007, stress: 0.2 },
      { y: 1.425, cx: 0, cz: 0.092, rx: 0.032, rz: 0.009, stress: 0.25 },
    ], 14, { verticalSubdivisions: 2 });
    parts.push(sternum);

    // Bilateral Clavicles & Scapulae
    for (let side = -1; side <= 1; side += 2) {
      parts.push(Geom.createTubeAlongBezier(
        [
          [side * 0.022, 1.425, 0.086],
          [side * 0.095, 1.438, 0.068],
          [side * 0.165, 1.448, 0.015],
          [side * 0.200, 1.445, -0.008],
        ],
        0.0072, 14, 8, { stress: 0.22 }
      ));
      // Scapular blade
      parts.push(Geom.transformGeometry(
        Geom.createDeformedSphere(0.064, 10, 14, (nx, ny) => ny < 0 ? 1.0 + ny * 0.45 : 1.0, () => 0.22),
        { translate: [side * 0.112, 1.365, -0.088], rotateXYZ: [0.10, side * 0.28, side * 0.16], scale: [0.82, 1.25, 0.18] }
      ));
    }
    return Geom.mergeGeometries(parts);
  }

  function buildPelvisGeometry() {
    const sacrum = Geom.createLoftedSpline([
      { y: 0.850, cx: 0, cz: -0.056, rx: 0.012, rz: 0.008, stress: 0.35 },
      { y: 0.905, cx: 0, cz: -0.054, rx: 0.036, rz: 0.016, stress: 0.40 },
      { y: 0.968, cx: 0, cz: -0.044, rx: 0.050, rz: 0.020, stress: 0.48 },
    ], 14, { verticalSubdivisions: 2 });
    return Geom.mergeGeometries([
      sacrum,
      Geom.createPelvisHalf('left'),
      Geom.createPelvisHalf('right'),
    ]);
  }

  function buildUpperLimbsGeometry() {
    const parts = [];
    for (let side = -1; side <= 1; side += 2) {
      const sh = [side * 0.205, 1.435, -0.005];
      const el = [side * 0.235, 1.125, -0.010];
      const wr = [side * 0.255, 0.875,  0.018];
      const ha = [side * 0.262, 0.785,  0.025];
      parts.push(Geom.transformGeometry(Geom.createDeformedSphere(0.024, 10, 12, null, () => 0.3), { translate: sh }));
      parts.push(Geom.createCapsule(sh, el, 0.017, 0.015, 12, 4, { waistFactor: 0.68, stress: 0.25 }));
      parts.push(Geom.createCapsule(
        [el[0] - side * 0.006, el[1], el[2]],
        [wr[0] - side * 0.008, wr[1], wr[2]],
        0.011, 0.009, 10, 3, { waistFactor: 0.72, stress: 0.22 }
      ));
      parts.push(Geom.createCapsule(
        [el[0] + side * 0.007, el[1], el[2]],
        [wr[0] + side * 0.008, wr[1], wr[2]],
        0.010, 0.011, 10, 3, { waistFactor: 0.74, stress: 0.22 }
      ));
      parts.push(Geom.createCapsule(wr, ha, 0.015, 0.012, 10, 3, { scaleX: 1.3, scaleZ: 0.55, stress: 0.20 }));
    }
    return Geom.mergeGeometries(parts);
  }

  function buildLowerLimbsSkeletonGeometry() {
    const parts = [];
    for (let side = -1; side <= 1; side += 2) {
      const hipHead = [side * 0.098, 0.898, 0.000];
      const trochanter = [side * 0.132, 0.878, -0.004];
      const kneeTop = [side * 0.095, 0.500, 0.006];
      const kneeBot = [side * 0.095, 0.456, 0.004];
      const ankle = [side * 0.095, 0.088, 0.000];
      const toe = [side * 0.095, 0.025, 0.115];

      parts.push(Geom.transformGeometry(Geom.createDeformedSphere(0.024, 12, 14, null, () => 0.4), { translate: hipHead }));
      parts.push(Geom.createCapsule(hipHead, trochanter, 0.015, 0.018, 10, 3, { stress: 0.42 }));
      parts.push(Geom.createCapsule(trochanter, kneeTop, 0.022, 0.024, 14, 4, { waistFactor: 0.62, stress: 0.32 }));
      // Femoral condyles + Patella
      parts.push(Geom.transformGeometry(
        Geom.createDeformedSphere(0.028, 12, 14, null, () => 0.48),
        { translate: [side * 0.095, 0.495, 0.008], scale: [1.35, 0.85, 1.05] }
      ));
      parts.push(Geom.transformGeometry(
        Geom.createDeformedSphere(0.018, 10, 12, null, () => 0.35),
        { translate: [side * 0.095, 0.496, 0.044], scale: [1.05, 1.12, 0.48] }
      ));
      // Tibia + Fibula
      parts.push(Geom.createCapsule(kneeBot, ankle, 0.022, 0.017, 14, 4, { waistFactor: 0.65, stress: 0.30 }));
      parts.push(Geom.createCapsule(
        [side * 0.118, 0.445, -0.010],
        [side * 0.114, 0.082, -0.006],
        0.007, 0.007, 8, 3, { stress: 0.20 }
      ));
      // Foot skeletal arch
      parts.push(Geom.createCapsule([side * 0.095, 0.045, -0.028], toe, 0.020, 0.016, 10, 3, { scaleX: 1.4, scaleZ: 0.65, stress: 0.24 }));
    }
    return Geom.mergeGeometries(parts);
  }

  function buildBilateralMuscle(builderFn) {
    return Geom.mergeGeometries([builderFn(-1), builderFn(1)]);
  }

  function buildVasculatureGeometry() {
    const parts = [];
    // Aortic arch -> descending thoracic -> abdominal aorta
    const aortaPts = [
      [0.016, 1.325,  0.036],
      [0.006, 1.385,  0.022],
      [0.018, 1.388, -0.014],
      [0.016, 1.260, -0.026],
      [0.010, 1.110, -0.024],
      [0.004, 0.995, -0.018],
    ];
    parts.push(Geom.createTubeAlongBezier(aortaPts, (t) => MathLib.lerp(0.0135, 0.0095, t), 34, 12, { stress: 0.85 }));

    // Bilateral common iliac + femoral arteries & carotid branches
    for (let side = -1; side <= 1; side += 2) {
      parts.push(Geom.createTubeAlongBezier(
        [[0.004, 0.995, -0.018], [side * 0.055, 0.910, 0.005], [side * 0.088, 0.720, 0.022]],
        0.0062, 16, 8, { stress: 0.72 }
      ));
      parts.push(Geom.createTubeAlongBezier(
        [[side * 0.008, 1.382, 0.014], [side * 0.026, 1.485, 0.012], [side * 0.030, 1.590, 0.008]],
        0.0048, 14, 8, { stress: 0.65 }
      ));
    }

    // Inferior & Superior Vena Cava
    const ivcPts = [
      [-0.020, 0.985, -0.014],
      [-0.022, 1.150, -0.012],
      [-0.018, 1.315,  0.026],
      [-0.020, 1.425,  0.016],
    ];
    parts.push(Geom.createTubeAlongBezier(ivcPts, 0.011, 24, 10, { stress: 0.25 }));

    return {
      geometry: Geom.mergeGeometries(parts),
      aortaPts,
      ivcPts,
    };
  }

  function buildBrainCortexGeometry() {
    const leftHemi = Geom.transformGeometry(
      Geom.createCorticalHemisphere('left', 32, 38),
      { translate: [0.034, 1.642, 0.004] }
    );
    const rightHemi = Geom.transformGeometry(
      Geom.createCorticalHemisphere('right', 32, 38),
      { translate: [-0.034, 1.642, 0.004] }
    );
    // Striated cerebellum & brainstem
    const cerebellum = Geom.transformGeometry(
      Geom.createDeformedSphere(0.036, 16, 22, (nx, ny) => 1.0 + 0.05 * Math.sin(ny * 42.0), (_, ny) => 0.5 + 0.4 * Math.sin(ny * 42.0)),
      { translate: [0.0, 1.576, -0.048], scale: [1.35, 0.72, 0.85] }
    );
    const brainstem = Geom.createCapsule([0.0, 1.522, -0.018], [0.0, 1.608, -0.006], 0.012, 0.018, 12, 4, { stress: 0.55 });
    return Geom.mergeGeometries([leftHemi, rightHemi, cerebellum, brainstem]);
  }

  function buildDTITractsGeometry() {
    const curves = [];
    const parts = [];

    // 6 Corpus Callosum commissural arches
    for (let i = 0; i < 6; i++) {
      const zOff = MathLib.lerp(-0.042, 0.046, i / 5);
      const pts = [
        [-0.056, 1.635, zOff],
        [-0.024, 1.676, zOff * 0.8],
        [ 0.024, 1.676, zOff * 0.8],
        [ 0.056, 1.635, zOff],
      ];
      curves.push({ pts, kind: 'callosum', side: 0 });
      parts.push(Geom.createTubeAlongBezier(pts, 0.0026, 20, 6, { stress: i * 0.16 }));
    }

    // 4 Bilateral Corticospinal motor tracts
    for (let side = -1; side <= 1; side += 2) {
      for (let b = 0; b < 2; b++) {
        const zOff = b === 0 ? 0.008 : -0.010;
        const pts = [
          [side * 0.042, 1.692, zOff],
          [side * 0.032, 1.648, zOff * 0.5],
          [side * 0.010, 1.585, -0.010],
          [-side * 0.005, 1.520, -0.022],
        ];
        curves.push({ pts, kind: 'corticospinal', side });
        parts.push(Geom.createTubeAlongBezier(pts, 0.0028, 22, 6, { stress: 0.35 + b * 0.3 }));
      }
    }

    // 4 Superior Longitudinal Fasciculus fronto-parietal arcs
    for (let side = -1; side <= 1; side += 2) {
      for (let k = 0; k < 2; k++) {
        const xSpread = 0.042 + k * 0.012;
        const pts = [
          [side * xSpread, 1.632,  0.058],
          [side * xSpread, 1.672,  0.012],
          [side * xSpread, 1.662, -0.035],
          [side * (xSpread - 0.008), 1.615, -0.056],
        ];
        curves.push({ pts, kind: 'slf', side });
        parts.push(Geom.createTubeAlongBezier(pts, 0.0024, 20, 6, { stress: 0.5 + k * 0.25 }));
      }
    }

    // 2 Thalamocortical radiating loops
    for (let side = -1; side <= 1; side += 2) {
      const pts = [
        [side * 0.010, 1.618, -0.005],
        [side * 0.036, 1.648,  0.030],
        [side * 0.046, 1.665, -0.020],
        [side * 0.012, 1.622, -0.008],
      ];
      curves.push({ pts, kind: 'thalamocortical', side });
      parts.push(Geom.createTubeAlongBezier(pts, 0.0022, 20, 6, { stress: 0.78 }));
    }

    return { geometry: Geom.mergeGeometries(parts), curves };
  }

  function buildSpinalAndPeripheralNervesGeometry() {
    const parts = [];
    const motorCurves = [];
    const cordPts = [
      [0.0, 1.535, -0.025],
      [0.0, 1.380, -0.050],
      [0.0, 1.180, -0.042],
      [0.0, 1.005, -0.038],
    ];
    parts.push(Geom.createTubeAlongBezier(cordPts, 0.0068, 26, 8, { stress: 0.5 }));
    motorCurves.push({ pts: cordPts, side: 0 });

    for (let side = -1; side <= 1; side += 2) {
      const brachial = [
        [side * 0.008, 1.445, -0.036],
        [side * 0.145, 1.425, -0.012],
        [side * 0.228, 1.145, -0.005],
        [side * 0.252, 0.895,  0.016],
      ];
      const sciatic = [
        [side * 0.014, 1.005, -0.038],
        [side * 0.088, 0.880, -0.032],
        [side * 0.095, 0.510, -0.016],
        [side * 0.095, 0.220, -0.012],
      ];
      parts.push(Geom.createTubeAlongBezier(brachial, 0.0032, 20, 6, { stress: side > 0 ? 0.8 : 0.4 }));
      parts.push(Geom.createTubeAlongBezier(sciatic, 0.0038, 22, 6, { stress: side > 0 ? 0.9 : 0.3 }));
      motorCurves.push({ pts: brachial, side });
      motorCurves.push({ pts: sciatic, side });
    }
    return { geometry: Geom.mergeGeometries(parts), motorCurves };
  }

  function buildCellMitochondriaGeometry() {
    const base = Geom.createMitochondrion(0.115, 0.034);
    const parts = L5_MITO_POSITIONS.map((m) =>
      Geom.transformGeometry(base, { translate: m.pos, rotateXYZ: m.rot })
    );
    return Geom.mergeGeometries(parts);
  }

  function buildCellNucleusChromatinGeometry() {
    const envelope = Geom.transformGeometry(
      Geom.createCutawayShell(0.112, 36, 48, [-0.55, 1.55], 0.010),
      { translate: [0.0, 0.065, -0.068] }
    );
    const helix1 = Geom.transformGeometry(
      Geom.createDoubleHelix(3.5, 0.022, 0.135, 18),
      { translate: [-0.018, 0.065, -0.068], rotateXYZ: [0.35, 0.4, 0.28] }
    );
    const helix2 = Geom.transformGeometry(
      Geom.createDoubleHelix(3.0, 0.020, 0.118, 16),
      { translate: [0.024, 0.060, -0.062], rotateXYZ: [-0.42, 1.1, -0.35] }
    );
    const nucleolus=Geom.transformGeometry(
      Geom.createDeformedSphere(.034,22,30,(x,y,z)=>1+.07*Math.sin(7*x+5*y+z),()=>.8),
      {translate:[.032,.049,-.117]}
    );
    for(const part of [helix1,helix2])part.stress.fill(.95);
    return Geom.mergeGeometries([envelope, helix1, helix2, nucleolus]);
  }

  // Curved stacks of flattened cisternae. Geometry stays in the same
  // illustrative coordinates as the nucleus and the metabolic pathways.
  function buildCisternae(rough) {
    const sheets=[];
    const count=rough?5:6;
    const bead=Geom.createDeformedSphere(rough?.0033:.008,6,8,null,()=>.86);
    for(let layer=0;layer<count;layer++){
      const t=(layer-(count-1)/2)/(count/2);
      const pos=rough?[-.156-.0165*layer,.06,-.065]:[.028+.01*t,-.212+.015*layer,-.006];
      const tilt=rough?1.42:-.16;
      const length=(rough?.145:.092)*(1-.18*t*t);
      const depth=rough?.103:.046;
      const bend=(x,z)=>.028*x*x+.006*Math.sin(7.*x+layer*.32+z*4.)+.003*Math.cos(z*9.);
      const skin=Geom.createDeformedSphere(1.,22,40,(x,y,z)=>({
        rScale:0,
        offset:[x*length,y*.006+bend(x,z),z*depth]
      }),()=>.17);
      const membrane=[skin];
      if(rough){
        for(let i=0;i<54;i++){
          const r=.94*Math.sqrt((i+.5)/54);
          const theta=2.39996*i+.3*layer;
          const x=r*Math.cos(theta),z=r*Math.sin(theta);
          membrane.push(Geom.transformGeometry(bead,{
            translate:[x*length,bend(x,z)+.006*Math.sqrt(1.-r*r)+.0018,z*depth],
          }));
        }
      }else {
        for(const sign of [-1,1]){
          const v=.5+.5*Math.sin(17.43*layer+2.55*sign);
          membrane.push(Geom.transformGeometry(bead,{
            translate:[sign*(length+.01+v*.028),.02+v*.014,depth*(v*2-1)],
            scale:[.5+v*.6,.5+v*.6,.5+v*.6],
          }));
        }
      }
      sheets.push(Geom.transformGeometry(Geom.mergeGeometries(membrane),{
        translate:pos,rotateXYZ:[.08,.21,tilt],
      }));
    }
    return Geom.mergeGeometries(sheets);
  }

  function buildPathwayNodeGeometry() {
    const core = Geom.createDeformedSphere(0.0185, 18, 22, null, () => 0.85);
    const ringPts = [];
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI * 2.0;
      ringPts.push([Math.cos(a) * 0.029, Math.sin(a) * 0.029 * 0.44, Math.sin(a) * 0.029]);
    }
    const ring = Geom.createTubeAlongBezier(ringPts, 0.0012, 32, 6, { capEnds: false, stress: 1.0 });
    return Geom.mergeGeometries([core, ring]);
  }

  // The world and atlas use their own meshes. Register the five-scale
  // inspector's metadata immediately but let each surface and all curves
  // derived from that surface share one construction, on first access.
  function once(create) {
    let result;
    return () => (result ??= create());
  }
  function lazy(target, key, create) {
    function assign(value) {
      Object.defineProperty(target, key, { value, configurable: true, writable: true, enumerable: true });
      return value;
    }
    Object.defineProperty(target, key, {
      get: () => assign(create()),
      set: assign,
      configurable: true,
      enumerable: true,
    });
  }

  class SceneGraph5Scale {
    constructor(renderer, { lazyGeometry = false } = {}) {
      this.unloaded = lazyGeometry ? new WeakSet() : null;
      this.renderer = renderer;
      this.nodes = [];
      this.nodeById = new Map();
      this.slotNodeMap = new Map();
      this.customMeshes = new Map();
      this.particleSystems = {};
      this.curves = {};
      this.activeScale = 1;
      this.subFocus = null;
      this.selectedComponentId = 'dermal_shell';
      this.layerOpacities = Object.assign({}, LAYER_DEFAULTS_BY_SCALE[1]);
      this.targetLayerOpacities = Object.assign({}, LAYER_DEFAULTS_BY_SCALE[1]);
      this.macroFade = 1.0;
      this.microFade = 0.0;
      this._buildAllNodes();
      if (!lazyGeometry) this._initParticles();
    }

    _registerNode(spec, create) {
      const node = Object.assign(
        {
          component_id: spec.component_id,
          label_en: spec.label_en,
          label_ko: spec.label_ko,
          scale_level: spec.scale_level,
          visible_scales: spec.visible_scales || [spec.scale_level],
          layer_group: spec.layer_group,
          body_system_id: spec.body_system_id,
          plugin_id: spec.plugin_id,
          mesh_slot: spec.mesh_slot || null,
          material_mode: spec.material_mode !== undefined ? spec.material_mode : M.PBR_STANDARD,
          base_color: spec.base_color || [0.75, 0.78, 0.82],
          emissive_color: spec.emissive_color || [0.0, 0.0, 0.0],
          emissive_intensity: spec.emissive_intensity || 0.0,
          roughness: spec.roughness !== undefined ? spec.roughness : 0.42,
          metallic: spec.metallic !== undefined ? spec.metallic : 0.05,
          clearcoat: spec.clearcoat !== undefined ? spec.clearcoat : 0.18,
          base_opacity: spec.base_opacity !== undefined ? spec.base_opacity : 1.0,
          double_sided: Boolean(spec.double_sided),
          two_pass_transparent: Boolean(spec.two_pass_transparent),
          additive: Boolean(spec.additive),
          pickable: spec.pickable !== false,
          fidelity_tier: 'L0',
          calibration_status: 'Abstract / Surrogate',
          is_inherently_abstract: Boolean(spec.is_inherently_abstract),
          abstract_subdomains: spec.abstract_subdomains || [],
          upgrade_hint: spec.upgrade_hint || 'Assimilate non-ionizing clinical/wearable/MRI observations to upgrade fidelity.',
          metrics: spec.metrics || [],
          pathway_id: spec.pathway_id || null,
          muscle_key: spec.muscle_key || null,
          badge_override: null,
          custom_mesh_name: null,
          modelMatrix: MathLib.Mat4.identity(),
          localPosition: spec.localPosition || null,
          calloutAnchor: spec.calloutAnchor,
          liveParams: {},
        },
        spec.extra || {}
      );

      const geometry = once(create);
      const upload = once(() => {
        const mesh = this.renderer ? this.renderer.uploadMesh(geometry()) : null;
        this.unloaded?.delete(node);
        return mesh;
      });
      lazy(node, 'geometry', geometry);
      lazy(node, 'proceduralGeometry', geometry);
      lazy(node, 'gpuMesh', upload);
      lazy(node, 'proceduralGpuMesh', upload);
      if (!spec.calloutAnchor) lazy(node, 'calloutAnchor', () => geometry().bounds?.center.slice() ?? [0, 0, 0]);
      if (this.unloaded) this.unloaded.add(node);
      else {
        geometry();
        upload();
      }
      this.nodes.push(node);
      this.nodeById.set(node.component_id, node);
      if (node.mesh_slot && !this.slotNodeMap.has(node.mesh_slot)) {
        this.slotNodeMap.set(node.mesh_slot, node);
      }
      return node;
    }

    _buildAllNodes() {
      // === SCALE L1: Studio Floor & Dermal Surface Shell ===
      this._registerNode({
        component_id: 'studio_floor',
        label_en: 'Clinical Studio Floor (subject_ras_v1)',
        label_ko: '임상 스튜디오 플로어',
        scale_level: 1,
        visible_scales: [1, 2],
        layer_group: 'backdrop',
        body_system_id: 'integumentary',
        plugin_id: 'bio.imaging_anatomy',
        material_mode: M.PBR_STANDARD,
        base_color: [0.06, 0.09, 0.14],
        roughness: 0.55,
        metallic: 0.12,
        pickable: false,
      }, () => Geom.createStudioFloorGrid(1.65, 6, 16));

      this._registerNode({
        component_id: 'dermal_shell',
        label_en: 'Full-Body Dermal Surface Shell',
        label_ko: '전신 피부 표면 쉘',
        scale_level: 1,
        visible_scales: [1, 2, 3, 4],
        layer_group: 'skin',
        body_system_id: 'integumentary',
        plugin_id: 'bio.imaging_anatomy',
        mesh_slot: 'dermal_shell',
        material_mode: M.DERMAL_SSS,
        base_color: [0.76, 0.62, 0.56],
        roughness: 0.38,
        clearcoat: 0.25,
        two_pass_transparent: true,
        upgrade_hint: 'Acquire non-ionizing 3D optical surface scan or Dixon MRI to upgrade dermal shell to L2.',
        metrics: [
          { scale: 'musculoskeletal', key: 'body_mass_kg', label: 'Body Mass', unit: 'kg' },
          { scale: 'musculoskeletal', key: 'body_fat_pct', label: 'Body Fat', unit: '%' },
          { scale: 'physiology', key: 'whole_body_resilience_score', label: 'Resilience Score', unit: '/100' },
          { scale: 'physiology', key: 'biological_aging_pace', label: 'Aging Pace', unit: 'yr/yr' },
        ],
      }, () => Geom.createDermalBody(1.0, 1.0, 1.0));

      // === SCALE L2: Detailed Skeleton (6 modular anatomical assemblies) ===
      const boneColor = [0.89, 0.85, 0.77];
      this._registerNode({
        component_id: 'skeleton_cranium',
        label_en: 'Cranium & Mandible',
        label_ko: '두개골 및 하악골',
        scale_level: 2,
        visible_scales: [1, 2, 3, 4],
        layer_group: 'skeleton',
        body_system_id: 'musculoskeletal',
        plugin_id: 'bio.imaging_anatomy',
        material_mode: M.BONE_CORTICAL,
        base_color: boneColor,
        roughness: 0.42,
        metrics: [
          { scale: 'musculoskeletal', key: 'bone_density_t_score', label: 'BMD T-Score', unit: 'SD' },
        ],
      }, () => Geom.mergeGeometries([Geom.createCranium(), Geom.createMandible()]));

      this._registerNode({
        component_id: 'skeleton_spine',
        label_en: 'Articulated Spine (C1–L5)',
        label_ko: '척추 (경추 C1–요추 L5)',
        scale_level: 2,
        visible_scales: [1, 2, 3, 4],
        layer_group: 'skeleton',
        body_system_id: 'musculoskeletal',
        plugin_id: 'bio.musculoskeletal',
        mesh_slot: 'skeleton_spine',
        material_mode: M.BONE_CORTICAL,
        base_color: boneColor,
        roughness: 0.40,
        upgrade_hint: 'Drop TotalSegmentator spine .stl/.glb from 3T Dixon MRI to upgrade to L2 Subject MRI 3D Mesh.',
        metrics: [
          { scale: 'musculoskeletal', key: 'peak_lumbar_l4_l5_compression_n', label: 'L4-L5 Compression', unit: 'N' },
          { scale: 'tissue_fem', key: 'l4_l5_disc_von_mises_mpa', label: 'L4-L5 von Mises', unit: 'MPa' },
          { scale: 'musculoskeletal', key: 'bone_density_t_score', label: 'BMD T-Score', unit: 'SD' },
        ],
      }, () => buildSpineGeometry());

      this._registerNode({
        component_id: 'skeleton_ribcage',
        label_en: 'Thoracic Ribcage, Sternum & Clavicles',
        label_ko: '흉곽 (늑골 12쌍 · 흉골 · 쇄골)',
        scale_level: 2,
        visible_scales: [1, 2, 3],
        layer_group: 'skeleton',
        body_system_id: 'musculoskeletal',
        plugin_id: 'bio.imaging_anatomy',
        material_mode: M.BONE_CORTICAL,
        base_color: boneColor,
        roughness: 0.44,
        metrics: [
          { scale: 'musculoskeletal', key: 'bone_density_t_score', label: 'BMD T-Score', unit: 'SD' },
          { scale: 'tissue_fem', key: 'bone_remodeling_stimulus', label: 'Wolff Remodeling', unit: 'idx' },
        ],
      }, () => buildRibcageGeometry());

      this._registerNode({
        component_id: 'skeleton_pelvis',
        label_en: 'Pelvis & Sacrum',
        label_ko: '골반 및 천골',
        scale_level: 2,
        visible_scales: [1, 2, 3],
        layer_group: 'skeleton',
        body_system_id: 'musculoskeletal',
        plugin_id: 'bio.musculoskeletal',
        mesh_slot: 'skeleton_pelvis',
        material_mode: M.BONE_CORTICAL,
        base_color: boneColor,
        roughness: 0.42,
        upgrade_hint: 'Drop TotalSegmentator pelvis .stl/.glb from 3T MRI to upgrade to L2 Subject MRI 3D Mesh.',
        metrics: [
          { scale: 'musculoskeletal', key: 'bone_density_t_score', label: 'BMD T-Score', unit: 'SD' },
          { scale: 'musculoskeletal', key: 'peak_lumbar_l4_l5_compression_n', label: 'Lumbar Load', unit: 'N' },
        ],
      }, () => buildPelvisGeometry());

      this._registerNode({
        component_id: 'skeleton_upper_limbs',
        label_en: 'Upper Limb Skeleton (Humerus/Radius/Ulna)',
        label_ko: '상지 골격 (상완골·요골·척골)',
        scale_level: 2,
        visible_scales: [1, 2],
        layer_group: 'skeleton',
        body_system_id: 'musculoskeletal',
        plugin_id: 'bio.musculoskeletal',
        material_mode: M.BONE_CORTICAL,
        base_color: boneColor,
        roughness: 0.43,
        metrics: [
          { scale: 'musculoskeletal', key: 'bone_density_t_score', label: 'BMD T-Score', unit: 'SD' },
        ],
      }, () => buildUpperLimbsGeometry());

      this._registerNode({
        component_id: 'skeleton_femur_knee',
        label_en: 'Lower Limb Skeleton (Femur, Patella, Tibia)',
        label_ko: '하지 골격 (대퇴골·슬개골·경골)',
        scale_level: 2,
        visible_scales: [1, 2, 3],
        layer_group: 'skeleton',
        body_system_id: 'musculoskeletal',
        plugin_id: 'bio.musculoskeletal',
        mesh_slot: 'skeleton_femur_knee',
        material_mode: M.BONE_CORTICAL,
        base_color: boneColor,
        roughness: 0.40,
        upgrade_hint: 'Drop TotalSegmentator femur/knee .stl/.glb from 3T MRI to upgrade to L2 Subject MRI 3D Mesh.',
        metrics: [
          { scale: 'musculoskeletal', key: 'peak_knee_jrf_bw', label: 'Peak Knee JRF', unit: 'BW' },
          { scale: 'tissue_fem', key: 'knee_cartilage_peak_strain_pct', label: 'Knee Cartilage Strain', unit: '%' },
          { scale: 'musculoskeletal', key: 'bone_density_t_score', label: 'BMD T-Score', unit: 'SD' },
        ],
      }, () => buildLowerLimbsSkeletonGeometry());

      // === SCALE L2: Layered Striated Muscles (9 major bilateral groups) ===
      const muscleColor = [0.62, 0.17, 0.17];
      const mskMetrics = [
        { scale: 'musculoskeletal', key: 'muscle_fatigue', label: 'Muscle Fatigue', unit: '0-1' },
        { scale: 'musculoskeletal', key: 'hill_force_capacity_ratio', label: 'Hill Force Cap.', unit: 'ratio' },
        { scale: 'musculoskeletal', key: 'neuromuscular_readiness', label: 'NM Readiness', unit: '0-1' },
        { scale: 'musculoskeletal', key: 'banister_fitness_index', label: 'Banister Fitness', unit: 'idx' },
      ];

      this._registerNode({
        component_id: 'muscle_pectorals',
        label_en: 'Pectoralis Major',
        label_ko: '대흉근',
        scale_level: 2, visible_scales: [1, 2, 3], layer_group: 'muscles',
        body_system_id: 'musculoskeletal', plugin_id: 'bio.musculoskeletal',
        mesh_slot: 'muscles_trunk', muscle_key: 'pectorals',
        material_mode: M.MUSCLE_STRIATED, base_color: muscleColor, roughness: 0.34, metrics: mskMetrics,
      }, () => buildBilateralMuscle((s) => Geom.createMuscleBelly([s * 0.025, 1.34, 0.105], [s * 0.195, 1.39, 0.032], 0.036, { flatness: 0.50, bowZ: 1.0, bowAmount: 0.018 })));

      this._registerNode({
        component_id: 'muscle_deltoids',
        label_en: 'Deltoids (Shoulder Cap)',
        label_ko: '삼각근',
        scale_level: 2, visible_scales: [1, 2], layer_group: 'muscles',
        body_system_id: 'musculoskeletal', plugin_id: 'bio.musculoskeletal',
        muscle_key: 'deltoids',
        material_mode: M.MUSCLE_STRIATED, base_color: muscleColor, roughness: 0.34, metrics: mskMetrics,
      }, () => buildBilateralMuscle((s) => Geom.createMuscleBelly([s * 0.195, 1.455, -0.004], [s * 0.228, 1.305, 0.000], 0.035, { flatness: 0.85, bowX: s, bowZ: 0.2, bowAmount: 0.016 })));

      this._registerNode({
        component_id: 'muscle_biceps_triceps',
        label_en: 'Biceps & Triceps Brachii',
        label_ko: '상완이두근 · 상완삼두근',
        scale_level: 2, visible_scales: [1, 2], layer_group: 'muscles',
        body_system_id: 'musculoskeletal', plugin_id: 'bio.musculoskeletal',
        muscle_key: 'biceps_triceps',
        material_mode: M.MUSCLE_STRIATED, base_color: muscleColor, roughness: 0.35, metrics: mskMetrics,
      }, () => buildBilateralMuscle((s) => Geom.mergeGeometries([
        Geom.createMuscleBelly([s * 0.210, 1.385, 0.016], [s * 0.236, 1.145, 0.012], 0.026, { flatness: 0.85, bowZ: 1.0, bowAmount: 0.012 }),
        Geom.createMuscleBelly([s * 0.212, 1.385, -0.022], [s * 0.236, 1.135, -0.024], 0.028, { flatness: 0.82, bowZ: -1.0, bowAmount: 0.012 }),
      ])));

      this._registerNode({
        component_id: 'muscle_core',
        label_en: 'Rectus Abdominis & Obliques',
        label_ko: '복직근 및 외복사근',
        scale_level: 2, visible_scales: [1, 2, 3], layer_group: 'muscles',
        body_system_id: 'musculoskeletal', plugin_id: 'bio.musculoskeletal',
        muscle_key: 'core',
        material_mode: M.MUSCLE_STRIATED, base_color: muscleColor, roughness: 0.36, metrics: mskMetrics,
      }, () => buildBilateralMuscle((s) => Geom.mergeGeometries([
        Geom.createMuscleBelly([s * 0.036, 1.245, 0.095], [s * 0.028, 0.905, 0.072], 0.028, { flatness: 0.55, bowZ: 1.0, bowAmount: 0.012 }),
        Geom.createMuscleBelly([s * 0.128, 1.210, 0.030], [s * 0.118, 0.960, 0.048], 0.024, { flatness: 0.45, bowX: s, bowAmount: 0.010 }),
      ])));

      this._registerNode({
        component_id: 'muscle_erector_spinae',
        label_en: 'Erector Spinae (Paraspinal)',
        label_ko: '척추기립근',
        scale_level: 2, visible_scales: [1, 2, 3], layer_group: 'muscles',
        body_system_id: 'musculoskeletal', plugin_id: 'bio.musculoskeletal',
        muscle_key: 'erector_spinae',
        material_mode: M.MUSCLE_STRIATED, base_color: muscleColor, roughness: 0.35, metrics: [
          { scale: 'musculoskeletal', key: 'peak_lumbar_l4_l5_compression_n', label: 'L4-L5 Compression', unit: 'N' },
          ...mskMetrics.slice(0, 3),
        ],
      }, () => buildBilateralMuscle((s) => Geom.createMuscleBelly([s * 0.034, 1.365, -0.074], [s * 0.036, 0.965, -0.066], 0.024, { flatness: 0.65, bowZ: -1.0, bowAmount: 0.010 })));

      this._registerNode({
        component_id: 'muscle_glutes',
        label_en: 'Gluteus Maximus & Medius',
        label_ko: '대둔근 및 중둔근',
        scale_level: 2, visible_scales: [1, 2], layer_group: 'muscles',
        body_system_id: 'musculoskeletal', plugin_id: 'bio.musculoskeletal',
        muscle_key: 'glutes',
        material_mode: M.MUSCLE_STRIATED, base_color: muscleColor, roughness: 0.36, metrics: mskMetrics,
      }, () => buildBilateralMuscle((s) => Geom.createMuscleBelly([s * 0.055, 0.975, -0.068], [s * 0.112, 0.775, -0.042], 0.052, { flatness: 0.75, bowZ: -1.0, bowAmount: 0.028 })));

      this._registerNode({
        component_id: 'muscle_quadriceps',
        label_en: 'Quadriceps Femoris',
        label_ko: '대퇴사두근',
        scale_level: 2, visible_scales: [1, 2, 3], layer_group: 'muscles',
        body_system_id: 'musculoskeletal', plugin_id: 'bio.musculoskeletal',
        mesh_slot: 'muscles_lower_limb', muscle_key: 'quadriceps',
        material_mode: M.MUSCLE_STRIATED, base_color: muscleColor, roughness: 0.34,
        upgrade_hint: 'Drop TotalSegmentator lower-limb muscle .stl/.glb or assimilate sEMG + OpenCap MoCap.',
        metrics: [
          { scale: 'musculoskeletal', key: 'peak_knee_jrf_bw', label: 'Peak Knee JRF', unit: 'BW' },
          ...mskMetrics.slice(0, 3),
        ],
      }, () => buildBilateralMuscle((s) => Geom.mergeGeometries([
        Geom.createMuscleBelly([s * 0.095, 0.885, 0.032], [s * 0.095, 0.515, 0.036], 0.036, { flatness: 0.82, bowZ: 1.0, bowAmount: 0.016 }),
        Geom.createMuscleBelly([s * 0.125, 0.855, 0.010], [s * 0.115, 0.520, 0.020], 0.030, { flatness: 0.78, bowX: s, bowAmount: 0.014 }),
      ])));

      this._registerNode({
        component_id: 'muscle_hamstrings',
        label_en: 'Hamstrings (Biceps Femoris)',
        label_ko: '햄스트링 (대퇴이두근)',
        scale_level: 2, visible_scales: [1, 2], layer_group: 'muscles',
        body_system_id: 'musculoskeletal', plugin_id: 'bio.musculoskeletal',
        muscle_key: 'hamstrings',
        material_mode: M.MUSCLE_STRIATED, base_color: muscleColor, roughness: 0.35, metrics: mskMetrics,
      }, () => buildBilateralMuscle((s) => Geom.createMuscleBelly([s * 0.088, 0.855, -0.038], [s * 0.095, 0.495, -0.026], 0.034, { flatness: 0.82, bowZ: -1.0, bowAmount: 0.016 })));

      this._registerNode({
        component_id: 'muscle_gastrocnemius',
        label_en: 'Gastrocnemius & Soleus',
        label_ko: '비복근 및 가자미근',
        scale_level: 2, visible_scales: [1, 2], layer_group: 'muscles',
        body_system_id: 'musculoskeletal', plugin_id: 'bio.musculoskeletal',
        muscle_key: 'gastrocnemius',
        material_mode: M.MUSCLE_STRIATED, base_color: muscleColor, roughness: 0.35, metrics: mskMetrics,
      }, () => buildBilateralMuscle((s) => Geom.createMuscleBelly([s * 0.095, 0.465, -0.026], [s * 0.095, 0.145, -0.024], 0.032, { flatness: 0.84, bowZ: -1.0, bowAmount: 0.018 })));

      // === SCALE L2: 3D Biomechanical Force Vector Overlays ===
      const arrowGeom = once(() => Geom.createArrowVector(0.22, 0.007, 0.020, 0.050, 16));
      const vectorSpecs = [
        { id: 'vec_knee_jrf_left',  en: 'Left Knee JRF Vector (BW)',  ko: '좌측 슬관절 반력 벡터', pos: [ 0.095, 0.48, 0.03], color: [0.22, 0.82, 0.98] },
        { id: 'vec_knee_jrf_right', en: 'Right Knee JRF Vector (BW)', ko: '우측 슬관절 반력 벡터', pos: [-0.095, 0.48, 0.03], color: [0.22, 0.82, 0.98] },
        { id: 'vec_lumbar_comp_top', en: 'Lumbar L4-L5 Superior Compression (N)', ko: '요추 L4-L5 상부 압축력', pos: [0.0, 1.1025, -0.0365], color: [0.98, 0.56, 0.18] },
        { id: 'vec_lumbar_comp_bot', en: 'Lumbar L4-L5 Inferior Compression (N)', ko: '요추 L4-L5 하부 압축력', pos: [0.0, 0.9225, -0.0365], color: [0.98, 0.56, 0.18] },
      ];
      for (let i = 0; i < vectorSpecs.length; i++) {
        const vs = vectorSpecs[i];
        this._registerNode({
          component_id: vs.id,
          label_en: vs.en,
          label_ko: vs.ko,
          scale_level: 2,
          visible_scales: [2, 3],
          layer_group: 'overlays',
          body_system_id: 'musculoskeletal',
          plugin_id: 'bio.musculoskeletal',
          material_mode: M.PBR_STANDARD,
          base_color: vs.color,
          emissive_color: vs.color,
          emissive_intensity: 0.45,
          roughness: 0.25,
          localPosition: vs.pos,
          calloutAnchor: vs.pos,
          metrics: [
            { scale: 'musculoskeletal', key: 'peak_knee_jrf_bw', label: 'Peak Knee JRF', unit: 'BW' },
            { scale: 'musculoskeletal', key: 'peak_lumbar_l4_l5_compression_n', label: 'L4-L5 Compression', unit: 'N' },
          ],
        }, arrowGeom);
      }

      // === SCALE L3: Organs, Vascular Hemodynamics & Continuum Tissue FEM ===
      this._registerNode({
        component_id: 'organ_heart',
        label_en: 'Heart (4-Chamber Myocardium)',
        label_ko: '심장 (4심방 심근)',
        scale_level: 3, visible_scales: [1, 2, 3], layer_group: 'organs',
        body_system_id: 'cardiovascular', plugin_id: 'bio.cardiovascular',
        mesh_slot: 'organ_heart',
        material_mode: M.ORGAN_PARENCHYMA,
        base_color: [0.70, 0.14, 0.16],
        roughness: 0.18, clearcoat: 0.85,
        localPosition: [0.024, 1.30, 0.042],
        calloutAnchor: [0.024, 1.30, 0.042],
        upgrade_hint: 'Assimilate echocardiography / non-contrast MRA or drop TotalSegmentator heart .stl/.glb.',
        metrics: [
          { scale: 'physiology', key: 'resting_hr_bpm', label: 'Heart Rate', unit: 'bpm' },
          { scale: 'physiology', key: 'hrv_rmssd_ms', label: 'HRV RMSSD', unit: 'ms' },
          { scale: 'physiology', key: 'systolic_bp_mmhg', label: 'Systolic BP', unit: 'mmHg' },
          { scale: 'physiology', key: 'cardiac_output_l_min', label: 'Cardiac Output', unit: 'L/min' },
        ],
      }, () => Geom.createHeartFourChamber(1.0));

      const vascData = once(buildVasculatureGeometry);
      lazy(this.curves, 'aorta', () => vascData().aortaPts);
      lazy(this.curves, 'ivc', () => vascData().ivcPts);
      this._registerNode({
        component_id: 'vasculature_aorta_vc',
        label_en: 'Aortic Arch, Descending Aorta & Vena Cava',
        label_ko: '대동맥궁 · 하행대동맥 · 대정맥',
        scale_level: 3, visible_scales: [1, 2, 3, 4], layer_group: 'vasculature',
        body_system_id: 'cardiovascular', plugin_id: 'bio.cardiovascular',
        material_mode: M.ORGAN_PARENCHYMA,
        base_color: [0.74, 0.13, 0.20],
        roughness: 0.20, clearcoat: 0.82,
        metrics: [
          { scale: 'physiology', key: 'systolic_bp_mmhg', label: 'Systolic BP', unit: 'mmHg' },
          { scale: 'physiology', key: 'diastolic_bp_mmhg', label: 'Diastolic BP', unit: 'mmHg' },
          { scale: 'physiology', key: 'arterial_compliance_ml_mmhg', label: 'Arterial Compliance', unit: 'mL/mmHg' },
          { scale: 'physiology', key: 'aortic_peak_wss_pa', label: 'Aortic Peak WSS', unit: 'Pa' },
        ],
      }, () => vascData().geometry);

      const lungsGeom = () => Geom.mergeGeometries([
        Geom.transformGeometry(Geom.createLungLobe('right', 1.0), { translate: [-0.072, -0.002, 0.0] }),
        Geom.transformGeometry(Geom.createLungLobe('left', 1.0),  { translate: [ 0.075,  0.003, 0.0] }),
      ]);
      this._registerNode({
        component_id: 'organ_lungs',
        label_en: 'Bilateral Lungs (Pulmonary Lobes)',
        label_ko: '양측 폐 (호흡기 엽)',
        scale_level: 3, visible_scales: [1, 2, 3], layer_group: 'organs',
        body_system_id: 'respiratory', plugin_id: 'bio.respiratory_renal',
        mesh_slot: 'organ_lungs',
        material_mode: M.ORGAN_PARENCHYMA,
        base_color: [0.79, 0.48, 0.50],
        roughness: 0.24, base_opacity: 0.76,
        localPosition: [0.0, 1.332, 0.005],
        calloutAnchor: [0.075, 1.34, 0.01],
        upgrade_hint: 'Assimilate spirometry (FEV1/FVC), wearable SpO2, or drop lung .stl/.glb mesh.',
        metrics: [
          { scale: 'physiology', key: 'spo2_pct', label: 'SpO2', unit: '%' },
          { scale: 'physiology', key: 'fev1_fvc_ratio', label: 'FEV1/FVC', unit: 'ratio' },
          { scale: 'physiology', key: 'vo2max_ml_kg_min', label: 'VO2max', unit: 'mL/kg/min' },
        ],
      }, lungsGeom);

      this._registerNode({
        component_id: 'organ_liver',
        label_en: 'Liver (Bi-Lobed PDFF Parenchyma)',
        label_ko: '간 (PDFF 지방간 분율)',
        scale_level: 3, visible_scales: [1, 2, 3], layer_group: 'organs',
        body_system_id: 'digestive_hepatic', plugin_id: 'bio.metabolic_hepatic',
        mesh_slot: 'organ_liver',
        material_mode: M.ORGAN_PARENCHYMA,
        base_color: [0.46, 0.16, 0.16],
        roughness: 0.20, clearcoat: 0.84,
        localPosition: [-0.055, 1.185, 0.025],
        calloutAnchor: [-0.055, 1.185, 0.025],
        upgrade_hint: 'Assimilate abdominal MRI-PDFF or drop TotalSegmentator liver .stl/.glb mesh.',
        metrics: [
          { scale: 'physiology', key: 'liver_fat_pdff_pct', label: 'Liver Fat PDFF', unit: '%' },
          { scale: 'physiology', key: 'fasting_glucose_mg_dl', label: 'Fasting Glucose', unit: 'mg/dL' },
          { scale: 'physiology', key: 'postprandial_peak_glucose_mg_dl', label: 'Postprandial Peak', unit: 'mg/dL' },
          { scale: 'physiology', key: 'glucose_tir_70_180_pct', label: 'CGM TIR 70-180', unit: '%' },
        ],
      }, () => Geom.createBiLobedLiver(1.0));

      const kidneysGeom = () => Geom.mergeGeometries([
        Geom.transformGeometry(Geom.createKidneyBean('right', 1.0), { translate: [-0.068, 1.110, -0.045] }),
        Geom.transformGeometry(Geom.createKidneyBean('left', 1.0),  { translate: [ 0.068, 1.125, -0.045] }),
      ]);
      this._registerNode({
        component_id: 'organ_kidneys',
        label_en: 'Bilateral Kidneys (Renal Autoregulation)',
        label_ko: '양측 신장 (사구체 여과)',
        scale_level: 3, visible_scales: [1, 2, 3], layer_group: 'organs',
        body_system_id: 'renal_urinary', plugin_id: 'bio.respiratory_renal',
        mesh_slot: 'organ_kidneys',
        material_mode: M.ORGAN_PARENCHYMA,
        base_color: [0.50, 0.16, 0.20],
        roughness: 0.22, clearcoat: 0.78,
        calloutAnchor: [-0.068, 1.115, -0.045],
        metrics: [
          { scale: 'physiology', key: 'egfr_ml_min_173m2', label: 'eGFR', unit: 'mL/min' },
          { scale: 'physiology', key: 'hydration_index', label: 'Hydration Index', unit: '0-1' },
          { scale: 'physiology', key: 'mean_arterial_pressure_mmhg', label: 'MAP', unit: 'mmHg' },
        ],
      }, kidneysGeom);

      this._registerNode({
        component_id: 'fem_l4_l5_disc',
        label_en: 'L4-L5 Intervertebral Disc (FEM von Mises)',
        label_ko: '요추 L4-L5 추간판 (FEM 응력)',
        scale_level: 3, visible_scales: [2, 3], layer_group: 'fem',
        body_system_id: 'musculoskeletal', plugin_id: 'bio.tissue_fem',
        mesh_slot: 'fem_l4_l5_disc',
        material_mode: M.FEM_VON_MISES,
        base_color: [0.92, 0.52, 0.18],
        roughness: 0.28,
        localPosition: [0.0, 1.0125, -0.0365],
        calloutAnchor: [0.0, 1.0125, -0.0365],
        upgrade_hint: 'Provide 3T lumbar MRI disc morphometry or drop L4-L5 .stl mesh to calibrate continuum FEM.',
        metrics: [
          { scale: 'tissue_fem', key: 'l4_l5_disc_von_mises_mpa', label: 'von Mises Stress', unit: 'MPa' },
          { scale: 'musculoskeletal', key: 'peak_lumbar_l4_l5_compression_n', label: 'Axial Compression', unit: 'N' },
          { scale: 'tissue_fem', key: 'lumbar_micro_damage_index', label: 'Micro-Damage', unit: '0-1' },
          { scale: 'tissue_fem', key: 'structural_injury_risk_index', label: 'Injury Risk', unit: '0-1' },
        ],
      }, () => Geom.createDiscFEMMesh(0.026, 0.020, 0.013, 10, 36, 8));

      const kneeCartilageGeom = () => Geom.mergeGeometries([
        Geom.transformGeometry(Geom.createCartilagePlateauFEMMesh(0.076, 0.050, 0.0065, 24, 18), { translate: [ 0.095, 0.0, 0.0] }),
        Geom.transformGeometry(Geom.createCartilagePlateauFEMMesh(0.076, 0.050, 0.0065, 24, 18), { translate: [-0.095, 0.0, 0.0] }),
      ]);
      this._registerNode({
        component_id: 'fem_knee_cartilage',
        label_en: 'Knee Articular Cartilage Plateau (FEM)',
        label_ko: '슬관절 연골판 (FEM 변형률)',
        scale_level: 3, visible_scales: [2, 3], layer_group: 'fem',
        body_system_id: 'musculoskeletal', plugin_id: 'bio.tissue_fem',
        mesh_slot: 'fem_knee_cartilage',
        material_mode: M.FEM_VON_MISES,
        base_color: [0.22, 0.78, 0.86],
        roughness: 0.26,
        localPosition: [0.0, 0.478, 0.010],
        calloutAnchor: [0.095, 0.478, 0.010],
        upgrade_hint: 'Drop 3T knee MRI cartilage .stl/.glb mesh to calibrate tibial-femoral contact FEM.',
        metrics: [
          { scale: 'tissue_fem', key: 'knee_cartilage_peak_strain_pct', label: 'Peak Strain', unit: '%' },
          { scale: 'musculoskeletal', key: 'peak_knee_jrf_bw', label: 'Peak Knee JRF', unit: 'BW' },
          { scale: 'tissue_fem', key: 'knee_cartilage_damage_index', label: 'Cartilage Damage', unit: '0-1' },
          { scale: 'tissue_fem', key: 'structural_injury_risk_index', label: 'Injury Risk', unit: '0-1' },
        ],
      }, kneeCartilageGeom);

      // === SCALE L4: Neural & Macro-Connectome ===
      this._registerNode({
        component_id: 'brain_cortex',
        label_en: 'Cerebral Cortex, Cerebellum & Brainstem',
        label_ko: '대뇌 피질 · 소뇌 · 뇌간',
        scale_level: 4, visible_scales: [1, 2, 3, 4], layer_group: 'nervous',
        body_system_id: 'nervous', plugin_id: 'bio.neural_brain',
        mesh_slot: 'brain_cortex',
        material_mode: M.NEURAL_CONNECTOME,
        base_color: [0.62, 0.72, 0.85],
        metallic: 0.08, roughness: 0.30, base_opacity: 0.56,
        two_pass_transparent: true,
        is_inherently_abstract: true,
        abstract_subdomains: ['individual_synaptic_connectome', 'microcircuit_spiking_dynamics'],
        calloutAnchor: [0.0, 1.66, 0.01],
        upgrade_hint: 'Assimilate 3T structural/DTI MRI and sEMG to upgrade macro-connectome to L3-L4; synaptic level stays Abstract / Surrogate.',
        metrics: [
          { scale: 'neural', key: 'brain_network_synchrony_r', label: 'Kuramoto Sync R', unit: '0-1' },
          { scale: 'neural', key: 'ei_balance_ratio', label: 'E/I Balance', unit: 'ratio' },
          { scale: 'neural', key: 'cns_fatigue_index', label: 'CNS Fatigue', unit: '0-1' },
          { scale: 'neural', key: 'cognitive_alertness_index', label: 'Alertness', unit: '0-1' },
        ],
      }, () => buildBrainCortexGeometry());

      const dtiData = once(buildDTITractsGeometry);
      lazy(this.curves, 'dti', () => dtiData().curves);
      this._registerNode({
        component_id: 'dti_tracts',
        label_en: 'DTI White-Matter Tractography (Macro-Connectome)',
        label_ko: 'DTI 백질 신경다발 (거시 커넥톰)',
        scale_level: 4, visible_scales: [4], layer_group: 'nervous',
        body_system_id: 'nervous', plugin_id: 'bio.neural_brain',
        mesh_slot: 'dti_tracts',
        material_mode: M.NEURAL_CONNECTOME,
        base_color: [0.22, 0.74, 0.97],
        emissive_color: [0.22, 0.74, 0.97],
        emissive_intensity: 0.45,
        metallic: 0.85, roughness: 0.20,
        is_inherently_abstract: true,
        abstract_subdomains: ['individual_synaptic_connectome'],
        calloutAnchor: [0.0, 1.65, 0.01],
        metrics: [
          { scale: 'neural', key: 'brain_network_synchrony_r', label: 'Network Sync R', unit: '0-1' },
          { scale: 'neural', key: 'neural_drive_efficiency', label: 'Neural Drive', unit: 'ratio' },
          { scale: 'neural', key: 'sleep_pressure_process_s', label: 'Process S Pressure', unit: '0-1' },
          { scale: 'neural', key: 'circadian_alignment_index', label: 'Circadian Align.', unit: '0-1' },
        ],
      }, () => dtiData().geometry);

      const spinalData = once(buildSpinalAndPeripheralNervesGeometry);
      lazy(this.curves, 'motorNerves', () => spinalData().motorCurves);
      this._registerNode({
        component_id: 'spinal_peripheral_nerves',
        label_en: 'Spinal Cord & Peripheral Motor Trunks',
        label_ko: '척수 및 말초 운동신경',
        scale_level: 4, visible_scales: [1, 2, 4], layer_group: 'nervous',
        body_system_id: 'nervous', plugin_id: 'bio.neural_brain',
        material_mode: M.NEURAL_CONNECTOME,
        base_color: [0.20, 0.83, 0.65],
        emissive_color: [0.16, 0.78, 0.62],
        emissive_intensity: 0.32,
        metallic: 0.82, roughness: 0.22,
        calloutAnchor: [0.0, 1.30, -0.045],
        metrics: [
          { scale: 'neural', key: 'semg_bilateral_symmetry', label: 'sEMG Symmetry', unit: '0-1' },
          { scale: 'neural', key: 'neural_drive_efficiency', label: 'Motor Drive', unit: 'ratio' },
          { scale: 'neural', key: 'autonomic_tone_balance', label: 'Autonomic Tone', unit: '0-1' },
        ],
      }, () => spinalData().geometry);

      // === SCALE L5: Cellular & Metabolic Micro-World (Origin [0,0,0], r = 0.34m = 10 µm) ===
      this._registerNode({
        component_id: 'cell_plasma_membrane',
        label_en: 'Phospholipid Bilayer & GLUT4/INSR Channels',
        label_ko: '인지질 이중층 및 GLUT4/INSR 채널',
        scale_level: 5, visible_scales: [5], layer_group: 'cellular',
        body_system_id: 'cellular_genomic', plugin_id: 'bio.genomics_virtual_cell',
        mesh_slot: 'custom_micro_mesh',
        material_mode: M.CELL_MEMBRANE_GLASS,
        base_color: [0.18, 0.72, 0.86],
        roughness: 0.14, clearcoat: 0.92, base_opacity: 0.74,
        double_sided: true,
        is_inherently_abstract: true,
        abstract_subdomains: ['intracellular_molecular_dynamics', 'single_cell_spatial_proteomics'],
        calloutAnchor: [0.0, 0.31, 0.0],
        metrics: [
          { scale: 'cellular', key: 'insulin_sensitivity_modifier', label: 'Insulin Sens. Mod.', unit: 'ratio' },
          { scale: 'cellular', key: 'systemic_inflammation_index', label: 'Inflammation Idx', unit: '0-1' },
        ],
      }, () => Geom.createPhospholipidBilayer(0.34, 0.020));

      for (const [id,en,ko,rough,base] of [
        ['cell_reticulum','Rough endoplasmic reticulum','거친면 소포체',true,[.047,.165,.27]],
        ['cell_golgi','Golgi apparatus','골지체',false,[.59,.153,.080]],
      ]) {
        this._registerNode({
          component_id:id,label_en:en,label_ko:ko,
          scale_level:5,visible_scales:[5],layer_group:'cellular',
          body_system_id:'cellular_genomic',plugin_id:'bio.genomics_virtual_cell',
          material_mode:M.CELL_ORGANELLE,base_color:base,double_sided:true,
          is_inherently_abstract:true,abstract_subdomains:['intracellular_molecular_dynamics'],
          upgrade_hint:'Illustrative structure. No subject measurements are linked to this organelle.',
        }, () => buildCisternae(rough));
      }

      this._registerNode({
        component_id: 'cell_mitochondria',
        label_en: 'Mitochondria & Cristae (ATP / ROS Flux)',
        label_ko: '미토콘드리아 · 크리스타 (ATP/ROS 대사)',
        scale_level: 5, visible_scales: [5], layer_group: 'cellular',
        body_system_id: 'cellular_genomic', plugin_id: 'bio.genomics_virtual_cell',
        material_mode: M.CELL_ORGANELLE,
        base_color: [0.77, 0.23, 0.061],
        emissive_color: [0.98, 0.78, 0.12],
        emissive_intensity: 0.42,
        roughness: 0.24, double_sided: true,
        is_inherently_abstract: true,
        abstract_subdomains: ['intracellular_molecular_dynamics'],
        calloutAnchor: [-0.16, -0.06, 0.05],
        metrics: [
          { scale: 'cellular', key: 'mitochondrial_atp_flux_index', label: 'ATP Synthesis Flux', unit: '0-1' },
          { scale: 'cellular', key: 'cellular_ros_index', label: 'Cellular ROS Flux', unit: '0-1' },
          { scale: 'cellular', key: 'pathway_ampk_activity', label: 'AMPK Activity', unit: '0-1' },
        ],
      }, () => buildCellMitochondriaGeometry());

      this._registerNode({
        component_id: 'cell_nucleus_chromatin',
        label_en: 'Nucleus & DNA Epigenetic Chromatin Halo',
        label_ko: '세포핵 및 DNA 후성유전 크로마틴',
        scale_level: 5, visible_scales: [5], layer_group: 'cellular',
        body_system_id: 'cellular_genomic', plugin_id: 'bio.genomics_virtual_cell',
        material_mode: M.CELL_NUCLEUS,
        base_color: [0.38, 0.65, 0.98],
        emissive_color: [0.22, 0.68, 0.96],
        emissive_intensity: 0.36,
        roughness: 0.18, base_opacity: 0.72,
        double_sided: true,
        is_inherently_abstract: true,
        abstract_subdomains: ['single_cell_spatial_proteomics'],
        calloutAnchor: [0.0, 0.07, -0.06],
        metrics: [
          { scale: 'cellular', key: 'epigenetic_age_accel_yr', label: 'Epigenetic Age Accel', unit: 'yr' },
          { scale: 'cellular', key: 'mps_rate_modifier', label: 'MPS Rate Mod.', unit: 'ratio' },
          { scale: 'physiology', key: 'biological_aging_pace', label: 'Aging Pace', unit: 'yr/yr' },
        ],
      }, () => buildCellNucleusChromatinGeometry());

      // 6 Explicitly Labeled Interactive 3D Abstract Signaling Pathway Nodes
      const pathwayNodeGeom = once(() => buildPathwayNodeGeometry());
      const pathwayPosById = {};
      for (let i = 0; i < L5_PATHWAY_SPECS.length; i++) {
        const ps = L5_PATHWAY_SPECS[i];
        pathwayPosById[ps.id] = ps.pos;
        this._registerNode({
          component_id: ps.componentId,
          label_en: `${ps.labelEn} [Abstract Pathway Node]`,
          label_ko: `${ps.labelKo} [추상 신호전달 노드]`,
          scale_level: 5, visible_scales: [5], layer_group: 'cellular',
          body_system_id: 'cellular_genomic', plugin_id: 'bio.genomics_virtual_cell',
          pathway_id: ps.id,
          material_mode: M.PATHWAY_NODE,
          base_color: ps.color,
          emissive_color: ps.color,
          emissive_intensity: 0.72,
          roughness: 0.15, base_opacity: 1.0,
          is_inherently_abstract: true,
          abstract_subdomains: ['intracellular_molecular_dynamics'],
          localPosition: ps.pos.slice(),
          calloutAnchor: ps.pos.slice(),
          metrics: [
            { scale: 'cellular', key: 'pathway_mtor_activity', label: 'mTORC1 Axis', unit: '0-1' },
            { scale: 'cellular', key: 'pathway_ampk_activity', label: 'AMPK Axis', unit: '0-1' },
            { scale: 'cellular', key: 'pathway_nfkb_activity', label: 'NF-κB Axis', unit: '0-1' },
            { scale: 'cellular', key: 'pathway_nrf2_activity', label: 'NRF2 Axis', unit: '0-1' },
          ],
        }, pathwayNodeGeom);
      }

      // 7 Directed Curved Signaling Pathway Conduits
      const edgeDefs = [
        { src: 'insulin_receptor', dst: 'glut4',            effect: 'activate', color: [0.13, 0.83, 0.93] },
        { src: 'ampk',             dst: 'glut4',            effect: 'activate', color: [0.20, 0.83, 0.60] },
        { src: 'insulin_receptor', dst: 'mtor',             effect: 'activate', color: [0.38, 0.65, 0.98] },
        { src: 'ampk',             dst: 'mtor',             effect: 'inhibit',  color: [0.98, 0.62, 0.24] },
        { src: 'ampk',             dst: 'nrf2',             effect: 'activate', color: [0.98, 0.75, 0.14] },
        { src: 'nfkb',             dst: 'insulin_receptor', effect: 'inhibit',  color: [0.97, 0.35, 0.42] },
        { src: 'nrf2',             dst: 'nfkb',             effect: 'inhibit',  color: [0.98, 0.75, 0.14] },
      ];
      this.curves.pathwayEdges = [];
      const edgeParts = [];
      for (let i = 0; i < edgeDefs.length; i++) {
        const ed = edgeDefs[i];
        const p0 = pathwayPosById[ed.src];
        const p1 = pathwayPosById[ed.dst];
        const mid = [
          (p0[0] + p1[0]) * 0.5,
          (p0[1] + p1[1]) * 0.5 + 0.032,
          (p0[2] + p1[2]) * 0.5 + 0.036,
        ];
        const pts = [p0, mid, p1];
        this.curves.pathwayEdges.push({ pts, effect: ed.effect, color: ed.color });
        edgeParts.push(() => Geom.createTubeAlongBezier(pts, 0.00105, 26, 7, { stress: ed.effect === 'activate' ? 0.9 : 0.35 }));
      }
      this._registerNode({
        component_id: 'pathway_edges',
        label_en: 'Directed Signaling Pathway Edges (7 Cross-Talk Links)',
        label_ko: '세포 신호전달 방향성 경로 (7개)',
        scale_level: 5, visible_scales: [5], layer_group: 'cellular',
        body_system_id: 'cellular_genomic', plugin_id: 'bio.genomics_virtual_cell',
        material_mode: M.PATHWAY_LINK,
        base_color: [0.22, 0.78, 0.92],
        emissive_color: [0.22, 0.78, 0.92],
        emissive_intensity: 0.45, base_opacity:.95,
        metallic: 0.85, roughness: 0.22,
        pickable: false,
      }, () => Geom.mergeGeometries(edgeParts.map(build => build())));
    }

    _initParticles() {
      if (!this.renderer || typeof this.renderer.createParticleSystem !== 'function') return;
      this.particleSystems.blood = this.renderer.createParticleSystem(420);
      this.particleSystems.neural = this.renderer.createParticleSystem(360);
      this.particleSystems.cellAtpGlut4 = this.renderer.createParticleSystem(340);
      this.particleSystems.cellRosSignals = this.renderer.createParticleSystem(180);
    }

    rebuildGPUResources() {
      if (!this.renderer) return;
      for (let i = 0; i < this.nodes.length; i++) {
        const node = this.nodes[i];
        if (this.unloaded?.has(node)) continue;
        const hasCustom = Boolean(node.geometry && node.geometry !== node.proceduralGeometry);
        node.proceduralGpuMesh = node.proceduralGeometry ? this.renderer.uploadMesh(node.proceduralGeometry) : null;
        node.gpuMesh = hasCustom ? this.renderer.uploadMesh(node.geometry) : node.proceduralGpuMesh;
      }
      if (this.particleSystems.blood) this._initParticles();
    }

    setScale(scaleLevel, subFocus, immediate) {
      const s = MathLib.clamp(scaleLevel | 0, 1, 5);
      this.activeScale = s;
      this.subFocus = (s === 3 && subFocus) ? subFocus : null;
      const presetLayers = (this.subFocus === 'l4_l5_fem' || this.subFocus === 'knee_fem')
        ? FEM_LAYER_OVERRIDE
        : LAYER_DEFAULTS_BY_SCALE[s];
      this.targetLayerOpacities = Object.assign({}, presetLayers);
      if (immediate) {
        this.layerOpacities = Object.assign({}, presetLayers);
        this.macroFade = s === 5 ? 0.0 : 1.0;
        this.microFade = s === 5 ? 1.0 : 0.0;
      }
    }

    setLayerOpacity(layer, value) {
      const v = MathLib.clamp(Number(value), 0.0, 1.0);
      this.layerOpacities[layer] = v;
      this.targetLayerOpacities[layer] = v;
    }

    syncHonestyFromPayload(payload) {
      if (!payload) return;
      const sysById = {};
      (payload.body_systems || []).forEach((s) => { if (s && s.id) sysById[s.id] = s; });
      const pluginById = {};
      (payload.plugins || []).forEach((p) => { if (p && p.plugin_id) pluginById[p.plugin_id] = p; });
      const l5PathwaysById = {};
      const l5View = payload.scale_views && payload.scale_views.L5_cellular;
      if (l5View && Array.isArray(l5View.pathways)) {
        l5View.pathways.forEach((pw) => { if (pw && pw.id) l5PathwaysById[pw.id] = pw; });
      }
      const meshSet = new Set(
        (payload.anatomical_meshes || [])
          .filter((m) => m && typeof m === 'object' && m.organ_id)
          .map((m) => String(m.organ_id).toLowerCase())
      );

      for (let i = 0; i < this.nodes.length; i++) {
        const node = this.nodes[i];
        // Preserve active client-side drop-in MRI mesh override
        if (node.badge_override) {
          node.fidelity_tier = 'L2';
          node.calibration_status = 'Subject-Calibrated';
          continue;
        }
        if (node.pathway_id && l5PathwaysById[node.pathway_id]) {
          const pw = l5PathwaysById[node.pathway_id];
          node.fidelity_tier = pw.fidelity_tier || 'L0';
          node.calibration_status = pw.calibration_status || 'Abstract / Surrogate';
          if (pw.upgrade_hint) node.upgrade_hint = pw.upgrade_hint;
          continue;
        }
        const sys = sysById[node.body_system_id];
        const plg = pluginById[node.plugin_id];
        if (node.mesh_slot && meshSet.has(node.mesh_slot.toLowerCase())) {
          node.fidelity_tier = 'L2';
          node.calibration_status = 'Subject-Calibrated';
        } else if (plg) {
          node.fidelity_tier = plg.fidelity || (sys ? sys.current_fidelity : 'L0');
          node.calibration_status = plg.calibration_status || 'Abstract / Surrogate';
          if (plg.upgrade_hint) node.upgrade_hint = plg.upgrade_hint;
        } else if (sys) {
          node.fidelity_tier = sys.current_fidelity || 'L0';
          node.calibration_status = sys.calibration_status || 'Abstract / Surrogate';
          if (sys.upgrade_hint) node.upgrade_hint = sys.upgrade_hint;
        }
      }
    }

    replaceSlotMesh(slotId, parsedMesh, filename) {
      const node = this.slotNodeMap.get(slotId) || this.nodeById.get(slotId);
      if (!node) {
        throw new Error(`Unknown anatomical mesh slot: ${slotId}`);
      }
      const refBounds = node.proceduralGeometry.bounds;
      const rawExtent = parsedMesh.bounds ? parsedMesh.bounds.maxExtent : 1.0;
      const rasToYup = rawExtent > 10.0; // Auto-detect mm-scale RAS+ medical meshes
      const targetCenter = node.localPosition ? [0.0, 0.0, 0.0] : refBounds.center;
      const targetExtent = Math.max(refBounds.maxExtent, 0.06);

      const normRes = MathLib.normalizeToSlotBounds(parsedMesh.positions, targetCenter, targetExtent, {
        rasToYup,
        uniformScale: true,
      });
      let normals = parsedMesh.normals;
      if (rasToYup && normals) {
        const rotN = new Float32Array(normals.length);
        for (let i = 0; i < normals.length; i += 3) {
          rotN[i] = -normals[i];
          rotN[i + 1] = normals[i + 2];
          rotN[i + 2] = normals[i + 1];
        }
        normals = rotN;
      }
      const finalGeom = Geom.finalizeGeometry(
        normRes.positions,
        normals,
        parsedMesh.uvs,
        parsedMesh.stress,
        parsedMesh.indices
      );

      if (node.gpuMesh && node.gpuMesh !== node.proceduralGpuMesh && this.renderer) {
        this.renderer.disposeMesh(node.gpuMesh);
      }
      node.geometry = finalGeom;
      node.gpuMesh = this.renderer ? this.renderer.uploadMesh(finalGeom) : null;
      node.fidelity_tier = 'L2';
      node.calibration_status = 'Subject-Calibrated';
      node.badge_override = 'L2 Subject MRI 3D Mesh';
      node.custom_mesh_name = String(filename || 'subject_mesh');
      this.customMeshes.set(slotId, {
        slotId,
        filename: node.custom_mesh_name,
        format: parsedMesh.format,
        triangleCount: finalGeom.triangleCount,
        vertexCount: finalGeom.vertexCount,
      });
      return node;
    }

    revertSlotMesh(slotId, payload) {
      const node = this.slotNodeMap.get(slotId) || this.nodeById.get(slotId);
      if (!node) return null;
      if (node.gpuMesh && node.gpuMesh !== node.proceduralGpuMesh && this.renderer) {
        this.renderer.disposeMesh(node.gpuMesh);
      }
      node.geometry = node.proceduralGeometry;
      node.gpuMesh = node.proceduralGpuMesh;
      node.badge_override = null;
      node.custom_mesh_name = null;
      this.customMeshes.delete(slotId);
      if (payload) this.syncHonestyFromPayload(payload);
      return node;
    }

    _updateParticles(timeSec, payload) {
      const sv = (payload && payload.scale_views) || {};
      const l3 = sv.L3_organs_fem || {};
      const l4 = sv.L4_neural || {};
      const l5 = sv.L5_cellular || {};

      // 1. L3 Pulsatile Aortic & IVC Blood Flow
      const blood = this.particleSystems.blood;
      if (blood) {
        const isFemFocus = this.activeScale === 3 && (this.subFocus === 'l4_l5_fem' || this.subFocus === 'knee_fem');
        const bloodFade = this.macroFade * Math.max(
          this.layerOpacities.vasculature || 0.0,
          (this.activeScale === 3 && !isFemFocus) ? 0.95 : 0.0
        );
        blood.scaleFade = bloodFade;
        if (bloodFade <= 0.004) {
          blood.activeCount = 0;
        } else {
          const hr = l3.heart_rate_bpm || 60.0;
          const wss = l3.aortic_peak_wss_pa || 1.8;
          const beatFreq = MathLib.clamp(hr, 40, 200) / 60.0;
          const beatPhase = (timeSec * beatFreq) % 1.0;
          const systoleBoost = 1.0 + 1.35 * Math.exp(-Math.pow((beatPhase - 0.16) / 0.08, 2.0));
          const speed = 0.28 * beatFreq * (0.75 + 0.25 * systoleBoost);
          const count = 420;
          blood.activeCount = count;
          const wssHot = MathLib.clamp((wss - 1.2) / 2.2, 0.0, 1.0);

          for (let i = 0; i < count; i++) {
            const isArterial = i < 300;
            const curve = isArterial ? this.curves.aorta : this.curves.ivc;
            const seed = (i * 0.6180339887) % 1.0;
            const u = (seed + timeSec * speed * (isArterial ? 1.0 : 0.65)) % 1.0;
            const pt = evalCubicSpline(curve, u);
            const angle = i * 2.39996 + timeSec * 2.5;
            const jitter = isArterial ? 0.0055 : 0.0045;
            blood.posData[i * 3]     = pt[0] + Math.cos(angle) * jitter;
            blood.posData[i * 3 + 1] = pt[1];
            blood.posData[i * 3 + 2] = pt[2] + Math.sin(angle) * jitter;

            if (isArterial) {
              blood.colorData[i * 4]     = 1.0;
              blood.colorData[i * 4 + 1] = 0.22 + 0.30 * wssHot;
              blood.colorData[i * 4 + 2] = 0.34 - 0.15 * wssHot;
              blood.colorData[i * 4 + 3] = 0.88;
            } else {
              blood.colorData[i * 4]     = 0.28;
              blood.colorData[i * 4 + 1] = 0.50;
              blood.colorData[i * 4 + 2] = 0.98;
              blood.colorData[i * 4 + 3] = 0.72;
            }
            blood.paramData[i * 4]     = isArterial ? 0.0042 : 0.0036;
            blood.paramData[i * 4 + 1] = i * 0.31;
            blood.paramData[i * 4 + 2] = 0.18;
            blood.paramData[i * 4 + 3] = 0.8 + 0.6 * wssHot;
          }
          blood.upload();
        }
      }

      // 2. L4 Neural Action-Potential Firing along DTI & Motor Trunks
      const neural = this.particleSystems.neural;
      if (neural) {
        const neuralFade = this.macroFade * (this.activeScale === 4 ? 1.0 : (this.layerOpacities.nervous || 0.0) * 0.45);
        neural.scaleFade = neuralFade;
        if (neuralFade <= 0.004) {
          neural.activeCount = 0;
        } else {
          const syncR = l4.brain_network_synchrony_r || 0.72;
          const cnsFat = l4.cns_fatigue_index || 0.20;
          const drive = l4.neural_drive_efficiency || 0.94;
          const sym = l4.semg_bilateral_symmetry || 0.96;
          const allCurves = (this.curves.dti || []).concat(this.curves.motorNerves || []);
          const count = 360;
          neural.activeCount = count;
          const speed = 0.35 + 0.55 * drive * (1.0 - 0.4 * cnsFat);

          for (let i = 0; i < count; i++) {
            const cObj = allCurves[i % allCurves.length];
            const phaseOff = (i * 0.371) % 1.0;
            const asymSlow = (cObj.side < 0 && sym < 0.95) ? sym : 1.0;
            const u = (phaseOff + timeSec * speed * asymSlow) % 1.0;
            const pt = evalCubicSpline(cObj.pts, u);
            neural.posData[i * 3]     = pt[0];
            neural.posData[i * 3 + 1] = pt[1];
            neural.posData[i * 3 + 2] = pt[2];

            const isGold = syncR > 0.68 && (i % 4 === 0);
            const isAsymWarn = cObj.side < 0 && sym < 0.92;
            neural.colorData[i * 4]     = isAsymWarn ? 0.98 : (isGold ? 0.99 : 0.22);
            neural.colorData[i * 4 + 1] = isAsymWarn ? 0.64 : (isGold ? 0.88 : 0.78);
            neural.colorData[i * 4 + 2] = isAsymWarn ? 0.18 : (isGold ? 0.28 : 1.00);
            neural.colorData[i * 4 + 3] = (0.90 - 0.35 * cnsFat) * asymSlow;
            neural.paramData[i * 4]     = 0.0038;
            neural.paramData[i * 4 + 1] = i * 0.52;
            neural.paramData[i * 4 + 2] = 0.28;
            neural.paramData[i * 4 + 3] = 1.15;
          }
          neural.upload();
        }
      }

      // 3. L5 Golden ATP Energy Bursts & Cyan GLUT4 Glucose Influx
      const atpSys = this.particleSystems.cellAtpGlut4;
      if (atpSys) {
        atpSys.scaleFade = this.microFade;
        if (this.microFade <= 0.004) {
          atpSys.activeCount = 0;
        } else {
          const fluxes = l5.fluxes || {};
          const atpRate = fluxes.atp_synthesis_rate ?? 0.65;
          const glut4Rate = fluxes.glut4_glucose_uptake ?? 0.62;
          const count = 340;
          atpSys.activeCount = count;

          for (let i = 0; i < count; i++) {
            const isAtp = i < 170;
            if (isAtp) {
              const mito = L5_MITO_POSITIONS[i % L5_MITO_POSITIONS.length];
              const prog = ((i * 0.237) + timeSec * (0.28 + 0.42 * atpRate)) % 1.0;
              const ang1 = i * 2.39996;
              const ang2 = (i * 0.713) % Math.PI;
              const r = 0.025 + prog * 0.14;
              atpSys.posData[i * 3]     = mito.pos[0] + Math.sin(ang2) * Math.cos(ang1) * r;
              atpSys.posData[i * 3 + 1] = mito.pos[1] + Math.cos(ang2) * r;
              atpSys.posData[i * 3 + 2] = mito.pos[2] + Math.sin(ang2) * Math.sin(ang1) * r;
              atpSys.colorData[i * 4]     = 0.99;
              atpSys.colorData[i * 4 + 1] = 0.80;
              atpSys.colorData[i * 4 + 2] = 0.10;
              atpSys.colorData[i * 4 + 3] = (1.0 - prog) * (0.45 + 0.55 * atpRate);
              atpSys.paramData[i * 4]     = 0.0017 * (0.7 + 0.5 * atpRate);
              atpSys.paramData[i * 4 + 1] = i * 0.4;
              atpSys.paramData[i * 4 + 2] = 0.22;
              atpSys.paramData[i * 4 + 3] = 1.2;
            } else {
              // Cyan glucose beads streaming inward through GLUT4 channels
              const k = i - 170;
              const prog = ((k * 0.193) + timeSec * (0.25 + 0.45 * glut4Rate)) % 1.0;
              const side = (k % 2 === 0) ? -1.0 : 1.0;
              const start = [side * 0.37, 0.02 + Math.sin(k) * 0.08, 0.16];
              const end = [side * 0.12, -0.04 + Math.cos(k) * 0.06, 0.05];
              atpSys.posData[i * 3]     = MathLib.lerp(start[0], end[0], prog);
              atpSys.posData[i * 3 + 1] = MathLib.lerp(start[1], end[1], prog);
              atpSys.posData[i * 3 + 2] = MathLib.lerp(start[2], end[2], prog);
              atpSys.colorData[i * 4]     = 0.12;
              atpSys.colorData[i * 4 + 1] = 0.85;
              atpSys.colorData[i * 4 + 2] = 0.96;
              atpSys.colorData[i * 4 + 3] = Math.sin(prog * Math.PI) * (0.45 + 0.55 * glut4Rate);
              atpSys.paramData[i * 4]     = 0.0015;
              atpSys.paramData[i * 4 + 1] = k * 0.6;
              atpSys.paramData[i * 4 + 2] = 0.18;
              atpSys.paramData[i * 4 + 3] = 1.0;
            }
          }
          atpSys.upload();
        }
      }

      // 4. L5 Crimson ROS Sparks & Pathway Edge Signal Pulses
      const rosSys = this.particleSystems.cellRosSignals;
      if (rosSys) {
        rosSys.scaleFade = this.microFade;
        if (this.microFade <= 0.004) {
          rosSys.activeCount = 0;
        } else {
          const fluxes = l5.fluxes || {};
          const rosRate = fluxes.ros_oxidative_flux ?? 0.22;
          const count = 180;
          rosSys.activeCount = count;
          const edges = this.curves.pathwayEdges || [];

          for (let i = 0; i < count; i++) {
            if (i < 90) {
              const mito = L5_MITO_POSITIONS[i % L5_MITO_POSITIONS.length];
              const a = i * 1.91 + timeSec * 2.4;
              const b = i * 0.83 - timeSec * 1.6;
              const r = 0.048 + 0.024 * Math.sin(timeSec * 3.0 + i);
              rosSys.posData[i * 3]     = mito.pos[0] + Math.cos(a) * Math.sin(b) * r;
              rosSys.posData[i * 3 + 1] = mito.pos[1] + Math.cos(b) * r * 0.7;
              rosSys.posData[i * 3 + 2] = mito.pos[2] + Math.sin(a) * Math.sin(b) * r;
              rosSys.colorData[i * 4]     = 0.99;
              rosSys.colorData[i * 4 + 1] = 0.24;
              rosSys.colorData[i * 4 + 2] = 0.36;
              rosSys.colorData[i * 4 + 3] = 0.30 + 0.70 * rosRate;
              rosSys.paramData[i * 4]     = 0.0016 * (0.7 + 0.8 * rosRate);
              rosSys.paramData[i * 4 + 1] = i * 0.9;
              rosSys.paramData[i * 4 + 2] = 0.35;
              rosSys.paramData[i * 4 + 3] = 1.3;
            } else {
              const k = i - 90;
              const ed = edges[k % edges.length];
              const u = (1.0-(k%edges.length)*.013-(k/edges.length|0)*.006 + timeSec * 0.55) % 1.0;
              const pt = evalCubicSpline(ed.pts, u);
              rosSys.posData[i * 3]     = pt[0];
              rosSys.posData[i * 3 + 1] = pt[1];
              rosSys.posData[i * 3 + 2] = pt[2];
              rosSys.colorData[i * 4]     = ed.color[0];
              rosSys.colorData[i * 4 + 1] = ed.color[1];
              rosSys.colorData[i * 4 + 2] = ed.color[2];
              rosSys.colorData[i * 4 + 3] = 0.60;
              rosSys.paramData[i * 4]     = 0.00165;
              rosSys.paramData[i * 4 + 1] = k * 0.5;
              rosSys.paramData[i * 4 + 2] = 0.25;
              rosSys.paramData[i * 4 + 3] = 1.2;
            }
          }
          rosSys.upload();
        }
      }
    }

    update(dtSec, timeSec, payload, { layersOnly = false } = {}) {
      const dt = MathLib.clamp(dtSec || 0.016, 0.0, 0.25);
      const alpha = 1.0 - Math.exp(-dt / 0.28);

      const layers = Object.keys(this.targetLayerOpacities);
      for (let i = 0; i < layers.length; i++) {
        const k = layers[i];
        this.layerOpacities[k] = MathLib.lerp(this.layerOpacities[k], this.targetLayerOpacities[k], alpha);
      }

      const tgtMacro = this.activeScale === 5 ? 0.0 : 1.0;
      const tgtMicro = this.activeScale === 5 ? 1.0 : 0.0;
      this.macroFade = MathLib.lerp(this.macroFade, tgtMacro, alpha);
      this.microFade = MathLib.lerp(this.microFade, tgtMicro, alpha);
      if (Math.abs(this.macroFade - tgtMacro) < 0.002) this.macroFade = tgtMacro;
      if (Math.abs(this.microFade - tgtMicro) < 0.002) this.microFade = tgtMicro;

      // The reference atlas shares layer fades but draws its own anatomy.
      // Do not create procedural meshes or particles until they are visible.
      if (layersOnly) return { drawItems: [], particleSystems: [] };
      if (!this.particleSystems.blood) this._initParticles();

      const sv = (payload && payload.scale_views) || {};
      const l1 = sv.L1_surface || {};
      const l2 = sv.L2_musculoskeletal || {};
      const l3 = sv.L3_organs_fem || {};
      const l4 = sv.L4_neural || {};
      const l5 = sv.L5_cellular || {};
      const iv = (payload && payload.intervention) || {};

      const heightScale = MathLib.clamp((l1.height_cm || 175.0) / 175.0, 0.85, 1.18);
      this.lastHeightScale = heightScale;
      const bodyScaleMat = MathLib.Mat4.fromScaling([1.0, heightScale, 1.0]);

      const kneeJrf = l2.peak_knee_jrf_bw || 2.8;
      const lumbarN = l2.lumbar_l4_l5_compression_n || 1450.0;
      const boneT = l2.bone_density_t_score !== undefined ? l2.bone_density_t_score : 0.2;
      const mActMap = l2.muscle_group_activation || {};
      const mFatMap = l2.muscle_group_fatigue || {};
      const defaultFat = l2.muscle_fatigue || 0.18;

      const hrBpm = l3.heart_rate_bpm || 60.0;
      const respBpm = l3.respiratory_rate_bpm || 14.0;
      const liverPdff = l3.liver_fat_pdff_pct !== undefined ? l3.liver_fat_pdff_pct : 4.5;
      const l4Mpa = l3.l4_l5_disc_von_mises_mpa || 1.15;
      const kneeStrain = l3.knee_cartilage_peak_strain_pct || 11.5;
      const resBw = iv.resistance_load_bw !== undefined ? iv.resistance_load_bw : 0.5;

      const neuralDrive = l4.neural_drive_efficiency || 0.94;
      const cnsFat = l4.cns_fatigue_index || 0.20;
      const semgSym = l4.semg_bilateral_symmetry || 0.96;

      const epiAge = l5.epigenetic_age_accel_yr || 0.0;
      const atpFlux = (l5.fluxes && l5.fluxes.atp_synthesis_rate) || 0.65;
      const rosFlux = (l5.fluxes && l5.fluxes.ros_oxidative_flux) || 0.22;
      const pathwayActById = {};
      (l5.pathways || []).forEach((pw) => { if (pw && pw.id) pathwayActById[pw.id] = pw.activity; });

      const drawItems = [];

      for (let i = 0; i < this.nodes.length; i++) {
        const node = this.nodes[i];
        const isMicro = node.scale_level === 5;
        const scaleFade = isMicro ? this.microFade : this.macroFade;
        if (scaleFade <= 0.004) continue;

        let opacity = node.base_opacity;
        if (node.layer_group === 'backdrop') {
          opacity = this.activeScale <= 2 ? 0.92 : 0.0;
        } else if (node.layer_group === 'overlays') {
          const showOverlays = this.activeScale === 2 || this.subFocus === 'l4_l5_fem' || this.subFocus === 'knee_fem';
          opacity = showOverlays ? 0.92 : 0.0;
        } else if (node.layer_group === 'fem') {
          const showFem = this.activeScale === 2 || this.activeScale === 3;
          opacity = showFem ? 1.0 : 0.0;
        } else if (node.layer_group === 'cellular') {
          opacity = node.base_opacity;
        } else {
          const layerSlider = this.layerOpacities[node.layer_group];
          opacity = (layerSlider !== undefined ? layerSlider : 1.0) * node.base_opacity;
        }

        if (opacity * scaleFade <= 0.004) continue;

        let modelMatrix = isMicro ? MathLib.Mat4.identity() : bodyScaleMat;
        let baseColor = node.base_color.slice();
        let emissiveColor = node.emissive_color.slice();
        let emissiveIntensity = node.emissive_intensity;
        let activation = 0.25;
        let fatigue = defaultFat;
        let femStressScale = 1.0;
        let femDeform = 0.0;
        let organPulseMode = 0;
        let liverPdffUniform = -1.0;

        if (node.localPosition && !isMicro) {
          const lp = [node.localPosition[0], node.localPosition[1] * heightScale, node.localPosition[2]];
          if (node.component_id === 'vec_knee_jrf_left' || node.component_id === 'vec_knee_jrf_right') {
            const asymBoost = (node.component_id === 'vec_knee_jrf_left' && semgSym < 0.95) ? (1.0 + (1.0 - semgSym) * 1.4) : 1.0;
            const lenScale = MathLib.clamp((0.45 + 0.22 * kneeJrf) * asymBoost, 0.4, 2.2);
            const urgency = MathLib.clamp((kneeJrf - 2.2) / 3.5, 0.0, 1.0);
            baseColor = [MathLib.lerp(0.20, 0.98, urgency), MathLib.lerp(0.82, 0.26, urgency), MathLib.lerp(0.98, 0.22, urgency)];
            emissiveColor = baseColor.slice();
            modelMatrix = MathLib.Mat4.composeTRS(lp, [0.08, 0.0, Math.PI], [1.0, lenScale, 1.0]);
          } else if (node.component_id === 'vec_lumbar_comp_top') {
            const lenScale = MathLib.clamp(0.35 + (lumbarN / 2200.0), 0.35, 1.85);
            const urgency = MathLib.clamp((lumbarN - 1200.0) / 2200.0, 0.0, 1.0);
            baseColor = [MathLib.lerp(0.96, 1.0, urgency), MathLib.lerp(0.68, 0.20, urgency), 0.16];
            emissiveColor = baseColor.slice();
            modelMatrix = MathLib.Mat4.composeTRS([0.0, (1.0125 + 0.03 + 0.16 * lenScale) * heightScale, -0.0365], [0.0, 0.0, Math.PI], [1.0, lenScale, 1.0]);
          } else if (node.component_id === 'vec_lumbar_comp_bot') {
            const lenScale = MathLib.clamp(0.35 + (lumbarN / 2200.0), 0.35, 1.85);
            const urgency = MathLib.clamp((lumbarN - 1200.0) / 2200.0, 0.0, 1.0);
            baseColor = [MathLib.lerp(0.96, 1.0, urgency), MathLib.lerp(0.68, 0.20, urgency), 0.16];
            emissiveColor = baseColor.slice();
            modelMatrix = MathLib.Mat4.composeTRS([0.0, (1.0125 - 0.03 - 0.16 * lenScale) * heightScale, -0.0365], [0.0, 0.0, 0.0], [1.0, lenScale, 1.0]);
          } else {
            modelMatrix = MathLib.Mat4.composeTRS(lp, null, [1.0, heightScale, 1.0]);
          }
        }

        if (node.muscle_key) {
          if (node.muscle_key === 'biceps_triceps') {
            activation = 0.5 * ((mActMap.deltoids || 0.25) + (mActMap.pectorals || 0.25));
            fatigue = 0.5 * ((mFatMap.deltoids || defaultFat) + (mFatMap.pectorals || defaultFat));
          } else if (node.muscle_key === 'gastrocnemius') {
            activation = 0.85 * (mActMap.quadriceps || 0.25);
            fatigue = 0.85 * (mFatMap.quadriceps || defaultFat);
          } else {
            activation = mActMap[node.muscle_key] !== undefined ? mActMap[node.muscle_key] : 0.25;
            fatigue = mFatMap[node.muscle_key] !== undefined ? mFatMap[node.muscle_key] : defaultFat;
          }
        }

        if (node.component_id === 'organ_heart') {
          organPulseMode = 1;
        } else if (node.component_id === 'organ_lungs') {
          organPulseMode = 2;
        } else if (node.component_id === 'organ_liver') {
          liverPdffUniform = liverPdff;
        } else if (node.component_id === 'fem_l4_l5_disc') {
          femStressScale = MathLib.clamp(l4Mpa / 2.2, 0.28, 1.55);
          femDeform = MathLib.clamp((l4Mpa / 3.8) * (0.55 + 0.45 * resBw) * (0.85 + 0.15 * Math.sin(timeSec * 2.2)), 0.02, 0.34);
        } else if (node.component_id === 'fem_knee_cartilage') {
          femStressScale = MathLib.clamp(kneeStrain / 15.0, 0.30, 1.55);
          femDeform = MathLib.clamp((kneeStrain / 65.0) * (0.85 + 0.15 * Math.sin(timeSec * 2.8)), 0.01, 0.28);
        } else if (node.component_id === 'cell_mitochondria') {
          emissiveIntensity = 0.25 + 0.65 * atpFlux;
          emissiveColor = [MathLib.lerp(0.95, 1.0, rosFlux), MathLib.lerp(0.76, 0.35, rosFlux), 0.14];
        } else if (node.component_id === 'cell_nucleus_chromatin') {
          const epiT = MathLib.clamp((epiAge + 2.0) / 5.0, 0.0, 1.0);
          baseColor = [
            MathLib.lerp(0.18, 0.96, epiT),
            MathLib.lerp(0.83, 0.28, epiT),
            MathLib.lerp(0.75, 0.38, epiT),
          ];
          emissiveColor = baseColor.slice();
        } else if (node.pathway_id) {
          const act = pathwayActById[node.pathway_id] !== undefined ? pathwayActById[node.pathway_id] : 0.5;
          const sc = 0.78 + 0.65 * act + 0.05 * Math.sin(timeSec * 2.6 + i);
          modelMatrix = MathLib.Mat4.composeTRS(node.localPosition, [0.0, timeSec * 0.45, 0.0], [sc, sc, sc]);
          emissiveIntensity = 0.40 + 0.95 * act;
        }

        node.modelMatrix = modelMatrix;

        drawItems.push({
          componentId: node.component_id,
          gpuMesh: node.gpuMesh,
          modelMatrix,
          materialMode: node.material_mode,
          baseColor,
          emissiveColor,
          emissiveIntensity,
          metallic: node.metallic,
          roughness: node.roughness,
          opacity,
          clearcoat: node.clearcoat,
          scaleFade,
          doubleSided: node.double_sided,
          twoPassTransparent: node.two_pass_transparent,
          additive: node.additive,
          highlight: node.component_id === this.selectedComponentId ? 1.0 : 0.0,
          activation,
          fatigue,
          boneTScore: boneT,
          liverPdff: liverPdffUniform,
          femStressScale,
          femDeform,
          organPulseMode,
          heartRateBpm: hrBpm,
          respRateBpm: respBpm,
          neuralDrive,
          cnsFatigue: cnsFat,
        });
      }

      this._updateParticles(timeSec, payload);

      const activeParticles = Object.values(this.particleSystems);
      return { drawItems, particleSystems: activeParticles };
    }

    _pickPriorityTier(node) {
      const id = node.component_id;
      if (this.activeScale === 5) {
        if (node.pathway_id || id.startsWith('pathway_')) return 0;
        if (id !== 'cell_plasma_membrane') return 1;
        return 2;
      }
      if (this.activeScale === 4) {
        if (node.layer_group === 'nervous') return 0;
        return 1;
      }
      if (this.activeScale === 3) {
        // Test compact focal organs and FEM stress meshes before bilateral spanning organs and outer ribcage/muscles
        if (id === 'organ_heart' || id === 'organ_liver' || id.startsWith('fem_')) return 0;
        if (id.startsWith('organ_') || id.startsWith('vasc')) return 1;
        return 2;
      }
      if (this.activeScale === 2) {
        // Prioritize visible MSK skeleton, muscles, FEM, and overlays over dim internal organs
        if (node.layer_group === 'skeleton' || node.layer_group === 'muscles' || node.layer_group === 'fem' || node.layer_group === 'overlays') {
          return 0;
        }
        return 1;
      }
      return 0;
    }

    pickNode(rayOrigin, rayDir) {
      const ray = { origin: rayOrigin, direction: rayDir };
      const bestByTier = new Map();
      const tmpCorner = new Float32Array(3);

      for (let i = 0; i < this.nodes.length; i++) {
        const node = this.nodes[i];
        if (!node.pickable || !node.geometry || !node.geometry.bounds) continue;
        // Exclude translucent outer dermal shell from picking when inspecting interior scales (L2-L5)
        if (node.component_id === 'dermal_shell' && this.activeScale >= 2) continue;

        const isMicro = node.scale_level === 5;
        const scaleFade = isMicro ? this.microFade : this.macroFade;
        if (scaleFade <= 0.15) continue;
        if (!isMicro && node.layer_group !== 'fem' && node.layer_group !== 'overlays') {
          const op = (this.layerOpacities[node.layer_group] || 0.0) * node.base_opacity;
          if (op <= 0.08) continue;
        } else if (!isMicro && node.layer_group === 'overlays') {
          const showOverlays = this.activeScale === 2 || this.subFocus === 'l4_l5_fem' || this.subFocus === 'knee_fem';
          if (!showOverlays) continue;
        } else if (!isMicro && node.layer_group === 'fem') {
          if (this.activeScale !== 2 && this.activeScale !== 3) continue;
        }

        const m = node.modelMatrix;
        const b = node.geometry.bounds;
        const worldCenter = MathLib.Vec3.transformMat4(b.center, m);
        let hitT = null;

        if (node.pathway_id) {
          // Bounding-sphere intersection for rotating L5 signaling pathway nodes (rotation-invariant)
          const sx = Math.hypot(m[0], m[1], m[2]);
          const sy = Math.hypot(m[4], m[5], m[6]);
          const sz = Math.hypot(m[8], m[9], m[10]);
          const maxScale = Math.max(sx, sy, sz, 0.5);
          const worldRadius = (b.radius || 0.03) * maxScale + 0.016;
          hitT = MathLib.Ray.raySphereIntersect(ray, worldCenter, worldRadius);
        } else {
          // Transform all 8 corners of local AABB so rotated nodes never collapse
          let minX = Infinity, minY = Infinity, minZ = Infinity;
          let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
          for (let ci = 0; ci < 8; ci++) {
            const lx = (ci & 1) ? b.max[0] : b.min[0];
            const ly = (ci & 2) ? b.max[1] : b.min[1];
            const lz = (ci & 4) ? b.max[2] : b.min[2];
            MathLib.Vec3.transformMat4([lx, ly, lz], m, tmpCorner);
            if (tmpCorner[0] < minX) minX = tmpCorner[0];
            if (tmpCorner[1] < minY) minY = tmpCorner[1];
            if (tmpCorner[2] < minZ) minZ = tmpCorner[2];
            if (tmpCorner[0] > maxX) maxX = tmpCorner[0];
            if (tmpCorner[1] > maxY) maxY = tmpCorner[1];
            if (tmpCorner[2] > maxZ) maxZ = tmpCorner[2];
          }
          const pad = isMicro ? 0.016 : 0.012;
          const minBox = [minX - pad, minY - pad, minZ - pad];
          const maxBox = [maxX + pad, maxY + pad, maxZ + pad];
          hitT = MathLib.Ray.rayAABBIntersect(ray, minBox, maxBox);
        }

        if (hitT !== null && Number.isFinite(hitT)) {
          const tier = this._pickPriorityTier(node);
          const cur = bestByTier.get(tier);
          if (!cur || hitT < cur.distance) {
            bestByTier.set(tier, {
              node,
              distance: hitT,
              hitPoint: MathLib.Vec3.scaleAndAdd(rayOrigin, rayDir, hitT),
              worldCenter,
            });
          }
        }
      }

      if (bestByTier.size === 0) return null;
      const tiers = Array.from(bestByTier.keys()).sort((a, b) => a - b);
      return bestByTier.get(tiers[0]);
    }

    getProjectedCallouts(camera, width, height) {
      const aspect = Math.max(width / Math.max(height, 1), 1e-4);
      const vp = camera.getViewProjMatrix(aspect);
      const hScale = this.lastHeightScale || 1.0;
      const targetIds = this.activeScale === 5
        ? ['pathway_insulin_receptor', 'pathway_glut4', 'pathway_ampk', 'pathway_mtor', 'pathway_nfkb', 'pathway_nrf2', 'cell_mitochondria', 'cell_nucleus_chromatin', 'cell_golgi', 'cell_reticulum', 'cell_plasma_membrane']
        : this.activeScale === 4
          ? ['brain_cortex', 'dti_tracts', 'spinal_peripheral_nerves']
          : this.activeScale === 3
            ? ['organ_heart', 'organ_liver', 'organ_lungs', 'fem_l4_l5_disc', 'fem_knee_cartilage']
            : this.activeScale === 2
              ? ['skeleton_spine', 'muscle_quadriceps', 'fem_l4_l5_disc', 'vec_knee_jrf_left']
              : ['dermal_shell', 'organ_heart', 'skeleton_spine'];

      const callouts = [];
      for (let i = 0; i < targetIds.length; i++) {
        const node = this.nodeById.get(targetIds[i]);
        if (!node) continue;
        const p = node.calloutAnchor || [0, 0, 0];
        const x = p[0];
        const y = node.scale_level === 5 ? p[1] : p[1] * hScale;
        const z = p[2];
        const clipX = vp[0] * x + vp[4] * y + vp[8] * z + vp[12];
        const clipY = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
        const clipZ = vp[2] * x + vp[6] * y + vp[10] * z + vp[14];
        const clipW = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
        if (clipW <= 0.05) continue;
        const ndcX = clipX / clipW;
        const ndcY = clipY / clipW;
        const ndcZ = clipZ / clipW;
        if (ndcZ < -1.0 || ndcZ > 1.0 || ndcX < -0.95 || ndcX > 0.95 || ndcY < -0.92 || ndcY > 0.92) continue;
        callouts.push({
          component_id: node.component_id,
          label: node.pathway_id ? node.label_en.replace(' [Abstract Pathway Node]', '') : node.label_en,
          fidelity_tier: node.badge_override || node.fidelity_tier,
          calibration_status: node.calibration_status,
          screenX: (ndcX * 0.5 + 0.5) * width,
          screenY: (0.5 - ndcY * 0.5) * height,
          selected: node.component_id === this.selectedComponentId,
        });
      }
      return callouts;
    }

    getStats() {
      let totalVerts = 0;
      let totalTris = 0;
      for (let i = 0; i < this.nodes.length; i++) {
        const g = this.nodes[i].geometry;
        if (g) {
          totalVerts += g.vertexCount;
          totalTris += g.triangleCount;
        }
      }
      return {
        nodeCount: this.nodes.length,
        slotCount: this.slotNodeMap.size,
        vertexCount: totalVerts,
        triangleCount: totalTris,
        customSlots: Array.from(this.customMeshes.keys()),
      };
    }
  }

  const API = {
    CAMERA_PRESETS,
    LAYER_DEFAULTS_BY_SCALE,
    FEM_LAYER_OVERRIDE,
    L5_PATHWAY_SPECS,
    SceneGraph5Scale,
  };

  if (typeof root !== 'undefined' && root) {
    root.HWMStudio = root.HWMStudio || {};
    root.HWMStudio.Scenes5Scale = API;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));

/* Original schematic CGM on the atlas upper arm. All local dimensions
 * below are in millimetres. Neither the casing nor the exploded view
 * purports to describe the components of any particular instrument.
 * The normal offsets are illustrative and are not insertion instructions. */
(function (S) {
  'use strict';
  const tau = 2 * Math.PI,
    B = S.Body,
    R = S.ReachRig;
  const repos = new Map(),
    combined = new WeakMap();
  // In the landmark tangent plane, intersect skin triangles with a ray
  // parallel to the local normal. This keeps the adhesive skirt in contact
  // with the scan instead of placing a flat plate at the centre vertex.
  function envelope(mark) {
    const { vertices: v, indices: f } = B.anatomy().layers[0];
    const p = mark.bounds.center;
    const project = (i, d) =>
      1000 * ((v[12 * i] - p[0]) * d[0] + (v[12 * i + 1] - p[1]) * d[1] + (v[12 * i + 2] - p[2]) * d[2]);
    const pts = [];
    for (let i = 0; i < v.length; i += 12) {
      if (Math.hypot(v[i] - p[0], v[i + 1] - p[1], v[i + 2] - p[2]) > 0.068) continue;
      pts[i / 12] = [mark.tangent, mark.other, mark.normal].map((d) => project(i / 12, d));
    }
    const triangles = [];
    for (let j = 0; j < f.length; j += 3) {
      const a = pts[f[j]],
        b = pts[f[j + 1]],
        c = pts[f[j + 2]];
      if (!a || !b || !c) continue;
      const x1 = b[0] - a[0],
        x2 = c[0] - a[0],
        y1 = b[1] - a[1],
        y2 = c[1] - a[1];
      const det = x1 * y2 - y1 * x2;
      if (Math.abs(det) < 1e-8) continue;
      triangles.push([a, x1, x2, y1, y2, det, b[2] - a[2], c[2] - a[2]]);
    }
    return (x, y) => {
      let z = -Infinity;
      for (const [a, x1, x2, y1, y2, det, v, w] of triangles) {
        const u = ((x - a[0]) * y2 - (y - a[1]) * x2) / det;
        const t = ((y - a[1]) * x1 - (x - a[0]) * y1) / det;
        if (u >= -1e-6 && t >= -1e-6 && u + t <= 1.000001) z = Math.max(z, a[2] + u * v + t * w);
      }
      if (!Number.isFinite(z) || Math.abs(z) > 14) throw new RangeError('arm patch');
      return z;
    };
  }
  // Cap the number of cached GPU surfaces when scrubbing the cutaway.
  function fraction(v) {
    if (typeof v === 'boolean') return Number(v);
    if (!Number.isFinite(v) || v < 0 || v > 1) throw new RangeError('patch separation');
    return Math.round(v * 10) / 10;
  }
  function build(open) {
    const mark = S.CgmResolutionScene.landmark();
    const skin = B.anatomy().layers[0],
      i = mark.layerVertex * 8;
    const weights = R.bind(skin).slice(i, i + 8);
    const { patch, pack } = S.ReachProps.surface();
    const base = mark.bounds.center,
      at = envelope(mark);
    const n = mark.normal,
      a = mark.tangent,
      b = mark.other;
    const coord = (x, y, z) => [0, 1, 2].map((j) => 0.001 * (a[j] * x + b[j] * y + n[j] * z));
    const linen = 0xbdd7d2,
      cloud = 0xf2fafb,
      fog = 0xb6ced7,
      silver = 0xa6c1c8;
    const mist = 0x88ddd1,
      teal = 0x08706e,
      deep = 0x143047,
      ink = 0x081723,
      gold = 0xf5ba5a;
    const xy = (t, r) => [r * Math.cos(t), r * Math.sin(t)];
    const turn = (u, r, h) => coord(...xy(tau * u, r), h);
    // A thin woven edge and a continuous upper ramp to the moulding.
    const height = (x, y, r) => {
      const d = Math.min(1, Math.max(0, (r - 15.4) / 4.8)),
        s = d * d * (3 - 2 * d);
      return (1 - s) * 2.54 + s * (at(x, y) + 0.48);
    };
    patch(
      base,
      0,
      128,
      19,
      (u, v) => {
        const r = 20.6 - 8 * v,
          [x, y] = xy(tau * u, r);
        return coord(x, y, height(x, y, r));
      },
      (u, v) => (v < 0.055 ? 0x90b8b5 : v > 0.6 ? 0x81aaa8 : linen),
      15,
    );
    patch(
      base,
      0,
      128,
      1,
      (u, v) => {
        const [x, y] = xy(tau * u, 20.6);
        return coord(x, y, at(x, y) - 0.22 + 0.71 * v);
      },
      0x638c90,
      15,
    );
    function lathe(list, cx = 0, cy = 0, segments = 88) {
      for (let i = 1; i < list.length; i++) {
        const [r, h] = list[i - 1],
          [rr, hh, color, mat = 11, ao = 0.97] = list[i];
        patch(
          base,
          0,
          segments,
          1,
          (u, v) => {
            const [x, y] = xy(tau * u, r + (rr - r) * v);
            return coord(x + cx, y + cy, h + (hh - h) * v);
          },
          color,
          mat,
          ao,
        );
      }
    }
    lathe([
      [0.003, 2.37],
      [14.9, 2.37, ink],
      [15.48, 2.77, teal],
      [15.55, 3.25, fog],
      [15.55, 3.71, cloud],
      [15.29, 3.97, silver, 14],
      [14.47, 3.97, silver, 14],
      [14.45, 3.57, deep],
      [6.62, 3.57, deep],
      [6.44, 3.76, teal],
      [0.002, 3.76, teal],
    ]);
    const z = 4.12 + 16.98 * open;
    lathe([
      [0.003, z - 0.15],
      [14.2, z - 0.15, ink],
      [14.83, z, deep],
      [14.83, z + 0.39, 0x314654],
      [14.68, z + 0.55, teal],
      [13.52, z + 0.55, teal],
      [13.34, z + 0.58, gold, 14],
      [0.003, z + 0.58, 0x245859],
    ]);
    if (open) {
      lathe([
        [0.002, z + 0.56],
        [5.7, z + 0.56, ink],
        [5.7, z + 1, ink],
        [5.5, z + 1.18, silver, 14],
        [0.002, z + 1.18, deep],
      ]);
      for (let k = 0; k < 16; k++) {
        const t = (k * tau) / 16;
        // Pads and traces distinguish the board from the removable cap.
        const [x, y] = xy(t, 10.8);
        lathe(
          [
            [0.001, z + 0.56],
            [0.85, z + 0.56, deep],
            [0.85, z + 0.79, gold, 14],
            [0.001, z + 0.79, gold, 14],
          ],
          x,
          y,
          14,
        );
        patch(
          base,
          0,
          2,
          1,
          (u, v) => coord(...xy(t + 0.045 * (u - 0.5), 10.55 - v * 4.47), z + 0.61),
          gold,
          14,
        );
      }
      for (const r of [12.01, 12.49, 12.97]) {
        patch(base, 0, 98, 1, (u, v) => turn(0.02 + u * 0.96, r - v * 0.15, z + 0.625), gold, 14);
      }
    }
    const lid = 4.65 + 38.15 * open;
    lathe([
      [0.003, lid],
      [14.67, lid, deep],
      [15.12, lid + 0.12, silver, 14],
      [15.42, lid + 0.45, fog],
      [15.42, lid + 1.53, cloud],
      [15.28, lid + 1.94, cloud],
      [14.96, lid + 2.24, cloud],
      [14.39, lid + 2.47, cloud],
      [12.79, lid + 2.62, cloud],
      [12.57, lid + 2.48, fog],
      [12.48, lid + 2.48, silver, 14],
      [12.25, lid + 2.65, cloud],
      [8.94, lid + 2.74, cloud],
      [8.78, lid + 2.63, mist],
      [8.51, lid + 2.46, teal],
      [8.17, lid + 2.45, teal],
      [8, lid + 2.54, deep],
      [7.47, lid + 2.64, deep],
      [0.001, lid + 2.75, ink],
    ]);
    for (const [r, start, len, color] of [
      [6.4, 0.04, 0.42, mist],
      [6.4, 0.49, 0.27, teal],
      [6.4, 0.79, 0.19, 0x478689],
      [4.6, -0.14, 0.5, mist],
      [4.6, 0.42, 0.23, gold],
    ]) {
      patch(base, 0, 50, 1, (u, v) => turn(start + len * u, r - v * 0.47, lid + 2.79), color, 14);
    }
    lathe([
      [0.001, lid + 2.77],
      [1.8, lid + 2.77, deep],
      [1.52, lid + 2.85, teal],
      [0.001, lid + 2.85, mist],
    ]);
    const mesh = pack();
    for (let i = 0; i < mesh.count; i++) mesh.weights.set(weights, i * 8);
    const surface = coord(0, 0, lid + 2.85);
    mesh.center = base.map((v, i) => v + surface[i]);
    return mesh;
  }
  function housing(position = false) {
    const open = fraction(position);
    if (!repos.has(open)) repos.set(open, build(open));
    return repos.get(open);
  }
  function props(other, position) {
    const open = fraction(position);
    const device = housing(open);
    if (!other) return device;
    const views = combined.get(other) ?? new Map();
    if (views.has(open)) return views.get(open);
    function join(a, b) {
      const packed = new a.constructor(a.length + b.length);
      packed.set(a);
      packed.set(b, a.length);
      return packed;
    }
    // Preserve any glass of liquid as the last vertices for software skinning.
    const layer = {
      count: device.count + other.count,
      vertices: join(device.vertices, other.vertices),
      weights: join(device.weights, other.weights),
      indices: join(
        device.indices,
        other.indices.map((v) => v + device.count),
      ),
      liquid: other.liquid ? device.count + other.liquid : 0,
    };
    views.set(open, layer);
    combined.set(other, views);
    return layer;
  }
  let still;
  function attach(pose, open = false) {
    if (!pose) {
      if (!still) {
        const bones = new Float32Array(8 * R.joints);
        for (let i = 3; i < bones.length; i += 8) bones[i] = 1;
        still = { bones, signal: new Float32Array(16), coordinates: S.GaitRig.skeleton.coordinates(bones) };
      }
      pose = still;
    }
    return { ...pose, props: props(pose.props, open) };
  }
  // Optional local material. Pigment and pores use undeformed coordinates,
  // so that the fine detail travels with the arm under the patch.
  const skinStudy = Object.freeze({
    relief: `
        if(uSkinCentre.w>.5){
          float m=rough(local*vec3(2280.,1350.,1680.));
          float n=rough(local*vec3(760.,2620.,2040.)+3.*micro);
          relief+=closeUp*(.000073*(m-.5)+.000038*(n-.5));
        }`,
    finish: `
        if(uSkinCentre.w>.5){
          vec3 delta=local-uSkinCentre.xyz;
          float r=length(delta-uSkinAxis*dot(delta,uSkinAxis));
          float dim=mix(.62,1.,smoothstep(.0202,.02135,r));
          float edgeLight=mix(.86,1.,smoothstep(.0172,.0247,r));
          float freckle=1.-smoothstep(.10,.25,rough(918.*local+micro*.37));
          float flush=(rough(67.*local)-.5)*.055;
          float pore=closeUp*(rough(2660.*local)-.5);
          vec3 tone=vec3(.825,.566,.432)+vec3(.21,.76,.84)*flush+
            vec3(.075,.058,.045)*(micro-.5)+vec3(.067,.054,.035)*pore;
          tone*=1.-.17*freckle*closeUp;
          vec3 warm=tone*(.34+vec3(.87,.86,.80)*diffuse+.55*bounce);
          warm+=vec3(.095,.034,.018)*(1.-diffuse);
          warm+=vec3(.97,.78,.68)*(.046*pow(shine,14.)+.094*pow(shine,107.));
          warm+=vec3(.25,.23,.20)*edge+vec3(.132,.151,.181)*flank;
          warm*=dim*edgeLight*mix(.52,1.,ao);
          lit=mix(lit,warm,1.-smoothstep(.123,.177,length(delta)));
        }`,
  });
  S.SensorTrendPatch = Object.freeze({ housing, attach, skinStudy });
})(globalThis.HWMStudio);

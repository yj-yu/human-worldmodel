/* A right wrist cut from the same BodyParts3D geometry as the full body.
 * All rings are fitted to the actual skin shell. The device is an original
 * illustration. Its dimensions and sensor positions are not E4 specifications.
 * BodyParts3D © The Database Center for Life Science, CC BY 4.0. */
(function (S) {
  'use strict';
  const { sub, cross, dot, unit, sidePoint } = S.GaitRig.skeleton;
  const origin = sidePoint('wrist', -1),
    X = unit(sub(origin, sidePoint('elbow', -1))),
    Z = unit(cross(X, [-1, 0, 0])),
    Y = unit(cross(Z, X));
  const transform = (p) => [dot(X, p), dot(Y, p), dot(Z, p)];
  const base = 0.86,
    TAU = 2 * Math.PI;
  const blank = () => ({ vertices: new Float32Array(), indices: new Uint32Array(), count: 0, triangles: 0 });
  function section({ vertices: v, indices: f, count }) {
    const lookup = new Int32Array(count).fill(-1),
      mesh = [],
      faces = [];
    for (let i = 0; i < count; i++) {
      const k = 12 * i;
      if (v[k] > -0.121 || v[k + 1] > 1.19 || v[k + 1] < 0.59) continue;
      const [x, y, z] = transform(sub([v[k], v[k + 1], v[k + 2]], origin));
      if (x < -0.226 || x > 0.207 || y > 0.08 || y < (x < 0.02 ? -0.055 : -0.07) || Math.abs(z) > 0.094) continue;
      const n = transform([v[k + 3], v[k + 4], v[k + 5]]);
      const fibre = [v[k + 6], v[k + 7], v[k + 8]];
      lookup[i] = mesh.length / 12;
      mesh.push(
        x,
        y + base,
        z,
        ...n,
        ...(Math.floor(v[k + 10] / 4096) === 2 ? transform(fibre) : fibre),
        v[k + 9],
        v[k + 10],
        v[k + 11],
      );
    }
    for (let i = 0; i < f.length; i += 3) {
      const a = lookup[f[i]],
        b = lookup[f[i + 1]],
        c = lookup[f[i + 2]];
      if (a >= 0 && b >= 0 && c >= 0) faces.push(a, b, c);
    }
    return {
      vertices: new Float32Array(mesh),
      indices: new Uint32Array(faces),
      count: mesh.length / 12,
      triangles: faces.length / 3,
    };
  }
  // The band radius comes from triangle / plane intersection, then radial
  // intersections in the section plane. Smooth interpolation between rings
  // preserves the asymmetric wrist, including the ulnar side.
  function sectionRadius({ vertices: v, indices: f }, x) {
    const segments = [];
    for (let k = 0; k < f.length; k += 3) {
      const cut = [];
      for (let i = 0; i < 3; i++) {
        const a = 12 * f[k + i],
          b = 12 * f[k + ((i + 1) % 3)];
        if (v[a] < x === v[b] < x) continue;
        const t = (x - v[a]) / (v[b] - v[a]);
        cut.push(v[a + 1] + t * (v[b + 1] - v[a + 1]) - base, v[a + 2] + t * (v[b + 2] - v[a + 2]));
      }
      if (cut.length === 4) segments.push(cut);
    }
    return Array.from({ length: 128 }, (_, i) => {
      const theta = (TAU * i) / 128,
        s = Math.sin(theta),
        c = Math.cos(theta);
      let d = 0;
      for (const [a, b, p, q] of segments) {
        const t = (a * c - b * s) / (s * (q - b) - c * (p - a));
        if (t >= 0 && t <= 1) d = Math.max(d, (a + t * (p - a)) * s + (b + t * (q - b)) * c);
      }
      if (!(d > 0.014 && d < 0.055)) throw Error('Check wrist skin contour');
      return d;
    });
  }
  const center = [-0.036, base + 0.005, 0.026];
  const nz = unit([0.128, 0.062, 1]),
    nx = unit(cross([0, 1, 0], nz)),
    ny = cross(nz, nx);
  function mount(x, y, z, reverse = false) {
    // Local case dimensions are expressed in mm. Reverse shows the
    // underside of an unclipped sensor module, resting above the arm.
    if (reverse) {
      y = -y;
      z = 39 - z;
    }
    return center.map((a, i) => a + 0.001 * (nx[i] * x + ny[i] * y + nz[i] * z));
  }
  function band(patch, skin) {
    const rings = Array.from({ length: 13 }, (_, i) => sectionRadius(skin, center[0] + (i - 6) * 0.002));
    const mix = (a, b, t) => a + (b - a) * t;
    function fit(x, t) {
      const u = (x + 12) / 2,
        i = Math.max(0, Math.min(11, Math.floor(u)));
      const ang = ((t / TAU) * 128 + 128) % 128,
        j = Math.floor(ang);
      const r = (k) => mix(rings[k][j], rings[k][(j + 1) % 128], ang - j);
      return mix(r(i), r(i + 1), u - i);
    }
    const from = 0.64,
      to = TAU - 0.49;
    function strap(x, t, h) {
      const tip = Math.max(0, 1 - Math.min(t - from, to - t) / 0.52);
      const gap = 0.00052 + tip * tip * 0.0084;
      const radius = fit(x, t) + gap + 0.001 * h;
      return [center[0] + 0.001 * x, base + Math.sin(t) * radius, Math.cos(t) * radius];
    }
    function shell(x1, x2, h1, h2, t0, t1, n, color, material = 15, m = 2) {
      patch([0, 0, 0], 0, n, m, (u, v) => strap(mix(x1, x2, v), mix(t0, t1, u), mix(h1, h2, v)), color, material);
    }
    const rubber = 0x1d3847,
      trim = 0x2b5967,
      dark = 0x102932,
      thread = 0x5fb7af;
    shell(-10.7, 10.7, 2.6, 2.6, from, to, 116, rubber, 15, 16);
    shell(10.7, -10.7, 0, 0, from, to, 116, dark, 15, 12);
    for (const side of [-1, 1]) {
      const edge = (a, b, h, j, color) => shell(side * a, side * b, h, j, from, to, 116, color);
      edge(10.7, 11.4, 2.6, 1.87, trim);
      edge(11.4, 11.4, 1.87, 0.7, rubber);
      edge(11.4, 10.7, 0.7, 0, dark);
      edge(9.6, 9.9, 2.68, 2.68, trim);
      for (let i = 0; i < 44; i++) {
        const a = from + 0.012 + (i * (to - from)) / 44;
        shell(8.55 * side, 8.96 * side, 2.78, 2.78, a, a + 0.061, 3, thread, 15, 1);
      }
    }
    for (let i = 0; i < 36; i++) {
      const a = 1.04 + i * 0.116;
      shell(-7.4, 7.4, 2.68, 2.68, a, a + 0.032, 3, 0x285160, 15, 6);
    }
    for (const offset of [0, 0.24]) {
      const start = 3.72 + offset;
      shell(-11.86, 11.86, 4, 4, start, start + 0.173, 7, offset ? trim : 0x96b7c0, offset ? 15 : 14, 10);
      for (const s of [1, -1]) shell(11.86 * s, 11.4 * s, 4, 0, start, start + 0.173, 7, 0x496879);
    }
  }

  function instrument(skin, reverse) {
    const { patch, pack } = S.ReachProps.surface();
    if (!reverse) band(patch, skin);
    const metal = 0x91b0bd,
      highlight = 0xd9e7e8,
      caseBlue = 0x203b4d,
      dark = 0x08171f,
      teal = 0x5bf4d0,
      glass = 0x0c1c2b,
      amber = 0xfca260;
    function part(n, m, fn, color, type = 14) {
      patch([0, 0, 0], 0, n, m, (u, v) => mount(...fn(u, v), reverse), color, type);
    }
    function lathe(x, y, rings, axis = 'z', n = 88) {
      for (let i = 1; i < rings.length; i++) {
        const [r1, z1] = rings[i - 1],
          [r2, z2, color, type] = rings[i];
        part(
          n,
          1,
          (u, v) => {
            const a = u * TAU,
              r = r1 + v * (r2 - r1),
              height = z1 + (z2 - z1) * v;
            const px = Math.cos(a) * r,
              py = Math.sin(a) * r;
            return axis === 'z' ? [x + px, y + py, height] : [height, x + px, y + py];
          },
          color,
          type,
        );
      }
    }
    function bevel(x, y, z, w, h, d, r, color, type = 14) {
      function boundary(u, b) {
        const t = 4 * u,
          k = Math.floor(t),
          a = (t * Math.PI) / 2;
        return [
          x + Math.cos(a) * (r - b) + (Math.cos((k * Math.PI) / 2 + Math.PI / 4) > 0 ? 1 : -1) * (w / 2 - r),
          y + Math.sin(a) * (r - b) + (Math.sin((k * Math.PI) / 2 + Math.PI / 4) > 0 ? 1 : -1) * (h / 2 - r),
        ];
      }
      const trim = Math.min(d * 0.35, r * 0.6, 0.46);
      for (const [a, b, c, e] of [
        [trim, 0, -d / 2, trim - d / 2],
        [0, 0, trim - d / 2, d / 2 - trim],
        [0, trim, d / 2 - trim, d / 2],
      ]) {
        part(48, 1, (u, v) => [...boundary(u, a + v * (b - a)), z + c + v * (e - c)], color, type);
      }
      for (const side of [1, -1])
        part(
          48,
          1,
          (u, v) => {
            const [a, b] = boundary(u, trim);
            return [x + v * (a - x), y + v * (b - y), z + (side * d) / 2];
          },
          color,
          type,
        );
    }
    // Stepped metallic shell, glass face, bottom sapphire and optical windows.
    lathe(0, 0, [
      [0, -0.42],
      [12.2, -0.42, glass, 11],
      [12.9, 0.23, dark],
      [13.5, 0.52, metal],
      [18, 0.52, caseBlue],
      [20.5, 1.25, metal],
      [21.65, 2.6, caseBlue],
      [21.85, 3.1, metal],
      [21.85, 4, caseBlue],
      [21.94, 4.18, teal],
      [21.94, 4.42, teal],
      [21.9, 4.5, caseBlue],
      [21.9, 9, caseBlue],
      [21.75, 9.65, metal],
      [21.6, 9.84, highlight],
      [20.86, 10.6, metal],
      [19.98, 10.62, caseBlue],
      [19.85, 10.56, highlight],
      [18.9, 10.56, dark],
      [18.48, 10.8, 0x284d60, 11],
      [18.2, 10.96, 0x15364d, 11],
      [0, 11, glass, 15],
    ]);
    for (let i = 0; i < 60; i++) {
      const a = (i * TAU) / 60;
      part(
        1,
        1,
        (u, v) => {
          const t = a + (u - 0.5) * (i % 5 ? 0.01 : 0.024),
            r = 19 + v * (i % 5 ? 0.36 : 0.75);
          return [Math.cos(t) * r, Math.sin(t) * r, 10.595];
        },
        i % 15 === 0 ? teal : i % 5 ? 0x718d9b : highlight,
      );
    }
    for (const side of [-1, 1]) {
      for (const px of [-11.8, 11.8]) bevel(px, side * 17.8, 4.3, 3, 8.7, 5.6, 1.31, caseBlue);
      bevel(0, side * 20.3, 3.4, 23.8, 2.6, 4, 1.1, metal);
      bevel(0, side * 20.36, 5.5, 20, 1.7, 0.51, 0.61, dark, 15);
    }
    // A knurled crown, narrow push button and microphone apertures.
    lathe(
      0,
      6.1,
      [
        [0, 21],
        [3.8, 21, metal],
        [3.8, 22, metal],
        [3.35, 22.3, dark],
        [3.35, 23.94, caseBlue],
        [3.1, 24.3, metal],
        [2.84, 24.36, amber],
        [2.4, 24.36, amber],
        [2.3, 24.45, dark],
        [0, 24.47, caseBlue],
      ],
      'x',
      42,
    );
    for (let i = 0; i < 24; i++) {
      part(
        2,
        1,
        (u, v) => {
          const a = ((i + u * 0.48) * TAU) / 24;
          return [22.38 + v * 1.32, 3.48 * Math.cos(a), 6.1 + 3.48 * Math.sin(a)];
        },
        metal,
      );
    }
    bevel(20, -8.6, 6.45, 2.6, 6, 2.8, 1.1, metal);
    for (const side of [-1, 1]) {
      bevel(side * 7.5, 0, -0.73, 4.3, 12, 1, 1.8, highlight);
      bevel(side * 7.5, 0, -1.24, 3.61, 11.2, 0.24, 1.5, 0xd3bd86);
      for (const y of [-1, 1]) {
        const u = side * 11,
          v = y * 11;
        lathe(
          u,
          v,
          [
            [0, 0.26],
            [1.26, 0.26, dark],
            [1.36, 0.39, metal],
            [1.4, 0.67, caseBlue],
          ],
          'z',
          20,
        );
        bevel(u, v, 0.17, 1.73, 0.28, 0.12, 0.11, 0x778595);
      }
    }
    for (let i = 0; i < 4; i++) {
      const t = (i * TAU) / 4;
      lathe(
        3.56 * Math.cos(t),
        4.8 * Math.sin(t),
        [
          [0, -1.02],
          [1.21, -1.02, i % 2 ? 0x5be5a8 : 0x274853, 11],
          [1.53, -0.89, 0x8be4d3, 11],
          [1.69, -0.73, caseBlue],
          [2.03, -0.57, metal],
          [2.08, -0.37, caseBlue],
        ],
        'z',
        32,
      );
    }
    bevel(0, 0, -0.78, 3.2, 4.68, 0.52, 0.87, 0x425967);
    bevel(0, 0, -1.1, 2.56, 3.92, 0.22, 0.71, 0x101a2b, 11);
    return pack();
  }
  const coords = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0]);
  const buffer = new WeakMap();
  const rig = Object.freeze({
    vertex: `uniform float uWrist;
     void articulate(inout vec3 p,inout vec3 n,inout vec3 color,float type){
       if (part>4094.5) return;
       float a=uWrist*smoothstep(-.012,.024,p.x);
       mat2 rot=mat2(cos(a),sin(a),-sin(a),cos(a));
       p.xz=rot*p.xz;n.xz=rot*n.xz;
     }`,
    attributes() {},
    uniforms(gl, program, pose) {
      gl.uniform1f(program.uWrist, pose.bend);
    },
    deform(layer, { bend }) {
      if (layer.weights || !bend) return layer;
      if (!buffer.has(layer)) buffer.set(layer, { ...layer, vertices: layer.vertices.slice() });
      const out = buffer.get(layer),
        v = layer.vertices,
        u = out.vertices;
      for (let i = 0; i < v.length; i += 12) {
        const t = Math.min(1, Math.max(0, (v[i] + 0.012) / 0.036)),
          a = bend * t * t * (3 - 2 * t);
        const s = Math.sin(a),
          c = Math.cos(a);
        for (const k of [i, i + 3]) {
          u[k] = v[k] * c - v[k + 2] * s;
          u[k + 2] = v[k] * s + v[k + 2] * c;
        }
      }
      return out;
    },
  });
  let cache;
  function data() {
    if (cache) return cache;
    const layers = S.Body.anatomy().layers.map((l, i) => ([0, 1, 2, 7].includes(i) ? section(l) : blank()));
    const watch = instrument(layers[0], false),
      back = instrument(layers[0], true);
    return (cache = Object.freeze({ layers, watch, back }));
  }
  function pose(angle, mode) {
    const { watch, back } = data();
    const bend = Number.isFinite(angle) ? Math.max(-28, Math.min(41, angle)) : 0;
    return {
      coordinates: coords,
      bend: (bend * Math.PI) / 180,
      props: mode === 'watch' ? watch : mode === 'sensor' ? back : null,
    };
  }
  S.WristMesh = Object.freeze({ data, mount, pose, rig, sectionRadius });
})(globalThis.HWMStudio);

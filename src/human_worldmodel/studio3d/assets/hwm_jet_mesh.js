/* Geometry for the bilateral transport experiment. Atlas tissue, inferred
 * lumen and illustrative flow are separate surfaces in the depth buffer. */
(function (S) {
  'use strict';
  const V = S.Math.Vec3,
    U = S.Urinary,
    P = S.JetPath;
  const tau = 2 * Math.PI,
    sides = ['left', 'right'];
  const partOf = (side) => P.reference()[side].row.part.id;
  const normal = (v) => V.normalize(v, []);
  const plus = (a, b, t) => V.scaleAndAdd(a, b, t, []);
  const sub = (a, b) => V.sub(a, b, []);
  const cross = (a, b) => V.cross(a, b, []);
  const clip = (x) => Math.min(1, Math.max(0, x));
  const combine = (r, v, k, w, h) => [
    r[0] + k * v[0] + h * w[0],
    r[1] + k * v[1] + h * w[1],
    r[2] + k * v[2] + h * w[2],
  ];
  function surface(kind, id, xyz, faces, extra = {}) {
    return {
      kind,
      id,
      xyz,
      faces,
      normal: extra.normal || S.Math.computeSmoothNormals(xyz, faces),
      ...extra,
    };
  }
  // These small grids always have the same winding. Share their indices,
  // never the vertices or normals of two different advancing waves.
  const connectivity = new Map();
  function triangles(n, m) {
    const key = n + '/' + m;
    let faces = connectivity.get(key);
    if (faces) return faces;
    faces = new Uint32Array(6 * n * m);
    for (let i = 0, j = 0; i < n; i++) {
      for (let h = 0; h < m; h++) {
        const k = i * (m + 1) + h,
          d = k + m + 1;
        faces[j++] = k;
        faces[j++] = k + 1;
        faces[j++] = d;
        faces[j++] = d;
        faces[j++] = k + 1;
        faces[j++] = d + 1;
      }
    }
    connectivity.set(key, faces);
    return faces;
  }
  function grid(kind, id, n, m, point, extra) {
    const xyz = new Float32Array((n + 1) * (m + 1) * 3);
    for (let i = 0, k = 0; i <= n; i++)
      for (let h = 0; h <= m; h++, k++) xyz.set(point(i / n, h / m, i, h), k * 3);
    return surface(kind, id, xyz, triangles(n, m), extra);
  }
  let prepared;
  function atlas() {
    if (prepared) return prepared;
    const still = [],
      ureters = {};
    for (let r of U.anatomy()) {
      const id = r.part.id;
      if (r.type === 4) continue;
      if (r.type === 1 || r.type === 2 || r.type === 5) r = U.subdivide(r);
      if (r.type === 2) {
        const side = r.part.key === 'FJ3144' ? 'left' : 'right';
        ureters[side] = r;
      } else still.push(surface(r.type, id, r.xyz, r.faces, { light: r.light, stable: true }));
    }
    prepared = { still, ureters };
    return prepared;
  }
  // Parallel clocks have identical pulse indices. In meal mode the
  // amber component encodes the marked fraction of parcel glucose.
  function cueFor(scene, side, pulse) {
    if (scene.tag) {
      const marked = scene.tag[side].pulses[pulse.index].mg;
      return pulse.mg > 0 ? Math.max(0, Math.min(1, marked / pulse.mg)) : 0;
    }
    return scene.glucose ? pulse.mgDl / (pulse.mgDl + 5) : 1;
  }
  // One clock at every cross-section, translated down the current path.
  // A radial bulge and a following constriction are visual assumptions.
  function signal(scene, side, u) {
    const { width, travel } = scene.cfg;
    const { t } = scene.f;
    let strength = 0,
      cue = 0,
      close = 0;
    for (const { pulse, left } of scene.f[side].active) {
      const x = (t - pulse.launch - u * travel) / width;
      const amount = S.Jets.speed(x) / 1.5;
      strength = Math.max(strength, amount);
      cue = Math.max(cue, amount * cueFor(scene, side, pulse));
      if (x > 0.78 && x < 1.6)
        close = Math.max(close, (1 - left) * Math.sin((Math.PI * (x - 0.78)) / 0.82) ** 2);
    }
    return { strength, cue, scale: 1 + 0.28 * strength - 0.29 * close };
  }
  function ureter(scene, side) {
    const r = atlas().ureters[side],
      path = scene[side],
      { source, state } = path;
    const xyz = new Float32Array(r.xyz.length),
      pulse = new Float32Array(r.light.length),
      cut = new Float32Array(pulse.length),
      v = r.xyz;
    const p = [];
    for (let k = 0, i = 0; k < v.length; k += 3, i++) {
      const y = v[k + 1],
        h = source.top - y;
      U.distal(v[k], y, v[k + 2], state, p);
      // Show the proximal network without extending a trunk pulse into
      // any one calyx. Trim the intramural tip in the open bladder view.
      cut[i] = y - source.points.at(-1)[1] + 0.8;
      if (h >= 0 && h < source.points.length) {
        const u = path.fraction(y),
          wave = signal(scene, side, u);
        const gain = clip(h / 4) * clip((source.points.length - h) / 3);
        pulse[i] = wave.cue * gain;
        const delta = (wave.scale - 1) * gain;
        if (delta) {
          const j = Math.floor(h),
            l = path.points[j],
            b = path.points[j + 1];
          for (const a of [0, 2]) {
            const center = l[a] + (b[a] - l[a]) * (h - j);
            p[a] += (p[a] - center) * delta;
          }
        }
      }
      xyz.set(p, k);
    }
    return surface(2, r.part.id, xyz, r.faces, { side, cut, pulse, light: r.light });
  }
  // This distal segment is a reconstruction. Use a warmer material
  // along its length so the change from the atlas mesh remains visible.
  function connector(scene, side) {
    const path = scene[side],
      id = partOf(side);
    const n = 70,
      m = 18,
      mask = new Float32Array((n + 1) * (m + 1));
    const rings = Array.from({ length: n + 1 }, (_, i) => {
      const u = path.join + ((1 - path.join) * i) / n;
      const frame = path.section(u),
        wave = signal(scene, side, u);
      const radius = (1.63 + 0.16 * Math.cos(22 * u) + 0.2 * Math.sin(61 * u)) * wave.scale;
      mask.fill(wave.cue, i * (m + 1), (i + 1) * (m + 1));
      return { ...frame, radius };
    });
    return grid(
      13,
      id,
      n,
      m,
      (_, v, i) => {
        const { p, b, c, radius } = rings[i];
        return combine(p, b, radius * Math.cos(tau * v), c, radius * Math.sin(tau * v));
      },
      { side, pulse: mask },
    );
  }
  function shells(scene) {
    const row = U.reference(),
      { state } = scene,
      v = U.shell(row, state),
      l = row.light;
    const cut = (xyz) => Float32Array.from(l, (_, i) => state.center[2] - xyz[3 * i + 2]);
    const inside = U.shell(row, state, true);
    const id = row.part.id;
    const rim = S.UrinaryRenderer.wallRim(row, state, 2, id);
    return [
      surface(4, id, v, row.faces, { cut: cut(v), light: l }),
      surface(6, id, inside, row.faces, { cut: cut(inside), light: l, reverse: true }),
      surface(7, id, rim.xyz, rim.faces, { normal: rim.normals }),
    ];
  }
  // The reference Doppler speed is local to the ostium. It only sets
  // an illustrative cross-section here. It never drives renal transit.
  const restingRims = new WeakMap();
  const nozzleSpeed = 200;
  function plume(scene, side) {
    const path = scene[side],
      p = path.outlet,
      id = partOf(side);
    const toward = sub(scene.state.center, p).map((d, i) => d * [1.39, 0.8, 1.04][i]),
      length = V.length(toward),
      a = normal(toward);
    const b = normal(cross(a, [0, 1, 0])),
      c = cross(a, b);
    const span = Math.min(33, 0.85 * length);
    const at = scene.f.t;
    const { width } = scene.cfg;
    const pulses = scene.plan[side].pulses;
    // Include the tail for the short time needed to cross the drawn plume.
    let lo = 0,
      hi = pulses.length;
    while (lo < hi) {
      const i = (lo + hi) >> 1;
      if (pulses[i].at <= at) lo = i + 1;
      else hi = i;
    }
    function profile(s) {
      const t = at - s / nozzleSpeed;
      const pulse = pulses[lo - 1]?.at <= t ? pulses[lo - 1] : pulses[lo - 2];
      const rate = pulse ? (pulse.ml / width) * S.Jets.speed((t - pulse.at) / width) : 0;
      const radius = Math.sqrt((rate * 1000) / (Math.PI * nozzleSpeed));
      return { radius, cue: pulse ? cueFor(scene, side, pulse) : 1 };
    }
    const r0 = profile(0).radius;
    // A tail can still be visible after the inlet rate has dropped to zero.
    const quiet = !r0 && !profile(span).radius;
    if (quiet && restingRims.has(path)) return restingRims.get(path);
    const ringRadius = Math.min(2.75, 1.35 + r0);
    const list = [];
    const onRing = (p, angle, r) => combine(p, b, r * Math.cos(angle), c, r * Math.sin(angle) * 0.77);
    const { inward } = path;
    const ringB = normal(cross(inward, [0, 1, 0])),
      ringC = cross(inward, ringB);
    const squish = 0.43 + Math.min(0.38, 0.68 * r0);
    const rimPoint = (z, v, r) =>
      combine(plus(p, inward, z), ringB, r * Math.cos(tau * v), ringC, r * Math.sin(tau * v) * squish);
    list.push(
      grid(
        11,
        id,
        20,
        48,
        (u, v) => {
          const ripple = 0.06 * Math.sin(11 * tau * v + u * 2);
          const r = ringRadius + (0.71 + ripple) * Math.cos(u * tau);
          return rimPoint(0.39 + (0.61 + ripple) * Math.sin(u * tau), v, r);
        },
        { side },
      ),
    );
    list.push(grid(12, id, 3, 40, (u, v) => rimPoint(0.38 + 0.21 * u * u, v, ringRadius * u), { side }));
    if (quiet) {
      restingRims.set(path, list);
      return list;
    }
    const surfaceRadius = (z, r) =>
      (1.04 + 1.1 * z + 0.053 * Math.sin(23 * z - at * 17)) * Math.min(2.3, r) * Math.sqrt(1 - z * z);
    // Short centre stream and two helical dye streaks, all in world
    // coordinates. Bladder accounting mixes immediately at the opening.
    for (let strand = 0; strand < 3; strand++) {
      const rows = 40,
        m = strand ? 5 : 14,
        mask = new Float32Array((rows + 1) * (m + 1));
      list.push(
        grid(
          strand ? 10 : 9,
          id,
          rows,
          m,
          (u, v, i, j) => {
            const z = u * span,
              here = profile(z),
              q = surfaceRadius(u, here.radius);
            const wave = at * 8 - z * 0.35;
            const start = combine(
              plus(p, a, z),
              b,
              0.9 * u * Math.sin(wave),
              c,
              2.4 * u * u + u * Math.cos(wave * 0.81),
            );
            mask[i * (m + 1) + j] = here.cue;
            const center = strand
              ? onRing(start, wave * 0.35 + 0.55 * z + strand * Math.PI, q * 1.13)
              : start;
            return onRing(center, v * tau, q * (strand ? 0.16 : 1));
          },
          { side, pulse: mask },
        ),
      );
    }
    return list;
  }
  // Zoomed longitudinal section. The outer radius comes from the measured
  // oblique section area. Wall thickness and mobile contents are illustrative.
  function sleeve(scene, side) {
    const id = partOf(side),
      path = scene[side],
      rows = 334;
    function pose(u) {
      const { p, radius, b, c } = path.section(u);
      const wave = signal(scene, side, u);
      const r = radius * wave.scale;
      const peak = 0.34 + 0.27 * wave.strength;
      function point(angle, factor) {
        const radial = r * factor;
        return combine(p, b, radial * Math.cos(angle), c, radial * Math.sin(angle));
      }
      return { point, peak, wave };
    }
    const ring = Array.from({ length: rows + 1 }, (_, i) => pose(i / rows));
    const theta = (v) => tau * (0.388 + v * 0.724);
    const mesh = [
      grid(2, id, rows, 24, (_, v, i) => ring[i].point(theta(v), 1), { side }),
      grid(
        8,
        id,
        rows,
        24,
        (_, v, i) => ring[i].point(theta(v), ring[i].peak + 0.025 * Math.cos(7 * theta(v))),
        { side, reverse: true },
      ),
    ];
    for (const edge of [0, 1]) {
      const angle = theta(edge);
      mesh.push(
        grid(
          7,
          id,
          rows,
          2,
          (_, v, i) => {
            const q = ring[i].peak + 0.025 * Math.cos(angle * 7);
            return ring[i].point(angle, q + v * (1 - q));
          },
          { side },
        ),
      );
    }
    for (const { front, back, pulse } of scene.f[side].active) {
      if (front <= back) continue;
      const frames = Array.from({ length: 37 }, (_, i) => pose(back + ((front - back) * i) / 36));
      const color = cueFor(scene, side, pulse);
      mesh.push(
        grid(
          9,
          id,
          36,
          16,
          (_, v, i) => {
            const { point, peak, wave } = frames[i];
            return point(tau * v, (peak - 0.045) * Math.sqrt(wave.strength));
          },
          { side, pulse: new Float32Array(37 * 17).fill(color) },
        ),
      );
    }
    return mesh;
  }
  // During inter-jet pauses the volume is exactly constant. Keep just
  // that one binding per open plan. No rounding across an arriving jet
  // or a void, even outside the range of the illustrated shell.
  const bound = new WeakMap();
  function binding(plan, ml) {
    const old = bound.get(plan);
    if (old?.state.volume === ml) return old;
    const state = U.shape(U.reference(), ml),
      base = P.reference();
    const next = { state, left: P.bind(base.left, state), right: P.bind(base.right, state), rest: {} };
    bound.set(plan, next);
    return next;
  }
  function create(
    plan,
    f,
    { after = false, glucose = false, tag = null, volume = null, bindingKey = plan } = {},
  ) {
    // Paired views share inflow but can carry distinct bladder volumes.
    const pose = binding(bindingKey, volume ?? (after ? f.bladder.after : f.bladder.before).ml);
    const { state, left, right } = pose;
    const frame = { plan, f, cfg: plan.cfg, state, glucose: glucose || !!tag, tag, left, right };
    function canal(k) {
      const quiet = !f[k].active.length;
      if (quiet && pose.rest[k]) return pose.rest[k];
      const rows = [ureter(frame, k), connector(frame, k)];
      if (quiet) pose.rest[k] = rows;
      return rows;
    }
    let bladder, canals;
    const longitudinal = {};
    function layers(mode, side = 'left', vessels = true) {
      if (mode === 'tube') return (longitudinal[side] ??= sleeve(frame, side));
      const outlet = mode === 'outlet';
      bladder ??= [...(pose.walls ??= shells(frame)), ...sides.flatMap((k) => plume(frame, k))];
      if (outlet) return bladder;
      canals ??= sides.flatMap(canal);
      const list = atlas().still.filter((row) => vessels || (row.kind !== 0 && row.kind !== 3));
      return [...list, ...canals, ...bladder];
    }
    return { ...frame, layers };
  }
  S.JetMesh = Object.freeze({ create, signal, nozzleSpeed, cueFor });
})(globalThis.HWMStudio);

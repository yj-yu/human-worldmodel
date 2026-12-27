/* Transfer a hand to the standing scan. The glove measures neither shoulder
 * nor elbow. The arm controls define a separate forward-kinematics chain,
 * common to every gesture and independent of elapsed metabolic time.
 */
(function (S) {
  'use strict';
  const { GaitRig: R, HandMesh: H, ReachBinding: binding } = S;
  const { sidePoint, sub, add, clip, swing, qx, qy, qz, qmul, point, coordinates, transform } = R.skeleton;
  const deg = Math.PI / 180;
  const shoulder = sidePoint('shoulder', -1),
    elbow = sidePoint('elbow', -1);
  const down = [0, -1, 0],
    neutral = [0, 0, 0, 1];
  const upperRest = swing(sub(elbow, shoulder), down);
  // The finger model and gait model have different virtual wrist centres.
  // Use the hand centre consistently. No rescaling of the radius or digits.
  const lowerRest = swing(sub(H.wrist, elbow), down);
  const limits = Object.freeze({ lift: [12, 80], bend: [5, 120], roll: [0, 85] });
  const initial = Object.freeze({ lift: 61, bend: 100, roll: 73 });
  const signal = new Float32Array(16);
  const standing = new Float32Array(binding.joints * 8);
  for (let i = 0; i < binding.joints; i++) standing[i * 8 + 3] = 1;
  const localBones = [17, ...H.chains.flatMap((c) => c.segments.map((s) => s.id))];
  function frame(angles, params = initial) {
    const inputs = {};
    for (const key of Object.keys(initial)) {
      const value = params[key] ?? initial[key];
      if (!Number.isFinite(value)) throw new RangeError('Arm pose');
      inputs[key] = clip(value, ...limits[key]);
    }
    const { lift, bend, roll } = inputs;
    // Swing the humerus laterally. A simple external rotation coupling
    // keeps the flexion plane oblique as the arm rises. The second rotation
    // bends the elbow, the last rolls the forearm about its own long axis.
    const base = qmul(qz(-lift * deg), qy(-(lift * 0.96 + 7) * deg));
    const upper = qmul(base, upperRest);
    const lower = qmul(qmul(base, qx(-bend * deg)), qmul(qy(roll * deg), lowerRest));
    const a = transform(upper, shoulder, shoulder),
      e = point(a, elbow);
    const b = transform(lower, elbow, e),
      w = point(b, H.wrist);
    const hand = H.pose(angles, lower, w);
    const bones = standing.slice();
    bones.set(a, 7 * 8);
    bones.set(b, 8 * 8);
    // This pose has no furniture or prop. Reuse those slots (25 and 26)
    // for the twist-free arm and proximal forearm, and the right axillary
    // slots (38 and 40) for the crease and shoulder cap. The pelvis and
    // seated-thigh helpers stay at rest.
    const raise = (lift - 9) / 52;
    const slide = [0.072 * raise, 0.083 * raise, 0];
    bones.set(transform(neutral, shoulder, add(shoulder, [-0.006 * raise, 0.015 * raise, 0])), 40 * 8);
    const skinUpper = qmul(qz(-lift * deg), upperRest);
    const skinLower = qmul(qmul(base, qx(-bend * deg)), qmul(qy((lift * 0.96 + 7) * deg), lowerRest));
    bones.set(transform(qz(-(lift - 8.7) * deg * 0.5), shoulder, add(shoulder, slide)), 38 * 8);
    bones.set(transform(skinUpper, shoulder, shoulder), 25 * 8);
    bones.set(transform(skinLower, elbow, e), 26 * 8);
    for (const id of localBones) bones.set(hand.bones.subarray(id * 8, id * 8 + 8), id * 8);
    return {
      gesture: true,
      bones,
      signal,
      coordinates: coordinates(bones),
      activity: false,
      arm: { ...inputs, shoulder, elbow: e, wrist: w },
      joints: hand.joints,
      gap: hand.gap,
    };
  }

  // Skinning weights for abduction. The upper arm and chest are only a few
  // millimetres apart below the axilla. Carry constraints over actual mesh
  // edges so proximity across that gap never connects the two surfaces.
  const weightCache = new WeakMap();
  function bind(layer) {
    if (layer.bindSource) return bind(layer.bindSource);
    if (!exterior(layer)) return binding.bind(layer);
    if (weightCache.has(layer)) return weightCache.get(layer);
    const base = binding.bind(layer),
      v = layer.vertices,
      f = layer.indices;
    if (!f || !f.length) return base;
    const w = base.slice(),
      t = new Float32Array(v.length / 12),
      anchors = t.slice(),
      adj = [];
    const { smooth } = R.skeleton;
    for (let i = 0; i < t.length; i++) {
      const k = i * 12,
        j = i * 8,
        x = -v[k],
        y = v[k + 1];
      if (x < 0.04 || y < 0.8 || y > 1.48) continue;
      const weight =
        w[j + 1] === 7
          ? (w[j + 5] + (w[j + 2] === 8 || w[j + 2] === 40 ? w[j + 6] : 0)) / 255
          : w[j] === 7 || w[j] === 8
            ? 1
            : 0;
      anchors[i] = t[i] = y < 1.155 ? weight : smooth(0.114, 0.205, x) * (1 - smooth(1.36, 1.433, y));
      if (y > 1.127 && y < 1.44 && x > 0.073) adj[i] = [];
    }
    const nodes = [];
    for (let i = 0; i < f.length; i++) {
      const a = f[i],
        b = f[i % 3 === 2 ? i - 2 : i + 1];
      if (a > b || (!adj[a] && !adj[b])) continue;
      const s = 12 * a,
        e = 12 * b;
      const d = 1 / Math.max(0.005, Math.hypot(v[s] - v[e], v[s + 1] - v[e + 1], v[s + 2] - v[e + 2]));
      if (adj[a]) adj[a].push(b, d);
      if (adj[b]) adj[b].push(a, d);
    }
    adj.forEach((edges, i) => {
      const y = v[12 * i + 1],
        x = -v[12 * i];
      const pin =
        1 +
        255 * (1 - smooth(1.101, 1.153, y)) +
        160 * smooth(1.345, 1.422, y) +
        110 * smooth(0.171, 0.209, x) +
        230 * (1 - smooth(0.085, 0.134, x));
      nodes.push({ edges, i, pin });
    });
    for (let n = 0; n < 90; n++)
      for (const { edges, i, pin } of nodes) {
        let val = pin * anchors[i],
          sum = pin;
        for (let k = 0; k < edges.length; k += 2) {
          sum += edges[k + 1];
          val += t[edges[k]] * edges[k + 1];
        }
        t[i] = val / sum;
      }
    function store(i, a, b, c, p, q) {
      const j = i * 8;
      w[j] = a;
      w[j + 1] = b;
      w[j + 2] = c;
      w[j + 5] = Math.round(255 * p);
      w[j + 6] = Math.min(255 - w[j + 5], Math.round(255 * q));
      w[j + 4] = 255 - w[j + 5] - w[j + 6];
    }
    for (let i = 0; i < t.length; i++) {
      const k = 12 * i,
        x = -v[k],
        y = v[k + 1],
        z = v[k + 2] + 0.011;
      if (x < 0.06 || y < 0.94 || y > 1.48) continue;
      const arm = t[i];
      if (y < 1.126 && arm > 0.5) {
        const fore = 1 - smooth(1.055, 1.123, y);
        const twist = 1 - smooth(0.93, 1.082, y);
        store(i, 25, 26, 8, fore * (1 - twist), fore * twist);
        continue;
      }
      if (y >= 1.321) {
        const u = smooth(1.321, 1.36, y),
          a = arm * (1 - u) + smooth(0.09, 0.24, x) * (1 - smooth(1.258, 1.477, y)) * u;
        store(i, 1, 25, 40, a, (1 - a) * smooth(0.095, 0.188, x) * smooth(1.321, 1.363, y));
        continue;
      }
      const d = Math.hypot((x - 0.157) / 0.082, z / 0.17);
      const fold =
        (1 - smooth(0.19, 1, d)) *
        smooth(1.052, 1.16, y) *
        (1 - smooth(1.184, 1.321, y)) *
        2 *
        Math.min(arm, 1 - arm);
      const chest =
        (1 - arm) *
        smooth(0.96, 1.154, y) *
        (1 - smooth(1.152, 1.219, y)) *
        (1 - smooth(0.01, 0.091, Math.hypot(x - 0.151, z * 0.9)));
      store(i, 1, 25, 38, arm - fold * 0.5, fold + chest * 0.46 * (1 - arm - fold * 0.5));
    }
    weightCache.set(layer, w);
    return w;
  }
  // Only the shoulder, upper arm and elbow need the surface solve. Use a
  // copy of the skin with identity weights there. Fingers and wrist remain
  // articulated on the GPU. The same vertices also feed the CPU renderer.
  const surfaces = new WeakMap();
  function exterior(layer) {
    // The fast preview may start with outer-ear IDs absent from the
    // detailed atlas. The material code is stable at both resolutions.
    return layer.vertices[10] >> 12 === 1;
  }

  // In flexion, the inside of a sleeve intersects itself if the two
  // segments simply rotate at the elbow. Join the two offset rays at
  // their intersection. The outside of the bend follows a rounded arc.
  // Preserve the lateral offset measured in the scan's elbow section.
  function elbowFold(arm, p, v, w, active) {
    const { dot, turn, cross, unit, mix, smooth } = R.skeleton;
    const u = unit(sub(arm.elbow, arm.shoulder));
    const f = unit(sub(arm.wrist, arm.elbow));
    const axis = unit(cross(u, f)),
      inside = cross(axis, u),
      far = cross(axis, f);
    const angle = arm.bend * deg,
      tangent = Math.tan(angle * 0.5);
    const upper = unit(sub(elbow, shoulder)),
      lower = unit(sub(H.wrist, elbow));
    const lateral = qz(-arm.lift * deg);
    for (const i of active) {
      const j = 12 * i;
      if (
        !(w[8 * i] === 25 || (v[j + 1] > 1.126 && w[8 * i + 1] === 25 && w[8 * i + 5] > 127)) ||
        v[j + 1] < 0.97 ||
        v[j + 1] > 1.212
      )
        continue;
      const at = sub([v[j], v[j + 1], v[j + 2]], elbow);
      const mid = smooth(-0.029, 0.029, dot(at, lower));
      const q = qmul(lateral, swing(mix(upper, lower, mid), down));
      const local = turn(q, at),
        s = dot(u, local);
      const h = dot(inside, local),
        b = dot(axis, local);
      const influence =
        (1 - smooth(0.049, 0.117, Math.abs(s))) *
        smooth(-0.094, -0.021, s) *
        smooth(0.5, 0.88, w[8 * i] === 25 ? 1 : w[8 * i + 5] / 255);
      const radius = Math.max(0, h) * tangent * (1 - Math.min(1, Math.abs(s) / 0.114));
      const along = s < 0 ? u : f,
        atSide = s < 0 ? inside : far;
      const amount = Math.max(0, -h) * angle * 0.5;
      const arcLength = s * (1 + amount / 0.175);
      const t = amount < 1e-6 ? 0 : clip((1 + arcLength / amount) * 0.5, 0, 1);
      const phi = angle * t;
      const axial = Math.sign(s) * Math.max(0, Math.abs(arcLength) - amount);
      const a = axial * Math.cos(phi) - h * Math.sin(phi),
        r = axial * Math.sin(phi) + h * Math.cos(phi);
      const fold = h > 0 ? 1 : 0;
      for (let k = 0; k < 3; k++) {
        const x = along[k] * (s + (s < 0 ? -radius : radius)) + atSide[k] * h;
        const arc = u[k] * a + inside[k] * r;
        const value = arm.elbow[k] + axis[k] * b + arc + (x - arc) * fold;
        p[j + k] += influence * (value - p[j + k]);
      }
    }
  }

  // A soft exclusion zone along the two scan segments keeps the relaxed
  // surface off the bone, especially at the outside of a bent elbow. The
  // radii are conservative shape guides, not subject measurements.
  // A soft exclusion zone along the two scan segments limits collapse at
  // the elbow. The radii are shape guides, not subject measurements.
  function envelope({ shoulder, elbow, wrist }, p, mobility, active, v, w) {
    const { unit, norm, smooth } = R.skeleton;
    function segment(a, b, upper) {
      const dir = unit(sub(b, a)),
        len = norm(sub(b, a));
      const [x, y, z] = a,
        [u, v, w] = dir,
        normal = new Float32Array(3);
      function gap(i) {
        const s = p[i] - x,
          t = p[i + 1] - y,
          r = p[i + 2] - z;
        const h = clip(s * u + t * v + r * w, 0, len);
        const a = s - u * h,
          b = t - v * h,
          c = r - w * h;
        const d = Math.sqrt(a * a + b * b + c * c) || 1e-6;
        normal[0] = a / d;
        normal[1] = b / d;
        normal[2] = c / d;
        const radius = upper
          ? 0.041 + 0.023 * (1 - smooth(0.01, 0.16, h)) + 0.003 * (1 - smooth(0.17, 0.25, h))
          : 0.041 + 0.001 * smooth(0.0, 0.05, h) - 0.02 * smooth(0.07, 0.23, h);
        return d - radius;
      }
      return { gap, normal };
    }
    const arm = segment(shoulder, elbow, true),
      fore = segment(elbow, wrist, false);
    const blend = 0.026;
    const support = new Float32Array(mobility.length);
    for (const i of active) {
      const skin = w[8 * i] === 25 ? 1 : w[8 * i + 1] === 25 ? smooth(120, 220, w[8 * i + 5]) : 0;
      support[i] = skin * (1 - smooth(0.065, 0.143, Math.abs(v[i * 12 + 1] - 1.12)));
    }
    return function push(normals = false) {
      for (let n = 0; n < active.length; n++) {
        const j = active[n],
          i = 12 * j,
          a = arm.gap(i),
          b = fore.gap(i);
        const t = clip(0.5 + (0.5 * (a - b)) / blend, 0, 1);
        const len = a + (b - a) * t - blend * t * (1 - t);
        const mix = support[j];
        if (len >= 0 && mix === 0) continue;
        const s = -len * mobility[j] * (len > 0 ? 0.61 * mix : 0.56);
        let d = 0;
        for (let k = 0; k < 3; k++) {
          const dir = (1 - t) * arm.normal[k] + t * fore.normal[k];
          if (normals) {
            p[i + k + 3] += 0.91 * mix * (dir - p[i + 3 + k]);
            d += p[i + 3 + k] * p[i + 3 + k];
          } else p[i + k] += s * dir;
        }
        if (normals && mix > 0 && d > 1e-8) {
          const inv = 1 / Math.sqrt(d);
          for (let k = 0; k < 3; k++) p[i + k + 3] *= inv;
        }
      }
    };
  }
  function compile(layer) {
    const { vertices: v, indices: f } = layer,
      w = bind(layer),
      weights = w.slice();
    const { smooth } = R.skeleton;
    const active = [],
      mobility = new Float32Array(layer.count),
      edges = [],
      adj = [];
    for (let i = 0; i < layer.count; i++) {
      const k = 12 * i,
        x = -v[k],
        y = v[k + 1];
      if (x < 0.049 || y < 0.944 || y > 1.485) continue;
      const d = smooth(0.049, 0.14, x) * smooth(0.944, 1.034, y) * (1 - smooth(1.425, 1.485, y));
      active.push(i);
      mobility[i] = d;
      adj[i] = [];
      weights.fill(0, i * 8, i * 8 + 8);
      weights[i * 8 + 4] = 255;
    }
    for (let k = 0; k < f.length; k++) {
      const i = f[k],
        j = f[k % 3 === 2 ? k - 2 : k + 1];
      if (i > j || (!adj[i] && !adj[j])) continue;
      const a = i * 12,
        b = j * 12;
      const len = Math.hypot(v[a] - v[b], v[a + 1] - v[b + 1], v[a + 2] - v[b + 2]);
      if (len < 1e-6) continue;
      const strength = 1 / Math.max(len, 0.005);
      if (adj[i]) adj[i].push(b, strength);
      if (adj[j]) adj[j].push(a, strength);
      edges.push(a, b, len);
    }
    const result = { ...layer, vertices: v.slice(), armPatch: true, weights, revision: '' };
    let key = '';
    const guide = new Float32Array(v.length);
    return function sample(pose) {
      const { lift, roll, bend } = pose.arm;
      const next = [lift, bend, roll].join('/');
      if (next === key) return result;
      const p = R.deform(layer, pose, 0, 0, w).vertices;
      elbowFold(pose.arm, p, v, w, active);
      guide.set(p);
      const press = envelope(pose.arm, p, mobility, active, v, w);
      for (let pass = 0; pass < 33; pass++) {
        if (pass < 33)
          for (const i of active) {
            const a = 12 * i,
              m = mobility[i],
              near = adj[i];
            if (m === 0 || !near.length) continue;
            let x = 0,
              y = 0,
              z = 0,
              total = 0;
            for (let j = 0; j < near.length; j += 2) {
              const b = near[j],
                d = near[j + 1];
              x += d * p[b];
              y += d * p[b + 1];
              z += d * p[b + 2];
              total += d;
            }
            const keep = 0.008 + 0.13 * (1 - m),
              lambda = 0.46 * m;
            p[a] += lambda * (x / total - p[a]) + keep * (guide[a] - p[a]);
            p[a + 1] += lambda * (y / total - p[a + 1]) + keep * (guide[a + 1] - p[a + 1]);
            p[a + 2] += lambda * (z / total - p[a + 2]) + keep * (guide[a + 2] - p[a + 2]);
          }
        for (let k = 0; k < edges.length; k += 3) {
          const a = edges[k],
            b = edges[k + 1];
          const x = p[a] - p[b],
            y = p[a + 1] - p[b + 1],
            z = p[a + 2] - p[b + 2];
          const len = Math.sqrt(x * x + y * y + z * z),
            rest = edges[k + 2];
          if (len < 1e-8) continue;
          const error = len > rest ? Math.max(0, len - rest * 1.14 - 0.002) : Math.min(0, len - rest * 0.92);
          const s = (error / len) * 0.42;
          const u = s * mobility[a / 12],
            d = s * mobility[b / 12];
          p[a] -= x * u;
          p[a + 1] -= y * u;
          p[a + 2] -= z * u;
          p[b] += x * d;
          p[b + 1] += y * d;
          p[b + 2] += z * d;
        }
        if (pass < 32) press();
      }
      H.skinNormals(p, f, 0);
      press(true);
      for (const i of active) for (let d = 12 * i; d < 12 * i + 6; d++) result.vertices[d] = p[d];
      result.revision = key = next;
      return result;
    };
  }
  function surface(layer, pose) {
    if (!surfaces.has(layer)) surfaces.set(layer, compile(layer));
    return surfaces.get(layer)(pose);
  }
  const layers = { cut: 'state', deep: 'muscle', blood: 'circulation', bone: 'skeleton' };
  // In a second viewport show the selected layer on the standing atlas.
  // Keep this viewport independent of the high-detail hand orbit. The body
  // camera follows the forearm, never the fingers, so grip changes don't
  // pump the zoom. Include an envelope for wrist extension on every side.
  function scene(pose, mode, peel, orbit, upper, w, h, top, bottom, reserved) {
    const B = S.Body,
      room = Math.max(32, h - top - bottom),
      width = Math.max(40, w - reserved);
    const basis = B.frame({ ...orbit, x: 0, y: 0, zoom: 1 }, 0.795, 1.825);
    let l = Infinity,
      r = -Infinity,
      t = Infinity,
      b = -Infinity;
    function include(p, pad) {
      const [x, y] = basis.project(p);
      l = Math.min(l, x - pad);
      r = Math.max(r, x + pad);
      t = Math.min(t, y - pad);
      b = Math.max(b, y + pad);
    }
    include([0, 1.604, 0], 0.14);
    include([0.158, 1.38, -0.005], 0.09);
    include(pose.arm.shoulder, 0.082);
    include(pose.arm.elbow, 0.067);
    include(pose.arm.wrist, 0.208);
    if (upper) include([0, 1.145, 0], 0.105);
    else {
      include([0.297, 0.761, 0.082], 0.059);
      for (const x of [-0.109, 0.109]) {
        include([x, 0.047, 0.154], 0.064);
        include([x, 0.055, -0.064], 0.058);
      }
    }
    const scale = Math.min((0.95 * width) / (r - l), (0.96 * room) / (b - t)) * orbit.zoom;
    const camera = {
      ...orbit,
      x: orbit.x + (0.795 - l - r) / 2 - reserved / (2 * scale),
      y: orbit.y + (t + b - 1.825) / 2 + (bottom - top) / (2 * scale),
      zoom: scale / Math.min(w / 0.795, h / 1.825),
    };
    const view = {
      camera,
      pose,
      hand: null,
      levels: mode === 'skin' ? [1, 0, 0, 0.98, 0, 0, 0, 0] : B.presets[layers[mode]],
      plane: [0, 0, 0, 1],
      cut: (peel - 50) * 0.0056,
      reveal: mode === 'cut',
    };
    return { view, projection: B.frame(camera, w, h) };
  }
  S.HandBody = Object.freeze({ limits, initial, frame, scene, surface, exterior });
})(globalThis.HWMStudio);

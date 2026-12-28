/* Arm and hand bindings on top of the whole-body dual-quaternion rig.
 * Rigid phalanges remain rigid. Nearby skin bends about the wrist,
 * knuckles and thumb. The grip is geometric, with no force feedback.
 * Keep walking and reaching buffers separate at each level of detail. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    R = S.GaitRig,
    P = S.ReachProps;
  const { smooth, turn } = R.skeleton;
  const cache = new WeakMap();
  // 17 right hand, 18-20 index, 21-23 thumb, 24 left hand,
  // 25 furniture, 26 object, 27-35 middle, ring and little fingers.
  // 36/37 support seated thighs, 38-41 lift the axillary folds.
  // Joints 0-16 retain walking IDs. All pivots are scan-space metres.
  // 42–56 mirror the finger joints on the left hand.
  // 57 follows the head except during a rendered mouthful.
  const mandible = 57,
    joints = mandible + 1,
    palm = 17;
  const digits = [
    [18, [-0.283, 0.802, 0.046], [-0.301, 0.767, 0.063], [-0.305, 0.753, 0.081]],
    [27, [-0.262, 0.802, 0.048], [-0.272, 0.765, 0.068], [-0.275, 0.743, 0.089]],
    [30, [-0.247, 0.806, 0.048], [-0.249, 0.77, 0.069], [-0.249, 0.75, 0.09]],
    [33, [-0.234, 0.814, 0.052], [-0.225, 0.783, 0.066], [-0.224, 0.766, 0.08]],
  ];
  const thumbJoints = [
    [-0.272, 0.869, 0.036],
    [-0.301, 0.844, 0.056],
    [-0.315, 0.817, 0.068],
  ];
  function digit(x, y) {
    if (x < -0.279 - 0.014 * (1 - smooth(0.765, 0.81, y))) return digits[0];
    if (x < -0.255 - 0.007 * (1 - smooth(0.75, 0.807, y))) return digits[1];
    return digits[x < -0.236 - 0.004 * smooth(0.758, 0.805, y) ? 2 : 3];
  }
  // Resolve skin near the webbing using neighbours on the hand surface.
  // Gauss–Seidel relaxation on a small local graph, then keep at most
  // three influences, as required by the shared CPU and WebGL layout.
  function blendFingers(layer, w) {
    const { vertices: v, indices } = layer;
    const nodes = new Map();
    const left = [14, 24],
      right = [8, 17];
    for (let k = 0; k < 15; k++) {
      left.push(42 + k);
      right.push(k < 6 ? k + 18 : k + 21);
    }
    for (let i = 0, j = 0; i < v.length; i += 12, j += 8) {
      if (v[i + 1] > 0.902 || v[i + 1] < 0.68 || Math.abs(v[i]) < 0.19) continue;
      const chain = v[i] > 0 ? left : right;
      const p = new Float32Array(17);
      for (let k = 0; k < 3; k++) {
        const n = chain.indexOf(w[j + k]);
        if (n >= 0) p[n] += w[j + 4 + k] / 255;
      }
      if (!p.some((x) => x > 0)) continue;
      nodes.set(i / 12, { j, p, origin: p.slice(), chain, adj: [] });
    }
    for (let j = 0; j < indices.length; j++) {
      const a = indices[j],
        b = indices[j % 3 === 2 ? j - 2 : j + 1];
      if (a > b || !nodes.has(a) || !nodes.has(b)) continue;
      const left = nodes.get(a),
        right = nodes.get(b);
      left.adj.push(right.p);
      right.adj.push(left.p);
    }
    const values = Array.from(nodes.values());
    const coarse = v.length < 200000;
    const fixed = coarse ? 1.6 : 0.18;
    for (let pass = 0; pass < 18; pass++) {
      for (const { p, origin, adj } of values) {
        if (!adj.length || origin[0] > 0) continue;
        for (let k = 0; k < 17; k++) {
          let sum = origin[k] * fixed;
          for (let i = 0; i < adj.length; i++) sum += k === 0 ? 0 : adj[i][k] + (k === 1 ? adj[i][0] : 0);
          p[k] = sum / (adj.length + fixed);
        }
      }
    }
    for (const { j, p, chain } of values) {
      const y = v[12 * (j / 8) + 1];
      if (y > 0.837 && p[0] === 0) {
        const keep = 1 - smooth(0.837, 0.862, y);
        for (let i = 2; i < 17; i++) {
          p[1] += p[i] * (1 - keep);
          p[i] *= keep;
        }
      }
      const rank = Array.from(p.keys()).sort((a, b) => p[b] - p[a]);
      const scale = 255 / (p[rank[0]] + p[rank[1]] + p[rank[2]]);
      const u = Math.round(p[rank[1]] * scale),
        b = Math.round(p[rank[2]] * scale);
      for (let k = 0; k < 3; k++) w[j + k] = chain[rank[k]];
      w[j + 4] = 255 - u - b;
      w[j + 5] = u;
      w[j + 6] = b;
    }
  }
  const opposite = (i) => (i >= 27 && i <= 35 ? i + 21 : i >= 18 && i <= 23 ? i + 24 : i);
  const sprintCache = new WeakMap();
  function bind(layer, running = false) {
    if (layer.weights) return layer.weights;
    if (running && sprintCache.has(layer)) return sprintCache.get(layer);
    if (!running && cache.has(layer)) return cache.get(layer);
    const core = R.bind(layer, running);
    if (running && core === R.bind(layer)) return bind(layer);
    const w = core.slice();
    const { byId } = S.Body.anatomy(),
      v = layer.vertices;
    let id = -1,
      part;
    for (let j = 0, k = 0; j < v.length; j += 12, k += 8) {
      const x = v[j],
        y = v[j + 1],
        z = v[j + 2];
      if (y > 1.455 && y < 1.6 && S.MotionJaw) {
        S.MotionJaw.bind(w, k, v[j + 10] & 4095, x, y, z);
        continue;
      }
      // Elevate the axillary fold as the humerus rises. Preserve the
      // original blend by splitting the dominant thorax or arm weight.
      if (
        w[k] === 1 &&
        (w[k + 1] === 7 || w[k + 1] === 13) &&
        y > 1.157 &&
        y < 1.344 &&
        w[k + 6] === 0 &&
        byId[v[j + 10] & 4095]?.layer === 0
      ) {
        const arm = w[k + 5] / 255;
        const fold =
          (1 - smooth(0.171, 0.213, Math.abs(x))) *
          smooth(0.035, 0.51, arm) *
          smooth(1.157, 1.186, y) *
          (1 - smooth(1.208, 1.344, y));
        const dominant = arm > 0.5 ? 1 : 0;
        const lift = Math.round(fold * 119);
        w[k + 2] = (w[k + 1] === 7 ? 38 : 39) + 2 * dominant;
        w[k + 6] = lift;
        w[k + 4 + dominant] -= lift;
        continue;
      }
      // Transfer some pelvic weight to the thigh at deep hip flexion.
      // The two extra joints follow the pelvis while walking, preserving
      // the original gait binding without a second set of vertex buffers.
      if (w[k] === 0 && (w[k + 1] === 3 || w[k + 1] === 9)) {
        const extra = Math.max(0, Math.round(255 * (1 - smooth(0.769, 0.945, y))) - w[k + 5]);
        w[k + 2] = w[k + 1] === 3 ? 36 : 37;
        w[k + 6] = extra;
        w[k + 4] -= extra;
        continue;
      }
      if (Math.abs(x) < 0.19 || y < 0.68 || y > 0.915) continue;
      const fore = x < 0 ? 8 : 14,
        hand = x < 0 ? palm : 24;
      if (![0, 1, 2].some((n) => w[k + n] === fore && w[k + n + 4] > 30)) continue;
      if ((v[j + 10] & 4095) !== id) {
        id = v[j + 10] & 4095;
        part = byId[id];
      }
      function assign(a, b = a, f = 0) {
        w[k] = x > 0 ? opposite(a) : a;
        w[k + 1] = x > 0 ? opposite(b) : b;
        w[k + 2] = 0;
        w[k + 5] = Math.round(255 * f);
        w[k + 4] = 255 - w[k + 5];
        w[k + 6] = 0;
      }
      const name = part?.name || '';
      if (part?.layer === 2 && !/tendon|ligament|retinaculum|membrane/i.test(name)) {
        if (/radius|ulna/i.test(name)) continue;
        let index = hand;
        if (/thumb/i.test(name)) index = /proximal/i.test(name) ? 22 : 23;
        else if (/first metacarpal/i.test(name)) index = 21;
        else if (/phalanx/i.test(name)) {
          const line =
            digits[/index/i.test(name) ? 0 : /middle finger/i.test(name) ? 1 : /ring/i.test(name) ? 2 : 3];
          index = line[0] + (/proximal/i.test(name) ? 0 : /middle phalanx/i.test(name) ? 1 : 2);
        }
        assign(index);
      } else if (y > 0.862) {
        assign(hand, fore, smooth(0.862, 0.902, y));
      } else if (y > 0.786 && Math.abs(x) > 0.309 - 0.024 * smooth(0.803, 0.844, y) - 0.24 * (z - 0.07)) {
        if (y > 0.849) assign(21, hand, smooth(0.849, 0.875, y));
        else if (y > 0.82) assign(22, 21, smooth(0.834, 0.852, y));
        else assign(23, 22, smooth(0.812, 0.828, y));
      } else {
        const [base, mcp, pip, dip] = digit(-Math.abs(x), y);
        if (y >= 0.5 * (mcp[1] + pip[1])) assign(base, hand, smooth(mcp[1] - 0.013, mcp[1] + 0.012, y));
        else if (y >= 0.5 * (pip[1] + dip[1]))
          assign(base + 1, base, smooth(pip[1] - 0.007, pip[1] + 0.009, y));
        else assign(base + 2, base + 1, smooth(dip[1] - 0.007, dip[1] + 0.007, y));
      }
    }
    if (running) blendFingers(layer, w);
    (running ? sprintCache : cache).set(layer, w);
    return w;
  }
  // At the bars, wrist pronation is large. Spread it over the
  // forearm, preserving full rigid motion for the hand and fingers.
  // Use the smoothed elbow and shoulder skin, with a broad knee fold.
  const riderCache = new WeakMap();
  function riderBind(layer) {
    if (layer.weights) return layer.weights;
    if (riderCache.has(layer)) return riderCache.get(layer);
    const base = bind(layer, true);
    if (base === bind(layer)) return base;
    const w = base.slice(),
      v = layer.vertices;
    for (let i = 0, k = 0; i < v.length; i += 12, k += 8) {
      const y = v[i + 1],
        x = v[i],
        arm = x < 0 ? 7 : 13;
      if (w[k] === 1 && w[k + 1] === arm && y > 0.9 && y < 1.105 && w[k + 4] === 0) {
        const f = Math.round(w[k + 6] * (1 - smooth(0.863, 1.085, y)));
        w[k] = x < 0 ? 17 : 24;
        w[k + 4] = f;
        w[k + 6] -= f;
      }
      if (w[k] === 1 && w[k + 1] === arm && w[k + 2] >= 38 && w[k + 2] <= 41) {
        w[k + (w[k + 2] > 39 ? 5 : 4)] += w[k + 6];
        w[k + 6] = 0;
      }
      if (w[k] === 0 && (w[k + 1] === 3 || w[k + 1] === 9)) {
        // Edges passing across the midline must not switch directly
        // from one thigh to a leg half a turn further round.
        const restricted = w[k + 5] * smooth(0.001, 0.042, Math.abs(x) + Math.max(0, 0.769 - y));
        w[k + 5] = Math.round(restricted);
        w[k + 4] = 255 - w[k + 5];
        w[k + 6] = 0;
      }
      if ((w[k] === 3 || w[k] === 9) && y < 0.57 && y > 0.33) {
        const span = 0.056 + 0.041 * smooth(-0.035, 0.045, v[i + 2]);
        w[k + 4] = Math.round(255 * smooth(0.452 - span, 0.452 + span, y));
        w[k + 5] = 255 - w[k + 4];
      }
    }
    riderCache.set(layer, w);
    return w;
  }
  function binding(layer, pose) {
    const reference = layer.bindSource ?? layer;
    return pose?.riding ? riderBind(reference) : bind(reference, pose?.motionSkin || pose?.running);
  }
  // A circular horizontal free surface intersects the tilted cylindrical
  // wall in an ellipse. Set height in local coordinates before skinning.
  const vertex = R.shader(
    joints,
    'uniform vec3 uDrink;',
    'if(kind==13.){p.y=uDrink.x-dot(uDrink.yz,p.xz);normal=normalize(vec3(uDrink.y,1.,uDrink.z));}',
  );
  function attributes(gl, layer, buffers) {
    return R.attributes(gl, layer, buffers, bind(layer));
  }
  function uniforms(gl, program, pose) {
    R.uniforms(gl, program, pose);
    gl.uniform3f(program.uDrink, pose.level || 0, pose.sx || 0, pose.sz || 0);
  }
  function deform(layer, pose, pump, air) {
    if (pose.gesture && S.HandBody.exterior(layer)) {
      const skin = S.HandBody.surface(layer, pose);
      return R.deform(skin, pose, pump, air, skin.weights);
    }
    const out = R.deform(layer, pose, pump, air, binding(layer, pose));
    if (layer.liquid) {
      const q = pose.bones.subarray(P.held * 8, P.held * 8 + 8);
      const v = layer.vertices,
        dst = out.vertices;
      const up = turn(q, [0, 1, 0]);
      for (let i = layer.liquid * 12; i < v.length; i += 12) {
        const h = pose.level - pose.sx * v[i] - pose.sz * v[i + 2];
        for (let d = 0; d < 3; d++) {
          dst[i + d] += up[d] * h;
          dst[i + d + 3] = d === 1 ? 1 : 0;
        }
      }
    }
    return out;
  }
  // An easy curl on both sides. The palm turns inward about the
  // wrist. The remaining pronation is already in the forearm pose.
  function closeHands(bones, bar = null, curl = 1) {
    const { qx, qy, qz, qmul, point, transform, sidePoint } = R.skeleton;
    for (const s of [-1, 1]) {
      const hand = s < 0 ? palm : 24;
      const map = (i) => (s < 0 ? i : opposite(i));
      function place(i, parent, pivot, rot) {
        const base = bones.subarray(8 * parent, 8 * parent + 8);
        const q = curl === 1 ? rot : R.blend([0, 0, 0, 1], rot, curl);
        bones.set(transform(qmul(base, q), pivot, point(base, pivot)), 8 * i);
      }
      if (!bar) place(hand, s < 0 ? 8 : 14, sidePoint('wrist', s), qmul(qy(-s * 0.69), qx(0.04)));
      function flex(i, parent, pivot, change) {
        place(map(i), parent === palm ? hand : map(parent), [-s * pivot[0], pivot[1], pivot[2]], change);
      }
      if (bar) {
        const t = Math.PI / 180,
          y = (a) => qy(-s * a * t),
          z = (a) => qz(-s * a * t),
          x = (a) => qx(a * t);
        for (const [k, [id, a, b, c]] of digits.entries()) {
          const [mcp, pip, dip, spread] = bar.fingers[k];
          flex(id, palm, a, qmul(z(spread), x(-mcp)));
          flex(id + 1, id, b, x(-pip));
          flex(id + 2, id + 1, c, x(-dip));
        }
        const [a, b, c, d, e, f, g, h] = bar.thumb;
        flex(21, palm, thumbJoints[0], qmul(y(a), qmul(x(b), z(c))));
        flex(22, 21, thumbJoints[1], qmul(z(d), qmul(y(e), x(f))));
        flex(23, 22, thumbJoints[2], qmul(y(g), x(h)));
        continue;
      }
      for (const [k, [id, a, b, c]] of digits.entries()) {
        flex(id, palm, a, qmul(qz(-s * (0.064 - 0.035 * k)), qx(-0.52 - 0.05 * k)));
        flex(id + 1, id, b, qx(-0.72 - 0.025 * k));
        flex(id + 2, id + 1, c, qx(-0.34));
      }
      flex(21, palm, thumbJoints[0], qmul(qy(-s * 0.5), qz(-s * 0.22)));
      flex(22, 21, thumbJoints[1], qz(-s * 0.31));
      flex(23, 22, thumbJoints[2], qy(-s * 0.21));
    }
  }
  function walk(pose) {
    if (!pose || pose.bones.length === joints * 8) return pose;
    const bones = new Float32Array(joints * 8);
    bones.set(pose.bones);
    // Inherit a transform for every added pivot, including the closed jaw.
    const inherit = (joint, parent) => bones.set(pose.bones.subarray(parent * 8, parent * 8 + 8), joint * 8);
    for (let i = palm; i < 36; i++) inherit(i, i === 24 ? 14 : 8);
    [0, 0, 1, 1, 7, 13].forEach((parent, i) => inherit(36 + i, parent));
    for (let i = 42; i < mandible; i++) inherit(i, 14);
    inherit(mandible, 2);
    if (pose.running || pose.curl) closeHands(bones, null, pose.curl ?? 1);
    return { ...pose, bones };
  }
  S.ReachBinding = Object.freeze({
    joints,
    mandible,
    digits,
    opposite,
    thumbJoints,
    fingerPivots: [...digits, [21, ...thumbJoints]],
    closeHands,
    bind,
    walk,
    vertex,
    attributes,
    riderBind,
    rideAttributes: (gl, layer, buffers) => R.attributes(gl, layer, buffers, riderBind(layer)),
    runAttributes: (gl, layer, buffers) => R.attributes(gl, layer, buffers, bind(layer, true)),
    uniforms,
    deform,
    anchor: (part, pose, position) => R.anchor(part, pose, (l) => binding(l, pose), position),
  });
})(globalThis);

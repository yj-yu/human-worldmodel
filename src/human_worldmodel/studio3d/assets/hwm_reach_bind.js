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
  const joints = 42,
    palm = 17;
  const digits = [
    [18, [-0.283, 0.802, 0.046], [-0.301, 0.767, 0.063], [-0.305, 0.753, 0.081]],
    [27, [-0.262, 0.802, 0.048], [-0.272, 0.765, 0.068], [-0.275, 0.743, 0.089]],
    [30, [-0.247, 0.806, 0.048], [-0.249, 0.77, 0.069], [-0.249, 0.75, 0.09]],
    [33, [-0.234, 0.814, 0.052], [-0.225, 0.783, 0.066], [-0.224, 0.766, 0.08]],
  ];
  function digit(x, y) {
    if (x < -0.279 - 0.014 * (1 - smooth(0.765, 0.81, y))) return digits[0];
    if (x < -0.255 - 0.007 * (1 - smooth(0.75, 0.807, y))) return digits[1];
    return digits[x < -0.236 - 0.004 * smooth(0.758, 0.805, y) ? 2 : 3];
  }
  function bind(layer) {
    if (layer.weights) return layer.weights;
    if (cache.has(layer)) return cache.get(layer);
    const w = R.bind(layer).slice();
    const { byId } = S.Body.anatomy(),
      v = layer.vertices;
    let id = -1,
      part;
    for (let j = 0, k = 0; j < v.length; j += 12, k += 8) {
      const x = v[j],
        y = v[j + 1],
        z = v[j + 2];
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
        w[k] = a;
        w[k + 1] = b;
        w[k + 2] = 0;
        w[k + 5] = Math.round(255 * f);
        w[k + 4] = 255 - w[k + 5];
        w[k + 6] = 0;
      }
      const name = part?.name || '';
      if (part?.layer === 2 && !/tendon|ligament|retinaculum|membrane/i.test(name)) {
        if (/radius|ulna/i.test(name)) continue;
        let index = hand;
        if (x < 0) {
          if (/thumb/i.test(name)) index = /proximal/i.test(name) ? 22 : 23;
          else if (/first metacarpal/i.test(name)) index = 21;
          else if (/phalanx/i.test(name)) {
            const line =
              digits[/index/i.test(name) ? 0 : /middle finger/i.test(name) ? 1 : /ring/i.test(name) ? 2 : 3];
            index = line[0] + (/proximal/i.test(name) ? 0 : /middle phalanx/i.test(name) ? 1 : 2);
          }
        }
        assign(index);
      } else if (y > 0.862 || x > 0) {
        assign(hand, fore, smooth(0.862, 0.902, y));
      } else if (y > 0.786 && -x > 0.309 - 0.024 * smooth(0.803, 0.844, y) - 0.24 * (z - 0.07)) {
        if (y > 0.849) assign(21, palm, smooth(0.849, 0.875, y));
        else if (y > 0.82) assign(22, 21, smooth(0.834, 0.852, y));
        else assign(23, 22, smooth(0.812, 0.828, y));
      } else {
        const [base, mcp, pip, dip] = digit(x, y);
        if (y >= 0.5 * (mcp[1] + pip[1])) assign(base, palm, smooth(mcp[1] - 0.013, mcp[1] + 0.012, y));
        else if (y >= 0.5 * (pip[1] + dip[1])) assign(base + 1, base, smooth(pip[1] - 0.007, pip[1] + 0.009, y));
        else assign(base + 2, base + 1, smooth(dip[1] - 0.007, dip[1] + 0.007, y));
      }
    }
    cache.set(layer, w);
    return w;
  }
  // A circular horizontal free surface intersects the tilted cylindrical
  // wall in an ellipse. Set height in local coordinates before skinning.
  const vertex = R.shader(
    joints,
    'uniform vec3 uDrink;',
    'if(kind==13.){p.y=uDrink.x-dot(uDrink.yz,p.xz);normal=normalize(vec3(uDrink.y,1.,uDrink.z));}',
  );
  function attributes(gl, layer, buffers) {
    R.attributes(gl, layer, buffers, bind(layer));
  }
  function uniforms(gl, program, pose) {
    R.uniforms(gl, program, pose);
    gl.uniform3f(program.uDrink, pose.level || 0, pose.sx || 0, pose.sz || 0);
  }
  function deform(layer, pose, pump, air) {
    const out = R.deform(layer, pose, pump, air, bind(layer));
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
  function walk(pose) {
    if (!pose || pose.bones.length === joints * 8) return pose;
    const bones = new Float32Array(joints * 8);
    bones.set(pose.bones);
    for (let i = palm; i < joints; i++) {
      const j = i === 40 ? 7 : i === 41 ? 13 : i >= 38 ? 1 : i >= 36 ? 0 : i === 24 ? 14 : 8;
      bones.set(pose.bones.subarray(j * 8, j * 8 + 8), i * 8);
    }
    return { ...pose, bones };
  }
  S.ReachBinding = Object.freeze({
    joints,
    digits,
    bind,
    walk,
    vertex,
    attributes,
    uniforms,
    deform,
    anchor: (part, pose) => R.anchor(part, pose, bind),
  });
})(globalThis);

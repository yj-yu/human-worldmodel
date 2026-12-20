/* Marker-informed treadmill kinematics. Only lower body data were
 * measured. Torso, arms, toes and the constraint solve are illustrative.
 * See tools/evidence/RUNNING.md for the fit and the rendering limits. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    R = S.GaitRig,
    M = S.RunModel;
  const { add, sub, mul, norm, clip, smooth } = R.skeleton;
  const length = ['hip', 'knee'].reduce(
    (l, k, i) => l + norm(sub(R.lengths[k], R.lengths[['knee', 'ankle'][i]])),
    0,
  );
  const scale = (1000 * length) / S.RunData.native.length_mm;
  const cache = new Map();
  function group(speed, wind = 0, observed = null) {
    const key =
      typeof speed === 'number' && typeof wind === 'number' && observed === null ? [speed, wind].join('/') : null;
    if (key && cache.has(key)) return cache.get(key);
    const model = M.predict(speed, observed, wind);
    const { cadence, duty, source } = model;
    const stride = (120 * source * scale) / (cadence * 3.6);
    const item = {
      running: true,
      speed: source,
      model,
      motion: { stride, cadence, stance: duty * 100 },
      emg: { amplitude: { center: [] } },
    };
    if (key) {
      if (cache.size >= 12) cache.delete(cache.keys().next().value);
      cache.set(key, item);
    }
    return item;
  }
  function sample(model, p, i) {
    const v = model.source / 3.6 - 3.5;
    const armPhase = (j) => Math.cos((2 * Math.PI * (j + 3)) / 100);
    const a = {
      running: true,
      advance: p.advance[i] * scale,
      vertical: p.vertical[i] * scale,
      lateral: p.lateral[i] * scale,
      pelvis: p.pelvis[i],
      roll: p.roll[i],
      chest: -8.5 * armPhase(i) - 0.32 * p.pelvis[i],
      lean: 8.7 + 1.6 * v + 0.22 * (p.lean[i] - 6),
      bend: -0.43 * p.roll[i],
      sway: 0.3 * p.roll[i],
    };
    for (const s of [-1, 1]) {
      const tag = s < 0 ? 'R' : 'L';
      const t = s < 0 ? i : (i + 50) % 100;
      // Apply the posterior residual to the separate marker fit.
      // Anatomical rendering bounds never clip the reported estimates.
      const delta = (j, limit) => clip(model.conditional[j][t] - model.prior[j][t], -limit, limit);
      const dh = delta(0, 12),
        dk = delta(1, 14),
        da = delta(2, 8);
      const thigh = p.thigh[t] + dh;
      const knee = clip(p.thigh[t] - p.shank[t] + dk, 8, 136);
      const shank = thigh - knee;
      const n = model.duty * 100;
      const flight = smooth(n, n + 14, t) * (1 - smooth(86, 100, t));
      const foot = clip(p.foot[t] + (dh - dk + da) * (0.33 + 0.67 * flight), -130, 30);
      a[tag + 'thigh'] = thigh;
      a[tag + 'spread'] = -s * clip(p.spread[t] * 0.48, -4, 3.75);
      a[tag + 'shank'] = shank;
      a[tag + 'lower'] = -s * clip(p.lower[t] * 0.74, -5, 5);
      a[tag + 'foot'] = foot;
      const bend = clip(-0.87 * foot, 0, 36) * smooth(13, 24, t) * (1 - smooth(n - 7, n + 7, t));
      a[tag + 'toe'] = foot + bend;
      const c = armPhase(t);
      a[tag + 'arm'] = -17 - (32 + 5 * v) * c;
      a[tag + 'elbow'] = a[tag + 'arm'] + 94 - 9 * c;
    }
    return a;
  }
  // Smooth the knee bend across the contact transition without gliding
  // the loaded foot. Optimise the common hip height (period 50) and the
  // airborne ankle positions (period 100). One update differentiates the
  // law of cosines and a cyclic second-difference penalty at one sample.
  function refine(track, n, offsets) {
    const legs = track.map((f) => f.legs[0]);
    const hips = track.slice(0, 50).map((f, i) => f.origin[1] + offsets[i]);
    const rest = hips.slice();
    const dy = legs.map((l, i) => l.h[1] - track[i].origin[1]);
    const feet = legs.map((l) => l.guide || l.goal);
    const y = feet.map((p) => p[1]),
      z = feet.map((p) => p[2]);
    const y0 = y.slice(),
      z0 = z.slice();
    const { upper, lower } = legs[0],
      ll = upper * lower,
      squares = upper * upper + lower * lower;
    const pitch = (length2) => Math.acos(clip((length2 - squares) / (2 * ll), -0.99, 0.994));
    const bend = legs.map((l) => 0.2 * pitch(norm(sub(l.p, l.h)) ** 2));
    const arc = new Float64Array(100),
      gradY = arc.slice(),
      gradZ = arc.slice();
    function update(i) {
      const l = legs[i],
        v = hips[i % 50] + dy[i] - y[i],
        f = z[i] - l.h[2];
      const theta = pitch((feet[i][0] - l.h[0]) ** 2 + v * v + f * f);
      const d = 0.2 / (ll * Math.sin(theta));
      arc[i] = 0.2 * theta;
      gradY[i] = v * d;
      gradZ[i] = -f * d;
    }
    function difference(a, i) {
      const m = a.length;
      return 6 * a[i] + a[(i + 2) % m] + a[(i + m - 2) % m] - 4 * (a[(i + 1) % m] + a[(i + m - 1) % m]);
    }
    for (let i = 0; i < 100; i++) update(i);
    const wk = 250,
      wh = 1500,
      wa = 800;
    const strain = (i) => 0.6 * (arc[i] - bend[i]) + wk * difference(arc, i);
    const floor = legs.map((l, i) => l.floor + 0.01 * smooth(0, 9, Math.min(i - n, 100 - i)));
    const updateFoot = (i, a, orig, d) => {
      const g = 8 * (a[i] - orig[i]) + wa * difference(a, i) + d * strain(i);
      a[i] -= clip(g / (8 + 6 * wa + d * d * (0.6 + 6 * wk)), -0.002, 0.002);
    };
    for (let k = 0; k < 144; k++) {
      for (let j = 0; j < 100; j++) {
        const i = k % 2 === 0 ? j : 99 - j;
        if (i < 50) {
          const a = gradY[i],
            b = gradY[i + 50];
          const g = 7 * (hips[i] - rest[i]) + wh * difference(hips, i) - a * strain(i) - b * strain(i + 50);
          hips[i] -= clip(g / (7 + 6 * wh + (a * a + b * b) * (0.6 + 6 * wk)), -0.001, 0.001);
          update(i);
          update(i + 50);
        }
        if (i > n) {
          updateFoot(i, y, y0, gradY[i]);
          y[i] = Math.max(y[i], floor[i]);
          update(i);
          updateFoot(i, z, z0, gradZ[i]);
          update(i);
        }
      }
    }
    for (let i = 0; i < 100; i++) {
      offsets[i] = hips[i % 50] - track[i].origin[1];
      if (i <= n) continue;
      for (const l of [legs[i], track[(i + 50) % 100].legs[1]]) {
        l.guide[1] = y[i];
        l.guide[2] = z[i];
      }
    }
  }
  // The pelvis is not the whole-body centre of mass. Combine the
  // measured pelvic excursion with a force-based flight trajectory.
  // Translate the contact path along the belt to balance reach at
  // landing and release. Neither leg may extend past the ankle goal.
  function settle(track, n, ops, model) {
    const vertical = track.map(
      (f, i) => 0.46 * (f.a.vertical - track[0].a.vertical) * 0.001 + 0.54 * model.force(i).height,
    );
    const seq = track.slice(0, n + 1).map((f) => f.legs[0]);
    function limit(leg, shift, index) {
      const dx = leg.goal[0] - leg.h[0],
        dz = leg.goal[2] - leg.h[2] + shift;
      const len2 =
        leg.upper ** 2 +
        leg.lower ** 2 +
        2 * leg.upper * leg.lower * Math.cos(((index < n / 2 ? 15 : 13) * Math.PI) / 180);
      return (
        leg.floor +
        Math.sqrt(Math.max(0, len2 - dx * dx - dz * dz)) -
        (leg.h[1] - track[index].origin[1]) -
        vertical[index]
      );
    }
    let lo = -0.16,
      hi = 0.16;
    for (let it = 0; it < 20; it++) {
      const s = (lo + hi) / 2;
      if (limit(seq[0], s, 0) > limit(seq[n], s, n)) lo = s;
      else hi = s;
    }
    const shift = (lo + hi) / 2;
    for (const { legs } of track) for (const l of legs) l.goal[2] += shift;
    const bound = seq.map((l, i) => limit(l, 0, i) + vertical[i]);
    const fitted = seq.map((l, i) => ops.drop(l, 0) + track[i].origin[1]);
    const origin = Math.min(...bound.map((h, i) => h - vertical[i]));
    let y = vertical.map((v, i) => {
      const k = i % 50;
      if (k > n) return origin + v;
      const t = smooth(0, 9, Math.min(k, n - k));
      return Math.min(bound[k], origin + v + clip(fitted[k] - origin - v, -0.035, 0.035) * 0.57 * t);
    });
    for (let pass = 0; pass < 4; pass++) {
      y = ops.smoothSamples(y).map((h, i) => Math.min(h, bound[i % 50] ?? 1.5));
    }
    const offsets = track.map((f, i) => y[i] - f.origin[1]);
    // Match the ankle and the belt velocity at the two ends of swing.
    // Relax the offset back to the measured limb over the next 12 bins.
    for (const side of [0, 1]) {
      const index = (t) => (t + 50 * side) % 100;
      const leg = (t) => track[index(t)].legs[side];
      const raw = (t) => add(leg(t).p, [0, offsets[index(t)], 0]);
      const error = (t) => sub(leg(t).goal, raw(t));
      function ease(t, end, step) {
        const d = (t - end) * step,
          span = 12;
        if (d >= span) return [0, 0, 0];
        const u = d / span,
          delta = error(end);
        const velocity = sub(delta, error(end - step));
        return mul(add(mul(delta, 1 + 2 * u), mul(velocity, d)), (1 - u) ** 2);
      }
      for (let t = n + 1; t < 100; t++) {
        const l = leg(t),
          u = raw(t);
        const fix = add(ease(t, n, 1), ease(t, 100, -1));
        const goal = add(u, fix);
        const off = Math.min(t - n, 100 - t);
        const floor = l.floor + 0.012 * smooth(0, 10, off);
        const h = add(l.h, [0, offsets[index(t)], 0]);
        const end = t < 65 ? n : 0;
        const last = leg(end);
        const targetStart = add(last.h, [0, offsets[index(end)], 0]);
        const anchor = norm(sub(last.goal, targetStart)) - norm(sub(last.p, last.h));
        const swingReach = norm(sub(l.p, l.h)) + anchor * (1 - smooth(0, 11, off));
        const d = sub(goal, h),
          horizontal = Math.hypot(d[0], d[2]);
        const yMin = Math.max(0, h[1] - floor);
        // Follow the observed knee bend during recovery, allowing a
        // short extra flexion to clear the foot directly under the hip.
        const radius = Math.min(swingReach, l.upper + l.lower - 0.002);
        const limit = Math.sqrt(Math.max(0, radius ** 2 - d[0] ** 2));
        const dz = clip(d[2], -0.92 * limit, 0.92 * limit);
        const direct = Math.sqrt(Math.max(0, limit ** 2 - dz ** 2));
        if (direct > yMin) {
          const reachable = Math.sqrt(Math.max(0, limit ** 2 - yMin ** 2));
          goal[2] =
            h[2] +
            Math.sign(dz) *
              (Math.abs(dz) + smooth(0.08, 0.23, horizontal) * Math.min(0.018, reachable - Math.abs(dz)));
        }
        goal[1] = Math.max(floor, h[1] - Math.sqrt(Math.max(0, limit ** 2 - (goal[2] - h[2]) ** 2)));
        l.guide = goal;
      }
    }
    refine(track, n, offsets);
    return track.map((f, i) => ops.joints(f, offsets[i], 0));
  }
  function compile(g, ops) {
    const p = M.markerCycle(g.speed);
    const track = Array.from({ length: 100 }, (_, i) => ops.rawFrame(sample(g.model, p, i)));
    const { stance, stride } = g.motion;
    for (let side = 0; side < 2; side++) ops.rollFoot(track, side, stance, stride / 100);
    return settle(track, Math.round(stance), ops, g.model);
  }
  S.RunRig = Object.freeze({ group, compile });
})(globalThis);

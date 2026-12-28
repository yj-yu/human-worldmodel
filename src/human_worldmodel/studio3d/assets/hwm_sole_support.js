/* Reference CoP paths on the same floor as the moving 3D scan.
 * The plate clock is stance-normalised and matched to a pose by condition.
 * Coordinates and forces are population means, not local pressure. */
(function (S) {
  'use strict';
  const G = S.GaitRig;
  const sides = ['R', 'L'];
  const cache = new WeakMap();
  const axes = ['forward', 'medial', 'vertical', 'propulsion', 'inward'];
  const colors = {
    forward: '#8bf2d7',
    medial: '#a4d3ff',
    vertical: '#ffcf85',
    propulsion: '#f59e9e',
    inward: '#b6b3ff',
  };
  const clip = (x, a, b) => Math.max(a, Math.min(x, b));
  const sideOf = (side) => sides.indexOf(side);

  // Align heel and metatarsal proxies once at 20–40% stance on the
  // *moving floor*. The load remains at y=0 when the heel begins to rise.
  function register(group, slot, start, duty) {
    const stride = G.displayStride(group);
    const heel = [0, 0, 0],
      mid = [0, 0, 0];
    for (let j = 20; j <= 40; j++) {
      const phase = (j * duty) / 100;
      const pads = S.Footing.pads(G.frame(group, start + phase)).feet[slot];
      for (const [p, to] of [
        [pads.heel, heel],
        [pads.ball, mid],
      ]) {
        to[0] += p[0] / 21;
        to[2] += (p[2] + (stride * phase) / 100) / 21;
      }
    }
    const dx = mid[0] - heel[0],
      dz = mid[2] - heel[2];
    const span = Math.hypot(dx, dz);
    const u = [dx / span, 0, dz / span],
      sign = slot === 0 ? 1 : -1;
    return { heel, span, u, v: [sign * u[2], 0, -sign * u[0]], stride };
  }
  function profile(group, side) {
    const slot = sideOf(side);
    if (slot < 0 || !group || group.running || !S.WalkwayMotion.speeds.includes(group)) return null;
    if (!cache.has(group)) cache.set(group, new Map());
    const map = cache.get(group);
    if (map.has(side)) return map.get(side);
    const series = S.SoleData[side + group.condition];
    if (!series) return null;
    const start = slot ? group.motion.leftOn : 0,
      duty = slot ? group.motion.leftStance : group.motion.stance;
    const space = register(group, slot, start, duty);
    const p = {
      group,
      side,
      slot,
      series,
      start,
      duty,
      space,
      peak: 10 + series.vertical[0].indexOf(Math.max(...series.vertical[0])),
    };
    map.set(side, p);
    return p;
  }
  function position(p, elapsed, forward, medial) {
    const { heel, span, u, v, stride } = p.space;
    const at = (k) => heel[k] + span * 0.01 * (forward * u[k] + medial * v[k]);
    return [at(0), 0, at(2) - stride * elapsed * 0.01];
  }
  function at(values, phase) {
    const k = clip(phase - 10, 0, 80);
    const j = Math.min(79, Math.floor(k));
    return values[j] + (values[j + 1] - values[j]) * (k - j);
  }
  function frame(row, side, mass) {
    const empty = (reason, p = null, percent = null) => ({ reason, p, percent, value: null });
    if (!row?.item) return empty(row?.bout ? 'unsupported' : 'idle');
    if (row.transition) return empty('transition');
    const p = profile(row.item.group, side);
    if (!p || !row.pose) return empty('unsupported');
    const elapsed = G.loop(row.phase - p.start);
    if (elapsed >= p.duty || !row.pose.markers[p.slot].stance) return empty('swing', p);
    const phase = (100 * elapsed) / p.duty;
    if (phase < 10 - 1e-6 || phase > 90 + 1e-6) return empty('edge', p, phase);
    const percent = clip(phase, 10, 90);
    const value = {},
      bounds = {};
    for (const key of axes) {
      const [mean, q1, q3] = p.series[key];
      value[key] = at(mean, percent);
      bounds[key] = [at(q1, percent), at(q3, percent)];
    }
    const point = position(p, elapsed, value.forward, value.medial);
    const { u, v } = p.space;
    // A 16 cm arrow corresponds to one body weight on this scan.
    const vector = u.map((a, k) => (k === 1 ? value.vertical : a * value.propulsion + v[k] * value.inward));
    const tip = vector.map((d, k) => point[k] + 0.0016 * d);
    const newtons = Number.isFinite(mass) && mass > 0 ? value.vertical * 0.01 * mass * 9.80665 : null;
    return { reason: 'loaded', p, elapsed, percent, value, bounds, point, tip, vector, newtons };
  }
  function seek(session, row, range, side, percent) {
    const p = row && !row.transition && profile(row.item?.group, side);
    if (!p || !Number.isFinite(percent) || percent < 10 || percent > 90) return null;
    return S.MuscleFollow.timeAt(session, row, range, p.start + (percent * p.duty) / 100, p.start);
  }
  function center(actor, side) {
    const slot = sideOf(side);
    const foot = S.Footing.pads(actor).feet[slot];
    return foot.heel.map((v, k) => 0.42 * v + 0.58 * foot.toe[k] + (k === 1 ? 0.091 : 0));
  }
  function path(hash) {
    const m = /^#world\/motion\/foot\/(right|left)(?:\/predict)?$/.exec(hash);
    return m ? (m[1] === 'left' ? 'L' : 'R') : null;
  }
  function views() {
    return sides.flatMap((side) => {
      const names = new Set();
      for (const prefix of side === 'L' ? ['왼발', '왼쪽발'] : ['오른발', '오른쪽발', '발']) {
        for (const word of [
          '하중',
          '압력중심',
          '의압력중심',
          '지면반력',
          '에실리는힘',
          '바닥압력중심',
          '바닥의압력중심',
        ])
          names.add(prefix + word);
      }
      for (const prefix of side === 'L' ? ['left '] : ['right ', '']) {
        for (const word of [
          'foot load',
          'foot centre of pressure',
          'foot center of pressure',
          'foot force',
          'foot cop',
          'foot ground reaction force',
        ])
          names.add(prefix + word);
      }
      if (side === 'R')
        for (const word of [
          '지면반력',
          '보행하중',
          '발바닥힘',
          '발바닥하중',
          'centre of pressure',
          'center of pressure',
          'ground reaction force',
        ])
          names.add(word);
      const predict =
        side === 'L'
          ? '왼발압력중심예측|왼발압력중심을예측|왼발경로예측|left foot prediction|left foot path prediction'
          : '오른발압력중심예측|오른발압력중심을예측|오른발경로예측|압력중심예측|발경로예측|right foot prediction|right foot path prediction|foot path prediction';
      return [
        ['state', ['mv-open', 'mv-sole-' + side], [...names].join('|')],
        ['state', ['mv-open', 'mv-sole-' + side, 'mv-pf-lab'], predict],
      ];
    });
  }
  S.SoleSupport = Object.freeze({ axes, colors, frame, position, profile, center, path, views, seek });
})(globalThis.HWMStudio);

/* Bathroom sink. A single continuous pose drives the arms, surface details,
 * tap, splashes and sound at every playback position. All lengths in metres.
 * No hand contact or tap flow ever writes to the physiological state. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    T = S.HomeMesh.Mat;
  const pi = Math.PI,
    tau = 2 * pi,
    seconds = 4.8;
  const f = (a, b, t) => {
    const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
    return u * u * (3 - 2 * u);
  };
  const wet = (t) => 1 - f(0.121, 0.184, t) + f(0.618, 0.675, t) - f(0.913, 0.963, t);
  // In the standing figure's coordinates +x is its right, -z is the
  // approach to the bowl. Slide the palms along their contact plane.
  function pose(t) {
    const water = wet(t),
      work = f(0.083, 0.24, t) - f(0.565, 0.696, t);
    const foam = f(0.104, 0.316, t) - f(0.633, 0.866, t);
    const q = t * seconds * tau,
      rhythm = Math.sin(q * 2.286);
    const open = 0.011 * (1 - work) * (0.5 + 0.5 * Math.sin(q * 1.174)) + 0.023 * f(0.94, 1, t);
    const pitch = 1.061 + 0.083 * work + 0.031 * Math.sin(q * 0.877);
    const lift = 0.006 * work + 0.004 * Math.cos(1.673 * q);
    const sway = (0.014 - 0.009 * work) * Math.sin(q * 1.173) + work * 0.009 * Math.sin(q * 0.83);
    const reach = -0.418 + 0.059 * work + 0.008 * Math.cos(1.051 * q) + 0.032 * f(0.91, 1, t);
    const lean = 0.269 - 0.047 * work - 0.02 * Math.cos(q * 0.767);
    const hands = [-1, 1].map((side) => {
      const slide = side * (0.005 + 0.024 * work) * rhythm;
      const wrist = [
        sway + side * (0.0225 + open),
        1.113 + lift + slide * Math.cos(pitch),
        reach + slide * Math.sin(pitch),
      ];
      const shoulder = [side * 0.168, 0.932 + 0.45 * Math.cos(lean), -0.49 * Math.sin(lean)];
      const point = (x, y, z) => [
        wrist[0] + x,
        wrist[1] + y * Math.cos(pitch) - z * Math.sin(pitch),
        wrist[2] + y * Math.sin(pitch) + z * Math.cos(pitch),
      ];
      return { side, wrist, shoulder, point };
    });
    return { t, lean, water, foam, pitch, hands };
  }
  const drop = 0xbce1e6;
  // Drops cling to the moving back of the hand. The smaller lather
  // bubbles nest along the thumb and index finger on the inside.
  function lather(m, p, hand, coarse) {
    const { side: k, point } = hand;
    const bead = (x, y, z, r, c) =>
      r > 1e-6 && m.ball(...point(x * k, -y, z), r, r, r, c, c === drop ? T.jet : T.foam, 7);
    for (let i = 0; i < (coarse ? 5 : 13); i++) {
      const u = (i * 0.618 + p.t * 0.904) % 1;
      const z = 0.021 * Math.sin(i * 19.7),
        y = 0.016 + 0.069 * u;
      const surface = (0.022 - 0.007 * u) * Math.sqrt(1 - (z / 0.037) ** 2);
      bead(surface, y, z, (0.0016 + 0.0009 * Math.sin(i * 17)) * Math.sin(pi * u), drop);
    }
    if (p.foam <= 0.003) return;
    for (let i = 0; i < 5; i++) {
      const y = 0.046 + i * 0.014;
      const size = 0.011 * p.foam;
      const depth = 0.032 + 0.022 * Math.exp(-((y - 0.083) ** 2) / 0.00084);
      m.ball(...point(-0.011 * k, -y, -depth), size * 1.264, size, size * 1.684, 0xe1f2fa, T.foam, 9);
    }
    for (let i = 0; i < (coarse ? 21 : 64); i++) {
      const u = (i * 0.618) % 1,
        v = Math.sin(i * 13.89 + k);
      const r = (0.0037 + 0.0026 * v) * p.foam;
      // Pad along the ridge, then across the side of the thumb.
      const x = -0.015 + 0.021 * Math.sin(i * 27.8) ** 2;
      const y = 0.027 + 0.102 * u;
      const z = -0.036 - 0.021 * Math.exp(-((y - 0.083) ** 2) / 0.00077) + 0.006 * Math.cos(i * 3.42);
      bead(x, y, z, r, i % 4 ? 0xf5f9f7 : 0xc1e3ea);
    }
  }
  // Inner lip and sloped floor in HomeRoom.bath, in the standing frame.
  function height(x, z) {
    const r = Math.hypot((x + 0.009) / 1.29, z + 0.519);
    if (r <= 0.142) return 0.938 + (0.019 * r) / 0.142;
    if (r <= 0.175) return 0.957 + (0.058 * (r - 0.142)) / 0.033;
    if (r <= 0.195) return 1.015 + (0.036 * (r - 0.175)) / 0.02;
    return 1.051 + (0.005 * (r - 0.195)) / 0.003;
  }
  function tap(m, p, coarse) {
    const flow = p.water;
    if (flow < 0.003) return;
    const y = 1.132,
      z = -0.549,
      base = height(0, z),
      r = 0.00565 * Math.sqrt(flow);
    const t = p.t * seconds;
    // Fall from the mouth of the spout. Conservation of volume gives
    // radius proportional to the inverse square root of jet speed.
    const speed = 0.862;
    const radius = (h) => r * Math.sqrt(speed / Math.sqrt(speed ** 2 + 2 * 9.81 * h));
    const depth = y - base;
    m.patch(coarse ? 7 : 14, coarse ? 5 : 13, tau * r, depth, 0x8abec8, T.jet, (u, v) => {
      const a = u * tau,
        h = depth * v,
        pulse = 56 * t - 236 * h;
      const w = radius(h) * (1 + 0.057 * Math.sin(a * 3 + pulse) + 0.038 * Math.cos(a * 5 - pulse));
      const x = Math.cos(a),
        d = Math.sin(a);
      return [
        [w * x, y - h, z + w * d],
        [x, 0.112 * Math.sin(2 * a + pulse), d],
      ];
    });
    const ink = 0xdaf6fb,
      shine = 0xf0ffff;
    for (let i = 0; i < 5; i++) {
      const h = depth * ((0.1 + 0.21 * i + 5.84 * t) % 1);
      const a = i * 2.4 + t * 1.38,
        w = radius(h);
      m.ball(w * 0.9 * Math.sin(a), y - h, z + w * 0.9 * Math.cos(a), w * 0.26, w * 1.15, w * 0.26, ink, T.jet, 6);
    }
    // Deterministic ballistic spray, so time scrubbing has no particle
    // buffer to reset. Release near the moving index fingers and cull
    // on impact. Keep the impact ring on the actual curved surface.
    for (let i = 0; i < (coarse ? 13 : 33); i++) {
      const k = i % 2 ? 1 : -1;
      const a = i * 2.83;
      const age = 0.265 * ((t / 0.265 + i * 0.618034) % 1);
      const x = k * (0.004 + age * (0.16 + 0.32 * Math.sin(a) ** 2));
      const d = z + 0.278 * Math.cos(a) * age;
      const start = i % 4 ? 1.078 : base + 0.002;
      const h = start + (0.41 + 0.271 * Math.sin(1.8 * a)) * age - 4.905 * age * age;
      if (h <= height(x, d)) continue;
      const size = (0.0016 + 0.0007 * Math.cos(i * 7.23)) * Math.sqrt(flow);
      m.ball(x, h, d, size, size * (1 + age * 3.6), size, i % 3 ? drop : shine, T.jet, 6);
    }
    if (coarse) return;
    for (let i = 0; i < 3; i++) {
      const age = (t * 2.74 + i / 3) % 1;
      const wave = 0.007 + 0.064 * age;
      m.patch(26, 2, tau * wave, 0.003, drop, T.jet, (u, v) => {
        const a = tau * u,
          r = wave + 0.003 * v;
        const x = r * Math.cos(a),
          d = z + r * Math.sin(a);
        return [
          [x, height(x, d) + 0.0006 + 0.0024 * Math.sin(pi * v) * flow * (1 - age), d],
          [(0.5 - v) * Math.cos(a), 0.86, (0.5 - v) * Math.sin(a)],
        ];
      });
    }
  }
  function draw(m, p, body, capsule, bend, coarse) {
    for (const hand of p.hands) {
      const { side, shoulder, wrist, point } = hand;
      const slot = side === 1 ? 1 : 0;
      const elbow = [];
      bend(shoulder, elbow, wrist, side, 1.51);
      const at = (u) => elbow.map((x, i) => x + (wrist[i] - x) * u);
      if (body) {
        capsule(6 + slot, shoulder, elbow, 0.077, 0.064);
        m.ball(...shoulder, 0.084, 0.083, 0.078, 0x327272, T.linen, 12);
        m.rod(shoulder, elbow, 0.075, 0x327272, T.linen, 14, 0.062, false);
        m.ball(...elbow, 0.062, 0.062, 0.062, 0x327272, T.linen, 12);
      }
      capsule(8 + slot, elbow, wrist, 0.063, 0.032);
      capsule(4 + slot, wrist, point(0, -0.144, 0), 0.032, 0.022);
      m.rod(elbow, at(0.408), 0.064, 0x327272, T.linen, 16, 0.054, false);
      m.rod(at(0.324), at(0.399), 0.061, 0x296365, T.linen, 16, 0.057);
      m.rod(at(0.383), at(0.489), 0.056, 0x194a4d, T.linen, 16, 0.05);
      m.rod(at(0.464), at(0.532), 0.054, 0x2c6464, T.linen, 16, 0.049);
      m.rod(at(0.53), wrist, 0.039, 0xc98760, T.skin, 16, 0.027);
      m.ball(...wrist, 0.026, 0.028, 0.028, 0xc98760, T.skin, 12);
      S.HomeAvatar.hand(m, wrist, side, 'wash', p.pitch);
      lather(m, p, hand, coarse);
    }
    tap(m, p, coarse);
  }
  S.HomeWash = Object.freeze({ seconds, pose, wet, draw, height });
})(globalThis);

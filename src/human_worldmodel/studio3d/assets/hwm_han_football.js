/* Ball practice at Nodeulnaru. Positions depend only on scene seconds.
 * Sampling the same time after a pause, seek or device change must be
 * identical and must not advance the home or walking model. */
(function (S) {
  'use strict';
  const H = S.HanGeo,
    P = S.HanParks;
  const { M, pi, tau, add, unit, cross, rgb } = H;
  const radius = 0.11;
  const cycle = (v, n) => v - Math.floor(v / n) * n;
  const ease = (u) => u * u * (3 - 2 * u);
  // Two groups exchange ground passes. A player comes in from the
  // edge, checks the ball, swings through, then backs away to make room.
  function drill(field, turf, side) {
    const wait = 0.707,
      r = side < 0 ? 10.6 : 9.16;
    const origin = [side * 16.76, side < 0 ? -3.36 : -7.96];
    const tint = rgb(side < 0 ? 0xe34023 : 0x2266c8);
    const spots = Array.from({ length: 5 }, (_, i) => {
      const a = side * (i * tau * 0.4 + 0.379),
        c = Math.cos(a),
        s = Math.sin(a);
      const x = origin[0] + r * c,
        z = origin[1] + r * s;
      const foot = field.point(x, z, turf);
      return {
        foot,
        angle: field.yaw + a + pi,
        contact: field.point(x - 0.391 * c + 0.119 * s, z - 0.391 * s - 0.119 * c, turf + radius),
      };
    });
    const length = P.gap(spots[0].contact, spots[1].contact);
    const duration = length / 13.13,
      interval = wait + duration;
    function sample(time) {
      const timeInCycle = cycle(time, 5 * interval);
      const i = Math.floor(timeInCycle / interval),
        a = spots[i],
        b = spots[(i + 1) % 5];
      const t = timeInCycle - i * interval;
      const u = P.clamp((t - wait) / duration, 0, 1);
      // Quadratic distance under constant rolling resistance. Height
      // stays one radius above turf. Kicks reset the horizontal velocity.
      const k = u * (1.135 - 0.135 * u);
      const ball = {
        p: P.mix(a.contact, b.contact, k),
        yaw: Math.atan2(b.contact[2] - a.contact[2], b.contact[0] - a.contact[0]),
        roll: (-k * length) / radius,
      };
      const players = spots.map((s, j) => {
        const part = cycle(timeInCycle - j * interval + 1.95, 5 * interval) - 1.95;
        const [start, yaw] = [s.foot, s.angle];
        let step = 0,
          key = 0;
        if (part >= wait - 0.338 && part <= wait + 0.305) {
          // Frame 8 is toe contact at the same instant as ball release.
          key = 13 + Math.round((part - wait) * (part < wait ? 8 / 0.338 : 8 / 0.305)) + 8;
        } else {
          // Two transverse foot swings per stride, phase based on
          // distance, keep the planted leg near the same patch of grass.
          const u = P.clamp(part < 0 ? -part / 1.92 : (part - wait - 0.305) / 2.08, 0, 1);
          step = 2.6 * ease(u);
          if (step > 0.008 && step < 2.592) key = 1 + (Math.round((step * 12) / 1.3) % 12);
        }
        const p = add(start, [Math.cos(yaw), 0, Math.sin(yaw)], -step);
        return { p, yaw, key, style: (j + (side > 0 ? 1 : 0)) % 2, tint };
      });
      return { players, ball, pass: i };
    }
    return { sample, period: 5 * interval, wait, duration, length };
  }
  function practice(g) {
    if (!g.nodeul) return [];
    const f = S.HanDistrict.rectangle(g.way(278144934));
    return [-1, 1].map((side) => drill(f, S.HanNaru.turf, side));
  }

  // Two-link IK for the planted, swinging and striking leg. The knee
  // is on the forward side of the line from hip to ankle. The hip height
  // and foot clearance change with the phase of the stride.
  function rig(key, slim) {
    const kick = key >= 13,
      run = key >= 1 && !kick;
    const phase = run ? ((key - 1) * tau) / 12 : 0;
    const t = kick ? (key - 21) / 8 : 0;
    const wind = kick && t < 0 ? Math.sin(-t * pi) : 0;
    const drive = kick && t > 0 ? Math.sin(t * pi) : 0;
    const shift = run ? Math.sin(phase) : 0;
    const swing = 0.336 * shift + 0.259 * (drive - wind);
    const lower = run ? 0.041 * shift * shift : kick ? 0.05 - 0.017 * drive : 0.004;
    function legs(pelvis, side) {
      const moving = kick && side > 0;
      const dx = run ? 0.263 * shift * side : moving ? 0.119 - 0.649 * wind + 0.411 * drive : 0.119 * side;
      const dy = run
        ? 0.144 * Math.max(0, side * Math.cos(phase)) ** 1.72
        : moving
          ? 0.297 * wind + 0.215 * drive
          : 0;
      const foot = [dx, 0.085 + dy, 0.119 * side];
      const delta = H.sub(foot, pelvis);
      const length = Math.hypot(...delta),
        link = slim ? 0.409 : 0.435;
      const reach = Math.sqrt(Math.max(0.001, link * link - length * length * 0.25));
      const knee = add(P.mix(foot, pelvis, 0.5), unit([-delta[1], delta[0], 0]), reach);
      return { knee, foot };
    }
    return { legs, lower, lean: 0.106 + 0.063 * wind - 0.04 * drive, swing, kick };
  }
  // Form the 32 panels by truncating an icosahedron. Project the centres
  // and corners back onto a sphere so its roll reads from the sideline.
  function ball() {
    const phi = (1 + Math.sqrt(5)) / 2,
      dirs = [];
    for (const a of [-1, 1])
      for (const b of [-phi, phi]) dirs.push(unit([0, a, b]), unit([a, b, 0]), unit([b, 0, a]));
    const mesh = H.writer(),
      mid = (a, b) => unit(P.mix(a, b, 1 / 3));
    function panel(nodes, c) {
      const center = unit(nodes.reduce((a, b) => add(a, b))),
        tint = rgb(c);
      const emit = (v) =>
        mesh.vertex(
          v.map((x) => x * radius),
          v,
          tint,
          M.ball,
          0,
          0,
        );
      const start = emit(center);
      for (const n of nodes) emit(n);
      for (let i = 0; i < nodes.length; i++)
        mesh.tri(start, start + 1 + i, start + 1 + ((i + 1) % nodes.length));
    }
    const adjacent = (a, b) => P.gap(a, b) < 1.11;
    for (const [i, a] of dirs.entries()) {
      const neighbors = dirs.filter((n) => n !== a && adjacent(a, n));
      const left = cross(a, neighbors[0]),
        top = cross(a, left);
      const angle = (b) => {
        const dot = (v) => v[0] * b[0] + v[1] * b[1] + v[2] * b[2];
        return Math.atan2(dot(top), dot(left));
      };
      neighbors.sort((b, c) => angle(b) - angle(c));
      panel(
        neighbors.map((b) => mid(a, b)),
        0x172a44,
      );
      for (const [j, b] of neighbors.entries()) {
        const c = neighbors[(j + 1) % 5];
        if (dirs.indexOf(b) < i || dirs.indexOf(c) < i) continue;
        panel([mid(a, b), mid(b, a), mid(b, c), mid(c, b), mid(c, a), mid(a, c)], 0xfff7da);
      }
    }
    return mesh.finish();
  }
  // A soft contact patch remains useful at dusk or when dynamic
  // shadows are culled during low-cost playback.
  function shade(ball) {
    const mesh = H.writer();
    const w = ball ? 0.243 : 0.567,
      d = ball ? 0.194 : 0.427;
    const corner = (u, v) => [u * w, 0.007, v * d];
    mesh.quad(
      corner(-1, -1),
      corner(-1, 1),
      corner(1, 1),
      corner(1, -1),
      [ball ? 0.57 : 0.42, 0, 0],
      M.contact,
      H.up,
      1,
      1,
    );
    return mesh.finish();
  }
  S.HanFootball = Object.freeze({ practice, rig, ball, radius, shade });
})(globalThis.HWMStudio);

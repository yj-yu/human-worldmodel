/* Feet for automatic routes. The controller still follows HomeMap's
 * collision-checked polyline. Only actual metres moved enter HomeDay. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.HomeMap;
  // A virtual track starts with both feet at the origin and ends with
  // both at the destination. A beat is one left or right step. Around
  // the ends we add just enough time to lift and settle the other foot.
  const lead = 0.255,
    trail = 0.54;
  function prepare(p, path, phase) {
    const nodes = [{ p, d: 0 }];
    for (const next of path) {
      const before = nodes.at(-1),
        d = M.dist(before.p, next);
      if (d > 1e-12) nodes.push({ p: next, d: before.d + d });
    }
    if (nodes.length < 2) return null;
    const span = nodes.at(-1).d,
      steps = Math.max(1, Math.ceil(span / 0.667));
    return {
      nodes,
      d: 0,
      span,
      steps,
      step: span / steps,
      beat: -lead,
      end: steps + trail,
      change: 0,
      strength: 0,
      start: Math.cos(phase) >= 0 ? 0 : 1,
    };
  }
  const smooth = (t) => {
    const x = Math.min(1, Math.max(0, t));
    return x * x * (3 - 2 * x);
  };
  // Integrate two linear speed ramps. Their end slopes join the central
  // constant speed at one. The requested distance never exceeds budget.
  function advance(g, budget) {
    if (!g) return budget;
    const before = g.beat;
    const beat = (g.beat = Math.min(g.end, before + budget / Math.max(0.544, g.step)));
    g.change = Math.PI * (beat - before);
    const wanted = interpolate(g, beat);
    // Use the last frame to cover any remaining sub-millimetre
    // difference between the polyline and swept collision distances.
    return beat === g.end ? budget : Math.min(budget, Math.max(0, wanted - g.d));
  }
  function interpolate(g, beat) {
    const left = g.end - beat;
    g.strength = Math.min(1, g.step / 0.64) * smooth(Math.min((beat + lead) / 0.91, left / 1.09));
    const progress =
      beat < lead
        ? (beat + lead) ** 2 / (4 * lead)
        : left < 2 * trail
          ? g.steps - (left * left) / (4 * trail)
          : beat;
    return g.step * progress;
  }
  // Sample the walking portion only, between the initial and final pivots.
  // Nodes are immutable. Interpolation updates a private copy of the ramp.
  function sample(source, fraction) {
    const beat = Math.max(-lead, Math.min(source.end, fraction * (source.end + lead) - lead));
    const guide = { ...source, beat, change: 0 };
    guide.d = Math.min(guide.span, interpolate(guide, beat));
    return {
      guide,
      p: at(guide, guide.d),
      heading: course(guide, guide.d),
      phase: phase(guide),
      walking: true,
      pivot: null,
    };
  }
  function duration(g) {
    return ((lead + g.end) * Math.max(0.544, g.step)) / S.HomeDay.speed;
  }
  function phase(g) {
    return Math.PI * ((g.beat + g.start + 2) % 2);
  }
  // Interpolate by arc length. Continue the first and last segments for
  // tangent queries outside the route. Foot positions stay on its span.
  function at(g, d) {
    const { nodes } = g;
    let i = 1;
    while (i + 1 < nodes.length && nodes[i].d < d) i++;
    const a = nodes[i - 1],
      b = nodes[i];
    const t = (d - a.d) / (b.d - a.d);
    return [a.p[0] + t * (b.p[0] - a.p[0]), a.p[1] + t * (b.p[1] - a.p[1])];
  }
  function course(g, d, r = 0.446) {
    const a = at(g, d - r),
      b = at(g, d + r);
    return Math.atan2(b[0] - a[0], a[1] - b[1]);
  }
  function pad(g, side, d) {
    const pos = at(g, d);
    // Round corners under the foot without moving the route endpoints.
    const behind = at(g, d - 0.228),
      ahead = at(g, d + 0.228);
    const weight = smooth(Math.min(d, g.span - d) / 0.303);
    for (let i = 0; i < 2; i++) pos[i] += (behind[i] + ahead[i] - 2 * pos[i]) * 0.23 * weight;
    const turn = course(g, d + 0.046 * weight, 0.446 - 0.02 * weight);
    const a = Math.sin(turn),
      b = Math.cos(turn);
    return { x: pos[0] + side * 0.084 * b, z: pos[1] + side * 0.084 * a, turn };
  }
  function contact({ guide: g, p, heading }, side, u, progress) {
    // A heel strike is half a beat before the body passes the footprint.
    // Its integer index stays fixed as the controller rounds a corner.
    const n = Math.round(g.beat + 0.5 - 2 * u);
    const clip = (x) => Math.min(g.steps, Math.max(0, x));
    const from = clip(n),
      to = clip(n + 2);
    const q = clip(n + 2 * progress);
    // Allow the short first and final swings to lift without travelling
    // outside the room. For interior steps both expressions coincide.
    const pose = pad(g, side, g.step * (q * 0.904 + 0.096 * (from + progress * (to - from))));
    const x = pose.x - p[0],
      z = pose.z - p[1];
    const k = Math.sin(heading),
      h = Math.cos(heading);
    return { x: x * h + z * k, z: z * h - x * k, turn: heading - pose.turn };
  }
  // Face a new direction in place. Step with the outside foot first.
  // Each swing covers less than a radian. Stop between the two swings
  // with both soles planted. A tiny turn needs no additional steps.
  function face(s, goal, dt, snap = false) {
    let pivot = s.pivot;
    if (!pivot) {
      const d = goal - s.heading;
      const angle = Math.atan2(Math.sin(d), Math.cos(d));
      if (snap || Math.abs(angle) < 1e-5) {
        s.heading = goal;
        return false;
      }
      const count = Math.ceil(Math.abs(angle) / 0.876);
      const span = 0.116 + (0.352 * Math.abs(angle)) / count;
      pivot = { start: s.heading, angle, count, seconds: span, elapsed: 0 };
      s.pivot = pivot;
    }
    pivot.elapsed += dt;
    if (snap || pivot.elapsed >= pivot.count * pivot.seconds) {
      s.pivot = null;
      s.heading = goal;
      return false;
    }
    const q = pivot.elapsed / pivot.seconds;
    const lap = Math.floor(q),
      f = q - lap,
      amount = pivot.angle / pivot.count;
    s.heading = pivot.start + amount * (lap + f);
    return true;
  }
  function pivotFoot(at, side) {
    const q = at.elapsed / at.seconds;
    const f = q - Math.floor(q);
    const a = Math.min(1, Math.max(0, 2 * f - (side * at.angle > 0 ? 0 : 1)));
    const amount = at.angle / at.count;
    const turn = amount * (f - smooth(a));
    const lift = a === 0 || a === 1 ? 0 : 0.043 * Math.abs(amount) * Math.sin(Math.PI * a) ** 2;
    return { turn, lift };
  }

  S.HomeFootsteps = Object.freeze({
    prepare,
    advance,
    sample,
    duration,
    contact,
    phase,
    face,
    pivotFoot,
    course,
    at,
  });
})(globalThis);

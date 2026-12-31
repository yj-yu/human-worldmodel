/* Periodic pressure and flow in a tapered, branching arterial network.
 * This is a passive linear wave model around the published reference
 * diameters. It does not replace the walking SBP estimate. See docs/78.
 */
(function (S) {
  'use strict';
  const tau = 2 * Math.PI;
  const density = 1050,
    viscosity = 0.002;
  // Numerically convenient pressure, flow units are mmHg and mL/s.
  const factor = 1e-6 / 133.322387415;
  const area = (d) => (Math.PI * d * d) / 4;
  const harmonics = 32;
  const sum = ([a, b], [c, d]) => [a + c, b + d];
  const mul = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
  function div([a, b], [c, d]) {
    const denom = c * c + d * d;
    return [(a * c + b * d) / denom, (b * c - a * d) / denom];
  }
  function lerp(x, y, u) {
    return x + (y - x) * u;
  }
  function transit(row, u = 1) {
    const delta = row.c1 - row.c0;
    return 1e3 * row.length * (delta === 0 ? u / row.c0 : Math.log1p((delta * u) / row.c0) / delta);
  }
  function tree(speed = 1, dx = 0.015, renalScale = 1) {
    if (
      !Number.isFinite(speed) ||
      speed < 0.75 ||
      speed > 1.25 ||
      !Number.isFinite(dx) ||
      dx < 0.001 ||
      dx > 0.1 ||
      !Number.isFinite(renalScale) ||
      renalScale < 0.5 ||
      renalScale > 1.6
    )
      throw RangeError('Arterial wave scale');
    const rows = [null],
      cells = [];
    let total = 0;
    for (const input of S.PulseData) {
      const [parent, name, cm, di, dout, ci, cout, r, c] = input;
      const id = rows.length,
        length = cm / 100;
      // A short carotid can lose nearly half its diameter. Limit each
      // midpoint interval to a 2.5% change even near the narrower end.
      const taper = Math.abs(di - dout) / Math.min(di, dout);
      const n = Math.max(2, Math.ceil(length / dx), Math.ceil(taper / 0.025));
      // Optional diameter experiment confined to the two renal arteries.
      // Rebuild the distributed and terminal parameters before solving.
      const scale = id === 36 || id === 38 ? renalScale : 1;
      const d0 = (di * scale) / 1000,
        d1 = (dout * scale) / 1000,
        c0 = ci * speed,
        c1 = cout * speed;
      const start = rows[parent]?.arrival ?? 0;
      const first = total,
        end = total + n;
      const row = { id, name, parent, children: [], start, length, d0, d1, c0, c1, n, first, end };
      row.arrival = start + transit(row);
      if (parent) rows[parent].children.push(id);
      if (r) {
        const resistance = r * 1e10 * factor;
        const impedance = (factor * density * c1) / area(d1);
        // Table A1 segment 17 has Zc > R even at the reference setting.
        // At this limit the parallel resistor is zero, a pure termination.
        const r1 = Math.min(impedance, resistance);
        row.load = { resistance, impedance, r1, r2: resistance - r1, compliance: (c * 1e-10) / factor };
      }
      for (let j = 0; j < n; j++) {
        const mid = (j + 0.5) / n;
        const A = area(lerp(d0, d1, mid)),
          speedHere = lerp(c0, c1, mid),
          step = length / n;
        cells[first + j] = {
          R: (22 * Math.PI * viscosity * step * factor) / (A * A),
          L: (density * step * factor) / A,
          C: (A * step) / (density * speedHere * speedHere * factor),
        };
      }
      total = end + 1;
      rows.push(row);
    }
    return { speed, rows, cells, total, legG: 0, legShare: 0 };
  }
  // Each harmonic of the linear momentum/continuity equations propagates
  // through a uniform interval via exp([[0,Z],[Y,0]]). Midpoint steps model
  // taper. Propagate backward for impedances, then forward for the flows.
  function matrix(cell, w) {
    const { R, L, C } = cell;
    if (!w)
      return [
        [1, 0],
        [R, 0],
        [0, 0],
      ];
    const z = [R, w * L],
      y = [0, w * C],
      a = -w * L * w * C,
      b = R * w * C;
    // a < 0, b > 0. This root avoids cancellation for small losses.
    const v = Math.sqrt(0.5 * (Math.hypot(a, b) - a)),
      u = b / (2 * v);
    const ch = Math.cosh(u),
      sh = Math.sinh(u),
      cs = Math.cos(v),
      sn = Math.sin(v);
    const d = [ch * cs, sh * sn],
      f = div([sh * cs, ch * sn], [u, v]);
    return [d, mul(z, f), mul(y, f)];
  }
  function loadAt({ r1, r2, compliance }, w) {
    return sum([r1, 0], div([r2, 0], [1, w * r2 * compliance]));
  }
  function mode(model, w, inlet) {
    const { cells, rows, total } = model,
      imp = new Array(total),
      gain = new Array(total);
    for (let i = rows.length - 1; i > 0; i--) {
      const {
        load,
        children: [a, b],
        first,
        end,
      } = rows[i];
      if (load) imp[end] = loadAt(load, w);
      else {
        const l = imp[rows[a].first],
          r = imp[rows[b].first];
        const z = div(mul(l, r), sum(l, r));
        imp[end] = model.legG && (i === 44 || i === 50) ? div(z, sum([1, 0], mul(z, [model.legG, 0]))) : z;
      }
      for (let j = end - 1; j >= first; j--) {
        const [D, B, C] = matrix(cells[j], w);
        const z = imp[j + 1];
        gain[j] = div([1, 0], sum(mul(C, z), D));
        imp[j] = mul(sum(mul(D, z), B), gain[j]);
      }
    }
    const p = new Array(total),
      q = new Array(total);
    for (let i = 1; i < rows.length; i++) {
      const { parent, first, end } = rows[i];
      q[first] = parent ? div(p[rows[parent].end], imp[first]) : inlet;
      for (let j = first; j <= end; j++) {
        p[j] = mul(q[j], imp[j]);
        if (j < end) q[j + 1] = mul(q[j], gain[j]);
      }
    }
    return { p, q };
  }
  // One lumped exercising muscle bed in parallel with each distal
  // external iliac bifurcation. Both legs have the same geometry here.
  // At unit DC inflow, symmetry leaves one unknown extra runoff per side.
  // The rest of the network is linear in this runoff. Interpolate the
  // runoff AND junction pressure, then compute their ratio (conductance).
  function legDC(model, g) {
    const state = mode({ ...model, legG: g }, 0, [1, 0]);
    const [l, r] = [44, 50].map((i) => model.rows[i].end);
    if (Math.abs(state.p[l][0] - state.p[r][0]) > 1e-10) throw Error('Asymmetric leg boundary');
    return { pressure: state.p[l][0], root: state.p[0][0], share: state.q[l][0] + state.q[r][0] };
  }
  let resting;
  function fixedShare() {
    return (resting ??= legDC(tree(), 0).share);
  }
  // If local recruitment alone undershoots the no-leg-work mean
  // pressure gradient, add just enough distal resistance to maintain
  // that gradient. For a unit root flow, adding the same pressure
  // increment upstream of each load preserves both flows and losses.
  const lowerLeg = new Set([47, 48, 49, 53, 54, 55]);
  function compensate(active, reference, restFraction) {
    if (!restFraction) return active;
    const state = mode(active, 0, [1, 0]);
    const lift = reference * restFraction - state.p[0][0];
    if (lift <= 0) return active;
    const rows = active.rows.map((r) => {
      if (!r?.load || lowerLeg.has(r.id)) return r;
      const z = r.load;
      const resistance = z.resistance + lift / state.q[r.end][0];
      const r1 = Math.min(z.impedance, resistance);
      return { ...r, load: { ...z, resistance, r1, r2: resistance - r1 } };
    });
    // Keep the original two distal leg trees. Their raised pressure
    // supplies some of the target flow. Re-solve the parallel bed.
    const j = rows[44].end,
      p = state.p[j][0],
      q = state.q[j][0];
    const legG = active.legG + q / (p + lift) - q / p;
    if (legG < -1e-10) throw Error('Infeasible perfusion target');
    return { ...active, rows, legG: Math.max(0, legG), lift };
  }
  function recruit(model, legShare = 0, restFraction = 0) {
    if (!Number.isFinite(legShare) || legShare < 0 || legShare > 1) throw RangeError('Leg share');
    if (!Number.isFinite(restFraction) || restFraction < 0 || restFraction > 1 || model.legG || model.lift)
      throw RangeError('Perfusion reference');
    if (legShare === 0) return model;
    const off = legDC(model, 0),
      testG = 4,
      on = legDC(model, testG);
    // Ratios outside the physical range would require negative resistance.
    if (legShare < off.share - 1e-12 || legShare > on.share) throw RangeError('Unsupported leg share');
    const t = Math.max(0, (legShare - off.share) / (on.share - off.share));
    const legG = (t * testG * on.pressure) / lerp(off.pressure, on.pressure, t);
    return compensate({ ...model, legG, legShare, restFraction }, off.root, restFraction);
  }
  // Fourier coefficients of the volume ejected in each bin. Integrating
  // the common measured-shape LV curve keeps DC equal to one stroke. End at
  // the first volume minimum to exclude the small dip during filling.
  let spectrum;
  function source() {
    if (spectrum) return spectrum;
    const count = 1024,
      peak = S.Ventricle.peak;
    const event = [];
    let prev = 0;
    for (let i = 0; i < count; i++) {
      const to = S.Ventricle.wave((peak * (i + 1)) / count);
      event.push([(peak * (i + 0.5)) / count, to - prev]);
      prev = to;
    }
    spectrum = [[1, 0]];
    for (let n = 1; n <= harmonics; n++) {
      let r = 0,
        s = 0;
      for (const [t, volume] of event) {
        const a = tau * n * t;
        r += Math.cos(a) * volume;
        s -= Math.sin(a) * volume;
      }
      const x = (Math.PI * n) / (harmonics + 1);
      const taper = (Math.sin(x) / x) ** 2;
      spectrum.push([r * taper, s * taper]);
    }
    return spectrum;
  }
  function response(model, hr, stroke, inlet = undefined) {
    // Numerical guard only. Simultaneous extremes in the editable
    // profile can exceed 500 mL. Preserve HR × SV and flag high output
    // in the viewer instead of silently changing the inlet volume.
    if (![hr, stroke].every((x) => Number.isFinite(x) && x > 0) || hr > 300 || stroke > 4000)
      throw RangeError('Arterial beat');
    const { rows, total } = model;
    const mean = (stroke * hr) / 60;
    const width = 2 * (harmonics + 1);
    const p = new Float64Array(total * width),
      q = new Float64Array(total * width);
    const frequencies = inlet === undefined ? source() : inlet;
    if (inlet !== undefined) {
      if (!Array.isArray(inlet) || inlet.length !== harmonics + 1 || inlet[0]?.[0] !== 1 || inlet[0]?.[1] !== 0)
        throw RangeError('Inlet must preserve stroke volume');
      for (const pair of inlet) {
        if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isFinite) ||
          !(Math.hypot(pair[0], pair[1]) <= 1 + 1e-10))
          throw RangeError('Inlet harmonic');
      }
    }
    for (let n = 0; n <= harmonics; n++) {
      const w = (n * tau * hr) / 60;
      const sol = mode(model, w, frequencies[n]);
      for (let j = 0; j < total; j++) {
        const i = j * width + 2 * n;
        p[i] = mean * sol.p[j][0];
        p[i + 1] = mean * sol.p[j][1];
        q[i] = mean * sol.q[j][0];
        q[i + 1] = mean * sol.q[j][1];
      }
    }
    const basis = new Float64Array(width);
    let last = -1;
    function phase(t) {
      if (!Number.isFinite(t)) throw RangeError('Pulse phase');
      t -= Math.floor(t);
      if (t === last) return;
      last = t;
      basis[0] = 1;
      for (let n = 1; n <= harmonics; n++) {
        basis[n * 2] = 2 * Math.cos(tau * n * t);
        basis[n * 2 + 1] = -2 * Math.sin(tau * n * t);
      }
    }
    function sample(j, t) {
      phase(t);
      let pressure = 0,
        flow = 0;
      const start = j * width;
      for (let k = 2; k < width; k++) {
        pressure += basis[k] * p[start + k];
        flow += basis[k] * q[start + k];
      }
      return { delta: pressure, flow: flow + q[start], mean: q[start] };
    }
    function at(id, u, t) {
      const row = rows[id];
      if (!row || !Number.isFinite(u) || u < 0 || u > 1) throw RangeError('Pulse site');
      const x = u * row.n,
        i = Math.min(row.n - 1, Math.floor(x)),
        v = x - i;
      const a = sample(row.first + i, t),
        b = sample(row.first + i + 1, t);
      return {
        ms: row.start + transit(row, u),
        delta: lerp(a.delta, b.delta, v),
        flow: lerp(a.flow, b.flow, v),
        mean: lerp(a.mean, b.mean, v),
      };
    }
    // Fill the complete tree in one pass for the surface material.
    function field(t, out) {
      phase(t);
      for (let j = 0; j < total; j++) {
        const i = j * width;
        let delta = 0;
        for (let k = 2; k < width; k++) delta += basis[k] * p[i + k];
        out[j] = delta;
      }
      return out;
    }
    return { model, hr, stroke, mean, width, p, q, field, sample, at };
  }
  // Independent model copy for a one-terminal perturbation. Preserve
  // characteristic impedance up to the new total resistance.
  function scaleLoad(model, id, ratio) {
    if (!(ratio > 0 && Number.isFinite(ratio)) || !model.rows[id]?.load)
      throw RangeError('Arterial terminal load');
    const rows = model.rows.slice();
    const v = rows[id],
      resistance = v.load.resistance * ratio;
    if (!Number.isFinite(resistance) || resistance <= 0) throw RangeError('Arterial resistance');
    const r1 = Math.min(v.load.impedance, resistance);
    rows[id] = { ...v, load: { ...v.load, resistance, r1, r2: resistance - r1 } };
    return { ...model, rows };
  }
  // Unit inflow. Pressure at the last station of each segment, in
  // mmHg per mL/s. Used to recover terminal resistance for fixed flows.
  function dc(model) {
    const { p, q } = mode(model, 0, [1, 0]);
    return {
      flow: model.rows.map((r) => (r ? q[r.first][0] : 0)),
      pressure: model.rows.map((r) => (r ? p[r.end][0] : 0)),
    };
  }
  function meanFractions(model) {
    const { q } = mode(model, 0, [1, 0]);
    return model.rows.map((r) => (r ? q[r.first][0] : 0));
  }
  let current;
  function solve(hr, stroke, speed = 1, legShare = 0, restFraction = 0) {
    if (
      current?.hr === hr &&
      current.stroke === stroke &&
      current.model.speed === speed &&
      current.model.legShare === legShare &&
      (current.model.restFraction ?? 0) === restFraction
    )
      return current;
    current = response(recruit(tree(speed), legShare, restFraction), hr, stroke);
    return current;
  }
  S.PulseWave = Object.freeze({
    harmonics,
    tree,
    transit,
    matrix,
    loadAt,
    response,
    solve,
    recruit,
    fixedShare,
    scaleLoad,
    dc,
    meanFractions,
  });
})(globalThis.HWMStudio);

/* A passive, one-breath volume tag on the central atlas tree. A common
 * segment is apportioned between its descendants, never replicated. The
 * arbitrary distal stores exchange no gas. See tools/evidence/AIR_TAG.md. */
(function (S) {
  'use strict';
  const defaults = Object.freeze({ start: 0, end: 100, fixed: 0, tail: false, pool: 2000, capacity: 100 });
  function options(input = {}) {
    const p = { ...defaults, ...input };
    const bounded = (k, a, b) => Number.isFinite(p[k]) && p[k] >= a && p[k] <= b;
    if (
      !bounded('start', 0, 100) ||
      !bounded('end', 0, 100) ||
      p.start >= p.end ||
      typeof p.tail !== 'boolean' ||
      !Number.isInteger(p.fixed) ||
      !bounded('fixed', 0, 5000) ||
      !bounded('pool', 0, 5000) ||
      !bounded('capacity', 50, 150)
    )
      throw RangeError('Invalid passive tag');
    return Object.freeze(p);
  }

  // The route clock is stored in litres of equivalent whole-tree displacement.
  // Convert to mL once. The optional capacity multiplier scales storage only.
  function network(tree) {
    if (tree.fine) throw RangeError('Central airways required');
    const through = tree.nodes.map(() => []);
    const routes = tree.paths.map(({ tip, ids }) => {
      const row = { id: tip.id, w: tip.weight, cost: 1000 * tip.cost, lobe: tip.lobe };
      for (const id of ids) through[id].push(row);
      return row;
    });
    let volume = 0;
    for (const { w, cost } of routes) volume += w * cost;
    return { tree, routes, through, volume };
  }
  let cached;
  function central(model) {
    // A fixed set of weights prevents an asynchronous graphics refinement
    // or device-specific quality choice from changing the simulated amounts.
    if (cached) return cached;
    // Direct Pages entry has only the parent triangles at first paint.
    const base = model || S.Lung.model(true, S.AtlasRenderer.pulmonaryStudy(true));
    return (cached = network(S.AirwayRoutes.prepare(base.setup('free'))));
  }
  function prepare(net, tidal, settings) {
    if (!Number.isFinite(tidal) || tidal <= 0) throw RangeError('Positive tidal volume required');
    const { tree, routes, through } = net;
    const o = options(settings),
      capacity = o.capacity / 100;
    // A fixed bolus refers to the same number of mL at both day cursors.
    // There is no carry-over. A short inspiration can only admit its own volume.
    const span = Math.min(tidal, o.fixed);
    const lo = o.fixed ? (o.tail ? tidal - span : 0) : (tidal * o.start) / 100;
    const hi = o.fixed ? (o.tail ? tidal : span) : (tidal * o.end) / 100;
    const start = o.fixed ? (100 * lo) / tidal : o.start;
    const end = o.fixed ? (100 * hi) / tidal : o.end;
    const dose = hi - lo;
    const integral = (x) => Math.max(0, Math.min(hi, x) - lo);
    const window = (x) => (x >= lo && x < hi ? 1 : 0);
    const reservoirs = new Float64Array(tree.nodes.length);
    for (const a of routes) {
      // First unlabeled air already in the airway enters the distal store.
      // The incoming labelled part arrives only after filling this path.
      reservoirs[a.id] = integral(tidal - capacity * a.cost) / (o.pool + tidal);
    }
    function at(v, rising, flow = 0) {
      if (!Number.isFinite(v) || v < 0 || v > tidal + 1e-8 || !Number.isFinite(flow))
        throw RangeError('Invalid breath');
      const put = rising ? integral(v) : dose;
      const e = rising ? 0 : tidal - v;
      const byLobe = [0, 0, 0, 0, 0].map(() => ({ central: 0, distal: 0, out: 0 }));
      let tubes = 0,
        distal = 0,
        out = 0;
      for (const a of routes) {
        const c = capacity * a.cost;
        const f = reservoirs[a.id];
        // At the turn, the store is well mixed. Its concentration then
        // stays constant while the displaced volume falls from VT to zero.
        const amount = rising ? integral(v - c) : f * (o.pool + v);
        const line = rising
          ? put - amount
          : Math.max(0, integral(v) - integral(tidal - c)) + f * Math.min(c, e);
        const returned = rising ? 0 : dose - integral(tidal - Math.min(c, e)) + Math.max(0, e - c) * f;
        const l = byLobe[a.lobe];
        l.central += a.w * line;
        l.distal += a.w * amount;
        l.out += a.w * returned;
        tubes += a.w * line;
        distal += a.w * amount;
        out += a.w * returned;
      }
      // x is the unscaled tree coordinate in equivalent mL. The residual
      // tube contents reverse first, followed by store gas on the return.
      function fraction(id, cost, x) {
        return !rising && e >= (cost - x) * capacity ? reservoirs[id] : window(v - x * capacity);
      }
      function section(id, t = 1) {
        const node = tree.nodes[id];
        if (!node || !Number.isFinite(t) || t < 0 || t > 1) throw RangeError('Airway station');
        const prev = tree.nodes[node.up];
        const y = prev ? S.AirwayRoutes.fill(prev.r, node.r, t) : 1;
        const x = 1000 * (prev ? prev.cost + y * (node.cost - prev.cost) : 0);
        let sum = 0;
        for (const a of through[id]) sum += a.w * fraction(a.id, a.cost, x);
        return Math.min(1, Math.max(0, sum / node.weight));
      }
      // Dots sample tagged parcels for display. Numbers are evaluated
      // analytically above, independent of how many dots are actually seen.
      const transport = {
        tree,
        section,
        progress: -v / (1000 * capacity),
        speed: -flow / capacity,
        tagged(tip, x, i) {
          const f = fraction(tip.id, 1000 * tip.cost, 1000 * x);
          // Use a separate sequence from route choice, radial offset and
          // azimuth, otherwise fully mixed label appears in a narrow sector.
          const p = (i + 0.5) * (Math.sqrt(3) - 1);
          return p - Math.floor(p) < f;
        },
      };
      return {
        put,
        central: tubes,
        distal,
        out,
        byLobe,
        residual: put - tubes - distal - out,
        inlet: section(0),
        section,
        transport,
      };
    }
    return {
      options: o,
      tidal,
      start,
      end,
      clipped: o.fixed > tidal,
      dose,
      capacity: capacity * net.volume,
      at,
    };
  }
  S.AirwayTag = Object.freeze({ central, network, defaults, options, prepare });
})(globalThis.HWMStudio);

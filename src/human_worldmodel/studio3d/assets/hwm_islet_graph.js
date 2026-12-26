/* Metric on the explicit annotation graph. The order in an XML edge
 * does not imply a direction of flow. A -1 end is private to that edge. */
(function (S) {
  'use strict';
  const T = S.IsletTrace,
    D = S.IsletGraphData;
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  let memo;
  function graph() {
    if (memo) return memo;
    const nodes = new Map(),
      edges = [],
      lookup = new Map(),
      degrees = new Map(),
      groups = [];
    let path = 0;
    D.groups.forEach((group, i) => {
      let count = 0,
        total = 0;
      for (const [id, s, t] of group) {
        const line = T.paths()[path++];
        if (!line.length) continue;
        const key = (n, k) => (n < 0 ? 'end:' + path + ':' + k : i + 1 + ':' + n);
        const start = key(s, 0),
          end = key(t, 1);
        const edge = { path, line, group: i + 1, id, start, end, length: line.length };
        function link(from, to, begin, finish) {
          if (!nodes.has(from)) nodes.set(from, []);
          nodes.get(from).push({ edge, to, begin, finish });
          degrees.set(from, nodes.get(from).length);
        }
        link(start, end, 0, line.length);
        link(end, start, line.length, 0);
        edges.push(edge);
        lookup.set(path, edge);
        count++;
        total += line.length;
      }
      groups.push({ group: i + 1, count, total });
    });
    if (path !== T.paths().length) throw new RangeError('Annotation count mismatch');
    memo = { nodes, edges, lookup, degrees, groups };
    return memo;
  }
  function pin(path, percent) {
    const edge = graph().lookup.get(path);
    if (!edge || !Number.isFinite(percent) || percent < 0 || percent > 100)
      throw new RangeError('Invalid trace position');
    const d = edge.length * (percent / 100);
    return { edge, d, percent, point: T.frame(edge.line, d) };
  }
  function search(a) {
    const g = graph(),
      best = new Map(),
      frontier = new Set();
    function offer(to, cost, edge, begin, finish, prev) {
      if (best.has(to) && best.get(to).cost <= cost) return;
      best.set(to, { cost, edge, begin, finish, prev });
      frontier.add(to);
    }
    offer(a.edge.start, a.d, a.edge, a.d, 0, null);
    offer(a.edge.end, a.edge.length - a.d, a.edge, a.d, a.edge.length, null);
    while (frontier.size) {
      let current,
        cost = Infinity;
      for (const q of frontier)
        if (best.get(q).cost < cost) {
          current = q;
          cost = best.get(q).cost;
        }
      frontier.delete(current);
      for (const l of g.nodes.get(current))
        offer(l.to, cost + l.edge.length, l.edge, l.begin, l.finish, best.get(current));
    }
    return best;
  }
  function shortest(a, b) {
    if (a.edge.group !== b.edge.group) return null;
    const best = search(a);
    let cost = Infinity,
      tail = null;
    function accept(q, inc, begin) {
      const prev = best.get(q);
      if (!prev || prev.cost + inc >= cost) return;
      cost = prev.cost + inc;
      tail = { edge: b.edge, begin, finish: b.d, prev };
    }
    if (a.edge === b.edge) {
      cost = Math.abs(b.d - a.d);
      tail = { edge: b.edge, begin: a.d, finish: b.d, prev: null };
    }
    accept(b.edge.start, b.d, 0);
    accept(b.edge.end, b.edge.length - b.d, b.edge.length);
    if (!tail) return null;
    const list = [];
    for (let p = tail; p; p = p.prev)
      if (p.begin !== p.finish) list.push({ edge: p.edge, begin: p.begin, finish: p.finish });
    return list.reverse();
  }
  function section(edge, d) {
    const f = T.frame(edge.line, d);
    return { d, xyz: f.center, diameter: f.diameter };
  }
  function vertices(leg) {
    const { edge, begin, finish } = leg;
    const points = [section(edge, begin)];
    for (const part of edge.line.parts) {
      if (part.start > Math.min(begin, finish) && part.start < Math.max(begin, finish)) {
        points.push({ d: part.start, xyz: part.a.slice(0, 3), diameter: part.a[3] });
      }
    }
    if (begin > finish) points.splice(1, points.length - 1, ...points.slice(1).reverse());
    points.push(section(edge, finish));
    return points;
  }
  function route(a, b) {
    // Canonical endpoint order fixes tie-breaking when swapping A and B.
    const swapped = a.edge.path > b.edge.path || (a.edge === b.edge && a.d > b.d);
    const raw = swapped ? shortest(b, a) : shortest(a, b);
    if (!raw) return null;
    const legs = swapped
      ? raw.reverse().map(({ edge, begin, finish }) => ({ edge, begin: finish, finish: begin }))
      : raw;
    let length = 0,
      gap = 0,
      previous = a.point.center;
    const gaps = [],
      steps = [];
    function join(at) {
      const delta = dist(previous, at);
      if (delta > 1e-8) {
        gaps.push({ d: length, from: previous, to: at, size: delta });
        gap += delta;
      }
    }
    for (const leg of legs) {
      leg.at = length;
      leg.size = Math.abs(leg.begin - leg.finish);
      leg.points = vertices(leg);
      const start = leg.points[0].xyz;
      join(start);
      leg.gap = dist(previous, start) > 1e-8 ? dist(previous, start) : 0;
      for (const p of leg.points)
        steps.push({ ...p, at: length + Math.abs(p.d - leg.begin), path: leg.edge.path });
      length += leg.size;
      previous = leg.points.at(-1).xyz;
    }
    join(b.point.center);
    return { a, b, legs, length, steps, chord: dist(a.point.center, b.point.center), gap, gaps };
  }
  function locate(trip, at) {
    if (!trip || !Number.isFinite(at)) throw new RangeError('Invalid route');
    const distance = Math.min(trip.length, Math.max(0, at));
    if (!distance || distance === trip.length) {
      const pin = distance ? trip.b : trip.a;
      return { point: pin.point, index: distance ? trip.legs.length - 1 : 0, at: distance, edge: pin.edge };
    }
    let i = 0;
    while (i + 1 < trip.legs.length && trip.legs[i + 1].at <= distance) i++;
    const leg = trip.legs[i],
      edge = leg.edge;
    const d = leg.begin + Math.sign(leg.finish - leg.begin) * (distance - leg.at);
    return { point: T.frame(edge.line, d), at: distance, edge, index: i };
  }
  function csv(a, b, trip, at = 0) {
    const rows = [
      [
        'source_doi',
        'connected',
        'role',
        'xml_group',
        'trace',
        'xml_edge',
        'leg',
        'trace_um',
        'route_um',
        'gap_before_um',
        'x_um',
        'y_um',
        'z_um',
        'diameter_um',
        'route_traced_um',
        'route_gap_um',
        'straight_um',
        'from_node',
        'to_node',
      ],
    ];
    const chord = dist(a.point.center, b.point.center);
    const fmt = (x) => (x == null ? '' : x.toFixed(6));
    function append(role, edge, i, d, xyz, diameter, routeAt, gap, beg = '', end = '') {
      rows.push([
        D.doi,
        Number(!!trip),
        role,
        edge.group,
        edge.path,
        edge.id,
        i,
        fmt(d),
        fmt(routeAt),
        fmt(gap),
        ...xyz.map(fmt),
        fmt(diameter),
        fmt(trip?.length),
        fmt(trip?.gap),
        fmt(chord),
        beg,
        end,
      ]);
    }
    append('A', a.edge, '', a.d, a.point.center, a.point.diameter, trip ? 0 : null, null);
    if (trip) {
      const hit = locate(trip, at);
      append('cursor', hit.edge, '', hit.point.d, hit.point.center, hit.point.diameter, hit.at, null);
      for (const [index, leg] of trip.legs.entries()) {
        const { edge, begin, finish } = leg;
        for (const [k, v] of leg.points.entries()) {
          const node = (d) => {
            const value = d === 0 ? edge.start : d === edge.length ? edge.end : 'inside';
            // Keep named group:id tokens out of spreadsheet clock parsing.
            return /^\d/.test(value) ? 'node:' + value : value;
          };
          append(
            'traced',
            edge,
            index + 1,
            v.d,
            v.xyz,
            v.diameter,
            leg.at + Math.abs(v.d - leg.begin),
            k ? 0 : leg.gap,
            node(begin),
            node(finish),
          );
        }
      }
    }
    const previous = trip?.steps.at(-1)?.xyz ?? a.point.center;
    append(
      'B',
      b.edge,
      '',
      b.d,
      b.point.center,
      b.point.diameter,
      trip?.length,
      trip ? (dist(previous, b.point.center) > 1e-8 ? dist(previous, b.point.center) : 0) : null,
    );
    return rows.map((row) => row.join(',')).join('\r\n') + '\r\n';
  }
  S.IsletGraph = Object.freeze({ graph, pin, search, route, locate, dist, csv });
})(globalThis.HWMStudio);

/* Coordinates in metres. x is east, z is south. The renderer, inset plan,
 * automatic paths and keyboard collision all use this apartment. */
(function (root) {
  'use strict';
  const S = (root.HWMStudio ||= {});
  const extent = [-4.8, -3.75, 5, 3.75],
    spawn = [-0.66, 1.82],
    radius = 0.215;
  // The finished floor is above the wood on the living-room rug and the
  // bathroom tiles. Reuse the same boxes for drawing, walking and sound.
  const toiletSeat = Object.freeze({ x: 3.14, y: 0.434, z: 3.306, rx: 0.184, rz: 0.258, tube: 0.034 });
  const sofaPad = { center: 1.232, level: 0.443, width: 0.755, height: 0.168, depth: 0.628, roll: 0.018 };
  const coverings = [
    { x: -0.012, z: -1.814, width: 2.18, depth: 2.88, height: 0.028, material: 'rug' },
    { x: 3.48, z: 2.29, width: 3.04, depth: 2.92, height: 0.016, material: 'tile' },
    // The raised sill, slim track and fixed foot of the sliding frame.
    { x: -0.96, z: -3.783, width: 1.04, depth: 0.15, height: 0.156, material: 'metal' },
    { x: -0.96, z: -3.791, width: 1.04, depth: 0.251, height: 0.097, material: 'oak' },
  ];
  function covering(x, z) {
    return coverings.find((t) => Math.abs(x - t.x) <= t.width / 2 && Math.abs(z - t.z) <= t.depth / 2);
  }
  const walls = [
    [1.84, -3.75, 1.96, -0.31],
    [1.84, 0.71, 1.96, 1.97],
    [1.84, 2.99, 1.96, 3.75],
    [1.96, 0.71, 5, 0.83],
  ];
  // Freestanding cleaner below the existing wall dial. Its terminal faces
  // east. Use the same dimensions for walking, pointer rays and the lens.
  const cleaner = Object.freeze({
    x: -4.494,
    z: -0.86,
    r: 0.197,
    h: 0.775,
    face: 0.209,
    level: 0.602,
    width: 0.198,
    height: 0.099,
    start: (Math.PI * 11) / 18,
    span: (Math.PI * 16) / 9,
  });
  const cleanerBox = [
    cleaner.x - cleaner.r,
    cleaner.z - cleaner.r,
    cleaner.x + cleaner.face,
    cleaner.z + cleaner.r,
  ];
  const furniture = {
    purifier: cleanerBox,
    sofa: [0.89, -3, 1.79, -0.64],
    island: [-0.42, -2.28, 0.28, -1.2],
    table: [-3.09, -2.18, -1.93, -0.48],
    westChair: [-3.46, -1.65, -3.08, -1.07],
    eastChair: [-1.93, -1.65, -1.56, -1.07],
    northChair: [-2.79, -2.55, -2.23, -2.17],
    southChair: [-2.79, -0.49, -2.23, -0.1],
    palm: [-4.65, -3.62, -4.03, -3.02],
    lamp: [1.25, -3.6, 1.6, -3.25],
    stove: [-4.8, -0.36, -4.15, 3.75],
    counter: [-4.15, 3.12, -1.52, 3.75],
    fridge: [-1.51, 2.94, -0.64, 3.75],
    bike: [0.05, 2.36, 0.76, 3.61],
    hall: [1.49, 0.83, 1.84, 1.68],
    bed: [2.64, -3.68, 4.32, -1.48],
    night: [2.1, -3.61, 2.58, -3.12],
    work: [4.4, -0.82, 5, 0.45],
    stool: [4.07, -0.61, 4.4, -0.08],
    toilet: [2.88, 3.02, 3.39, 3.75],
    basin: [4.46, 2.24, 5, 3.65],
    shower: [3.87, 0.83, 5, 2.1],
  };
  // Two controller surfaces on the west wall. Centre, width and height in
  // metres. Both share the current room values and the Settings action.
  const cooling = {
    unit: { z: -1.58, y: 2.28, w: 1.19, h: 0.398, d: 0.261 },
    dial: { z: -0.714, y: 1.395, w: 0.314, h: 0.203, d: 0.044 },
  };
  // Inner track of the sliding panel in front of the fixed glazing.
  // Opening is expressed as a percentage of the 1.04 m clear travel.
  const sash = Object.freeze({
    origin: -1.48,
    end: 0.035,
    travel: 1.04,
    track: -3.698,
    y: 1.238,
    pull: 0.117,
  });
  // Wall axis, position along the axis, and rectangles (across, height).
  // The window above the sink faces west. The other two face north.
  const glazing = [
    {
      axis: 2,
      at: -3.791,
      panes: [
        [-4.51, 0.082, 1.55, 2.45],
        [2.36, 1.18, 4.67, 2.45],
      ],
    },
    { axis: 0, at: -4.84, panes: [[-0.12, 1.09, 1.17, 2.01]] },
  ];
  const dividers = Object.freeze({ kitchen: -1.5, east: 1.9, bath: 0.77 });
  const hob = Object.freeze({ x: -3.166, y: 0.965, z: 3.267, r: 0.084, lip: 0.102 });
  const stations = {
    // standing position, point of interest, names and admissible actions
    window: [[-0.965, -2.876], [-0.965, sash.y, sash.track], ['거실 창', 'Window'], []],
    sofa: [[0.622, -1.82], [1.34, 0.68, -1.82], ['소파', 'Sofa'], ['rest']],
    table: [[-1.6, -0.56], [-2.27, 0.87, -1.06], ['식탁', 'Table'], ['meal']],
    sink: [
      [-3.59, 0.37],
      [-4.43, 1, 0.37],
      ['싱크대', 'Sink'],
      ['water', 'dishes'],
    ],
    coffee: [[-3.6, 1.82], [-4.49, 1.09, 1.85], ['커피 머신', 'Coffee'], ['coffee']],
    fridge: [
      [-1.08, 2.39],
      [-1.08, 1.26, 2.93],
      ['냉장고', 'Fridge'],
      ['meal', 'water'],
    ],
    bike: [[-0.28, 2.32], [0.41, 1, 2.87], ['실내 자전거', 'Bike'], ['ergometer']],
    bed: [
      [3.38, -1],
      [3.48, 0.54, -2.15],
      ['침대', 'Bed'],
      ['rest', 'asleep'],
    ],
    desk: [
      [3.73, -0.29],
      [4.71, 1.23, -0.32],
      ['책상', 'Desk'],
      ['rest', 'stress'],
    ],
    basin: [[4.17, 2.952], [4.689, 1.074, 2.952], ['세면대', 'Basin'], ['wash']],
    toilet: [[3.14, 2.55], [3.14, 0.46, 3.36], ['화장실', 'Toilet'], ['void']],
    hob: [[-3.166, 2.663], [-3.166, 1.068, 3.267], ['인덕션', 'Hob'], ['cook']],
  };
  function room([x, z]) {
    if (x > dividers.east) return z > dividers.bath ? 'bath' : 'bedroom';
    return x < dividers.kitchen ? 'kitchen' : 'living';
  }
  const blocks = [...walls, ...Object.values(furniture)];
  const dist = ([x, z], [u, v]) => Math.hypot(x - u, z - v);
  const clamp = (v, l, h) => Math.max(l, Math.min(h, v));
  // The only connection to the exterior is the sliding living sash.
  // Reserve shoulder and frame clearance in the passage, including the
  // handle side. The outdoor lane stays in front of the planter row.
  const planterX = Object.freeze([-4.16, -3.23, 0.96, 3.67]);
  const balcony = Object.freeze({
    min: 65,
    edge: -5.45,
    rail: -5.29,
    wall: -3.935,
    threshold: -3.87,
    lane: -4.35,
    gateX: sash.origin + 0.34,
    stepZ: -3.39,
    planters: planterX,
    stand: Object.freeze([-0.96, -4.79]),
    look: Object.freeze([-0.85, 1.25, -6.64]),
    boxes: Object.freeze(planterX.map((x) => Object.freeze([x - 0.412, -5.21, x + 0.412, -4.757]))),
  });
  const passage = (p) => p[1] < extent[1] + radius;
  const outside = (p) => p[1] < balcony.threshold;
  const doorFraction = (p, q) => (balcony.threshold - p[1]) / (q[1] - p[1]);
  // Half-open distance intervals measured along the actual polyline.
  // A step that straddles the door can inhale on both sides.
  function outdoorSegment(out, p, q, at, length) {
    const a = outside(p),
      b = outside(q);
    if (!length || (!a && !b)) return;
    const cut = a === b ? at : at + length * doorFraction(p, q);
    const from = a ? at : cut,
      to = b ? at + length : cut;
    if (to <= from) return;
    if (out.length && out.at(-1) === from) out[out.length - 1] = to;
    else out.push(from, to);
  }
  function walkLine(p, points) {
    const outdoor = [];
    let metres = 0;
    for (const q of points) {
      const d = dist(p, q);
      outdoorSegment(outdoor, p, q, metres, d);
      metres += d;
      p = q;
    }
    return { metres, ...(outdoor.length ? { outdoor } : {}) };
  }
  // Keep the room-only footprint in charts and the air-field editor.
  const showDeck = (scene) =>
    scene.mapFrame ? !!scene.mapDeck : scene.opening >= balcony.min || (scene.p && passage(scene.p));
  // Shoes and the leaning lens can get closer than the shoulder.
  const jamb = (r) => r + (r >= radius ? 0.106 : 0.075);
  function atDoor([x, z], r, opening) {
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(z) ||
      z >= extent[1] + r ||
      z < balcony.rail + r ||
      opening < balcony.min ||
      opening > 100 ||
      !Number.isFinite(opening)
    )
      return false;
    if (z <= balcony.wall - r) {
      if (x < extent[0] + r || x > extent[2] - r) return false;
      return !touches(x, z, r, balcony.boxes);
    }
    const edge = jamb(r);
    return x >= sash.origin + edge && x <= sash.origin + (sash.travel * opening) / 100 - edge;
  }
  // A straight key press from the pull should clear even a narrow gap.
  // Steer within the requested step length. Do not pull the walker
  // through a closed sash or change a deliberate sideways step.
  function approachDoor([x, z], dx, dz, opening) {
    const distance = Math.hypot(dx, dz);
    if (opening < balcony.min || !distance || Math.abs(dx) > 0.55 * Math.abs(dz)) return [dx, dz];
    const inner = extent[1] + radius,
      outer = balcony.wall - radius;
    const left = dz < 0 ? z - inner : outer - z;
    if (left > 0.52 || (dz < 0 ? z < outer : z > inner)) return [dx, dz];
    const edge = jamb(radius) + 0.009;
    const low = sash.origin + edge,
      high = sash.origin + (sash.travel * opening) / 100 - edge;
    if (x < low - 0.216 || x > high + 0.216) return [dx, dz];
    const next = clamp(x + dx, low, high);
    if (next === x + dx) return [dx, dz];
    const aim = clamp(x + dx * Math.max(1, left / Math.abs(dz)), low, high) - x;
    const t = distance / Math.max(distance, Math.hypot(aim, Math.max(0, left)));
    const step = aim * t;
    return [step, Math.sign(dz) * Math.sqrt(Math.max(0, distance ** 2 - step ** 2))];
  }
  function touches(x, z, r, obstacles) {
    return obstacles.some(([a, b, c, d]) => (x - clamp(x, a, c)) ** 2 + (z - clamp(z, b, d)) ** 2 < r * r);
  }
  function free(p, r = radius, opening = 0) {
    return fits(p, r, blocks) || atDoor(p, r, opening);
  }
  // A canonical day can predate the appliance. Preserve every formerly
  // valid pose except a direct overlap, in which case step just east of it.
  // Never rescue a pose inside an old obstacle or outside the apartment.
  function fromArchive(p, opening = 0) {
    if (free(p, radius, opening)) return p;
    if (
      !fits(
        p,
        radius,
        blocks.filter((b) => b !== cleanerBox),
      )
    )
      return null;
    const moved = [cleanerBox[2] + radius + 0.002, p[1]];
    return free(moved) ? moved : null;
  }
  function fits([x, z], r, obstacles) {
    const [x0, z0, x1, z1] = extent;
    return x >= x0 + r && x <= x1 - r && z >= z0 + r && z <= z1 - r && !touches(x, z, r, obstacles);
  }
  // Segment versus expanded rectangles. Conservative at furniture corners.
  function clear(a, b, r = radius) {
    if (!free(a, r) || !free(b, r)) return false;
    return !blocks.some((box) => {
      let lo = 0,
        hi = 1;
      for (let i = 0; i < 2; i++) {
        const min = box[i] - r,
          max = box[i + 2] + r,
          d = b[i] - a[i];
        if (Math.abs(d) < 1e-9) {
          if (a[i] <= min || a[i] >= max) return false;
          continue;
        }
        const l = (min - a[i]) / d,
          h = (max - a[i]) / d;
        lo = Math.max(lo, Math.min(l, h));
        hi = Math.min(hi, Math.max(l, h));
        if (lo >= hi) return false;
      }
      return true;
    });
  }
  // A free step can lead the controller by more than its collision
  // radius. Cover the swinging shoe with seven overlapping discs along
  // the outsole. Retreat towards a stance inside the player disc,
  // leaving the actual travelled metres and the route planner alone.
  function fitShoe({ p, heading, opening }, x, z, turn, side) {
    const c = Math.cos(heading),
      s = Math.sin(heading);
    const dx = Math.sin(heading - turn),
      dz = -Math.cos(heading - turn);
    function fits(a, b) {
      const u = p[0] + a * c - b * s,
        v = p[1] + a * s + b * c;
      for (let j = 6; j >= 0; j--) {
        const q = 0.034 * j - 0.05;
        if (!free([u + q * dx, v + q * dz], 0.077, opening)) return false;
      }
      return true;
    }
    if (fits(x, z)) return [x, z];
    // With ±.055 rad toe-out, both ends of this compact stance plus
    // their radii fit inside .215 m at every yaw.
    const ax = side * 0.081,
      az = 0.06;
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 10; i++) {
      const a = (lo + hi) / 2;
      if (fits(ax + (x - ax) * a, az + (z - az) * a)) lo = a;
      else hi = a;
    }
    return [ax + (x - ax) * lo, az + (z - az) * lo];
  }
  // Sweep short pieces for framerate-independent input, sliding along walls.
  function move(at, dx, dz, opening = 0) {
    let [x, z] = at;
    const n = Math.ceil(Math.hypot(dx, dz) / 0.035);
    for (let j = 0; j < n; j++) {
      const u = x + dx / n,
        v = z + dz / n;
      if (free([u, v], radius, opening)) {
        x = u;
        z = v;
      } else if (free([u, z], radius, opening)) x = u;
      else if (free([x, v], radius, opening)) z = v;
    }
    return [x, z];
  }
  // The deck has a standing place but no indoor marker or appliance.
  // All clients that can receive either kind of destination share it.
  const deck = Object.freeze([balcony.stand, balcony.look, ['발코니', 'Balcony'], ['rest']]);
  function station(id) {
    if (id === 'balcony') return deck;
    return Object.hasOwn(stations, id) ? stations[id] : undefined;
  }
  function reachable(at, id, opening = 0) {
    if (id === 'balcony') return outside(at) && free(at, radius, opening);
    const s = station(id);
    if (!s || !free(at)) return false;
    const within = (stand, [x, , z]) =>
      dist(at, stand) <= 1.01 && dist(at, [x, z]) < 1.52 && clear(at, stand, 0.033);
    // Preserve files saved from the old stop at the armrest. New sofa
    // visits walk to the middle cushion before turning around.
    return within(s[0], s[1]) || (id === 'sofa' && within([0.57, -0.92], [1.34, 0.68, -1.45]));
  }
  function nearest(at, yaw = undefined) {
    return (
      Object.keys(stations)
        .filter((id) => {
          if (!reachable(at, id)) return false;
          if (yaw === undefined) return true;
          const [x, , z] = stations[id][1];
          return (x - at[0]) * Math.sin(yaw) - (z - at[1]) * Math.cos(yaw) > 0;
        })
        .sort((a, b) => dist(at, stations[a][0]) - dist(at, stations[b][0]))[0] || null
    );
  }
  // A small shared grid is built only after a destination is selected. The
  // final polyline is string-pulled so the avatar need not follow tile edges.
  let graph;
  function grid() {
    if (graph) return graph;
    const stride = 101,
      n = stride * 78,
      pts = Array(n),
      edges = Array(n);
    for (let i = 0; i < n; i++) {
      const p = [((i % stride) - 48) * 0.1, (Math.floor(i / stride) - 38) * 0.1];
      if (free(p, radius + 0.003)) pts[i] = p;
    }
    pts.forEach((p, i) => {
      edges[i] = [];
      for (const d of [1, -1, stride, -stride, stride + 1, stride - 1, -stride + 1, -stride - 1]) {
        const q = pts[i + d];
        if (q && free([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2])) edges[i].push(i + d);
      }
    });
    graph = { pts, edges };
    return graph;
  }
  function local(p, q) {
    // Endpoints can sit exactly along a rounded cushion, inside the
    // conservative rectangle used for shortcuts.
    const n = Math.ceil(dist(p, q) / 0.014);
    for (let i = 0; i <= n; i++) {
      const t = n ? i / n : 0;
      if (!free([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])])) return false;
    }
    return true;
  }
  function insideRoute(from, to) {
    if (!free(from) || !free(to)) return null;
    if (clear(from, to)) return [to];
    const { pts, edges } = grid(),
      start = pts.reduce(
        (best, p, i) => {
          const d = dist(from, p);
          return d < best.d && d < 0.26 && local(from, p) ? { i, d } : best;
        },
        { i: -1, d: Infinity },
      ).i;
    if (start < 0) return null;
    const queue = [start],
      previous = new Int32Array(pts.length).fill(-1);
    previous[start] = start;
    for (let j = 0; j < queue.length; j++) {
      let n = queue[j];
      if (dist(pts[n], to) < 0.19 && local(pts[n], to)) {
        const path = [to];
        while (n !== start) {
          path.push(pts[n]);
          n = previous[n];
        }
        path.push(pts[start]);
        const steps = [];
        let p = from;
        for (let k = path.length - 1; k >= 0; ) {
          let h = k;
          while (h > 0 && clear(p, path[h - 1])) h--;
          p = path[h];
          steps.push(p);
          k = h - 1;
        }
        return steps;
      }
      for (const v of edges[n])
        if (previous[v] < 0) {
          previous[v] = n;
          queue.push(v);
        }
    }
    return null;
  }
  // Distances in the destination sheet come from the same collision
  // planner as the walk itself. These points also draw the hover preview.
  // When returning from the terrace the whole-body planner and the
  // live controller must debit the same path. The centreline fits every
  // traversable opening. A partial crossing can also reverse on the spot.
  function route(from, to, opening = passage(from) ? 100 : 0) {
    const out = passage(from),
      dest = passage(to);
    if (!out && !dest) return insideRoute(from, to);
    if (!free(from, radius, opening) || !free(to, radius, opening)) return null;
    const { gateX: x, stepZ, lane, wall } = balcony;
    const sill = [x, stepZ],
      entry = [x, lane];
    const deck = (p) => p[1] <= wall - radius;
    function access(p) {
      if (deck(p)) return [[p[0], lane], entry];
      return [[x, p[1]], entry];
    }
    let steps;
    if (out && dest) {
      if (deck(from) && deck(to)) {
        steps =
          from[0] === to[0] || (from[1] >= lane && to[1] >= lane)
            ? [to]
            : [[from[0], lane], [to[0], lane], to];
      } else if (!deck(from) && !deck(to)) steps = [to];
      else steps = [...access(from), ...access(to).reverse(), to];
    } else if (out) {
      const tail = insideRoute(sill, to);
      if (!tail) return null;
      steps = deck(from) ? [...access(from), sill, ...tail] : [[x, from[1]], sill, ...tail];
    } else {
      const start = insideRoute(from, sill);
      if (!start) return null;
      steps = deck(to) ? [...start, ...access(to).reverse(), to] : [...start, [x, to[1]], to];
    }
    const path = [];
    for (const q of steps) if (dist(q, path.at(-1) ?? from) > 1e-8) path.push(q);
    return path.length ? path : [to];
  }
  const waypointLimit = 8;
  // Keep the centres of successive pins separate enough for a turning
  // stride, including the join between the end and start of a circuit.
  function waypoints(points, opening) {
    if (!Array.isArray(points) || points.length < 2 || points.length > waypointLimit)
      throw new RangeError('courseCount');
    for (const p of points) {
      if (!Array.isArray(p) || p.length !== 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))
        throw new RangeError('courseFloor');
      if (passage(p) && opening < balcony.min) throw new RangeError('balconyNarrow');
      if (!free(p, radius, opening)) throw new RangeError('courseFloor');
    }
    for (let i = 0; i < points.length; i++) {
      if (dist(points[i], points[(i + 1) % points.length]) < 0.65) throw new RangeError('courseNear');
    }
    return points;
  }
  // Build an ordered walk of the requested length, starting at the
  // current footprint. Prefer long, clear stretches and a new turning
  // point. A waypoint is only a turn, never a visit to an appliance.
  function stroll(from, area, metres, opening = 100, points = null) {
    if (
      !['home', 'deck', 'both', 'custom'].includes(area) ||
      !(metres > 0 && metres <= S.Dynamics.maxDuration('walk') * S.HomeDay.strideMinute)
    )
      throw new RangeError('distance');
    if ((area === 'deck' || area === 'both') && opening < balcony.min) throw new RangeError('balconyNarrow');
    const circuit = area === 'custom' ? waypoints(points, opening) : null;
    const inside = [
      stations.window[0],
      stations.sink[0],
      stations.fridge[0],
      stations.bed[0],
      stations.coffee[0],
      [0.72, 1.67],
      [-3.73, -2.28],
      [-0.79, -0.46],
    ];
    const deck = [
      [extent[0] + 0.56, balcony.lane],
      [extent[2] - 0.61, balcony.lane],
    ];
    const paths = [],
      legs = [],
      outdoor = [];
    const used = new Map(),
      cache = new Map();
    let p = from,
      left = metres,
      index = 0;
    if (circuit && dist(p, circuit[0]) < 1e-6) index++;
    while (left > 1e-9) {
      const out = area === 'deck' || (area === 'both' && !outside(p));
      const pool = out ? deck : inside;
      const score = (q) =>
        dist(p, q) + 1.52 * Math.min(pool.length + 2, index - (used.get(q) ?? -pool.length - 2));
      const order = circuit
        ? [circuit[index % circuit.length]]
        : pool.filter((q) => dist(p, q) > 1 && free(q, 0.32, opening)).sort((a, b) => score(b) - score(a));
      let path = null,
        target;
      for (const q of order) {
        const key = [...p, ...q].join();
        if (!cache.has(key)) cache.set(key, route(p, q, opening));
        path = cache.get(key);
        if (path) {
          target = q;
          break;
        }
      }
      if (!path) throw new RangeError('distance');
      used.set(target, index++);
      // Clip by arclength, including a partial last chord. A route can
      // finish anywhere on traversable flooring, even in the doorway.
      const line = [];
      for (const q of path) {
        const start = line.at(-1) ?? p,
          span = dist(start, q);
        if (span <= 1e-8) continue;
        if (span >= left) {
          const f = left / span;
          line.push(start.map((v, i) => v + (q[i] - v) * f));
          left = 0;
          break;
        }
        line.push(q);
        left -= span;
        if (left < 1e-9) break;
      }
      const step = walkLine(p, line);
      if (!step.metres) throw new RangeError('distance');
      if (step.outdoor) outdoor[legs.length] = step.outdoor;
      legs.push(step.metres);
      paths.push(line);
      p = line.at(-1);
    }
    return { paths, legs, position: p, ...(outdoor.length ? { outdoor } : {}) };
  }
  // Index the accepted route once. Gameplay advances it by metres, so
  // a frame that crosses a bend or a doorway must keep the intermediate
  // corners. Connecting sampled player positions would cut through walls.
  function walkTrace(start, paths) {
    const line = [];
    let total = 0,
      out = 0,
      p = start;
    function segment(q, onDeck) {
      const length = dist(p, q);
      if (length > 1e-10) {
        line.push({ p, q, from: total, to: total + length, deck: onDeck, out });
        total += length;
        if (onDeck) out += length;
      }
      p = q;
    }
    for (const path of paths)
      for (const q of path) {
        const side = outside(p),
          next = outside(q);
        if (side !== next) {
          const f = doorFraction(p, q);
          segment([p[0] + f * (q[0] - p[0]), balcony.threshold], side);
        }
        segment(q, next);
      }
    function index(s) {
      let a = 0,
        b = line.length - 1;
      while (a < b) {
        const m = (a + b) >> 1;
        if (line[m].to <= s) a = m + 1;
        else b = m;
      }
      return a;
    }
    function point(l, s) {
      const f = (s - l.from) / (l.to - l.from);
      return [l.p[0] + (l.q[0] - l.p[0]) * f, l.p[1] + (l.q[1] - l.p[1]) * f];
    }
    return (metres) => {
      if (!line.length) return null;
      const pos = Math.max(0, Math.min(total, metres));
      const current = line[index(pos)];
      const outdoor = current.out + (current.deck ? pos - current.from : 0);
      const tail = Math.max(0, pos - 8),
        head = Math.min(total, pos + 4.5);
      const strokes = [];
      for (let i = index(tail); i < line.length && line[i].from < head; i++) {
        const l = line[i],
          a = Math.max(tail, l.from),
          b = Math.min(head, l.to);
        const clip = (left, right, future) => {
          if (right - left > 1e-7)
            strokes.push({
              p: point(l, left),
              q: point(l, right),
              deck: l.deck,
              from: left - pos,
              to: right - pos,
              future,
            });
        };
        clip(a, Math.min(b, pos), false);
        clip(Math.max(a, pos), b, true);
      }
      return { p: point(current, pos), outdoor, indoor: pos - outdoor, pos, total, strokes };
    };
  }
  function roomNames(p) {
    const names = {
      living: ['거실', 'Living room'],
      kitchen: ['주방', 'Kitchen'],
      bedroom: ['침실', 'Bedroom'],
      bath: ['욕실', 'Bathroom'],
    };
    return outside(p) ? station('balcony')[2] : names[room(p)];
  }
  function inset(show) {
    const left = extent[0],
      right = extent[2],
      upper = extent[1],
      lower = extent[3];
    const top = show ? balcony.edge : upper;
    const side = (0.5 * (upper - top) * (right - left)) / (lower - upper);
    return [left - side, top, right + side, lower];
  }
  function directions(p, id) {
    const path = route(p, stations[id][0]);
    if (!path) return null;
    const points = [p, ...path];
    return {
      ...walkLine(p, path),
      line: points.map(([x, z], i) => (i ? 'L' : 'M') + x + ' ' + z).join(''),
    };
  }
  S.HomeMap = Object.freeze({
    extent,
    spawn,
    covering,
    coverings,
    sofaPad,
    toiletSeat,
    sash,
    balcony,
    passage,
    approachDoor,
    outside,
    outdoorSegment,
    walkLine,
    stroll,
    walkTrace,
    waypointLimit,
    showDeck,
    glazing,
    dividers,
    walls,
    furniture,
    cooling,
    cleaner,
    skies: Object.freeze(['clear', 'cloudy', 'rain', 'snow']),
    stations,
    station,
    hob,
    radius,
    dist,
    free,
    clear,
    fitShoe,
    fromArchive,
    move,
    route,
    room,
    roomNames,
    reachable,
    nearest,
    directions,
    inset,
  });
})(globalThis);

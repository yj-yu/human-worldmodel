/* The model owns nutrient delivery. This maps a portion of that same
 * time interval into hand poses and the solid remaining on the plate. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    pi = Math.PI;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const ease = (a, b, x) => {
    const u = clamp((x - a) / (b - a));
    return u * u * (3 - 2 * u);
  };
  const snap = (x) => (Math.abs(x - Math.round(x)) < 1e-9 ? Math.round(x) : x);
  // A serving can be cut short while the source recipe stays unchanged.
  // Even when a reduced recipe can be represented without rounding, keep
  // the original plate and denominators during review.
  function plan(event, eaten = 0, place = 'table') {
    if (event?.kind !== 'meal') return null;
    const source = S.Dynamics.offered(event);
    if (!source.items?.length) return null;
    const grams = source.items.reduce((sum, item) => sum + item.grams, 0);
    // Returning to the table starts a fresh reach. The first piece is
    // exactly the cut left at the last commit, including fractional bites.
    const available = source.duration - eaten;
    const offset = eaten / source.duration;
    const share = event.duration / available;
    const plate = { grams, share, offset, carbs: source.amount, sugars: source.sugars };
    const id = source.items[0].id;
    if (source.items.length !== 1) return plate;
    if (id === 'ramyeon' && place === 'table') {
      // Gestures stand in for portions of the whole dish, including broth.
      // An unfinished plate is re-divided from its exact remaining mass.
      const portions = Math.max(1, Math.min(25, Math.ceil(snap((grams * (1 - offset)) / 33))));
      return { ...plate, portions };
    }
    if (id !== 'pie') return plate;
    // Three illustrative mouthfuls per whole piece. A fractional serving
    // starts with the cut piece, so the lower layers can all stay put.
    const count = (grams * available) / (S.Foods.record(id).grams * source.duration);
    const units = Math.ceil(snap(count));
    const first = count - units + 1;
    const lead = Math.ceil(snap(first * 3));
    const bites = lead + 3 * (units - 1);
    return { ...plate, count, units, first, lead, bites };
  }
  // No intake during approach and return. Pull the bite through at the
  // lips. This smooth, invertible interval supports scrubbing either way.
  const begin = 0.372,
    end = 0.602;
  function state(p, phase) {
    const count = p.portions || p.bites;
    const cursor = snap(clamp(phase) * count);
    const i = Math.min(count - 1, Math.floor(cursor));
    const t = cursor - i;
    const contact = p.portions ? 1 - end : begin;
    const part = (1 - Math.cos(pi * clamp((t - contact) / (end - contact)))) / 2;
    if (p.portions) return { i, t, part, clock: (i + part) / count };
    const n = i < p.lead ? p.lead : 3;
    const j = i < p.lead ? i : (i - p.lead) % 3;
    const which = i < p.lead ? 0 : 1 + Math.floor((i - p.lead) / 3);
    const size = which === 0 ? p.first : 1;
    const fraction = size * (1 - (j + part) / n);
    const stock = p.units - which - 1;
    const left = stock + fraction;
    return { i, t, n, j, which, part, stock, fraction, left, clock: clamp(1 - left / p.count) };
  }
  function weight(p, clock) {
    const used = clamp(p.offset + (1 - p.offset) * clock * p.share);
    return {
      grams: p.grams * used,
      rest: p.grams * (1 - used),
      carbs: p.carbs * used,
      sugars: p.sugars == null ? null : p.sugars * used,
    };
  }
  function index(p, clock) {
    if (p.portions) return snap(clamp(clock * p.share) * p.portions);
    const used = clamp(clock * p.share) * p.count;
    return snap(used < p.first ? (p.lead * used) / p.first : p.lead + 3 * (used - p.first));
  }
  function atIndex(p, k) {
    if (p.portions) return clamp(k / (p.portions * p.share));
    return clamp((k < p.lead ? (p.first * k) / p.lead : p.first + (k - p.lead) / 3) / (p.count * p.share));
  }
  function timeline(p) {
    const count = p.portions || p.bites;
    if (!count)
      return { read: (phase) => clamp(phase / p.share), seek: (clock) => clock * p.share, end: p.share };
    const seek = (clock) => {
      const k = index(p, clock);
      if (Number.isInteger(k)) return k / count;
      const f = Math.acos(1 - 2 * (k - Math.floor(k))) / pi;
      const contact = p.portions ? 1 - end : begin;
      return (Math.floor(k) + contact + (end - contact) * f) / count;
    };
    const read = (phase) => clamp(state(p, phase).clock / p.share);
    const step = (phase, direction) => {
      const k = index(p, read(phase));
      return seek(atIndex(p, direction > 0 ? Math.floor(k) + 1 : Math.ceil(k) - 1));
    };
    return { read, seek, step, end: seek(1) };
  }
  function seconds(p) {
    // Compress long meals while leaving the paused contact frames accessible.
    if (p.portions) return Math.min(32, p.portions * 1.88);
    return Math.min(32, 2.6 + p.bites * 0.83);
  }
  // Millimetre-scale chocolate coating, sponge and filled centre. In
  // local coordinates w points towards the lips. The front contour of
  // each column ends on the outer wall or the active curved cut.
  const radius = 0.0365,
    half = 0.0145;
  function profile(n) {
    const cols = [];
    for (let i = 0; i <= n; i++) {
      const a = (pi * i) / n,
        u = -Math.cos(a),
        rim = i === 0 || i === n ? 0 : Math.sin(a);
      // Shallow tooth scallops round the sides. Keep |arc'| below
      // |rim'|, so even the last sliver stays a single connected solid.
      const arc =
        u *
        u *
        (0.242 +
          0.035 * Math.sin(13 * u + 0.11) ** 2 +
          0.012 * Math.sin(21.5 * u) ** 2 +
          0.009 * Math.sin(12 * u + 0.82));
      cols.push({ u, rim, arc });
    }
    return cols;
  }
  const fine = profile(80),
    small = profile(28);
  function area(cols, c) {
    let total = 0,
      last,
      x;
    for (const { u, rim, arc } of cols) {
      const h = Math.min(2 * rim, Math.max(0, c + arc + rim));
      if (last != null) total += (u - x) * (h + last) * 0.5;
      x = u;
      last = h;
    }
    return total;
  }
  function section(left, simple = false) {
    const cols = simple ? small : fine;
    let c = 1;
    if (left <= 0) return { rows: [], contact: { u: 0, hi: -1 }, c: -1 };
    if (left < 1) {
      const target = area(cols, 1) * Math.max(0, left);
      let lo = -1.2,
        hi = 1;
      // Every horizontal layer is a scaled copy of this polygon.
      // Integrate the polygon we actually draw instead of a smooth disk.
      for (let i = 0; i < 34; i++) {
        c = (lo + hi) * 0.5;
        if (area(cols, c) < target) lo = c;
        else hi = c;
      }
    }
    let rows = cols.map(({ u, rim, arc }) => ({
      u,
      lo: -rim,
      hi: Math.min(rim, Math.max(-rim, c + arc)),
      cut: c + arc < rim,
    }));
    // Trim zero-thickness strips before building the sidewalls.
    const first = rows.findIndex((r) => r.hi > r.lo),
      last = rows.findLastIndex((r) => r.hi > r.lo);
    if (first >= 1) rows = rows.slice(first - 1, last + 2);
    const mid = rows.reduce((best, r, i) => (Math.abs(r.u) < Math.abs(rows[best].u) ? i : best), 0);
    let contact = rows[mid];
    if (contact.hi === contact.lo)
      for (const row of rows) if (row.hi - row.lo > contact.hi - contact.lo) contact = row;
    return { rows, contact, c };
  }
  // A shallow 3D bevel catches the room light. Separate normals on the
  // exposed surface leave a sharp edge at the break in the coating.
  const bands = [
    [-half, 0.929],
    [-0.014, 0.969],
    [-0.0126, 0.994],
    [-0.0115, 1],
    [-0.004, 0.994],
    [-0.0032, 0.984],
    [-0.0028, 0.976],
    [0.0028, 0.976],
    [0.0032, 0.984],
    [0.004, 0.994],
    [0.0115, 1],
    [0.0126, 0.994],
    [0.014, 0.969],
    [half, 0.929],
  ];
  const crust = [
    0x542918, 0x5e301c, 0x65351e, 0x6c3a21, 0x4d2317, 0x442016, 0x5e2917, 0x482215, 0x552718, 0x713a21, 0x733c25,
    0x77442e, 0x7d4932,
  ];
  const inside = [
    0x5d3020, 0x955536, 0xce8543, 0xe2a459, 0xc87e43, 0xffdb9f, 0xffebcd, 0xffdb9f, 0xc87e43, 0xe2a459, 0xce8543,
    0x955536, 0x663729,
  ];
  const orient = (u, y, w) => [0.8 * u - 0.6 * w, y, 0.6 * u + 0.8 * w];
  const point = (u, y, w, q = 1) => orient(radius * q * u, y, radius * q * w);
  // These coordinates are millimetres in the whole cake. They survive
  // a change of pose, a partial bite and the separate cut-wall patches.
  // Reuse the two material channels and the last 5-bit material code.
  function skin(m, nx, ny, width, height, color, draw) {
    const uv = new Float32Array(2 * (nx + 1) * (ny + 1));
    m.patch(nx, ny, width, height, color, S.HomeMesh.Mat.chocolate, (x, y, i, j) => {
      const [point, normal, a, b] = draw(x, y, i, j);
      const k = 2 * (j * (nx + 1) + i);
      uv[k] = a;
      uv[k + 1] = b;
      return [point, normal];
    });
    m.patches.at(-1).materialUV = uv;
  }
  function solid(m, cut, plain = false) {
    const { rows } = cut,
      n = rows.length - 1;
    if (n < 1) return;
    const edge = plain
      ? [
          [-half, 0.929],
          [-0.0126, 0.994],
          [-0.0032, 0.984],
          [0.0032, 0.984],
          [0.0126, 0.994],
          [half, 0.929],
        ]
      : bands;
    for (const sign of [-1, 1]) {
      const top = sign > 0;
      skin(m, n, plain ? 1 : 6, 2 * radius, 2 * radius, top ? 0x61321e : 0x532b1b, (x, t, i) => {
        const { u, lo, hi } = rows[i];
        const w = top ? hi + (lo - hi) * t : lo + (hi - lo) * t;
        const r = Math.hypot(u, w);
        const rough = plain ? 0 : 0.013 * Math.sin(14.6 * u - 32 * w) * Math.cos(18 * u + 4 * w);
        const tilt = 0.133 * r * r * r + rough;
        return [
          point(u, sign * half, w, 0.929),
          S.HomeMesh.unit(orient(tilt * u, sign, tilt * w)),
          36.5 * u,
          64 * sign + 36.5 * w,
        ];
      });
    }
    for (const side of ['lo', 'hi']) {
      const back = side === 'lo',
        sign = back ? -1 : 1;
      const exposed = (i) => !back && (rows[i].cut || rows[i + 1].cut);
      for (let start = 0; start < n; ) {
        const broken = exposed(start);
        let stop = start + 1;
        while (stop < n && exposed(stop) === broken) stop++;
        for (let j = 1; j < edge.length; j++) {
          const color = plain
            ? [0x5f301a, 0x6c3c24, 0x4e2417, 0x70381d, 0x784732][j - 1]
            : (broken ? inside : crust)[j - 1];
          skin(m, stop - start, 1, 0.08, edge[j][0] - edge[j - 1][0], color, (_, v, k) => {
            const i = start + k,
              col = rows[i];
            const [y, q] = edge[j - (back ? v : 1 - v)];
            const a = rows[Math.max(start, i - 1)],
              b = rows[Math.min(stop, i + 1)];
            const normal = broken ? S.HomeMesh.unit([a.hi - b.hi, 0, b.u - a.u]) : [col.u, 0, col[side]];
            const sy = broken ? 0 : (-radius * (edge[j][1] - edge[j - 1][1])) / (edge[j][0] - edge[j - 1][0]);
            return [
              point(col.u, y, col[side], q),
              S.HomeMesh.unit(orient(normal[0], sy, sign * Math.abs(normal[2]))),
              broken ? col.u * 36.5 - 40 : 2 + 36.5 * Math.acos(col.u),
              1000 * y,
            ];
          });
        }
        start = stop;
      }
    }
  }
  // Thin decorative glaze is excluded from the dose.
  function detail(m, cut, plain) {
    const rows = cut.rows,
      n = rows.length - 1;
    if (n < 1) return;
    for (const offset of [-0.64, -0.34, -0.04, 0.26, 0.56]) {
      skin(m, n, plain ? 2 : 4, 0.074, 0.0016, 0x754128, (_, v, i) => {
        const { u, lo, hi } = rows[i];
        const middle =
          offset +
          0.069 * Math.sin(5.7 * u + 1.1 + 0.46 * offset) +
          0.074 * u +
          0.014 * Math.cos(12.8 * u + offset * 3.53);
        const width =
          0.023 + 0.005 * Math.cos(18 * u + 1.419 * offset) + 0.002 * Math.sin(32 * u - 6 * offset);
        const w = Math.max(lo, Math.min(hi, middle + width * (1 - 2 * v)));
        const a = clamp((Math.min(middle - lo, hi - middle) - 0.018) * 26);
        const height = half + a * (0.00012 + 0.00049 * Math.sin(pi * v));
        return [
          point(u, height, w, 0.929),
          S.HomeMesh.unit(orient(0, 1, (1 - 2 * v) * a * 0.81)),
          36.5 * u,
          64 + 36.5 * w,
        ];
      });
    }
  }
  let stockMesh;
  function whole(m) {
    if (!stockMesh) {
      const cake = S.HomeMesh.create();
      const cut = section(1, true);
      solid(cake, cut, true);
      detail(cake, cut, true);
      stockMesh = cake.patches;
    }
    m.instance(stockMesh, true);
  }
  // South place setting, in the same coordinates as HomeRoom.dining.
  // The last object placed is the first to be picked up. Lower stacks
  // are never re-centred when the piece in the hand changes.
  function spot(i) {
    const [x, z] = [
      [-0.039, 0.022],
      [0, -0.045],
      [0.039, 0.022],
    ][i % 3];
    return [-2.51 + x, 0.8126 + half + 2 * half * Math.floor(i / 3), -0.748 + z];
  }
  function position(d, height, fallback) {
    if (!d.served) return fallback;
    const [x, y, z] = d.pickup;
    const [cx, cz] = S.HomeActor.seat('table').p;
    return [x - cx, y - height, z - cz];
  }
  const wristAt = (lift) => [0.108, 0.051 - 0.031 * lift, 0.043];
  function dish(p, phase, served) {
    const frame = state(p, phase);
    const { j, n, t, stock, fraction } = frame;
    // Rest briefly between consecutive bites. Descend all the way to
    // the next place on the plate only after the piece is gone.
    const start = j === 0 ? 0 : 0.39,
      finish = j + 1 === n ? 0 : 0.39;
    const reach = start + (1 - start) * ease(0.02, begin, t) - (1 - finish) * ease(end, 0.98, t);
    const transfer = j + 1 === n ? ease(end, 0.94, t) : 0;
    const next = spot(Math.max(0, stock - 1));
    const pickup = spot(stock).map((x, i) => x + transfer * (next[i] - x));
    const tilt = 0.24 * Math.sin(pi * reach) + 0.045 * reach - 0.36 * ease(0.43, 1, reach);
    const cut = section(fraction);
    const { u, hi } = cut.contact;
    const [x, y, z] = point(u, 0, hi, 0.976);
    // Turn the far corner of the snack between the fingers as the
    // elbow comes forward. Rotate the grip and lip target together.
    const turn = 0.776 * ease(0.15, 0.96, reach),
      roll = -0.52 * ease(0.16, 0.9, reach);
    const axes = S.HomeMesh.basis(turn, roll, tilt);
    const tip = S.HomeMesh.apply([x, y, z], axes);
    // At the last bite the cut recedes past the pinch. Keep feeding
    // the cut to the lips, but let the fingers release at the edge of
    // the cheek. Translate along the cake's w axis so neither pad is
    // pushed into the coating. Withdraw the wrist by the same amount.
    const release = orient(0, 0, Math.min(0, hi * radius * 0.976 + 0.008) * ease(0.57, 0.942, reach));
    // Open an empty hand before approaching the next piece.
    const lift = ease(0, 0.23, reach) * (j + 1 === n ? 1 - ease(0.64, 0.8, t) : 1);
    return {
      id: 'pie',
      served,
      phase,
      reach,
      tilt,
      turn,
      roll,
      axes,
      width: 0.041,
      frame,
      pickup,
      tip,
      cut,
      lift,
      release,
      wrist: S.HomeMesh.add(wristAt(lift), release),
    };
  }
  function setting(m, d, shades) {
    if (!d.served) return;
    for (let i = 0; i < d.frame.stock; i++) m.group(...spot(i), 0, () => whole(m));
    // Ground the three stacks on the ceramic plate, including the
    // active piece if it has not yet lifted.
    if (shades) {
      const count = d.frame.stock + Number(d.reach < 0.018 && d.frame.fraction > 0);
      for (let i = 0; i < Math.min(count, 3); i++) {
        const [x, y, z] = spot(i);
        shades.set([...m.world([x, y - half, z]), 0.035], 4 * i);
      }
    }
  }
  // The south place setting displays the most recently handled plate.
  // Derive its shape from the committed prefix, even during an old replay.
  function waiting({ source, eaten, left }) {
    const foods = source.items.map((item) => item.id);
    const plate = plan(S.Dynamics.serve(source, left), eaten);
    return { foods, plate, key: [foods, plate.count, plate.offset].join('/') };
  }
  function setDown(m, plate, shades) {
    const d = dish(plate, 0, true);
    setting(m, d, shades);
    m.group(...d.pickup, 0, () => (d.frame.fraction === 1 ? whole(m) : held(m, d)));
  }
  function onTray(m, plate, shades) {
    // Reuse the same three columns at pickup, during walking and at
    // the south seat. The porcelain dish rests on the tray liner.
    m.lathe(
      0,
      0.018,
      0,
      [
        [0, 0],
        [0.078, 0],
        [0.117, 0.017],
        [0.117, 0.022],
        [0.081, 0.012],
        [0, 0.012],
      ],
      0xeee6d6,
      S.HomeMesh.Mat.ceramic,
      32,
    );
    m.group(2.51, 0.0316 - 0.8126, 0.748, 0, () => setDown(m, plate, shades));
  }
  function held(m, d) {
    if (d.frame.fraction <= 0) return;
    solid(m, d.cut);
    detail(m, d.cut, false);
  }
  // Thumb on top, curled index and middle fingers under the edge. Start
  // above the ceramic and close underneath only as the piece clears it.
  // The wrist and joints depend only on the lift. Cache a finite set of
  // local frames and blend the identical finger and nail grids in between.
  const pinchPoses = [];
  const steps = 12;
  function pinchFrame(k) {
    if (!pinchPoses[k]) {
      const g = S.HomeMesh.create();
      pinchGrip(g, k / steps);
      pinchPoses[k] = g.patches;
    }
    return pinchPoses[k];
  }
  function hand(m, { lift, release = [0, 0, 0] }) {
    const f = lift * steps,
      i = Math.floor(f);
    m.group(...release, 0, () => {
      if (i === f) m.instance(pinchFrame(i));
      else m.blend(pinchFrame(i), pinchFrame(i + 1), f - i);
    });
  }
  function pinchGrip(m, lift) {
    const wrist = wristAt(lift);
    const { digit, palm } = S.HomeAvatar;
    const curl = ease(0.03, 0.57, lift),
      pinch = ease(0.53, 1, lift);
    const y = 31 - 27 * lift;
    // The heel fills the cuff and fans into the metacarpals. Radii and
    // centre lines here share the millimetre coordinates of HomeAvatar.
    const [x, w, z] = wrist.map((v) => v * 1000);
    palm(
      m,
      [
        [x + 24, w + 4, z + 21, 0, 0],
        [x + 15, w + 2, z + 13, 24, 22],
        [x, w, z, 28, 25],
        [93, y + 10, 25, 32, 23],
        [77, y + 4, 9, 36, 22],
        [65, y, 3, 36, 20],
        [55, y - 3, 1, 29, 16],
        [48, y - 5, 1, 15, 10],
        [47, y - 6, 1, 0, 0],
      ],
      [0, 0, 1],
      true,
    );
    digit(
      m,
      [
        [88, y + 5, 30, 15],
        [72, 33 - 12 * lift, 36, 18.5],
        [55, 34 - 4 * lift, 32, 15.7],
        [42, 32, 22, 13],
        [30, 28.08, 9 - 5 * lift, 11.4],
        [24, 25.48, -1 - 8 * lift, 10.3],
      ],
      [-0.22, 0.95, 0.54],
      true,
      null,
      false,
      true,
    );
    for (let j = 0; j < 4; j++) {
      const z = -28 + j * 16;
      const r = 8.9 - j * 0.46;
      digit(
        m,
        [
          [76, y + 4, z + 4, 13 - j * 0.45],
          [63 + j, y - 1, z + 1, r + 2.9],
          [53 + j, 16 - 22 * lift, z - 3, r + 1],
          [47 + j * 2, 7 - 31.5 * curl, z - 4, r],
          [46 + j * 2 - (29 - j * 4) * pinch, 0.5 - 23.31 * curl, z + 2, r * 0.91],
        ],
        [0, -1, -0.18],
        false,
        null,
        false,
        true,
      );
    }
  }
  S.HomeServing = Object.freeze({
    plan,
    state,
    weight,
    index,
    atIndex,
    timeline,
    seconds,
    section,
    solid,
    half,
    detail,
    spot,
    position,
    dish,
    setting,
    waiting,
    setDown,
    onTray,
    held,
    hand,
  });
})(globalThis);

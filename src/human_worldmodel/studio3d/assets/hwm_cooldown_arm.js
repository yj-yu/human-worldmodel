/* Independent left and right atlas intersections. The screen axes keep
 * medial to the right and anterior up on both sides. The third axis
 * follows the upper arm to the shoulder. All measurements use the actual
 * intersection, never the sleeve shape or the animated highlights. */
(function (S) {
  'use strict';
  const { sidePoint, first, unit, sub, add, mul, cross, dot, point } = S.GaitRig.skeleton;
  function create(side) {
    const elbow = sidePoint('elbow', side);
    const axis = unit(sub(sidePoint('shoulder', side), elbow));
    const outward = mul(unit(cross(axis, [0, 0, 1])), side);
    const front = mul(cross(outward, axis), side);
    const pivot = first(side) + 4;
    const pi = Math.PI,
      tau = 2 * pi;
    const levels = [44, 54, 64, 74, 84];
    const parts =
      side === -1
        ? [1781, 1238, 1240, 1939, 1941, 1943, 1945, 1947, 69, 2053, 2054, 2081, 213]
        : [1781, 1239, 1241, 1940, 1942, 1944, 1946, 1948, 32, 2036, 2037, 2068, 178];
    const ids =
      side === -1
        ? { skin: 1781, bone: 69, artery: 213, vein: 2081, biceps: 1941 }
        : { skin: 1781, bone: 32, artery: 178, vein: 2068, biceps: 1942 };
    function local(p) {
      const d = mul(sub(p, elbow), 1000);
      return [-dot(d, outward), dot(d, axis), dot(d, front)];
    }
    function world(x, h, z) {
      return add(elbow, add(mul(axis, h * 0.001), add(mul(outward, -x * 0.001), mul(front, z * 0.001))));
    }
    const attach = (pose, p) => point(pose.bones.subarray(8 * pivot, 8 * pivot + 8), p);
    const tables = new Map();
    function table(layer) {
      if (!tables.has(layer)) {
        const x = layer.vertices,
          n = layer.count,
          data = new Float32Array(3 * n);
        for (let i = 0; i < n; i++) data.set(local(x.subarray(i * 12, i * 12 + 3)), i * 3);
        tables.set(layer, data);
      }
      return tables.get(layer);
    }
    const area = (loop) => {
      let sum = 0;
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i],
          b = loop[(i + 1) % loop.length];
        sum += a[0] * b[1] - b[0] * a[1];
      }
      return sum / 2;
    };
    function center(loop) {
      let x = 0,
        y = 0;
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i],
          b = loop[(i + 1) % loop.length];
        const d = a[0] * b[1] - b[0] * a[1];
        x += (a[0] + b[0]) * d;
        y += (a[1] + b[1]) * d;
      }
      const c = 6 * area(loop);
      return [x / c, y / c];
    }
    function loops(id, h) {
      const body = S.Body.anatomy(),
        p = body.byId[id],
        layer = body.layers[p.layer];
      const cut = S.Sections.contours(layer, p, 1, h, table(layer));
      if (!cut) return [];
      return cut.curves
        .filter((v) => v.closed)
        .map(({ xy }) => {
          const pts = Array.from({ length: xy.length / 2 - 1 }, (_, i) => [xy[2 * i], xy[2 * i + 1]]);
          if (area(pts) < 0) pts.reverse();
          return pts;
        })
        .filter((c) => area(c) > 0.005)
        .sort((a, b) => area(b) - area(a));
    }
    function upper(loop) {
      return loop.every(([x, z]) => Math.hypot(x, z) < 79);
    }
    const cache = new Map();
    function section(h) {
      if (!levels.includes(h)) throw new RangeError('arm height');
      if (cache.has(h)) return cache.get(h);
      const surfaces = parts.map((id) => {
        const rings = loops(id, h).filter(upper);
        if (!rings.length) throw new RangeError('arm component ' + id);
        return [
          id,
          { rings, center: center(rings[0]), area: area(rings[0]), part: S.Body.anatomy().byId[id] },
        ];
      });
      const byId = Object.fromEntries(surfaces),
        artery = byId[ids.artery];
      const ring = byId[ids.skin].rings[0];
      const perimeter = ring.reduce((s, [x, z], i) => {
        const q = ring[(i + 1) % ring.length];
        return s + Math.hypot(x - q[0], z - q[1]);
      }, 0);
      const metrics = {
        h,
        perimeter,
        area: artery.area,
        diameter: 2 * Math.sqrt(artery.area / pi),
        center: world(artery.center[0], h, artery.center[1]),
      };
      const out = { byId, metrics };
      cache.set(h, out);
      return out;
    }
    // Physical sleeve in millimetres. The torso and arm skins merge toward the
    // axilla. For those medial rays only, carry forward the last separate
    // section to keep a smooth closed piece of fabric. No anatomy is imputed.
    let contact;
    const cx = -6,
      cz = -9;
    function radius(loop, c, s) {
      let r = Infinity;
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i],
          b = loop[(i + 1) % loop.length];
        const x = a[0] - cx,
          z = a[1] - cz;
        const x1 = b[0] - cx,
          z1 = b[1] - cz;
        const d = x * s - z * c,
          e = x1 * s - z1 * c;
        if (d < 0 === e < 0) continue;
        const y = (x + (x1 - x) * (d / (d - e))) * c + (z + (z1 - z) * (d / (d - e))) * s;
        if (y > 0 && y < r) r = y;
      }
      return r;
    }
    const samples = 112,
      base = 36,
      pitch = 5;
    function shell() {
      if (contact) return contact;
      const last = Array(samples).fill(52),
        rings = [];
      for (let j = 0; j <= 28; j++) {
        const h = base + pitch * j;
        const skin = loops(1781, h),
          separate = skin.filter(upper);
        const list = separate.length ? [separate[0]] : skin;
        const current = [];
        for (let i = 0; i < samples; i++) {
          const c = -Math.cos((i * tau) / samples),
            s = Math.sin((i * tau) / samples);
          let best = 0;
          for (const loop of list) {
            const r = radius(loop, c, s);
            if (r > 27 && r < 73) best = Math.max(best, r);
          }
          if (!separate.length && best > last[i] + 6) best = 0;
          current.push(best || last[i]);
          if (separate.length || best) last[i] = current[i];
        }
        rings.push(current);
      }
      const lookup = (i, j) => rings[Math.max(0, Math.min(rings.length - 1, j))][(samples + i) % samples];
      // A stiff rounded textile bridges creases instead of tracing every face.
      const round = rings.map((a, j) =>
        a.map((r, i) => {
          let n = 0;
          for (let k = -2; k <= 2; k++) for (let l = -1; l <= 1; l++) n += lookup(i + k, j + l);
          return Math.max(n / 15, r - 0.9);
        }),
      );
      contact = (u, h) => {
        const row = Math.max(0, Math.min(round.length - 1 - 0.000001, (h - base) / pitch));
        const x = samples * (u - Math.floor(u)),
          i = Math.floor(x) % samples,
          j = Math.floor(row);
        const at = (k) => round[k][i] + (round[k][(i + 1) % samples] - round[k][i]) * (x - i);
        return at(j) + (at(j + 1) - at(j)) * (row - j);
      };
      return contact;
    }
    function wrap(u, h, extra = 0) {
      const r = shell()(u, h) + extra;
      return [cx - r * Math.cos(tau * u), h, cz + r * Math.sin(tau * u)];
    }
    function sleeve(u, h, extra = 0) {
      return world(...wrap(u, h, extra));
    }
    function pickup(h) {
      const [x, z] = section(h).byId[ids.artery].center;
      return Math.atan2(z - cz, cx - x) / tau;
    }
    return Object.freeze({
      side,
      pickup,
      elbow,
      axis,
      outward,
      front,
      pivot,
      levels,
      parts,
      ids,
      local,
      world,
      area,
      center,
      loops,
      section,
      table,
      wrap,
      sleeve,
      attach,
    });
  }
  const left = create(1),
    right = create(-1);
  function forSide(side) {
    if (side === 1) return left;
    if (side === -1) return right;
    throw new RangeError('arm side');
  }
  S.CooldownArm = Object.freeze({ left, right, forSide });
})(globalThis.HWMStudio);

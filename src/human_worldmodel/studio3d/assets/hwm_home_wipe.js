/* Wiping in metres on the inside face of the glass. A mark travels with
 * the sash, not with the screen. The same covered cells drive the water
 * balance, WebGL texture, fallback view and exported experiment. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.HomeMap;
  const [north, west] = M.glazing;
  const [[, low, right, high], bed] = north.panes;
  const { origin, end, travel, track, pull, y: handle } = M.sash;
  let token = 0;
  const width = 416,
    height = 384,
    size = width * height;
  const radius = 0.072,
    limit = 48;
  const planes = Object.freeze(
    [[origin, low, right, high], west.panes[0].slice(), bed.slice()].map((r) => Object.freeze(r)),
  );
  function part(zone, x, y) {
    const [l, b, r, t] = planes[zone];
    if (!(x >= l + 0.031 && x <= r - 0.031 && y >= b + 0.081 && y <= t - 0.081)) return -1;
    const bar = zone === 0 ? end : (l + r) * 0.5;
    if (Math.abs(x - bar) < 0.031) return -1;
    if (zone === 0 && x < bar && (y < 0.195 || y > 2.335)) return -1;
    return x > bar ? 1 : 0;
  }
  function hit(view, zone, opening, x, y) {
    const { origin: o, direction: d } = view.ray(x, y);
    const axis = zone === 1 ? 0 : 2;
    if (d[axis] >= -1e-5) return null;
    function cross(plane) {
      const u = (plane - o[axis]) / d[axis];
      if (u < 0) return null;
      return [o[2 - axis] + d[2 - axis] * u, o[1] + d[1] * u];
    }
    const world = cross(zone === 1 ? west.at : north.at);
    if (!world) return null;
    if (zone) {
      if (part(zone, ...world) < 0) return null;
      // A recessed fixed mullion can hide glass from an oblique camera.
      const front = cross((zone === 1 ? west : north).at + 0.063);
      return front && part(zone, ...world) === part(zone, ...front) ? world : null;
    }
    if (world[0] < origin || world[0] > right || world[1] < low || world[1] > high) return null;
    const offset = (opening * travel) / 100;
    const local = (h) => {
      const p = cross(track + h);
      return p && [p[0] - offset, p[1]];
    };
    const rail = local(0),
      front = local(0.034),
      grip = local(pull);
    if (!rail || !front) return null;
    if (grip && Math.abs(grip[0] - origin) < 0.021 && Math.abs(grip[1] - handle) < 0.18) return null;
    if (rail[0] >= origin - 0.03 && rail[0] <= end + 0.03) {
      return part(0, ...rail) === 0 && part(0, ...front) === 0 ? rail : null;
    }
    // Reject the opening and the hidden part of the stationary sheet.
    if (rail[0] <= end + 0.03 || front[0] <= end + 0.03 || part(0, ...world) !== 1) return null;
    const rim = cross(north.at + 0.063);
    return rim && part(0, ...rim) === 1 ? world : null;
  }
  const cellArea = ([l, b, r, t]) => ((r - l) * (t - b)) / size;
  const scale = planes.map(cellArea);
  function pixel(zone, x, y) {
    const [l, b, r, t] = planes[zone];
    if (x < l || x >= r || y < b || y >= t) return -1;
    return (
      zone * size + Math.floor(((x - l) / (r - l)) * width) + width * Math.floor(((y - b) / (t - b)) * height)
    );
  }
  function world(zone, opening, u, v) {
    if (zone === 0 && u < end) return [u + (travel * opening) / 100, v, track];
    return zone === 1 ? [west.at, v, u] : [u, v, north.at];
  }
  function brush(zone, opening = 0, exposed = null) {
    if (!Number.isInteger(zone) || !planes[zone]) throw new RangeError('wipe zone');
    const [l, b, r, t] = planes[zone],
      dx = (r - l) / width,
      dy = (t - b) / height;
    const mark = new Uint8Array(size);
    const cells = [];
    let last = null;
    function move(p) {
      const sheet = p ? part(zone, ...p) : -1;
      if (sheet < 0) {
        last = null;
        return false;
      }
      const [x, y] = p;
      // A stroke across the rail must not join two different glass sheets.
      const [a, c] = last && part(zone, ...last) === sheet ? last : p;
      const x0 = Math.max(0, Math.floor((Math.min(a, x) - l - radius) / dx)),
        y0 = Math.max(0, Math.floor((Math.min(c, y) - b - radius) / dy)),
        x1 = Math.min(width - 1, Math.floor((Math.max(a, x) - l + radius) / dx)),
        y1 = Math.min(height - 1, Math.floor((Math.max(c, y) - b + radius) / dy));
      const d2 = (x - a) ** 2 + (y - c) ** 2;
      for (let j = y0; j <= y1; j++)
        for (let i = x0; i <= x1; i++) {
          const k = j * width + i;
          if (mark[k]) continue;
          const px = l + (i + 0.5) * dx,
            py = b + (j + 0.5) * dy;
          const s = d2 ? Math.max(0, Math.min(1, ((px - a) * (x - a) + (py - c) * (y - c)) / d2)) : 0;
          if (zone === 0 && sheet === 1 && px <= end + (travel * opening) / 100 + 0.03) continue;
          if (
            (px - a - s * (x - a)) ** 2 + (py - c - s * (y - c)) ** 2 <= radius * radius &&
            part(zone, px, py) === sheet &&
            (!exposed || exposed(px, py))
          ) {
            mark[k] = 1;
            cells.push(k);
          }
        }
      last = p;
      return true;
    }
    function event(at) {
      if (!Number.isInteger(at) || at < 0 || at > 1440 || !cells.length) throw new RangeError('wipe event');
      return { zone, at, cells: Uint32Array.from(cells) };
    }
    return {
      zone,
      move,
      event,
      cells,
      get area() {
        return cells.length * scale[zone];
      },
    };
  }
  function sweep(zone, at) {
    const q = brush(zone),
      [l, b, r, t] = planes[zone];
    const centre = (b + t) / 2;
    const edge = zone === 0 ? end : (l + r) * 0.5;
    q.move([l + 0.105, centre - 0.105]);
    q.move([edge - 0.105, centre + 0.105]);
    return q.event(at);
  }
  // Each event touches a set of cells once. Re-touching a cell withdraws
  // only its *current* film. The stores remain disjoint after overlap.
  function schedule(events) {
    if (events.length > limit) throw new RangeError('wipe limit');
    const pixels = new Uint8Array(size * 3);
    const actions = events.slice().sort((a, b) => a.at - b.at);
    const timeline = new Map();
    function cover(row, id, counts) {
      const { zone, cells } = row;
      const offset = size * zone;
      for (const n of cells) {
        if (n >= size) throw new RangeError('wipe cell');
        const old = pixels[offset + n];
        if (old === id) continue;
        if (counts) counts[old]++;
        pixels[offset + n] = id;
      }
    }
    for (let j = 0; j < actions.length; j++) {
      const { zone, at, cells } = actions[j],
        id = j + 1;
      if (
        !Number.isInteger(at) ||
        at < 0 ||
        at > 1440 ||
        !Number.isInteger(zone) ||
        !planes[zone] ||
        !(cells instanceof Uint32Array) ||
        !cells.length ||
        cells.length > size
      )
        throw new RangeError('wipe event');
      const counts = new Uint32Array(id);
      cover(actions[j], id, counts);
      const from = [];
      counts.forEach((n, old) => {
        if (n) from.push([old, n * scale[zone]]);
      });
      if (!timeline.has(at)) timeline.set(at, []);
      timeline.get(at).push({ zone, id, at, from });
    }
    // Rewind is independent of how far playback has advanced. Texture
    // uploads only happen when we cross a wipe, even during playback.
    let cursor = actions.length,
      version = 0;
    function raster(at) {
      let target = 0;
      while (target < actions.length && actions[target].at <= at) target++;
      if (cursor > target) {
        pixels.fill(0);
        cursor = 0;
        version++;
      }
      while (cursor < target) {
        const i = cursor++;
        cover(actions[i], i + 1);
        version++;
      }
      return { pixels, version, count: target };
    }
    // Pixels hold depth relative to the untouched glass in this room.
    // Quantisation is confined to display. The ledger uses the full
    // precision values in each disjoint patch.
    let lastSample = null,
      lastBrush = null,
      lastCount = 0,
      result;
    let image = null;
    function picture(record, pen = null) {
      if (!record.patches && !pen?.cells.length) return null;
      const n = pen?.cells.length || 0;
      if (lastSample === record && lastBrush === pen && lastCount === n) return result;
      image ??= new Uint8Array(3 * size);
      if (lastSample !== record || lastBrush !== pen || lastCount > n) {
        const { pixels: ids } = raster(record.at);
        const ratios = new Uint8Array(limit + 1);
        ratios[0] = 255;
        for (const parts of record.patches ?? []) {
          if (!parts) continue;
          const outer = parts[0].depth;
          for (const p of parts)
            if (p.id) {
              ratios[p.id] = outer ? Math.round(255 * Math.min(1, p.depth / outer)) : 255;
            }
        }
        for (let i = 0; i < image.length; i++) image[i] = ratios[ids[i]];
        lastCount = 0;
      }
      if (n) for (let i = lastCount; i < n; i++) image[pen.zone * size + pen.cells[i]] = 0;
      lastSample = record;
      lastBrush = pen;
      lastCount = n;
      result = { pixels: image, width, height: height * 3, token: ++token };
      return result;
    }
    return { timeline, raster, actions, picture };
  }
  // Surface density in g/m² is numerically equal to mean thickness in µm.
  // Uncovered glass stays in group 0. A newly wiped patch starts dry with
  // its liquid in a separate towel store, which does not evaporate here.
  function lift(s, events, areas) {
    if (!events) return;
    s.patches ??= [null, null, null];
    for (const { zone, id, at, from } of events) {
      const parts = (s.patches[zone] ??= [{ id: 0, area: areas[zone], depth: s.film[zone] / areas[zone] }]);
      let total = 0,
        taken = 0;
      for (const [old, area] of from) {
        const p = parts.find((r) => r.id === old);
        if (!p || p.area < area - 1e-9) throw new RangeError('wipe area');
        total += area;
        taken += p.depth * area;
        p.area = Math.max(0, p.area - area);
      }
      parts.push({ id, at, area: total, depth: 0 });
      s.patches[zone] = parts.filter((p) => p.area > 1e-10);
      s.wiped += taken;
      s.film[zone] = parts.reduce((n, p) => n + p.depth * p.area, 0);
    }
  }
  // All wet patches at the same temperature share an areal evaporation
  // rate. Integrate up to the next patch drying, then remove its area from
  // the exchange for the rest of this half step. Condensation uses all area.
  function exchange(s, i, excess, fraction, rate, seconds, cap, area) {
    const parts = s.patches[i];
    if (excess >= 0) {
      const net = excess * fraction,
        depth = net / area;
      let film = 0;
      for (const p of parts) {
        const requested = p.depth + depth;
        p.depth = Math.min(requested, cap);
        film += p.depth * p.area;
        s.drained += (requested - p.depth) * p.area;
      }
      s.film[i] = film;
      s.condensed += net;
      s.mass[i] -= net;
      return;
    }
    let deficit = -excess,
      remaining = seconds;
    while (remaining > 0 && deficit > 0) {
      let minimum = Infinity,
        wet = 0;
      for (const p of parts)
        if (p.depth > 0) {
          minimum = Math.min(minimum, p.depth);
          wet += p.area;
        }
      if (wet === 0) break;
      const possible = (deficit * -Math.expm1(-rate * wet * remaining)) / wet;
      const amount = Math.min(minimum, possible);
      for (const p of parts) p.depth = Math.max(0, p.depth - amount);
      const gas = amount * wet;
      s.returned += gas;
      s.mass[i] += gas;
      if (possible <= minimum) break;
      remaining += Math.log1p(-gas / deficit) / (rate * wet);
      deficit -= gas;
    }
    let film = 0;
    for (const p of parts) film += p.depth * p.area;
    s.film[i] = film;
  }
  function snapshot(parts) {
    if (!parts) return null;
    return parts.map((group) => group && group.map((p) => ({ ...p })));
  }
  S.HomeWipe = Object.freeze({
    planes,
    scale,
    width,
    height,
    size,
    radius,
    limit,
    part,
    hit,
    world,
    pixel,
    brush,
    sweep,
    schedule,
    lift,
    exchange,
    snapshot,
  });
})(globalThis);

/* Steady renal circulation. The simulated junctions carry all outlet loads.
   Extra paths and the subsample of terminal positions are drawing aids only. */
(function (S) {
  'use strict';
  const D = S.KidneyData;
  const outlet = 50,
    drive = (133.322 * 6e7) / 8e9,
    terminal = 5000;
  const kf = 27.5e-6,
    intercept = kf * (outlet - 15 - 34.75),
    slope = (kf * terminal) / 2;
  const binRatio = 2 ** (12 / 65536);
  const ensure = (ok) => {
    if (!ok) throw new RangeError('kidney network');
  };
  const valid = (v, a, b) => Number.isFinite(v) && v >= a && v <= b;
  const vector = (size) => new Float64Array(size);

  function resistance(radius, length) {
    const d = 2 * radius,
      factor = (d / (d - 1.1)) ** 2;
    const excess = 6 * Math.exp(-0.085 * d) + 2.2 - 2.44 * Math.exp(-0.06 * d ** 0.645);
    const viscosity = 0.001 * (1 + excess * factor) * factor;
    return (8 * viscosity * length * 1e-6) / (Math.PI * (radius * 1e-6) ** 4) / 8e9;
  }
  function readCoefficients(view) {
    const n = D.kept;
    const id = new Uint32Array(n),
      index = new Map(),
      parent = new Int32Array(n);
    const hidden = new Uint32Array(n),
      count = new Uint32Array(n),
      branches = [];
    const radius = vector(n),
      length = vector(n),
      g = vector(n),
      squares = vector(n),
      base = vector(n);
    ensure(D.coefficientBytes === 26 * n && n === 16384);
    for (let i = 0; i < n; i++) {
      const p = 26 * i;
      id[i] = view.getUint32(p, true);
      parent[i] = view.getUint16(p + 4, true) - 1;
      count[i] = hidden[i] = view.getUint32(p + 6, true);
      radius[i] = view.getFloat32(p + 10, true);
      length[i] = view.getFloat32(p + 14, true);
      g[i] = view.getFloat32(p + 18, true);
      squares[i] = view.getFloat32(p + 22, true);
      ensure(
        id[i] > 0 &&
          id[i] <= D.edges &&
          !index.has(id[i]) &&
          (i ? parent[i] >= 0 && parent[i] < i : parent[i] === -1),
      );
      ensure(
        valid(radius[i], 2, 5000) &&
          valid(length[i], 0.001, 50000) &&
          valid(g[i], 0, 1) &&
          valid(squares[i], 0, 1) &&
          hidden[i] <= D.leaves &&
          (hidden[i] ? g[i] > 0 && squares[i] > 0 : g[i] === 0 && squares[i] === 0),
      );
      index.set(id[i], i);
      base[i] = resistance(radius[i], length[i]);
      branches.push([]);
      if (i) branches[parent[i]].push(i);
    }
    for (let i = n - 1; i; i--) {
      ensure(count[i] > 1 && count[i] < D.leaves);
      count[parent[i]] += count[i];
    }
    ensure(count[0] === D.leaves);
    return { n, id, index, parent, branches, radius, length, base, g, squares, hidden, count };
  }

  // In a hidden group each outlet flow is its fixed conductance multiplied
  // by the current junction head. Sum the low-flow tail by binary search.
  function readSupply(t, view) {
    const n = t.n,
      groups = new Array(n);
    let p = D.coefficientBytes;
    const limit = p + D.supplyBytes,
      bins = vector(65536);
    for (let i = 0; i < bins.length; i++) bins[i] = 2 ** (-24 + (i * 12) / 65536);
    for (let i = 0; i < n; i++) {
      const size = t.hidden[i];
      if (size <= 1) continue;
      const tiny = view.getUint16(p, true),
        offset = view.getFloat64(p + 2, true);
      p += 10;
      ensure(tiny <= size && valid(offset, 0, tiny * 2 ** -24));
      const parts = size - tiny;
      const weights = vector(parts),
        prefix = vector(parts + 1);
      for (let k = 0; k < parts; k++, p += 2) {
        weights[k] = bins[view.getUint16(p, true)];
        ensure(!k || weights[k] >= weights[k - 1]);
        prefix[k + 1] = prefix[k] + weights[k];
      }
      const total = prefix[parts] + offset;
      ensure(t.g[i] >= total * (1 - 1e-7) && t.g[i] <= total * (binRatio + 1e-7));
      groups[i] = { tiny, offset, weights, prefix };
    }
    ensure(p === limit);
    return groups;
  }

  function readDisplay(t, view) {
    const n = t.n,
      paths = n + D.paths,
      dots = D.points;
    let pos = D.coefficientBytes + D.supplyBytes;
    const u16 = () => {
      const x = view.getUint16(pos, true);
      pos += 2;
      return x;
    };
    const f32 = () => {
      const x = view.getFloat32(pos, true);
      pos += 4;
      return x;
    };
    const origin = [f32(), f32(), f32()];
    const size = paths + dots,
      xyz = new Float32Array(size * 3);
    const owner = new Uint16Array(size),
      parent = new Int32Array(paths),
      r = new Float32Array(paths);
    const drop = new Float32Array(paths),
      gain = new Float32Array(size);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 3; j++) xyz[3 * i + j] = f32();
      owner[i] = i;
      parent[i] = t.parent[i];
      r[i] = t.radius[i];
      drop[i] = 1;
    }
    for (let i = n; i < size; i++) {
      if (i < paths) {
        parent[i] = u16();
        ensure(parent[i] < i);
        owner[i] = owner[parent[i]];
        r[i] = u16() / 10;
      } else {
        owner[i] = u16();
        ensure(owner[i] < n);
      }
      xyz[3 * i] = 2 * u16() - 5000;
      xyz[3 * i + 1] = 2 * u16() - 1000;
      xyz[3 * i + 2] = 2 * u16() - 2000;
      if (i < paths) drop[i] = u16() / 65535;
      gain[i] = 2 ** (u16() / 2048 - 32);
    }
    ensure(pos === view.byteLength && origin.every(Number.isFinite) && xyz.every(Number.isFinite));
    return { origin, xyz, r, parent, owner, drop, gain, paths, dots, size };
  }

  function solve(t, { inlet = 115, selected = 0, scale = 1 } = {}) {
    ensure(
      valid(inlet, 85, 135) &&
        Number.isInteger(selected) &&
        valid(selected, 0, t.n - 1) &&
        valid(scale, 0.3, 1.3),
    );
    const n = t.n,
      g = vector(n),
      load = t.g.slice();
    const flow = vector(n),
      head = vector(n),
      pressure = vector(n),
      tail = vector(n);
    const changed = resistance(t.radius[selected] * scale, t.length[selected]);
    for (let i = n - 1; i >= 0; i--) {
      const r = i === selected ? changed : t.base[i];
      g[i] = load[i] / (1 + r * load[i]);
      if (i) load[t.parent[i]] += g[i];
    }
    let second = 0,
      equal = 0;
    for (let i = 0; i < n; i++) {
      flow[i] = g[i] * (i ? head[t.parent[i]] : (inlet - outlet) * drive);
      head[i] = flow[i] / load[i];
      pressure[i] = outlet + head[i] / drive;
      tail[i] = head[i] * t.g[i];
      const sq = (tail[i] / flow[0]) ** 2;
      second += t.squares[i] * sq;
      if (t.hidden[i]) equal += sq / t.hidden[i];
    }
    const total = flow[0],
      cv = (x) => Math.sqrt(Math.max(0, x * D.leaves - 1));
    return {
      inlet,
      selected,
      scale,
      flow,
      head,
      pressure,
      tail,
      total,
      cv: cv(second),
      equalCV: cv(equal),
      affine: total * slope + D.leaves * intercept,
    };
  }

  function below(sorted, limit) {
    let a = 0,
      b = sorted.length;
    while (a < b) {
      const m = (a + b) >>> 1;
      if (sorted[m] < limit) a = m + 1;
      else b = m;
    }
    return a;
  }

  // At fixed pressure these counts and excesses use both edges of every
  // logarithmic bin. This brackets bin rounding, not biological variation.
  function supply(t, field, share = 0.55) {
    ensure(valid(share, 0.5, 1));
    const delta = share - slope,
      threshold = intercept / delta;
    let low = 0,
      high = 0,
      lossLow = 0,
      lossHigh = 0;
    for (let i = 0; i < t.n; i++) {
      if (!t.hidden[i]) continue;
      if (t.hidden[i] === 1) {
        if (field.tail[i] < threshold) {
          const loss = intercept - delta * field.tail[i];
          low++;
          high++;
          lossLow += loss;
          lossHigh += loss;
        }
        continue;
      }
      const { tiny, offset, weights, prefix } = t.groups[i],
        h = field.head[i];
      const a = below(weights, threshold / (h * binRatio)),
        b = below(weights, threshold / h);
      low += tiny + a;
      high += tiny + b;
      lossLow += intercept * (tiny + a) - delta * h * (offset + binRatio * prefix[a]);
      lossHigh += intercept * (tiny + b) - delta * h * (offset + prefix[b]);
    }
    return {
      share,
      low,
      high,
      lossLow,
      lossHigh,
      count: (low + high) / 2,
      excess: (lossLow + lossHigh) / 2,
      bounded: field.affine - (lossLow + lossHigh) / 2,
    };
  }

  function decode(bytes) {
    ensure(
      D.format === 'hwm.kidney.v1' &&
        bytes.byteLength === D.coefficientBytes + D.supplyBytes + D.displayBytes,
    );
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const t = readCoefficients(view);
    t.groups = readSupply(t, view);
    t.display = readDisplay(t, view);
    t.baseField = solve(t);
    return t;
  }
  let tree, job;
  async function build() {
    const data = D.sourceData;
    if (typeof data === 'string') return decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
    if (!data.bytes && !(await data.refine())) throw new Error('kidney download');
    return decode(data.bytes);
  }
  async function prepare() {
    if (tree) return tree;
    job ||= build();
    try {
      tree = await job;
      return tree;
    } finally {
      job = null;
    }
  }
  S.Kidney = Object.freeze({ prepare, decode, resistance, solve, supply, outlet, terminal });
})(globalThis.HWMStudio);

/* Transport of an ideal mark under steady plug flow, up to the last arterial
 * edge. The terminal pressure load has no assigned volume or transit time. */
(function (S) {
  'use strict';
  const D = S.KidneyTimeData;
  function ensure(ok) {
    if (!ok) throw new RangeError('kidney arrival');
  }
  function decode(t, bytes) {
    ensure(
      D.format === 'hwm.kidney.time.v1' &&
        D.revision === S.KidneyData.revision &&
        D.atoms === 64 &&
        bytes.byteLength === D.modelBytes + D.displayBytes,
    );
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const volume = new Float64Array(t.n),
      multiplier = new Float64Array(D.entries);
    const ends = new Int32Array(t.n + 1);
    const visual = new Float64Array(t.display.size - t.n);
    let pos = 0;
    for (let i = 0; i < t.n; i++, pos += 8) {
      const n = t.hidden[i];
      volume[i] = view.getFloat64(pos, true);
      ensure(Number.isFinite(volume[i]) && (n ? volume[i] > 0 : volume[i] === 0));
      ends[i + 1] = ends[i] + (n > 1 ? D.atoms : n);
    }
    ensure(ends[t.n] === D.entries);
    for (let i = 0; i < t.n; i++) {
      let prior = 0;
      for (let j = ends[i]; j < ends[i + 1]; j++, pos += 4) {
        const q = 2 ** view.getFloat32(pos, true);
        ensure(Number.isFinite(q) && q > 0 && q >= prior);
        multiplier[j] = q;
        prior = q;
      }
    }
    ensure(pos === D.modelBytes);
    for (let j = 0; j < visual.length; j++, pos += 2) visual[j] = 2 ** (view.getUint16(pos, true) / 256 - 40);
    ensure(pos === view.byteLength);
    return { volume, multiplier, ends, visual };
  }
  function upper(a, start, end, x) {
    while (start < end) {
      const m = (start + end) >>> 1;
      if (a[m] <= x) start = m + 1;
      else end = m;
    }
    return start;
  }
  function clock(t, packet, f) {
    const { volume, multiplier, ends, visual, portion } = packet,
      n = t.n;
    const arrival = new Float64Array(t.display.size),
      speed = new Float64Array(n);
    const delay = new Float64Array(n),
      weight = new Float64Array(n);
    const groupMean = new Float64Array(n);
    const times = new Float64Array(multiplier.length);
    let capacity = 0;
    for (let i = 0; i < n; i++) {
      const radius = t.radius[i] * 0.001 * (i === f.selected ? f.scale : 1);
      const area = Math.PI * radius * radius,
        length = t.length[i] * 0.001;
      capacity += volume[i] + area * length * 0.001;
      speed[i] = (f.flow[i] * 1000) / (60 * area);
      delay[i] = length / speed[i];
      arrival[i] = (i ? arrival[t.parent[i]] : 0) + delay[i];
      if (!t.hidden[i]) continue;
      const start = ends[i],
        stop = ends[i + 1];
      weight[i] = f.tail[i] / f.total / (portion ? 1 : stop - start);
      groupMean[i] = arrival[i] + (volume[i] * 60) / f.tail[i];
      for (let j = start; j < stop; j++) times[j] = arrival[i] + multiplier[j] / f.head[i];
    }
    // Extra paths and the point sample are for the drawing only.
    for (let i = n; i < arrival.length; i++) {
      const j = t.display.owner[i];
      arrival[i] = arrival[j] + visual[i - n] / f.head[j];
    }
    function fraction(x) {
      ensure(x >= 0 && Number.isFinite(x));
      let result = 0;
      for (let i = 0; i < n; i++) {
        const a = ends[i],
          b = ends[i + 1];
        if (a === b || x < times[a]) continue;
        const end = times[b - 1] <= x ? b : upper(times, a, b, x);
        result += weight[i] * (portion ? portion[end - 1] : end - a);
      }
      return Math.min(1, result);
    }
    function quantile(p) {
      ensure(p > 0 && p < 1);
      let a = 0,
        b = 1;
      while (fraction(b) < p && b < 1e90) b *= 2;
      for (let j = 0; j < 41; j++) {
        const mid = 0.5 * (a + b);
        if (fraction(mid) >= p) b = mid;
        else a = mid;
      }
      return b;
    }
    // Bin once for a complete chart or for the locked numerical comparison.
    function cdf(grid, collapse = false) {
      const out = new Float64Array(grid.length);
      for (let i = 0; i < grid.length; i++)
        ensure(Number.isFinite(grid[i]) && grid[i] >= 0 && (!i || grid[i] > grid[i - 1]));
      function add(x, mass) {
        let a = 0,
          b = grid.length;
        while (a < b) {
          const m = (a + b) >>> 1;
          if (x <= grid[m]) b = m;
          else a = m + 1;
        }
        if (a < out.length) out[a] += mass;
      }
      for (let i = 0; i < n; i++)
        if (weight[i] > 0) {
          if (collapse) add(groupMean[i], f.tail[i] / f.total);
          else
            for (let j = ends[i]; j < ends[i + 1]; j++) {
              const share = portion ? portion[j] - (j === ends[i] ? 0 : portion[j - 1]) : 1;
              add(times[j], weight[i] * share);
            }
        }
      for (let i = 1; i < out.length; i++) out[i] = Math.min(1, out[i - 1] + out[i]);
      return out;
    }
    return { arrival, delay, speed, capacity, mean: (60 * capacity) / f.total, fraction, cdf, quantile };
  }
  let ready, job;
  async function build(t) {
    const data = D.sourceData;
    if (typeof data === 'string')
      return decode(
        t,
        Uint8Array.from(atob(data), (c) => c.charCodeAt(0)),
      );
    if (!data.bytes && !(await data.refine())) throw new Error('arrival clock download');
    return decode(t, data.bytes);
  }
  async function prepare(t) {
    if (ready) return ready;
    job ||= build(t);
    try {
      ready = await job;
      return ready;
    } finally {
      job = null;
    }
  }
  S.KidneyTime = Object.freeze({ decode, prepare, clock });
})(globalThis.HWMStudio);

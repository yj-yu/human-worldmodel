/* IBC movement contrasts. All positions and threshold decisions stay
 * on the published 1.5 mm lattice. These are independent of the T1 grid. */
(function (S) {
  'use strict';
  const D = S.MotorData,
    g = D.grid,
    [X, Y, Z] = g.shape,
    plane = X * Y,
    count = plane * Z;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const ijk = (id) => [id % X, Math.floor(id / X) % Y, Math.floor(id / plane)];
  const index = (p) => p[0] + p[1] * X + p[2] * plane;
  const snap = (p) => g.shape.map((d, i) => clamp(Math.round(p[i]), 0, d - 1));
  const mm = (p) => g.origin.map((x, i) => x + p[i] * g.spacing);
  const mate = (t) => (t < 4 ? t ^ 1 : -1);
  const active = (s) => (s.pair && mate(s.task) >= 0 ? [s.task, mate(s.task)] : [s.task]);
  const colors = ['#ffac5c', '#62eed0', '#ff82a5', '#8ebaff', '#df9cff'];
  function position(source, id, threshold) {
    const n = source.coverage[id];
    return {
      n,
      rows: source.tasks.map((task) => {
        const z = task.value[id],
          support = task.agreement[id];
        return { z, above: z >= threshold, positive: support & 15, two: support >> 4 };
      }),
    };
  }
  function decode(blocks) {
    if (blocks.length !== 6 || blocks[0].length * 2 !== count) throw Error('Motor mask length');
    const coverage = new Uint8Array(count);
    let total = 0;
    for (let i = 0; i < count; i++) {
      const n = (blocks[0][i >> 1] >> ((i & 1) * 4)) & 15;
      if (n > g.participants) throw Error('Motor mask count');
      coverage[i] = n;
      if (n === g.participants) total++;
    }
    if (total !== g.support) throw Error('Motor coverage');
    const tasks = g.tasks.map(({ count: n, peak, region, peakMM }, j) => {
      const raw = blocks[j + 1];
      if (raw.length !== n * 7) throw Error('Motor grid length');
      const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
      const ids = new Uint32Array(n),
        value = new Uint16Array(count),
        agreement = new Uint8Array(count),
        xyz = new Float32Array(n * 3);
      let last = -1,
        above = 0,
        high = 0;
      for (let i = 0; i < n; i++) {
        const id = view.getUint32(4 * i, true),
          z = view.getUint16(4 * n + 2 * i, true),
          votes = raw[6 * n + i];
        if (
          id <= last ||
          coverage[id] !== g.participants ||
          z < g.minimum ||
          (votes & 15) > 12 ||
          (votes & 15) < 6 ||
          votes >> 4 > (votes & 15)
        )
          throw Error('Invalid motor cell');
        last = id;
        ids[i] = id;
        value[id] = z;
        agreement[id] = votes;
        above += Number(z >= 200);
        high = Math.max(high, z);
        xyz.set(mm(ijk(id)), i * 3);
      }
      if (above !== region || value[peak] !== high || mm(ijk(peak)).some((x, i) => x !== peakMM[i]))
        throw Error('Motor coordinate check');
      return { ids, xyz, value, agreement };
    });
    return { coverage, tasks };
  }
  let cache;
  function load() {
    return (cache ??= Promise.all(D.fields.map(S.NeuroMRI.unpack))
      .then(decode)
      .catch((err) => {
        cache = null;
        throw err;
      }));
  }
  // Construct the common support, padded on all six sides. The contour is
  // for orientation only. Surface lighting cannot change eligibility.
  function envelope(install, coverage, grid, step) {
    if (grid.reference) {
      const space = { NeuroMRI: { size: grid.shape, origin: grid.origin } };
      install(space);
      return space.NeuroMesh.make(coverage, grid.level, step);
    }
    const [X, Y, Z] = grid.shape,
      A = X + 2,
      B = Y + 2,
      C = Z + 2;
    const field = new Uint8Array(A * B * C);
    for (let k = 0, i = 0; k < Z; k++)
      for (let j = 0; j < Y; j++) {
        let u = ((k + 1) * B + j + 1) * A + 1;
        for (let x = 0; x < X; x++, i++, u++) if (coverage[i] === grid.participants) field[u] = 255;
      }
    const local = { NeuroMRI: { size: [A, B, C], origin: [-1, -1, -1] } };
    install(local);
    const shape = local.NeuroMesh.make(field, 127.5, step);
    for (let i = 0; i < shape.vertices.length; i += 8)
      for (let j = 0; j < 3; j++)
        shape.vertices[i + j] = grid.origin[j] + shape.vertices[i + j] * grid.spacing;
    return shape;
  }
  function contour(coverage, receive, fail, reference = false) {
    const grid = reference
      ? { reference, shape: S.NeuroMRI.size, origin: S.NeuroMRI.origin, level: S.NeuroBuilder.level.t1 }
      : g;
    const preview = reference ? 3 : 2;
    let worker,
      closed = false,
      timer;
    const stop = () => {
      worker?.terminate();
      worker = null;
    };
    function fallback(step = preview) {
      stop();
      if (closed) return;
      timer = setTimeout(() => {
        if (closed) return;
        try {
          receive(envelope(S.NeuroMesh.install, coverage, grid, step));
          if (step > 1 && !closed) fallback(1);
        } catch (e) {
          fail(e);
        }
      }, 0);
    }
    try {
      const script =
        'self.onmessage=({data})=>{const make=(' +
        envelope +
        ');const install=(' +
        S.NeuroMesh.install +
        ');for(const step of [data.preview,1]){const mesh=make(install,data.mask,data.grid,step);self.postMessage(mesh,[mesh.vertices.buffer,mesh.indices.buffer]);}}';
      const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
      try {
        worker = new Worker(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      worker.onmessage = (e) => {
        if (closed) return;
        receive(e.data);
        if (e.data.step === 1) stop();
      };
      worker.onerror = (e) => {
        e.preventDefault();
        fallback();
      };
      worker.postMessage({ grid, mask: coverage, preview });
    } catch {
      fallback();
    }
    return () => {
      closed = true;
      stop();
      clearTimeout(timer);
    };
  }
  function rows(data, s) {
    const lines = [
      'ibc_collection,task,i_ras,j_ras,k_ras,x_mm,y_mm,z_mm,median_z_floor_0_01,n_positive,n_z_at_least_2,n_observed,threshold_z,selected',
    ];
    for (const t of active(s)) {
      const q = data.tasks[t];
      for (const id of q.ids) {
        if (q.value[id] < s.threshold) continue;
        const p = ijk(id),
          support = q.agreement[id];
        lines.push(
          [
            2138,
            g.tasks[t].id,
            ...p,
            ...mm(p),
            (q.value[id] / 100).toFixed(2),
            support & 15,
            support >> 4,
            data.coverage[id],
            (s.threshold / 100).toFixed(2),
            Number(id === index(s.point)),
          ].join(','),
        );
      }
    }
    return lines.join('\r\n') + '\r\n';
  }
  S.MotorMaps = Object.freeze({
    g,
    colors,
    clamp,
    ijk,
    index,
    snap,
    mm,
    mate,
    active,
    position,
    decode,
    load,
    contour,
    rows,
    envelope,
  });
})(globalThis.HWMStudio);

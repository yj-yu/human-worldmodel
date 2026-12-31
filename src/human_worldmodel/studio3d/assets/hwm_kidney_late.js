/* Eight cells per halving of the last eighth of the arrival distribution.
   Repeated quantiles share one time and the cumulative weight at the run end. */
(function (S) {
  'use strict';
  const D = S.KidneyLateData;
  function check(ok) {
    if (!ok) throw new RangeError('late transit weight');
  }
  function decode(t, base, bytes) {
    check(
      bytes.length === D.bytes &&
        D.revision === S.KidneyTimeData.revision &&
        D.format === 'hwm.kidney.late.v1',
    );
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let size = D.entries;
    for (const n of t.hidden) size += n > 1 ? 56 : n;
    const ends = new Int32Array(t.n + 1),
      multiplier = new Float64Array(size),
      portion = new Float64Array(size);
    const cumulative = new Float64Array(202);
    for (let i = 0; i <= 200; i++) cumulative[i] = 1 - 2 ** (-3 - (i >> 3)) * (1 - (i % 8) / 16);
    cumulative[201] = 1;
    let p = 0,
      j = 0;
    for (let i = 0; i < t.n; i++) {
      const n = t.hidden[i];
      const a = base.ends[i];
      if (n === 1) {
        multiplier[j] = base.multiplier[a];
        portion[j++] = 1;
      } else if (n > 1) {
        for (let z = 0; z < 56; z++) {
          multiplier[j] = base.multiplier[a + z];
          portion[j++] = (z + 1) / 64;
        }
        const runs = view.getUint8(p++);
        let last = 0;
        for (let z = 0; z < runs; z++) {
          const end = view.getUint8(p++);
          const when = 2 ** view.getFloat32(p, true);
          p += 4;
          check(end > last && end <= 201 && when >= multiplier[j - 1] && Number.isFinite(when));
          multiplier[j] = when;
          portion[j++] = cumulative[end];
          last = end;
        }
        check(last === 201);
      }
      ends[i + 1] = j;
    }
    check(j === size && p === D.bytes);
    return { ...base, ends, multiplier, portion };
  }
  let packet, pending;
  async function build(t) {
    const data = D.sourceData;
    const base = await S.KidneyTime.prepare(t);
    if (typeof data === 'string')
      return decode(
        t,
        base,
        Uint8Array.from(atob(data), (c) => c.charCodeAt(0)),
      );
    if (!data.bytes && !(await data.refine())) throw new Error('late arrival download');
    return decode(t, base, data.bytes);
  }
  async function prepare(t) {
    if (packet) return packet;
    pending ||= build(t);
    try {
      packet = await pending;
      return packet;
    } finally {
      pending = null;
    }
  }
  S.KidneyLate = Object.freeze({ decode, prepare });
})(globalThis.HWMStudio);

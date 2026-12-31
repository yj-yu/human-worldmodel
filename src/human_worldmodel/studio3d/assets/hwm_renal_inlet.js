/* A separate, periodic renal pulse experiment. Right then left throughout,
 * as in Keegan Figure 3. The main network defaults are unchanged.
 * See tools/evidence/RENAL_INLET_PLAN.md for the fixed comparisons. */
(function (S) {
  'use strict';
  const P = S.PulseWave,
    tau = 2 * Math.PI;
  const ids = Object.freeze([38, 36]);
  const hr = 70,
    stroke = 72,
    station = 15,
    reference = Object.freeze([55, 128, 342, 1.5]);
  const diameter = Math.sqrt((4 * (((413 / 60) * 1000) / 253.5)) / Math.PI),
    share = 826 / (stroke * hr);
  const fixed = Object.freeze({ hr, stroke, station, diameter, share, reference });
  function inlet(events = reference, rate = hr) {
    if (!Array.isArray(events) || events.length !== 4) throw RangeError('Ejection times');
    const [open, peak, close, a] = events;
    if (
      ![open, peak, close, a, rate].every(Number.isFinite) ||
      !(open >= 0 && peak > open && close > peak && close * rate < 60000 && rate > 0 && a >= 0.5 && a <= 4)
    )
      throw RangeError('Ejection times');
    const b = (a * (close - peak)) / (peak - open);
    const size = 1024,
      h = P.harmonics;
    const mass = new Float64Array(size);
    let sum = 0;
    for (let k = 0; k < size; k++) {
      const t = (k + 0.5) / size;
      mass[k] = t ** a * (1 - t) ** b;
      sum += mass[k];
    }
    if (!(sum > 0)) throw RangeError('Inlet mass');
    const spectrum = [[1, 0]];
    for (let j = 1; j <= h; j++) {
      const omega = (tau * j * rate) / 60000;
      let c = 0,
        s = 0;
      for (let k = 0; k < size; k++) {
        const ang = omega * (open + ((close - open) * (k + 0.5)) / size);
        c += mass[k] * Math.cos(ang);
        s -= mass[k] * Math.sin(ang);
      }
      const z = (Math.PI * j) / (h + 1),
        weight = (Math.sin(z) / z) ** 2 / sum;
      spectrum.push([weight * c, weight * s]);
    }
    return spectrum;
  }
  const position = (segment, mm = station) => {
    const u = mm / 1000 / segment.length;
    if (!Number.isFinite(u) || u < 0 || u > 1) throw RangeError('Position');
    return u;
  };
  function size(segment, mm = station) {
    const v = position(segment, mm);
    return 1000 * (segment.d0 + (segment.d1 - segment.d0) * v);
  }
  function geometry({ speed = 1, width = null, fraction = null } = {}) {
    let model = P.tree(speed);
    if (width !== null) {
      if (!Number.isFinite(width) || width < 3.5 || width > 8) throw RangeError('Renal diameter');
      model = P.tree(speed, 0.015, width / size(model.rows[ids[0]]));
    }
    if (fraction === null) return { model, ratio: 1 };
    if (!Number.isFinite(fraction) || fraction < 0.07 || fraction > 0.4) throw RangeError('Renal fraction');
    // Scale the two total resistances, not the computed flows. Bisection
    // uses only the zero frequency, independently of timing and compliance.
    const scaled = (r) => P.scaleLoad(P.scaleLoad(model, ids[0], r), ids[1], r);
    const total = (r) => {
      const flows = P.meanFractions(scaled(r));
      return flows[ids[0]] + flows[ids[1]];
    };
    let lo = 1 / 16,
      hi = 16;
    if (total(lo) < fraction || total(hi) > fraction) throw RangeError('Resistance bracket');
    for (let it = 0; it < 44; it++) {
      const mid = (lo + hi) / 2;
      if (total(mid) > fraction) lo = mid;
      else hi = mid;
    }
    const ratio = (lo + hi) / 2;
    return { model: scaled(ratio), ratio };
  }
  function sample(beat, side, ms, mm = station) {
    if ((side !== 0 && side !== 1) || !Number.isFinite(ms)) throw RangeError('Renal sample');
    const segment = beat.model.rows[ids[side]],
      u = position(segment, mm);
    const diameter = size(segment, mm),
      area = (Math.PI * diameter ** 2) / 4;
    const { flow, mean, delta } = beat.at(segment.id, u, (ms * beat.hr) / 60000);
    return { velocity: (1000 * flow) / area, flow, mean, delta, area, diameter };
  }
  function solve({ events = reference, rate = hr, volume = stroke, ...params } = {}) {
    const { model, ratio } = geometry(params);
    const beat = P.response(model, rate, volume, events === null ? undefined : inlet(events, rate));
    return { beat, ratio, at: (side, ms, mm) => sample(beat, side, ms, mm) };
  }
  S.RenalInlet = Object.freeze({ ids, fixed, inlet, geometry, position, sample, size, solve });
})(globalThis.HWMStudio);

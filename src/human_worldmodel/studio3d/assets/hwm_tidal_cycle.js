/* Pause the day and inspect one symmetric volume excursion at two different
 * minutes. The dry gas budget stays in Gas. Never use the time of a forced
 * spirometry effort or its learned forecast to set the breathing cycle. */
(function (S) {
  'use strict';
  function describe(run, minute, options, net) {
    const gas = S.Gas.frame(run, minute);
    const { breath, tidal } = gas;
    const tag = S.AirwayTag.prepare(net, tidal, options);
    function at(phase) {
      const value = S.Gas.at(gas, phase);
      const flow = phase === 0 || phase === breath.inspiratory || phase === 1 ? 0 : value.rate / 1000;
      const tagState = tag.at(value.volume, value.rising, flow);
      return {
        volume: value.volume / 1000,
        flow,
        seconds: value.seconds,
        rising: value.rising,
        tag: tagState,
        transport: tagState.transport,
      };
    }
    return { minute, gas, breath, tag, at };
  }
  function create(run, minute, reference, options = {}, net = S.AirwayTag.central()) {
    const current = describe(run, minute, options, net);
    const prior = describe(run, reference, options, net);
    const { seconds, inspiratory } = current.breath;
    const shares = net.tree.cal.shares;
    function frame(s) {
      if (!Number.isFinite(s) || s < 0 || s > seconds + 1e-8) throw RangeError('Outside the breath');
      const raw = Math.min(1, s / seconds);
      const phase = Math.abs(raw - inspiratory) < 1e-12 ? inspiratory : raw;
      const sample = current.at(phase);
      const ml = 1000 * sample.volume;
      return {
        phase,
        sample,
        prior: prior.at(phase),
        volume: Math.min(S.Lung.LIMIT, ml),
        clipped: ml > S.Lung.LIMIT,
      };
    }
    function station(result) {
      const a = result.focus;
      if (!a || !net.tree.nodes[a.id]) return null;
      const t = result.inside?.cam.at.t ?? result.station?.t ?? 1;
      const node = net.tree.nodes[a.id];
      const fraction = result.sample.tag.section(a.id, t);
      return { fraction, weight: node.weight, flow: result.sample.flow * node.weight };
    }
    return { current, prior, seconds, inspiratory, frame, shares, station };
  }
  function peak(run) {
    const values = run.data.ventilation;
    let i = 0;
    for (let k = 1; k <= run.n; k++) if (values[k] > values[i]) i = k;
    return i;
  }
  S.TidalCycle = Object.freeze({ create, peak });
})(globalThis.HWMStudio);

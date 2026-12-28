/* Volumetric turnover in the entire pulmonary capillary bed.
 * See tools/evidence/PULMONARY_TRANSIT.md. The geometry of the example
 * tube never enters the equations. No cell velocity or saturation fit. */
(function (S) {
  'use strict';

  // Bouwsema, Tedjasaputra & Stickland (2017), tables 1 and 2, figure 1.
  // Two groups of 16. At each workload the input is a pair of group means
  // for cardiac output (L/min) and pulmonary capillary blood volume (mL).
  // Figure estimates are rounded to mL. No matching to a user by sex.
  const stages = [
    [7.1, 7.2, 89.3, 76],
    [10.6, 11.4, 101, 77],
    [13.8, 14.2, 109, 88],
    [16.9, 17, 124, 103],
    [20.1, 19.7, 137, 114],
  ];
  const anchors = Object.freeze(
    stages.map(([qa, qb, va, vb]) =>
      Object.freeze({
        q: (qa + qb) / 2,
        vc: (va + vb) / 2,
      }),
    ),
  );
  function reference(q) {
    if (!Number.isFinite(q) || q <= 0) throw RangeError('pulmonary flow');
    if (q <= anchors[0].q) return anchors[0].vc;
    for (let i = 1; i < anchors.length; i++) {
      const a = anchors[i - 1],
        b = anchors[i];
      if (q <= b.q) return a.vc + ((q - a.q) / (b.q - a.q)) * (b.vc - a.vc);
    }
    return anchors[anchors.length - 1].vc;
  }

  // Parallel vessels share the total cardiac output. T = Vc / Q for a
  // well-defined volume and steady throughput. The gas differences are
  // algebraic requirements at steady state, never direct blood samples.
  function frame(q, volumePct, pulse, gas) {
    const base = reference(q);
    if (![pulse, volumePct].every((x) => Number.isFinite(x) && x > 0))
      throw RangeError('pulmonary volume or pulse');
    const vc = (base * volumePct) / 100;
    const rate = (q * 1000) / 60;
    const seconds = vc / rate;
    const edge = q < anchors[0].q ? 'low' : q > anchors[anchors.length - 1].q ? 'high' : '';
    return {
      q,
      base,
      vc,
      rate,
      seconds,
      edge,
      beats: (seconds * pulse) / 60,
      stroke: (1000 * q) / pulse,
      o2: gas ? gas.u / (10 * q) : null, // arterial minus mixed venous, mL/dL
      co2: gas ? gas.c / (10 * q) : null, // mixed venous minus arterial, mL/dL
    };
  }
  function at(bed, phase) {
    if (!Number.isFinite(phase) || phase < 0 || phase > 1) throw RangeError('pulmonary phase');
    const blood = bed.vc * phase;
    // Volume exchanged across the entire bed over this interval. These
    // amounts are not the changing contents of a single cell along its path.
    return {
      phase,
      seconds: phase * bed.seconds,
      blood,
      beats: phase * bed.beats,
      uptake: bed.o2 === null ? null : (blood * bed.o2) / 100,
      output: bed.co2 === null ? null : (blood * bed.co2) / 100,
    };
  }
  function csv(row) {
    const bed = row.bed,
      lines = [
        'source,minute,model,phase,elapsed_s,blood_ml,beats,oxygen_uptake_ml,co2_output_ml,flow_l_min,capillary_ml,turnover_s,required_av_o2_ml_dl,required_va_co2_ml_dl,reference_edge,valid_mix,whole_body_l_min,capillary_reference_ml,pulse_bpm',
      ];
    for (let n = 0; n <= 100; n++) {
      const p = at(bed, n / 100);
      lines.push(
        [
          'simulation',
          row.t,
          row.method,
          p.phase,
          p.seconds,
          p.blood,
          p.beats,
          p.uptake,
          p.output,
          bed.q,
          bed.vc,
          bed.seconds,
          bed.o2,
          bed.co2,
          bed.edge,
          Number(!!row.flow),
          row.minuteFlow,
          bed.base,
          row.pulse,
        ].join(','),
      );
    }
    return lines.join('\r\n') + '\r\n';
  }
  S.GasTransit = Object.freeze({ anchors, reference, frame, at, csv });
})(globalThis.HWMStudio);

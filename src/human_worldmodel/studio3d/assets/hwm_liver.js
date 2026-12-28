/* The five protein strata are equal-person summaries. No organ rate is
 * inferred from protein abundance. The body clock uses the existing ledger. */
(function (S) {
  'use strict';
  const data = S.LiverData;
  const { clamp } = S.Math;
  const modes = ['lobule', 'vessels', 'sinusoid', 'cell', 'glycogen'];
  const keys = data.panel.map((k) => k.toLowerCase());
  const routes = ['#world/liver', ...[...modes.slice(1), ...keys].map((k) => '#world/liver/' + k)];
  // Units are micrometres and seconds. Published references, uncertainty
  // and explicit visual simplifications are documented in tools/atlas/LIVER.md.
  const anatomy = Object.freeze({ radius: 595, diameter: 8.8, spacing: 22.6, speed: 970, unitFlow: 58.2 });
  const names = [
    ['글루타민 합성효소', 'Glutamine synthetase'],
    ['사이토크롬 P450 2E1', 'Cytochrome P450 2E1'],
    ['사이토크롬 P450 1A2', 'Cytochrome P450 1A2'],
    ['사이토크롬 P450 3A4', 'Cytochrome P450 3A4'],
    ['카바모일인산 합성효소 1', 'Carbamoyl phosphate synthetase 1'],
    ['아르기니노숙신산 합성효소 1', 'Argininosuccinate synthase 1'],
    ['아르기니노숙신산 분해효소', 'Argininosuccinate lyase'],
    ['히스티딘 암모니아 분해효소', 'Histidine ammonia-lyase'],
  ];
  function bin(s) {
    if (!Number.isFinite(s) || s < 0 || s > 1) throw RangeError('liver-position');
    return Math.min(4, Math.floor(s * 5));
  }
  function abundance(zone, marker) {
    const v = data.bins[zone]?.levels[marker];
    return v?.n >= 5 ? v : null;
  }
  const profile = (zone) => data.panel.map((_, i) => abundance(zone, i)?.mean ?? null);
  function estimate(values) {
    if (!Array.isArray(values) || values.length !== data.panel.length) throw RangeError('liver-panel');
    const f = data.fit;
    const terms = f.slope.map((b, j) => {
      const v = values[j];
      if (v === null || !f.scale[j]) return 0;
      if (!Number.isFinite(v)) throw RangeError('liver-intensity');
      return (b * (v - f.center[j])) / f.scale[j];
    });
    const raw = f.intercept + terms.reduce((a, b) => a + b);
    return { terms, raw, value: clamp(raw, 0, 1) };
  }
  function balance(run) {
    const ledger = S.TractView.metabolism(run),
      mass = ledger.mass;
    const fraction = S.Dynamics.systemicFraction;
    function read(minute) {
      if (!Number.isInteger(minute) || minute < 0 || minute > run.n) throw RangeError('liver-minute');
      const systemic = mass.systemic[minute],
        absorbed = mass.absorbed[minute];
      const rate = mass.systemicRate[minute];
      return {
        minute,
        glucose: run.data.glucose[minute],
        consumed: mass.consumed[minute],
        stomach: mass.stomach[minute],
        bowel: mass.intestine[minute],
        absorbed,
        systemic,
        other: absorbed - systemic,
        rate,
        uptake: rate / fraction,
        unassignedRate: rate / fraction - rate,
        // Rates use the current bowel pool. The amount in the preceding
        // interval comes from the integrator, not a rectangle under that rate.
        interval: minute ? systemic - mass.systemic[minute - 1] : 0,
      };
    }
    const curve = Array.from({ length: run.n + 1 }, (_, i) => read(i));
    const peak = curve.reduce((a, b) => (a.rate >= b.rate ? a : b));
    return { read, curve, peak, fraction };
  }
  function csv() {
    const out = [
      [
        's_min',
        's_max',
        'protein',
        'detected_people',
        'detected_cells',
        'local_log2_mean',
        'person_sd',
        'image_mean_s',
        'oof_shared_mean_s',
        'oof_shared_mae',
        'oof_local_mean_s',
        'oof_local_mae',
      ],
    ];
    for (const [z, b] of data.bins.entries()) {
      for (const [j, p] of data.panel.entries()) {
        const m = abundance(z, j),
          e = b.estimates;
        out.push([
          z / 5,
          (z + 1) / 5,
          p,
          m?.n,
          m?.cells,
          m?.mean,
          m?.sd,
          b.observed.mean,
          e.shared.mean,
          e.shared.mae,
          e.local.mean,
          e.local.mae,
        ]);
      }
    }
    return out.map((r) => r.join(',')).join('\r\n') + '\r\n';
  }
  function budgetCsv(run, book) {
    const labels = {
      glucose: 'glucose_mg_dL',
      consumed: 'consumed_g',
      stomach: 'stomach_g',
      bowel: 'small_bowel_g',
      absorbed: 'absorbed_g',
      systemic: 'systemic_g',
      other: 'unassigned_g',
      rate: 'instant_systemic_g_min',
      uptake: 'instant_uptake_g_min',
      unassignedRate: 'instant_unassigned_g_min',
      interval: 'systemic_in_last_minute_g',
    };
    const rows = [['minute', 'clock_minutes_since_midnight', ...Object.values(labels)]];
    for (const v of book.curve)
      rows.push([
        v.minute,
        (run.start + v.minute) % 1440,
        ...Object.keys(labels).map((k) => +v[k].toFixed(10)),
      ]);
    return rows.map((r) => r.join(',')).join('\r\n') + '\r\n';
  }
  S.Liver = Object.freeze({
    data,
    modes,
    names,
    keys,
    routes,
    anatomy,
    bin,
    abundance,
    profile,
    estimate,
    balance,
    csv,
    budgetCsv,
  });
})(globalThis.HWMStudio);

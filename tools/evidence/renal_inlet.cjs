/* Serialize unit-harmonic responses for the exploratory MRI comparison.
 * Each spectrum can then be applied without another network solve. */
'use strict';
const S = (globalThis.HWMStudio = {});
for (const k of ['lv_data', 'lv', 'pulse_data', 'pulse_wave', 'renal_inlet'])
  require('../../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
const R = S.RenalInlet,
  P = S.PulseWave;
const { hr, stroke, reference, diameter, share, station } = R.fixed;
const time = Array.from({ length: 61 }, (_, i) => 50 + i * 10);
const impulse = Array.from({ length: P.harmonics + 1 }, () => [1, 0]);
const both = { width: diameter, fraction: share };
const raw = {
  rootCMR: { events: null, mm: 0 },
  cmr: { events: null },
  ultrasound: {},
  width: { width: diameter },
  load: { fraction: share },
  targetCMR: { ...both, events: null },
  target: { ...both },
  targetRoot: { ...both, mm: 0 },
  icg: { ...both, events: [97.74, 170.74, 384.74, 1.5] },
  slow: { ...both, speed: 0.75 },
  fast: { ...both, speed: 1.25 },
  limit: { ...both, events: [0, 73, 287, 1.5] },
};
function checks(beat, events) {
  const n = 4096;
  let outside = 0,
    lost = 0,
    maximum = -Infinity,
    tPeak = 0,
    total = 0;
  for (let i = 0; i < n; i++) {
    const p = (i + 0.5) / n,
      ms = (p * 60000) / hr;
    const v = beat.at(1, 0, p).flow,
      mass = (60 * v) / (n * hr);
    total += mass;
    if (ms < events[0] || ms > events[1]) outside += Math.abs(mass);
    if (mass < 0) lost -= mass;
    if (v > maximum) {
      maximum = v;
      tPeak = ms;
    }
  }
  let pressure = 0,
    split = 0,
    volume = 0;
  for (const row of beat.model.rows.slice(1)) {
    if (row.load) {
      volume += (beat.q[row.end * beat.width] * 60) / hr;
      continue;
    }
    const [l, r] = row.children.map((v) => beat.model.rows[v].first * beat.width);
    for (let i = 0; i < beat.width; i++) {
      const j = row.end * beat.width + i;
      split = Math.max(split, Math.abs(beat.q[j] - beat.q[l + i] - beat.q[r + i]));
      pressure = Math.max(pressure, Math.abs(beat.p[j] - beat.p[l + i]), Math.abs(beat.p[j] - beat.p[r + i]));
    }
  }
  if (Math.max(Math.abs(total - stroke), Math.abs(volume - stroke), split, pressure) > 1e-7)
    throw RangeError('Conservation check');
  return { total, volume, outside, lost, maximum, tPeak, pressure, split };
}
function run(params, mm = params.mm ?? station) {
  const r = R.solve(params);
  const { events = reference } = params;
  const interval = events === null ? [0, (60000 * S.Ventricle.peak) / hr] : [events[0], events[2]];
  return {
    ratio: r.ratio,
    sites: R.ids.map((id, s) => {
      const { mean, area, diameter } = r.at(s, 0, mm);
      let ms = -1,
        peak = -Infinity;
      for (let k = 0; k < 60000 / hr; k++) {
        const v = r.at(s, k, mm).velocity;
        if (v > peak) {
          ms = k;
          peak = v;
        }
      }
      return { id, mm, meanFlow: mean * 60, area, diameter, ms, peak, meanSpeed: (1000 * mean) / area };
    }),
    inputs: params,
    boundaries: interval,
    check: checks(r.beat, interval),
    curves: [0, 1].map((s) => time.map((t) => r.at(s, t, mm).velocity)),
  };
}
function unit(width, fraction, speed) {
  const { model, ratio } = R.geometry({ width, fraction, speed });
  const b = P.response(model, hr, stroke, impulse);
  const transfer = R.ids.map((id) => {
    const row = model.rows[id],
      u = R.position(row),
      v = u * row.n;
    const k = Math.floor(v),
      s = v - k,
      i = (row.first + k) * b.width;
    const area = (Math.PI * R.size(row) ** 2) / 4;
    return Array.from(
      { length: b.width },
      (_, j) => (1000 / area) * ((1 - s) * b.q[i + j] + s * b.q[i + b.width + j]),
    );
  });
  return { params: [width, fraction, speed], transfer, ratio };
}
if (process.argv[2] === 'replay') {
  let args = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
  process.stdout.write(JSON.stringify(args.map((p) => run(p))) + '\n');
} else {
  const fixed = Object.fromEntries(Object.entries(raw).map(([k, p]) => [k, run(p)]));
  const spectra = [],
    networks = [];
  for (const open of [0, 42, 55, 68])
    for (const peak of [73, 106, 128, 150])
      for (const close of [312, 342, 372])
        for (const power of [1, 1.5, 2]) {
          const events = [open, peak, close, power];
          spectra.push({ events, spectrum: R.inlet(events) });
        }
  for (const width of [4.8, 5.2, 5.6, 6.0, 6.4])
    for (const fraction of [0.14, 0.17, 0.2, 0.23, 0.26])
      for (const speed of [0.8, 1, 1.2]) networks.push(unit(width, fraction, speed));
  process.stdout.write(
    JSON.stringify({ constants: R.fixed, segments: S.PulseData, time, fixed, spectra, networks }) + '\n',
  );
}

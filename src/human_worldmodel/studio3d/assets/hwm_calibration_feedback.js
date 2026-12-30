/* Per-recording ridge updates and range calibration. This code uses the
 * frozen issue / arrival order in SensorReplay. No personal weights leave
 * the request. See tools/evidence/PERSONAL_FEEDBACK_PLAN.md. */
(function (S) {
  'use strict';
  const R = S.SensorReplay,
    C = S.CalibratedSensors;
  function insert(values, score) {
    let lo = 0,
      hi = values.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (values[mid] <= score) lo = mid + 1;
      else hi = mid;
    }
    values.splice(lo, 0, score);
  }
  function ratio(sorted) {
    const j = Math.ceil(0.9 * sorted.length) - 1;
    return Math.max(0.5, Math.min(2, sorted[j]));
  }
  // Re-score an as-issued forecast only with the outcome of that forecast.
  // Delays are per signal, so an earlier bin may be scored later.
  function calibrate(state, curves, arm, through) {
    const archive = new Map();
    const fixed = S.CalibrationData.scales.blind.gru;
    const widths = (f, i, k) => {
      if (arm === 'gru') return [fixed[i][k], fixed[i][k]];
      const raw = curves.get(f.at);
      return [raw.point[i][k] - raw.lower[i][k], raw.upper[i][k] - raw.point[i][k]];
    };
    const shifted = state.frames.map((frame) => {
      const point = frame.linear;
      const empty = () => point.map(() => [0, 0]);
      const out = {
        local: true,
        mode: 'blind',
        arm,
        baseline: frame.fixed,
        point,
        lower: empty(),
        upper: empty(),
        prior: frame.prior,
        outside: S.WorldRollout.outsideChannels(point, frame.fixed),
      };
      archive.set(through + frame.at, out);
      return out;
    });
    for (let i = 0; i < C.horizon; i++) {
      for (const k of [0, 1]) {
        const queue = [];
        for (const frame of state.frames) {
          const time = frame.at + (i + 1) * C.step;
          const received = state.received.get(time);
          if (received?.pair[k] == null) continue;
          const delta = received.pair[k] - frame.linear[i][k];
          const width = widths(frame, i, k)[delta < 0 ? 0 : 1];
          queue.push({ at: received.times[k], value: Math.abs(delta) / width });
        }
        queue.sort((a, b) => a.at - b.at);
        const scores = S.CalibrationEvidence.prior.slice();
        let j = 0;
        for (let n = 0; n < state.frames.length; n++) {
          const f = state.frames[n];
          while (j < queue.length && queue[j].at <= f.at) insert(scores, queue[j++].value);
          if (j !== f.prior[i][k]) throw new RangeError('alignment');
          const a = shifted[n],
            p = a.point[i][k],
            factor = ratio(scores);
          const [left, right] = widths(f, i, k);
          a.lower[i][k] = p - left * factor;
          a.upper[i][k] = p + right * factor;
        }
      }
    }
    return archive;
  }
  // Historical origins are aligned to the chosen cutoff every 30 minutes.
  // A cutoff of zero is also the origin grid for the private day audit.
  async function fit(record, now, through, arm, { stop = () => false, progress = () => {} } = {}) {
    if (!['gru', 'personal'].includes(arm)) throw new RangeError('model');
    if (!Number.isInteger(now) || now < 0 || now >= 1440) throw new RangeError('clock');
    if (stop()) return null;
    const source = record.prefix(through);
    const clock = (((now + through) % 1440) + 1440) % 1440;
    const curves = new Map();
    const predictor =
      arm === 'gru'
        ? null
        : {
            accept() {},
            infer(history, stamp, offset) {
              const issue = record.issue(now, through + offset);
              if (issue.clock !== stamp) throw new RangeError('alignment');
              const y = C.predict(issue.history, stamp);
              curves.set(offset, y);
              return y.point;
            },
          };
    const result = await R.runAsync(source, clock, { predictor, stop, progress });
    if (!result || stop()) return null;
    return calibrate(result, curves, arm, through);
  }
  S.CalibrationFeedback = Object.freeze({ fit });
})(globalThis.HWMStudio);

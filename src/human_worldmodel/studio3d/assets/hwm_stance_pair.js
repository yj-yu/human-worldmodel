/* Two speed conditions from one paired study, distinct from the
 * longitudinal ultrasound panel. Phase and elapsed time share a slider,
 * but have different support. Never extrapolate past the end of stance.
 */
(function (S) {
  'use strict';
  const D = S.AchillesSpeeds,
    G = D.groups;
  const channels = Object.freeze(['force', 'length', 'strain', 'energy']);
  const base = G[0].duration;
  const peaks = G.map((g) =>
    Object.fromEntries(channels.map((k) => [k, g[k].mean.indexOf(Math.max(...g[k].mean))])),
  );
  function factor(prior) {
    if (prior == null) return 1;
    if (!D.prior || !Number.isFinite(prior) || prior < D.prior.min || prior > D.prior.max)
      throw RangeError('Slow walk peak');
    return 0.5 * (1 + prior / D.prior.mean);
  }
  function till(i, elapsed) {
    return elapsed ? (100 * G[i].duration) / base : 100;
  }
  function read(position, elapsed = false, prior = null) {
    if (!Number.isFinite(position) || position < 0 || position > 100) throw RangeError('Stance comparison');
    const boost = factor(prior);
    const records = G.map((group, i) => {
      const end = till(i, elapsed);
      const phase = Math.min(100, (position * 100) / end);
      const frame = {
        phase,
        ended: position > end,
        speed: group.speed,
        end,
        duration: group.duration,
        ms: (phase * group.duration) / 100,
      };
      for (const k of channels) {
        const item = group[k],
          at = (series) => S.Achilles.sample(series, phase);
        frame[k] = at(item.mean);
        frame[k + 'Range'] = [at(item.q1), at(item.q3)];
      }
      frame.distance = group.contact + frame.length;
      frame.estimate = prior != null && i === 1 && !frame.ended ? frame.force * boost : null;
      return frame;
    });
    return { position, elapsed, prior, records };
  }
  function peak(i, key, elapsed) {
    if (!peaks[i] || !channels.includes(key)) throw RangeError('Speed peak');
    return (peaks[i][key] * till(i, elapsed)) / 100;
  }
  function graph(key, elapsed = false, prior = null) {
    if (!channels.includes(key)) throw RangeError('Speed trace');
    const a = G.map((g) => g[key]);
    const predicted = prior == null || key !== 'force' ? [] : a[1].mean.map((x) => x * factor(prior));
    const low = Math.min(0, ...a.flatMap((c) => [...c.q1, ...c.mean]));
    const limit = D.prior && key === 'force' ? Math.max(...a[1].mean) * factor(D.prior.max) : 0;
    const high = Math.max(limit, ...a.flatMap((c) => [...c.q3, ...c.mean]));
    const y = (v) => 37 - (34 * (v - low)) / (high - low);
    const paths = a.map((row, i) => {
      const dx = 3 * till(i, elapsed);
      const points = (curve) => curve.map((p, k) => ((k * dx) / 100).toFixed(2) + ' ' + y(p).toFixed(2));
      return {
        dx,
        line: 'M' + points(row.mean).join('L'),
        area: 'M' + points(row.q1).join('L') + 'L' + points(row.q3).reverse().join('L') + 'Z',
        estimate: i && predicted.length ? 'M' + points(predicted).join('L') : '',
      };
    });
    return { paths, y, zero: y(0) };
  }
  // Match independent gait groups only for the purpose of posing. These
  // groups are labelled separately. Their cadence never drives the study clock.
  function poseGroups() {
    const groups = [...S.GaitData.speeds, ...S.WalkwayMotion.speeds];
    return G.map(({ speed }) =>
      groups.reduce((a, b) => (Math.abs(a.speed - speed) <= Math.abs(b.speed - speed) ? a : b)),
    );
  }
  S.StancePair = Object.freeze({ read, channels, peak, graph, factor, poseGroups, till, duration: base });
})(globalThis.HWMStudio);

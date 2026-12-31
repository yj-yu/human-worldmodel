/* The prior day trains the local fit. A forecast sees only elapsed
 * five-minute bins. Neither records nor coefficients enter the 3D state. */
(function (S) {
  'use strict';
  const F = S.CgmResolutionData.model,
    N = S.MealNextModel,
    D = S.MealDayModel;
  const { valid, median, solve } = N;
  const methods = Object.freeze(F.methods.slice());
  const times = Object.freeze(Array.from({ length: 19 }, (_, i) => 30 + i * 5));
  const cap = (x) => Math.max(-F.clip, Math.min(F.clip, x));
  function request(text) {
    if (typeof text !== 'string' || text.length > 480) return null;
    const result =
      /^(?:식후\s*5\s*분(?:씩)?\s*(?:보정|예측|갱신)|5\s*분\s*센서\s*보정|meal\s+five)(?=$|[\s:·])(?:[\s:·]+([\s\S]*))?$/iu.exec(
        text.normalize('NFKC').trim(),
      );
    return result ? { tissue: true, mealUpdate: true, mealFive: true, updateText: result[1] || '' } : null;
  }
  function design(previous, m, fine) {
    const step = fine ? 1 : 3;
    const v = [];
    for (let i = 6; i > 0; i -= step) v.push((previous[i] - previous[i - step]) / (fine ? F.delta : F.scale));
    v.push((previous[6] - m) / F.level);
    return v.map(cap);
  }
  function adapt(windows, center, prior) {
    const n = prior.length,
      ridge = F.local_ridge * windows.length;
    const gram = Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (_, j) => (i === j ? ridge : 0)),
    );
    const rhs = prior.map((v) => ridge * v);
    for (const z of windows) {
      const x = design(z, center, n === 7),
        y = cap((z[9] - z[6]) / F.scale);
      for (let i = 0; i < n; i++) {
        rhs[i] += x[i] * y;
        for (let j = 0; j < n; j++) gram[i][j] += x[i] * x[j];
      }
    }
    return solve(gram, rhs);
  }
  function train(coarse, fine) {
    if (
      !Array.isArray(fine) ||
      fine.length !== F.bins ||
      !Array.from(fine).every((v) => v === null || valid(v))
    )
      throw new RangeError('day');
    const filled = fine.filter(valid).length;
    if (filled < F.minimum) throw new RangeError('history');
    const old = N.history(coarse);
    if (!old.local) throw new RangeError('windows');
    const windows = [];
    for (let i = 0; i <= fine.length - 10; i++) {
      const span = fine.slice(i, i + 10);
      if (span.every(valid)) windows.push(span);
    }
    if (windows.length < F.windows) throw new RangeError('windows');
    return {
      median: old.median,
      spread: old.spread,
      count: windows.length,
      filled,
      slopes: {
        previous: old.local,
        aligned: adapt(windows, old.median, F.previous),
        shared: F.shared.slice(),
        local: adapt(windows, old.median, F.shared),
      },
    };
  }
  // Training uses [t,t+5). A live value is available in (t−5,t].
  function bins(records) {
    const fine = Array(F.bins).fill(null),
      groups = Array.from({ length: 95 }, () => []);
    const later = new Map();
    for (const [minute, value] of records) {
      if (minute < -15) {
        fine[Math.floor(minute / 5) + 288] = value;
        groups[Math.floor(minute / 15) + 96].push(value);
      } else if (minute > 25) {
        later.set(5 * Math.ceil(minute / 5), { minute, value });
      }
    }
    const coarse = groups.map((g) => (g.length ? median(g) : null));
    return { coarse, fine, later };
  }
  function template() {
    const list = D.template()
      .trim()
      .split('\n')
      .filter((line) => line.startsWith('minute,') || Number(line.split(',')[0]) < 0);
    for (const t of times)
      list.push(t + ',' + (96 + 32 * Math.exp(-(((t - 52) / 30) ** 2)) + 4 * Math.sin(t / 9)).toFixed(1));
    return list.join('\n') + '\n';
  }
  function read(text) {
    const { coarse, fine, later } = bins(D.group(text, 120));
    const profile = train(coarse, fine);
    if (!times.slice(0, 7).every((k) => later.has(k))) throw new RangeError('early');
    return {
      profile,
      observe(at, age) {
        if (!times.includes(at) || at > age || !Number.isInteger(age) || age > 120)
          throw new RangeError('clock');
        return later.get(at) ?? null;
      },
    };
  }
  function simulate(baseline, variation) {
    if (!valid(baseline) || !Number.isFinite(variation) || variation < 0 || variation > 2)
      throw new RangeError('simulation');
    const records = D.group(D.template(), 60).filter(([at]) => at < -15);
    // Only the synthetic example is scaled. The file reader always uses raw values.
    const { coarse, fine } = bins(records.map(([at, y]) => [at, baseline + variation * (y - 96)]));
    return train(coarse, fine);
  }
  function issue(profile, observations, at) {
    if (
      !F.issues.includes(at) ||
      !Array.isArray(observations) ||
      observations.length !== 7 ||
      !Array.from(observations).every((v) => v === null || valid(v))
    )
      throw new RangeError('input');
    if (observations.includes(null)) return null;
    const origin = observations[6],
      values = {};
    for (const [i, k] of methods.entries()) {
      const beta = profile.slopes[k];
      const x = beta ? design(observations, profile.median, beta.length === 7) : null;
      const parts = beta
        ? beta.map((w, j) => F.scale * w * x[j])
        : [k === 'hold' ? 0 : (origin - observations[3]) / 2];
      const change = F.scale * cap(parts.reduce((p, v) => p + v, 0) / F.scale);
      const center = origin + change,
        half = profile.spread * F.factor[i];
      if (!Number.isFinite(center + half)) throw new RangeError('fit');
      values[k] = { center, half, parts, change };
    }
    return { from: at, at: at + F.horizon, origin, values };
  }
  function replay(profile, observe, age) {
    if (!Number.isInteger(age) || age < 0 || age > 120) throw new RangeError('clock');
    const inputs = [],
      rows = [];
    for (const t of times) {
      if (t > age) break;
      const r = observe(t, age);
      if (r !== null && (!valid(r.value) || !(r.minute > t - 5 && r.minute <= t)))
        throw new RangeError('observation');
      const point = { at: t, minute: r?.minute ?? null, value: r?.value ?? null };
      inputs.push(point);
      if (!F.issues.includes(t)) continue;
      const issued = issue(
        profile,
        inputs.slice(-7).map((o) => o.value),
        t,
      );
      if (issued) rows.push(issued);
    }
    // Scoring never recomputes a forecast with data from its target.
    const scored = [];
    for (const row of rows) {
      const obs = inputs.find((o) => o.at === row.at);
      if (obs && obs.value !== null) scored.push({ ...row, observed: obs.value });
    }
    const last = Math.min(105, 5 * Math.floor(age / 5));
    return { age, inputs, rows, scored, current: rows.find((r) => r.from === last) ?? null };
  }
  function csv(rows, source) {
    const lines = [
      'source,method,observed_through_min,target_min,forecast_mg_dl,marginal90_low,marginal90_high',
    ];
    for (const { from, at, values } of rows) {
      const kind = typeof source === 'function' ? source(from) : source;
      if (!['sim', 'edited', 'example', 'file'].includes(kind)) throw new RangeError('source');
      for (const key of methods) {
        const { center, half } = values[key];
        lines.push(
          [kind, key, from, at, ...[center, center - half, center + half].map((v) => v.toFixed(5))].join(','),
        );
      }
    }
    return lines.join('\r\n') + '\r\n';
  }
  S.CgmResolutionModel = Object.freeze({
    times,
    methods,
    request,
    train,
    bins,
    read,
    template,
    simulate,
    issue,
    replay,
    csv,
  });
})(globalThis.HWMStudio);

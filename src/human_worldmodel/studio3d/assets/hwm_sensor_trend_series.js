/* An explicit observation operator and a private numeric reader.
 * No missing sensor values are inferred from virtual blood or urine.
 * A private series has no corresponding simulated body. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    T = S.TissueSignal,
    M = S.SensorTrendModel;
  const limit = 65536,
    maxRows = 1441;
  const expect = (test, key) => {
    if (!test) throw new RangeError(key);
  };
  const indexOk = (data, i) => Number.isInteger(i) && i >= 100 && i < data.length;
  function past(data, i, edits = null) {
    expect(indexOk(data, i), 'clock');
    const a = data.slice(i - 100, i + 1);
    if (edits !== null) {
      expect(Array.isArray(edits) && edits.length === 6 && [...edits].every(M.valid), 'recent');
      a.splice(95, 6, ...edits);
    }
    return a;
  }
  function supported(data, i) {
    if (!indexOk(data, i)) return false;
    let seen = 0,
      run = 0,
      complete = 0;
    for (let j = i - 100; j <= i; j++) {
      if (j > i - 6) {
        if (!M.valid(data[j])) return false;
      } else if (M.valid(data[j])) {
        seen++;
        if (++run >= 4) complete++;
      } else run = 0;
    }
    return seen >= 76 && complete >= 32;
  }
  // 'from' and 'through' select issue times, never eligible labels.
  function indices(data) {
    const result = [];
    for (let i = 100; i < data.length; i++) if (supported(data, i)) result.push(i);
    expect(result.length, 'history');
    return result;
  }
  function file(raw) {
    expect(typeof raw === 'string' && raw.length <= limit, 'size');
    const lines = raw
      .replace(/^\ufeff/, '')
      .replace(/\r\n/g, '\n')
      .replace(/\n$/, '')
      .split('\n');
    expect(lines.length >= 102 && lines.length <= maxRows + 1, 'rows');
    expect(lines.shift() === 'minute,glucose', 'header');
    const data = lines.map((line, i) => {
      // Absolute times, IDs, additional columns and spreadsheet formulae
      // are outside the contract. A missing value keeps its own row.
      const p = /^(0|[1-9]\d{0,4}),(\d{1,3}(?:\.\d{1,4})?)?$/.exec(line);
      expect(p && Number(p[1]) === i * 15, 'format');
      if (!p[2]) return null;
      const x = Number(p[2]);
      expect(M.valid(x), 'level');
      return x;
    });
    return { data, indices: indices(data), start: 0, kind: 'file' };
  }
  function example() {
    const lines = ['minute,glucose'];
    for (let i = 0; i < 128; i++) {
      const base = 97 + 4 * Math.sin((i * Math.PI) / 17);
      const wave = [21, 52, 80, 101, 117].reduce((s, k) => s + 34 * Math.exp(-(((i - k) / 3.3) ** 2)), 0);
      lines.push(15 * i + ',' + (i === 41 ? '' : (base + wave).toFixed(1)));
    }
    return lines.join('\r\n') + '\r\n';
  }
  function world(day, tau = T.reference, grams = 195) {
    expect(Number.isInteger(grams) && grams >= 0 && grams <= 360, 'earlier');
    const path = T.signal(day.data.glucose, tau);
    // This separate run supplies only the synthetic prior sensor history.
    // Initial state and bladder contents never carry over to the study day.
    const meals = grams
      ? [0, 300, 720].map((minute, i) =>
          D.makeEvent('meal', minute, {
            duration: 20,
            amount: grams * [0.28, 0.39, 0.33][i],
          }),
        )
      : [];
    const earlier = D.plan(day.person, meals, 1440, day.start);
    const prefix = T.signal(earlier.data.glucose, tau);
    const data = [];
    for (let t = -1500; t <= day.n; t += 15) {
      // Deliberate empty history before the earlier simulation starts.
      const v = t < 0 ? prefix.fluid[t + 1440] : path.fluid[t];
      data.push(M.valid(v) ? Number(v.toFixed(1)) : null);
    }
    return { kind: 'world', data, indices: indices(data), start: day.start, day, path, grams };
  }
  function enter(text, day, tau, grams) {
    const { run, assumptions } = S.MealRideModel.input(text, day);
    return { ...world(run, tau, grams), assumptions };
  }
  function minute(series, index) {
    return (index - (series.kind === 'world' ? 100 : 0)) * 15;
  }
  function locate(series, at) {
    expect(Number.isFinite(at), 'clock');
    let best = 0;
    for (let j = 1; j < series.indices.length; j++) {
      if (minute(series, series.indices[j]) > at) break;
      best = j;
    }
    return best;
  }
  // Replay is opt-in. Every forecast consumes the prefix ending at that issue.
  function audit(data) {
    const stats = {};
    let scored = 0;
    const times = indices(data);
    for (const index of times) {
      const issue = M.forecast(past(data, index));
      const target = data[index + 1];
      if (!M.valid(target)) continue;
      const check = M.grade(issue, target);
      scored++;
      for (const [k, e] of Object.entries(check.rows)) {
        const v = (stats[k] ??= { mae: 0, bias: 0, width: 0, coverage: 0, score: 0 });
        v.mae += e.distance;
        v.bias += e.error;
        v.width += 2 * issue.values[k].r;
        v.coverage += Number(e.covered);
        v.score += e.score;
      }
    }
    for (const row of Object.values(stats)) for (const k of Object.keys(row)) row[k] /= scored;
    return { issued: times.length, scored, stats };
  }
  S.SensorTrendSeries = Object.freeze({
    past,
    supported,
    indices,
    file,
    example,
    world,
    enter,
    minute,
    locate,
    audit,
    limit,
    maxRows,
  });
})(globalThis.HWMStudio);

/* Keep repeat-scan speed prediction separate from the closed arterial
 * network. Index 0 is the participant's right (segment 38), index 1 left
 * (36). The available initial curve is always on the opposite side. */
(function (S) {
  'use strict';
  const I = S.RenalInlet,
    D = S.RenalMRIData;
  const grid = D.ms;
  const need = (ok, k = 'range') => {
    if (!ok) throw RangeError(k);
  };
  const valid = (v, a, b) => Number.isFinite(v) && v >= a && v <= b;
  const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
  const check = (side) => need(side === 0 || side === 1, 'side');
  function curve(y) {
    need(Array.isArray(y) && y.length === 61 && Array.from(y).every(Number.isFinite), 'shape');
    const peak = Math.max(...y),
      delay = grid[y.indexOf(peak)],
      level = mean(y);
    const integrated = [0];
    for (let k = 1; k < y.length; k++) integrated.push(integrated[k - 1] + (y[k] + y[k - 1]) * 0.005);
    function at(ms) {
      need(valid(ms, 50, 650), 'time');
      const j = Math.min(59, Math.floor((ms - 50) / 10)),
        x = ms - grid[j];
      const velocity = y[j] + ((y[j + 1] - y[j]) * x) / 10;
      const distance = integrated[j] + ((y[j] + velocity) * x) / 2000;
      return { velocity, distance };
    }
    return { values: y, at, delay, peak, level };
  }
  function example(side, gain = 115, bump = 0) {
    check(side);
    need(valid(gain, 65, 135) && valid(bump, -90, 90));
    // Synthetic changes only, to demonstrate the available first scan.
    return D.sourceMean[side].map(
      (x, i) => (x * gain) / 100 + bump * Math.exp(-0.5 * ((grid[i] - 150) / 40) ** 2),
    );
  }
  function infer(side, observed, method = 'shrink') {
    check(side);
    need(Array.isArray(observed), 'shape');
    const source = curve(observed.slice());
    need(
      source.values.every((v) => valid(v, -1500, 3000)),
      'speed',
    );
    const mu = D.sourceMean[side],
      base = D.targetMean[side];
    const d = source.values.map((x, j) => x - mu[j]);
    const level = mean(d);
    need(['mean', 'copy', 'shrink', 'split'].includes(method), 'method');
    const y = base.map((v, j) =>
      method === 'mean'
        ? v
        : method === 'copy'
          ? observed[j]
          : method === 'split'
            ? v + D.level * level + D.shape * (d[j] - level)
            : v + D.weight * d[j],
    );
    return { source, mean: curve(base.slice()), predicted: curve(y), side, method };
  }
  function score(predicted, target) {
    const truth = curve(target);
    const delta = predicted.values.map((v, j) => v - truth.values[j]);
    return { mae: mean(delta.map(Math.abs)), bias: mean(delta), peakGap: predicted.delay - truth.delay };
  }
  const columns = (side) => [
    'ms',
    'source_' + D.order[1 - side] + '_mm_s',
    'repeat_' + D.order[side] + '_mm_s',
  ];
  function read(text, side) {
    check(side);
    need(typeof text === 'string' && text.length > 0 && text.length <= 262144, 'format');
    const lines = text
      .replace(/^\uFEFF/, '')
      .trim()
      .split(/\r?\n/);
    const head = lines
        .shift()
        .split(',')
        .map((c) => c.trim().toLowerCase()),
      names = columns(side);
    need((head.length === 2 || head.length === 3) && head.every((v, j) => v === names[j]), 'header');
    need(lines.length >= 13 && lines.length <= 4096, 'format');
    const rows = lines.map((s) => {
      const a = s.split(',').map((c) => c.trim());
      need(a.length === head.length && a.every((v) => /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(v)), 'number');
      const nums = a.map(Number);
      need(valid(nums[0], 0, 3000) && nums.slice(1).every((v) => valid(v, -1500, 3000)), 'speed');
      return nums;
    });
    need(rows[0][0] <= 50 && rows.at(-1)[0] >= 650, 'window');
    for (let j = 1; j < rows.length; j++) {
      const u = rows[j - 1][0],
        v = rows[j][0];
      need(v > u, 'order');
      if (u < 650 && v > 50) need(v - u <= 50, 'gap');
    }
    const series = (j) => {
      let i = 1;
      return grid.map((t) => {
        while (rows[i][0] < t) i++;
        const l = rows[i - 1],
          r = rows[i],
          x = (t - l[0]) / (r[0] - l[0]);
        return (1 - x) * l[j] + x * r[j];
      });
    };
    return { first: series(1), repeat: head.length === 3 ? series(2) : null };
  }
  function request(text) {
    const s = String(text).normalize('NFKC').trim().toLowerCase();
    const m = /^(?:신장\s*동맥|신동맥|신장|콩팥|renal(?:\s+artery)?|kidney)\s*mri(?=$|[\s:])/.exec(s);
    if (!m) return null;
    const tail = s.slice(m[0].length).replace(/^[\s:]+/, '');
    const side = /^(?:왼쪽|좌측|left)/.test(tail) ? 1 : 0;
    const rest = tail.replace(/^(?:왼쪽|좌측|left|오른쪽|우측|right)(?:\s+|$)/, '');
    if (!rest) return { side };
    if (/^(?:study|검증)$/.test(rest)) return { side, view: 'study' };
    if (/^(?:pulse|model|물리|혈류|모형)$/.test(rest)) return { side, view: 'physics' };
    if (/^(?:update|보정)$/.test(rest)) return { side, view: 'input' };
    if (!/^\d{2,3}%?$/.test(rest)) return { invalid: true };
    const gain = Number.parseInt(rest, 10);
    return valid(gain, 65, 135) ? { side, gain } : { invalid: true };
  }
  // All flow estimates below use one physical circuit. Its pulse is periodic.
  // The trace above has only a 600 ms window and is never wrapped or
  // multiplied by a reference vessel area to infer an absolute supply.
  const limits = {
    width: [4, 7.5],
    fraction: [10, 34],
    speed: [0.75, 1.25],
    rate: [45, 160],
    volume: [30, 140],
    open: [35, 120],
    peak: [85, 210],
    close: [250, 425],
    power: [1, 2.5],
  };
  const defaults = () => {
    const { diameter, share, hr, stroke, reference: e } = I.fixed;
    return {
      width: diameter,
      fraction: 100 * share,
      rate: hr,
      volume: stroke,
      speed: 1,
      open: e[0],
      peak: e[1],
      close: e[2],
      power: e[3],
    };
  };
  function profile(name, custom) {
    const x = defaults();
    switch (name) {
      case 'cmr':
        return { events: null };
      case 'ultrasound':
        return {};
      case 'target':
        return { width: x.width, fraction: x.fraction / 100 };
      case 'constrained':
        return { ...D.fitted, events: D.fitted.events.slice() };
      case 'custom': {
        need(custom && Object.entries(limits).every(([k, r]) => valid(custom[k], ...r)));
        const { width, fraction, rate, volume, speed, open, peak, close, power } = custom;
        need(peak - open >= 35 && close - peak >= 90, 'timing');
        need(close * rate < 60000, 'period');
        return { width, fraction: fraction / 100, speed, rate, volume, events: [open, peak, close, power] };
      }
      default:
        throw RangeError('profile');
    }
  }
  // Exact integral of the network's finite harmonic series. Interpolate
  // the flow coefficients at the same axial station as PulseWave.at.
  function waveform(run, side, period) {
    const { model, width, q } = run.beat;
    const seg = model.rows[I.ids[side]];
    const p = I.position(seg) * seg.n,
      k = Math.min(seg.n - 1, Math.floor(p));
    const first = (seg.first + k) * width,
      d = p - k;
    const a = run.at(side, 50).area;
    // (mL/s) × ms / mm² has the units of millimetres.
    const c = Float64Array.from(
      { length: width },
      (_, i) => (q[first + i] * (1 - d) + q[first + width + i] * d) / a,
    );
    function primitive(ms) {
      let x = c[0] * ms;
      for (let i = 2; i < width; i += 2) {
        const w = (i * Math.PI) / period;
        x += (2 * (c[i] * Math.sin(w * ms) + c[i + 1] * Math.cos(w * ms))) / w;
      }
      return x;
    }
    const start = primitive(50);
    const values = grid.map((t) => run.at(side, t).velocity);
    const peak = Math.max(...values.filter((v, i) => grid[i] < period));
    return {
      values,
      peak,
      delay: grid[values.indexOf(peak)],
      at(ms) {
        need(valid(ms, 50, 650), 'time');
        return { ...run.at(side, ms), distance: primitive(ms) - start };
      },
    };
  }
  function network(name = 'target', custom) {
    const params = profile(name, custom);
    const run = I.solve(params),
      beat = run.beat;
    const clocks = params.events === null ? null : (params.events ?? I.fixed.reference);
    const period = 60000 / beat.hr,
      open = clocks?.[0] ?? 0,
      end = clocks?.[2] ?? period * S.Ventricle.peak;
    const curves = I.ids.map((id, i) => waveform(run, i, period));
    const volumes = I.ids.map((id, i) => run.at(i, 50).mean * 60);
    const total = beat.mean * 60;
    const terminal = beat.model.rows
      .slice(1)
      .filter((seg) => seg.load)
      .reduce((v, seg) => v + beat.at(seg.id, 1, 0).mean * 60, 0);
    const residual = terminal - total;
    need(Math.abs(residual) < 1e-6, 'balance');
    return { name, params, run, beat, period, open, end, curves, volumes, total, residual };
  }
  function time(net, fit, ms) {
    const side = fit.side;
    const { period, open, end, curves, volumes } = net;
    const physical = curves[side].at(ms);
    const cycle = Math.floor(ms / period),
      t = ms - cycle * period;
    // Match the displayed cardiac phase to the modeled onset and duration.
    // Only the clock is shared with the atlas. Its shape stays illustrative.
    const peak = S.Ventricle.peak;
    const beat =
      t <= open
        ? 0
        : t < end
          ? (peak * (t - open)) / (end - open)
          : peak + ((1 - peak) * (t - end)) / (period - end);
    return {
      ms,
      beat,
      cycle,
      arterial: t / period,
      physical,
      volume: volumes[side],
      prediction: fit.predicted.at(ms),
      group: fit.mean.at(ms),
      input: fit.source.at(ms),
    };
  }
  function csv(fit, net, repeat = null) {
    const { side } = fit;
    const header = [
      ...columns(side),
      'model_' + fit.method + '_mm_s',
      'group_mm_s',
      'network_mm_s',
      'network_ml_s',
      'rate_bpm',
      'stroke_ml',
      'diameter_mm',
      'bilateral_fraction',
      'speed_factor',
      'network_model',
      'opening_ms',
      'peak_input_ms',
      'closure_ms',
      'exponent',
      'network_cycle',
      'network_ms_since_r',
    ];
    const body = grid.map((t, j) => {
      const s = time(net, fit, t),
        pars = net.params;
      return [
        t,
        s.input.velocity,
        repeat?.[j] ?? '',
        s.prediction.velocity,
        s.group.velocity,
        s.physical.velocity,
        s.physical.flow,
        net.beat.hr,
        net.beat.stroke,
        s.physical.diameter,
        (net.volumes[0] + net.volumes[1]) / net.total,
        net.beat.model.speed,
        net.name,
        ...(pars.events === null ? ['', '', '', ''] : (pars.events ?? I.fixed.reference)),
        s.cycle + 1,
        s.arterial * net.period,
      ].map((v) => (Number.isFinite(v) ? Number(v.toFixed(7)) : v));
    });
    return [header, ...body].map((r) => r.join(',')).join('\r\n') + '\r\n';
  }
  function template(side) {
    const series = example(side);
    return (
      [columns(side).slice(0, 2), ...grid.map((v, i) => [v, series[i].toFixed(3)])]
        .map((r) => r.join(','))
        .join('\r\n') + '\r\n'
    );
  }
  S.RenalMRI = Object.freeze({
    grid,
    curve,
    example,
    infer,
    score,
    columns,
    read,
    request,
    limits,
    defaults,
    network,
    time,
    csv,
    template,
  });
})(globalThis.HWMStudio);

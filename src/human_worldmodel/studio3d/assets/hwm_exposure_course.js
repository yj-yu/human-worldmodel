/* Fixed oral studies, historical means only. The same 31-state kernel supplies
 * the scene and curves. See EXPOSURE_CARRYOVER.md and EXPOSURE_APPEARANCE.md. */
(function (S) {
  'use strict';
  const C = S.ExposureCirculation,
    D = S.ExposureCourseData;
  const classes = { daily: D.daily, paired: D.paired };
  const groupOf = (k) => (Object.hasOwn(D.daily, k) ? 'daily' : Object.hasOwn(D.paired, k) ? 'paired' : null);
  const parts = {
    all: [0, 1, 2, 3, 4],
    earlier: [1, 2, 3, 4],
    day5: [0],
    day4: [1],
    day3: [2],
    day2: [3],
    day1: [4],
  };
  const methods = ['two', 'trough', 'tight'];
  const avg = (w) => w.reduce((a, b) => a + b, 0) / w.length;
  const sum = (w) => w.reduce((a, b) => a + b, 0);
  function score(points, k) {
    if (!points.length || points.some((v) => !(v[k] > 0 && v.obs > 0)))
      throw new RangeError('Invalid window');
    const e = points.map((v) => v[k] - v.obs);
    return {
      mae: avg(e.map(Math.abs)),
      bias: avg(e),
      factor: Math.exp(avg(points.map((v) => Math.abs(Math.log(v[k] / v.obs))))),
      n: points.length,
    };
  }
  function simulate(key, { method, shift = [0, 0, 0, 0], fed = false } = {}) {
    const type = groupOf(key),
      daily = type === 'daily';
    if (!type) throw new RangeError('Unknown profile');
    const row = classes[type][key],
      { hours } = row,
      end = hours.at(-1);
    if (
      !Array.isArray(shift) ||
      shift.length !== 4 ||
      ![...shift].every((v) => [-1, 0, 1].includes(v)) ||
      (!daily && shift.some(Boolean)) ||
      typeof fed !== 'boolean' ||
      (fed && (key !== 'triple' || shift.some(Boolean)))
    )
      throw new RangeError('Unknown read');
    method ??= daily ? 'trough' : 'distribution';
    if (!Object.hasOwn(row.factors, method)) throw new RangeError('Unknown projection');
    const compare = daily
      ? method === 'two'
        ? 'trough'
        : 'two'
      : method === 'reference'
        ? 'distribution'
        : 'reference';
    const template = daily ? (fed ? 'gem0' : 'rif0') : key === 'sheng' ? 'gem0' : key;
    const entry = C.setup(template).defaults.entry;
    const variant =
      daily && shift.slice(0, 3).some(Boolean) ? row.variants[shift.slice(0, 3).join(',')] : null;
    function make(name) {
      const [speed, f, partition, storage] =
        variant && methods.includes(name)
          ? variant[methods.indexOf(name)]
          : (fed ? row.fed : row.factors)[name];
      const p = {
        speed,
        entry: entry * f,
        partition,
        storage,
        mode: key === 'rif' ? 'transient' : 'released',
      };
      if (daily) return C.experiment(fed ? 'repeatFed' : 'repeat', p);
      return key === 'sheng' ? C.experiment('standardMeal', p) : C.run(key, p);
    }
    const fit = make(method),
      other = make(compare);
    const plain = daily ? null : key === 'sheng' ? C.experiment('standardMeal') : C.run(key + '0');
    const mass = fit.arm.mg;
    function seriesAt(model, h) {
      if (!Number.isFinite(h) || h < 0 || h > end) throw new RangeError('Outside trial');
      return daily ? parts.all.map((j) => model.plasma(h + 24 * j)) : [model.plasma(h)];
    }
    function curve(h) {
      const doses = seriesAt(fit, h),
        plasma = sum(doses),
        base = plain?.plasma(h),
        alt = sum(seriesAt(other, h));
      const target = daily ? plasma : h >= hours[0] ? plasma / base : null;
      const control = daily ? alt : h >= hours[0] ? alt / base : null;
      return { h, plasma, alt, base, target, control, doses, previous: plasma - doses[0] };
    }
    function view(h, part = 'all') {
      if (!daily) {
        if (!['all', 'alone', 'compare'].includes(part)) throw new RangeError('Unknown arm');
        const model = part === 'alone' ? plain : part === 'compare' ? other : fit;
        if (h > end) throw new RangeError('Outside trial');
        const state = model.at(h);
        return { state, model, total: mass, interval: state.amounts.urine };
      }
      if (!Object.hasOwn(parts, part)) throw new RangeError('Unknown event');
      const ids = parts[part],
        state = fit.repeated(h, ids);
      const before = fit.repeated(0, ids);
      return {
        state,
        model: fit,
        total: ids.length * mass,
        interval: state.amounts.urine - before.amounts.urine,
      };
    }
    const points = hours.map((h, j) => {
      const calc = curve(h);
      const dx = !daily ? 0 : h > 2 ? shift[3] : (shift[[0, 1, 2].indexOf(h)] ?? 0);
      const measured = row.observed[j] - dx * (row.margin || 0),
        alone = row.alone?.[j];
      const used = daily
        ? method !== 'published' && (h === 1 || h === 2 || (h === 0 && method !== 'two'))
        : h <= 2 && method !== 'reference';
      const obs = daily ? measured : measured / alone;
      const logWith = Math.log(calc.plasma / measured),
        logAlone = daily ? null : Math.log(calc.base / alone);
      const cancels =
        !daily && Math.abs(logWith - logAlone) < Math.min(Math.abs(logWith), Math.abs(logAlone));
      return { ...calc, measured, alone, obs, used, cancels, error: calc.target - obs };
    });
    const future = points.filter((o) => o.h > 2);
    const groups = daily ? [future] : [future.filter((o) => o.h <= 12), future.filter((o) => o.h > 12)];
    const scores = groups.map((w) => ({ current: score(w, 'target'), other: score(w, 'control') }));
    const worst = future.reduce((a, b) => (Math.abs(a.error) >= Math.abs(b.error) ? a : b));
    return {
      key,
      method,
      compare,
      shift: [...shift],
      fed,
      daily,
      mass,
      fit,
      plain,
      other,
      points,
      curve,
      view,
      scores,
      worst,
      hours,
      end,
      row,
      entry,
    };
  }
  function seriesCsv(sim) {
    const { daily, shift, view, fit, row } = sim;
    const rows = sim.points.map((p) => {
      const { state: v, interval, total } = view(p.h);
      return {
        case_id: sim.key,
        pmid: row.pmid,
        forecast_lock: daily ? D.locks.daily : D.locks.paired,
        method: sim.method,
        comparison: sim.compare,
        meal: fit.arm.meal,
        events: daily ? 5 : 1,
        unit_event_mg: sim.mass,
        hour: p.h,
        phase: p.h > 2 ? 'evaluated' : p.used ? 'input' : 'earlier',
        read_shift_pre: shift[0],
        read_shift_1h: shift[1],
        read_shift_2h: shift[2],
        read_shift_later: shift[3],
        margin_ng_ml: row.margin,
        original_combined_ng_ml: row.observed[sim.hours.indexOf(p.h)],
        combined_read_ng_ml: p.measured,
        combined_model_ng_ml: p.plasma,
        combined_comparison_ng_ml: p.alt,
        control_read_ng_ml: p.alone,
        control_model_ng_ml: p.base,
        target_unit: daily ? 'ng/mL' : 'ratio',
        observed: p.obs,
        forecast: p.target,
        comparison_forecast: p.control,
        error: p.error,
        ...Object.fromEntries(p.doses.map((v, j) => ['event_' + ((daily ? 5 : 1) - j) + '_ng_ml', v])),
        interval_parent_urine_mg: interval,
        cumulative_parent_urine_mg: v.amounts.urine,
        ...Object.fromEntries(Object.entries(v.sites).map(([k, v]) => [k + '_plasma_ng_ml', v])),
        ...Object.fromEntries(Object.entries(v.amounts).map(([k, v]) => [k + '_mg_equiv', v])),
        total_administered_mg: total,
        speed: fit.p.speed,
        entry_fraction: fit.p.entry,
        partition: fit.p.partition,
        storage: fit.p.storage,
        rates_source: '10.5281/zenodo.18480677',
        rates_license: 'CC BY-SA 4.0',
      };
    });
    return (
      [Object.keys(rows[0]), ...rows.map((r) => Object.values(r))].map((a) => a.join(',')).join('\n') + '\n'
    );
  }
  S.ExposureCourse = Object.freeze({ simulate, seriesCsv, groupOf });
})(globalThis.HWMStudio);

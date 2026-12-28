/* Map the scheduled physical activity and ambient conditions to JOS-3.
 * The day and an optional fan intervention have separate thermal states.
 * Neither is used as an observation or fed back into fluid balance.
 */
(function (S) {
  'use strict';
  const N = S.ThermalNetwork;
  const sum = (values) => values.reduce((a, b) => a + b, 0);
  const repeat = (x) => Array(17).fill(x);
  const modes = ['layers', 'vessels', 'exchange', 'sweat', 'fan', 'records', 'compare'];
  const channels = [null, 3, 0, null, null, 1, 2, null, 1, 2, null, null, null, null, null, null, null];
  const fixtures = ['1 Cool', '2 Cool', '1 Warm', '2 Warm', 'fan'];

  // Store every minute, including the initial neutral state. The displayed
  // t > 0 reflects activity and forcing over [t-1, t).
  function trace(
    run,
    { clo = 0.6, collar = false, sex = 'male', fat = 15, fan = null, weather = null } = {},
  ) {
    const { height, mass: weight, age } = run.person;
    const model = N.create({ height: height / 100, weight, age, fat, sex });
    const clothing = repeat(clo);
    if (!collar) clothing[1] = 0;
    const points = [model.initial];
    let blocked = null;
    for (let j = 0; j < run.n; j++) {
      const budget = S.Dynamics.thermalAt(run, j);
      // A room-only counterfactual leaves work and posture untouched. As in
      // Dynamics.thermalAt, scheduled headwind overrides the room air speed.
      const { generated, capped } = budget;
      const inside = weather && j >= weather.at && j < weather.at + weather.duration;
      const temperature = inside ? weather.amount : budget.temperature;
      const humidity = inside ? weather.humidity : budget.humidity;
      const air = inside && !budget.wind ? weather.air : budget.air;
      const up = run.events.find(
        (e) => j >= e.at && j < e.at + e.duration && S.Dynamics.events[e.kind].exercise,
      );
      const asleep = run.events.some((e) => e.kind === 'asleep' && e.at <= j && j < e.at + e.duration);
      const seated = !up || up.kind === 'cycle' || up.kind === 'ergometer';
      const posture = asleep ? 'lying' : seated ? 'sitting' : 'standing';
      const par = Math.max(1, generated / model.basal);
      const on = fan && j >= fan.at && j < fan.at + fan.duration;
      const speed = repeat(air);
      if (on) {
        if (fan.region === -1) speed.fill(fan.speed);
        else speed[fan.region] = fan.speed;
      }
      // Stop on a reversed vapor gradient or an extreme central state.
      // These checks set a display domain, never a safe exposure period.
      if (par > 35) {
        blocked = 'range';
        break;
      }
      const state = model.step({ tdb: temperature, rh: humidity, v: speed, clo: clothing, par, posture });
      if (state.condensation) {
        blocked = 'vapor';
        break;
      }
      if (state.central > 41.5 || state.central < 31 || state.core[0] > 42 || state.core[0] < 30) {
        blocked = 'range';
        break;
      }
      state.room = {
        temperature,
        humidity,
        air,
        generated,
        par,
        capped,
        posture,
        rateFloor: generated < model.basal,
        fan: on ? fan.speed : null,
      };
      points.push(state);
    }
    return { points, blocked, area: model.area, basal: model.basal, clothing };
  }

  function sample(trace, minute, key) {
    const x = trace.points[minute];
    if (!x) return null;
    if (key === 'flow') return x.skinFlow.map((f, i) => (f * 1000) / 60 / trace.area[i]);
    if (key === 'loss') return minute ? x.loss.map((q, i) => q / trace.area[i]) : null;
    if (key === 'skinFlow') return minute ? x.skinFlow : null;
    return x[key];
  }
  function budget(x) {
    if (!x?.room) return null;
    return {
      generated: x.generation,
      respiration: x.respiration,
      stored: x.storage,
      dry: sum(x.sensible),
      evaporation: sum(x.evaporation),
      shivering: x.shivering,
      nonshivering: x.nonshivering,
      perfusion: sum(x.skinFlow) / 60,
      room: x.room,
    };
  }

  // Leave unsampled sites uncolored. Bilateral sensor pairs share their
  // published aggregate. There is no learned estimate for a missing site.
  function measured(condition, model) {
    const source = S.RegionalHeatData[condition];
    if (!source || !fixtures.includes(condition)) throw new RangeError('Unknown experiment');
    const fan = condition === 'fan';
    const key = fan && ['jos', 'local', 'collar'].includes(model) ? model : 'jos';
    const series = source.observed.map((row, t) => {
      const values = (data) => channels.map((c) => (c === null ? null : (data[c] ?? null)));
      const predicted = source[key === 'collar' ? 'local' : key][t].slice();
      // Only neck results were reported for the exploratory collar check.
      if (key === 'collar') {
        predicted.fill(null);
        predicted[3] = source.collar[t];
      }
      return {
        minute: 30 + 5 * t,
        air: source.air[t],
        observed: values(row),
        model: values(predicted),
        low: values(source.p25[t]),
        high: values(source.p75[t]),
      };
    });
    return {
      key,
      n: source.n,
      series,
      base: channels.map((c) => (c === null ? null : (source.base[c] ?? null))),
    };
  }

  function pair(traceA, traceB, mode, minute, delta = false) {
    const [a, b] =
      mode === 'vessels'
        ? ['artery', 'vein']
        : mode === 'exchange'
          ? ['flow', 'loss']
          : mode === 'fan'
            ? ['skin', 'skin']
            : ['skin', 'core'];
    const second = mode === 'fan' ? traceB : traceA;
    const values = [sample(traceA, minute, a), sample(second, minute, b)];
    if (delta && (mode === 'layers' || mode === 'vessels')) {
      for (const [i, key] of [a, b].entries()) {
        const start = sample(traceA, 0, key);
        if (values[i]) values[i] = values[i].map((v, k) => v - start[k]);
      }
    }
    if (mode === 'exchange' && !minute) values.fill(null);
    return {
      values,
      budget: budget(traceA.points[minute]),
      second: budget(second.points[minute]),
      mean: traceA.points[minute]?.mean,
      central: traceA.points[minute]?.central,
      blocked:
        values[0] && values[1] ? null : minute === 0 ? 'start' : !values[0] ? traceA.blocked : second.blocked,
    };
  }
  S.RegionalHeat = { modes, fixtures, channels, trace, sample, budget, measured, pair };
})(globalThis.HWMStudio);

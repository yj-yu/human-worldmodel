/* Inputs to the 30-minute apartment experiment. No candidate body state
 * is evaluated here. See tools/evidence/HOME_FORECAST_PROTOCOL.md. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.HomeDay,
    L = S.HomeLiving;
  const keys = Object.freeze(['energy', 'retained', 'bladder', 'roomCO2', 'pressure', 'glucose', 'hr']);
  const scale = Object.freeze([45, 100, 90, 45, 6, 12, 8]);
  function read(day, plan) {
    const state = L.state(day, plan);
    return keys.map((k) => state[k] ?? H.value(day, k));
  }
  // Only observed five-minute increments enter the short history. A zero
  // mask distinguishes missing older readings from measured zero change.
  function history(day) {
    const sequence = [];
    for (let t = day.at - 40; t <= day.at; t += 5) {
      const seen = t >= day.entry.at,
        i = Math.max(day.entry.at, t);
      const at = (k) => H.value(day, k, i);
      const prior = Math.max(day.entry.at, i - 5);
      const delta = (k) => at(k) - H.value(day, k, prior);
      const row = [
        1,
        (at('hr') - day.person.hr) / 40,
        (at('glucose') - day.person.glucose) / 25,
        (at('insulin') - 8) / 20,
        at('gut') / 50,
        (at('oxygen') - 3.5) / 20,
        at('retained') / 300,
        (at('bladder') - 150) / 200,
        (at('pressure') - 50) / 25,
        at('sweatRate') / 500,
        (at('roomCO2') - 460) / 100,
        at('caffeine') / 4,
        delta('retained') / 50,
        delta('diuresis') / 10,
        delta('energy') / 25,
        delta('glucose') / 5,
        delta('hr') / 30,
        (i - prior) / 5,
      ];
      sequence.push(seen ? row : row.fill(0));
    }
    return sequence;
  }
  function context(day) {
    const p = day.person,
      theta = ((day.start + day.at) * Math.PI) / 720;
    // Intake is known from consumed portions. No access to the prospective
    // tail of day.run, offered amounts or future visits.
    let swallowed = 0;
    for (const e of day.events) {
      if (e.at >= day.at || !['water', 'meal'].includes(e.kind)) continue;
      const portion = Math.min(1, (day.at - e.at) / (e.duration || 1));
      swallowed += portion * (e.kind === 'water' ? e.amount : e.moisture || 0);
    }
    const pending = swallowed - H.value(day, 'water') - H.value(day, 'sweat');
    return [
      (p.mass - 72) / 25,
      (p.age - 40) / 20,
      (p.height - 170) / 15,
      (p.hr - 60) / 20,
      (p.glucose - 90) / 20,
      (p.fitness - 44) / 20,
      Math.cos(theta),
      Math.sin(theta),
      (day.temperature - 25) / 8,
      (day.humidity - 50) / 50,
      (day.air - 1) / 3,
      Number(!!p.thermalSweat),
      S.HomeAir.exchange(day) / 5,
      pending / 200,
    ];
  }
  // Geometry affects metabolism only through a completed minute of walking.
  // Meals use composition alone. Brand and invitation order are hidden.
  function action(day, row) {
    const { job, end, opening } = row,
      a = job.input,
      k = a.kind,
      minutes = k === 'window' ? 0 : a.duration || 1,
      walk = end - day.at - minutes,
      meal = k === 'meal',
      power = k === 'ergometer' ? a.amount : 0,
      active = k === 'wash' || k === 'dishes',
      release = k === 'void' ? a.amount / 100 : 0,
      sleep = k === 'asleep' ? minutes / 20 : 0,
      ach = S.HomeAir.exchange({ opening, maxAch: day.maxAch }),
      current = S.HomeAir.exchange(day),
      d = ach - current,
      washout = Math.exp(-ach / 2) - Math.exp(-current / 2);
    return [
      walk,
      sleep,
      (sleep * H.value(day, 'pressure')) / 60,
      power / 100,
      (power * minutes) / 1500,
      active ? minutes / 5 : 0,
      release,
      (release * H.value(day, 'bladder')) / 150,
      k === 'water' ? a.amount / 250 : 0,
      meal ? minutes / 15 : 0,
      ...(meal
        ? [
            a.amount / 50,
            (a.protein || 0) / 20,
            (a.fat || 0) / 20,
            (a.fiber || 0) / 5,
            (a.moisture || 0) / 200,
            (a.gi ?? 0.65) - 0.65,
          ]
        : [0, 0, 0, 0, 0, 0]),
      d / 5,
      washout,
      (washout * (H.value(day, 'roomCO2') - 420)) / 100,
    ];
  }
  S.HomeForecast = Object.freeze({ keys, scale, read, history, context, action });
})(globalThis);

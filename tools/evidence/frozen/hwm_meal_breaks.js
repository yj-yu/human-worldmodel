/* Paired six-hour simulations. The measurements are separate aggregate data.
 * See tools/evidence/MEAL_BREAKS_PLAN.md for the locked inputs and limitations. */
(function (S) {
  'use strict';
  const D = S.Dynamics;
  const minutes = 360;
  const draws = Object.freeze([0, 30, 45, 60, 120, 180, 240, 270, 285, 300, 360]);
  const endpoints = Object.freeze(['insulin', 'glucose']);
  const defaults = Object.freeze({
    carbs: 170,
    fat: 35,
    protein: 30,
    share: 2 / 3,
    gi: 0.65,
    eat: 15,
    interval: 30,
    speed: 5,
    grade: 10,
    duration: 2,
    first: false,
  });
  function schedule(options = {}) {
    const o = { ...defaults, ...options };
    if (
      !Number.isInteger(o.interval) ||
      o.interval < 25 ||
      o.interval > 180 ||
      typeof o.first !== 'boolean' ||
      !Number.isInteger(o.duration) ||
      o.duration < 1 ||
      o.duration > o.interval ||
      !Number.isFinite(o.share) ||
      o.share <= 0 ||
      o.share >= 1 ||
      !Number.isInteger(o.eat) ||
      o.eat < 1 ||
      o.eat > 120 ||
      ![o.carbs, o.fat, o.protein, o.gi, o.grade, o.speed].every(Number.isFinite)
    )
      throw new RangeError('schedule');
    const meals = [o.share, 1 - o.share].map((part, i) =>
      D.makeEvent('meal', i * 240, {
        amount: o.carbs * part,
        protein: o.protein * part,
        fat: o.fat * part,
        gi: o.gi,
        duration: o.eat,
      }),
    );
    const walks = [];
    for (let at = o.first ? 0 : o.interval; at + o.duration <= minutes; at += o.interval) {
      walks.push(D.makeEvent('walk', at, { amount: o.speed, grade: o.grade, duration: o.duration }));
    }
    if (meals.length + walks.length > D.maxEvents) throw new RangeError('events');
    return { meals, walks, options: o };
  }
  function trial(person, options) {
    const s = schedule(options);
    const a = D.plan(person, s.meals, minutes, 480);
    const b = D.plan(
      person,
      [...s.meals, ...s.walks].sort((x, y) => x.at - y.at),
      minutes,
      480,
    );
    return { ...s, a, b };
  }
  function area(values, grid = draws) {
    let sum = 0;
    for (let i = 1; i < grid.length; i++) {
      const l = grid[i - 1],
        r = grid[i];
      if (!(r > l) || !Number.isFinite(values[l]) || !Number.isFinite(values[r]))
        throw new RangeError('grid');
      sum += (r - l) * (values[l] + values[r]) * 0.5;
    }
    if (!(sum > 0)) throw new RangeError('area');
    return sum;
  }
  function effect(trial, name, grid = draws) {
    if (!endpoints.includes(name)) throw new RangeError('endpoint');
    const a = area(trial.a.data[name], grid),
      b = area(trial.b.data[name], grid);
    const log = 100 * Math.log(b / a);
    return { a, b, log, percent: 100 * Math.expm1(log / 100) };
  }
  S.MealBreaks = Object.freeze({ minutes, draws, endpoints, defaults, schedule, trial, area, effect });
})(globalThis.HWMStudio);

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
  function effect(trial, name, grid = trial.grid ?? draws) {
    if (!endpoints.includes(name)) throw new RangeError('endpoint');
    const a = area(trial.a.data[name], grid),
      b = area(trial.b.data[name], grid);
    const log = 100 * Math.log(b / a);
    return { a, b, log, percent: 100 * Math.expm1(log / 100) };
  }
  // Recognize only requests for the paired lab. Never execute a fragment
  // of an unrecognized day or pass user text through as a command name.
  function request(input) {
    if (typeof input !== 'string' || input.length > 180) return null;
    let text = input
      .trim()
      .toLowerCase()
      .replace(/[.!?。！？]+$/u, '')
      .trim()
      .replace(/[,，]/g, ' ');
    if (
      !/(걷|걸|walk)/.test(text) ||
      !/(식후|식사|먹고|분마다|after (?:a |the )?(?:meals?|breakfast)|walking breaks|post[ -]?meal)/.test(
        text,
      )
    )
      return null;
    const ko = /[가-힣]/.test(text);
    if (ko) text = text.replace(/\s+/gu, '');
    else text = text.replace(/\s+/gu, ' ');
    const options = {};
    let invalid = false;
    function field(k, re, min, max, step, scale = 1) {
      text = text.replace(re, (_, digits) => {
        const n = Number(digits);
        if (
          Object.hasOwn(options, k) ||
          !Number.isFinite(n) ||
          n < min ||
          n > max ||
          Math.abs(Math.round(n / step) - n / step) > 1e-8
        )
          invalid = true;
        options[k] = n / scale;
        return ko ? '' : ' ';
      });
    }
    field('interval', ko ? /(\d+)분마다/g : /\bevery (\d+) (?:minutes?|mins?)\b/g, 30, 120, 1);
    field('duration', ko ? /(\d+)분(?:씩|간)?/g : /\b(?:for )?(\d+)[ -](?:minutes?|mins?)\b/g, 1, 15, 1);
    field(
      'speed',
      ko
        ? /(?:시속)?(\d+(?:\.\d+)?)(?:km\/h|km|킬로미터)(?:로|속도로)?/g
        : /\b(?:at )?(\d+(?:\.\d+)?) ?(?:km\/h|kmh|kph)\b/g,
      2,
      6.5,
      0.1,
    );
    field(
      'grade',
      ko
        ? /(?:경사도?)?(\d+(?:\.\d+)?)(?:%|퍼센트)(?:경사)?(?:에서|로)?/g
        : /(?:on |at )?(?:an? )?(\d+(?:\.\d+)?) ?% ?(?:grade|incline|slope)/g,
      0,
      15,
      0.5,
    );
    field(
      'carbs',
      ko
        ? /탄수화물(\d+)(?:g|그램)(?:을|으로|먹고)?/g
        : /\b(?:with )?(\d+) ?g (?:of )?(?:carbs?|carbohydrates?)\b/g,
      40,
      300,
      1,
    );
    field('gi', ko ? /(?:혈당지수|gi)(\d+)(?:로)?/g : /\bgi (\d+)\b/g, 35, 90, 1, 100);
    if (invalid) return null;
    const glucose = /(?:혈당|glucose)/.test(text);
    const insulin = /(?:인슐린|insulin)/.test(text);
    const signal = glucose && !insulin ? 'glucose' : 'insulin';
    const compact = text.replace(/\s+/g, '');
    if (ko) {
      if (
        !/^(?:(?:아침)?(?:식후|식사후|식사하고|먹고)|아침)?(?:걷기|걷고|걷는경우|걸으면|걸을때)(?:와|를|의|하면)?(?:(?:계속)?앉아있을때|앉기)?(?:혈당|인슐린|혈당과인슐린|혈당변화|인슐린변화)?(?:을|를)?(?:실측)?(?:비교|비교해|비교해줘|비교해주세요|비교보여줘|비교보여주세요|비교보기|비교열어줘|보여줘|보여주세요|실험|연구)?$/u.test(
          compact,
        )
      )
        return null;
      if (!/(?:비교|연구|실험|실측|보여)/u.test(compact) && !options.interval && compact !== '식후걷기')
        return null;
    } else if (
      !/^(?:please)?(?:showme|show|compare|open)?(?:the)?(?:glucose|insulin)?(?:post-?meal|after(?:a|the)?(?:meal|meals|breakfast))?(?:walkingbreaks|walking|walks?|walkbreaks)(?:after(?:a|the)?(?:meal|meals|breakfast))?(?:versussitting|vssitting)?(?:glucose|insulin)?(?:study|comparison)?(?:please)?$/.test(
        compact,
      )
    )
      return null;
    if (
      !ko &&
      !/(compare|study|comparison|show|open|breaks|versus|vssitting)/.test(compact) &&
      !options.interval &&
      !/^post-?mealwalking$/.test(compact)
    )
      return null;
    // Requiring explicit scheduling when a numeric field is present
    // prevents a single meal or walk being expanded to eleven events.
    if (Object.keys(options).length && !options.interval) return null;
    return Object.freeze({ options: Object.freeze(options), signal });
  }
  S.MealBreaks = Object.freeze({
    request,
    minutes,
    draws,
    endpoints,
    defaults,
    schedule,
    trial,
    area,
    effect,
  });
})(globalThis.HWMStudio);

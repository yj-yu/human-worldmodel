/* Editable apartment commands. Feed an ordinary sentence to the local
 * parser and walk its actual paths on a private copy of the day. Holding a
 * comparison or editing a quantity cannot play an action or open a model. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.HomeDay;
  const pieces = S.Foods.record('pie').box;
  const words = { ...S.ScenarioPrompt.numberWords, 반: 0.5, 'half a': 0.5, 'half an': 0.5, half: 0.5 };
  const amount = (x) => words[x.toLowerCase()] ?? Number(x.replace(',', ''));
  // Preserve the rest of the sentence. Match the longer numerals before
  // their suffixes, and retain one slot for a whole duration or box.
  const numeral = Object.keys(words)
    .sort((a, b) => b.length - a.length)
    .join('|');
  const number = `(?:${numeral}|\\d{1,3},\\d{3}|\\d+)(?:\\.\\d+)?`;
  const pattern = new RegExp(
    [
      `초코\\s*파이(?:\\s*정)?\\s*(${number})\\s*(개(?!월)|상자|박스)`,
      `(?<![\\w.])(${number})\\s+(?:(box(?:es)?)\\s+of\\s+)?(?:orion\\s+)?choco[ -]?pies?\\b`,
      `(?<![\\w.])(${number})\\s*(시간(?:\\s*반)?|분(?![량당해의])|개(?!월)|[°℃](?:\\s*C(?![a-z]))?|도(?!착)|%|m[lℓ](?![a-z])|rpm(?![a-z])|알피엠|와트|watts?\\b|w(?![a-z])|g(?![a-z])|mins?\\b|minutes?\\b|hours?\\b|hrs?\\b)`,
    ].join('|'),
    'giu',
  );
  function slots(text) {
    const out = [];
    for (const m of text.matchAll(pattern)) {
      const [raw, ko, unit, en, box, n, u] = m;
      let kind, value, format;
      if (ko || en) {
        kind = 'pieces';
        value = amount(ko || en) * (box || (ko && unit !== '개') ? pieces : 1);
        format = (x) => (ko ? '초코파이 ' + x + '개' : x + ' Choco Pie' + (x === 1 ? '' : 's'));
      } else {
        const type = u.toLowerCase();
        if (type === '분' && /(?:\d+|한|두|세|네)\s*시\s*$/u.test(text.slice(0, m.index))) continue;
        value = amount(n);
        if (type.startsWith('시간') || /^h/.test(type)) {
          kind = 'minutes';
          value = value * 60 + (type.endsWith('반') ? 30 : 0);
          format = (x) => x + (type.startsWith('시간') ? '분' : x === 1 ? ' minute' : ' minutes');
        } else {
          kind =
            type === '분' || /^min/.test(type)
              ? 'minutes'
              : /^w|와트/.test(type)
                ? 'watts'
                : type === 'rpm' || type === '알피엠'
                  ? 'rpm'
                  : type === '%'
                    ? 'percent'
                    : type === '개'
                      ? 'pieces'
                      : type === 'g'
                        ? 'grams'
                        : /^m/.test(type)
                          ? 'ml'
                          : 'degrees';
          const tail = raw.slice(n.length);
          format = (x) =>
            kind === 'minutes' && /^minutes?$/i.test(u) ? x + (x === 1 ? ' minute' : ' minutes') : x + tail;
        }
      }
      // Avoid creating an unusable slider for an invalid outlier.
      if (!Number.isFinite(value) || value > 10000) continue;
      const start = m.index,
        end = start + raw.length;
      out.push({ start, end, raw, value, kind, format });
    }
    return out;
  }
  function change(text, slot, x) {
    if (!Number.isFinite(x) || x < 0 || text.slice(slot.start, slot.end) !== slot.raw)
      throw new RangeError('foodUnit');
    return text.slice(0, slot.start) + slot.format(x) + text.slice(slot.end);
  }
  const actions = [
    ['water', '물', 'Water', '물 300mL 마시기', 'Drink 300 mL of water'],
    ['ergometer', '자전거', 'Bike', '실내 자전거 100W 10분 타기', 'Bike at 100W for 10 minutes'],
    ['clock', '휴식', 'Rest', '소파에서 20분 쉬기', 'Rest for 20 minutes on the sofa'],
    ['void', '화장실', 'Toilet', '소변 보기', 'Urinate'],
    ['wind', '창문', 'Window', '창문 50% 열기', 'Open the window 50%'],
    ['asleep', '수면', 'Sleep', '수면 60분', 'Sleep for 60 minutes'],
    ['coffee', '커피', 'Coffee', '커피 한 잔 마시기', 'Drink a cup of coffee'],
    ['edit', '책상', 'Desk', '책상에서 20분 일하기', 'Work at the desk for 20 minutes'],
    ['wash', '손 씻기', 'Wash hands', '손 씻기', 'Wash hands'],
    ['dishes', '설거지', 'Dishes', '설거지', 'Wash dishes'],
    ['heat', '실내 온도', 'Room °C', '실내온도 26도', 'Room temperature 26°C', true],
  ];
  function phrase(key, t) {
    if (key.startsWith('food-')) {
      const id = key.slice(5),
        r = S.Foods.record(id);
      if (id === 'pie') return t('초코파이 1개 먹기', 'Eat 1 Choco Pie');
      return t(
        r.name[0].split(' ·')[0] + ' ' + r.grams + 'g 먹기',
        'Eat ' + r.grams + ' g ' + r.name[1].replace(' with broth', ''),
      );
    }
    const row = actions.find(([id]) => id === key);
    if (!row) throw new RangeError('homeEvent');
    return t(row[3], row[4]);
  }
  function append(text, key, t) {
    const part = phrase(key, t);
    const prior = text.trim().replace(/[,;]+$/, '');
    const before = actions.find(([id]) => id === key)?.[5];
    return (before ? [part, prior] : [prior, part]).filter(Boolean).join(', ');
  }
  async function project(text, record, player) {
    // The optional language model is reserved for explicit requests.
    const result = await S.HomeCommand.read(text, record, S.ScenarioPrompt.parse);
    if (!result.jobs?.length) return { text, result };
    const start = result.setup?.day ?? record.day;
    const track = S.HomeJourney.build(
      start,
      player,
      result.jobs.map((job) => ({ job })),
    );
    const day = track.day;
    const length = day.at - start.at;
    const samples = day.run.samples.filter((v) => v.at >= start.at);
    return { text, result, track, day, start, length, samples };
  }
  // Extending only the shorter trace keeps both endpoints at the same
  // elapsed time. Never add padding to the chosen task list or saved day.
  function align(current, held = null) {
    const length = Math.max(current.length, held?.length ?? 0);
    const extend = (plan) => {
      let tail = plan.day;
      const until = plan.start.at + length;
      while (tail.at < until) tail = H.wait(tail, Math.min(240, until - tail.at));
      return { plan, tail, rest: length - plan.length };
    };
    return { length, items: held ? [extend(held), extend(current)] : [extend(current)] };
  }
  const metrics = [
    ['glucose', '혈당', 'Glucose', 'mg/dL', 1],
    ['hr', '심박수', 'Heart rate', 'bpm', 0],
    ['bladder', '방광', 'Bladder', 'mL', 0],
    ['ventilation', '분당 환기량', 'Ventilation', 'L/min', 1],
  ];
  function values({ items, length }, metric) {
    if (!metrics.some((m) => m[0] === metric)) throw new RangeError('metric');
    return items.map(({ plan, tail }) => {
      const series = Array.from(tail.run.data[metric].slice(plan.start.at, plan.start.at + length + 1));
      return { series, peak: Math.max(...series), last: series.at(-1), first: series[0] };
    });
  }
  // Each row is an observation, including both endpoints. A void appears
  // at its actual minute. No plan text enters a spreadsheet.
  function csv({ items, length }) {
    const rows = [
      'plan,elapsed_min,day_minute,local_minute_of_day,plan_duration_min,added_rest,glucose_mg_dL,hr_bpm,bladder_mL,ventilation_L_min,void_mL,urine_glucose_mg,urine_glucose_mg_dL,urine_glucose_pct_w_v',
    ];
    for (const [i, { plan, tail }] of items.entries()) {
      const samples = new Map(plan.samples.map((q) => [q.at, q]));
      for (let m = 0; m <= length; m++) {
        const at = plan.start.at + m;
        const s = samples.get(at);
        const vals = metrics.map(([key]) => tail.run.data[key][at]);
        rows.push(
          [
            i ? 'B' : 'A',
            m,
            at,
            (plan.start.start + at) % 1440,
            plan.length,
            Number(m > plan.length),
            ...vals,
            s?.ml,
            s?.mg,
            s?.mgDl,
            s?.weightVolumePct,
          ].join(','),
        );
      }
    }
    return rows.join('\r\n') + '\r\n';
  }
  S.HomeComposer = Object.freeze({
    slots,
    change,
    actions,
    phrase,
    append,
    project,
    align,
    metrics,
    values,
    csv,
  });
})(globalThis);

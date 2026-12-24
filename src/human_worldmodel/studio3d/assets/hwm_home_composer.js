/* Editable apartment commands. Feed an ordinary sentence to the local
 * parser and walk its actual paths on a private copy of the day. Holding a
 * comparison or editing a quantity cannot play an action or open a model. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.HomeDay;
  const ranges = {
    pieces: [1, 24, 1, '개', 'pieces'],
    minutes: [1, 120, 1, '분', 'min'],
    watts: [50, 200, 5, 'W', 'W'],
    percent: [0, 100, 5, '%', '%'],
    ml: [10, 1500, 10, 'mL', 'mL'],
    grams: [1, 800, 1, 'g', 'g'],
    rpm: [50, 110, 5, 'rpm', 'rpm'],
    degrees: [20, 36, 1, '°C', '°C'],
  };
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
      `(?<![\\w.])(${number})\\s*(개(?!월)|[°℃](?:\\s*C(?![a-z]))?|도(?!착)|%|(?:m[lℓ]|cc|l(?:it(?:er|re)s?)?)(?![a-z/])|밀리리터|리터|rpm(?![a-z])|알피엠|와트|watts?\\b|w(?![a-z])|(?:g|grams?)(?![a-z/])|그램|그람)`,
    ].join('|'),
    'giu',
  );
  function slots(text) {
    const out = S.ScenarioPrompt.durations(text);
    for (const m of text.matchAll(pattern)) {
      const [raw, ko, unit, en, box, n, u] = m;
      let kind, value, format;
      if (ko || en) {
        kind = 'pieces';
        value = amount(ko || en) * (box || (ko && unit !== '개') ? pieces : 1);
        format = (x) => (ko ? '초코파이 ' + x + '개' : x + ' Choco Pie' + (x === 1 ? '' : 's'));
      } else {
        const type = u.toLowerCase();
        value = amount(n);
        const litres = /^(?:l|리터)/.test(type);
        if (litres) value = Math.round(value * 1000 * 100) / 100;
        kind = /^w|와트/.test(type)
          ? 'watts'
          : type === 'rpm' || type === '알피엠'
            ? 'rpm'
            : type === '%'
              ? 'percent'
              : type === '개'
                ? 'pieces'
                : /^(?:g|그램|그람)/.test(type)
                  ? 'grams'
                  : litres || /^(?:m|cc|밀리리터)/.test(type)
                    ? 'ml'
                    : 'degrees';
        const tail = raw.slice(n.length);
        if (litres) format = (x) => x + (type === '리터' ? 'mL' : ' mL');
        else if (/^grams?$/.test(type)) format = (x) => x + (x === 1 ? ' gram' : ' grams');
        else format = (x) => x + tail;
      }
      // Avoid creating an unusable slider for an invalid outlier.
      if (!Number.isFinite(value) || value > 10000) continue;
      const start = m.index,
        end = start + raw.length;
      out.push({ start, end, raw, value, kind, format, box: ko || en ? pieces : null });
    }
    return out.sort((a, b) => a.start - b.start);
  }
  function change(text, slot, x) {
    if (!Number.isFinite(x) || x < 0 || text.slice(slot.start, slot.end) !== slot.raw)
      throw new RangeError('foodUnit');
    return text.slice(0, slot.start) + slot.format(x) + text.slice(slot.end);
  }
  const actions = [
    ['water', '물', 'Water', '물 300mL 마시기', 'Drink 300 mL of water'],
    ['walk', '산책', 'Walk', '집 안에서 5분 걷기', 'Walk indoors for 5 minutes'],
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
    ['ventilation', '분당 환기량', 'Ventilation', 'L/min', 1],
    ['bladder', '방광 잔량', 'Bladder', 'mL', 0],
    ['urineMass', '방광 포도당량', 'Glucose mass', 'mg', 2],
    ['urinePct', '요당 농도', 'Urine glucose', '% w/v', 5],
  ];
  // One balance per simulated run for the graph, both posed views and
  // the spreadsheet. Never infer current contents from the next sample.
  const cache = new WeakMap();
  function ledger(run) {
    if (!cache.has(run)) cache.set(run, S.Pathway.ledger(run));
    return cache.get(run);
  }
  const urinary = (key) => key === 'urinePct' || key === 'urineMass';
  function mixture(r, t) {
    const ml = r.beforeVolume[t],
      mg = r.beforeMass[t];
    const mgDl = r.concentration[t],
      after = r.volume[t];
    return {
      ml,
      mg,
      mgDl,
      urinePct: mgDl === null ? null : mgDl / 1000,
      voided: r.voided[t],
      after,
      residual: r.mass[t],
      afterPct: after > 0 ? r.mass[t] / (10 * after) : null,
    };
  }
  function values({ items, length }, metric) {
    if (!metrics.some((m) => m[0] === metric)) throw new RangeError('metric');
    return items.map(({ plan, tail }) => {
      const start = plan.start.at;
      let series,
        mix = null;
      if (urinary(metric)) {
        const { renal } = ledger(tail.run);
        mix = Array.from({ length: length + 1 }, (_, i) => mixture(renal, start + i));
        series = mix.map((q) => (metric === 'urinePct' ? q.urinePct : q.mg));
      } else series = Array.from(tail.run.data[metric].slice(start, start + length + 1));
      const valid = series.filter(Number.isFinite);
      return {
        series,
        mix,
        peak: valid.length ? Math.max(...valid) : null,
        last: series.at(-1),
        first: series[0],
      };
    });
  }
  function gap(a, b) {
    return Number.isFinite(a) && Number.isFinite(b) ? b - a : null;
  }
  function scale(rows, metric) {
    const points = rows.flatMap((row) => row.series).filter(Number.isFinite);
    const low = points.length ? Math.min(...points) : 0,
      high = points.length ? Math.max(...points) : 0;
    const span = Math.max(
      high - low,
      metric === 'urinePct' ? 0.0001 : metric === 'urineMass' ? 0.1 : metric === 'ventilation' ? 2 : 10,
    );
    return (v) => (v - (low + high) / 2) / span;
  }
  // Separate the contents before a void from the following minute.
  // A missing concentration is a gap. Highlight real collection events.
  function path(row, x, y, base) {
    let line = '',
      area = '',
      start = 0,
      run = '';
    const marks = [];
    function finish(i) {
      if (!run) return;
      const end = x(i).toFixed(2);
      line += run + (i === start ? 'h0.1' : '');
      area += run + 'L' + end + ' ' + base + 'H' + x(start).toFixed(2) + 'Z';
      run = '';
    }
    row.series.forEach((v, i) => {
      if (v === null) {
        finish(i - 1);
        return;
      }
      const a = x(i).toFixed(2),
        b = y(v).toFixed(2);
      if (!run) start = i;
      run += (run ? 'L' : 'M') + a + ',' + b;
      if (row.mix?.[i].voided > 0) {
        marks.push([a, b, i]);
        finish(i);
      }
    });
    finish(row.series.length - 1);
    return { line, area, marks };
  }
  // Each row is an observation, including both endpoints. A void appears
  // at its actual minute. No plan text enters a spreadsheet.
  function csv({ items, length }) {
    const rows = [
      'plan,elapsed_min,day_minute,local_minute_of_day,plan_duration_min,added_rest,glucose_mg_dL,hr_bpm,bladder_mL,ventilation_L_min,void_mL,urine_glucose_mg,urine_glucose_mg_dL,urine_glucose_pct_w_v,bladder_before_mL,bladder_glucose_before_mg,bladder_glucose_before_mg_dL,bladder_glucose_before_pct_w_v,bladder_glucose_after_mg,bladder_glucose_after_pct_w_v',
    ];
    for (const [i, { plan, tail }] of items.entries()) {
      const { renal } = ledger(tail.run);
      const samples = new Map(plan.samples.map((q) => [q.at, q]));
      for (let m = 0; m <= length; m++) {
        const at = plan.start.at + m;
        const s = samples.get(at);
        const q = mixture(renal, at),
          { glucose, hr, bladder, ventilation } = tail.run.data;
        rows.push(
          [
            i ? 'B' : 'A',
            m,
            at,
            (plan.start.start + at) % 1440,
            plan.length,
            Number(m > plan.length),
            glucose[at],
            hr[at],
            bladder[at],
            ventilation[at],
            s?.ml,
            s?.mg,
            s?.mgDl,
            s?.weightVolumePct,
            q.ml,
            q.mg,
            q.mgDl,
            q.urinePct,
            q.residual,
            q.afterPct,
          ].join(','),
        );
      }
    }
    return rows.join('\r\n') + '\r\n';
  }
  S.HomeComposer = Object.freeze({
    ranges,
    slots,
    change,
    actions,
    phrase,
    append,
    project,
    align,
    metrics,
    ledger,
    urinary,
    mixture,
    scale,
    path,
    gap,
    values,
    csv,
  });
})(globalThis);

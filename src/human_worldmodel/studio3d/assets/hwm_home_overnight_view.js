/* Scrubbing reads independent, reversible home ledgers. The controller
 * receives only the selected settings when the player presses Start. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.HomeDay,
    N = S.HomeOvernight,
    J = S.HomeJourney,
    B = S.HomeView,
    V = S.WorldView;
  const actions = {
    meal: ['식사', 'Meal'],
    ergometer: ['실내 자전거', 'Cycling'],
    drink: ['잠들기 전 물', 'Bedtime water'],
    water: ['물 마시기', 'Drinking water'],
    sleep: ['기준에 닿을 때까지 수면', 'Sleep to threshold'],
    asleep: ['수면', 'Sleeping'],
    alarm: ['알람까지 수면', 'Sleep to alarm'],
    toilet: ['화장실', 'Bathroom'],
    void: ['배뇨', 'Voiding'],
    wash: ['손 씻기', 'Washing hands'],
    walk: ['이동', 'Walking'],
    rest: ['휴식', 'Resting'],
    arrive: ['침대에 앉기', 'Sit on bed'],
  };
  const names = {
    bladder: ['방광', 'Bladder', 'mL'],
    pressure: ['수면 압력', 'Sleep drive', '%'],
    hr: ['심박수', 'Pulse', 'bpm'],
    glucose: ['혈당', 'Glucose', 'mg/dL'],
    stomach: ['위', 'Stomach', 'g'],
    intestine: ['소장', 'Intestine', 'g'],
    insulin: ['인슐린', 'Insulin', 'µU/mL'],
    urine: ['요당 농도', 'Urine glucose', 'mg/dL'],
  };
  const layers = [
    [0, 'profile', '인물', 'Person'],
    [4, 'water', '비뇨', 'Urinary'],
    [1, 'pulse', '심폐', 'Chest'],
    [3, 'meal', '소화', 'Gut'],
  ];
  const title = (key, t) => t(...actions[key]);
  const num = (n, d = 1) => Number(n).toFixed(d);
  const two = (n) => String(n).padStart(2, '0');
  const clock = (m) => two(Math.floor(m / 60)) + ':' + two(m % 60);
  const stamp = (r, at) => clock(N.clock(r.day, at));
  const length = (m) => Math.floor(m / 60) + 'h ' + two(m % 60) + 'm';
  const button = (key, caption, body = '', attributes = '') =>
    B.btn('on-' + key, caption, body, '', attributes);
  const badge = (i) => (i ? 'B' : 'A');
  const pathName = (n, t) => (n ? t('물 ' + n + ' mL', 'Water ' + n + ' mL') : t('물 생략', 'No drink'));
  function settings(day, options = {}, example = false) {
    const empty = !day.at && !day.events.length;
    const evening = empty && example;
    const plate = N.recipe(options.before);
    const start = evening ? (options.before ? 1330 : 1350) : N.clock(day);
    const window = options.minutes ?? (evening ? (options.before ? 530 : 510) : Math.min(480, 1440 - day.at));
    const end = options.alarm ?? (start + window) % 1440;
    return {
      empty,
      start,
      end,
      water: options.water ?? (example ? 400 : 0),
      limit: options.limit ?? 350,
      wake: empty && (start >= 1020 || start < 240) ? '07:00' : '',
      plate,
      compareClock: !!options.compareClock,
      before: options.before,
      pulse: !!day.person.sleepPulse,
    };
  }
  function plateEditor(plate, t, compareClock) {
    if (!plate) return '';
    const mass = (side, grams) =>
      `<label id="hm-on-label-${side}"><span>${side.toUpperCase()} · g</span><input id="hm-on-mass-${side}" type="number" inputmode="decimal" min="1" max="2000" step="0.01" value="${grams}" required></label>`;
    return `<div class="on-inputs on-serving">
      <label><span>${t('음식', 'Food')}</span>
      <select id="hm-on-food">${S.Foods.labels.map((id) => `<option value="${id}" ${id === plate.id ? 'selected' : ''}>${t(...S.Foods.record(id).name)}</option>`).join('')}</select></label>
      ${mass('a', plate.grams)}
      ${mass('b', portion(plate))}
      <label><span>${t('비교 항목', 'Vary')}</span><select id="hm-on-vary"><option value="food">${t('식사량', 'Portion')}</option><option value="water">${t('물', 'Water')}</option><option value="clock" ${compareClock ? 'selected' : ''}>${t('시각 효과', 'Clock')}</option></select></label>
      </div>`;
  }
  function portion({ id, grams }) {
    const unit = S.Foods.record(id).grams;
    return grams > unit ? unit : Math.max(1, Math.round(grams * 50) / 100);
  }
  function plateText(plan, t) {
    return (plan.before || [])
      .filter((j) => j.input.kind === 'meal')
      .map(({ input: q }) => {
        const f = S.Foods;
        const single = q.items?.length === 1 ? q.items[0] : null;
        const name = q.items ? f.describe(q.items, t) : t('식사', 'Meal');
        const pieces = single ? single.grams / f.record(single.id).grams : null;
        let count = '';
        if (Number.isInteger(pieces) && pieces > 1) {
          const [ko, en] = f.record(single.id).unit;
          count = ' · ' + t(pieces + ko, pieces + ' ' + en + (en === 'glass' ? 'es' : 's'));
        }
        const sugar =
          q.sugars == null || (q.items && f.total(q.items).missing.includes('sugars'))
            ? t('당류 자료 미상', 'Sugars unknown')
            : t('당류 ', 'Sugars ') + q.sugars + ' g';
        return (
          name +
          count +
          ' · ' +
          t('탄수화물 ', 'Carbs ') +
          q.amount +
          ' g · ' +
          sugar +
          ' · ' +
          q.duration +
          t('분', ' min')
        );
      })
      .join(' / ');
  }
  function markup(values, t) {
    const { empty, start, end, water, limit, pulse } = values;
    const time = (name, v, label, fixed = false) =>
      `<label><span>${label}</span><input type="time" id="hm-on-${name}" step="60" value="${clock(v)}" required ${fixed ? 'readonly' : ''}></label>`;
    const field = (name, v, label, min, max) =>
      `<label><span>${label}</span><span class="on-field"><input id="hm-on-${name}" type="number" inputmode="numeric" required min="${min}" max="${max}" step="1" value="${v}"><small>mL</small></span></label>`;
    return `<form id="hm-overnight" novalidate>
      ${values.before ? button('edit', t('시간과 섭취량 조절', 'Edit time and intake'), `<span id="hm-on-settings"></span><b>${t('조절', 'Edit')}</b>`, 'aria-controls="hm-on-config" aria-expanded="false"') : ''}
      <div id="hm-on-config">
      <div class="on-inputs">
        ${time('from', start, t('시작', 'Start'), !empty)}
        ${time('until', end, t('알람', 'Alarm'))}
        ${field('dose', water, t('마실 물', 'Water'), 0, 1000)}
        ${field('level', limit, t('깨울 기준', 'Wake at'), 100, 500)}
      </div>
      ${plateEditor(values.plate, t, values.compareClock)}
      ${empty ? `<label class="on-wake">${t('직전 기상', 'Last wake')}<input type="time" step="60" id="hm-on-wake" value="${values.wake}"><small>${t('수면 압력에만 반영', 'Affects sleep drive only')}</small></label>` : ''}
      </div>
      ${
        values.plate
          ? `<div id="hm-on-clock" hidden>
        ${empty ? `<div role="group" aria-label="${t('같은 길이로 시작 시각 이동', 'Shift the interval to start at')}">${button('am', t('아침 08시부터', 'Start at 08:00'), '08:00', 'aria-pressed="false"')}${button('pm', t('밤 10시 10분부터', 'Start at 22:10'), '22:10', 'aria-pressed="false"')}</div>` : ''}
        <small>${t('인슐린 작용 배율 · 하루 전체 재계산', 'Insulin action · full day recalculated')}</small>
        <div id="hm-on-gain"></div>
      </div>`
          : ''
      }
      <div id="hm-on-problem" hidden role="alert"></div>
      <div id="hm-on-results" hidden>
        <div class="on-options" role="group" aria-label="${t('실행할 경로', 'Path to run')}">${[0, 1].map((i) => button('pick-' + i, badge(i), '', 'aria-pressed="false"')).join('')}</div>
        <div id="hm-on-recipe" hidden></div>
        ${S.HomeTrace.markup(t, button)}
        <div class="on-measures" role="group" aria-label="${t('몸 상태 지표', 'Body metric')}">
          ${Object.entries(names)
            .slice(0, values.before ? 8 : 4)
            .map(([key, p]) => button('key-' + key, t(p[0], p[1]), '', 'aria-pressed="false"'))
            .join('')}
        </div>
        <div id="hm-on-graph">
          <svg aria-hidden="true" viewBox="0 0 400 105" preserveAspectRatio="none"></svg>
          <div id="hm-on-hair" aria-hidden="true"></div>
          <input type="range" id="hm-on-seek" min="0" step="1" aria-label="${t('두 경로의 같은 시각', 'Same time in both paths')}">
        </div>
        <div id="hm-on-axis"></div>
        <div class="on-line">
         ${button('earlier', t('1분 전', 'One minute earlier'), V.icon('left', 16))}
         <output id="hm-on-compare" for="hm-on-seek"></output>
         ${button('later', t('1분 뒤', 'One minute later'), V.icon('right', 16))}
        </div>
        <div id="hm-on-events"></div>
        <div id="hm-on-sample" hidden></div>
        ${button('trace-open', t('소변 1분치 추적', 'Trace one minute of urine'), V.icon('water', 15) + t('소변 1분치 추적', 'Trace one minute of urine') + V.icon('right', 14))}
        <div id="hm-on-caution" hidden></div>
        <div class="on-run">
          ${B.action('task-tour', t('동선 보기', 'Route film'), 'film', 'hm-secondary')}
          <button class="hm-go" type="submit" id="hm-on-start"></button>
        </div>
        <div class="on-pause">${B.manual(t, true)}
          ${button('csv', t('두 경로 분당 CSV', 'Both paths by minute'), V.icon('folder', 15) + ' CSV')}</div>
      </div>
      <details class="on-notes"><summary>${t('계산 조건과 한계', 'Rules and limits')}</summary>
        <label class="hm-manual"><input type="checkbox" id="hm-on-pulse" ${pulse ? 'checked' : ''}>${t('수면 맥박 실험 · 하루 전체', 'Sleep pulse experiment · whole day')}</label>
        <p>${t('시작부터 알람까지 5분~12시간입니다. 이동 거리 75m마다 1분, 물 마시기와 배뇨, 손 씻기에 각각 1분이 듭니다. 다시 잠들 시간이 1분도 남지 않으면 알람이 우선입니다.', 'Allow 5 min to 12 h. Each 75 m of travel, drink, void and hand wash takes one minute. The alarm takes priority unless at least one minute of sleep would remain.')}</p>
        <p>${values.plate ? t('식사량 비교는 같은 음식과 식사 시간, 물 섭취량을 유지합니다. 물 비교에서는 같은 음식을 같은 양으로 먹습니다. ', 'The portion comparison holds food type, eating duration and water fixed. Water comparisons hold portions fixed. ') : ''}${t('물 비교에서 B는 추가할 물만 바꾸고 같은 알람과 기준을 씁니다. A가 0이면 B는 250 mL입니다. 이동과 행동 시간도 달라집니다. 그래프의 수직선은 배출 전후를 잇습니다.', 'In water mode B changes the extra water, keeping the same alarm and threshold. When A is zero, B adds 250 mL. Travel and activity time may change. Vertical drops join values before and after each void.')}</p>
        <p>${t('기준은 게임 규칙입니다. 요의나 각성 확률을 추정하지 않습니다. 수면 단계, 밤낮에 따른 소변 생성의 변화, 다시 잠드는 시간은 생략합니다. 검체와 혈당은 모의 수치입니다.', 'The threshold is a game rule. It cannot estimate urge or waking probability. Sleep stages, day–night variation in urine production and sleep latency are omitted. Samples and glucose are simulated.')}</p>
        ${values.before ? `<p>${t('식후 1시간은 다 먹은 뒤부터 셉니다. 최고 혈당은 이 구간 전체의 첫 최고점입니다. 위와 소장은 소화 가능한 탄수화물의 질량입니다. 요당 농도는 배출 직전 방광의 값이며, 비어 있을 때는 표시하지 않습니다. 음식의 당류가 그대로 소변으로 옮겨가는 것은 아닙니다.', 'One hour starts when eating ends. Peak glucose is the first maximum over this interval. Stomach and intestine show available carbohydrate. Urine glucose uses the bladder concentration before any void, with gaps for an empty bladder. Food sugars do not pass unchanged into urine.')}</p>` : ''}
        ${values.before ? `<p>${t('시각 효과 비교에서 A는 오전 9시 30분 1.22배, 밤 9시 30분 0.78배인 하루 주기를 따릅니다. B는 인슐린 작용의 시각 배율만 1로 고정합니다. 두 경로에서 식사와 물은 같습니다. 배율은 현재 선택한 분의 값입니다. 시작을 누르면 선택한 방식으로 이전 식사를 포함한 하루 전체를 다시 계산합니다.', 'In clock mode A peaks at 1.22× at 09:30 and falls to 0.78× at 21:30. B fixes only this multiplier at 1×. Both paths keep the same food and water. The multiplier follows the selected minute. Starting a path applies the setting to the full day, including earlier meals.')}</p><p>${t('시각 가정만으로도 요당 차이가 크게 나타날 수 있습니다. 개인의 시각 효과나 검체를 예측할 수 없습니다.', 'The timing assumption can amplify differences in simulated urine glucose. It cannot predict a person’s timing effect or test result.')}</p>` : ''}
        <p>${t('1분치 추적은 해당 분의 끝까지 두 콩팥이 만든 소변에 가상의 표시를 붙입니다. 요관의 좌우 표시는 같은 자료입니다. 색은 포도당 농도를 나타냅니다. 0에서 1,000 mg/dL까지 로그 눈금을 쓰며 실제 소변색과 다릅니다. 방광에 도착하면 그 분의 배뇨 전에 섞입니다. 방광 그림의 표시 범위는 40~550 mL입니다. 빈 방광의 농도는 표시하지 않습니다.', 'Mark urine formed by both kidneys in the minute ending at the chosen time. Both ureters show the same combined reading. Colour uses a 0–1,000 mg/dL log scale for glucose. It does not depict the appearance of urine. Arrivals mix before a void in the same minute. Bladder shape covers 40–550 mL. Empty concentrations are blank.')}</p>
        <p>${t('배설 최고점은 처음 도착 가능한 검체까지 방광에 들어올 수 있는 분 중 포도당 배설량이 가장 큰 분입니다. A와 B를 바꿔도 표시한 분을 유지합니다. 검체가 없으면 종료 시각을 사용합니다. CSV는 각 분의 배출을 마친 값입니다.', 'Peak excretion marks the minute with the largest glucose mass that could arrive by the first reachable sample, or by the end. Switching paths keeps that minute. CSV rows use completed withdrawals.')}</p>
        <p>${S.HomeBedView.notes(t)} ${S.HomeBedView.credit(t)}</p>
        ${values.before ? S.WorldView.research(t, 'daytime') : ''}
        ${S.WorldView.research(t, 'nocturnal')} ${S.WorldView.research(t, 'flow')}
      </details>
    </form>`;
  }
  function hud(t, flat) {
    return `<div id="hm-on-hud" hidden>
      ${flat ? '' : `<div id="hm-on-drag" tabindex="0" role="group" aria-label="${t('장면 회전 · 방향키 또는 드래그, +와 −로 확대와 축소, 0으로 초기화', 'Rotate with arrows or drag. Zoom with + and −. Reset with 0.')}"></div>`}
      <div class="on-play hm-glass">
        ${button('reset', t('처음으로', 'Rewind'), V.icon('reset', 16))}
        ${button('play', t('이 장면부터 미리 재생', 'Play preview from here'), V.icon('play', 16))}
        ${button('speed', t('재생 속도', 'Playback speed'), '1×')}
        ${button('trace-badge', t('소변 1분치 추적', 'Trace one minute of urine'), V.icon('water', 14) + t('1분 추적', 'Trace'))}
        ${flat ? '' : button('home', t('시점 초기화', 'Reset camera'), V.icon('focus', 16), 'hidden')}
      </div>
      <div class="on-clock hm-glass"><small id="hm-on-caption"></small><strong id="hm-on-now"></strong>
      <span id="hm-on-place"></span></div>
      ${
        flat
          ? ''
          : `<div class="on-layers hm-glass" role="group" aria-label="${t('인물과 장기', 'Person and organs')}">
        ${layers.map(([id, icon, ko, en]) => button('layer-' + id, t(ko, en), V.icon(icon, 16) + `<span>${t(ko, en)}</span>`, 'aria-pressed="' + (id === 0) + '"')).join('')}
      </div>`
      }
      <div id="hm-on-values" class="hm-glass"></div>
    </div>`;
  }

  const onset = (s) => (s.awake ? s.at : s.hit);
  function events(r, t) {
    const { stats: q } = r;
    const items = [];
    const jump = (at, label) =>
      button(
        'jump-' + at,
        label + ' ' + stamp(r, at),
        label + ' <b>' + stamp(r, at) + '</b>',
        'data-minute="' + at + '"',
      );
    const insights = [];
    let served = false;
    for (const { best } of r.steps) {
      const { job, at, end } = best;
      const kind = job.input.kind;
      if (kind === 'asleep') break;
      if (kind === 'void') continue;
      if (kind === 'meal') {
        served = true;
        insights.push([at + Math.floor((end - at) / 2), t('식사', 'Meal')]);
        if (end + 60 <= q.end) insights.push([end + 60, t('식후 1시간', '1h later')]);
      } else if (kind === 'water') insights.push([at, t('물', 'Drink')]);
      else if (best.prepared) insights.push([at, title(kind, t)]);
    }
    if (served) insights.push([N.peakAt(r, 'glucose'), t('최고 혈당', 'Peak glucose')]);
    for (const sample of q.samples) {
      insights.push([
        onset(sample),
        sample.requested ? t('배뇨', 'Void') : sample.awake ? t('자기 전', 'Before bed') : t('깸', 'Wake'),
      ]);
      if (sample.hit !== sample.at && !sample.awake) insights.push([sample.at, t('배뇨', 'Void')]);
    }
    for (const [at, k] of insights.sort((a, b) => a[0] - b[0])) items.push(jump(at, k));
    if (q.deferred !== null) items.push(jump(q.deferred, t('알람 우선', 'Deferred')));
    items.push(jump(q.end, t('기상', 'Alarm')));
    return items.join('');
  }
  function sampleText(s, t) {
    if (s.mgDl == null) return t('빈 검체', 'Empty sample');
    return `<strong>${num(s.ml)} mL</strong> · ${t('포도당', 'Glucose')} ${num(s.mg, 3)} mg
    <br>${num(s.mgDl, 3)} mg/dL · ${num(s.weightVolumePct, 5)}% w/v`;
  }
  function warning(r, t) {
    const { stats: q } = r;
    return [
      r.plan?.before?.some((j) => j.input.kind === 'meal' && j.input.amount > 150 + 1e-9)
        ? t('큰 섭취량은 검증 범위 밖입니다.', 'Large portions are outside validation.')
        : null,
      q.deferred !== null
        ? t(
            stamp(r, q.deferred) + '에 기준에 닿지만 다녀와서 잘 시간이 부족해 기상까지 잡니다.',
            'Threshold at ' +
              stamp(r, q.deferred) +
              '. Too little time for a round trip and more sleep. The alarm wins.',
          )
        : null,
      q.peak > 600
        ? t(
            '모의 부피가 600 mL를 넘는 구간은 해석 범위 밖입니다.',
            'Volumes over 600 mL are outside this illustration’s range.',
          )
        : null,
    ]
      .filter(Boolean)
      .join(' ');
  }
  function graph(runs, key, selected) {
    const paths = [];
    const ref = runs[selected],
      { start, end, limit } = ref.plan;
    const voids = key === 'bladder';
    const all = [];
    for (const r of runs) {
      if (!r.stats) {
        paths.push(null);
        continue;
      }
      const row = [];
      let j = 0;
      const data = N.series(r.day, key);
      for (let at = start; at <= end; at++) {
        if (voids && r.stats.samples[j]?.at === at) {
          const before = data[at] + r.stats.samples[j++].ml;
          row.push([at, before]);
          all.push(before);
        }
        if (data[at] !== null) all.push(data[at]);
        row.push([at, data[at]]);
      }
      paths.push(row);
    }
    if (!all.length) all.push(0);
    const lo = voids ? 0 : Math.floor(Math.min(...all)) - 0.5;
    const hi = voids ? Math.ceil(Math.max(limit, ...all) / 50) * 50 + 20 : Math.ceil(Math.max(...all)) + 0.5;
    const x = (at) => num((400 * (at - start)) / (end - start), 2);
    const y = (v) => num(97 - ((v - lo) * 86) / (hi - lo), 2);
    let output = '<path class="on-grid" d="M0 11H400M0 54H400M0 97H400M100 7V99M200 7V99M300 7V99"/>';
    if (voids) output += `<path class="on-limit" d="M0 ${y(limit)}H400"/>`;
    for (const i of [1 - selected, selected]) {
      const path = paths[i];
      if (!path) continue;
      let points = [];
      const segment = () => {
        if (points.length)
          output += `<polyline class="on-curve on-${badge(i)} ${i === selected ? 'selected' : ''}" points="${points.join(' ')}"/>`;
        points = [];
      };
      for (const [at, v] of path) {
        if (v === null) segment();
        else points.push(x(at) + ',' + y(v));
      }
      segment();
      if (voids)
        for (const sample of runs[i].stats.samples) {
          output += `<circle class="on-pt-${badge(i)}" cx="${x(sample.at)}" cy="${y(sample.ml + sample.remaining)}" r="3.6"/>`;
        }
      output += `<circle class="on-pt-${badge(i)}" id="hm-on-cursor-${i}" cx="0" cy="0" r="4.4"/>`;
    }
    return { x, y, output };
  }
  function summary(live, l) {
    const { t } = l;
    const { plan, day } = live;
    const q = N.summarize(live);
    return `<div class="on-record">
      <header><span>${l.at(day.start, plan.start)} → ${l.at(day.start, plan.end)}</span>
      <b>${t('수면', 'Sleep')} ${length(q.asleep)}</b>
      <span>${pathName(plan.water, t)} · ${t('기준', 'Threshold')} ${plan.limit} mL</span></header>
      <div class="on-grid-stats">
      ${[
        [t('수면 중 깸', 'Awakenings'), q.wakes.length],
        [t('가장 긴 수면', 'Longest sleep'), length(q.longest)],
        [t('잠든 뒤 깬 시간', 'Awake after onset'), q.awake + t('분', ' min')],
        [t('기상 시 방광', 'Bladder at alarm'), num(q.bladder) + ' mL'],
        [t('수면 압력', 'Sleep drive'), num(q.pressure) + '%'],
        [t('심박수', 'Pulse'), num(q.pulse) + ' bpm'],
      ]
        .map(([a, v]) => `<div>${a}<strong>${v}</strong></div>`)
        .join('')}
      </div>
      <p>${plateText(plan, t)}</p>
      ${plan.before?.some((j) => j.input.kind === 'meal') ? `<p>${day.person.fixedInsulinClock ? t('인슐린 작용의 시각 배율 1× 고정 · 하루 전체', 'Time multiplier for insulin action fixed at 1× all day') : t('인슐린 작용의 시각 배율 0.78~1.22×', 'Time multiplier for insulin action 0.78–1.22×')}</p>` : ''}
      <p>${warning({ stats: q, day, plan }, t)}</p>
      ${q.samples
        .map(
          (
            s,
          ) => `<article><b>${s.requested ? t('지정한 배뇨', 'Requested void') : s.awake ? t('잠들기 전', 'Before sleep') : t('깬 시각', 'Woke at')} ${l.at(day.start, s.hit ?? s.at)} · ${t('검체', 'Sample')} ${l.at(day.start, s.at)}</b>
        <p>${sampleText(s, t)}</p>${S.HomeUroView.trigger(t, s.at)}</article>`,
        )
        .join('')}
      <p>${t('정해 둔 부피에서 깨는 가상 인물입니다. 각성이나 검체는 개인 예측값이 아닙니다.', 'This simulated character wakes at a game threshold. Samples and wake times cannot predict yours.')}</p>
      ${B.action('live-save', t('분당 수치 CSV', 'Minute data CSV'), 'folder', 'hm-secondary')}
      ${B.action('live-journal', t('동작 다시 보기', 'Open activity log'), 'film', 'hm-secondary')}
      ${B.action('body', t('전신으로 이어 보기', 'Continue in body view'), 'group', 'hm-go')}
    </div>`;
  }

  // Pointer, wheel and keyboard all change the local preview camera.
  // The player and the camera used for the actual trip stay untouched.
  function cameraPad(pad, changed) {
    const clamp = (x, l, h) => Math.min(h, Math.max(l, x));
    const points = new Map();
    let orbit = null;
    function adjust(dx, dy, scale = 1) {
      const { azimuth, tilt, zoom } = orbit ?? { azimuth: 0, tilt: 0, zoom: 1 };
      orbit = {
        azimuth: azimuth + dx,
        tilt: clamp(tilt + dy, -0.66, 1.03),
        zoom: clamp(zoom * scale, 0.68, 2.35),
      };
      changed(orbit);
    }
    function reset() {
      points.clear();
      orbit = null;
      changed(orbit);
    }
    function span() {
      const [a, b] = points.values();
      return Math.max(4, Math.hypot(b.x - a.x, b.y - a.y));
    }
    pad.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || points.size >= 2) return;
      pad.setPointerCapture(e.pointerId);
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    pad.addEventListener('pointermove', (e) => {
      const last = points.get(e.pointerId);
      if (!last) return;
      const distance = points.size === 2 ? span() : 0;
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (distance) adjust(0, 0, span() / distance);
      else adjust((e.clientX - last.x) * 0.009, (e.clientY - last.y) * 0.007);
    });
    pad.addEventListener('lostpointercapture', (e) => points.delete(e.pointerId));
    pad.addEventListener('dblclick', reset);
    pad.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        adjust(0, 0, Math.exp(clamp(-e.deltaY * 0.0014, -0.5, 0.5)));
      },
      { passive: false },
    );
    pad.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const values = {
        ArrowLeft: [-0.17, 0],
        ArrowRight: [0.17, 0],
        ArrowUp: [0, -0.11],
        ArrowDown: [0, 0.11],
        '+': [0, 0, 1.12],
        '=': [0, 0, 1.12],
        '-': [0, 0, 1 / 1.12],
      };
      if (e.key === 'Home' || e.key === '0') reset();
      else if (Object.hasOwn(values, e.key)) adjust(...values[e.key]);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    return {
      reset,
      get orbit() {
        return orbit;
      },
    };
  }
  function create({
    scope,
    $,
    l,
    base,
    player,
    room,
    redraw,
    flat,
    errorText,
    save,
    before,
    inspect = false,
  }) {
    const { t } = l;
    const el = (k) => $('on-' + k),
      btn = (k) => scope.querySelector('[data-hm="on-' + k + '"]');
    const form = $('overnight');
    const plate = N.recipe(before);
    const varyingClock = () => !!plate && el('vary').value === 'clock';
    const varyingFood = () => !!plate && el('vary').value === 'food';
    const digits = (k) => (k === 'urine' ? 3 : 1);
    scope.insertAdjacentHTML('beforeend', hud(t, flat));
    const head = el('hud');
    head.inert = false;
    const trace = S.HomeTrace.create({ el, btn, form, t, stamp, flat, initial: inspect });
    const slider = el('seek');
    let runs = [],
      active = 0,
      at = null,
      key =
        inspect || varyingClock()
          ? 'urine'
          : before?.some((j) => j.input.kind === 'meal')
            ? 'glucose'
            : 'bladder',
      layer = (inspect || varyingClock()) && !flat ? 4 : 0,
      series = null,
      track = null,
      ledger = null,
      current = null;
    const pad = flat
      ? null
      : cameraPad(el('drag'), (orbit) => {
          btn('home').hidden = !orbit;
          head.dataset.angle = String(orbit?.azimuth ?? 0);
          redraw();
        });
    let returnLayer = layer,
      returnKey = key;
    let playing = false,
      rate = 1,
      previous = null;
    function play(on) {
      playing = on;
      previous = null;
      const b = btn('play');
      b.innerHTML = V.icon(on ? 'pause' : 'play', 16);
      b.title = on
        ? t('미리 재생 멈추기', 'Pause preview')
        : t('이 장면부터 미리 재생', 'Play preview from here');
      b.setAttribute('aria-label', b.title);
      form.dataset.playing = String(playing);
      redraw();
    }
    function advance() {
      if (!playing) return;
      const now = performance.now();
      const elapsed = previous === null ? 0 : Math.min(0.22, (now - previous) / 1000);
      previous = now;
      const cursor = J.sceneAt(track, current.seconds + elapsed * rate);
      if (cursor.seconds >= track.seconds) play(false);
      seek(cursor.at, cursor);
    }
    function error(ex) {
      const node = el('problem');
      node.hidden = !ex;
      node.textContent = !ex
        ? ''
        : ex.message === 'count'
          ? t(
              '이 경로는 하루 16개 조건을 넘습니다. 기준을 높이거나 물 또는 시간을 줄여 보세요.',
              'This path exceeds the 16-event day. Raise the threshold or reduce water or time.',
            )
          : errorText(ex);
    }
    function describe(r, i) {
      const b = btn('pick-' + i);
      const { plan, stats: q } = r;
      const byClock = varyingClock();
      const label = i ? t('배율 고정', 'Fixed') : t('시각 반영', 'Clock on');
      const name =
        badge(i) +
        ' · ' +
        (byClock ? label : varyingFood() ? N.recipe(plan.before).grams + ' g' : pathName(plan.water, t));
      const first = byClock && q?.samples[0];
      const subtitle =
        first?.mgDl != null
          ? num(first.mgDl, 3) + ' mg/dL'
          : q
            ? t('깸 ' + q.wakes.length + '회', 'Wakes ' + q.wakes.length)
            : t('계산 불가', 'Unavailable');
      const detail =
        first?.mgDl != null
          ? t('요당 ', 'Urine ') + stamp(r, first.at)
          : q
            ? t('수면 ', 'Sleep ') + length(q.asleep)
            : errorText(r.error);
      b.disabled = !q;
      b.title = b.ariaLabel = name + ' · ' + subtitle + ' · ' + detail;
      b.innerHTML = `<span><i></i>${name}</span><strong>${subtitle}</strong><small></small>`;
      b.lastElementChild.textContent = detail;
    }
    function plot() {
      series = graph(runs, key, active);
      el('graph').querySelector('svg').innerHTML = series.output;
      for (const k of Object.keys(names)) btn('key-' + k)?.setAttribute('aria-pressed', String(key === k));
      const r = runs[active];
      const left = stamp(r, r.plan.start),
        right = stamp(r, r.plan.end);
      const interval = r.plan.end - r.plan.start;
      const label =
        key === 'bladder'
          ? t('기준 ', 'Wake at ') + r.plan.limit + ' mL'
          : key === 'urine'
            ? t('배출 전 mg/dL', 'Before void mg/dL')
            : key === 'stomach' || key === 'intestine'
              ? t('탄수화물 g', 'Carbs g')
              : names[key][2];
      el('axis').innerHTML =
        `<span>${left}</span><span>${label} · ${interval}${t('분', ' min')}</span><span>${right}</span>`;
    }
    function seek(minute, animation = null, force = false) {
      const r = runs[active];
      if (!track || !r?.stats) return;
      const { plan } = r;
      if (!animation && playing) play(false);
      const last = current;
      current = animation ?? J.sceneAt(track, J.seek(track, Math.min(plan.end, minute + 0.5)));
      if (
        !force &&
        animation &&
        last?.at === minute &&
        last.clip === current.clip &&
        !current.scene.shown.drain &&
        !last.scene.shown.drain &&
        minute !== plan.end
      )
        return;
      at = Math.max(plan.start, Math.min(plan.end, minute));
      const sample = N.reading(r, at);
      const { volume, pulse, glucose, pressure } = sample;
      const walking = animation && current.clip.kind !== 'action' && at < plan.end;
      const action = walking ? 'walk' : sample.action;
      const clockText = stamp(r, at);
      const verb = action === 'alarm' ? t('기상', 'Alarm') : title(action, t);
      const currentName = badge(active) + ' · ' + verb;
      form.dataset.at = at;
      form.dataset.action = action;
      slider.value = at;
      slider.setAttribute('aria-valuetext', currentName + ' · ' + clockText);
      btn('earlier').disabled = at === plan.start;
      btn('later').disabled = at === plan.end;
      el('hair').style.left = (100 * (at - plan.start)) / (plan.end - plan.start) + '%';
      const values = [];
      for (const [i, test] of runs.entries()) {
        if (!test.stats) continue;
        const v = N.series(test.day, key)[at];
        const dot = el('cursor-' + i);
        dot.setAttribute('visibility', v === null ? 'hidden' : 'visible');
        if (v === null) {
          values.push(`<b class="on-${badge(i)}">${badge(i)} —</b>`);
          continue;
        }
        dot.setAttribute('cx', series.x(at));
        dot.setAttribute('cy', series.y(v));
        values.push(`<b class="on-${badge(i)}">${badge(i)} ${num(v, digits(key))}</b>`);
      }
      if (varyingClock()) {
        const gain = runs.map((test, i) =>
          test.stats
            ? `<b class="on-${badge(i)}">${badge(i)} ${num(S.Dynamics.insulinGain(test.day.person, test.day.start + at), 2)}×</b>`
            : '',
        );
        el('gain').innerHTML = gain.join(' ');
      }
      el('compare').innerHTML = `<time>${clockText}</time>${values.join(' ')} <span>${names[key][2]}</span>`;
      const detail = el('sample');
      const s = walking ? null : sample.sample;
      detail.hidden = !s && !sample.hit;
      detail.innerHTML = s
        ? `<b>${t('검체', 'Sample')} · ${clockText}</b> ${sampleText(s, t)}`
        : sample.hit
          ? t(
              '기준 도달 · 화장실에 도착한 분의 검체를 봅니다.',
              'Threshold reached. Select the void minute for the sample.',
            )
          : '';
      for (const b of el('events').querySelectorAll('button'))
        b.setAttribute('aria-pressed', String(Number(b.dataset.minute) === at));
      el('caption').textContent = t('미리 보기', 'Preview') + ' · ' + badge(active);
      el('now').textContent = clockText;
      el('place').textContent = verb;
      // The animated drain is continuous. Graphs use the completed sample.
      const live = current.scene.shown.drain;
      const shown = live?.left ?? (walking ? H.value(current.scene.shown, 'bladder', at) : volume);
      // Walking and turning can already share the closing clock minute
      // of the next sample. The player hasn't reached the seat yet.
      const waiting = walking && sample.sample;
      trace.draw(
        r,
        at,
        waiting ? { at, out: 0, glucose: 0, left: sample.before, mass: sample.urinaryMass } : live,
      );
      const tiles =
        trace.open && (layer === 4 || flat)
          ? [
              [t('방광 잔량', 'In bladder'), num(shown), 'mL'],
              [t('표시한 분', 'Marked'), stamp(r, trace.state.q.origin), ''],
              [
                t('혼합 농도', 'Mixture'),
                trace.state.q.mixture.mgDl == null ? '—' : num(trace.state.q.mixture.mgDl, 2),
                'mg/dL',
              ],
              [t('혈당', 'Glucose'), num(glucose), 'mg/dL'],
            ]
          : before && layer === 3
            ? [
                [t('위 탄수화물', 'Stomach'), num(sample.stomach), 'g'],
                [t('소장 탄수화물', 'Intestine'), num(sample.intestine), 'g'],
                [t('누적 흡수', 'Absorbed'), num(sample.absorbed), 'g'],
                [t('혈당', 'Glucose'), num(glucose), 'mg/dL'],
              ]
            : before && layer === 4
              ? [
                  [live ? t('장면 속 잔량', 'In scene') : t('방광', 'Bladder'), num(shown), 'mL'],
                  [t('포도당 배설', 'Excreted'), num(sample.excreted, 3), 'mg/min'],
                  [
                    t('배출 전 요당', 'Pre-void'),
                    sample.urine === null ? '—' : num(sample.urine, 3),
                    'mg/dL',
                  ],
                  [t('혈당', 'Glucose'), num(glucose), 'mg/dL'],
                ]
              : [
                  [live ? t('장면 속 잔량', 'In scene') : t('방광', 'Bladder'), num(shown), 'mL'],
                  [t('수면 압력', 'Sleep drive'), num(pressure), '%'],
                  [t('심박수', 'Pulse'), num(pulse), 'bpm'],
                  [t('혈당', 'Glucose'), num(glucose), 'mg/dL'],
                ];
      el('values').innerHTML = tiles
        .map(([name, value, unit]) => `<div><small>${name}</small><b>${value}</b> ${unit}</div>`)
        .join('');
      if (!animation) redraw();
    }
    function expand(on) {
      form.dataset.settings = String(on);
      const b = btn('edit');
      if (!b) return;
      b.setAttribute('aria-expanded', String(on));
      b.lastElementChild.textContent = on ? t('접기', 'Done') : t('조절', 'Edit');
    }
    let requireChoice = false,
      preferred = 0;
    function select(i, restart = false) {
      const r = runs[i];
      if (!r?.stats) return;
      active = i;
      if (!restart) {
        preferred = i;
        requireChoice = false;
      }
      el('start').disabled = requireChoice;
      const { stats, plan } = r;
      form.dataset.path = badge(i);
      for (const k of [0, 1]) btn('pick-' + k).setAttribute('aria-pressed', String(active === k));
      const jump = stats.wakes[0]?.hit ?? stats.deferred ?? Math.floor((stats.first + plan.end) / 2);
      const meal = r.steps.find((s) => s.best.job.input.kind === 'meal')?.best;
      const focus =
        varyingClock() && stats.samples.length
          ? stats.samples[0].at
          : meal
            ? Math.floor((meal.at + meal.end) / 2)
            : Math.max(stats.first, jump - 1);
      const marked = trace.open ? trace.set(r, restart) : null;
      const cursor = at === null || restart ? (marked ?? focus) : at;
      if (before) {
        el('settings').textContent =
          stamp(r, plan.start) +
          ' → ' +
          stamp(r, plan.end) +
          ' · ' +
          t('물 ', 'Water ') +
          plan.water +
          ' · ' +
          t('기준 ', 'Wake ') +
          plan.limit +
          ' mL';
      }
      const text = plateText(plan, t);
      el('recipe').hidden = !text;
      const large = !!plan.before?.some((j) => j.input.kind === 'meal' && j.input.amount > 150);
      el('recipe').textContent = text + (large ? t(' · 검증 범위 밖', ' · Beyond tested range') : '');
      el('recipe').classList.toggle('large', large);

      track = J.build(r.origin, player, N.visits(r));
      ledger = null;
      el('start').innerHTML = V.icon('play', 16) + t(badge(i) + '로 시작', 'Start ' + badge(i));
      el('events').innerHTML = events(r, t);
      const warningText = [
        varyingClock()
          ? t(
              '버튼의 수치는 첫 모의 검체의 요당 농도입니다. 개인의 검사 결과를 예측하지 않습니다.',
              'Path cards show glucose in the first simulated urine sample, when available. This cannot predict an individual test.',
            )
          : null,
        !varyingClock() && r.day.person.fixedInsulinClock
          ? t('인슐린 작용의 시각 배율을 1로 고정했습니다.', 'Insulin time multiplier fixed at 1×.')
          : null,
        warning(r, t),
      ]
        .filter(Boolean)
        .join(' ');
      el('caution').hidden = !warningText;
      el('caution').textContent = warningText;
      slider.min = plan.start;
      slider.max = plan.end;
      head.hidden = false;
      el('results').hidden = false;
      plot();
      seek(cursor);
    }
    function update() {
      if (playing) play(false);
      const from = el('from').valueAsNumber / 60000,
        alarm = el('until').valueAsNumber / 60000;
      const water = el('dose').valueAsNumber,
        limit = el('level').valueAsNumber;
      const vary = varyingFood(),
        compareClock = varyingClock();
      if (plate) {
        el('mass-b').disabled = !vary;
        el('label-b').hidden = !vary;
        el('label-a').firstElementChild.textContent = vary ? 'A · g' : t('공통 · g', 'Both · g');
        form.dataset.vary = el('vary').value;
        el('clock').hidden = !compareClock;
        el('gain').textContent = '';
        btn('am')?.setAttribute('aria-pressed', String(from === 480));
        btn('pm')?.setAttribute('aria-pressed', String(from === 1330));
      }
      runs = [];
      track = null;
      current = null;
      ledger = null;
      try {
        if (!Number.isInteger(from) || !Number.isInteger(alarm)) throw new RangeError('nightTarget');
        let day = base;
        if (!el('from').readOnly) {
          const wake = el('wake').value ? el('wake').valueAsNumber / 60000 : null;
          if (wake !== null || from !== N.clock(base)) {
            const { start, entry, events, run } = H.initial(H.fresh(base.person, from, wake));
            day = { ...base, start, entry, events, run };
          }
        }
        day = H.sleepModel(day, el('pulse').checked);
        const jobs = plate ? N.resize(before, el('food').value, el('mass-a').valueAsNumber) : before;
        const otherGrams = vary ? el('mass-b').valueAsNumber : null;
        runs = N.alternatives(day, player.p, { water, limit, alarm, before: jobs, otherGrams, compareClock });
        if (!runs.some((r) => r.stats)) throw runs[0].error;
        runs.forEach(describe);
        const i = runs[preferred].stats ? preferred : 1 - preferred;
        error(runs.find((r) => r.error)?.error);
        requireChoice = i !== preferred;
        select(i, true);
        if (requireChoice) {
          el('problem').textContent +=
            ' ' + t('다른 경로를 사용하려면 직접 선택하세요.', 'Select the other path to use it.');
        }
      } catch (e) {
        runs = [];
        track = null;
        current = null;
        head.hidden = true;
        el('results').hidden = true;
        if (before) {
          el('settings').textContent = t('시간과 섭취량 조절', 'Edit time and intake');
          expand(true);
        }
        error(e);
        redraw();
      }
    }
    function input(target) {
      if (target === slider) return seek(slider.valueAsNumber);
      if (target === el('food')) {
        const grams = S.Foods.record(target.value).grams;
        el('mass-a').value = String(grams);
        el('mass-b').value = String(portion({ id: target.value, grams }));
      }
      if (target.id !== 'hm-manual') update();
    }
    function showLayer(id) {
      layer = flat ? 0 : id;
      if (layer !== 4) trace.resetLens();
      pad?.reset();
      if (!flat)
        for (const [i] of layers) btn('layer-' + i).setAttribute('aria-pressed', String(i === layer));
    }
    function click(k) {
      if (k === 'edit') return expand(form.dataset.settings !== 'true');
      if ((k === 'am' || k === 'pm') && varyingClock() && !el('from').readOnly) {
        const next = k === 'am' ? 480 : 1330;
        const span = (el('until').valueAsNumber / 60000 - el('from').valueAsNumber / 60000 + 1440) % 1440;
        el('from').value = clock(next);
        el('until').value = clock((next + (span >= 5 && span <= 720 ? span : 530)) % 1440);
        return update();
      }
      if (!track) return;
      if (k.startsWith('trace-')) {
        if (playing) play(false);
        const id = k.slice(6);
        if (['open', 'badge', 'close'].includes(id)) {
          const on = id !== 'close';
          if (on) {
            returnLayer = layer;
            returnKey = key;
            if (before) expand(false);
          }
          trace.toggle(on);
          showLayer(on ? 4 : returnLayer);
          key = on ? 'urine' : returnKey;
          plot();
          seek(on ? trace.set(runs[active], true) : at);
          const target = on
            ? btn('trace-origin')
            : btn('trace-badge').getClientRects().length
              ? btn('trace-badge')
              : btn('pick-' + active);
          target.focus({ preventScroll: true });
          $('sheet').scrollTop = 0;
          return;
        }
        if (!trace.open) return;
        if (id === 'lens') showLayer(4);
        return trace.command(id, at, seek, save, runs);
      }
      if (k === 'play') {
        if (!playing && current.seconds >= track.seconds) seek(track.start.at, J.sceneAt(track, 0));
        return play(!playing);
      }
      if (k === 'speed') {
        rate = rate === 4 ? 0.5 : rate * 2;
        btn('speed').textContent = rate + '×';
        return;
      }
      if (k === 'reset') {
        play(false);
        seek(track.start.at, J.sceneAt(track, 0));
        redraw();
        return;
      }
      if (k === 'home') return pad?.reset();
      if (k === 'csv') return save(N.csv(runs), 'home-overnight-comparison.csv');
      if (k === 'earlier' || k === 'later') return seek(at + (k === 'earlier' ? -1 : 1));
      if (k.startsWith('jump-')) return seek(Number(k.slice(5)));
      if (k.startsWith('pick-')) return select(Number(k.slice(5)));
      if (k.startsWith('key-')) {
        key = k.slice(4);
        plot();
        seek(at);
      }
      if (k.startsWith('layer-')) {
        showLayer(Number(k.slice(6)));
        if (before || trace.open) seek(at, current, true);
        redraw();
      }
    }

    function frame(w, h) {
      advance();
      const { scene } = current;
      const rect = $('sheet').getBoundingClientRect(),
        outer = scope.getBoundingClientRect();
      const side = rect.width < w * 0.7;
      const width = Math.max(100, side ? rect.left - outer.left : w);
      const height = Math.max(110, side ? h : rect.top - outer.top);
      const box = { x: 0, y: 0, width, height };
      const s = { ...scene, lights: room.lights, sky: room.sky, sun: room.sun, sunMinute: scene.minute };
      if (flat) {
        s.mapFrame = box;
        return s;
      }
      s.plan = false;
      s.follow = true;
      if (layer) {
        const run = s.shown.run;
        if (ledger?.run !== run) ledger = { run, data: S.Pathway.ledger(run) };
        s.section = J.section(
          current,
          ledger.data,
          layer,
          { left: 0, right: w - width, top: 0, bottom: h - height },
          pad?.orbit ?? {},
        );
        if (s.action?.kind === 'asleep') s.section.extended = false;
        trace.apply(s.section);
      } else {
        s.actorFrame = box;
        if (pad?.orbit) s.orbit = pad.orbit;
      }
      return s;
    }
    const preview = {
      frame,
      get moving() {
        return playing;
      },
      overlay() {},
    };
    for (const [id] of layers) btn('layer-' + id)?.setAttribute('aria-pressed', String(id === layer));
    update();
    return {
      input,
      click,
      pause: () => {
        if (playing) play(false);
      },
      get scene() {
        return current ? preview : null;
      },
      get current() {
        return runs[active]?.stats && !el('start').disabled ? runs[active] : null;
      },
      get track() {
        return track;
      },
      get weather() {
        return { lights: room.lights, sky: room.sky, sun: room.sun };
      },
      dispose() {
        head.remove();
        track = null;
        current = null;
      },
    };
  }
  S.HomeOvernightView = Object.freeze({ settings, markup, create, title, summary });
})(globalThis);

/* Sleep-EDF Expanded. The scene shows reference placements. No personal
 * traces or inferred sources. Only the scenario tab edits body state. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.SleepHead,
    Q = S.SleepData,
    Study = S.SleepGlucose,
    D = S.Dynamics,
    V = S.WorldView;
  const stageColors = ['#92b3bf', '#81b3ff', '#588aec', '#5654b7', '#e9a1cc'];
  const tints = ['#a2bbf6', '#6fe4d8', '#ffba84'];
  const stageNames = (t) => [
    t('깸', 'Awake'),
    t('1단계', 'Stage 1'),
    t('2단계', 'Stage 2'),
    t('깊은 잠', 'Deep'),
    t('렘수면', 'REM'),
  ];
  const clip = (x, a, b) => Math.max(a, Math.min(b, x));
  const time = (m) => Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0');
  const action = (id, body, label = '') =>
    `<button class="sl-button" type="button" data-sl="${id}" ${label ? `aria-label="${label}" title="${label}"` : ''}>${body}</button>`;
  const group = (key, items) => items.map((text, i) => action(key + i, text)).join('');
  const ctrl = (key, icon, text) => action(key, V.icon(icon, 16), text);
  const leads = () =>
    H.pairs.map((name, i) => action('lead' + i, `<i style="--tone:${H.colors[i]}"></i>${name}`)).join('');
  const count = (q, t) => t(`${q.people}명 · ${q.nights}밤`, `${q.people} people · ${q.nights} nights`);
  function markup({ t }) {
    return `<section id="w-sleep">
    <div class="sl-menu">
     <div class="sl-cluster">${group('tab', [t('공개 뇌파', 'Night EEG'), t('오차 검증', 'Model check'), t('내 조건', 'Scenario'), t('혈당 실험', 'Glucose')])}</div>
     <div class="sl-cluster sl-leads">${leads()}</div><div class="sl-cluster" id="sl-signals"></div>
    </div>
    <div class="sl-view">
     <div id="sl-stage" role="img" tabindex="0" aria-label="${t('회전하는 3D 머리와 전극. 화살표 키로 회전하고 더하기와 빼기로 확대·축소합니다. 0으로 시점을 복원합니다.', 'Head and EEG guides in 3D. Arrow keys rotate, plus and minus zoom. Press 0 to reset.')}"></div>
     <svg id="sl-guide" aria-hidden="true"></svg>
     <output class="sl-value" id="sl-value"></output>
     <div class="sl-over">
       <div class="sl-cluster">${group('mode', [t('뇌', 'Brain'), t('두피', 'Scalp'), t('골격', 'Skull')])}</div>
       <div class="sl-cluster">${action('out', '−', t('축소', 'Zoom out'))}${action('in', '+', t('확대', 'Zoom in'))}${ctrl('reset', 'reset', t('시점 복원', 'Reset view'))}</div>
     </div>
    </div>
    <div id="sl-plot">
      <div class="sl-run">
       ${ctrl('play', 'play', t('재생', 'Play'))}
       <output id="sl-now" for="sl-time"></output>
       <input id="sl-time" type="range" aria-label="${t('시간 구간', 'Time window')}" min="0" max="35" step="1" value="2">
      </div>
      <div id="sl-key"></div>
      <canvas id="sl-strip" role="img"></canvas>
      <div id="sl-read"></div>
    </div>
    <section id="sl-study" aria-label="${t('수면 일정 및 채혈 결과', 'Sleep protocol and blood samples')}" tabindex="0"></section>
    <aside id="sl-side" tabindex="0" aria-label="${t('수면과 뇌파 수치', 'Sleep and EEG values')}"></aside>
    </section>`;
  }

  function observation(st, l) {
    const { t } = l,
      q = Q.cohorts[st.age];
    const ages = Q.cohorts.map((c, i) => (i ? c.ages.join('–') : t('전체', 'All')));
    return `<div class="sl-flag">SLEEP-EDF · ${count(q, t)}</div>
    <h3>${t('잠든 뒤의 여섯 시간', 'Six hours of sleep stages')}</h3>
    <p>${t('불을 끈 뒤 처음 2단계에 들어간 때부터 10분씩 묶었습니다.', 'Ten-minute group means from the first stage 2 epoch after lights off.')}</p>
    <div class="sl-age">${group('age', ages)}</div>
    <div class="sl-divider"><b>${t('수면 단계 비율', 'Time by stage')}</b><span id="sl-span"></span></div>
    <div class="sl-shares">${stageNames(t)
      .map((s, i) => `<div style="--tone:${stageColors[i]}"><span>${s}</span><i><em></em></i><b></b></div>`)
      .join('')}</div>
    <div class="sl-divider"><b>${t('서파 대역 전력', 'Slow-wave power')}</b><span>0.75–4.5 Hz</span></div>
    <div class="sl-levels">${H.pairs.map((s, i) => action('lead' + i, `<small>${s}</small><b id="sl-uv${i}"></b><span id="sl-n${i}"></span>`)).join('')}</div>
    <p>${t('깨어 있는 구간도 포함합니다. 두 점 사이의 전압 차이로 특정 뇌 부위의 활성을 알 수는 없습니다.', 'Includes wake. The signal between two electrodes cannot localize a cortical source.')}</p>
    <details><summary>${t('측정 조건과 표본', 'Data and sampling')}</summary>
     <p>${t('네덜란드 가정 수면 기록 153밤 중 수면 단계가 6시간 동안 빠짐없이 판독된 108밤입니다. 여러 밤을 먼저 사람별로 평균했습니다. 수면 단계 3·4는 깊은 잠으로 묶었습니다.', 'Of 153 home recordings in the Netherlands, 108 had six uninterrupted hours of stage labels. Nights are averaged per person. Deep combines R&K stages 3 and 4.')}</p>
     <p>${t('1987–1991년의 표본으로 34–49세의 관측값이 없습니다. 10분당 신호가 양호한 구간이 5분 이상인 채널만 집계해 기여 인원이 달라집니다.', 'The 1987–1991 sample includes no ages 34–49. A channel needs five minutes of usable signal per ten-minute column, so counts vary.')}</p>
     <p>${t('전극은 참조 두피의 앞뒤 곡선에 배치한 근삿값입니다. 연결선은 전극 쌍을 구분합니다.', 'Approximate 10–20 positions on the reference scalp. Lines identify the electrode pairs.')}</p>
     <p>PhysioNet · Sleep-EDF Expanded 1.0.0 · DOI 10.13026/C2X676 · ODC-By 1.0 · Kemp et al. (2000)</p>
    </details>`;
  }
  function models(t) {
    return [t('관측', 'Observed'), t('일정', 'Flat'), t('수면 압력', 'Pressure'), t('보정 후', 'Adjusted')];
  }
  function evaluation(st, { t }) {
    const q = Q.evaluation[st.lead],
      [, , adjusted] = q.mae;
    return `<div class="sl-flag">${t('별도 평가', 'HELD OUT')} · ${count(q, t)}</div>
      <h3>${H.pairs[st.lead]} · ${t('서파 활동의 변화', 'Slow-wave decline')}</h3>
      <p>${t('첫 두 시간의 비렘수면 서파 전력을 100으로 두고 다음 두 구간의 비율을 비교합니다.', 'Non-REM slow-wave power in each later window relative to the first two hours, set to 100.')}</p>
      <div class="sl-fit"><div><span>${t('보정 전 오차', 'Unadjusted MAE')}</span><strong>${q.mae[1].toFixed(2)}</strong></div>→<div><span>${t('보정 후 오차', 'Adjusted MAE')}</span><strong>${adjusted.toFixed(2)} <small>${t('%p', 'pp')}</small></strong></div></div>
      <table class="sl-table"><thead><tr><th>${t('첫 구간 대비', '% of first')}</th><th>2–4 h</th><th>4–6 h</th><th>MAE</th></tr></thead>
      <tbody>${models(t)
        .map(
          (s, i) =>
            `<tr><th>${s}</th>${q.curves[i].map((n, j) => `<td class="sl-window${j + 1}">${n.toFixed(1)}</td>`).join('')}<td>${i ? q.mae[i - 1].toFixed(2) : '–'}</td></tr>`,
        )
        .join('')}</tbody></table>
      <p>${t(`${q.people}명 중 ${q.improved[1]}명에서 평균 절대오차가 감소했습니다. 보정 후에도 평균 ${Math.abs(q.bias[2]).toFixed(2)}%p 낮게 추정했습니다.`, `Mean absolute error fell for ${q.improved[1]} of ${q.people}. Average underestimation remained ${Math.abs(q.bias[2]).toFixed(2)} pp.`)}</p>
      <div class="sl-call">${t('실제 판독 단계와 첫 2시간의 뇌파가 필요합니다. 수면 시간만으로 뇌파를 예측할 수 없습니다.', 'Requires scored stages and the first two hours of recorded EEG. Hours asleep alone cannot predict this signal.')}</div>
      <details><summary>${t('보정식과 불확실성', 'Adjustment and uncertainty')}</summary>
        <p>${t('앞쪽 채널의 36명, 57밤에서 정한 계수를 그대로 두 채널에 적용했습니다. 평가용 75밤 중 25밤은 움직임 또는 판독 공백 때문에 제외했습니다.', 'One coefficient fitted on 36 people and 57 nights at Fpz–Cz was applied to both channels. Movement or missing labels excluded 25 of 75 evaluation nights.')}</p>
        <p>${t('수면 압력의 구간별 비를 r이라 할 때 0.305 + 0.695 × r입니다. 전신 모형의 수면 압력 계산은 그대로입니다.', 'For a window ratio r of mean sleep pressure, the observation model is 0.305 + 0.695 × r. Body pressure calculations stay unchanged.')}</p>
        <p>${t('평균 절대오차 변화', 'MAE change')} ${q.change[1]} ${t('%p', 'pp')} · ${t('개인 단위 재표집 5,000회', '5,000 participant resamples')} · 95% [${q.interval[1].join(', ')}].</p>
      </details>`;
  }
  function displayHours(value) {
    return String(Number(value.toFixed(2)));
  }
  function nightLabel(age, t) {
    return age === 1 ? t('전날 수면', 'Previous night') : t(age + '일 전', age + ' nights ago');
  }
  function diary(st, t) {
    const n = st.nights.length;
    return `<div class="sl-diary">
    <div><strong id="sl-total"></strong><span>${action('older', '+', t('가장 앞에 하루 추가', 'Add an earlier night'))}${action('trim', '−', t('가장 오래된 날 삭제', 'Remove oldest night'))}</span></div>
    <div id="sl-nights" style="--sl-days:${Math.min(7, n)}">${st.nights.map((_, i) => action('night' + i, '', nightLabel(n - i, t))).join('')}</div>
    <div class="sl-tracks"><span>${t('과거 → 전날', 'Oldest → latest')}</span><span id="sl-wake"></span></div>
    <div class="sl-presets">${group('log', [t('전날만', 'One night'), '5 × 6 h', t('변동 5일', 'Variable × 5')])}</div>
    </div>`;
  }
  function updateDiary(st, $, find, t) {
    const n = st.nights.length,
      total = st.nights.reduce((a, b) => a + b, 0);
    const series = D.sleepSeries(st.nights);
    $('total').textContent = t(
      n + '일 · 평균 ' + (total / n).toFixed(1) + '시간',
      n + (n === 1 ? ' night' : ' nights') + ' · ' + (total / n).toFixed(1) + ' h mean',
    );
    $('wake').textContent = t('기상 시 압력 ', 'At wake ') + (100 * series.at(-1).wake).toFixed(1) + '%';
    find('older').disabled = n >= D.maxNights;
    find('trim').disabled = n === 1;
    for (const [i, entry] of series.entries()) {
      const btn = find('night' + i);
      const label =
        nightLabel(n - i, t) +
        ' · ' +
        displayHours(entry.hours) +
        ' h · ' +
        t('기상 시 압력 ', 'Wake pressure ') +
        (100 * entry.wake).toFixed(1) +
        '%';
      btn.setAttribute('aria-pressed', String(i === st.day));
      btn.title = label;
      btn.setAttribute('aria-label', label);
      btn.innerHTML = `<span style="--sl-fill:${(entry.hours / 12) * 100}%"></span>${displayHours(entry.hours)}`;
    }
  }

  function scenario(st, l) {
    const { t, name } = l;
    const full = st.other.length >= D.maxEvents;
    return `<div class="sl-flag">${t('전신 시나리오 · 모의값', 'BODY SCENARIO · SIMULATION')}</div>
    <h3>${t('수면 시간 바꾸기', 'Change sleep duration')}</h3>
    <p>${t('최대 14일의 기록을 바꿔 마지막 기상 후의 상태를 봅니다. 매일 일어나는 시각은 같습니다.', 'Set up to 14 nights with a fixed wake time. Explore the day after the last night.')}</p>
    ${diary(st, t)}
    <div class="sl-divider"><label for="sl-hours">${nightLabel(st.nights.length - st.day, t)}</label><span><input type="number" id="sl-hours" value="${displayHours(st.nights[st.day])}" min="0" max="12" step=".1" inputmode="decimal"> ${t('시간', 'h')}</span></div>
    <input type="range" id="sl-duration" value="${st.hours}" min="0" max="12" step=".1" aria-label="${t('수면 시간', 'Hours of sleep')}">
    <div class="sl-scale"><span>0 h</span><span>6 h</span><span>12 h</span></div>
    <div class="sl-age">${group(
      'hours',
      [4, 6, 8, st.before].map((n, i) => (i === 3 ? t('현재', 'Reset') : n + ' h')),
    )}</div>
    <table class="sl-table"><thead><tr><th id="sl-clock"></th><th>${t('현재', 'Current')}</th><th id="sl-picked"></th><th>Δ</th></tr></thead>
     <tbody>${['pressure', 'hr', 'glucose', 'insulin'].map((k) => `<tr><th>${name(k)} <small>${V.unit(k)}</small></th><td id="sl-orig-${k}"></td><td id="sl-after-${k}"></td><td id="sl-diff-${k}"></td></tr>`).join('')}</tbody></table>
     <p class="sl-warning" id="sl-warning" role="status"></p>
     <button class="sl-apply" data-w="sleep-apply" type="button">${V.icon('pair', 16)}${t('전신에 적용하고 비교', 'Apply and compare')}</button>
     <p>${full ? t('현재 일정에 새 조건을 추가할 공간이 없습니다.', 'No room for a new event.') : t('기존 일정을 비교 기준으로 고정합니다. 실행 취소로 되돌릴 수 있습니다.', 'Pins the current scenario as the reference. Use Undo to restore it.')}</p>
     <div class="sl-call">${t('여러 날의 기록은 수면 압력에 반영됩니다. 심박수와 인슐린 민감도는 마지막 밤에만 연동한 가정입니다. 압력은 서파 전력이나 졸음의 확률이 아닙니다.', 'Earlier nights affect sleep pressure only. Pulse and insulin sensitivity are assumptions based on the last night. Pressure does not measure EEG power or drowsiness probability.')}</div>
     <details><summary>${t('계산 범위', 'Model scope')}</summary>
     <p>${t('첫날 잠들 때 71%, 수면 중 4.2시간의 시정수로 0에 접근하고 깨어 있을 때 18.2시간의 시정수로 100%에 접근합니다. 입력한 낮잠과 수면 시간은 반영됩니다. 생체시계나 밤중에 깨는 시각은 추정하지 않습니다.', 'Pressure starts at 71% at the first bedtime. It falls toward 0 with a 4.2 h time constant during sleep and rises toward 100% over a time constant of 18.2 h awake. Scheduled sleep includes naps. Circadian phase and night awakenings are not inferred.')}</p>
     <p>${t('8시간에서 한 시간 부족할 때마다 안정 심박수에 0.7 bpm을 더하고 인슐린 민감도를 3.5%씩 낮춥니다. 개인 보정식으로 검증되지 않았습니다.', 'Per hour below 8 h the model adds 0.7 bpm to resting heart rate and reduces insulin sensitivity by 3.5%. These are unvalidated scenario rules.')}</p></details>`;
  }
  const stops = [
    [10, 25, 49],
    [29, 52, 105],
    [63, 84, 152],
    [48, 152, 177],
    [109, 211, 184],
    [254, 220, 129],
    [255, 131, 94],
  ];
  function spectral(value) {
    const x = clip((value + 110) / 350, 0, 1) * (stops.length - 1),
      i = Math.min(Math.floor(x), stops.length - 2);
    return 'rgb(' + stops[i].map((v, k) => Math.round(v + (x - i) * (stops[i + 1][k] - v))).join(',') + ')';
  }
  function plot(canvas, st, l, body) {
    const { t } = l,
      width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (width < 30 || height < 30) return;
    const ratio = Math.min(3, Math.max(1.5, root.devicePixelRatio || 1));
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const g = canvas.getContext('2d'),
      x0 = 38,
      w = width - x0 - 7,
      c = Q.cohorts[st.age],
      h = height - 26;
    g.scale(canvas.width / width, canvas.height / height);
    g.font = '11px system-ui,sans-serif';
    g.textBaseline = 'middle';
    const ink = '#a7bed1';
    function text(s, x, y, align = 'right', color = ink) {
      g.textAlign = align;
      g.fillStyle = color;
      g.fillText(s, x, y);
    }
    function fill(x, y, w, h, color) {
      g.fillStyle = color;
      g.fillRect(x, y, w, h);
    }
    const active = H.colors[st.lead];
    if (st.tab === 0) {
      const columns = c.bands[st.lead],
        gap = 5,
        topHeight = Math.min(35, Math.round(h * 0.26)),
        y0 = topHeight + gap,
        bandH = (h - y0) / 19;
      for (let j = 0; j < 36; j++) {
        let bottom = topHeight;
        const x = x0 + (w * j) / 36;
        c.stage[j].forEach((share, k) => {
          const pixels = (topHeight * share) / 100;
          bottom -= pixels;
          if (share > 0) fill(x, bottom, w / 36 + 0.45, pixels + 0.04, stageColors[k]);
        });
        for (let i = 0; i < 19; i++)
          fill(x, y0 + (18 - i) * bandH, w / 36 + 0.45, bandH + 0.48, spectral(columns[j][i]));
      }
      text(t('단계', 'Stage'), x0 - 6, topHeight / 2);
      text('20 Hz', x0 - 6, y0 + 5);
      text('10', x0 - 6, y0 + 10 * bandH);
      text('1', x0 - 6, h - 4);
      const selected = x0 + (w * st.slot) / 36;
      g.strokeStyle = '#fff';
      g.lineWidth = 1.4;
      g.strokeRect(selected + 0.7, 1, w / 36 - 1.4, h - 1);
      fill(selected - 2, h + 1, w / 36 + 4, 2.3, active);
      for (let i = 0; i <= 6; i++) {
        const x = x0 + (w * i) / 6;
        if (i !== 0 && i !== 6) fill(x, 0, 0.9, h, '#ffffff37');
        if (width >= 385 || i % 2 === 0)
          text(i + ' h', x, h + 16, i === 6 ? 'right' : i === 0 ? 'left' : 'center');
      }
      return { x0, w, y0, bandH };
    }

    const experiment = st.tab === 1;
    const n = experiment ? 2 : body.result.current.n;
    const curves = experiment
      ? [0, 2, 3].map((i) => [100, ...Q.evaluation[st.lead].curves[i]])
      : [body.result.current.data.pressure, st.run.data.pressure];
    const r = experiment ? st.bin : st.minute;
    const vx = (i) => x0 + (experiment ? (i + 0.5) / 3 : i / n) * w;
    const vy = (v) => 8 + (h - 8) * (1 - v / (experiment ? 108 : 100));
    const xs = vx(r);
    if (experiment) fill(xs - w / 6, 0, w / 3, h + 1, '#a5c6ff10');
    for (let i = 0; i <= 100; i += h < 68 ? 50 : 25) {
      const y = vy(i);
      fill(x0, y, w, 1, '#35516885');
      text(i + '%', x0 - 5, y);
    }
    for (let i = 0; i <= 2; i++) {
      const x = experiment ? vx(i) : x0 + (w * i) / 2;
      text(
        experiment ? i * 2 + '–' + (i + 1) * 2 + ' h' : l.at(body.start, Math.round((n * i) / 2)),
        x,
        h + 15,
        experiment || i === 1 ? 'center' : !i ? 'left' : 'right',
      );
    }
    fill(xs - 0.6, 0, 1.2, h, '#f1faff66');
    curves.forEach((row, k) => {
      const color = tints[k];
      g.beginPath();
      row.forEach((v, i) => (i ? g.lineTo(vx(i), vy(v)) : g.moveTo(vx(i), vy(v))));
      g.lineWidth = 2.2;
      g.lineJoin = 'round';
      g.setLineDash((k === 0 && !experiment) || (k === 1 && experiment) ? [5, 4] : []);
      g.strokeStyle = color;
      g.stroke();
      g.setLineDash([]);
      for (const i of experiment ? [0, 1, 2] : [r]) {
        g.beginPath();
        g.arc(vx(i), vy(row[i]), r === i ? 4 : 3, 0, Math.PI * 2);
        g.fillStyle = color;
        g.fill();
        g.lineWidth = 1;
        g.strokeStyle = '#081524';
        g.stroke();
      }
    });
    return { x0, w };
  }

  function create(dialog, l, body, scenarioTab = false) {
    const { t } = l,
      host = dialog.querySelector('#w-sleep');
    const $ = (id) => host.querySelector('#sl-' + id);
    const find = (key) => host.querySelector('[data-sl="' + key + '"]');
    const side = $('side'),
      stage = $('stage'),
      strip = $('strip'),
      range = $('time');
    const startLabel = stage.getAttribute('aria-label');
    const geo = H.geometry(),
      bd = S.Body.create(stage, { studyLayers: geo.layers, motionPixels: 175000 });
    const prior = body.events.find((e) => e.kind === 'sleep'),
      base = prior?.amount ?? 8;
    const nights = [...(prior?.earlier ?? []), base];
    const st = {
      age: 0,
      tab: scenarioTab === 'study' ? 3 : scenarioTab ? 2 : 0,
      trial: { signal: 0, group: 2, cycle: 0, reading: 3 },
      slot: 2,
      bin: 1,
      mode: 0,
      lead: 0,
      freq: 1,
      minute: body.minute,
      other: body.events.filter((e) => e.kind !== 'sleep'),
      before: base,
      base: nights,
      nights: nights.slice(),
      day: nights.length - 1,
      hours: base,
      run: body.result.current,
      events: null,
    };
    const abort = new AbortController();
    const on = (el, k, fn, extra = {}) => el.addEventListener(k, fn, { ...extra, signal: abort.signal });
    const initial = () => ({ yaw: st.lead ? 2.02 : 1.14, pitch: -0.29, zoom: 1 });
    let view = initial(),
      disposed = false,
      timer = 0,
      frame,
      plotBox,
      settle = 0,
      request = 0,
      scrub = false;
    const movePairs = new Map();
    function draw(moving = false) {
      if (disposed || !stage.clientWidth || !stage.clientHeight) return;
      const w = stage.clientWidth,
        h = stage.clientHeight;
      const camera = H.camera(view.yaw, view.pitch, w, h, view.zoom);
      const state = H.state(st.lead, st.mode);
      if (st.tab === 2) state.levels[5] = state.levels[6] = 0;
      frame = bd.draw(camera, state, moving);
      guide();
    }
    function guide() {
      if (!frame || disposed) return;
      const { width: w, height: h } = frame;
      if (st.tab === 2) {
        // Separate the relative drive from the EEG contact locations.
        const r = clip(h * 0.119, 16, 46);
        const x = w - r - 15,
          y = r + 15;
        const values = [body.result.current, st.run].map((q) => q.data.pressure[st.minute]);
        $('guide').innerHTML =
          values
            .map((v, k) => {
              const radius = r - k * Math.min(8, r * 0.22);
              const ring = `cx="${x}" cy="${y}" r="${radius}" pathLength="100"`;
              return `<g fill="none" stroke-width="${Math.min(5, r * 0.13)}">
             <circle ${ring} stroke="#36516c" opacity=".55"/>
             <circle ${ring} stroke="${tints[k]}" stroke-linecap="round"
                transform="rotate(-90,${x},${y})" stroke-dasharray="${v} 100"/></g>`;
            })
            .join('') + `<text x="${x}" y="${y + 4}" fill="#b8e5f5" text-anchor="middle">S</text>`;
        return;
      }
      const lead = st.lead,
        color = H.colors[lead];
      const value = Q.cohorts[st.age].slow[lead][st.slot];
      const strength = st.tab === 0 ? clip(Math.log2(value / 16) / 5, 0, 1) : 0.26;
      const sites = geo.sites.slice(2 * lead, 2 * lead + 2).map((p, i) => {
        const [x, y, z] = frame.project(p.top);
        const normal = frame.project(p.top.map((q, k) => q + 0.03 * p.normal[k]));
        const hidden = normal[2] < z - 0.009;
        let dx = x - w * 0.5,
          dy = y - h * 0.5,
          r = Math.max(1, Math.hypot(dx, dy));
        dx /= r;
        dy /= r;
        const x2 = clip(x + dx * 47, 24, w - 24),
          y2 = clip(y + dy * 47, 13, h - 14);
        if (x < 0 || x > w || y < 0 || y > h) return '';
        return `<g opacity="${hidden ? 0.6 : 1}" fill="none" stroke="${color}" stroke-width="1.1" ${hidden ? 'stroke-dasharray="3 3"' : ''}>
          <circle cx="${x}" cy="${y}" r="${9 + strength * 11}" opacity=".4" fill="${color}" fill-opacity=".17"/>
          <circle cx="${x}" cy="${y}" r="5"/><path d="M${x} ${y}L${x2} ${y2}"/>
          <rect x="${x2 - 18}" y="${y2 - 10}" width="36" height="20" rx="6" fill="#102637"/>
          <text x="${x2}" y="${y2 + 4}" fill="#e8ffff" stroke="none" text-anchor="middle">${H.names[2 * lead + i]}</text>
        </g>`;
      });
      $('guide').innerHTML = sites.join('');
    }
    function requestScene(last = false) {
      if (disposed) return;
      cancelAnimationFrame(request);
      request = requestAnimationFrame(() => {
        request = 0;
        draw(!last);
      });
      clearTimeout(settle);
      if (!last) settle = setTimeout(() => requestScene(true), 180);
    }
    function selection() {
      for (const node of host.querySelectorAll('[data-sl]')) {
        const m = /^(age|lead|tab|mode|hours)(\d)$/.exec(node.dataset.sl);
        if (m)
          node.setAttribute(
            'aria-pressed',
            String(
              m[1] === 'hours'
                ? +m[2] === 3
                  ? st.nights.length === st.base.length && st.nights.every((h, i) => h === st.base[i])
                  : [4, 6, 8][+m[2]] === st.nights[st.day]
                : st[m[1]] === +m[2],
            ),
          );
      }
      host.style.setProperty('--sl-hue', st.tab === 2 ? tints[1] : H.colors[st.lead]);
    }
    function update() {
      if (st.tab === 3) return;
      const { tab, slot, bin, minute, lead, age } = st;
      const q = Q.cohorts[age],
        result = Q.evaluation[lead];
      let timeLabel, label, text, unit, key, read;
      if (!tab) {
        const period = time(slot * 10) + '–' + time((slot + 1) * 10);
        timeLabel = period;
        label = H.pairs[lead];
        text = q.slow[lead][slot].toFixed(1);
        unit = 'µV²';
        $('span').textContent = period;
        side.querySelectorAll('.sl-shares div').forEach((row, k) => {
          row.querySelector('em').style.width = q.stage[slot][k] + '%';
          row.querySelector('b').textContent = q.stage[slot][k].toFixed(1) + '%';
        });
        for (let i = 0; i < 2; i++) {
          $('uv' + i).textContent = q.slow[i][slot].toFixed(1) + ' µV²';
          $('n' + i).textContent = 'n = ' + q.count[i][slot];
        }
        key = `<span>${t('단계와 주파수', 'Stages and spectrum')}</span><span class="sl-bar">−11<i></i>24 dB</span>`;
        const db = q.bands[lead][slot][st.freq] / 10;
        read = `<span>${H.pairs[lead]} · ${st.freq + 1}–${st.freq + 2} Hz · <b>${db.toFixed(1)} dB</b></span>
           <span>${t('두피 전극 쌍 · 1 µV² 기준', 'Scalp pair · re 1 µV²')}</span>`;
        strip.setAttribute(
          'aria-label',
          t(
            '수면 단계와 주파수별 전력. 좌우 키로 구간을 선택하고 상하 키로 주파수를 바꿉니다.',
            'Stage shares and spectral power. Use left and right for time, up and down for frequency.',
          ) +
            ' ' +
            H.pairs[lead] +
            ', ' +
            (st.freq + 1) +
            '–' +
            (st.freq + 2) +
            ' Hz, ' +
            db.toFixed(1) +
            ' dB',
        );
      } else if (tab === 1) {
        timeLabel = bin * 2 + '–' + (bin + 1) * 2 + ' h';
        label = H.pairs[lead];
        text = bin ? result.curves[0][bin - 1].toFixed(1) : '100';
        unit = '%';
        const names = models(t);
        key = [0, 2, 3]
          .map(
            (k, i) =>
              `<span style="color:${tints[i]}">${names[k]} ${bin ? result.curves[k][bin - 1].toFixed(1) : 100}%</span>`,
          )
          .join('');
        read = t(
          '첫 비렘수면 구간 기준 · 점선은 보정 전',
          'Relative to first non-REM window · dashed line is unadjusted',
        );
        for (const i of [1, 2]) {
          for (const el of side.querySelectorAll('.sl-window' + i)) el.classList.toggle('sl-lit', i === bin);
        }
        strip.setAttribute('aria-label', t('관측값과 모형의 구간별 비율', 'Observed vs modeled ratios over time'));
      } else {
        timeLabel = l.at(body.start, minute);
        label = l.name('pressure');
        unit = '%';
        text = st.run.data.pressure[minute].toFixed(1);
        key = `<span style="color:${tints[0]}">${t('현재', 'Current')} · ${body.result.current.data.pressure[minute].toFixed(1)}%</span><span style="color:${tints[1]}">${t('변경', 'Edited')} · ${text}%</span>`;
        read = t(
          '기상 후 수면 압력 · 바깥 고리와 점선은 현재 조건',
          'Sleep pressure · outer ring and dashed line are current',
        );
        strip.setAttribute('aria-label', read);
        $('clock').textContent = timeLabel;
        $('picked').textContent = t('변경', 'Edited');
        for (const k of ['pressure', 'hr', 'glucose', 'insulin']) {
          const pair = V.pairedValues(k, body.result.current.data[k][minute], st.run.data[k][minute]);
          $('orig-' + k).textContent = pair.before;
          $('after-' + k).textContent = pair.after;
          $('diff-' + k).textContent = pair.delta;
        }
      }
      $('value').innerHTML = `<span>${label}</span><b>${text}</b> ${unit}`;
      $('now').textContent = timeLabel;
      range.max = [35, 2, body.result.current.n][tab];
      range.value = [slot, bin, minute][tab];
      range.setAttribute('aria-valuetext', timeLabel);
      $('key').innerHTML = key;
      $('read').innerHTML = read;
      plotBox = plot(strip, st, l, body);
      guide();
    }
    function preview(hours, input = false) {
      const invalid =
        !Number.isFinite(hours) ||
        hours < 0 ||
        hours > 12 ||
        (input && Math.abs(hours * 10 - Math.round(hours * 10)) > 1e-6);
      const full = st.other.length >= D.maxEvents;
      if (!invalid) st.nights[st.day] = hours;
      const changed = st.nights.length !== st.base.length || st.nights.some((h, i) => st.base[i] !== h);
      $('warning').textContent = invalid
        ? t('0~12시간, 0.1시간 단위로 입력하세요.', 'Use 0–12 hours in steps of 0.1.')
        : st.nights.some((h) => h < 3 || h > 10)
          ? t('극단적인 수면 시간은 불확실성이 큽니다.', 'Short or long nights have higher uncertainty.')
          : '';
      $('hours').setAttribute('aria-invalid', String(invalid));
      side.querySelector('.sl-apply').disabled = full || invalid || !changed;
      if (invalid) return;
      st.hours = st.nights.at(-1);
      if (!input) $('hours').value = displayHours(hours);
      $('duration').value = hours;
      if (!full) {
        const changes = { amount: st.hours };
        if (prior?.awake) changes.awake = prior.awake;
        if (st.nights.length > 1) changes.earlier = st.nights.slice(0, -1);
        st.events = D.check([D.makeEvent('sleep', 0, changes), ...st.other]);
        st.run = D.plan(body.person, st.events, body.result.current.n, body.start);
      } else {
        $('duration').disabled = $('hours').disabled = true;
        side.querySelectorAll('[data-sl^="hours"]').forEach((el) => (el.disabled = true));
      }
      updateDiary(st, $, find, t);
      selection();
      update();
    }
    function revise(nights, day = nights.length - 1, focus) {
      st.nights = nights;
      st.day = day;
      const offset = side.scrollTop;
      panel(focus || 'night' + day);
      side.scrollTop = offset;
    }
    function play(on) {
      clearInterval(timer);
      timer = 0;
      const b = find('play'),
        label = on ? t('일시정지', 'Pause') : t('재생', 'Play');
      b.setAttribute('aria-label', label);
      b.title = label;
      b.innerHTML = V.icon(on ? 'pause' : 'play', 16);
      if (on) {
        const step = st.tab === 2 ? Math.max(1, Math.floor(+range.max / 100)) : 1;
        if (+range.value >= +range.max) seek(0);
        timer = setInterval(() => {
          if (document.hidden) return;
          seek(+range.value + step);
          if (+range.value >= +range.max) play(false);
        }, [710, 1800, 150][st.tab]);
      }
    }
    function refreshStudy(focus) {
      const section = $('study');
      const prev = side.scrollTop;
      const opened = [...side.querySelectorAll('details')].map((d) => d.open);
      $('signals').innerHTML = Study.selectSignal(st.trial, l);
      section.innerHTML = Study.chart(st.trial, l);
      side.innerHTML = Study.side(st.trial, l);
      if (focus) {
        host.querySelector('[data-sg="' + focus + '"]')?.focus({ preventScroll: true });
        side.querySelectorAll('details').forEach((d, i) => (d.open = !!opened[i]));
        side.scrollTop = prev;
      } else section.scrollTop = side.scrollTop = 0;
    }
    function panel(focus) {
      play(false);
      host.dataset.page = String(st.tab);
      if (st.tab === 3) {
        selection();
        host.style.setProperty('--sl-hue', tints[1]);
        refreshStudy();
        return;
      }
      if (st.tab === 2)
        stage.setAttribute(
          'aria-label',
          t(
            '머리 모형과 수면 압력 비교. 바깥 고리는 현재 일정, 안쪽은 변경한 일정입니다.',
            'Head and pressure comparison. Outer ring is current, inner is edited.',
          ),
        );
      else stage.setAttribute('aria-label', startLabel);
      side.innerHTML = st.tab === 0 ? observation(st, l) : st.tab === 1 ? evaluation(st, l) : scenario(st, l);
      if (st.tab === 2) preview(st.nights[st.day]);
      else {
        selection();
        update();
      }
      if (focus) find(focus)?.focus({ preventScroll: true });
      else side.scrollTop = 0;
    }
    function seek(v) {
      st[['slot', 'bin', 'minute'][st.tab]] = clip(Math.round(v), 0, Number(range.max));
      update();
    }
    function lead(n, focus = false) {
      st.lead = n;
      if (st.tab === 1) panel();
      else {
        selection();
        update();
      }
      if (focus || Math.abs(view.yaw - (n ? 2.02 : 1.14)) < 1.35) view = initial();
      requestScene(true);
    }
    function zoom(r) {
      view.zoom = clip(view.zoom * r, 0.7, 2.65);
      requestScene();
    }
    function rotate(a, b) {
      view.yaw += a;
      view.pitch = clip(view.pitch + b, -1.5, 1.28);
      requestScene();
    }
    on(host, 'click', (e) => {
      if (st.tab === 3) {
        const hit = e.target.closest('[data-sg]')?.dataset.sg;
        if (hit) {
          st.trial[hit.slice(0, -1)] = Number(hit.at(-1));
          refreshStudy(hit);
          return;
        }
        const svg = e.target.closest('#sg-chart');
        if (svg) {
          const dim = svg.getBoundingClientRect(),
            min = ((((e.clientX - dim.left) * 576) / dim.width - 41) / 515) * 120;
          const times = S.SleepGlucoseData.times;
          const index = times.reduce((i, v, j) => (Math.abs(v - min) < Math.abs(times[i] - min) ? j : i), 0);
          st.trial.reading = index;
          refreshStudy('reading' + index);
          return;
        }
      }
      const el = e.target.closest('[data-sl]');
      if (!el) return;
      const key = el.dataset.sl,
        i = Number(key.slice(-1));
      if (key.startsWith('lead')) lead(i, true);
      if (key.startsWith('tab')) {
        st.tab = i;
        panel();
        requestScene(true);
      }
      if (key.startsWith('age')) {
        st.age = i;
        panel(key);
      }
      if (key.startsWith('mode')) {
        st.mode = i;
        selection();
        requestScene(true);
      }
      if (key.startsWith('hours')) {
        if (i === 3) revise(st.base.slice(), undefined, key);
        else preview([4, 6, 8][i]);
      }
      if (key.startsWith('night')) revise(st.nights, Number(key.slice(5)));
      if (key === 'older' && st.nights.length < D.maxNights) revise([8, ...st.nights], 0);
      if (key === 'trim' && st.nights.length > 1) revise(st.nights.slice(1), Math.max(0, st.day - 1));
      if (key.startsWith('log'))
        revise(i === 0 ? [st.hours] : S.SleepGlucoseData.groups[i].nights.slice(), undefined, key);
      if (key === 'out' || key === 'in') zoom(key === 'out' ? 0.83 : 1 / 0.83);
      if (key === 'reset') {
        view = initial();
        requestScene(true);
      }
      if (key === 'play') play(!timer);
    });
    on(host, 'input', (e) => {
      const el = e.target;
      if (el === range) {
        play(false);
        seek(el.valueAsNumber);
      }
      if (el.id === 'sl-hours' || el.id === 'sl-duration') preview(el.valueAsNumber, el.id === 'sl-hours');
    });
    function choose(e) {
      if (!plotBox) return;
      play(false);
      const box = strip.getBoundingClientRect(),
        x = (e.clientX - box.x - plotBox.x0) / plotBox.w,
        y = e.clientY - box.y;
      if (!st.tab && y >= plotBox.y0) st.freq = clip(18 - Math.floor((y - plotBox.y0) / plotBox.bandH), 0, 18);
      seek(st.tab === 2 ? x * +range.max : Math.floor(x * (+range.max + 1)));
    }
    strip.tabIndex = 0;
    on(strip, 'pointerdown', (e) => {
      if (e.button !== 0) return;
      strip.setPointerCapture(e.pointerId);
      scrub = true;
      choose(e);
    });
    on(strip, 'pointermove', (e) => {
      if (scrub && strip.hasPointerCapture(e.pointerId)) choose(e);
    });
    on(strip, 'lostpointercapture', () => {
      scrub = false;
    });
    on(strip, 'keydown', (e) => {
      if (!['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      play(false);
      if (!st.tab && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
        st.freq = clip(st.freq + (e.key === 'ArrowUp' ? 1 : -1), 0, 18);
        update();
      } else
        seek(
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? +range.max
              : +range.value + (['ArrowRight', 'ArrowUp'].includes(e.key) ? 1 : -1),
        );
    });
    const dist = () => {
      const [a, b] = movePairs.values();
      return Math.hypot(a[0] - b[0], a[1] - b[1]);
    };
    let tap;
    on(stage, 'pointerdown', (e) => {
      if (e.button !== 0) return;
      stage.setPointerCapture(e.pointerId);
      tap = movePairs.size ? null : [e.clientX, e.clientY];
      movePairs.set(e.pointerId, [e.clientX, e.clientY]);
    });
    on(stage, 'pointermove', (e) => {
      const prev = movePairs.get(e.pointerId);
      if (!prev) return;
      if (tap && Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) > 4) tap = null;
      const span = movePairs.size === 2 ? dist() : 0;
      movePairs.set(e.pointerId, [e.clientX, e.clientY]);
      if (span > 2) zoom(dist() / span);
      else if (!tap) rotate((e.clientX - prev[0]) * 0.011, (e.clientY - prev[1]) * 0.011);
    });
    function release(e) {
      if (!movePairs.delete(e.pointerId)) return;
      if (tap && st.tab !== 2 && e.type === 'pointerup' && frame) {
        const b = stage.getBoundingClientRect();
        const nearest = geo.sites
          .map(({ top }, i) => {
            const [x, y] = frame.project(top);
            return [i, Math.hypot(e.clientX - b.x - x, e.clientY - b.y - y)];
          })
          .sort((a, b) => a[1] - b[1])[0];
        if (nearest[1] < 24) lead(Math.floor(nearest[0] / 2));
      }
      tap = null;
      if (!movePairs.size) requestScene(true);
    }
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) on(stage, k, release);
    on(
      stage,
      'wheel',
      (e) => {
        e.preventDefault();
        zoom(Math.exp(-clip(e.deltaY, -110, 110) * 0.0017));
      },
      { passive: false },
    );
    on(stage, 'keydown', (e) => {
      if (e.key === 'ArrowRight') rotate(0.16, 0);
      else if (e.key === 'ArrowLeft') rotate(-0.16, 0);
      else if (e.key === 'ArrowUp') rotate(0, -0.12);
      else if (e.key === 'ArrowDown') rotate(0, 0.12);
      else if (e.key === '+' || e.key === '=') zoom(1.17);
      else if (e.key === '-') zoom(1 / 1.17);
      else if (e.key === '0') {
        view = initial();
        requestScene(true);
      } else return;
      e.preventDefault();
    });
    const resize = new ResizeObserver(() => {
      if (st.tab === 3) return;
      requestScene(true);
      plotBox = plot(strip, st, l, body);
    });
    resize.observe(stage);
    resize.observe(strip);
    panel();
    requestScene(true);
    return {
      plan: () =>
        st.tab === 3
          ? Study.replay(st.trial)
          : st.tab === 2 && st.events && !side.querySelector('.sl-apply').disabled
            ? { events: st.events, minute: st.minute }
            : null,
      dispose() {
        disposed = true;
        abort.abort();
        resize.disconnect();
        cancelAnimationFrame(request);
        clearTimeout(settle);
        clearInterval(timer);
        bd.dispose();
      },
    };
  }
  S.SleepLab = Object.freeze({ markup, create });
})(globalThis);

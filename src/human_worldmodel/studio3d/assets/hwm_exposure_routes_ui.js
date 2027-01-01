/* Linked clocks across the anatomical replay, source markers and the
 * optional urinary reservoir. Historical studies only. No case editing. */
(function (S) {
  'use strict';
  const R = S.ExposureRoutes,
    V = S.ExposureView,
    G = S.ExposureGraph;
  const { number: f, compact: x, graph } = G;
  const { row, link, table, legend } = V;
  const { min, max, abs, round } = Math;
  const pct = (x) => f(x, 2) + '%';
  const signed = (v) => (v > 0 ? '+' : '') + f(v, 2);
  const time = (m) => Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') + ' min';
  const titles = (t) => ({
    linked: t('기존 연결식', 'Linked'),
    varied: t('경로 분리', 'Varied split'),
    fixed: t('고정 청소율', 'Fixed clearance'),
    renal: t('신장만 조정', 'Renal only'),
    linear: t('다른 연구 · 비례식', 'Cross-study linear'),
    power: t('다른 연구 · 지수 추정', 'Cross-study power'),
    urine4: t('소변 4시간 추가', 'Add urine at 4 h'),
    urine12: t('소변 12시간 추가', 'Add urine at 12 h'),
  });
  const citations = {
    Macha2014f: 23859488,
    Sarashina2014: 25199997,
    Macha2014b: 23859534,
    Seman2013: 27121669,
    Brand2012: 23054692,
    Friedrich2013: 23328275,
    Zhao2015: 26101175,
  };
  const labels = (t) => {
    const strata = {
      normal: t('정상', 'Normal'),
      mild: t('경증', 'Mild'),
      moderate: t('중등도', 'Moderate'),
      severe: t('중증', 'Severe'),
    };
    return Object.fromEntries(
      Object.entries(R.profiles).map(([k, g]) => {
        const author = g.study.split(/\d/)[0],
          which = g.study === 'Macha2014b' ? t('간', 'liver') : g.egfr ? t('신장', 'renal') : '';
        const desc =
          strata[g.group] || (k === 'liver0' ? strata.normal : g.events > 1 ? t('5일째', 'day 5') : '');
        return [k, [author, which, desc, g.mg + ' mg'].filter(Boolean).join(' · ')];
      }),
    );
  };
  const presets = {
    better: ['ckd_moderate', 'linear'],
    miss: ['jp_moderate', 'linear'],
    early: ['seman25', 'urine12'],
    liver: ['hepatic_severe', 'urine12'],
    fifth: ['brand', 'urine4'],
  };
  const btn = (id, name, attr = '') => `<button type="button" id="xp-r-${id}" ${attr}>${name}</button>`;
  const buttons = (key, opts) =>
    `<div class="xp-switch">${Object.entries(opts)
      .map(([v, s]) => `<button type="button" data-xp-r-${key}="${v}">${s}</button>`)
      .join('')}</div>`;
  const options = (items) =>
    Object.entries(items)
      .map(([k, label]) => `<option value="${k}">${label}</option>`)
      .join('');
  const select = (id, name, items) =>
    `<select id="xp-r-${id}" aria-label="${name}">${options(items)}</select>`;
  const field = (id, name, items) => `<label>${name}${select(id, name, items)}</label>`;
  const stat = (id, title, cls) =>
    `<div class="xp-stat xp-${cls}"><span id="xp-r-${id}-name">${title}</span><strong id="xp-r-${id}">—</strong></div>`;
  function markup(t) {
    const settings = t('소변 생성 속도', 'Urine flow');
    return `<div id="xp-routes" hidden>
 <div id="xp-r-bar">
  <div class="xp-tools">${select('study', t('연구와 집단', 'Study group'), labels(t))}${select('rule', t('예측 모형', 'Estimator'), {})}</div>
  ${buttons('case', { better: t('개선 사례', 'Gain'), miss: t('악화 사례', 'Miss'), early: t('채취 시점', 'Collection'), fifth: t('5일째', 'Day 5') })}
 </div>
 <div id="xp-r-layout">
 <section id="xp-r-left" class="xp-card">
  <div class="xp-row xp-header">
   ${buttons('layer', { tract: t('요로', 'Tract'), body: t('전신', 'Body'), abdomen: t('복부', 'Abdomen'), blood: t('혈액', 'Blood') })}
   <div class="xp-tools">${btn('out', '−', `aria-label="${t('축소', 'Zoom out')}"`)}${btn('in', '+', `aria-label="${t('확대', 'Zoom in')}"`)}${btn('home', S.WorldView.icon('undo', 15), `aria-label="${t('시점 복원', 'Reset view')}"`)}</div>
  </div>
  <div id="xp-r-mount"></div>
  <div class="xp-inset">
   <div class="xp-scene-key" id="xp-r-key"></div>
   <div class="xp-row xp-r-clock"><div class="xp-tools">${btn('play', t('재생', 'Play'), 'class="xp-fill"')}${select('speed', t('시간 배속', 'Clock speed'), { 6: '6 min/s', 30: '30 min/s', 120: '2 h/s', 360: '6 h/s' })}</div><strong id="xp-r-time"></strong></div>
   <input id="xp-r-clock" type="range" min="0" max="5760" step="1" aria-label="${t('마지막 투입 뒤 경과 시간(분)', 'Minutes after last event')}">
   <div class="xp-row xp-times">${btn('zero', '0 h')}${btn('peak', t('혈장 정점', 'Peak'))}${btn('six', '6 h')}${btn('twelve', '12 h')}${btn('day', '24 h')}${btn('end', '96 h')}</div>
   <div class="xp-line"></div>
   <div class="xp-row"><h3>${t('방광 속 약물', 'Parent in bladder')}</h3><b class="xp-mint" id="xp-r-stock"></b></div>
   <div class="xp-row"><div class="xp-tools">${btn('collect', t('지금 채취', 'Collect now'))}${btn('undo', t('채취 취소', 'Undo'))}</div><small id="xp-r-sample"></small></div>
   <details id="xp-r-settings"><summary>${t('소변 생성량과 채취 간격 조절', 'Change flow and collection interval')}</summary>
    <div class="xp-r-fields">
      ${field('flow', settings, { 0.4: '0.4 mL/min', 0.7: '0.7 mL/min', 1: '1.0 mL/min', 1.4: '1.4 mL/min' })}
      ${field('period', t('자동 채취', 'Auto-collect'), { 60: '1 h', 120: '2 h', 180: '3 h', 240: '4 h', 360: '6 h' })}
      ${field('delay', t('평균 이동 시간', 'Mean transit'), { 0: '0 min', 2: '2 min', 5: '5 min', 10: '10 min', 15: '15 min' })}
      ${field('kind', t('요관 이동 모형', 'Transit model'), { shift: t('일정한 지연', 'Fixed delay'), mixed: t('두 구간 혼합', 'Two mixed pools') })}
    </div>
    <p>${t('시작 시 방광에 약물 없는 소변 40 mL가 있다고 가정합니다. 채취 때마다 잘 섞인 소변 40 mL를 남깁니다. 마지막 투입 시점 전에 배출된 약물은 제외합니다. 조절한 조건은 처음부터 다시 계산됩니다.', 'Start with 40 mL of drug-free urine. Each collection leaves a mixed 40 mL residual. We exclude drug excreted before this interval. Changes replay from time zero.')}</p>
    <div class="xp-tools">${btn('reset', t('조건 초기화', 'Reset settings'))}${btn('sample-csv', t('모의 채취 CSV', 'Collection CSV'))}</div>
   </details>
   <small>${t('가상 채취 실험입니다. 채취량과 농도는 임상 측정이나 배출률 평가에 사용하지 않습니다.', 'Hypothetical collections. These volumes and concentrations are separate from measured trial recovery.')}</small>
  </div>
 </section>
 <div id="xp-r-right">
  <section class="xp-card xp-inset">
   <div class="xp-row"><h3 id="xp-r-head"></h3><small id="xp-r-cohort"></small></div>
   <div class="xp-stats" id="xp-r-stats">${stat('observed', t('관측', 'Observed'), 'gold')}${stat('other', '', 'violet')}${stat('fitted', '', 'mint')}</div>
   <div id="xp-r-gain" role="status"></div>
   <div id="xp-r-context"></div>
  </section>
  <section class="xp-card xp-inset xp-r-curves">
   <div class="xp-row xp-r-axis"><div id="xp-r-legend"></div>${btn('axis', t('초기 확대', 'Early zoom'))}</div>
   <div class="xp-row"><h3>${t('정맥 혈장 농도', 'Venous plasma')}</h3><b class="xp-mint" id="xp-r-now-c"></b></div>
   <div id="xp-r-plasma" class="xp-graph" tabindex="0" aria-label="${t('혈장 농도 변화', 'Plasma concentration over time')}"></div>
   <div class="xp-row"><h3>${t('미변화체 누적 배출률 (%)', 'Urinary parent (%)')}</h3><b class="xp-mint" id="xp-r-now-u"></b></div>
   <div id="xp-r-parent" class="xp-graph" tabindex="0" aria-label="${t('소변으로 배출된 약물 누적 비율', 'Cumulative recovery of unchanged drug')}"></div>
   <div class="xp-row"><small id="xp-r-cut"></small><div class="xp-tools">${btn('jump', t('다음 관측', 'Next sample'))}${btn('worst', t('검증 혈장 최대 오차', 'Largest late plasma error'))}</div></div>
   <div id="xp-r-read" role="status" hidden></div>
  </section>
  <section class="xp-card xp-inset">
   <div class="xp-row"><h3>${t('오차 해석', 'Reading the errors')}</h3>${btn('csv', t('경로 CSV', 'Routes CSV'))}</div>
   <div id="xp-r-explain" class="xp-content"></div>
   <details><summary>${t('연구별 수치와 계산 가정', 'Study values and assumptions')}</summary><div class="xp-content" id="xp-r-more"></div></details>
   <details><summary>${t('같은 시각의 질량 수지', 'Mass balance at the cursor')}</summary><div id="xp-r-balance"></div></details>
   <div class="xp-links-row">${btn('circulation', t('전신 모형과 비교', 'Compare PBPK'), 'hidden')}<div class="xp-links-row" id="xp-r-sources"></div></div>
  </section>
 </div></div></div>`;
  }
  function create(api, scene, initial) {
    const { t, click, group, on, text, press, q, download, signal } = api;
    const node = (k) => q('r-' + k),
      write = (k, v) => text('r-' + k, v),
      html = (k, v) => {
        node(k).innerHTML = v;
      };
    const controls = (k, fn) => click('r-' + k, fn);
    const watch = (k, fn) => on(node(k), 'change', fn);
    const title = titles(t),
      set = R.defaults;
    const bp = graph(node('plasma'), signal, (i) => seek(plotHours[i] * 60));
    const up = graph(node('parent'), signal, (i) => seek(plotHours[i] * 60));
    const stage = q('stage'),
      origin = stage.parentElement,
      after = stage.nextElementSibling;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    let active = false,
      seen = false,
      layer = 'tract',
      focus = 'kidney',
      early = true,
      manual = [],
      run,
      trial,
      plotHours,
      minute = initial.routeMinute ?? 120;
    let running = false,
      frame = 0,
      previous = 0,
      seconds = 0,
      phase = 0;
    const initialPreset = Object.hasOwn(presets, initial.routePreset) ? initial.routePreset : 'better';
    const optionsOf = () => ({
      flow: +node('flow').value,
      period: +node('period').value,
      delay: +node('delay').value,
      kind: node('kind').value,
    });
    let checkMinute = -1;
    function readObservation() {
      if (checkMinute === minute) return;
      checkMinute = minute;
      const pts = trial.points.filter((p) => p.minute === minute);
      node('read').hidden = !pts.length;
      if (!pts.length) return;
      html(
        'read',
        pts
          .map((p) => {
            const blood = p.kind === 'plasma',
              unit = blood ? ' ng/mL' : '%',
              delta = blood ? ' ng/mL' : ' %p';
            const status = p.known
              ? t('보정 입력', 'Input')
              : p.later
                ? t('입력 이후 관측', 'Later observation')
                : t('재구성 구간 관측', 'Earlier observation');
            const result =
              p.residual > 0 ? t('과대', 'High') : p.residual < 0 ? t('과소', 'Low') : t('일치', 'Match');
            return `<div><small>${blood ? t('혈장', 'Plasma') : t('누적 배출', 'Recovery')} · ${p.h} h · ${status}</small>
          <b>${result} ${f(abs(p.residual), 2)}${delta}</b>
          <span>${t('관측', 'Observed')} <b class="xp-gold">${f(p.observed, 2)}${unit}</b></span>
          <span>${t('비교 → 선택', 'Reference → selected')} <b>${f(p.reference, 2)} → ${f(p.estimate, 2)}${unit}</b></span></div>`;
          })
          .join(''),
      );
    }
    function paint() {
      if (!active || !run) return;
      const { m, prior } = trial;
      const r = m.at(minute / 60),
        u = run.at(minute),
        c = r.sample;
      write('time', time(minute));
      node('clock').value = minute;
      node('clock').setAttribute('aria-valuetext', time(minute));
      const a = G.closest(plotHours, minute / 60);
      bp.cursor(a);
      up.cursor(a);
      readObservation();
      write('now-c', x(c.plasma) + ' ng/mL');
      write('now-u', x(r.parent) + ' mg · ' + pct(r.percent));
      write('stock', x(u.bladder) + ' mg · ' + x(u.mgL) + ' mg/L');
      const z = u.latest;
      write(
        'sample',
        z
          ? time(z.minute) + ' · ' + f(z.volume) + ' mL · ' + x(z.mgL) + ' mg/L'
          : t('첫 채취 전', 'Before first collection'),
      );
      node('collect').disabled = minute === 0 || minute % run.period === 0 || manual.includes(minute);
      node('undo').disabled = !manual.length;
      const [input, returned, release, other] = r.flows;
      const err = r.parent - u.moving - u.bladder - u.total;
      node('balance').dataset.error = err;
      const mg = (v) => x(v) + ' mg',
        flux = (v) => f(v, 4) + ' mg/h';
      if (node('balance').parentElement.open) {
        html(
          'balance',
          [
            row(t('신장으로 유입', 'Renal delivery'), flux(input)),
            row(t('정맥으로 복귀', 'Venous return'), flux(returned)),
            row(t('소변으로 배출', 'Excretion'), flux(release), 'xp-gold'),
            row(t('신장 내 변화율', 'Change in kidney mass'), flux(r.net)),
            row(t('그 외 경로로 제거', 'Other elimination'), flux(other)),
            row(t('신장에 남은 약물', 'Kidney parent'), mg(r.mass.kidney)),
            row(t('혈장 비결합 농도', 'Unbound plasma'), x(c.free) + ' ng/mL'),
            row(t('전혈 농도', 'Whole blood'), x(c.whole) + ' ng/mL'),
            row(t('체내 잔량 · 흡수 전 제외', 'Retained after entry'), mg(r.retained)),
            row(t('이미 배출된 약물', 'Excreted this interval'), mg(r.parent), 'xp-gold'),
            row(
              t('요관 + 방광 + 채취', 'Transit + bladder + collected'),
              [u.moving, u.bladder, u.total].map(mg).join(' + '),
            ),
            row(t('질량 수지 잔차', 'Balance residual'), abs(err).toExponential(1) + ' mg'),
            row(t('비교 모형의 누적 배출', 'Comparator recovery'), pct(prior.at(minute / 60).percent)),
          ].join(''),
        );
      }
      if (seen)
        scene.set({
          model: m.model,
          row: r,
          urinary: u,
          focus,
          seconds: media.matches ? 0 : seconds,
          filter: 'all',
          sample: c,
          moving: running && !media.matches,
        });
    }
    function tick(now) {
      if (!running || !active || document.hidden) return;
      const dt = previous ? min(360, now - previous) / 1000 : 0;
      if (!previous || dt >= (media.matches ? 0.24 : 0.066)) {
        previous = now;
        seconds += dt;
        phase += dt * Number(node('speed').value);
        minute = min(run.minuteCount, round(phase));
        if (minute === run.minuteCount) return stop();
        paint();
      }
      frame = requestAnimationFrame(tick);
    }
    function stop() {
      cancelAnimationFrame(frame);
      frame = previous = 0;
      running = false;
      write('play', t('재생', 'Play'));
      paint();
    }
    function seek(m) {
      minute = max(0, min(run.minuteCount, round(m)));
      stop();
    }
    function chooseLayer(key) {
      layer = key;
      press('r-layer', key);
      scene.switchMode(key);
      const tract = key === 'tract',
        micro = key === 'blood';
      text('stamp', micro ? 'Ø 21 µm' : 'BodyParts3D');
      html(
        'key',
        micro
          ? legend([
              [0, t('비결합', 'Unbound')],
              [1, t('단백질 결합', 'Bound')],
            ]) + `<span>${t('표식 크기와 속도는 예시', 'Symbols and speed illustrative')}</span>`
          : tract
            ? `<span class="xp-range">0 <i></i> ≥100</span><span>${t('소변 mg/L · 로그 · 신장 색은 새 소변 농도', 'Urine mg/L · log · kidneys show new urine')}</span>`
            : `<span class="xp-range">0 <i></i> ≥200</span><span>${t('장기별 모의 농도 · ng/mL · 로그 눈금', 'Simulated tissue means · ng/mL · log scale')}</span>`,
      );
      paint();
    }
    function rebuild() {
      run = R.collect(trial.m, optionsOf(), manual);
      minute = min(minute, run.minuteCount);
      node('clock').max = run.minuteCount;
      node('end').hidden = trial.m.horizon === 24;
      stop();
    }
    function settings() {
      for (const k of ['flow', 'delay', 'period', 'kind']) node(k).value = set[k];
      manual = [];
    }
    function writeScores() {
      const { m, prior, since, before, comparison, ratio } = trial;
      const [v, b] = comparison,
        g = m.group;
      const delta = abs(b.end.difference) - abs(v.end.difference);
      write(
        'cohort',
        t('혈장 ', 'Plasma ') + g.plasma_n + t('명 · 소변 ', ' · urine ') + g.urine_n + t('명', ''),
      );
      write('head', m.horizon + t('시간 약물 배출률', ' h recovery'));
      write('observed', pct(v.end.observed));
      write('other-name', title[b.mode]);
      write('fitted-name', title[v.mode]);
      write('other', pct(b.end.estimated));
      write('fitted', pct(v.end.estimated));
      const improved = delta > 1e-5,
        flat = abs(delta) <= 1e-5;
      const action = flat
        ? t('차이 없음', 'No change')
        : improved
          ? t('감소', 'smaller')
          : t('증가', 'larger');
      node('gain').dataset.sign = flat ? 'same' : improved ? 'better' : 'worse';
      html(
        'gain',
        `<span>${t('절대 오차', 'Absolute error')} · ${f(abs(b.end.difference), 2)} → ${f(abs(v.end.difference), 2)} %p</span><b>${f(abs(delta), 2)} %p ${action}</b>`,
      );
      const tag = g.egfr ? `eGFR ${g.egfr} mL/min/1.73 m²` : t('기준 eGFR 가정', 'Reference eGFR assumed');
      const record =
        g.events === 1
          ? t('첫 회', 'Single event')
          : t('5일째 · 직전 배출량 제외', 'Day 5 · prior losses removed');
      const obs =
        t('혈장 1·2·6시간', 'Plasma at 1, 2, 6 h') + (m.cut ? t(' + 소변 ', ' + urine ') + m.cut + ' h' : '');
      html(
        'context',
        `<small>${t('엠파글리플로진', 'Empagliflozin')} · ${record} · ${tag}</small>
   <small>${t('보정 입력', 'Inputs')} · ${obs}</small>`,
      );
      html(
        'legend',
        legend([
          [0, title[v.mode]],
          [3, title[b.mode]],
          [2, t('보정 입력', 'Input')],
          [1, t('추가 관측', 'Other observations')],
        ]),
      );

      const rateText = (r) => f(r, 2) + ' mL/min';
      const pair = (label, reference, fit, unit) => row(label, reference + ' → ' + fit + ' ' + unit);
      const desc =
        m.mode === 'linear' || m.mode === 'power'
          ? t(
              (g.study === 'Macha2014f' ? 'Sarashina' : 'Macha') +
                ' 연구의 4개 군으로 청소율을 학습했습니다. 두 논문을 모두 검토한 뒤 시행한 교차 평가입니다.',
              'Clearance trained in the four groups of ' +
                (g.study === 'Macha2014f' ? 'Sarashina' : 'Macha') +
                '. Both studies were known when this comparison was designed.',
            )
          : m.cut
            ? t(
                '이미 측정한 양을 제외하면 이후에 새로 배출된 양의 오차를 볼 수 있습니다.',
                'Subtract the earlier amount to evaluate newly excreted parent.',
              )
            : t(
                '혈장 농도가 비슷해도 전체 제거량 중 소변으로 나가는 비율은 달라질 수 있습니다.',
                'Similar plasma levels can accompany different urinary fractions of total elimination.',
              );
      let extra = '';
      if (before) {
        const d = abs(b.increment.difference) - abs(v.increment.difference);
        extra = `<div class="xp-line"></div><h4>${before}–24 h · ${t('이후 추가 배출', 'Incremental recovery')}</h4>
     ${row(t('관측 · 선택 모형', 'Observed · selected'), pct(v.increment.observed) + ' · ' + pct(v.increment.estimated))}
     ${pair(t('절대 오차', 'Absolute error'), f(abs(b.increment.difference), 2), f(abs(v.increment.difference), 2), '%p')}
     ${m.cut ? row(t('단순 비례 보정 오차', 'Simple rescaling error'), f(abs(ratio), 2) + ' %p') : ''}
     <small>${before === 4 ? t('4~6시간은 혈장 보정에 사용한 구간과 겹칩니다.', 'Hours 4–6 overlap the plasma inputs.') : t('12시간 이후는 모든 보정 입력보다 늦습니다.', 'After 12 h all observations used for fitting are in the past.')}
     ${d < 0 && improved ? t('누적량은 더 가까워졌지만 추가 배출량 오차는 더 큽니다.', 'The total improved, while the increment worsened.') : ''}</small>`;
      }
      const coverage = m.frozen.interval.map((v) => f(v, 2)).join(' – ') + '%';
      html(
        'explain',
        `<small>${desc}</small>
    ${row(t('신장 청소율 · 모형', 'Renal clearance · model'), rateText(m.frozen.rate))}
    ${g.reference ? row(t('신장 청소율 · 연구', 'Renal clearance · study'), rateText(g.reference), 'xp-gold') : ''}
    ${pair(t('혈장 오차 / 최고 농도', 'Plasma error / peak'), pct(b.blood.normalized * 100), pct(v.blood.normalized * 100), '')}
    ${pair(t('누적 배출 오차 · 부호 포함', 'Signed recovery error'), signed(b.end.difference), signed(v.end.difference), '%p')}
    ${extra}
    <div class="xp-line"></div>
    ${row(t('배출률 모형 범위 · 5–95%', 'Model range · 5–95%'), coverage)}
    <small>${t('모형 가정과 수치 적분 방식에 따라 범위가 달라집니다. 환자별 예측 구간으로 쓸 수 없습니다.', 'Model assumptions and numerical integration affect this range. Individual coverage has not been established.')}</small>`,
      );
      const methods = Object.keys(g.models).map((k) => {
        const m = R.measure(trial.m.key, k);
        return [
          title[k],
          pct(m.error().estimated),
          signed(m.error().difference),
          f(m.frozen.rate, 2),
          f(m.frozen.area, 1),
        ];
      });
      const primary = !!g.egfr && g.group !== 'normal';
      html(
        'more',
        `${table([t('모형', 'Model'), t('배출률', 'Recovery'), t('오차 %p', 'Error pp'), 'mL/min', 'AUC∞'], methods)}
    <small>${t('AUC∞는 무한 시간까지의 혈장 노출량(ng·h/mL)입니다. 배출률은 1회 투입량에 대한 소변 속 미변화체 질량의 비율입니다.', 'AUC∞ is total plasma exposure in ng·h/mL. Recovery is urinary parent mass as a percentage of one study event.')}</small>
    ${g.reported_area ? row(t('관측 AUC∞', 'Study AUC∞'), f(g.reported_area, 1) + ' ng·h/mL') : ''}
    ${row(t('혈장 평가 구간', 'Plasma window'), '> ' + since + ' h – 24 h · ' + v.blood.n + t('개 시점', ' times'))}
    <small>${t('채혈 시점의 집단 평균을 이용해 전체 곡선을 다시 계산합니다. 입력 이전 구간은 과거 재구성입니다. 체내 장기별 분포와 시간 사이의 보간값은 측정되지 않았습니다.', 'The whole curve is conditioned on group means. Times before the last input are reconstructions. Organ amounts and interpolated times were not measured.')}</small>
    ${
      primary
        ? `<h4>${t('신기능 저하 6개 군의 평균 절대 오차', 'Mean absolute error in six impaired groups')}</h4>
    ${table(
      [t('평가 연구', 'Test study'), title.linked, t('비례식', 'Linear'), t('지수 추정', 'Power')],
      [
        ['Sarashina', '1.24', '1.47', '2.09'],
        ['Macha', '5.03', '0.91', '0.92'],
        [t('전체 %p', 'Pooled pp'), '3.14', '1.19', '1.51'],
      ],
    )}
    <small>${t('개선은 Macha 연구에 집중됐습니다. 두 연구만으로 일반화할 수 없습니다.', 'Gains came from the Macha trial. Transfer beyond these two studies is unknown.')}</small>`
        : ''
    }
    <small>${t('명시되지 않은 식사 조건은 공복으로 가정했습니다. 간기능 연구의 96시간 수치는 시각화와 24시간 평가에서 제외했습니다.', 'Assume fasted when undocumented. Hepatic profiles use only the first 24 hours.')}</small>`,
      );
      const id = citations[g.study];
      node('circulation').hidden = !Object.hasOwn(S.ExposureCirculationData.cases, m.key);
      html(
        'sources',
        link('pmid:' + id, g.study.replace(/([a-z])([0-9])/, '$1 $2')) +
          link('ROUTES', t('원자료·계산 근거', 'Sources & methods')) +
          (g.egfr
            ? link(
                g.study === 'Macha2014f' ? 'FDA-204629' : 'PMDA-P201400167',
                g.study === 'Macha2014f' ? 'FDA · p.100' : 'PMDA · 15',
              )
            : '') +
          `<small>BodyParts3D · DBCLS · CC BY 4.0 · ${link('10.5281/zenodo.18480677', 'Alejandro et al. (2026)')} · CC BY-SA 4.0</small>`,
      );
    }
    function setChart() {
      const { m, prior, since } = trial;
      node('axis').setAttribute('aria-pressed', early);
      write(
        'cut',
        (early ? t('로그 시간축', 'Log time') + ' · ln(1 + h)' : t('등간격 시간축', 'Linear time')) +
          ' · ' +
          t('음영은 마지막 입력까지', 'Shaded through final input') +
          (m.horizon > 24 ? t(' · 혈장 관측 24 h까지', ' · plasma through 24 h') : ''),
      );
      plotHours = Array.from({ length: m.horizon * 60 + 1 }, (_, i) => i / 60);
      const lines = [
        [m, 0],
        [prior, 3],
      ].map(([model, c]) => {
        const cp = [],
          up = [];
        for (const h of plotHours) {
          const r = model.at(h);
          cp.push(r.sample.plasma);
          up.push(r.percent);
        }
        return { label: title[model.mode], c, dash: c === 3, cp, up };
      });
      for (const [chart, kind, value] of [
        [bp, 'plasma', 'cp'],
        [up, 'urine', 'up'],
      ]) {
        const marks = trial.points
          .filter((p) => p.kind === kind)
          .map((p) => ({ t: p.h, y: p.observed, known: p.known }));
        chart.set(
          {
            hours: plotHours,
            marks,
            early,
            snap: true,
            origin: since,
            lines: lines.map((l) => ({ ...l, y: l[value] })),
          },
          min(minute, plotHours.length - 1),
        );
      }
    }
    function load(key, mode, reset = false) {
      if (!Object.hasOwn(R.profiles, key)) return;
      const models = R.profiles[key].models;
      if (!Object.hasOwn(models, mode)) mode = models.linear ? 'linear' : 'varied';
      if (reset || trial?.m.key !== key) {
        manual = [];
        minute = reset ? 120 : minute;
      }
      node('study').value = key;
      node('rule').innerHTML = options(Object.fromEntries(Object.keys(models).map((k) => [k, title[k]])));
      node('rule').value = mode;
      trial = R.compare(key, mode);
      checkMinute = -1;
      press(
        'r-case',
        Object.keys(presets).find((k) => presets[k][0] === key && presets[k][1] === mode) || '',
      );
      writeScores();
      setChart();
      rebuild();
    }
    function changeActive(show, selected) {
      if (show === active) return;
      active = show;
      if (!show) {
        stop();
        scene.set({}, false);
        origin.insertBefore(stage, after);
        return;
      }
      node('mount').append(stage);
      seen = true;
      if (Object.hasOwn(R.profiles, selected)) load(selected, 'linear', true);
      else if (!trial) load(...presets[initialPreset]);
      chooseLayer(layer);
    }
    settings();
    node('speed').value = '30';
    group('r-case', (k) => load(...presets[k], true));
    group('r-layer', chooseLayer);
    watch('study', () => load(node('study').value, node('rule').value));
    watch('rule', () => load(node('study').value, node('rule').value));
    for (const k of ['flow', 'period', 'delay', 'kind'])
      watch(k, () => {
        manual = manual.filter((m) => m % Number(node('period').value) !== 0);
        rebuild();
      });
    on(node('balance').parentElement, 'toggle', paint);
    controls('circulation', () => api.go('circulation', trial.m.key));
    controls('home', scene.reset);
    controls('in', () => scene.zoom(1.19));
    controls('out', () => scene.zoom(1 / 1.19));
    controls('play', () => {
      if (running) return stop();
      if (minute === run.minuteCount) minute = 0;
      running = true;
      phase = minute;
      previous = 0;
      write('play', t('정지', 'Pause'));
      frame = requestAnimationFrame(tick);
    });
    on(node('clock'), 'input', () => seek(node('clock').valueAsNumber));
    for (const [k, m] of Object.entries({ zero: 0, six: 360, twelve: 720, day: 1440, end: 5760 }))
      controls(k, () => seek(m));
    controls('peak', () => {
      const { hours, plasma } = trial.m;
      seek(60 * hours[plasma.indexOf(max(...plasma))]);
    });
    controls('axis', () => {
      early = !early;
      setChart();
    });
    function showSample(p) {
      seek(p.minute);
      node('read').scrollIntoView({ block: 'nearest' });
    }
    controls('worst', () => showSample(trial.worst));
    controls('jump', () => showSample(trial.points.find((p) => p.minute > minute) ?? trial.points[0]));
    controls('collect', () => {
      if (minute > 0 && minute % run.period && !manual.includes(minute)) {
        manual.push(minute);
        rebuild();
      }
    });
    controls('undo', () => {
      manual.pop();
      rebuild();
    });
    controls('reset', () => {
      settings();
      rebuild();
    });
    controls('csv', () =>
      download(R.csv(trial.m), 'hwm-' + trial.m.key + '-' + trial.m.mode + '-routes.csv'),
    );
    controls('sample-csv', () =>
      download(R.urineCsv(trial.m, run), 'hwm-' + trial.m.key + '-' + trial.m.mode + '-collection.csv'),
    );
    on(document, 'visibilitychange', () => {
      if (document.hidden && active) stop();
      else paint();
    });
    on(media, 'change', () => {
      if (media.matches && active) stop();
    });
    return {
      set: changeActive,
      visible(show) {
        seen = show;
        if (!active) return;
        if (show) paint();
        else scene.set({}, false);
      },
      focus(k) {
        focus = k;
        paint();
      },
      dispose() {
        cancelAnimationFrame(frame);
        bp.dispose();
        up.dispose();
      },
    };
  }
  S.ExposureRoutesUI = Object.freeze({ markup, create });
})(globalThis.HWMStudio);

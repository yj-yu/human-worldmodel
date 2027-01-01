/* Live whole-body group comparisons. All plots, controls and plasma sites
 * refer to the same solver and clock. A site never implies tissue evidence. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    G = S.ExposureGraph,
    C = S.ExposureCirculation;
  const { compact: num, number: f } = G,
    { max, min, abs } = Math;
  const btn = (k, v, a) => V.btn('c-' + k, v, a);
  const group = (k, items) => V.group('c-' + k, items);
  const select = (k, label, opts = {}) => V.select('c-' + k, label, opts);
  const stat = (k, title, cls = '') =>
    `<div class="xp-stat ${cls}"><span id="xp-c-${k}-tag">${title}</span><strong id="xp-c-${k}"></strong><small id="xp-c-${k}-unit"></small></div>`;
  const slider = (k, title, lo, hi, step) =>
    `<label class="xp-c-control" id="xp-c-${k}-box"><span>${title}</span><b id="xp-c-${k}-val"></b><input id="xp-c-${k}" type="range" min="${lo}" max="${hi}" step="${step}" aria-label="${title}"></label>`;
  const pct = (v) => f(100 * v, 1) + '%';
  const signed = (v, d = 2) => (abs(v) < 0.5 * 10 ** -d ? '' : v < 0 ? '−' : '+') + f(abs(v), d);
  const partners = (t) =>
    Object.fromEntries(Object.entries(C.partners).map(([k, name]) => [k, V.pairs(t)[name]]));
  function kidneyCases(t) {
    const values = {};
    for (const [name, author] of [
      ['jp', 'Sarashina'],
      ['ckd', 'Macha'],
    ])
      for (const [key, label] of [
        ['mild', t('경증', 'Mild')],
        ['moderate', t('중등도', 'Moderate')],
        ['severe', t('중증', 'Severe')],
      ])
        values[name + '_' + key] = author + ' · ' + label;
    return values;
  }
  function markup(t) {
    return `<div id="xp-circulation" hidden>
 <div class="xp-row" id="xp-c-bar">
   ${group('kind', { interactions: t('병용 연구', 'Pairs'), renal: t('신기능 저하', 'Renal groups') })}
   ${select('case', t('연구 조건', 'Study arm'))}
   <small id="xp-c-context"></small>
   <div class="xp-tools">${btn('course', t('예측 검증', 'Forecast audit'), 'aria-controls="xp-course"')}${btn('validate',t('검증실','Validation'),'aria-controls="xp-course"')}${btn('pet', 'PET', 'aria-controls="xp-pet"')}${V.link('CIRCULATION', t('연구 출처', 'Sources'))}${btn('csv', t('관측과 계산 CSV', 'Export CSV'))}</div>
 </div>
 ${btn('jump', '', 'aria-controls="xp-c-analysis"')}
 <div id="xp-c-layout">
 <section id="xp-c-body" class="xp-card">
  <div class="xp-row xp-header">
    ${group('layer', { body: t('전신', 'Body'), trunk: t('몸통', 'Torso'), abdomen: t('복부', 'Abdomen'), blood: t('혈액', 'Blood') })}
    <div class="xp-tools">
     ${btn('out', '−', `aria-label="${t('축소', 'Zoom out')}"`)}${btn('in', '+', `aria-label="${t('확대', 'Zoom in')}"`)}
     ${btn('home', S.WorldView.icon('undo', 15), `aria-label="${t('시점 복원', 'Reset view')}"`)}
    </div>
  </div>
  <div id="xp-c-mount"></div>
  <div class="xp-inset">
   <div class="xp-row" id="xp-c-scenebar">${group('scene', { fit: t('선택 모형', 'Selected'), baseline: t('원 모형', 'Original'), plain: t('단독', 'Alone') })}<div class="xp-scene-key" id="xp-c-key"></div></div>
   <div id="xp-c-site"></div>
   <div class="xp-row xp-c-player">
    ${btn('play', t('재생', 'Play'), 'class="xp-fill"')}<input id="xp-c-clock" type="range" min="0" step="0.1" max="2880" aria-label="${t('경과 시간(분)', 'Elapsed minutes')}">
    <strong id="xp-c-time"></strong>
   </div>
   <div class="xp-row xp-times" id="xp-c-times"></div>
   <div id="xp-c-tally"></div>
   <div id="xp-c-strip"></div>
   <details id="xp-c-flow"><summary>${t('혈류 따라가기 · 어디서 오고 어디로 갈까', 'Follow incoming and outgoing drug')}</summary>
    <div class="xp-row">${select('location', t('혈장 위치', 'Plasma space'))}${select('solute', t('성분', 'Analyte'), { parent: t('원약', 'Parent'), eg: t('대사체', 'Conjugate') })}</div>
    <div id="xp-c-balance"></div>
    <div id="xp-c-channels"></div>
    <div class="xp-row"><small id="xp-c-flux-unit"></small>${btn('flows-csv', t('이 시각 42개 경로 CSV', '42 transfers at cursor · CSV'))}</div>
    <p>${t('각 경로의 순간 이동 속도입니다. 같은 약물이 여러 번 순환하므로 이동량이 투입량보다 클 수 있습니다. 부위 이름을 누르면 옆 경로로 이동합니다.', 'These are instantaneous transfer rates. The same drug can circulate repeatedly, so throughput can exceed the input. Select a site to follow the route.')}</p>
   </details>
   <details id="xp-c-ledger"><summary>${t('몸 안에 남은 양과 배출 경로', 'Amounts in the body and excreted')}</summary>
    <div id="xp-c-amounts"></div>
    <p>${t('대사체는 원약의 질량으로 환산했습니다. 느리게 교환되는 조직은 여러 조직을 묶은 모형 값입니다. 장기별 농도는 직접 측정하지 않았습니다.', 'Conjugate is expressed as parent-equivalent mass. The slow pool groups multiple tissues. No site-specific concentrations were measured.')}</p>
   </details>
   <small id="xp-c-guide"></small>
  </div>
 </section>
 <div id="xp-c-analysis">
   <section class="xp-card xp-inset">
    <div class="xp-row"><h3 id="xp-c-title"></h3>${btn('back', t('↑ 3D 보기', '↑ 3D view'), 'aria-controls="xp-c-body"')}<span id="xp-c-badge"></span></div>
    <div class="xp-stats">${stat('actual', t('관측', 'Observed'), 'xp-gold')}${stat('sim', t('선택 모형', 'Selected'), 'xp-mint')}${stat('error', t('모형 − 관측', 'Model − data'))}</div>
    <div class="xp-row xp-c-plotnav">
     ${group('metric', { ratio: t('농도비', 'Ratio'), plasma: t('정맥 혈장', 'Venous'), sites: t('부위별', 'Sites'), loss: t('소변 배출', 'Urine') })}
     ${select('window', t('시간축', 'Time axis'), { early: t('초반 확대', 'Expand early'), all: t('전체 시간', 'Linear'), late: t('후기 확대', 'Late') })}
    </div>
    ${V.graph('c-plot', t('시간별 관측과 전신 모형', 'Observations and whole-body simulation'))}
    <div id="xp-c-legend"></div>
    <div class="xp-row xp-times">${btn('prev', t('‹ 이전 채혈', '‹ Previous'))}${btn('worst', t('최대 오차', 'Largest miss'))}${btn('next', t('다음 채혈 ›', 'Next ›'))}</div>
    <p id="xp-c-note"></p>
   </section>
   <section class="xp-card xp-inset" id="xp-c-editor">
    <div class="xp-row"><h3>${t('가정 바꾸기', 'Change assumptions')}</h3>${select('mode', t('간 전환 모형', 'Hepatic model'))}${btn('reset', t('실험 초기화', 'Reset'))}</div>
    <div id="xp-c-settings">
     ${slider('k', t('겉보기 억제 상수', 'Apparent inhibition constant'), 0.1, 12, 0.01)}
     ${slider('activity', t('간 전환 활성', 'Hepatic activity'), 0, 1, 0.01)}
     ${slider('speed', t('용출·흡수 속도', 'Dissolution & absorption'), 0.25, 4, 0.01)}
    </div>
    <div id="xp-c-rate"></div>
    <details id="xp-c-more"><summary>${t('흡수율·조직 저장·신장 배출', 'Entry, storage and kidney loss')}</summary>
     ${slider('entry', t('장 흡수 분율', 'Fraction absorbed'), 0.1, 0.95, 0.0001)}
     ${slider('storage', t('느린 조직의 저장 용량', 'Deep tissue capacity'), 0.25, 4, 0.01)}
     ${slider('renal', t('원약의 소변 배출 계수', 'Urinary parent rate'), 0.25, 3, 0.01)}
     <p>${t('용출과 흡수 속도는 함께 변합니다. 조직 저장 용량을 키우면 혈장으로 돌아오는 속도가 느려집니다. 배출 계수는 원약이 신장에서 소변으로 가는 경로만 바꿉니다.', 'Input speed scales both rates. Greater capacity slows the return to plasma. The urinary multiplier changes only parent transfer from kidney to urine.')}</p>
    </details>
    <small id="xp-c-caveat"></small>
   </section>
   <section class="xp-card xp-inset">
     <div class="xp-row"><h3 id="xp-c-head"></h3>${select('read', t('단독군 판독값', 'Control reading'), { original: t('원 대조군', 'Original control'), other: t('같은 군 다른 그림', 'Other figure'), mean: t('두 판독값 평균', 'Average reading') })}</div>
     <div id="xp-c-summary"></div>
     <div id="xp-c-endpoint"></div>
     <div id="xp-c-scores"></div>
     <div class="xp-links-row">${V.link('10.5281/zenodo.18480677', 'Alejandro et al. · CC BY-SA 4.0')}${btn('related', '')}</div>
     <small>${t('논문과 등록자료를 이미 검토한 집단 재분석입니다. 개인의 치료·투여량·병용 안전성을 예측하지 않습니다.', 'Retrospective group comparisons of known studies. Unsuitable for individual treatment, dose or interaction safety decisions.')}</small>
   </section>
 </div>
 </div></div>`;
  }

  function create(api, scene, initial) {
    const { q, t, on, click, press, text, group: buttons, signal, go, download } = api;
    const node = (k) => q('c-' + k),
      write = (k, v) => text('c-' + k, v),
      bind = (k, fn) => click('c-' + k, fn);
    const markupCache = new Map();
    function html(k, v) {
      if (markupCache.get(k) !== v) {
        node(k).innerHTML = v;
        markupCache.set(k, v);
      }
    }
    function options(k, labels, choice) {
      node(k).replaceChildren(...Object.entries(labels).map(([k, v]) => new Option(v, k)));
      node(k).value = choice;
    }
    const stage = q('stage'),
      holder = stage.parentElement,
      after = stage.nextElementSibling;
    const low = matchMedia('(prefers-reduced-motion: reduce)');
    const names = V.organs(t),
      pairs = partners(t),
      renal = kidneyCases(t);
    const modes = {
      released: t('공개 전신 모형', 'Released PBPK'),
      transient: t('시간별 간 억제', 'Transient inhibition'),
      fixed: t('활성 직접 설정', 'Set activity'),
      zero: t('간 경로 차단', 'No hepatic loss'),
      control: t('간 억제 없음', 'No inhibition'),
    };
    const selected = t('선택 모형', 'Selected'),
      original = t('원 모형', 'Original'),
      observed = t('관측', 'Observed'),
      alone = t('단독', 'Alone');
    const concentration = 'ng/mL',
      ratioTitle = t('병용 / 단독', 'Combined / alone'),
      plasma = t('정맥 혈장', 'Venous plasma');
    const fmt = (v, d = 2) => (v == null ? '—' : f(v, d));
    const ratio = (v) => (v == null ? '—' : fmt(v, 2) + '×');
    const pm = (v) => (v == null ? '—' : signed(v));
    const row = V.row;
    const ledgerNames = {
      oral: t('소화관·미흡수', 'Oral and intestinal'),
      plasma: t('순환 중인 원약', 'Circulating parent'),
      lung: t('폐 조직', 'Lung tissue'),
      other: t('그 외 빠른 조직', 'Other fast tissue'),
      deep: t('느린 조직', 'Slow tissue'),
      conjugate: t('체내 대사체', 'Conjugate in body'),
      urine: t('소변 속 원약', 'Urinary parent'),
      urineEG: t('소변 속 대사체', 'Urinary conjugate'),
      feces: t('대변 배출', 'Fecal'),
    };
    const colors = [
      '#a7b7cd',
      '#62efdf',
      '#83bdf1',
      '#7198ec',
      '#b89afd',
      '#e690ca',
      '#ffbe70',
      '#db885e',
      '#9a756b',
    ];
    let active = false,
      visible = true,
      layer = 'trunk',
      focus = 'liver',
      arm = 'fit',
      hour = 1,
      metric = 'ratio',
      reference = 'original',
      windowMode = 'early';
    let moving = false,
      stamp = 0,
      elapsed = 0,
      frame = 0,
      pending = 0,
      study,
      trial,
      settings = {},
      mode,
      times;
    const selectedPath = () => (arm === 'fit' ? trial.fit : study[arm]);
    const focusSite = () => (layer === 'blood' ? 'vein' : focus);
    const chartSites = () => {
      const k = focusSite();
      return [k, ...['portal', 'liver', 'kidney', 'vein'].filter((s) => s !== k)];
    };
    const chart = G.graph(node('plot'), signal, (i) => seek(times[i]));
    function graph() {
      const { arm: a, baseline: base, plain, horizon, cut, paired, ceiling } = study;
      const { fit, points } = trial;
      const late = windowMode === 'late';
      const first = late ? cut : 0;
      const early = windowMode === 'early';
      const steps = [];
      for (let m = first * 60; m <= horizon * 60; m += m < 180 ? 1 : m < 720 ? 3 : 10) steps.push(m / 60);
      times = [...new Set([horizon, ...steps, ...study.times.filter((h) => h >= first)])].sort(
        (a, b) => a - b,
      );
      const marks = [],
        lines = [];
      const line = (label, c, fn, dash = false) => lines.push({ label, c, y: times.map(fn), dash });
      const mark = (fn, color = 1) =>
        points.filter((o) => o.h >= first).forEach((o) => marks.push({ t: o.h, y: fn(o), color }));
      const legend = [];
      let unit = concentration,
        ref = null,
        join = false;
      if (metric === 'ratio') {
        unit = ratioTitle;
        line(selected, 0, (h) => study.pairVal(fit, h));
        if (fit !== base) line(original, 2, (h) => study.pairVal(base, h), true);
        if (ceiling && fit !== ceiling)
          line(t('간 경로만 차단', 'Hepatic loss off'), 3, (h) => study.pairVal(ceiling, h), true);
        mark((o) => o.value);
        ref = 1;
        join = true;
      } else if (metric === 'plasma') {
        line(selected, 0, fit.plasma);
        if (fit !== base) line(original, 2, base.plasma, true);
        if (paired) {
          line(alone, 3, plain.plasma, true);
          mark((o) => o.x, 4);
          legend.push([4, t('단독 관측', 'Alone data')]);
        }
        mark((o) => o.y);
        join = true;
      } else if (metric === 'loss') {
        unit = t('투입량 중 미변화체 %', 'Parent, % of input');
        const loss = (m) => (h) => (100 * m.vector(h)[C.idx.urine]) / a.mg;
        line(selected, 0, loss(fit));
        if (fit !== base) line(original, 2, loss(base), true);
        if (paired) line(alone, 3, loss(plain), true);
        else {
          marks.push({ t: 96, y: a.recovery, color: 1 });
          join = true;
        }
      } else {
        const source = selectedPath();
        chartSites().forEach((k, i) =>
          line(names[k], [0, 3, 2, 4, 1][i], (h) => (source.vector(h)[C.idx[k]] * 1000) / a.volumes[k]),
        );
      }
      if (join)
        legend.unshift([1, paired && metric === 'plasma' ? t('병용 관측', 'Combined data') : observed]);
      const ticks = [cut, ...study.late, ...(horizon === 96 && !study.late.includes(96) ? [96] : [])];
      const axis = late ? { unit: 'h', suffix: 'h', ticks, small: ticks } : null;
      chart.set(
        {
          hours: times,
          lines,
          marks,
          residuals: (join && !paired) || metric === 'ratio',
          early,
          ref,
          axis,
          snap: true,
        },
        G.closest(times, hour),
      );
      const timeLabel = early ? 'ln(1+h)' : 'h';
      html(
        'legend',
        V.legend([...legend, ...lines.map((l) => [l.c, l.label])]) + `<small>${unit} · ${timeLabel}</small>`,
      );
    }
    function stageKey() {
      const blood = layer === 'blood';
      text('stamp', blood ? 'Ø 21 µm' : 'BodyParts3D');
      const free = pct(study.arm.unbound);
      write(
        'guide',
        blood
          ? t(
              `정맥 혈장 원약의 비결합률을 ${free}로 가정합니다. 입자 수와 움직임은 개념도입니다.`,
              `Assumed unbound fraction in venous plasma is ${free}. Particle count and motion are illustrative.`,
            )
          : t(
              `색과 표지는 부위별 혈장 추정치입니다. 비결합률 ${free} 가정. 드래그로 회전하고 표지를 선택하세요.`,
              `Labels estimate local plasma levels, assuming ${free} unbound. Drag to rotate and select a label.`,
            ),
      );
      html(
        'key',
        blood
          ? V.legend([
              [0, t('비결합', 'Free')],
              [1, t('단백질 결합', 'Bound')],
            ]) + `<span>${t('크기·속도 예시', 'Illustrative scale')}</span>`
          : `<span class="xp-range">0 <i></i> ≥200</span><span>ng/mL · log</span>`,
      );
    }
    const spaces = {
      vein: names.vein,
      lung: t('폐 순환', 'Pulmonary'),
      artery: names.artery,
      gut: names.gut,
      portal: names.portal,
      liver: names.liver,
      hepatic: t('간정맥', 'Hepatic vein'),
      kidney: names.kidney,
      rest: t('나머지 순환', 'Remainder'),
    };
    const outside = {
      lungTissue: ledgerNames.lung,
      other: ledgerNames.other,
      deep: ledgerNames.deep,
      urine: ledgerNames.urine,
      urineEG: ledgerNames.urineEG,
      lumen: t('소장 내강', 'Intestinal lumen'),
    };
    options('location', { follow: t('3D 표지 연동', 'Follow 3D selection'), ...spaces }, 'follow');
    function flowReadout(m, focusKey) {
      const selectedSpace = node('location').value;
      const site = selectedSpace === 'follow' ? focusKey : selectedSpace;
      const conjugate = node('solute').value === 'eg';
      const f0 = m.exchange(hour, site, conjugate);
      const el = (key, value) => `<div><span>${key}</span><b>${value}</b></div>`;
      const quantity = (x) => (abs(x) > 0 && abs(x) < 0.001 ? x.toExponential(1) : num(x));
      const unit = conjugate ? t('mg 환산', 'mg equiv.') : 'mg';
      const head = spaces[site] + ' · ' + (conjugate ? t('ng/mL 환산', 'ng/mL equiv.') : 'ng/mL');
      html(
        'balance',
        el(head, quantity(f0.concentration)) +
          el(t('혈장 내 양', 'In plasma') + ' · ' + unit, quantity(f0.mg)) +
          el(t('순변화', 'Net change') + ' · ' + unit + '/h', (f0.net > 0 ? '+' : '') + quantity(f0.net)),
      );
      const arrow = (s, from) => {
        const who = s.replace(/EG$/, '');
        const converted = who === site;
        const label = converted
          ? from
            ? t('원약 전환', 'From parent')
            : t('대사체 전환', 'To conjugate')
          : spaces[who] || outside[s];
        return !converted && Object.hasOwn(spaces, who)
          ? `<button type="button" data-xp-c-space="${who}">${label}</button>`
          : `<span>${label}</span>`;
      };
      const routes = (path, title, from) =>
        `<div><strong>${title}</strong>${path.map((o) => `<div>${arrow(o.space, from)}<b id="xp-c-path-${from ? 'in' : 'out'}-${o.space}"></b></div>`).join('')}</div>`;
      html(
        'channels',
        routes(f0.incoming, t('유입 →', 'In →'), true) + routes(f0.outgoing, t('→ 유출', '→ Out'), false),
      );
      for (const [k, path] of [
        ['in', f0.incoming],
        ['out', f0.outgoing],
      ])
        for (const o of path)
          write('path-' + k + '-' + o.space, o.rate >= 1 ? f(o.rate, 2) : quantity(o.rate));
      write(
        'flux-unit',
        node('time').textContent +
          ' · ' +
          (arm === 'fit' ? selected : arm === 'plain' ? alone : original) +
          ' · ' +
          t(
            `경로별 ${unit}/h · 혈장 공간 ${num(1000 * f0.volume)} mL`,
            `All rates in ${unit}/h · plasma space ${num(1000 * f0.volume)} mL`,
          ),
      );
    }
    function sceneReadout() {
      const m = selectedPath(),
        v = m.at(hour),
        site = focusSite();
      const sites = v.sites,
        c = sites[site],
        u = m.arm.unbound,
        b = sites.vein;
      const field = (key, x) => `<div><span>${key}</span><b>${x}</b></div>`;
      html(
        'site',
        field(names[site] + ' · ' + concentration, num(c)) +
          field(t('비결합', 'Unbound'), num(c * u)) +
          field(t('단백질 결합', 'Bound'), num(c * (1 - u))) +
          field(
            t('대사체 환산', 'Conjugate equiv.'),
            num((1000 * m.vector(hour)[C.idx[site + 'EG']]) / m.arm.volumes[site]),
          ),
      );
      const a = v.amounts,
        retained = a.plasma + a.lung + a.other + a.deep;
      html(
        'tally',
        field(t('체내 원약', 'Body parent'), num(retained) + ' mg') +
          field(t('느린 조직', 'Slow tissue'), num(a.deep) + ' mg') +
          field(t('소변 원약', 'Urinary parent'), num(a.urine) + ' mg'),
      );
      html(
        'strip',
        Object.entries(a)
          .map(
            ([k, x], i) =>
              `<i style="width:${(x / m.arm.mg) * 100}%;background:${colors[i]}" title="${ledgerNames[k]} · ${num(x)} mg"></i>`,
          )
          .join(''),
      );
      if (node('flow').open) flowReadout(m, site);
      if (node('ledger').open)
        html(
          'amounts',
          [
            ...Object.entries(a).map(([k, x], i) =>
              row(`<i style="background:${colors[i]}"></i>${ledgerNames[k]}`, num(x) + ' mg'),
            ),
            row(
              t('총량', 'Total'),
              f(
                Object.values(a).reduce((x, y) => x + y),
                4,
              ) + ' mg',
              'xp-mint',
            ),
            row(t('장 → 혈장', 'Gut → plasma'), num(v.rate.entry) + ' mg/h'),
            row(t('간 전환', 'Hepatic conversion'), num(v.rate.liver) + ' mg/h'),
            row(t('신장 전환', 'Renal conversion'), num(v.rate.kidney) + ' mg/h'),
            row(t('신장 → 소변', 'Kidney → urine'), num(v.rate.urine) + ' mg/h'),
            row(
              t('느린 조직 유입 / 유출', 'Slow pool in / out'),
              num(v.rate.deposit) + ' / ' + num(v.rate.release) + ' mg/h',
            ),
          ].join(''),
        );
      if (visible)
        scene.set({
          model: m,
          row: { minute: hour * 60, sites },
          focus,
          filter: 'all',
          sample: { plasma: b, free: b * u, bound: b * (1 - u) },
          seconds: low.matches ? 0 : elapsed,
          moving: moving && !low.matches,
        });
    }

    function scores() {
      const { paired, cut, arm: a, late, plain, key, baseline } = study,
        { registry: r, recovery: u, stats, fit } = trial;
      const unit = paired ? '×' : concentration;
      write('head', t(`${cut}시간 이후의 오차`, `Errors after ${cut} h`));
      const graphTitle = paired
        ? t('모형별 농도비 오차', 'Ratio errors')
        : t('모형별 혈장 오차', 'Plasma errors');
      const table = (head, body) =>
        `<table><thead><tr>${head.map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      const keyBtn = (h) => `<button type="button" data-xp-c-h="${h}">${h} h</button>`;
      html(
        'summary',
        table(
          [paired ? t('농도비', 'Ratio') : concentration, observed, original, selected, t('오차', 'Error')],
          trial.later.map((o) => [keyBtn(o.h), fmt(o.value), fmt(o.ref), fmt(o.current), pm(o.delta)]),
        ),
      );
      const labels = {
        current: selected,
        ref: original,
        anchor: t(`${cut} h 비례 보정`, `Scaled at ${cut} h`),
        carry: t(`${cut} h 유지`, `Hold ${cut} h`),
        regional: t('HWM · 채혈 전', 'HWM · prior'),
        joint: t('HWM · 채혈 반영', 'HWM · with draws'),
      };
      const methods = Object.entries(stats);
      const rows = methods.map(([k, v]) => [labels[k], f(v.later.mae, 3), f(v.later.factor, 3) + '×']);
      const onDraws = paired
        ? t(
            `HWM은 두 군의 1·2·6·12·${cut}시간 채혈값을 사용합니다.`,
            `HWM uses 1, 2, 6, 12 and ${cut} h means from both arms.`,
          )
        : t(
            'HWM 채혈 반영은 1·2·6·12·24시간을 사용합니다.',
            'Conditional HWM uses 1, 2, 6, 12 and 24 h data.',
          );
      html(
        'scores',
        table(
          [graphTitle, 'MAE · ' + (paired ? t('비율', 'ratio') : unit), t('배수 오차', 'Error factor')],
          rows,
        ) +
          `<p>${t(`${cut}시간까지 ${trial.day.length}회 관측의 배수 오차는 원 모형 ${f(stats.ref.day.factor, 3)}배, 선택 모형 ${f(stats.current.day.factor, 3)}배입니다.`, `Across ${trial.day.length} draws through ${cut} h, the error factor is ${f(stats.ref.day.factor, 3)}× for the original and ${f(stats.current.day.factor, 3)}× for the selected model.`)}</p>
           <small>${t('MAE는 평균 절대 오차입니다. 배수 오차는 절대 로그비의 평균을 지수로 환산하며 1에 가까울수록 좋습니다.', 'MAE is mean absolute error. The factor is exp(mean absolute log error), best at 1.')} ${onDraws} ${t('비례 보정은 해당 시각의 관측값에 맞춰 이후 곡선의 높이만 바꿉니다. 3D와 잔량에는 적용하지 않습니다.', 'Scaling matches the last input and rescales the later curve. This leaves the 3D view and amounts unchanged.')}</small>`,
      );
      if (r) {
        const plot = (k, name, v) => {
          const [y, lo, hi] = r.measured[k];
          const bound = max(2, hi, v) * 1.07,
            loc = (d) => f((100 * d) / bound, 4) + '%';
          return `<div class="xp-c-interval"><div class="xp-row"><strong>${name}</strong><span class="xp-gold">${f(y, 3)}×</span><span class="xp-mint">${f(v, 3)}×</span></div>
       <div aria-hidden="true"><i style="left:${loc(lo)};width:${loc(hi - lo)}"></i><b style="left:${loc(y)}"></b><u style="left:${loc(v)}"></u></div>
       <small>90% CI · ${f(lo, 3)}–${f(hi, 3)}×</small></div>`;
        };
        const cap = study.ceiling.samplePeak / plain.samplePeak;
        const originalPeak = baseline.samplePeak / plain.samplePeak;
        const originalArea = baseline.auc / plain.auc;
        const impact = (value, reference, target) => {
          const d = abs(value - target) - abs(reference - target);
          return abs(d) < 0.0005
            ? t('유지', 'unchanged')
            : d > 0
              ? t('증가', 'larger')
              : t('감소', 'smaller');
        };
        const peakChange = impact(r.peak, originalPeak, r.measured.peak[0]);
        const areaChange = impact(r.auc, originalArea, r.measured.auc[0]);
        html(
          'endpoint',
          `<h4>${t('등록 결과와 모형 비교', 'Registry versus model')}</h4>
     ${V.legend([
       [1, t('임상시험과 90% 신뢰구간', 'Trial and 90% CI')],
       [0, selected],
     ])}
     ${plot('peak', t('채혈 최고 농도비', 'Sampled peak ratio'), r.peak)}
     ${plot('auc', t('누적 노출량 비', 'AUC ratio'), r.auc)}
     <p>${t(`원 모형은 최고 농도비 ${f(originalPeak, 3)}배, 누적 노출량 비 ${f(originalArea, 3)}배입니다. 선택 모형의 절대 오차는 각각 ${peakChange}, ${areaChange}했습니다.`, `Original ratios were ${f(originalPeak, 3)} for peak and ${f(originalArea, 3)} for area. With the selected model, peak error is ${peakChange} and area error is ${areaChange}.`)}</p>
     <p>${t(`다른 조건을 고정하고 간에서의 전환만 없애도 최고 농도비는 ${f(cap, 3)}배입니다. 연구의 최고 농도 시점은 단독 1.5 h, 병용 1 h입니다. 계산한 시점은 ${plain.sampleTime} h, ${fit.sampleTime} h입니다.`, `Turning off hepatic loss alone in the original model gives a peak ratio of ${f(cap, 3)}. Reported peak times were 1.5 h alone and 1 h together. Calculated times are ${plain.sampleTime} and ${fit.sampleTime} h.`)}</p>
     <small>${t('시험은 기하평균비와 무한 시간까지의 면적을 보고했습니다. 모형은 한 경로의 채혈 최고치와 240시간 면적을 비교합니다.', 'Trial ratios are geometric means with AUC to infinity. Model ratios use a single path, sampled maximum and area to 240 h.')}</small>`,
        );
      } else if (u) {
        const current = u.current,
          err = current - u.observed;
        html(
          'endpoint',
          `<h4>${t('96시간까지 소변으로 나온 원약', 'Unchanged parent in urine by 96 h')}</h4>${row(t('관측 · 연구 투입량 대비', 'Observed, % of event'), f(u.observed, 2) + '%', 'xp-gold')}
     ${row(selected, f(current, 2) + '%  (' + signed(err) + ' pp)', 'xp-mint')}
     ${row(original, f(u.ref, 2) + '%')}${row(labels.regional, f(u.regional, 2) + '%')}${row(labels.joint, f(u.joint, 2) + '%')}
     <small>${t(`혈장 ${a.n}명 · 소변 ${a.nu}명. pp는 퍼센트포인트입니다. 혈장 오차가 작아도 배출률이 일치하지 않을 수 있습니다.`, `Plasma n=${a.n}, urine n=${a.nu}. pp means percentage points. Low plasma error can coexist with poor recovery estimates.`)}</small>`,
        );
      } else
        html(
          'endpoint',
          `<p>${t(`원 모형은 간 전환 계수를 ${pct(baseline.arm.activity)}, 신장 OAT3 계수를 ${pct(baseline.arm.oat3)}로 가정합니다. 병용약의 시간별 혈중 농도는 측정값으로 입력하지 않습니다.`, `The released scenario sets hepatic activity to ${pct(baseline.arm.activity)} and kidney OAT3 to ${pct(baseline.arm.oat3)}. No measured time course of the partner is supplied.`)}</p>`,
        );
      node('read').hidden = !['rif', 'prob'].includes(key);
    }
    function onClock() {
      if (!active || !trial) return;
      const { fit, draw } = trial,
        { paired, arm: a, baseline, key, cut, plain } = study;
      const o = draw(hour);
      const minute = hour * 60,
        mins = Number((minute % 60).toFixed(1));
      const label = o
        ? o.h + ' h'
        : mins >= 60
          ? Math.floor(minute / 60) + 1 + ' h'
          : `${Math.floor(minute / 60)} h ${mins} min`;
      node('clock').value = minute;
      node('clock').setAttribute('aria-valuetext', label);
      write('time', label);
      const rp = metric === 'ratio',
        sl = metric === 'loss',
        sites = metric === 'sites',
        m = sites ? selectedPath() : fit;
      const v = m.at(hour),
        y = sites ? null : rp ? o?.value : sl ? (hour === 96 ? a.recovery : null) : o?.y;
      const [mid, left, right] = chartSites();
      const estimate = rp ? study.pairVal(fit, hour) : sl ? v.percent : sites ? v.sites[mid] : v.plasma;
      const unit = rp ? '×' : sl ? '%' : concentration;
      const diff = estimate == null || y == null ? null : estimate - y;
      const main = rp
        ? ratioTitle
        : sl
          ? t('소변 원약 / 투입량', 'Urinary parent / event')
          : sites
            ? names[mid] + ' · ' + (arm === 'fit' ? selected : arm === 'plain' ? alone : original)
            : plasma;
      write('title', label + ' · ' + main);
      write(
        'badge',
        sites
          ? t('전신 모형', 'PBPK')
          : y == null
            ? t('관측 없음', 'No sample')
            : hour > cut
              ? t('후기 관측', 'Late draw')
              : t('연구 관측', 'Study data'),
      );
      write('actual-tag', sites ? names[left] : observed);
      write('sim-tag', sites ? names[mid] : selected);
      write('error-tag', sites ? names[right] : t('모형 − 관측', 'Model − data'));
      write('actual', fmt(sites ? v.sites[left] : y));
      write('sim', fmt(estimate));
      write('error', sites ? fmt(v.sites[right]) : pm(diff));
      write('actual-unit', unit);
      write('sim-unit', unit);
      write('error-unit', rp ? t('비율 차이', 'Difference') : sl ? 'pp' : concentration);
      write('jump', `${label} · ${main} ${fmt(estimate)} ${unit} ↓`);
      node('prev').disabled = hour <= (windowMode === 'late' ? cut : study.times[0]);
      node('next').disabled = hour >= study.times.at(-1);
      node('worst').hidden = sites || (sl && paired);
      write(
        'worst',
        sl
          ? t('배출 관측 96 h', 'Recovery 96 h')
          : windowMode === 'late'
            ? t('후기 최대 오차', 'Largest late miss')
            : t('최대 오차', 'Largest miss'),
      );
      chart.cursor(G.closest(times, hour));
      const at = fit.at(hour),
        display =
          key === 'rif' && at.probe !== null
            ? row(t('별도 연구 리팜피신', 'External rifampicin'), num(at.probe) + ' µM')
            : '';
      html(
        'rate',
        display +
          row(t('간 전환 활성', 'Hepatic activity'), f(100 * at.activity, 2) + '%', 'xp-mint') +
          row(t('간 전환 속도', 'Liver conversion'), num(at.rate.liver) + ' mg/h'),
      );
      let note;
      if (sites)
        note = t(
          '3D에서 선택한 조건의 부위별 혈장 추정값입니다. 조직 농도는 측정하지 않았습니다.',
          'Site-specific plasma estimates for the selected 3D arm. Tissue concentrations were not measured.',
        );
      else if (sl)
        note = paired
          ? t(
              '시간별 배출량은 모의 값입니다. 병용군의 배출 오차는 여기서 평가하지 않습니다.',
              'Urinary amounts are simulated. Paired recovery is not scored here.',
            )
          : t(
              '소변의 원약 누적량은 96시간에 비교합니다. 소변 속 농도와 요당은 다른 양입니다.',
              'We compare cumulative unchanged drug at 96 h. Urine concentration and urinary glucose have different units.',
            );
      else if (!o)
        note = t(
          '이 시각에는 채혈값이 없습니다. 그래프의 관측점을 누르거나 이전·다음 채혈을 선택하세요.',
          'No blood draw here. Select a marker or move to the previous or next draw.',
        );
      else if (rp) {
        const detail = t(
          `관측은 병용 ${fmt(o.y)} / 단독 ${fmt(o.x)} ng/mL입니다. 계산은 ${fmt(o.plasma)} / ${fmt(o.control)}입니다.`,
          `Observed ${fmt(o.y)} combined / ${fmt(o.x)} alone in ng/mL. Calculated ${fmt(o.plasma)} / ${fmt(o.control)}.`,
        );
        note =
          detail +
          ' ' +
          (o.ceiling && o.value > o.ceiling
            ? t(
                `원 모형에서 간 전환만 없앤 상한 ${ratio(o.ceiling)}보다 관측비가 큽니다.`,
                `The observed ratio exceeds ${ratio(o.ceiling)}, the original hepatic-only ceiling.`,
              )
            : hour >= 24
              ? t(
                  '낮은 농도에서는 작은 판독 차이로 농도비가 달라집니다.',
                  'Small reading differences can change ratios at low concentrations.',
                )
              : t(
                  '같은 시각의 집단 평균을 나눈 값입니다.',
                  'Ratios use the two group means at the same hour.',
                ));
      } else if (paired)
        note = t(
          `단독군은 관측 ${fmt(o.x)}, 계산 ${fmt(plain.plasma(hour))} ng/mL입니다. 위의 오차는 병용군 기준입니다.`,
          `Alone, observed ${fmt(o.x)} and calculated ${fmt(plain.plasma(hour))} ng/mL. The error above is for combined treatment.`,
        );
      else if (hour > cut)
        note = t(
          `${cut} h 관측에 맞춰 높이만 고치면 ${fmt(o.anchor)} ng/mL, 초기 채혈을 반영한 HWM은 ${fmt(o.joint)} ng/mL입니다.`,
          `Scaling to the ${cut} h value gives ${fmt(o.anchor)} ng/mL. HWM with early draws gives ${fmt(o.joint)} ng/mL.`,
        );
      else
        note = t(
          `공개 전신 모형은 이 시각 ${fmt(baseline.plasma(hour))} ng/mL입니다. 아래 슬라이더로 흡수와 배출의 영향을 확인하세요.`,
          `The original model gives ${fmt(baseline.plasma(hour))} ng/mL. Explore the effects of absorption and elimination below.`,
        );
      if (key === 'rif' && hour >= 24 && (rp || metric === 'plasma')) {
        const combo = f(at.amounts.deep, 3),
          control = f(plain.at(hour).amounts.deep, 3);
        note +=
          ' ' +
          t(
            `느린 조직에 남은 원약은 병용 ${combo} mg, 단독 ${control} mg으로 추정됩니다.`,
            `Estimated slow pool holds ${combo} mg together and ${control} mg alone.`,
          );
      }
      write('note', note);
      sceneReadout();
    }

    const sliders = ['speed', 'k', 'activity', 'entry', 'storage', 'renal'];
    function labels() {
      const v = { ...study.baseline.defaults, ...settings };
      for (const k of sliders) {
        node(k).value = v[k];
        const label =
          k === 'activity'
            ? pct(v[k])
            : k === 'entry'
              ? f(v[k] * 100, 2) + '%'
              : k === 'k'
                ? f(v[k], 2) + ' µM'
                : fmt(v[k]) + '×';
        write(k + '-val', label);
        node(k).setAttribute('aria-valuetext', label);
      }
      node('k-box').hidden = mode !== 'transient';
      node('activity-box').hidden = mode !== 'fixed';
      node('mode').value = mode;
      node('read').value = reference;
      const base = t(
        '연구의 투입량은 고정됩니다. 설정을 바꾸면 선택 모형을 다시 계산합니다.',
        'The historical input is fixed. Changes recompute the selected model.',
      );
      write(
        'caveat',
        mode === 'transient'
          ? t(
              '단회 병용 가설입니다. 다른 연구에서 측정한 리팜피신 농도로 간 전환 활성을 계산합니다. 반복 투여에는 적용할 수 없습니다.',
              'Single-event hypothesis. A separate study supplies the rifampicin time course. This cannot model repeated dosing.',
            )
          : base,
      );
    }
    function refresh() {
      pending = 0;
      if (!active) return;
      const p = { ...settings };
      if (mode !== 'released') p.mode = mode;
      trial = study.compare(p, reference);
      graph();
      scores();
      onClock();
      node('editor').removeAttribute('aria-busy');
    }
    function change(immediate = false) {
      stop();
      labels();
      clearTimeout(pending);
      if (immediate) refresh();
      else {
        node('editor').setAttribute('aria-busy', 'true');
        pending = setTimeout(refresh, 115);
      }
    }
    function choose(k) {
      stop();
      clearTimeout(pending);
      study = C.study(k);
      const { arm: a, paired, cut, horizon } = study;
      reference = 'original';
      settings = {};
      mode = k === 'rif' ? 'transient' : 'released';
      const choices = paired ? pairs : renal;
      options('case', choices, k);
      options(
        'mode',
        Object.fromEntries(
          Object.entries(modes).filter(([val]) => k === 'rif' || ['released', 'fixed'].includes(val)),
        ),
        mode,
      );
      const details = paired ? t('단독 · 병용', 'Alone & combined') : `eGFR ${f(a.egfr, 1)} mL/min/1.73 m²`;
      write(
        'context',
        `${t('엠파글리플로진', 'Empagliflozin')} ${a.mg} mg · ${a.meal === 'fed' ? t('식후', 'Fed') : t('공복', 'Fasted')} · ${details}`,
      );
      write(
        'related',
        paired
          ? t('채혈값으로 보정하기', 'Compare with early draws')
          : t('소변 채취 실험', 'Urine collection'),
      );
      arm = 'fit';
      press('c-scene', arm);
      for (const type of ['scene', 'metric'])
        node(type === 'scene' ? 'scenebar' : 'analysis').querySelector(
          type === 'scene' ? '[data-xp-c-scene="plain"]' : '[data-xp-c-metric="ratio"]',
        ).hidden = !paired;
      press('c-kind', paired ? 'interactions' : 'renal');
      metric = paired ? 'ratio' : 'plasma';
      hour = k === 'rif' ? 1 : 36;
      windowMode = paired ? 'early' : 'late';
      stageKey();
      press('c-metric', metric);
      node('window').value = windowMode;
      node('clock').max = horizon * 60;
      node('clock').min = 0;
      const jumps = [...new Set([0, 1, 6, cut, 36, horizon])];
      html('times', jumps.map((h) => `<button type="button" data-xp-c-h="${h}">${h} h</button>`).join(''));
      change(true);
    }
    function setLayer(k) {
      layer = k;
      press('c-layer', layer);
      scene.switchMode(k);
      stageKey();
      if (metric === 'sites') graph();
      onClock();
    }
    function seek(h) {
      stop();
      hour = max(0, min(study.horizon, h));
      if (windowMode === 'late' && hour < study.cut) {
        windowMode = 'all';
        node('window').value = windowMode;
        graph();
      }
      onClock();
    }
    function stop() {
      cancelAnimationFrame(frame);
      moving = false;
      stamp = 0;
      write('play', t('재생', 'Play'));
    }
    function tick(now) {
      if (!active || !moving || document.hidden) {
        stop();
        return;
      }
      const dt = stamp ? min(0.2, (now - stamp) / 1000) : 0;
      elapsed += dt;
      stamp = now;
      hour = min(study.horizon, hour + dt * (hour < 3 ? 0.36 : hour < 12 ? 1.5 : hour < 24 ? 2.5 : 5));
      if (hour >= study.horizon) stop();
      onClock();
      if (moving) frame = requestAnimationFrame(tick);
    }
    buttons('c-layer', setLayer);
    buttons('c-kind', (k) => choose(k === 'renal' ? 'jp_severe' : 'rif'));
    buttons('c-scene', (k) => {
      arm = k;
      press('c-scene', k);
      if (metric === 'sites') graph();
      onClock();
    });
    buttons('c-metric', (k) => {
      metric = k;
      press('c-metric', k);
      graph();
      onClock();
    });
    on(node('case'), 'change', () => choose(node('case').value));
    on(node('mode'), 'change', () => {
      mode = node('mode').value;
      delete settings.k;
      delete settings.activity;
      change(true);
    });
    on(node('window'), 'change', () => {
      windowMode = node('window').value;
      if (windowMode === 'late') hour = max(study.cut, hour);
      stop();
      graph();
      onClock();
    });
    on(node('read'), 'change', () => {
      reference = node('read').value;
      change(true);
    });
    for (const k of sliders) {
      on(node(k), 'input', () => {
        settings[k] = node(k).valueAsNumber;
        change();
      });
      on(node(k), 'change', () => {
        if (pending) change(true);
      });
    }
    bind('reset', () => {
      settings = {};
      reference = 'original';
      mode = study.key === 'rif' ? 'transient' : 'released';
      change(true);
    });
    bind('in', () => scene.zoom(1.19));
    bind('out', () => scene.zoom(1 / 1.19));
    bind('home', scene.reset);
    bind('next', () => seek(study.times.find((h) => h > hour + 1e-7) ?? study.times.at(-1)));
    bind('prev', () => seek(study.times.findLast((h) => h < hour - 1e-7) ?? study.times[0]));
    bind('worst', () => {
      if (metric === 'loss') return seek(96);
      const candidates = windowMode === 'late' ? trial.later : trial.points;
      const error = (o) => abs(metric === 'ratio' ? o.delta : o.plasma - o.y);
      seek(candidates.reduce((a, b) => (error(b) > error(a) ? b : a)).h);
    });
    bind('play', () => {
      if (moving) {
        stop();
        onClock();
        return;
      }
      if (pending) change(true);
      if (hour >= study.horizon) hour = windowMode === 'late' ? study.cut : 0;
      write('play', t('정지', 'Pause'));
      moving = true;
      frame = requestAnimationFrame(tick);
    });
    on(node('clock'), 'input', () => seek(node('clock').valueAsNumber / 60));
    on(node('clock'), 'pointerup', () => {
      const hit = study.times.find((t) => abs(hour - t) * 60 < 1);
      if (hit) seek(hit);
    });
    on(node('flow'), 'toggle', onClock);
    for (const k of ['location', 'solute']) on(node(k), 'change', onClock);
    on(node('channels'), 'click', (e) => {
      const s = e.target.closest('[data-xp-c-space]')?.dataset.xpCSpace;
      if (!s) return;
      node('location').value = s;
      onClock();
      node('location').focus({ preventScroll: true });
    });
    on(node('ledger'), 'toggle', onClock);
    on(q('circulation'), 'click', (e) => {
      const target = e.target.closest('[data-xp-c-h]');
      if (target) seek(+target.dataset.xpCH);
    });
    for (const [k, aim, loc] of [
      ['jump', 'plot', 'analysis'],
      ['back', 'case', 'bar'],
    ])
      bind(k, () => {
        node(aim).focus({ preventScroll: true });
        node(loc).scrollIntoView({ block: 'start' });
      });
    bind('course', () => go('course'));
    bind('validate', () => go('course','chen'));
    bind('pet', () => go('pet'));
    bind('related', () => go(study.paired ? 'paired' : 'routes', C.partners[study.key] ?? study.key));
    bind('flows-csv', () => {
      stop();
      if (pending) change(true);
      const path = selectedPath();
      download(C.fluxCsv(path, hour), `hwm-flows-${path.key}-${path.p.mode}-${f(hour, 3)}h.csv`);
    });
    bind('csv', () => {
      if (pending) change(true);
      download(C.csv(study, trial), `hwm-circulation-${study.key}-${mode}.csv`);
    });
    on(low, 'change', stop);
    on(document, 'visibilitychange', () => {
      if (document.hidden) stop();
      else onClock();
    });
    return {
      set(show, caseId) {
        if (!show) {
          if (!active) return;
          active = false;
          stop();
          clearTimeout(pending);
          pending = 0;
          scene.set({}, false);
          holder.insertBefore(stage, after);
          return;
        }
        if (active && !caseId) return;
        active = true;
        visible = true;
        node('mount').append(stage);
        if (!study || (caseId && caseId !== study.key)) choose(caseId || initial.circulation || 'rif');
        else change(true);
        setLayer(layer);
      },
      visible(x) {
        visible = x;
        if (!active) return;
        if (x) onClock();
        else scene.set({}, false);
      },
      focus(k) {
        if (!['liver', 'kidney', 'gut', 'portal', 'vein', 'artery'].includes(k)) return;
        focus = k;
        node('location').value = 'follow';
        if (metric === 'sites') graph();
        onClock();
      },
      dispose() {
        active = false;
        stop();
        clearTimeout(pending);
        chart.dispose();
      },
    };
  }
  S.ExposureCirculationUI = Object.freeze({ markup, create });
})(globalThis.HWMStudio);

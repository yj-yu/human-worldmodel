/* Personal comparisons only. The only mutable inputs are the editor's
 * numeric controls. The survey is never shipped to the browser. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    X = S.TrialVariation,
    C = S.TrialCharts;
  const { num, signed } = C;
  const held = S.TrialData.fasting;
  const k = (s) => 'vp-' + s;
  const btn = (i, title, attrs) => V.btn(k(i), title, attrs);
  const slider = (id, name, min, max, step) =>
    `<label class="vp-adjust"><span>${name}</span><input type="range" id="xp-vp-${id}" min="${min}" max="${max}" step="${step}"><output for="xp-vp-${id}" id="xp-vp-${id}-value"></output></label>`;
  const names = (t) => ({
    deltaA1c: t('Δ HbA1c', 'Δ HbA1c'),
    deltaFpg: t('Δ 공복혈당', 'Δ FPG'),
    plasma: t('혈장 농도', 'Plasma'),
    cumulative: t('누적 노출량', 'AUC to time'),
  });
  const kinetic = (m) => m === 'plasma' || m === 'cumulative';
  const units = (m, t) => (kinetic(m) ? (m === 'plasma' ? 'ng/mL' : 'ng·h/mL') : C.units(m, t));
  const digits = (m) => (m === 'deltaA1c' ? 3 : 1);
  function intro(t) {
    return `<div class="vp-lens">${V.group(k('lens'), { pair: t('원본과 비교', 'Compare'), transfer: t('임상 비교', 'Trial replay'), followup: t('추적 검사', 'Follow-up'), pioneer: t('52주 변화', '52 weeks'), targets: t('도달률', 'Rates'), variation: t('같은 조건의 개인차', 'Variability'), fasting: t('공복혈당 미상', 'Missing FPG'), kidney: t('eGFR 미상', 'Missing eGFR'), levels: t('모의 채혈', 'Plasma samples') })}</div>
     <div id="xp-vp-compact" hidden><span id="xp-vp-profile"></span>${btn('expand', t('입력값 편집', 'Edit inputs'), 'aria-controls="xp-vp-editor" aria-expanded="false"')}</div>`;
  }
  function markup(t) {
    return `<section id="xp-vp-variation" class="vp-lab" hidden>
      <div class="xp-row"><h4>${t('측정값이 같아도 반응이 다를까?', 'Same measurements, different responses?')}</h4>${V.link('pmid:27312794', t('모형 출처', 'Model'))}</div>
      ${slider('v-renal', 'eGFR', 30, 135, 1)}
      <div class="vp-axes">
       ${V.select(k('v-metric'), t('관찰 지표', 'Endpoint'), names(t))}
       ${V.select(k('v-source'), t('변화시킬 미관측 요인', 'Vary unobserved factors'), { all: t('개인차 전체', 'All variation'), pk: t('약물 이동만', 'PK only'), response: t('혈당 반응만', 'Response only'), fixed: t('모두 고정', 'Fix all') })}
      </div>
      <div id="xp-vp-v-off" class="vp-alert" hidden>${t('모형 설정에서 개인차가 꺼져 있습니다.', 'Latent effects are off in Model options.')} ${btn('v-on', t('개인차 켜기', 'Enable effects'))}</div>
      <div class="vp-ribbon">
        <div class="vp-ribbon-h"><div><small id="xp-vp-v-label"></small><strong id="xp-vp-v-center"></strong></div><div><small>${t('가운데 80%', 'Middle 80%')}</small><b id="xp-vp-v-spread"></b></div></div>
        <div class="vp-envelope" id="xp-vp-v-plot" aria-hidden="true" data-pending="${t('시간별 분포 계산 중…', 'Calculating the time course…')}"></div>
        <div class="vp-ribbon-key"><span>${t('중앙값', 'Median')}</span><span>${t('10–90백분위', 'P10–P90')}</span><span id="xp-vp-v-original">${t('원본 중앙값', 'Original median')}</span></div>
      </div>
      ${slider('v-time', t('시점', 'Time'), 0, 52, 1)}
      <div id="xp-vp-v-table"></div>
      <small id="xp-vp-v-foot"></small>
      <div id="xp-vp-v-flag" class="vp-alert" hidden></div>
      <details><summary>${t('무엇을 바꿔 계산했나요?', 'Which factors changed?')}</summary>
       <p>${t('같은 검사값을 가진 가상 인물 1,024명을 만듭니다. 약물 이동은 청소율·말초 분포 용적·흡수 속도를, 혈당 반응은 기준 혈당·최대 반응·HbA1c 전환 속도를 바꿉니다. 기준 혈당을 입력값으로 고정하면 해당 개인차는 빠집니다.', '1,024 simulated participants share these measurements. PK varies clearance, peripheral volume and absorption. Response varies baseline glucose, maximum stimulation and HbA1c turnover. Using the entered baseline directly removes its random effect.')}</p>
       <p>${t('원본과 수정본에는 쌍마다 같은 난수를 씁니다. 차이는 쌍마다 뺀 뒤 백분위를 구합니다. 시간별 백분위는 서로 다른 가상 인물일 수 있습니다. 3D 창에는 선택한 한 명의 곡선이 남습니다.', 'Each original and edit share the same draw. Differences are paired before taking percentiles. Different participants can set a percentile at different times. The 3D view follows the selected individual.')}</p>
       <p>${t('이 화면의 요인 선택은 다른 탭에 영향을 주지 않습니다. 모형 오차와 측정 오차는 빠져있습니다. 개인의 임상 예측 구간으로 사용할 수 없습니다.', 'This factor selector applies only here. The bands omit model error and measurement error and cannot establish individual clinical prediction intervals.')}</p>
      </details>
     </section>
     <section id="xp-vp-fasting" class="vp-lab" hidden>
      <div class="xp-row"><h4>${t('공복혈당을 모를 때', 'When fasting glucose is unknown')}</h4>${V.link('COHORT_FASTING', t('검증 자료', 'Sources'))}</div>
      <small>${t('입력한 공복혈당은 잠시 제외합니다. HbA1c만으로 추정한 세 값을 한 명의 같은 약물 모형에 대입합니다. 원래 혈당은 유지됩니다.', 'We set the entered fasting value aside. Three estimates from HbA1c alone go through the same participant’s drug model. The original fasting value stays intact.')}</small>
      ${slider('f-a1c', 'HbA1c', 6.5, 10.5, 0.1)}
      <div class="vp-ribbon">
       <div class="vp-ribbon-h"><div><small>${t('공복혈당 중앙값', 'Fasting median')}</small><strong id="xp-vp-f-level"></strong></div><div><small>${t('가운데 80%', 'Middle 80%')}</small><b id="xp-vp-f-range"></b></div></div>
       <div class="vp-envelope" id="xp-vp-f-plot" aria-hidden="true"></div>
       <div class="vp-ribbon-key"><span>${t('중앙값', 'Median')}</span><span>${t('10–90백분위', 'P10–P90')}</span><span class="vp-stop">${t('반응식 범위 밖', 'Out of model range')}</span></div>
      </div>
      <div id="xp-vp-f-table"></div>
      <small id="xp-vp-f-basis"></small>
      <div class="vp-alert" id="xp-vp-f-out" hidden></div>
      <div class="vp-note"><b>${t('실측 공복혈당을 얼마나 맞혔나?', 'How close were the missing values?')}</b>
       <span id="xp-vp-f-check"></span>
       <small>${t('한 시점의 공복혈당을 비교했습니다. 위 표의 약효는 검증되지 않은 가정별 계산입니다. 각 백분위는 초기 혈당을 가리킵니다.', 'The check used glucose measured at the same visit. Treatment effects in the table are unvalidated scenarios. Percentiles refer to the initial glucose only.')}</small>
       <details><summary>${t('입력 조합별 오차', 'Error by input set')}</summary>
        <div id="xp-vp-f-tests"></div>
        <small>${t('미국 NHANES 2011–2020년 3월 자료로 학습했습니다. 다른 검사값을 더해도 두 시기 모두에서 오차가 줄지는 않았습니다. 숫자는 조사 가중치를 반영한 평균 절대오차입니다.', 'Trained on US NHANES 2011–March 2020. Adding more measurements did not reduce error in both periods. Values show survey-weighted mean absolute errors.')}</small>
       </details>
      </div>
     </section>`;
  }
  const pixels = (v) => +v.toFixed(2);
  // Plot in CSS pixels so labels remain readable in narrow dialogs.
  function plot(container, points, { ticks, u, markOriginal = false, assay = false }) {
    const w = Math.max(container.clientWidth, 190),
      h = assay ? 168 : 190,
      pad = 14,
      bottom = h - 26;
    const all = points.flatMap((d) => (markOriginal ? [...d.current, d.original[1]] : d.current));
    const ceiling = Math.max(...all, 0),
      floor = assay ? 75 : Math.min(...all, 0);
    const raw = Math.max(0.01, (ceiling - floor) / 4);
    const order = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => n * order >= raw) * order;
    const lo = assay ? 60 : Math.floor(floor / step) * step,
      hi = assay ? 360 : Math.ceil(ceiling / step) * step;
    const ys = assay
      ? [60, 160, 260, 360]
      : Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
    const fmt = (y) =>
      num(y, Math.min(4, Math.max(0, -Math.floor(Math.log10(step)) + 1))).replace(
        /(\.\d*?[1-9])0+$|\.0+$/,
        '$1',
      );
    const left = Math.max(...ys.map((v) => fmt(v).length)) * 7 + 12,
      right = w - 15;
    const x = (v) => pixels(left + ((v - ticks[0]) / (ticks.at(-1) - ticks[0])) * (right - left));
    const y = (v) => pixels(bottom - ((v - lo) / (hi - lo || 1)) * (bottom - pad));
    const curve = (arr, get) => arr.map((d) => x(d.x) + ',' + y(get(d))).join(' ');
    const lines = (values, calc, dir) =>
      values
        .map((v, i) => {
          const at = calc(v);
          const vertical = dir === 'x';
          const path = vertical ? `M${at} ${pad}V${bottom}` : `M${left} ${at}H${right}`;
          const label = vertical ? (i === values.length - 1 ? String(v) + u : v) : fmt(v);
          return `<path d="${path}" stroke="${v === 0 && !vertical ? '#456071' : '#1f3749'}"/><text x="${vertical ? at : left - 7}" y="${vertical ? bottom + 18 : at + 4}" text-anchor="${vertical ? 'middle' : 'end'}">${label}</text>`;
        })
        .join('');
    const activeTicks = w < 340 ? ticks.filter((_, i) => !(i % 2) || i === ticks.length - 1) : ticks;
    container.innerHTML = `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" fill="none">
       <g fill="#a7c0d1" font-size="11">${lines(ys, y, 'y')}${lines(activeTicks, x, 'x')}</g>
       <polygon fill="#4ce1d2" fill-opacity=".19" points="${curve(points, (d) => d.current[0])} ${curve([...points].reverse(), (d) => d.current[2])}"/>
       <polyline points="${curve(points, (d) => d.current[0])}" stroke="#3a9695"/>
       <polyline points="${curve(points, (d) => d.current[2])}" stroke="#3a9695"/>
       ${
         assay
           ? `<rect x="${left}" y="${pad}" width="${right - left}" height="${y(260) - pad}" fill="#ffa267" fill-opacity=".11"/>
       <path d="M${left} ${y(260)}H${right}" stroke="#ffb573" stroke-dasharray="4 4"/>`
           : ''
       }
       ${markOriginal ? `<polyline points="${curve(points, (d) => d.original[1])}" stroke="#a0b7ff" stroke-dasharray="5 4" stroke-width="2"/>` : ''}
       <polyline points="${curve(points, (d) => d.current[1])}" stroke="#60efdc" stroke-width="2.6" stroke-linejoin="round"/>
       <g class="vp-cursor"><path d="M0 ${pad}V${bottom}" stroke="#c4e9fc" stroke-opacity=".6"/>
        <path stroke="#b9f6ee" stroke-width="2"/><circle r="3" fill="#9be9e2"/><circle r="4.5" fill="#63f5dc" stroke="#071c29" stroke-width="2"/><circle r="3" fill="#9be9e2"/>
       </g></svg>`;
    const pointer = container.querySelector('.vp-cursor');
    return {
      left,
      right,
      set(v, row) {
        pointer.setAttribute('transform', 'translate(' + x(v) + ',0)');
        pointer.children[1].setAttribute('d', 'M0 ' + y(row[0]) + 'V' + y(row[2]));
        row.forEach((h, i) => {
          pointer.children[i + 2].setAttribute('cy', y(h));
          if (assay && i === 2) pointer.children[i + 2].setAttribute('fill', h > 260 ? '#ffbf7e' : '#9be9e2');
        });
      },
    };
  }
  function create({
    node,
    t,
    on,
    bind,
    listen,
    toggle,
    mark,
    write,
    html,
    show,
    set,
    val,
    draw,
    change,
    updateEditor,
    lens,
    follow,
    seek,
  }) {
    const wk = t('주', 'w'),
      pp = t('%p', 'pp');
    const labels = names(t);
    let mode = lens || 'pair',
      expanded = false,
      chart,
      cache,
      series,
      latest,
      minute = -1,
      variationMetric,
      timer,
      cursor;
    const timeLabel = (m) =>
      String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.floor(m % 60)).padStart(2, '0');
    const visible = () => !node('individual').hidden;
    const fold = (e) => {
      expanded = e;
      show('editor', mode === 'pair' || expanded);
      node('expand').setAttribute('aria-expanded', expanded ? 'true' : 'false');
      write('expand', expanded ? t('접기', 'Collapse') : t('입력값 편집', 'Edit inputs'));
    };
    bind('expand', () => fold(!expanded));
    bind('v-on', () => change({ variable: true }));
    function clear() {
      clearTimeout(timer);
      cursor = null;
      cache = null;
      chart = null;
      latest = null;
      series = null;
      minute = -1;
    }
    function switchLens(value) {
      if (mode === value) return;
      clear();
      mode = value;
      expanded = false;
      const fpg = node('fpg'),
        egfr = node('egfr');
      fpg.disabled = mode === 'fasting';
      egfr.disabled = mode === 'kidney';
      if (
        !node('edit-error').hidden ||
        [fpg, egfr].some((el) => !el.validity.valid || !Number.isFinite(el.valueAsNumber))
      )
        updateEditor('lens');
      draw();
    }
    toggle('lens', switchLens);
    for (const [control, field] of [
      ['v-renal', 'egfr'],
      ['f-a1c', 'a1c'],
    ]) {
      listen(control, 'input', () => {
        set(field, val(control));
        updateEditor(field);
      });
    }
    for (const id of ['v-metric', 'v-source']) listen(id, 'change', draw);
    listen('v-time', 'input', () => {
      if (kinetic(val('v-metric'))) {
        set('minute', val('v-time'));
        seek();
      } else {
        set('weeks', val('v-time'));
        follow();
      }
    });
    function adjust(el, type) {
      const move = (event) => {
        if (!chart || mode !== type) return;
        const u = Math.max(
          0,
          Math.min(
            1,
            (event.clientX - el.getBoundingClientRect().left - chart.left) / (chart.right - chart.left),
          ),
        );
        const control = type === 'fasting' ? 'f-a1c' : 'v-time';
        const input = node(control),
          value = +input.min + Math.round((u * (input.max - input.min)) / input.step) * input.step;
        const before = input.value;
        input.value = value;
        if (input.value !== before) input.dispatchEvent(new Event('input'));
      };
      on(el, 'pointerdown', (event) => {
        if (!event.isPrimary || event.button !== 0) return;
        el.setPointerCapture(event.pointerId);
        move(event);
      });
      on(el, 'pointermove', (event) => {
        if (el.hasPointerCapture(event.pointerId)) move(event);
      });
    }
    adjust(node('v-plot'), 'variation');
    adjust(node('f-plot'), 'fasting');

    const { later, earlier } = held.checks;
    write(
      'f-check',
      t(
        `미국 조사 ${held.training}명으로 학습한 뒤, 후기 ${later.n}명과 초기 ${earlier.n}명의 값을 가렸습니다. 중앙값의 평균 절대오차는 각각 ${num(later.mae.a1c)} · ${num(earlier.mae.a1c)} mg/dL였습니다. 10–90백분위 안에 든 비율은 ${num(later.coverage * 100)}% · ${num(earlier.coverage * 100)}%입니다.`,
        `Trained on ${held.training} US survey participants. We masked ${later.n} later and ${earlier.n} earlier assays. Mean absolute median errors were ${num(later.mae.a1c)} and ${num(earlier.mae.a1c)} mg/dL. P10–P90 covered ${num(later.coverage * 100)}% and ${num(earlier.coverage * 100)}%.`,
      ),
    );
    html(
      'f-tests',
      V.table(
        ['mg/dL', '2021–23', '2007–10'],
        Object.entries({
          constant: t('상수', 'Constant'),
          demographic: t('연령·성별', 'Age, sex'),
          a1c: 'HbA1c',
          profile: t('7개 항목', '7 inputs'),
        }).map(([k, name]) => [name, num(later.mae[k], 2), num(earlier.mae[k], 2)]),
      ),
    );
    function fasting(q, cfg) {
      const scenarios = X.scenarios(q, cfg),
        levels = scenarios.map((d) => d.fpg);
      const [lo, mid, hi] = levels;
      set('f-a1c', q.a1c);
      write('f-a1c-value', num(q.a1c, 2) + '%');
      write('f-level', num(mid) + ' mg/dL');
      write('f-range', num(lo) + ' – ' + num(hi));
      if (!chart) {
        chart = plot(
          node('f-plot'),
          [6.5, 7.5, 8.5, 9.5, 10.5].map((x) => ({ x, current: X.fasting(x) })),
          { ticks: [6.5, 7.5, 8.5, 9.5, 10.5], u: '%', assay: true },
        );
      }
      chart.set(q.a1c, levels);
      const used = cfg.measured;
      const row = (d) => {
        const y = d.response,
          a = ['P' + Math.round(100 * d.quantile), num(d.fpg)];
        if (!used) a.push(y ? num(y.baseline) : '—');
        return [...a, y ? signed(y.deltaFpg, 1) : '—', y ? signed(y.deltaA1c, 3) : '—'];
      };
      const heads = [t('가정', 'Case'), 'FPG'];
      if (!used) heads.push(t('기준', 'Basis'));
      heads.push('Δ FPG', 'Δ HbA1c');
      html('f-table', V.table(heads, scenarios.map(row)));
      write(
        'f-basis',
        cfg.weeks +
          wk +
          ' · ' +
          t('위약 대비', 'vs placebo') +
          ' · FPG (mg/dL) · HbA1c (' +
          pp +
          '). ' +
          (used
            ? t('추정한 FPG를 반응식 기준으로 그대로 씁니다.', 'The assumed FPG is the model baseline.')
            : t(
                '기준은 논문 식으로 변환한 반응 모형의 시작 혈당입니다.',
                'Basis is the initial glucose after the study equation transforms FPG.',
              )) +
          ' ' +
          t(
            '공복혈당은 혈장 약물 농도를 바꾸지 않습니다.',
            'Fasting glucose leaves the plasma drug curve unchanged.',
          ),
      );
      const warnings = [];
      if (scenarios.some((r) => !r.response))
        warnings.push(
          t(
            '75–260 mg/dL 범위를 벗어난 가정의 약효는 계산하지 않습니다.',
            'No effects calculated for assumptions outside 75–260 mg/dL.',
          ),
        );
      if (scenarios.some((r) => r.response?.a1c < 4))
        warnings.push(
          t(
            '일부 계산에서 초기값과 변화량의 합이 4% 미만으로 불안정합니다.',
            'Some initial plus modeled values below 4% may be implausible.',
          ),
        );
      show('f-out', warnings.length > 0);
      write('f-out', warnings.join(' '));
    }
    function readouts(d, index) {
      const m = variationMetric,
        hour = kinetic(m),
        precision = digits(m);
      const row = d.current,
        time = hour ? timeLabel(index) : index + wk;
      set('v-time', index);
      write('v-time-value', time);
      write('v-label', labels[m] + ' · ' + time + ' · ' + units(m, t));
      write('v-center', num(row[1], precision));
      write('v-spread', num(row[0], precision) + ' – ' + num(row[2], precision));
      const label = {
        original: t('원본', 'Original'),
        current: t('현재', 'Current'),
        difference: t('쌍별 차이', 'Paired Δ'),
      };
      const format = (k, value) => (k === 'difference' ? signed(value, precision) : num(value, precision));
      if (!node('v-table').firstChild) {
        html(
          'v-table',
          V.table(
            ['', 'P10', 'P50', 'P90'],
            Object.keys(label).map((k) => [
              label[k],
              ...[0, 1, 2].map((i) => `<span id="xp-vp-v-${k}-${i}"></span>`),
            ]),
          ),
        );
      }
      for (const k in label) d[k].forEach((v, i) => write('v-' + k + '-' + i, format(k, v)));
      cursor = [hour ? index / 60 : index, row];
      chart?.set(...cursor);
    }
    function clock(m) {
      if (!visible() || mode !== 'variation' || !cache || !kinetic(variationMetric) || m === minute) return;
      minute = m;
      readouts(cache.model.atHour(m / 60)[variationMetric], m);
    }
    // Give the exact cursor and paired table priority. Yield to input while
    // building the rest of the envelope. A later edit cancels both timer
    // and iterator so a stale series cannot replace the active profile.
    function envelope(changed, phase) {
      const dest = node('v-plot');
      function paintBand() {
        if (!series?.ready || chart || !visible()) return;
        const markOriginal =
          changed && series.points.some((p) => Math.abs(p.original[1] - p.current[1]) > 1e-8);
        show('v-original', markOriginal);
        chart = plot(dest, series.points, {
          ticks: phase ? [0, 6, 12, 18, 24] : [0, 13, 26, 39, 52],
          u: phase ? 'h' : wk,
          markOriginal,
        });
        if (cursor) chart.set(...cursor);
        dest.setAttribute('aria-busy', 'false');
      }
      if (series?.metric === variationMetric) {
        paintBand();
        return;
      }
      clearTimeout(timer);
      chart = cursor = null;
      const job = { metric: variationMetric, points: [], ready: false };
      series = job;
      show('v-original', false);
      dest.setAttribute('aria-busy', 'true');
      const points = cache.model.trace(variationMetric);
      function work() {
        if (series !== job) return;
        if (!visible()) {
          series = null;
          return;
        }
        const start = performance.now();
        do {
          const next = points.next();
          if (next.done) {
            job.ready = true;
            paintBand();
            return;
          }
          job.points.push(next.value);
        } while (performance.now() - start < 8);
        timer = setTimeout(work, 0);
      }
      timer = setTimeout(work, 48);
    }
    function variation(base, q, cfg, seed, steady, m, changed) {
      variationMetric = val('v-metric');
      const phase = kinetic(variationMetric);
      set('v-renal', q.egfr);
      write('v-renal-value', num(q.egfr));
      show('v-off', !cfg.variable);
      node('v-source').disabled = !cfg.variable;
      const source = val('v-source');
      const key = [
        base,
        q,
        seed,
        steady,
        cfg.mg,
        cfg.background,
        cfg.smoking,
        cfg.variable,
        cfg.measured,
        source,
      ];
      if (!cache || key.some((v, i) => cache.key[i] !== v)) {
        cache = { key, model: X.compare(base, q, { ...cfg, seed, steady, source }) };
        series = null;
      }
      const { model } = cache;
      const study = model.atWeek(cfg.weeks);
      envelope(changed, phase);
      node('v-time').max = phase ? 1440 : 52;
      minute = -1;
      if (phase) clock(m);
      else readouts(study[variationMetric], cfg.weeks);
      const auc = study.auc.current;
      const period = phase
        ? steady
          ? t('반복 투여', 'Steady state')
          : t('첫 투여', 'First exposure')
        : t('위약 대비', 'vs placebo');
      const note =
        model.source === 'fixed'
          ? t('개인차를 모두 고정해 분포 폭이 0입니다.', 'All effects fixed. Spread is zero.')
          : t(
              '1,024쌍 · 모형 속 개인차이며 개인별 임상 예측 구간이 아닙니다.',
              '1,024 pairs · Simulated heterogeneity only. No individual clinical prediction interval.',
            );
      write(
        'v-foot',
        period +
          ' · ' +
          t('현재 반복 투여 24시간 AUC 중앙값 ', 'Median steady 24 h AUC ') +
          num(auc[1]) +
          ' ng·h/mL. ' +
          note,
      );
      const n = study.flagged;
      show('v-flag', n > 0);
      write(
        'v-flag',
        t(
          `${cfg.weeks}주에 ${n}/1,024건은 초기 HbA1c와 변화량의 합이 4% 미만입니다. 불안정한 결과도 남겼습니다. 실제 위험률이 아닙니다.`,
          `At week ${cfg.weeks}, ${n}/1,024 draws give initial HbA1c plus change below 4%. These possibly implausible values are retained and cannot estimate clinical risk.`,
        ),
      );
    }
    function render(base, q, cfg, seed, steady, m, changed) {
      mark('lens', mode);
      show('compact', mode !== 'pair');
      fold(expanded || !node('edit-error').hidden);
      for (const key of [
        'pair',
        'followup',
        'pioneer',
        'transfer',
        'variation',
        'fasting',
        'kidney',
        'levels',
        'targets',
      ])
        show(key, mode === key);
      node('fpg').disabled = mode === 'fasting';
      node('fpg').closest('label').hidden = mode === 'fasting';
      show('f-masked', mode === 'fasting');
      node('egfr').disabled = mode === 'kidney';
      node('egfr').closest('label').hidden = mode === 'kidney';
      show('z-masked', mode === 'kidney');
      show('renal', mode !== 'kidney');
      if (mode === 'pair') return true;
      const sex = q.female ? t('여', 'F') : t('남', 'M');
      const kidney = mode === 'kidney' ? t('미상', 'masked') : num(q.egfr);
      const suffix = mode === 'fasting' ? '' : ` · FPG ${num(q.fpg)}`;
      write(
        'profile',
        `${q.age}${t('세', 'y')} · ${sex} · BMI ${num(q.bmi)} · eGFR ${kidney} · HbA1c ${num(q.a1c, 2)}%${suffix}`,
      );
      latest = [base, q, cfg, seed, steady, m, changed];
      if (mode === 'variation') variation(...latest);
      else if (mode === 'fasting') fasting(q, cfg);
      return false;
    }
    const resize = new ResizeObserver(() => {
      if (!latest || !visible()) return;
      chart = null;
      if (mode === 'fasting') fasting(latest[1], latest[2]);
      else if (mode === 'variation') {
        latest[5] = +val('minute');
        variation(...latest);
      }
    });
    resize.observe(node('v-plot'));
    resize.observe(node('f-plot'));
    return {
      render,
      clock,
      clear,
      switchLens,
      targets: () => mode === 'targets',
      levels: () => mode === 'levels',
      pair: () => mode === 'pair',
      masked: () => mode === 'fasting',
      kidney: () => mode === 'kidney',
      followup: () => mode === 'followup',
      pioneer: () => mode === 'pioneer',
      transfer: () => mode === 'transfer',
      dispose() {
        resize.disconnect();
        clear();
      },
    };
  }
  S.TrialVariationUI = Object.freeze({ intro, markup, create });
})(globalThis.HWMStudio);

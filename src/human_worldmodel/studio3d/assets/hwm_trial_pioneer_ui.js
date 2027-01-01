/* One synthetic participant across 364 daily plasma windows. Registry
 * observations and subgroup comparisons always come from the fixed archive. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    P = S.TrialPioneer,
    D = S.TrialPioneerData;
  const { num, signed } = S.TrialCharts;
  const key = (k) => 'vp-pn-' + k;
  const group = (k, items) => V.group(key(k), items);
  const pp = (t) => t('%p', 'pp');
  const date = (t, day) => t(day + '일차', 'Day ' + day);
  const week = (t, w) => w + t('주', 'w');
  const dayRange = (t, k) =>
    `<input id="xp-vp-pn-${k}" type="range" min="1" max="364" step="1" value="57" aria-label="${t('연구 일차', 'Study day')}">`;
  function bar(t) {
    return `<section class="vp-bar vp-pn-bar" id="xp-vp-pn-bar" hidden>
    <div class="vp-study-title"><b>PIONEER 2 · ${t('52주', '52 weeks')}</b><small>${t('엠파글리플로진 · 연구용', 'Empagliflozin · Research')}</small></div>
    ${group('plan', { switch: t('8주 뒤 25 mg', '25 mg after 8w'), stay: t('10 mg 유지', 'Keep 10 mg') })}
    ${group('jump', { 1: t('첫날', 'Start'), 56: t('8주 말', 'End 8w'), 57: t('9주 시작', 'Start 9w'), 182: week(t, 26), 364: week(t, 52) })}
    <div class="vp-pn-seek"><b id="xp-vp-pn-date"></b>${dayRange(t, 'day')}<b id="xp-vp-pn-mg"></b></div>
    </section>`;
  }
  function markup(t) {
    const chip = (k, l) => `<div><small>${l}</small><strong id="xp-vp-pn-${k}">—</strong></div>`;
    return `<section id="xp-vp-pioneer" class="vp-lab" hidden>
    <div class="xp-row"><h4>${t('한 사람의 52주', 'One person over 52 weeks')}</h4>${V.link('COHORT_PIONEER', t('시험 자료', 'Sources'))}</div>
    <div id="xp-vp-pn-domain" class="vp-alert" hidden><span id="xp-vp-pn-bounds"></span>${V.btn(key('next'), t('범위 안의 다음 인물', 'Next eligible profile'))}</div>
    <div class="vp-u-panel">
      <div class="xp-row"><b id="xp-vp-pn-instant"></b><small id="xp-vp-pn-elapsed"></small></div>
      <div class="vp-u-kpis">
        ${chip('a1c', 'HbA1c (%)')}
        ${chip('fpg', t('공복혈당 Δ', 'FPG Δ') + ' (mg/dL)')}
        ${chip('carry', t('이월량', 'Carryover') + ' (mg)')}
      </div>
      <div class="vp-u-chart"><div id="xp-vp-pn-plot" aria-hidden="true"></div>${dayRange(t, 'scrub')}</div>
      <div class="vp-pn-key"><span id="xp-vp-pn-solid"></span><span id="xp-vp-pn-other"></span></div>
      <small id="xp-vp-pn-difference"></small>
    </div>
    <div class="vp-u-study">
      <div class="xp-row"><b>${t('개인별 HbA1c 가정값', 'Personal HbA1c estimates')} (%)</b><small>${t('시작', 'Start')} <span id="xp-vp-pn-start"></span></small></div>
      <div id="xp-vp-pn-visits"></div>
      <small id="xp-vp-pn-warning" hidden></small>
      <small>${t('보정은 전환 모의에 SAFE-PAK의 24주 회귀식을 옮긴 가설입니다. 개인 정확도는 검증되지 않았습니다.', 'The correction transfers a 24-week SAFE-PAK fit to the switch scenario. Individual accuracy is unknown.')}</small>
    </div>
    <details><summary>${t('혈장과 혈당은 어떻게 계산하나요?', 'Plasma and glucose assumptions')}</summary>
      <small>${t('메트포르민을 복용하는 비흡연자를 가정하고 미관측 개인차는 끕니다. 혈장은 30분의 흡수 지연과 매일의 잔류량을 포함합니다. 이월량은 오늘 투여 직전의 경구량 환산값입니다. 이 시험의 혈장 실측치와 대조하지 못했습니다.', 'Assumes metformin, never smoking and no latent random effects. Plasma includes a 30-minute lag and the full dose history. Carryover is the apparent amount just before today’s event. Plasma measurements for this comparison were unavailable.')}</small>
      <small>${t('공복혈당 변화와 당화혈색소는 각 용량의 반복 노출량으로 계산하고 전환 시 두 상태를 이어갑니다. 순간 농도로 혈당을 정하지 않습니다. 공복혈당 변화의 기준은 초기 모형값입니다.', 'Fasting glucose and HbA1c respond to steady daily exposure at each amount, with both states carried across the switch. The fasting change uses a modeled starting level. The current plasma reading does not drive it directly.')}</small>
      <small>${t('실제 전환은 내약성과 신장 기능에 따라 달랐습니다. 여기서는 두 가지 고정 이력만 비교합니다. 투약 판단에 사용할 수 없습니다.', 'In the trial, tolerance and kidney function affected the switch. Only two fixed histories are illustrated here. Unsuitable for dosing decisions.')}</small>
    </details>
    <div class="vp-pn-section">
      <small class="vp-pn-kicker">PIONEER 2 · NCT02863328</small>
      <div class="xp-row"><h4>${t('시험군 410명과 대조', 'Check against the trial arm of 410')}</h4>${group('visit', { 26: week(t, 26), 52: week(t, 52) })}</div>
      <small>${t('아래는 고정된 집단 결과입니다. 위의 가상 인물을 바꿔도 이 수치는 그대로입니다.', 'These fixed cohort results stay the same when you edit the person above.')}</small>
      <div class="xp-row"><b>${t('가상 집단을 맞출 자료', 'Match the virtual arm to')}</b>${group('balance', { main: t('등록 + 논문', 'Registry + paper'), registry: t('등록만', 'Registry only') })}</div>
      <small id="xp-vp-pn-balance-note"></small>
      <div id="xp-vp-pn-arm"></div>
      <div class="vp-pn-finding" id="xp-vp-pn-finding"></div>
      <div class="xp-links-row">${S.WorldView.research(t, 'trialPioneer')}</div>
      <details id="xp-vp-pn-details"><summary>${t('도달률 오차와 누락된 검사', 'Rate errors and missing visits')}</summary>
        <small id="xp-vp-pn-reason"></small>
        <div id="xp-vp-pn-missing"></div>
        <small>${t('도달률은 잔차 표준편차 0.60%p인 정규분포를 가정합니다. 범위는 누락된 검사를 410명 중 모두 미달 또는 모두 도달로 가정한 값입니다.', 'Rates assume a normal residual with SD 0.60 pp. Bounds assign all unobserved visits among 410 people to failure or success.')}</small>
      </details>
    </div>
    <div class="vp-pn-section">
      <div class="xp-row"><h4>${t('52주 집단별 변화', 'Week 52 by subgroup')}</h4>
      ${V.select(key('part'), t('하위 집단', 'Grouping'), {
        age: t('나이 · 세', 'Age · y'),
        sex: t('성별', 'Sex'),
        race: t('인종 분류', 'Race'),
        ethnicity: t('민족 분류', 'Ethnicity'),
        duration: t('진단 후 기간 · 년', 'Duration · y'),
        a1c: t('초기 HbA1c', 'Initial HbA1c'),
        bmi: 'BMI · kg/m²',
      })}</div>
      <div class="xp-row"><small>Δ HbA1c (${pp(t)}) · ${t('초기 인원', 'Baseline n')}</small>
      <div id="xp-vp-pn-error-controls">${group('mode', { value: t('변화량', 'Change'), error: t('예측 − 관측', 'Error') })}</div></div>
      <div id="xp-vp-pn-groups"></div>
      <small id="xp-vp-pn-interpret"></small>
      <small id="xp-vp-pn-score"></small>
      <details><summary>${t('집단을 어떻게 구성했나요?', 'How were groups constructed?')}</summary>
        <div id="xp-vp-pn-means"></div>
        <small id="xp-vp-pn-notes"></small>
        <small>${t('인종·민족 명칭을 개인 예측식에 넣지 않습니다. 공개 요약치의 차이만으로 생물학적 원인을 알 수 없습니다.', 'Race and ethnicity labels never enter the individual equations. Group summaries cannot identify biological causes.')}</small>
      </details>
    </div>
    </section>`;
  }
  const aqua = '#67ead4',
    iris = '#a8baff';
  function chart(el, model, switched, t) {
    if (!el.clientWidth) return null;
    const w = Math.max(185, el.clientWidth),
      x = (u) => 34 + ((w - 55) * u) / 52,
      times = Array.from({ length: 157 }, (_, i) => i / 3);
    const series = (plan) => times.map((u) => model.predict(u, plan).a1c);
    const main = series(switched),
      other = series(!switched);
    const min = Math.min(...main, ...other),
      max = Math.max(...main, ...other);
    const step =
      [0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1, 1.5, 2, 3, 4].find((s) => 4 * s >= max - min + 0.11) ?? 5;
    const hi = Math.ceil((max + 0.036) / step) * step,
      lo = Math.floor((min - 0.035) / step) * step;
    const y = (a) => 11 + (124 * (hi - a)) / (hi - lo),
      point = (i) => x(times[i]).toFixed(2),
      line = (a) => 'M' + a.map((v, i) => point(i) + ' ' + y(v).toFixed(2)).join('L');
    const tick = (a, b, msg, side = 'middle') =>
      `<text x="${a}" y="${b}" text-anchor="${side}" font-size="11" fill="#acc9db">${msg}</text>`;
    const grid = Array.from({ length: 1 + Math.round((hi - lo) / step) }, (_, i) => {
      const v = lo + i * step;
      return (
        tick(28, y(v) + 3.8, num(v, step < 0.1 ? 2 : 1), 'end') +
        `<path d="M34 ${y(v)}H${x(52)}" stroke="#254052"/>`
      );
    }).join('');
    const weeks = (w < 302 ? [0, 8, 26, 52] : [0, 8, 13, 26, 39, 52])
      .filter((v) => w > 344 || v !== 13)
      .map((u) => tick(x(u), 156, u ? week(t, u) : 0))
      .join('');
    const dot = (a, b, c, r) =>
      `<circle cx="${x(a)}" cy="${y(b)}" r="${r}" fill="${c}" stroke="#0c2231" stroke-width="1.4"/>`;
    el.innerHTML = `<svg viewBox="0 0 ${w} 165" width="100%" height="165">
    <defs><linearGradient id="vp-pn-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${aqua}" stop-opacity=".26"/><stop offset="1" stop-color="${aqua}" stop-opacity="0"/></linearGradient></defs>
    ${grid}${weeks}
    <path d="M${x(8)} 5 V139" stroke="#ffc380" stroke-dasharray="3 3" opacity=".9"/>
    <path d="M${x(26)} 5 V139 M${x(52)} 5 V139" stroke="#547082" stroke-dasharray="2 4"/>
    <path d="${line(main)}V136H34Z" fill="url(#vp-pn-fill)"/>
    <path d="${line(other)}" stroke="${iris}" fill="none" stroke-width="2" stroke-dasharray="5 4"/>
    <path d="${line(main)}" stroke="${aqua}" fill="none" stroke-width="2.7" stroke-linejoin="round"/>
    ${[0, 8, 26, 52].map((u) => dot(u, main[3 * u], aqua, 4)).join('')}
    <g class="vp-pn-marker"><path d="M0 4 V139" stroke="#d0fcf4" stroke-opacity=".6"/>
    <circle r="8" fill="${aqua}" opacity=".22"/><circle r="4.3" fill="${aqua}" stroke="#fff" stroke-width="1.6"/></g></svg>`;
    const g = el.querySelector('g');
    return (u, v) => {
      g.setAttribute('transform', 'translate(' + x(u) + ',0)');
      for (const k of [1, 2]) g.children[k].setAttribute('cy', y(v));
    };
  }
  const escapeLabel = (x) =>
    x
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('/', '/<wbr>')
      .replaceAll('‐', '‐<wbr>');
  function create({ t, node, write, html, val, set, show, bind, listen, toggle, mark, draw, next, moveTo }) {
    const n = (k) => node('pn-' + k),
      w = (k, s) => write('pn-' + k, s),
      h = (k, s) => html('pn-' + k, s),
      view = (k, v) => show('pn-' + k, v);
    const stay = t('10 mg 유지', 'Hold 10 mg'),
      on = t('8주 후 전환', 'Switch at 8w'),
      simulated = t('모의', 'Model'),
      adjusted = t('보정', 'Adjusted'),
      actual = t('관측', 'Observed'),
      delta = pp(t),
      labels = { '7.0': '&lt;7%', 6.5: '≤6.5%' };
    const diff = (m) => num(m.simulated, 3) + ' → ' + num(m.adjusted, 3);
    const fields = {
      age: t('나이', 'Age'),
      bmi: 'BMI',
      a1c: 'HbA1c',
      fpg: 'FPG',
      egfr: 'eGFR',
      duration: t('진단 후 기간', 'Duration'),
    };
    let day = 56,
      switched = true,
      endpoint = 26,
      scope = 'main',
      part = 'age',
      error = false;
    let model = null,
      selected = null,
      move = null,
      elapsed = 0;
    const stamp = () => date(t, day + 1);
    const label = () => stamp() + ' · ' + selected.mg + ' mg · ' + t('혈장', 'Plasma');
    function clock(minute, sample) {
      if (!selected) return;
      elapsed = (day + minute / 1440) / 7;
      const now = model.predict(elapsed, switched),
        a = now.a1c;
      if (move) move(elapsed, a);
      const time =
        String(Math.floor(minute / 60)).padStart(2, '0') +
        ':' +
        String(Math.floor(minute % 60)).padStart(2, '0');
      w('instant', stamp() + ' · ' + time);
      w('elapsed', week(t, num(elapsed, 2)));
      w('a1c', num(a, 2));
      w('fpg', signed(now.deltaFpg, 1));
      w(
        'difference',
        t('시작 대비', 'From baseline') +
          ' ' +
          signed(now.deltaA1c, 3) +
          ' ' +
          delta +
          ' · ' +
          t('다른 일정과의 차이', 'Gap to alternative') +
          ' ' +
          signed(a - model.predict(elapsed, !switched).a1c, 3) +
          ' ' +
          delta,
      );
      w(
        'live',
        selected.other
          ? t('점선 · ', 'Dashed · ') +
              (switched ? stay : on) +
              ' ' +
              num(selected.other.read(sample.t).plasma) +
              ' ng/mL'
          : t(
              '두 일정의 농도는 8주까지 같습니다.',
              'Both histories give the same plasma levels through week 8.',
            ),
      );
    }
    function redraw() {
      if (!model || !n('plot').clientWidth) return;
      move = chart(n('plot'), model, switched, t);
      if (move) move(elapsed, model.predict(elapsed, switched).a1c);
    }
    const resize = new ResizeObserver(redraw);
    resize.observe(n('plot'));
    function person(q, canAdvance) {
      model = P.project(q);
      selected = null;
      move = null;
      w('start', num(q.a1c, 2) + '%');
      const excluded = !!model.excluded.length;
      view('domain', excluded);
      view('next', excluded && canAdvance);
      w(
        'bounds',
        excluded
          ? t('보정값을 숨겼습니다. 실험 범위 ', 'Correction hidden. Study range ') +
              model.excluded.map((k) => fields[k] + ' ' + P.bounds[k].join('–')).join(' · ')
          : '',
      );
      let low = false;
      const rows = [26, 52].map((u) => {
        const a = model.predict(u, true),
          b = model.predict(u, false);
        low ||= [a.a1c, b.a1c, a.adjusted].some((v) => v !== null && v < 4);
        return [week(t, u), num(b.a1c, 2), num(a.a1c, 2), a.adjusted === null ? '—' : num(a.adjusted, 2)];
      });
      h('visits', V.table([t('시점', 'Visit'), stay, on, t('전환 + 보정', 'Switch + fit')], rows));
      view('warning', low || model.unusual);
      w(
        'warning',
        low
          ? t('4% 미만의 모의 결과는 부정확할 수 있습니다.', 'A result below 4% may be implausible.')
          : model.unusual
            ? t(
                '학습 자료에서 드문 조합입니다. 회귀 영향력이 학습 표본의 95백분위를 넘습니다.',
                'Unusual profile. Regression leverage exceeds the training 95th percentile.',
              )
            : '',
      );
    }
    function arm() {
      mark('pn-visit', String(endpoint));
      mark('pn-balance', scope);
      const block = D[scope],
        m = block.means,
        r = block.visits[endpoint],
        z = r.a1c;
      w(
        'balance-note',
        t('가상 평균', 'Synthetic means') +
          ' · ' +
          num(m.duration, 2) +
          t('년 경과', ' y duration') +
          ' · ' +
          num(m.weight, 1) +
          ' kg' +
          t(' · 전원 8주 후 전환 가정', ' · All switch at week 8'),
      );
      function row(txt, v, d, percent = false) {
        const f = (x) => (x == null ? '—' : percent ? num(x, 1) + '%' : signed(x, d));
        return [
          txt + `<small>${v.n}${t('명', ' measured')}</small>`,
          percent ? f(v.observed) : signed(v.observed, 1),
          f(v.simulated),
          f(v.adjusted),
        ];
      }
      const targets = ['7.0', '6.5'];
      h(
        'arm',
        V.table(
          [t('지표', 'Metric'), actual, simulated, adjusted],
          [
            row('Δ HbA1c (' + delta + ')', z, 3),
            ...targets.map((k) => row(labels[k], r.rates[k], 1, true)),
            row('Δ FPG (mg/dL)', r.fpg, 1),
          ],
        ),
      );
      const mae = {
        simulated: Math.abs(z.simulated - z.observed),
        adjusted: Math.abs(z.adjusted - z.observed),
      };
      h(
        'finding',
        `<small>${week(t, endpoint)} · ${t('평균 변화의 절대오차', 'Absolute error in mean change')}</small><b>${diff(mae)} ${delta}</b><small>${t('도달률 4건의 평균절대오차', 'Mean absolute error for four rates')}</small><b>${diff(block.mae)} ${delta}</b>`,
      );
      const d = D.shape[endpoint],
        shape = d.rates['7.0'];
      w(
        'reason',
        scope === 'main'
          ? t('사후 분석 · 보정 후 HbA1c 예측값의 표준편차 ', 'Post hoc · SD of fitted HbA1c ') +
              num(d.spread.simulated, 2) +
              ' → ' +
              num(d.spread.adjusted, 2) +
              ' ' +
              delta +
              t('. 7% 미만 비율 변화에서 평균 이동의 기여 ', '. For the <7% rate, mean shift contributed ') +
              signed(shape.location_contribution) +
              ' ' +
              delta +
              t(', 분포 모양의 기여 ', '. Shape contributed ') +
              signed(shape.shape_contribution) +
              ' ' +
              delta +
              '.'
          : t(
              '논문에 나온 평균 진단 후 기간과 체중을 제외하면 가상 집단의 구성이 변합니다. 평균 오차의 개선 방향도 뒤집힙니다.',
              'Omitting the paper’s duration and weight constraints changes the synthetic mix and reverses the improvement in mean error.',
            ),
      );
      h(
        'missing',
        V.table(
          ['HbA1c', t('도달 / 검사', 'Met / measured'), t('누락 범위', 'Missing bounds')],
          targets.map((k) => {
            const a = r.rates[k];
            return [labels[k], a.yes + ' / ' + a.n, a.missing.map((v) => num(v)).join('–') + '%'];
          }),
        ),
      );
    }
    function groups() {
      const sex = part === 'sex',
        showError = error && !sex;
      const block = sex ? null : D.groups[part];
      const rows = sex
        ? ['female', 'male'].map((k, i) => ({
            ...D.sex[k],
            label: i ? t('남성', 'Male') : t('여성', 'Female'),
          }))
        : block.rows;
      mark('pn-mode', showError ? 'error' : 'value');
      view('error-controls', !sex);
      const name = n('part').selectedOptions[0].text.split(' · ')[0];
      h(
        'groups',
        V.table(
          [
            name,
            actual,
            showError ? t('모의 오차', 'Model error') : simulated,
            showError ? t('보정 오차', 'Fit error') : adjusted,
          ],
          rows.map((r) => {
            const f = (x) => signed(x - (showError ? r.observed : 0), 3);
            return [
              escapeLabel(r.label) + `<small>n = ${r.n}</small>`,
              sex ? '—' : signed(r.observed, 1),
              f(r.simulated),
              f(r.adjusted),
            ];
          }),
        ),
      );
      h(
        'means',
        V.table(
          [name, t('나이', 'Age'), t('기간(년)', 'Years'), 'HbA1c', 'kg'],
          rows.map(({ label, means: m }) => [
            escapeLabel(label),
            num(m.age),
            num(m.duration),
            num(m.a1c) + '%',
            num(m.weight),
          ]),
        ),
      );
      const remark = {
        age: t(
          '가장 젊은 집단과 고령 집단의 변화 순서가 관측과 반대입니다.',
          'The predicted order of the youngest and oldest groups reverses the observed order.',
        ),
        sex: t(
          '성별 관측값은 이 자료에서 확인하지 못했습니다. 두 행 모두 가상 집단 추정치입니다.',
          'No observed sex breakdown in this comparison. Both rows are synthetic estimates.',
        ),
        race: t(
          '원문 분류를 따릅니다. 표에 실린 407명만 표시하며 일부 집단의 인원이 적습니다.',
          'Source categories cover 407 participants shown here. Some groups are small.',
        ),
        ethnicity: t('원문의 민족 분류를 그대로 표시합니다.', 'Ethnicity categories follow the source.'),
        a1c: t(
          '그림과 표의 경계 표기가 달라 논문 표 1의 기준을 따랐습니다.',
          'We follow Table 1 where figure and table cutoffs differ.',
        ),
      };
      w(
        'interpret',
        (remark[part] || '') +
          (sex
            ? ''
            : (remark[part] ? ' ' : '') +
              t(
                '구제약 없이 치료를 유지한 시기의 논문 추정치입니다. 위 등록자료와 분석 기준이 다릅니다.',
                'Published on-treatment estimates without rescue. The registry above uses a different analysis.',
              )),
      );
      view('score', !sex);
      if (!sex) {
        const s = block.scores;
        w(
          'score',
          t('이 분류의 평균절대오차 · 모의 → 보정 ', 'Mean absolute error · model → fit ') +
            num(s.simulated.mae, 3) +
            ' → ' +
            num(s.adjusted.mae, 3) +
            ' ' +
            delta,
        );
      }
      w(
        'notes',
        sex
          ? t(
              '표의 기초 평균은 모의값입니다. 인원은 시험군 등록 시 성별 구성을 따릅니다.',
              'Means here are simulated. Counts follow the trial arm at baseline.',
            )
          : t(
              '두 치료군을 합친 평균 나이, 진단 후 기간, 초기 HbA1c, 체중에 맞췄습니다. 6가지 분류에 같은 참가자가 포함됩니다. 52주 검사 인원은 공개되지 않았습니다.',
              'Matched on pooled age, duration, starting HbA1c and weight across treatments. Six partitions reuse participants. Week 52 measured counts by subgroup are unavailable.',
            ),
      );
    }
    function clear() {
      model = selected = move = null;
    }
    function render(q, canAdvance) {
      if (!selected || selected.q !== q) person(q, canAdvance);
      if (!selected || selected.day !== day || selected.switched !== switched) {
        selected = {
          ...model.day(day, switched),
          switched,
          other: day >= 56 ? model.day(day, !switched).curve : null,
        };
        w('carry', num(selected.carry, 2));
        w('date', stamp());
        w('mg', selected.mg + ' mg');
        w('solid', switched ? on : stay);
        w('other', switched ? stay : on);
        mark('pn-plan', switched ? 'switch' : 'stay');
        mark('pn-jump', String(day + 1));
        for (const k of ['day', 'scrub']) {
          set('pn-' + k, day + 1);
          n(k).setAttribute('aria-valuetext', stamp() + ' · ' + selected.mg + ' mg');
        }
      }
      if (!move) redraw();
      return selected;
    }
    function jump(i) {
      day = i - 1;
      if (i === 182 || i === 364) {
        endpoint = i / 7;
        arm();
      }
      moveTo(i === 182 || i === 364 ? 1440 : 90);
    }
    toggle('pn-jump', (k) => jump(+k));
    toggle('pn-plan', (k) => {
      switched = k === 'switch';
      move = null;
      draw();
    });
    for (const k of ['day', 'scrub'])
      listen('pn-' + k, 'input', () => {
        day = +val('pn-' + k) - 1;
        draw();
      });
    bind('pn-next', next);
    toggle('pn-visit', (k) => {
      endpoint = +k;
      arm();
    });
    toggle('pn-balance', (k) => {
      scope = k;
      arm();
    });
    toggle('pn-mode', (k) => {
      error = k === 'error';
      groups();
    });
    listen('pn-part', 'change', () => {
      part = val('pn-part');
      groups();
    });
    arm();
    groups();
    return {
      render,
      clear,
      stamp,
      label,
      clock,
      dispose() {
        resize.disconnect();
        clear();
      },
    };
  }
  S.TrialPioneerUI = Object.freeze({ bar, markup, create });
})(globalThis.HWMStudio);

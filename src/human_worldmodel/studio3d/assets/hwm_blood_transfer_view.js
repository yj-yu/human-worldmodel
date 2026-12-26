/* A finite-panel comparison. No uploaded measurements enter these controls. */
(function (S) {
  'use strict';
  const D = S.TransferData,
    T = S.BloodTransfer;
  const mint = '#72e5ce',
    gold = '#ffc485',
    pale = '#b1bdde';
  const fmt = (v) => v.toFixed(4);
  const ruleNames = (t) => ({
    common: t('집단 평균', 'Group mean'),
    carry: t('30분 값 유지', 'Carry 30 min'),
    own: t('같은 지표만', 'Own input'),
    context: t('두 지표 모델', 'Two inputs'),
  });
  function subjects(t, key) {
    const names = {
      sugar: 'SUGAR',
      isaksen: t('노르웨이', 'Norway'),
      bath_v: t('바스 · 팔꿈치', 'Bath · elbow'),
      bath_a: t('바스 · 손등', 'Bath · hand'),
    };
    return key.split('_to_').map((s) => names[s]);
  }
  const button = (key, label) => `<button type="button" data-bt="${key}">${label}</button>`;
  function choices(group, title, labels) {
    return `<div role="group" aria-label="${title}" class="ch-pills">${labels.map((s, i) => button(group + i, s)).join('')}</div>`;
  }
  function markup(t) {
    const rules = ruleNames(t);
    return `<section id="br-transfer" hidden>
    <section class="bt-setup">
     <div class="ch-line"><h3>${t('다른 집단에서 예측하기', 'Transfer between studies')}</h3>${button('reset', S.WorldView.icon('reset', 13) + t('초기화', 'Reset'))}</div>
     <label for="bt-route">${t('학습 집단 → 평가 집단', 'Train → test')}</label>
     <select id="bt-route">${T.keys
       .map((key) => {
         const r = D.routes[key],
           [a, b] = subjects(t, key);
         return `<option value="${key}">${a} (${r.train}) → ${b} (${r.n})</option>`;
       })
       .join('')}</select>
     <div class="bt-cohort">
       <div class="ch-line"><label for="bt-k" id="bt-refs">${t('보정에 쓰는 사람', 'Reference participants')}</label>
       <output id="bt-count" for="bt-k"></output></div>
       <input type="range" step="1" min="1" id="bt-k" aria-labelledby="bt-refs">
       <div id="bt-dots" aria-hidden="true"></div>
       <div class="bt-key"><span>${t('예측 대상 1명', '1 held out')}</span><span id="bt-set"></span><span id="bt-free"></span></div>
     </div>
     <p id="bt-study"></p>
     <div class="bt-switch">
       <span>${t('오차를 볼 지표', 'Measure')}</span>
       ${choices('marker', t('오차 지표', 'Error by marker'), [t('둘 다', 'Both'), t('혈당', 'Glucose'), t('인슐린', 'Insulin')])}
     </div>
     <div class="bt-switch">
       <span>${t('보정 강도', 'Correction')}</span>
       ${choices('fraction', t('보정 강도', 'Offset applied'), [t('절반', 'Half'), t('전부', 'Full')])}
     </div>
     <p>${t('다른 사람들이 120분에 보인 실제 값과 예측값의 평균 차이를 로그 단위로 더합니다. 학습한 계수는 그대로 둡니다.', 'Add the average log difference between observed and forecast two-hour values in the reference group. All slopes stay fixed.')}</p>
     <div class="bt-protocol">${t('75 g 경구 포도당 검사 · 공복과 30분으로 120분을 예측합니다. 이 분석에는 공개 연구 자료만 쓰며 내 CSV나 이자섬 영상은 사용하지 않습니다.', '75 g oral glucose test · fasting and 30 min predict 120 min. Public studies only. This comparison is independent of your CSV and the tissue image.')}
      <details id="bt-methods">
       <summary>${t('계산 방법과 원자료 출처', 'Methods and data sources')}</summary>
       <p>${t('보정 전 로그오차는 예측의 로그에서 관측의 로그를 뺀 값입니다. n은 평가 인원, k는 보정 인원, a는 보정 강도입니다. m은 오차의 평균, s²은 분모가 n−1인 표본분산입니다.', 'Frozen error is log forecast minus log observation. n people in the evaluation, k references and offset fraction a. m is mean error and s² is sample variance with divisor n−1.')}</p>
       <code>(1−a)² m² + [1 + a²/k − (1−a)²/n] s²</code>
       <p>${t('두 지표를 함께 보면 지표별 오차를 계산한 뒤 같은 비중으로 평균합니다. 점은 인원수 예시입니다. 임상 판단이나 개인 예측에는 쓸 수 없습니다.', 'The joint score gives both markers equal weight. Dots illustrate counts only. These results cannot guide care or predict individual outcomes.')}</p>
       <ul>
        <li>A. Ahmadi · SUGAR v1 (CC BY 4.0)<br>DOI ${D.sources.sugar}</li>
        <li>Isaksen et al. (CC0 1.0)<br>DOI ${D.sources.isaksen}</li>
        <li>Edinburgh et al. · Bath<br>DOI ${D.sources.bath}</li>
       </ul>
       <small>${t('세 연구의 집계치를 다시 계산했습니다. 계획 커밋', 'Recomputed aggregate results. Plan commit')} ${D.plan.slice(0, 8)}</small>
      </details>
     </div>
    </section>
    <section class="bt-readout">
     <div class="ch-line bt-metric"><h3>${t('120분 예측 오차', 'Two-hour error')}</h3><label for="bt-control">${t('비교', 'Compare')}</label>
      <select id="bt-control">${['common', 'carry', 'own'].map((k) => `<option value="${k}">${rules[k]}</option>`).join('')}</select>
     </div>
     <div class="bt-values">
      <div><span>${t('모델 · 보정 전', 'Model · before')}</span><b id="bt-before"></b></div>
      <div><span>${t('모델 · 보정 후', 'Model · after')}</span><b id="bt-after"></b></div>
      <div><span id="bt-name"></span><b id="bt-other"></b></div>
     </div>
     <div class="bt-box">
       <div class="ch-line"><span>${t('평균제곱 로그오차 · 낮을수록 좋음', 'Mean squared log error · lower is better')}</span>
        <b id="bt-at"></b></div>
       <svg id="bt-chart" role="img" preserveAspectRatio="none"></svg>
       <div class="bt-axis">${t('보정 인원 · 로그 눈금', 'Reference count · log scale')}</div>
     </div>
     <p id="bt-read" role="status"></p>
     <div class="bt-breakdown">
      <h4>${t('모델 오차는 어디서 왔을까?', 'What contributes to model error?')}</h4>
      <div id="bt-bars"></div>
      <p>${t('평균 차이를 줄여도 개인차는 남습니다. 보정 인원이 적으면 그 평균이 불안정해져 오차가 커질 수 있습니다.', 'A smaller average offset still leaves individual variation. A small reference sample adds uncertainty to the offset.')}</p>
     </div>
    </section>
   </section>`;
  }

  function chart(svg, n, k, before, curves, title) {
    const width = Math.max(220, svg.clientWidth),
      height = Math.max(140, svg.clientHeight);
    const left = 40,
      right = width - 16,
      base = height - 25,
      top = 13;
    // Only integer reference counts correspond to an experiment.
    const x = (i) => left + ((right - left) * Math.log(i)) / Math.log(n - 1);
    const all = curves.flatMap((c) => c.values);
    const max = Math.max(before, ...all) * 1.04,
      min = Math.min(before, ...all) * 0.87;
    const y = (v) => top + ((base - top) * (max - v)) / (max - min);
    const line = (x1, y1, x2, y2, c, attr = '') =>
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" ${attr}/>`;
    const label = (a, b, s, c = '#aec6d7', anchor = 'middle') =>
      `<text x="${a}" y="${b}" font-size="11.5" font-weight="550" text-anchor="${anchor}" fill="${c}">${s}</text>`;
    const parts = [];
    for (let i = 0; i <= 3; i++) {
      const v = min + ((max - min) * i) / 3;
      parts.push(
        line(left, y(v), right, y(v), '#243d50'),
        label(left - 7, y(v) + 4, v.toFixed(v < 0.1 ? 3 : 2), '#adc2d4', 'end'),
      );
    }
    // Keep the result legible at both 320px and desktop widths.
    let prev = -100;
    for (const i of [1, 2, 4, 8, 16, 32, 64, n - 1]) {
      if (i > n - 1 || x(i) - prev < 26 || (i < n - 1 && right - x(i) < 24)) continue;
      prev = x(i);
      parts.push(label(prev, base + 18, i), line(prev, base, prev, base + 4, '#536778'));
    }
    parts.push(
      line(left, y(before), right, y(before), pale, 'stroke-width="1.5" stroke-dasharray="2 4"'),
      line(x(k), top, x(k), base, '#8ba9bc77'),
    );
    for (const { values, color, dash } of curves) {
      const path = values.map((v, j) => x(j + 1) + ',' + y(v)).join(' ');
      parts.push(
        `<polyline points="${path}" fill="none" stroke="${color}" stroke-width="2.25" stroke-linejoin="round" ${dash ? 'stroke-dasharray="6 4"' : ''}/>`,
      );
      for (let i = 1; i < n; i++)
        if (i <= 8 || (i & (i - 1)) === 0 || i === n - 1)
          parts.push(`<circle cx="${x(i)}" cy="${y(values[i - 1])}" r="1.8" fill="${color}"/>`);
    }
    for (const { values, color, dash } of curves)
      parts.push(
        `<circle cx="${x(k)}" cy="${y(values[k - 1])}" r="${dash ? 5.7 : 4}" stroke="#091827" stroke-width="1.6" fill="${color}"/>`,
      );
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('aria-label', title);
    svg.innerHTML = parts.join('');
  }
  function bars(t, p, q) {
    const peak = Math.max(p.total, q.total);
    const terms = [
      ['systematic', t('평균 차이의 제곱', 'Squared bias'), '#9eaef5'],
      ['residual', t('개인차', 'Across people'), '#65d5c5'],
      ['cost', t('표본 추출 오차', 'Sampling cost'), '#ffbf7a'],
    ];
    const bar = (r, label) =>
      `<div class="bt-bar"><span>${label}</span><div aria-hidden="true">${terms.map(([key, , color]) => `<i style="background:${color};width:${(100 * r[key]) / peak}%"></i>`).join('')}</div></div>`;
    return (
      bar(p, t('보정 전', 'Before')) +
      bar(q, t('보정 후', 'After')) +
      `<div class="bt-terms">${terms.map(([key, name, color]) => `<span style="--tone:${color}">${name}<b>${fmt(p[key])} → ${fmt(q[key])}</b></span>`).join('')}</div>`
    );
  }

  function create(root, t, download) {
    const host = root.querySelector('#br-transfer'),
      el = (id) => host.querySelector('#bt-' + id);
    const rules = ruleNames(t);
    const slider = el('k'),
      route = el('route'),
      control = el('control'),
      plot = el('chart');
    let k = D.k,
      marker = 0,
      fraction = 1,
      redraw = null,
      pointer = null;
    const current = () => D.routes[route.value];
    const amount = (n) => n + t('명', '');
    const count = (n) => t(n + '명', n + (n === 1 ? ' person' : ' people'));
    function place() {
      const { n } = current(),
        remaining = n - k - 1;
      el('count').textContent = amount(k) + ' / ' + amount(n - 1);
      slider.setAttribute('aria-valuetext', count(k));
      el('set').textContent = t('보정 ' + k + '명', k + ' references');
      el('free').textContent = t('미사용 ' + remaining + '명', remaining + ' unused');
      const dots = el('dots');
      if (dots.childElementCount !== n) {
        dots.innerHTML = '<i></i>'.repeat(n);
        dots.style.setProperty('--cols', Math.ceil(n / Math.ceil(n / 20)));
      }
      for (let j = 1; j < n; j++) dots.children[j].classList.toggle('bt-ready', j <= k);
    }
    function press(group, i) {
      for (const b of host.querySelectorAll('[data-bt^="' + group + '"]'))
        b.setAttribute('aria-pressed', String(b.dataset.bt === group + i));
    }
    function update() {
      const r = current(),
        method = control.value;
      k = slider.valueAsNumber;
      place();
      press('marker', marker);
      press('fraction', fraction === 1 ? 1 : 0);
      const frozen = T.score(r, 'context', k, 0, marker);
      const model = T.score(r, 'context', k, fraction, marker);
      const other = T.score(r, method, k, fraction, marker);
      el('before').textContent = fmt(frozen.total);
      el('after').textContent = fmt(model.total);
      el('other').textContent = fmt(other.total);
      el('name').textContent = rules[method] + t(' · 보정', ' · adj.');
      el('at').textContent = t('보정 ' + count(k), 'k = ' + k);
      el('bars').innerHTML = bars(t, frozen, model);
      const delta = model.total - other.total;
      const pct = Math.abs((100 * delta) / other.total).toFixed(2) + '%';
      const better = delta < 0;
      const contrast = t(
        '모델 오차가 보정한 비교 기준보다 ' + pct + (better ? ' 작습니다.' : ' 큽니다.'),
        'Model error is ' + pct + (better ? ' lower' : ' higher') + ' than the adjusted comparator.',
      );
      const meaning = {
        common: t('비교 기준은 집단의 평균 반응입니다.', 'The comparator uses only the shared response.'),
        carry: t(
          '비교 기준은 30분 값에 이후의 평균 변화를 더합니다.',
          'Carry adds the average change after 30 min.',
        ),
        own: t('비교 기준은 같은 지표의 30분 값만 씁니다.', 'Each marker uses only its own 30 min reading.'),
      }[method];
      const note = el('read');
      note.textContent =
        contrast +
        ' ' +
        (fraction === 1
          ? meaning
          : t('두 방법 모두 평균 차이의 절반만 반영합니다.', 'Both rules apply half of their offset.'));
      note.dataset.lower = String(better);
      const curve = (m, color, dash) => ({
        color,
        dash,
        values: Array.from({ length: r.n - 1 }, (_, i) => T.score(r, m, i + 1, fraction, marker).total),
      });
      const curves = [curve(method, gold, true), curve('context', mint, false)];
      const title = [
        t('보정 전', 'Before') + ' ' + fmt(frozen.total),
        t('보정 후', 'After') + ' ' + fmt(model.total),
        rules[method] + ' ' + fmt(other.total),
        contrast,
      ].join(' · ');
      redraw = () => chart(plot, r.n, k, frozen.total, curves, title);
      redraw();
    }
    function changeRoute() {
      const r = current();
      slider.max = String(r.n - 1);
      slider.value = String(Math.min(k, r.n - 1));
      const amt = count(r.n);
      const method = t(
        amt + ' 중 예측 대상은 보정에서 뺍니다. 가능한 모든 조합의 평균입니다.',
        'Average over all choices among ' + amt + '. The test person never contributes to the offset.',
      );
      el('study').textContent =
        method +
        (route.value.includes('bath')
          ? t(
              ' 바스 두 채혈 부위는 같은 남성 10명입니다.',
              ' Both Bath sites sample the same ten men at rest.',
            )
          : '');
      update();
    }
    function reset() {
      k = D.k;
      marker = 0;
      fraction = 1;
      route.selectedIndex = 0;
      control.value = 'common';
      changeRoute();
    }
    host.addEventListener('click', (e) => {
      const key = e.target.closest('[data-bt]')?.dataset.bt;
      if (!key) return;
      if (key === 'reset') return reset();
      if (key.startsWith('marker')) marker = +key.at(-1);
      else if (key.startsWith('fraction')) fraction = key.endsWith('1') ? 1 : 0.5;
      update();
    });
    slider.addEventListener('input', update);
    control.addEventListener('change', update);
    route.addEventListener('change', changeRoute);
    function scrub(e) {
      if (pointer !== e.pointerId) return;
      const rect = plot.getBoundingClientRect();
      const pos = Math.max(0, Math.min(1, (e.clientX - rect.left - 40) / (rect.width - 56)));
      const v = Math.round((current().n - 1) ** pos);
      if (v !== k) {
        slider.value = String(v);
        update();
      }
    }
    plot.addEventListener('pointerdown', (e) => {
      if (pointer !== null || e.button !== 0) return;
      pointer = e.pointerId;
      plot.setPointerCapture(pointer);
      scrub(e);
    });
    plot.addEventListener('pointermove', scrub);
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
      plot.addEventListener(event, (e) => {
        if (pointer === e.pointerId) pointer = null;
      });
    const resize = new ResizeObserver(() => {
      if (!host.hidden && plot.clientWidth) redraw?.();
    });
    resize.observe(plot);
    return {
      show() {
        if (redraw) redraw();
        else reset();
      },
      exportCSV() {
        download(T.csv(route.value, k, fraction), 'blood-transfer-' + route.value + '.csv');
      },
      dispose() {
        resize.disconnect();
      },
    };
  }
  S.BloodTransferView = Object.freeze({ markup, create });
})(globalThis.HWMStudio);

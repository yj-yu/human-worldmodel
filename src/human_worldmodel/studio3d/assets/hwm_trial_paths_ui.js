/* Public figure audit, conditional on an unverifiable row ordering.
 * The calculator is synthetic. Nothing flows into recruitment or exports. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    { num, signed } = S.TrialCharts;
  const D = S.TrialData.paths;
  const tones = { offset: '#70e4cc', straight: '#91bbf8', restart: '#e5acff', hold: '#ffbd7d' };
  const labels = (t) => ({
    offset: t('150분 갱신', '150 min update'),
    restart: t('150분부터 복귀', 'Return from 150'),
    straight: t('120분부터 복귀', 'Return from 120'),
    hold: t('150분 유지', 'Hold at 150'),
    group: t('집단 중앙값 적용', 'Group forecast'),
  });
  const minutes = [0, 120, 150];
  const example = [140, 280, 230];
  function markup(t) {
    const { offset, ...controls } = labels(t);
    const stat = (title, score, bottom) =>
      `<div><span>${title}</span><strong>${num(score)}</strong><small>${bottom}</small></div>`;
    const score = D.panels.reduce((a, r) => [a[0] + r.within, a[1] + r.n], [0, 0]);
    const cap = t('순서가 달라질 수 있는 묶음 수', 'Maximum pairs out of order');
    const minute = t('분', ' min');
    const measure = (time, i) =>
      `<label for="xp-vp-p-g${time}"><span>${time}${minute}</span><input type="range" id="xp-vp-p-g${time}" min="70" max="400" step="1" value="${example[i]}" aria-label="${time}${minute} · mg/dL"><output for="xp-vp-p-g${time}" id="xp-vp-p-g${time}-read"></output></label>`;
    const at = (d) => t(d + '일', 'Day ' + d);
    return `<div id="xp-vp-paths" hidden>
     <div class="xp-row"><h4>${t('집단의 혈당을 맞히면 한 사람의 혈당도 맞힐까?', 'How much can a good group forecast hide?')}</h4>${V.link('COHORT_PATHS', t('논문과 공개 자료', 'Study and data'))}</div>
     <p>${t('75 g 당부하 후 180분과 240분 혈당의 평균 절대오차입니다. 처음 두 칸은 같은 예측을 집단 중앙값과 개별 측정값에 각각 대조한 결과입니다.', 'Mean absolute glucose error at 180 and 240 minutes after a 75 g glucose challenge. The first two scores compare identical forecasts to group medians and to separate readings.')}</p>
     <div class="vp-readings" id="xp-vp-p-scores">
      ${stat(t('집단 중앙값', 'Group medians'), D.medians, t('6개 · mg/dL', '6 values · mg/dL'))}
      ${stat(t('개별 측정값', 'All readings'), D.group, t('90개 · mg/dL', '90 values · mg/dL'))}
      ${stat(t('순서 가정 시', 'If ordered'), D.conditional, t('묶음별 갱신 · mg/dL', 'Per block · mg/dL'))}
     </div>
     <div class="vp-path-fail"><strong>${t('개인별 검증 기준 미충족', 'Individual check failed')}</strong><span id="xp-vp-p-audit">${t(`공개 표의 순서대로 계산한 혈당 면적은 ${score[1]}개 중 ${score[0]}개만 허용 오차 안에 들었습니다. 마지막 값은 같은 사람의 기록이 이어진다고 가정할 때만 성립합니다.`, `Only ${score[0]} of ${score[1]} glucose areas matched within tolerance. The last score assumes consecutive readings in the published plot belong together. We cannot verify this.`)}</span></div>
     <div class="vp-evidence-grid">
      <section class="vp-path-panel">
       <div class="xp-row"><h4>${t('순서를 바꾸면 결과가 뒤집힐까?', 'Could the ranking change?')}</h4><small>${t('사후 분석', 'Post hoc')}</small></div>
       <p>${t('같은 시기 안에서 180·240분 값을 한 쌍으로 옮겨 봅니다. 세 시기의 45쌍 중 몇 쌍까지 자리 이동을 허용할지 정하세요.', 'Move 180 and 240 minute readings together within each study period. Choose how many of the 45 pairs may change position.')}</p>
       <div class="vp-path-contrast"><span>${offset} −</span>${V.select('vp-p-control', t('비교할 예측식', 'Comparison method'), controls)}</div>
       <div id="xp-vp-p-band" class="vp-path-svg" aria-hidden="true"></div>
       <label class="vp-path-seek"><span>${cap} <output for="xp-vp-p-count" id="xp-vp-p-count-read"></output></span><input type="range" id="xp-vp-p-count" min="0" max="${D.count}" step="1" value="4"></label>
       <div class="vp-path-status" aria-live="polite" aria-atomic="true"><span>${t('가능한 오차 차이', 'Possible MAE difference')}</span><strong id="xp-vp-p-diff"></strong><b id="xp-vp-p-verdict"></b></div>
       <small id="xp-vp-p-bound"></small>
      </section>
      <section class="vp-path-panel vp-path-synthetic">
       <div class="xp-row"><h4>${t('가상 인물의 초기 혈당 바꾸기', 'Change a synthetic glucose curve')}</h4>${V.btn('vp-p-reset', t('초기화', 'Reset'))}</div>
       <p>${t('가상 측정값 세 개로 이후 혈당을 계산합니다. 150분 갱신은 120분부터 시작한 복귀선의 기울기를 유지합니다.', 'Three artificial readings give four late forecasts. The update passes through the new reading at 150 minutes with the slope of the line returning from 120.')}</p>
       <div class="vp-path-inputs">${minutes.map(measure).join('')}</div>
       <div id="xp-vp-p-plot" class="vp-path-svg" aria-hidden="true"></div>
       <div id="xp-vp-p-table" aria-live="polite"></div>
       <small id="xp-vp-p-warning" hidden class="vp-warm">${t('70~400 mg/dL 범위를 벗어난 계산값이 있습니다. * 표시는 식의 한계입니다.', 'A star marks an extrapolation outside 70–400 mg/dL. The simple line can produce implausible values.')}</small>
       <small>${t('이 예시는 모집·약효 모형과 분리되어 있습니다. 개인의 저혈당이나 약효를 판단할 수 없습니다.', 'This example is separate from recruitment and drug simulation. It cannot assess personal risk or treatment effect.')}</small>
      </section>
     </div>
     <details><summary>${t('세 시기별 대조와 단위', 'Period checks and units')}</summary>
      ${V.table(
        [
          t('시기', 'Period'),
          t('면적 일치', 'Areas matched'),
          t('최대 차이', 'Worst gap'),
          '180' + minute + ' MAE',
          '240' + minute + ' MAE',
        ],
        D.panels.map((r) => [
          at(r.day),
          r.within + ' / ' + r.n,
          num(r.worst, 2),
          ...r.error.map((x) => num(x, 2)),
        ]),
      )}
      <small>${t('제2형 당뇨병과 비만이 있는 성인 16명이 참여한 순차 시험입니다. 엠파글리플로진, 두 약 병용, 도르자글리아틴 순입니다. 45개 묶음은 서로 독립적인 45명을 뜻하지 않습니다.', 'One sequential trial enrolled 16 adults with type 2 diabetes and obesity. Periods used empagliflozin, the combination and dorzagliatin in that order. The 45 blocks include repeated visits.')}</small>
      <small>${t(`면적은 0분 기준 순증가분을 사다리꼴로 적분한 값입니다. 그림 1A와 차이가 0.5 mg·h/dL 이하면 일치로 봤습니다. 오른쪽 두 열은 순서를 가정한 오차(mg/dL)입니다. 갱신 예측 ${D.outside}개가 70~400 mg/dL를 벗어났습니다.`, `Net area above time zero uses trapezoids, with a tolerance of 0.5 mg·h/dL against Figure 1A. Both MAEs in mg/dL assume the published order. The update produced ${D.outside} estimates outside 70–400 mg/dL.`)}</small>
      <small>${t('Liu 등, Nature Communications (2026) · 공개 그림 자료를 이용한 재분석 · CC BY 4.0', 'Reanalysis of published figure data from Liu et al., Nature Communications (2026) · CC BY 4.0')}</small>
     </details>
   </div>`;
  }
  const rnd = (x) => +x.toFixed(2);
  function frame(el, top, bottom, ticks, xticks, last, h) {
    const width = Math.max(205, el.clientWidth),
      right = width - 16;
    const x = (v) => rnd(36 + ((right - 36) * v) / last),
      y = (v) => rnd(20 + ((h - 46) * (top - v)) / (top - bottom)),
      coord = (t, v) => x(t) + ',' + y(v);
    const line = (time, v, b, c, tag = '') =>
      `<line x1="${x(time)}" y1="${y(v)}" x2="${x(b)}" y2="${y(c)}" ${tag}/>`;
    const dot = (t, v, color, r = 4) =>
      `<circle cx="${x(t)}" cy="${y(v)}" fill="${color}" r="${r}" stroke="#091a26" stroke-width="1.5"/>`;
    const text = (left, up, label, anchor = 'middle') =>
      `<text x="${left}" y="${up}" text-anchor="${anchor}">${label}</text>`;
    const axes =
      ticks
        .map(
          (v) =>
            line(0, v, last, v, `stroke="${v ? '#264256' : '#91aabd'}"`) +
            text(x(0) - 7, y(v) + 3, num(v, 0), 'end'),
        )
        .join('') + xticks.map((v) => text(x(v), h - 7, v)).join('');
    function paint(back, front) {
      el.innerHTML = `<svg width="100%" height="${h}" viewBox="0 0 ${width} ${h}" fill="#b1c9d9" font-size="11">${back}${axes}${front}</svg>`;
    }
    return { x, y, width, coord, line, dot, text, paint };
  }
  function band(el, stress, m, t) {
    const { min: lo, max: hi } = stress;
    const step = lo.at(-1) < -40 ? 20 : 10;
    const top = Math.max(0, Math.ceil(hi.at(-1) / step) * step);
    const bottom = Math.floor(lo.at(-1) / step) * step;
    const ticks = Array.from({ length: 1 + (top - bottom) / step }, (_, k) => bottom + k * step);
    const { x, text, coord, line, dot, paint } = frame(
      el,
      top,
      bottom,
      ticks,
      [0, 5, 10, 20, 30, 40, 45],
      D.count,
      207,
    );
    const strip = (z, i) => coord(i, z);
    const start = lo.map(strip),
      end = hi.map(strip);
    const fill = `<polygon points="${[...start, ...end.slice().reverse()].join(' ')}" fill="#61c4eb" opacity=".18"/>`;
    const tone = hi[m] >= 0 ? '#ffbd7d' : tones.offset;
    const edges = [start, end]
      .map((p) => `<polyline points="${p.join(' ')}" stroke="#84bae9" stroke-width="1.7" fill="none"/>`)
      .join('');
    const cursor =
      line(m, top, m, bottom, 'stroke="#a3bfcd" stroke-dasharray="3 3"') +
      line(m, lo[m], m, hi[m], `stroke="${tone}" stroke-width="3"`) +
      dot(m, lo[m], tone) +
      dot(m, hi[m], tone);
    paint(
      fill,
      edges +
        cursor +
        text(x(0), 11, 'Δ MAE · mg/dL', 'start') +
        text(x(D.count), 11, t('최대 이동 수', 'Max displaced'), 'end'),
    );
  }
  function forecast([first, start, last]) {
    const times = [180, 240],
      shift = (first - start) / 120;
    return {
      offset: times.map((t) => last + shift * (t - 150)),
      straight: times.map((t) => start + shift * (t - 120)),
      restart: times.map((t) => last + ((first - last) * (t - 150)) / 90),
      hold: times.map(() => last),
    };
  }
  function examplePlot(el, levels, predictions, t) {
    const all = [...levels, ...Object.values(predictions).flat()];
    const bottom = Math.min(0, Math.floor(Math.min(...all) / 100) * 100);
    const top = Math.max(200, Math.ceil(Math.max(...all) / 100) * 100);
    const step = top - bottom > 500 ? 200 : 100;
    const ticks = Array.from({ length: 1 + Math.floor((top - bottom) / step) }, (_, k) => bottom + step * k);
    const { x, y, text, line, dot, paint } = frame(
      el,
      top,
      bottom,
      ticks,
      el.clientWidth < 320 ? [0, 120, 180, 240] : [0, 120, 150, 180, 240],
      240,
      153,
    );
    const ribbon = `<rect x="${x(150)}" y="${y(top)}" width="${x(240) - x(150)}" height="${y(bottom) - y(top)}" fill="#174155" opacity=".48"/>`;
    const marker = line(150, top, 150, bottom, 'stroke="#86a9b9" stroke-dasharray="4 3"');
    const draw = (key) => {
      const color = tones[key],
        start = key === 'straight' ? 120 : 150;
      const q = predictions[key],
        v = start === 120 ? levels[1] : levels[2];
      return (
        line(
          start,
          v,
          240,
          q[1],
          `stroke="${color}" stroke-width="${key === 'offset' ? 2.5 : 1.6}" ${key === 'offset' ? '' : 'stroke-dasharray="4 3"'}`,
        ) + q.map((value, i) => dot(180 + 60 * i, value, color, key === 'offset' ? 4 : 3.5)).join('')
      );
    };
    const marks = levels.map((g, i) => dot(minutes[i], g, '#ebf9ff', 4.5)).join('');
    paint(
      ribbon,
      marker +
        ['hold', 'straight', 'restart', 'offset'].map(draw).join('') +
        marks +
        text(x(0), 11, 'mg/dL', 'start') +
        text(x(240), 11, t('경과 시간 · 분', 'Elapsed min'), 'end'),
    );
  }
  function create({ node, t, on, signal }) {
    const el = (id) => node('p-' + id);
    const write = (key, v) => {
      el(key).textContent = v;
    };
    const methods = labels(t);
    const maxPairs = D.count;
    const controls = minutes.map((v) => el('g' + v));
    function update() {
      const m = el('count').valueAsNumber;
      const c = el('control').value;
      const s = D.sensitivity[c];
      const tip = s.first_nonnegative;
      write('count-read', m + ' / ' + maxPairs);
      el('count').setAttribute('aria-valuetext', t(`최대 ${m}쌍`, `Up to ${m} pairs`));
      const possible = s.max[m] >= 0;
      const diff = el('diff');
      diff.classList.toggle('vp-warm', possible);
      const range = s.min[m] === s.max[m] ? signed(s.min[m]) : signed(s.min[m]) + ' … ' + signed(s.max[m]);
      write('diff', range + ' mg/dL');
      write(
        'verdict',
        possible
          ? t('어떤 순서에서는 갱신의 오차가 더 큽니다.', 'The update can have a larger error.')
          : t('이 범위에서는 갱신의 오차가 더 작습니다.', 'The update has less error throughout this range.'),
      );
      const note =
        tip === null
          ? t('45쌍을 모두 옮겨도 순위가 유지됩니다.', 'The ranking holds even with all pairs free to move.')
          : t(`${tip}쌍부터 역전이 가능합니다.`, `The first possible reversal is at ${tip} pairs.`);
      write(
        'bound',
        note +
          ' ' +
          t(
            '두 방법에 같은 순서를 적용한 최솟값과 최댓값입니다. 음수는 갱신 쪽이 유리합니다. 실제로 연결이 잘못된 수나 확률은 알 수 없습니다.',
            'Both methods use the same ordering. Negative differences favor the update. These bounds do not estimate actual errors in pairing or their probability.',
          ),
      );
      band(el('band'), s, m, t);
    }
    function demo() {
      const levels = controls.map((u, i) => {
        const v = u.valueAsNumber;
        write('g' + minutes[i] + '-read', v);
        return v;
      });
      const result = forecast(levels);
      let caution = false;
      function fmt(x) {
        const bad = x < 70 || x > 400;
        if (bad) caution = true;
        return num(x) + (bad ? ' *' : '');
      }
      const rows = Object.entries(result).map(([k, ys]) => [
        `<i style="--dot:${tones[k]}"></i>${methods[k]}`,
        ...ys.map(fmt),
      ]);
      const min = t('분', ' min');
      el('table').innerHTML = V.table(['mg/dL', '180' + min, '240' + min], rows);
      el('warning').hidden = !caution;
      examplePlot(el('plot'), levels, result, t);
    }
    function redraw() {
      if (el('band').clientWidth) {
        update();
        demo();
      }
    }
    on(el('control'), 'change', update);
    on(el('count'), 'input', update);
    controls.forEach((input) => on(input, 'input', demo));
    on(el('reset'), 'click', () => {
      controls.forEach((u, i) => {
        u.value = example[i];
      });
      demo();
    });
    const size = new ResizeObserver(redraw);
    size.observe(el('band'));
    size.observe(el('plot'));
    signal.addEventListener('abort', () => size.disconnect(), { once: true });
    return redraw;
  }
  S.TrialPathsUI = Object.freeze({ create, markup, forecast });
})(globalThis.HWMStudio);

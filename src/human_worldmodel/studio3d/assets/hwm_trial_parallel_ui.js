/* Parallel randomization shares the cohort's immutable inputs.
 * Personal edits and registration evidence are never assignment data. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    P = S.TrialParallel;
  const { num, id, signed } = S.TrialCharts;
  const { max, min, floor, round } = Math;
  const btn = (k, s, attrs) => V.btn('vp-' + k, s, attrs);
  const select = (k, label, fields) => `<label>${label}${V.select('vp-' + k, label, fields)}</label>`;
  const metric = (k, label, unit) =>
    `<div><span>${label}</span><strong id="xp-vp-${k}"></strong><small>${unit}</small></div>`;
  function markup(t) {
    const pp = t('%p', 'pp');
    return `<section class="xp-card vp-pane" id="xp-vp-parallel" hidden>
   <div class="xp-row"><div><h3>${t('무작위 배정', 'Random allocation')}</h3><small id="xp-vp-random-info"></small></div>${btn('r-recruit', t('모집 설정', 'Recruitment'))}</div>
   <div class="vp-fields">
    ${select('r-count', t('시험군 구성', 'Comparison'), { three: t('위약 · 10 · 25 mg', 'Placebo · 10 · 25 mg'), two: t('위약 · 선택 용량', 'Placebo · selected arm') })}
    ${select('r-scheme', t('배정 방식', 'Randomization'), { simple: t('단순 균형 배정', 'Balanced'), 'age-sex': t('연령 × 성별 층화', 'Age × sex strata'), 'renal-glucose': t('eGFR × HbA1c 층화', 'eGFR × HbA1c strata') })}
    <label><span>${t('배경 변동 SD', 'Background SD')} · <output id="xp-vp-r-sd-label" for="xp-vp-r-sd"></output></span>
    <input type="range" id="xp-vp-r-sd" min="0" max="2" step=".05" value=".6" aria-label="${t('배경 변화 표준편차', 'SD of background change')}"></label>
   </div>
   <div id="xp-vp-r-error" class="vp-alert" role="alert" hidden></div>
   <div id="xp-vp-r-results">
    <div class="vp-r-switch"><b>${t('HbA1c 차이', 'HbA1c contrast')}</b><select id="xp-vp-r-contrast" aria-label="${t('비교할 두 군', 'Choose arms')}"></select></div>
    <div class="vp-readings">
      ${metric('r-realized', t('이번 배정', 'This draw'), pp)}
      ${metric('r-paired', t('전체 짝비교', 'All paired'), pp)}
      ${metric('r-spread', t('배정 표준편차', 'Allocation SD'), pp)}
    </div>
    <div class="vp-r-graph">
      <div class="xp-row"><b>${t('같은 사람들로 400번 배정', '400 allocations of this cohort')}</b><small>${t('주황 · 이번 배정　점선 · 짝비교', 'Orange · draw　Dashed · paired')}</small></div>
      <div id="xp-vp-r-plot" class="vp-plot" role="img"></div>
      <div class="vp-seek">${btn('r-next', t('다시 배정', 'Next draw'))}<input type="range" id="xp-vp-r-draw" aria-label="${t('배정 번호', 'Allocation number')}" min="1" max="400" value="1" step="1"><small id="xp-vp-r-number"></small></div>
      <small id="xp-vp-r-range"></small>
    </div>
    <p class="vp-note" id="xp-vp-r-order"></p>
    <div class="xp-row"><b>${t('배정된 사람들의 특성', 'Assigned participants')}</b>${btn('r-export', t('배정 CSV', 'Allocation CSV'))}</div>
    <div id="xp-vp-r-table"></div>
    <div class="xp-row vp-selected"><b id="xp-vp-r-person"></b>${btn('r-body', t('3D로 보기', 'Show in 3D'))}</div>
    <small id="xp-vp-r-blocks"></small>
   </div>
   <small>${t('사람과 반응은 고정하고 어느 군에 들어가는지만 바꿉니다. 표시 범위는 이 집단을 재배정한 결과입니다. 실제 임상 신뢰구간이나 성공 확률과 다릅니다.', 'Only assignments change. People and their responses stay fixed. Ranges describe reallocations of this cohort. They cannot establish clinical uncertainty or success probabilities.')}</small>
   <details><summary>${t('배경 변동과 비교 기준', 'Background variation and assumptions')}</summary>
    <p>${t('배경 변화는 개인마다 하나씩 뽑은 평균 0의 정규 변동이며 그 사람의 모든 조건에 똑같이 더합니다. 0주에는 0입니다. 기본 SD 0.60%p는 12주 시험의 위약군 271명에서 관측한 HbA1c 변화의 표준편차입니다. 다른 기간과 집단에 적용하는 것은 가정입니다.', 'One mean-zero normal background change per participant is shared across potential outcomes, set to zero at week 0. Default SD 0.60 pp comes from HbA1c changes among 271 placebo participants at week 12. Using it elsewhere is hypothetical.')}</p>
    <p>${t('짝비교는 전원이 두 조건을 모두 거쳤을 때의 모형 평균 차이입니다. 층별 배정은 각 층의 평균에 원래 인원 비율로 가중치를 줍니다.', 'Paired means use both potential outcomes for everyone. Stratified comparisons weight each stratum by its original share of participants.')}</p>
    ${V.link('NCT01370005', 'NCT01370005')}
   </details>
  </section>`;
  }
  function graph(el, v, value, t) {
    const w = el.clientWidth,
      h = el.clientHeight;
    if (w < 100 || h < 60) return;
    const vals = v.values,
      low = min(v.paired, ...vals),
      high = max(v.paired, ...vals),
      pad = max(0.015, (high - low) * 0.045);
    const width = high - low + 2 * pad,
      N = w < 400 ? 21 : 33;
    // Put the zero reference between bins whenever the range crosses it.
    const span = width / N,
      shift = low < 0 && high > 0 ? Math.round((low - pad) / span) * span - (low - pad) : 0;
    const lo = low - pad + shift,
      hi = lo + width;
    const counts = new Array(N).fill(0);
    for (const z of vals) counts[floor((N * (z - lo)) / (hi - lo))]++;
    const top = max(...counts),
      bottom = h - 24,
      L = 33,
      R = w - 8,
      step = (R - L) / N;
    const x = (z) => L + ((R - L) * (z - lo)) / (hi - lo);
    const mark = (z, color, dashed = '') =>
      `<line x1="${x(z)}" x2="${x(z)}" y1="7" y2="${bottom}" stroke="${color}" stroke-width="2" ${dashed}/>`;
    const bar = counts
      .map((c, i) => {
        const height = ((bottom - 18) * c) / top;
        return `<rect x="${L + i * step + 1}" width="${step - 2}" y="${bottom - height}" height="${height}" rx="2" fill="${lo + ((i + 0.5) * (hi - lo)) / N > 0 ? '#86a3d8' : '#3caaab'}"/>`;
      })
      .join('');
    const zero = lo < 0 && hi > 0 ? mark(0, '#658199') : '';
    const center = lo < 0 && hi > 0 && x(0) > L + 50 && x(0) < R - 50 ? 0 : (lo + hi) / 2;
    const ticks = [lo, center, hi]
      .map(
        (z, i) =>
          `<text x="${x(z)}" y="${h - 6}" text-anchor="${['start', 'middle', 'end'][i]}">${num(z, 2)}</text>`,
      )
      .join('');
    const guide = [0, round(top / 2), top]
      .map((c) => {
        const y = bottom - ((bottom - 18) * c) / top;
        return `<path stroke="#223b4e" d="M${L} ${y}H${R}"/><text x="${L - 5}" y="${y + 4}" text-anchor="end">${c}</text>`;
      })
      .join('');
    el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${guide}${bar}${zero}${mark(v.paired, '#f1f9ff', 'stroke-dasharray="3 3"')}${mark(value, '#ffb964')}${ticks}<path d="M${x(value) - 5},4h10l-5,6z" fill="#ffb964"/></svg>`;
    el.setAttribute(
      'aria-label',
      t('400회 배정, 이번 차이 ', '400 draws, selected difference ') +
        signed(value, 3) +
        t('%p, 전체 짝비교 ', ' pp, paired ') +
        signed(v.paired, 3) +
        t('%p', ' pp'),
    );
    return (clientX) => {
      const mouse = clientX - el.getBoundingClientRect().left;
      let best = 0;
      for (let i = 1; i < vals.length; i++)
        if (Math.abs(mouse - x(vals[i])) < Math.abs(mouse - x(vals[best]))) best = i;
      return best + 1;
    };
  }
  function create({ node, t, bind, listen, show, val, set, write, html, draw, openPage, download, signal }) {
    const pp = t('%p', 'pp');
    const dose = (d) => (+d ? d + ' mg' : t('위약', 'Placebo'));
    let peopleRef,
      plan,
      trial,
      armed,
      signature,
      data,
      key,
      drawNo = 1,
      requestedSD = +val('r-sd'),
      option,
      pick,
      estimate;
    function settings() {
      return {
        count: val('r-count') === 'three' ? 3 : 2,
        scheme: val('r-scheme'),
        sd: +val('r-sd'),
        draw: drawNo,
      };
    }
    function plot() {
      if (trial && option && node('r-plot').clientWidth) pick = graph(node('r-plot'), option, estimate, t);
    }
    function render(people, sim, design, protocol, index) {
      node('r-sd').disabled = !protocol.weeks;
      set('r-sd', protocol.weeks ? requestedSD : 0);
      const { count, scheme, sd } = settings();
      const n = people.length;
      const three = count === 3;
      show('r-schedule', three);
      write('random-info', `n=${n} · ${t('시드', 'Seed')} ${design.seed} · ${protocol.weeks}${t('주', 'w')}`);
      set('r-draw', drawNo);
      write('r-sd-label', num(sd, 2) + ' ' + pp);
      const invalid = (msg) => {
        show('r-results', false);
        show('r-error', true);
        write('r-error', msg);
        trial = null;
        plan = null;
        option = null;
        return null;
      };
      if (n < count)
        return invalid(
          t(
            `이 설계에는 ${count}명 이상이 필요합니다. 모집 인원을 늘리세요.`,
            `Recruit at least ${count} participants for this design.`,
          ),
        );
      if (!plan || peopleRef !== people || plan.scheme !== scheme || plan.count !== count) {
        try {
          plan = P.layout(people, design.seed, count, scheme);
        } catch (e) {
          if (e.message !== 'block') throw e;
          return invalid(
            t(
              `각 층에 최소 ${count}명이 필요합니다. 모집 인원을 늘리거나 단순 배정을 선택하세요.`,
              `Each nonempty stratum needs ${count} participants. Increase enrollment or choose balanced allocation.`,
            ),
          );
        }
        peopleRef = people;
        trial = null;
        data = null;
      }
      show('r-results', true);
      show('r-error', false);
      const sig = JSON.stringify([protocol, sd]);
      if (!trial || armed !== sim || signature !== sig) {
        trial = P.evaluate(plan, sim.rows, protocol, sd);
        signature = sig;
        armed = sim;
        data = null;
        const keys = Object.keys(trial.contrasts);
        if (!keys.includes(key)) key = three ? '25-10' : keys[0];
        html(
          'r-contrast',
          keys
            .map((k) => {
              const [a, b] = k.split('-');
              return `<option value="${k}">${dose(a)} − ${dose(b)}</option>`;
            })
            .join(''),
        );
        set('r-contrast', key);
      }
      if (!data || data.draw !== drawNo) data = { draw: drawNo, ...trial.sample(drawNo) };
      const assigned = data.assigned[index],
        amount = trial.doses[assigned];
      option = trial.contrasts[key];
      estimate = data.estimates[key];
      write('r-realized', signed(estimate, 3));
      write('r-paired', signed(option.paired, 3));
      write('r-spread', num(option.allocation_sd, 3));
      write('r-number', drawNo + ' / ' + P.draws);
      const [a, median, b] = option.p025_p50_p975;
      write(
        'r-range',
        t('재배정 중앙 95%', 'Middle 95% of draws') +
          ' · ' +
          num(a, 3) +
          ' ~ ' +
          num(b, 3) +
          ' ' +
          pp +
          '　' +
          t('중앙값', 'Median') +
          ' ' +
          num(median, 3),
      );
      const pos = option.positive;
      write(
        'r-order',
        !protocol.weeks
          ? t('0주에는 모든 조건의 변화가 0입니다.', 'All changes start at zero in week 0.')
          : key === '25-10'
            ? t(
                `400회 중 ${pos}회는 25 mg군의 평균 감소폭이 10 mg군보다 작았습니다. 같은 가상 인물의 반응이 일정해도 두 군의 구성이 달라지면 순서가 바뀔 수 있습니다.`,
                `In ${pos} of 400 draws, mean lowering was smaller with 25 than 10 mg. Different people in each arm can change the ordering even with fixed individual responses.`,
              )
            : t(
                `400회 중 ${pos}회는 시험군의 평균 HbA1c 변화가 위약군보다 컸습니다. 양수는 혈당 감소에 덜 유리한 방향입니다.`,
                `In ${pos} of 400 draws, the active arm had a more positive mean HbA1c change than placebo. A positive difference indicates less lowering.`,
              ),
      );
      const armTable = (label, k, d, scale = 1) => [
        label,
        ...trial.doses.map((dose) => num(data.arms[dose][k] * scale, d)),
      ];
      html(
        'r-table',
        V.table(
          [t('평균', 'Means'), ...trial.doses.map(dose)],
          [
            armTable('n', 'n', 0),
            armTable(t('연령', 'Age'), 'age', 1),
            armTable(t('여성 · %', 'Female · %'), 'female', 1, 100),
            armTable('eGFR', 'egfr', 1),
            armTable(t('초기 HbA1c · %', 'Initial HbA1c · %'), 'a1c', 2),
            armTable('Δ HbA1c · ' + pp, 'mean_change_pp', 3),
          ],
        ),
      );
      write(
        'r-person',
        id(people[index].id) +
          ' · ' +
          dose(amount) +
          ' · Δ HbA1c ' +
          signed(trial.y[assigned][index]) +
          ' ' +
          pp,
      );
      const note =
        scheme === 'simple'
          ? t('각 군 인원 차이는 최대 1명입니다.', 'Arm sizes differ by at most one.')
          : scheme === 'age-sex'
            ? t(
                '20~44세, 45~64세, 65~79세와 성별로 층을 나눕니다.',
                'Strata use ages 20–44, 45–64, 65–79 and recorded sex.',
              )
            : t(
                'eGFR 60과 초기 HbA1c 8.5%를 기준으로 층을 나눕니다.',
                'Strata use eGFR 60 and initial HbA1c 8.5% cutoffs.',
              );
      write(
        'r-blocks',
        note +
          ' ' +
          t('층별 인원', 'Stratum sizes') +
          ' · ' +
          plan.groups.map((b) => b.ids.length).join(' / '),
      );
      plot();
      return { amount, label: dose(amount) };
    }
    listen('r-plot', 'click', (event) => {
      if (!trial || !pick) return;
      drawNo = pick(event.clientX);
      draw();
    });
    node('r-plot').title = t(
      '그래프를 눌러 가까운 배정을 선택하세요. 세로축은 횟수입니다.',
      'Click to select the closest draw. The vertical axis counts assignments.',
    );
    bind('r-recruit', () => openPage('design'));
    bind('r-next', () => {
      drawNo = (drawNo % P.draws) + 1;
      draw();
    });
    bind('r-body', () => node('view').scrollIntoView({ block: 'start' }));
    listen('r-contrast', 'change', () => {
      key = val('r-contrast');
      draw();
    });
    listen('r-draw', 'input', () => {
      drawNo = +val('r-draw');
      draw();
    });
    for (const k of ['r-scheme', 'r-count']) listen(k, 'change', draw);
    listen('r-sd', 'input', () => {
      if (!node('r-sd').disabled) requestedSD = +val('r-sd');
      draw();
    });
    const observer = new ResizeObserver(plot);
    observer.observe(node('r-plot'));
    signal.addEventListener('abort', () => observer.disconnect(), { once: true });
    return {
      render,
      three: () => val('r-count') === 'three',
      save(design, protocol) {
        if (trial)
          download(
            P.csv(design, protocol, settings()),
            'hwm-synthetic-assignment-' + design.seed + '-' + drawNo + '.csv',
          );
      },
      dispose() {
        observer.disconnect();
        plan = null;
        trial = null;
        peopleRef = null;
        armed = null;
        data = null;
        option = null;
        pick = null;
      },
    };
  }
  S.TrialParallelUI = Object.freeze({ markup, create });
})(globalThis.HWMStudio);

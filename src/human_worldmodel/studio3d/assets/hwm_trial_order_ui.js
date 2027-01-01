/* Two synthetic people under the same sampling schedule. B is another
 * enrolled profile. Temporary edits to A never modify or replace B. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    T = S.Trial,
    L = S.TrialLevels,
    C = S.TrialCharts;
  const { num } = C,
    hours = L.hours.slice(2),
    samples = [2, 6];
  const key = (k) => 'vp-o-' + k;
  const btn = (k, label, attr) => V.btn(key(k), label, attr);
  const pct = (x) => num(x * 100) + '%';
  function tabs(t) {
    return `<div class="xp-row">${V.group(key('mode'), { one: t('한 명의 농도', 'Single profile'), two: t('두 사람 비교', 'Compare two') })}${V.link('COHORT_LEVELS', t('근거', 'Sources'))}</div>
  <h4 id="xp-vp-l-title"></h4>`;
  }
  function markup(t) {
    const table = hours
      .map(
        (h) =>
          `<button class="vp-o-row" type="button" data-xp-vp-o-focus="${h}"><span>${h}</span><b id="xp-vp-o-a-${h}"></b><b id="xp-vp-o-b-${h}"></b><i aria-hidden="true"><em id="xp-vp-o-bar-${h}"></em></i><strong id="xp-vp-o-p-${h}"></strong></button>`,
      )
      .join('');
    return `<div class="vp-alert" id="xp-vp-o-empty" hidden>${t('두 명 이상이 필요합니다. 모집 인원이나 선별 조건을 바꾸세요.', 'Two participants are needed. Change recruitment or screening criteria.')}</div>
 <section class="vp-o-panel" id="xp-vp-order" hidden>
   <div class="vp-o-picker">
    <div class="xp-row">
     <div class="xp-tools">${btn('prev', '‹', `aria-label="${t('이전 비교 대상', 'Previous comparator')}"`)}<b id="xp-vp-o-peer"></b>${btn('next', '›', `aria-label="${t('다음 비교 대상', 'Next comparator')}"`)}</div>
     ${btn('swap', t('A와 B 바꾸기', 'Swap A and B'))}
    </div>
    <small id="xp-vp-o-traits"></small>
    <input id="xp-vp-o-index" autocomplete="off" type="range" min="1" max="2" step="1" aria-label="${t('모집 집단에서 비교 대상 B 선택', 'Choose B from the current cohort')}">
    <small id="xp-vp-o-edit" hidden>${t('A의 편집값을 보존합니다. 원본 복원 후 A와 B를 바꿀 수 있습니다.', 'Edits to A stay here. Restore the original profile to enable swapping.')}</small>
    <div class="vp-l-inputs">${samples.map((h) => `<label class="vp-adjust"><span>${h} h</span><input id="xp-vp-o-${h}" type="range" min="50" max="150" step="1" value="100" autocomplete="off" aria-label="B · ${h} h · ${t('가상 채혈값 배율', 'Mock sample scale')} (%)"><output id="xp-vp-o-out-${h}" for="xp-vp-o-${h}"></output></label>`).join('')}</div>
   </div>
   <div class="vp-o-summary">
    <div class="xp-row"><h4>${t('다음 측정값이 더 높을 쪽은?', 'Which future reading will be higher?')}</h4><small>${t('혈장 · ng/mL', 'Plasma · ng/mL')}</small></div>
    <div class="vp-o-row"><span>h</span><b>A</b><b>B</b><span>50%</span><span>A &gt; B</span></div>
    ${table}
    <div class="vp-o-focus">
     <div><small id="xp-vp-o-time"></small><strong id="xp-vp-o-chance"></strong></div>
     <div><small>${t('농도비 A/B · 중앙 80%', 'Ratio A/B · middle 80%')}</small><b id="xp-vp-o-ratio"></b><small id="xp-vp-o-interval"></small></div>
    </div>
    <small id="xp-vp-o-baseline"></small>
   </div>
   <small id="xp-vp-o-info"></small>
   <div class="vp-alert" id="xp-vp-o-warning" hidden></div>
   <small>${t('독립적인 두 모의 측정값을 비교합니다. 3D 인체는 A입니다. 곡선은 각 한 경로이고 표는 시점별 기하평균입니다. 이 확률로 개인 약효나 복용량을 정할 수 없습니다.', 'Compares two independent simulated readings. The body depicts A. Each curve follows one path, while the table shows geometric means. These probabilities cannot guide treatment or dosing.')}</small>
   <div class="vp-o-check">
     <div class="xp-row"><h4>${t('실제로 순서를 맞혔을까?', 'Did the ranking hold up?')}</h4>
      ${V.select(key('study'), t('실측 대조 구간', 'Observed comparison'), { all: t('모든 시점', 'All times'), ...Object.fromEntries(hours.map((h) => ['h' + h, h + ' h'])), evening: t('저녁 자료', 'Evening'), morning: t('오전 자료', 'Morning') })}</div>
     <div id="xp-vp-o-results"></div>
     <p id="xp-vp-o-evidence"></p>
     <details><summary>${t('확률 오차와 연구의 한계', 'Probability error and study limits')}</summary>
      <p>${t('브라이어 점수는 예측 확률과 실제 순서(0 또는 1)의 제곱 차이 평균입니다. 작을수록 좋고, 매번 50%라면 0.25입니다.', 'The Brier score averages squared errors between the probability and observed order (0 or 1). Lower is better. Always predicting 50% gives 0.25.')}</p>
      <p>${t('같은 16명의 저녁과 오전 자료를 따로 비교합니다. 각 시점과 기간의 120쌍은 같은 사람을 반복 사용합니다. 이 연구에서는 개인별 인구 특성을 쓰지 않았습니다.', 'The same 16 volunteers contributed both periods. Each set of 120 pairs at one time in one period reuses people. This evaluation used no individual demographics.')}</p>
      <p>${t('연구 내 보정은 비교하는 두 사람의 자료를 모두 빼고 나머지 14명으로 오차 폭을 추정했습니다. 이 결과는 위의 가상 인물에게 적용하지 않습니다.', 'For local calibration we excluded both visits before estimating uncertainty on the other 14. No fitted study parameters enter the simulator above.')}</p>
      <p id="xp-vp-o-over"></p>
     </details>
   </div>
 </section>`;
  }
  function create({
    node,
    bind,
    listen,
    toggle,
    mark,
    write,
    show,
    set,
    val,
    t,
    draw,
    seek,
    context,
    choose,
    order,
    signal,
  }) {
    let two = order,
      people,
      peer = 0,
      bank,
      summary,
      partner,
      swapping,
      frame = 0;
    const original = () => samples.forEach((h) => set('o-' + h, 100));
    function release() {
      cancelAnimationFrame(frame);
      partner = summary = bank = people = swapping = null;
    }
    signal.addEventListener('abort', release, { once: true });
    function reset() {
      original();
      cancelAnimationFrame(frame);
      summary = bank = partner = null;
    }
    function toPosition(i, a) {
      return i < a ? i + 1 : i;
    }
    function setPeer(pos) {
      const { index, people: pool } = context();
      const count = pool.length - 1;
      if (count < 1) return;
      const next = (pos - 1 + count) % count;
      const chosen = next < index ? next : next + 1;
      if (chosen === peer) return;
      peer = chosen;
      reset();
      draw();
    }
    bind('o-prev', () => setPeer(+val('o-index') - 1));
    bind('o-next', () => setPeer(+val('o-index') + 1));
    function schedule(fn) {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!signal.aborted && !node('levels').hidden && !node('individual').hidden && !node('order').hidden)
          fn();
      });
    }
    listen('o-index', 'input', () => schedule(() => setPeer(+val('o-index'))));
    for (const h of samples) listen('o-' + h, 'input', () => schedule(draw));
    bind('o-swap', () => {
      const { index, edited } = context();
      if (edited || !node('edit-error').hidden || !partner) return;
      swapping = { peer: index, values: samples.map((h) => [h, val('l-' + h), val('o-' + h)]) };
      choose(peer);
    });
    toggle('o-mode', (v) => {
      cancelAnimationFrame(frame);
      two = v === 'two';
      draw();
    });
    toggle('o-focus', (v) => {
      set('minute', 60 * Number(v));
      seek();
    });
    function prepare() {
      const { people: pool, index, edited } = context();
      if (people !== pool) {
        people = pool;
        reset();
        peer = (index + 1) % pool.length;
      }
      if (swapping) {
        peer = swapping.peer;
        for (const [h, a, b] of swapping.values) {
          set('l-' + h, b);
          set('o-' + h, a);
        }
        swapping = null;
      } else if (peer === index) {
        reset();
        peer = (index + 1) % pool.length;
      }
      const available = two && pool.length > 1;
      show('order', available);
      show('o-empty', two && !available);
      show('l-alone', !available);
      mark('o-mode', two ? 'two' : 'one');
      const label = C.id(pool[index].id) + (edited ? ' *' : '');
      write(
        'l-title',
        available
          ? t('두 사람의 혈장 농도 비교', 'Comparing two plasma profiles')
          : t('채혈하면 이후 농도를 더 잘 알 수 있을까?', 'Can an early sample improve a forecast?'),
      );
      write(
        'l-desc',
        (available ? 'A · ' + label + ' · ' : '') +
          t(
            '각 가상 원본의 농도를 100%로 둡니다. 단위는 ng/mL입니다.',
            '100% equals each simulated reference in ng/mL.',
          ),
      );
      if (!available) {
        partner = null;
        return;
      }
      const q = pool[peer];
      const locked = edited || !node('edit-error').hidden;
      node('o-swap').disabled = locked;
      show('o-edit', locked);
      for (const k of ['prev', 'next', 'index']) node('o-' + k).disabled = pool.length === 2;
      node('o-index').max = pool.length - 1;
      set('o-index', toPosition(peer, index));
      node('o-index').setAttribute('aria-valuetext', C.id(q.id));
      write('o-peer', 'B · ' + C.id(q.id));
      write(
        'o-traits',
        `${q.age}${t('세', 'y')} · ${q.female ? t('여성', 'Female') : t('남성', 'Male')} · BMI ${num(q.bmi)} · eGFR ${num(q.egfr)}`,
      );
    }
    function study() {
      const data = S.TrialData.ordering,
        key = val('o-study');
      const row = key === 'all' ? data.all : data.periods[key] || data.hours[key.slice(1)];
      const labels = [
        t('2시간만', '2 h only'),
        t('6시간 비례식', 'Scale at 6 h'),
        t('6시간만', '6 h only'),
        t('2 + 6시간', '2 + 6 h'),
        t('연구 내 보정', 'Local fit'),
      ];
      node('o-results').innerHTML = V.table(
        [t('자료', 'Input'), t('브라이어 ↓', 'Brier ↓'), t('순서 일치율', 'Concordance')],
        labels.map((v, i) => [v, num(row.brier[i], 4), pct(row.concordance[i])]),
      );
      write(
        'o-evidence',
        t(
          '건강인 16명의 실측값에서 2회 채혈 모형의 확률 오차는 6시간 비례식보다 전체적으로 컸습니다. 24시간만 보면 오차가 작아졌지만 절대 농도는 과대추정했습니다.',
          'In 16 healthy adults, using both readings gave larger probability errors overall than scaling from 6 h. At 24 h errors in ordering fell, yet absolute concentrations were overestimated.',
        ),
      );
      const { n, frequency, confidence } = data.high;
      write(
        'o-over',
        t(
          `2회 채혈로 한쪽이 더 높을 확률을 90% 이상으로 본 ${n}건의 평균 확신도는 ${pct(confidence)}였고, 실제로 순서를 맞힌 비율은 ${pct(frequency)}였습니다. 같은 사람의 여러 시점을 포함합니다.`,
          `Across ${n} comparisons with ≥90% confidence for either direction using both inputs, mean confidence was ${pct(confidence)} and the order was correct ${pct(frequency)} of the time. These include repeated observations.`,
        ),
      );
    }
    listen('o-study', 'change', study);
    function render(cfg, noise, mode, a, levels, view, readings) {
      if (node('order').hidden) return;
      const q = people[peer],
        { seed } = context().design;
      const { smoking, variable } = cfg;
      if (bank?.q !== q || bank.seed !== seed || bank.smoking !== smoking) {
        bank = { q, seed, smoking, draws: L.bank(q, { seed, smoking }) };
      }
      if (bank.variable !== variable) {
        bank.reference = T.kinetics(T.parameters(q, cfg), 10, false);
        bank.variable = variable;
      }
      const values = readings('o', bank.reference, mode);
      const key = [mode, noise, ...values].join('/');
      if (bank.key !== key) {
        bank.estimate = L.condition(bank.draws, values, mode, noise);
        bank.example = T.kinetics(bank.estimate.example, 10, false);
        bank.key = key;
      }
      partner = view === 'reference' ? bank.reference : bank.example;
      const b = bank.estimate;
      if (summary?.a !== a || summary.b !== b) {
        summary = { a, b, results: L.ratio(a, b) };
        hours.forEach((h, i) => {
          const chance = summary.results[i].p;
          write('o-a-' + h, num(a.point[i]));
          write('o-b-' + h, num(b.point[i]));
          write('o-p-' + h, pct(chance));
          node('o-bar-' + h).style.width = pct(chance);
          node('o-bar-' + h)
            .closest('button')
            .setAttribute(
              'aria-label',
              `${h} h · A ${num(a.point[i], 2)} ng/mL · B ${num(b.point[i], 2)} ng/mL · ${t('A가 높을 확률', 'Chance of higher A')} ${pct(chance)}`,
            );
        });
        const uses6 = mode === 'latest' || mode === 'both';
        show('o-baseline', uses6);
        write(
          'o-baseline',
          uses6
            ? t(
                '6시간 농도비가 유지된다고 가정하면 A가 높을 확률은 ',
                'Assuming the 6 h ratio persists, P(A > B) is ',
              ) + pct(L.scaleChance(levels.at(-1), values.at(-1), noise))
            : '',
        );
        write(
          'o-info',
          `${t('유효 경로 수', 'Effective paths')} · A ${num(a.effective, 0)} · B ${num(b.effective, 0)} / ${L.count} · σ² ${noise}`,
        );
        const sparse = Math.min(a.effective, b.effective) < 200;
        show('o-warning', sparse);
        write(
          'o-warning',
          sparse
            ? t(
                '적은 수의 경로에 가중치가 몰려 확률과 범위가 불안정합니다.',
                'Weights concentrate on too few paths. Probabilities and intervals can be unstable.',
              )
            : '',
        );
        study();
      }
    }
    function clock(h) {
      if (!partner) return;
      const { p, p10, p90, center } = summary.results[hours.indexOf(h)];
      mark('o-focus', h);
      write('o-time', h + ' h · ' + t('A가 높을 확률', 'Chance of higher A'));
      write('o-chance', pct(p));
      write('o-ratio', num(center, 2) + '×');
      write('o-interval', num(p10, 2) + ' – ' + num(p90, 2));
    }
    return { reset, release, prepare, render, clock, other: () => partner };
  }
  S.TrialOrderUI = Object.freeze({ create, tabs, markup });
})(globalThis.HWMStudio);

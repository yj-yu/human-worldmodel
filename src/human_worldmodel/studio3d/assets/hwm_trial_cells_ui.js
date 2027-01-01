/* Explore crossed memberships without changing enrollment or simulation.
 * The cohort arrows still traverse everyone. The quantile buttons and
 * cell slider navigate only the chosen subgroup, in endpoint order. */
(function (S) {
  'use strict';
  const X = S.TrialCells,
    V = S.ExposureView,
    C = S.TrialCharts;
  const { num, signed } = C;
  const [ages, sexes, groups] = X.axes;
  const btn = (k, label, attrs) => V.btn('vp-x-' + k, label, attrs);
  const select = (k, label, entries) => V.select('vp-x-' + k, label, entries);
  function words(t) {
    const age = Object.fromEntries(ages.map((a) => [a, a.replace('-', '–')]));
    return [
      { all: t('전 연령', 'Any age'), ...age },
      { all: t('전체 성별', 'Both sexes'), F: t('여성', 'Female'), M: t('남성', 'Male') },
      { all: t('전체 범주', 'All categories'), ...S.TrialView.groups(t) },
    ];
  }
  function markup(t) {
    const [a, b, c] = words(t);
    const evidence = S.TrialData.cells;
    const score = (source, label) =>
      V.row(
        label + ' · ' + source.terms,
        [source.errors.joint, source.errors.pooled].map((v) => num(v, 3)).join(' / '),
      );
    return `<section id="xp-vp-x-panel" class="vp-x-panel" hidden>
  <div class="xp-row">
    <h4>${t('연령 × 성별 × 인종·민족', 'Age × sex × race and origin')}</h4>
    ${select('metric', t('비교할 결과', 'Outcome'), { deltaA1c: t('Δ HbA1c · %p', 'Δ HbA1c · pp'), deltaFpg: t('Δ 공복혈당 · mg/dL', 'Δ FPG · mg/dL'), auc: 'AUC · ng·h/mL' })}
  </div>
  <div class="vp-x-label">
     <div class="xp-tools">${btn('support', t('조사 근거 보기', 'Survey support'), 'aria-pressed="false"')}<span id="xp-vp-x-caption"></span></div>
     <span id="xp-vp-x-legend"><i></i>${t('전체보다 낮음', 'Below overall')}<i></i>${t('높음', 'Above')}</span>
  </div>
  <div id="xp-vp-x-table"></div>
  <small id="xp-vp-x-guide"></small>
  <div class="vp-x-options">
   ${select('age', t('연령대', 'Age band'), a)}
   ${select('sex', t('기록된 성별', 'Recorded sex'), b)}
   ${select('group', t('미국 조사 범주', 'Survey category'), c)}
  </div>
  <div class="xp-row"><h4 id="xp-vp-x-title"></h4>
    <div class="xp-tools">${btn('pin', t('비교 기준으로', 'Use as reference'))}${btn('reset', t('전체와 비교', 'Compare with all'))}</div>
  </div>
  <div class="vp-x-effects">
    <div class="xp-row"><span id="xp-vp-x-current"></span><strong id="xp-vp-x-gap" aria-live="polite"></strong></div>
    <div id="xp-vp-x-range"></div>
    <small>${t('색 막대는 모의 10~90백분위, 흰 점은 평균입니다. 두 집단에 같은 사람이 포함될 수 있습니다.', 'Lines span simulated P10–90. White dots mark means. The groups may overlap.')}</small>
    <div class="xp-row"><span id="xp-vp-x-person"></span>${btn('edit', t('이 사람 편집 →', 'Edit this person →'))}</div>
    <input id="xp-vp-x-slider" min="1" step="1" type="range" aria-label="${t('선택 집단 안에서 결과 순으로 한 명씩 보기', 'Browse people by outcome within selection')}">
    <div class="vp-x-picks">${btn('lo', 'P10')}${btn('mid', 'P50')}${btn('hi', 'P90')}</div>
    <small>${t('결과 순으로 탐색합니다. 각 버튼은 해당 순위에 가까운 한 명을 3D에 표시합니다.', 'Sorted by result. Each button shows a synthetic person near that rank in 3D.')}</small>
  </div>
  <div class="xp-row"><h4>${t('평균 차이가 생긴 이유', 'What drives the gap?')}</h4>${btn('save', t('교차표 CSV', 'Cross-table CSV'), 'disabled')}</div>
  <div id="xp-vp-x-attribution" aria-busy="true"></div>
  <small>${S.TrialView.groupInfo(t)}</small>
  <details>
   <summary>${t('입력별 기여도를 계산한 방법', 'How input contributions are computed')}</summary>
   <p>${t('60세, 진단 후 5년, BMI 30, eGFR 90, 공복혈당 150, 개인차 0에서 시작해 기록된 두 성별의 결과를 반씩 반영합니다.', 'The reference averages both recorded sex terms at age 60, five years after diagnosis, BMI 30, eGFR 90, FPG 150 and zero random effects.')}</p>
   <p>${t('각 사람까지 여섯 입력을 바꾸는 720가지 순서의 평균 기여도입니다. 두 집단에서 각각 평균한 뒤 빼면 원래 격차가 됩니다. 기준에 따라 배분은 달라집니다. 인과관계는 알 수 없습니다.', 'For each person we average input contributions over 720 orders of substitution. We subtract group averages. Components depend on the reference and explain this model only. They cannot establish causation.')}</p>
   <p>${t('무작위 배정 전 위약 대비 모의 차이와 정상상태 24시간 노출을 비교합니다. 원래 가상 집단만 사용합니다.', 'Comparisons use paired drug-minus-placebo changes and steady-state 24 h exposure before allocation. Only original synthetic participants are included.')}</p>
  </details>
  <div class="vp-x-survey">
    <h4>${t('실제 조사에서 대조할 수 있는 범위', 'Survey comparisons available')}</h4>
    <div id="xp-vp-x-proof"></div>
    <small>${t('2021~23년 미국 건강조사에서 같은 연령대·성별·범주에 관측 30명, 가중 유효 인원 20명 이상인 경우입니다. 별도 모집·선별 조건을 반영하지 않습니다. 약효 검증 자료로 쓸 수 없습니다.', '2021–23 NHANES strata with at least 30 observations and effective n of 20. These checks concern baseline measurements only. Custom recruitment and study screens do not apply. Treatment effects remain unvalidated.')}</small>
    <details><summary>${t('30개 조합과 검사값 격차 대조', 'Check the 30 cells and baseline gaps')}</summary>
      <p>${t(`세 축 모두를 나눴을 때 일반 검사 ${evidence.exam.n}명 중 ${evidence.exam.three}개 칸, 공복검사 ${evidence.fasting.n}명 중 ${evidence.fasting.three}개 칸만 대조 기준을 충족합니다.`, `With all three axes crossed, ${evidence.exam.three} exam cells (sample n=${evidence.exam.n}) and ${evidence.fasting.three} fasting cell (n=${evidence.fasting.n}) had enough observations.`)}</p>
      <small>${t('두 축 비교를 포함한 기초 검사값 격차의 평균 절대오차 · 학습 표준편차 단위. 비교 건수와 결합 모형 / 연령·성별 모형 순입니다.', 'Baseline gap MAE in training SD units across two- and three-way comparisons. Number of terms, joint / age and sex model.')}</small>
      ${score(evidence, t('전체', 'All'))}${score(evidence.exam, t('일반 검사', 'Exam'))}${score(evidence.fasting, t('공복혈당', 'FPG'))}
      <small>${t('같은 자료를 여러 비교에 사용했습니다. 공복혈당은 세 축을 모두 나눠 비교할 두 칸이 없습니다.', 'These contrasts reuse observations. No three-way fasting pair could be compared.')}</small>
    </details>
  </div>
  <div class="xp-row">${btn('scene', t('3D에서 보기', 'View in 3D'))}${btn('back', t('개인 분포로 돌아가기', 'Return to scatter'))}</div>
 </section>`;
  }
  function create({
    node,
    bind,
    listen,
    set,
    val,
    t,
    html,
    write,
    choose,
    draw,
    editPerson,
    download,
    signal,
    scatter,
  }) {
    const wordsByAxis = words(t);
    const selectors = ['x-age', 'x-sex', 'x-group'];
    const title = (k) =>
      k === X.all
        ? t('전체', 'Everyone')
        : k
            .split('/')
            .map((v, i) => (v === 'all' ? '' : wordsByAxis[i][v]))
            .filter(Boolean)
            .join(' · ');
    const short = (s) => (s === 'F' ? t('여', 'F') : t('남', 'M'));
    const inputs = [
      t('나이·진단 기간', 'Age & duration'),
      'BMI',
      'eGFR',
      t('공복혈당', 'FPG'),
      t('모의 개인차', 'Random effects'),
      t('기록된 성별', 'Recorded sex'),
    ];
    let rows,
      protocol,
      design,
      table,
      data,
      metric,
      task,
      timer,
      means,
      selected,
      position,
      cell,
      ref = X.all;
    const unit = () => C.units(metric, t);
    const digits = () => (metric === 'auc' ? 0 : metric === 'deltaFpg' ? 1 : 3);
    const rounded = (v) => num(v, digits());
    const delta = (v) => signed(v, digits() + (metric === 'auc' ? 1 : 0));
    const meanOf = () => data.get(X.all).avg;
    let checking = false;
    const heat = (v, scale, n) => {
      const amount = Math.max(0.06, Math.min(0.46, Math.abs(v / scale) * 0.44));
      return (
        'background:rgba(' +
        (v < 0 ? '59,204,187' : v > 0 ? '239,160,88' : '72,110,135') +
        ',' +
        (amount * (n < 30 ? 0.32 : 1)).toFixed(3) +
        ')'
      );
    };
    function matrix() {
      const base = meanOf(),
        spread = Math.max(1e-10, (data.get(X.all).p90 - data.get(X.all).p10) * 0.32);
      const support = (k) => {
        const [exam, fast] = X.support(k);
        return exam
          ? fast
            ? t('둘 다', 'Both')
            : t('일반', 'Exam')
          : fast
            ? t('공복', 'FPG')
            : t('부족', 'Sparse');
      };
      const button = (key, kind, inside, style = '') => {
        const q = data.get(key);
        const label =
          title(key) +
          (checking ? ' · ' + support(key) : '') +
          (q ? ' · n=' + q.n + ' · ' + rounded(q.avg) + ' ' + unit() : t(' · 비어 있음', ' · Empty'));
        return `<button type="button" class="vx-${kind}" title="${label}" aria-label="${label}" data-vx="${key}" ${q ? '' : 'disabled'} style="${style}">${inside}</button>`;
      };
      const box = (a, s, g) => {
        const k = [a, s, g].join('/');
        const q = data.get(k);
        const count = q ? (q.n < 30 ? '* ' : '') + q.n : '—';
        if (checking) {
          const [exam, fast] = X.support(k);
          const color = exam && fast ? '#175752' : exam ? '#203e64' : fast ? '#165265' : '#132a3b';
          return button(k, s, `<b>${support(k)}</b><small>${count}</small>`, 'background:' + color);
        }
        return button(
          k,
          s,
          q ? `<b>${rounded(q.avg)}</b><small>${count}</small>` : '—',
          q ? heat(q.avg - base, spread, q.n) : '',
        );
      };
      const label = (key, g) => button(key, 'name', g === 'all' ? t('전체', 'All') : wordsByAxis[2][g]);
      const heading = `<div class="vx-row vx-head"><span>${t('연령대', 'Age')}</span>${ages.map((a) => button(a + '/all/all', 'age', a.replace('-', '–'))).join('')}</div>
     <div class="vx-row vx-sub"><span>${t('조사 범주', 'Category')}</span>${ages.map(() => sexes.map((s) => `<span>${wordsByAxis[1][s]}</span>`).join('')).join('')}</div>`;
      const band = (g) =>
        `<div class="vx-row vx-cells">${label('all/all/' + g, g)}<span>${short('F')}</span><span>${short('M')}</span>${ages.map((a) => sexes.map((s) => box(a, s, g)).join('')).join('')}</div>`;
      html('x-table', heading + ['all', ...groups].map(band).join(''));
      const total = X.keys.filter((k) => !k.split('/').includes('all'));
      const small = total.filter((k) => data.has(k) && data.get(k).n < 30).length;
      const empty = total.filter((k) => !data.has(k)).length;
      const evidence = S.TrialData.cells;
      write(
        'x-caption',
        checking
          ? t(
              `일반 ${evidence.exam.three}/30 · 공복 ${evidence.fasting.three}/30`,
              `Exam ${evidence.exam.three}/30 · FPG ${evidence.fasting.three}/30`,
            )
          : t('평균과 가상 인원', 'Mean and sample size'),
      );
      node('x-support').setAttribute('aria-pressed', String(checking));
      node('x-legend').hidden = checking;
      write(
        'x-guide',
        checking
          ? t(
              '일반·공복은 미국 조사에서 기초 검사값을 대조할 표본이 있는 칸입니다. 아래 숫자는 가상 인원입니다. 약효는 검증되지 않았습니다.',
              'Exam and FPG mark survey support for baseline checks. Counts are synthetic. Treatment effects remain unvalidated.',
            )
          : t(
              `30개 조합 중 * 는 30명 미만(${small}칸), — 는 0명(${empty}칸)입니다. 소수 표본은 색을 옅게 표시합니다.`,
              `Of 30 combinations, * marks n<30 (${small} cells), — marks n=0 (${empty}). Small cells have lighter colors.`,
            ),
      );
    }
    function locate(k) {
      if (!data?.has(k)) return;
      selected = k;
      const i = data.get(k).at(0.5);
      if (i === position) draw();
      else choose(i);
    }
    bind('x-support', () => {
      checking = !checking;
      matrix();
      menus();
    });
    listen('x-table', 'click', (e) => {
      const hit = e.target.closest('button[data-vx]');
      if (hit && !hit.disabled) locate(hit.dataset.vx);
    });
    selectors.forEach((k) => listen(k, 'change', () => locate(selectors.map(val).join('/'))));
    function menus() {
      const path = selected.split('/');
      selectors.forEach((k, j) => {
        set(k, path[j]);
        for (const opt of node(k).options) {
          const key = path.slice();
          key[j] = opt.value;
          opt.disabled = !data.has(key.join('/'));
        }
      });
      for (const el of node('x-table').querySelectorAll('button[data-vx]')) {
        const k = el.dataset.vx;
        el.setAttribute('aria-pressed', String(k === selected));
        el.classList.toggle('vx-ref', k === ref && ref !== X.all && ref !== selected);
      }
    }
    function participants() {
      const q = rows[position].q;
      const value = rows[position].y[metric];
      const rank = cell.order.indexOf(position) + 1;
      const name = C.id(q.id) + ' · ' + rank + '/' + cell.n + ' · ' + rounded(value) + ' ' + unit();
      write('x-person', name);
      const slider = node('x-slider');
      slider.max = cell.n;
      slider.value = rank;
      slider.disabled = cell.n < 2;
      slider.setAttribute('aria-valuetext', name);
      for (const [k, p] of [
        ['lo', 0.1],
        ['mid', 0.5],
        ['hi', 0.9],
      ]) {
        const i = cell.at(p);
        write('x-' + k, 'P' + Math.round(p * 100) + ' · ' + C.id(rows[i].q.id));
        node('x-' + k).setAttribute('aria-pressed', String(i === position));
      }
    }
    function proof() {
      const items = (k) => {
        const [exam, fasting] = X.support(k);
        const yes = t('가능', 'Yes'),
          no = t('자료 부족', 'Sparse');
        return V.row(
          title(k),
          t('일반 ', 'Exam ') + (exam ? yes : no) + t(' · 공복 ', ' · FPG ') + (fasting ? yes : no),
        );
      };
      html('x-proof', items(selected) + (selected === ref ? '' : items(ref)));
    }
    function comparison() {
      const b = data.get(ref);
      write(
        'x-title',
        title(selected) + ' · n=' + cell.n + (cell.n < 30 ? t(' · 소수 표본', ' · Small group') : ''),
      );
      write(
        'x-context',
        title(selected) + ' · ' + t('기준 대비 ', 'vs ref ') + delta(cell.avg - b.avg) + ' ' + unit(),
      );
      write('x-current', t('선택 − 기준', 'Selected − reference'));
      write('x-gap', delta(cell.avg - b.avg) + ' ' + unit());
      node('x-pin').disabled = selected === ref;
      node('x-reset').disabled = ref === X.all;
      const low = Math.min(cell.p10, b.p10, cell.avg, b.avg);
      const high = Math.max(cell.p90, b.p90, cell.avg, b.avg);
      const pos = (x) => (high > low ? 4 + (92 * (x - low)) / (high - low) : 50);
      const strip = (x, label) => `<div>
         <div class="xp-row"><span>${label} · ${title(x.key)} · ${x.n}${x.n < 30 ? '*' : ''}</span><b>${rounded(x.avg)}</b></div>
         <div class="vx-scale"><span>${rounded(x.p10)}</span><div><i style="left:${pos(x.p10)}%;width:${Math.max(0, pos(x.p90) - pos(x.p10))}%"></i><b style="left:${pos(x.avg)}%"></b></div><span>${rounded(x.p90)}</span></div>
       </div>`;
      html('x-range', strip(cell, t('선택', 'Pick')) + strip(b, t('기준', 'Ref')));
    }
    function contributions() {
      const x = node('x-attribution');
      node('x-save').disabled = !means;
      x.setAttribute('aria-busy', String(!means));
      if (!means) {
        write(
          'x-attribution',
          t('입력별 기여도 계산 중', 'Computing contributions') + ' · ' + task.count + '/' + rows.length,
        );
        return;
      }
      const diff = X.gap(means, metric, selected, ref);
      const limit = Math.max(1e-12, ...diff.map(Math.abs));
      const bars = diff.map((v, j) => {
        const w = (Math.abs(v) * 50) / limit;
        return `<div class="vx-block"><span>${inputs[j]}</span><div><i style="width:${w}%;left:${v < 0 ? 50 - w : 50}%;background:${v < 0 ? '#69dcc8' : '#f7ba78'}"></i></div><b>${signed(v, digits() + 1)}</b></div>`;
      });
      html(
        'x-attribution',
        bars.join('') + V.row(t('합계', 'Sum'), delta(diff.reduce((a, b) => a + b, 0)) + ' ' + unit()),
      );
    }
    function stop() {
      clearTimeout(timer);
      timer = 0;
    }
    function chunk() {
      timer = 0;
      if (signal.aborted || !task || means) return;
      const end = performance.now() + 9;
      do {
        task.advance(4);
      } while (!task.done && performance.now() < end);
      if (task.done) means = task.averages(table);
      else timer = setTimeout(chunk, 4);
      contributions();
    }
    function reset() {
      stop();
      rows = task = protocol = design = table = data = means = cell = null;
    }
    signal.addEventListener('abort', reset, { once: true });
    function render(sim, config, plan, index) {
      const changed = rows !== sim.rows || config !== protocol;
      if (changed) {
        if (design !== plan) {
          ref = X.all;
          selected = null;
        }
        reset();
        rows = sim.rows;
        protocol = config;
        design = plan;
        table = X.partition(rows);
        task = X.computation(rows, protocol);
      }
      if (changed || metric !== val('x-metric')) {
        metric = val('x-metric');
        data = X.measure(rows, table, metric);
        matrix();
      }
      position = index;
      const path = X.labels(rows[index].q);
      const keep = (selected || 'age/sex/all').split('/');
      selected = path.map((k, j) => (keep[j] === 'all' ? 'all' : k)).join('/');
      cell = data.get(selected);
      if (!data.has(ref)) ref = X.all;
      menus();
      participants();
      comparison();
      proof();
      contributions();
      if (!means && !timer) timer = setTimeout(chunk, changed ? 64 : 8);
    }
    listen('x-slider', 'input', () => choose(cell.order[+val('x-slider') - 1]));
    listen('x-metric', 'change', draw);
    bind('x-pin', () => {
      ref = selected;
      draw();
    });
    bind('x-reset', () => {
      ref = X.all;
      draw();
    });
    bind('x-save', () => {
      if (means)
        download(
          X.csv(data, means, metric, ref, design, protocol),
          'hwm-synthetic-strata-' + design.seed + '-' + metric + '.csv',
        );
    });
    bind('x-edit', editPerson);
    bind('x-scene', () => node('view').scrollIntoView({ block: 'start' }));
    bind('x-back', () => scatter());
    for (const [k, p] of [
      ['lo', 0.1],
      ['mid', 0.5],
      ['hi', 0.9],
    ])
      bind('x-' + k, () => choose(cell.at(p)));
    return { render, stop, reset };
  }
  S.TrialCellsUI = Object.freeze({ create, markup });
})(globalThis.HWMStudio);

/* Compare paired recruitment settings independently of the active cohort.
 * No personal input is persisted or included in a report or CSV. */
(function (S) {
  'use strict';
  const T = S.Trial,
    X = S.TrialMatching,
    C = S.TrialCharts,
    V = S.ExposureView;
  const { num, signed } = C;
  const traits = S.TrialData.generator.traits;
  const btn = (k, name, attrs) => V.btn('vp-m-' + k, name, attrs);
  const select = (k, label, opts) => V.select('vp-m-' + k, label, opts);
  const switches = (k, items) => V.group('vp-m-' + k, items);
  const inputs = (t) => ({
    height: [t('키', 'Height'), 'cm', 1],
    bmi: ['BMI', 'kg/m²', 1],
    egfr: ['eGFR', 'mL/min/1.73 m²', 1],
    a1c: [t('초기 HbA1c', 'Initial HbA1c'), '%', 2],
    fpg: [t('공복혈당', 'Fasting glucose'), 'mg/dL', 1],
    duration: [t('진단 후 기간', 'Duration'), t('년', 'y'), 1],
    weight: [t('체중', 'Weight'), 'kg', 1],
  });
  function choices(t) {
    const pp = t('%p', 'pp');
    return {
      auc: [t('하루 혈장 노출량', 'Daily plasma AUC'), 'ng·h/mL', 1],
      deltaA1c: [t('Δ HbA1c', 'Δ HbA1c'), pp, 3],
      deltaFpg: [t('Δ 공복혈당', 'Δ FPG'), 'mg/dL', 2],
      rate: [t('약물군 도달률', 'Active rate'), '%', 2, 100],
      control: [t('대조군 도달률', 'Control rate'), '%', 2, 100],
      gap: [t('도달률 차이', 'Response gap'), pp, 2, 100],
      a1c: [t('초기값 + Δ HbA1c', 'Baseline + Δ HbA1c'), '%', 2],
    };
  }
  function side(t, k) {
    const label = k.toUpperCase();
    const age = label + ' · ' + t('연령', 'Age');
    return `<div class="vp-m-side">
     <div><b>${label}</b><label><input type="number" id="xp-vp-m-${k}-age" aria-label="${age}" min="20" max="79" step="1" required autocomplete="off">${t('세', 'y')}</label>
     ${select(k + '-sex', label + ' · ' + t('기록된 성별', 'Recorded sex'), { m: t('남성', 'Male'), f: t('여성', 'Female') })}</div>
     <input type="range" id="xp-vp-m-${k}-years" aria-label="${age + ' · ' + t('슬라이더', 'slider')}" min="20" max="79" step="1">
     ${select(k + '-group', label + ' · ' + t('조사상 인종·민족', 'Survey category'), S.TrialView.groups(t))}
     <small id="xp-vp-m-${k}-support"></small></div>`;
  }
  function pin(t, k) {
    const [label, unit] = inputs(t)[k],
      [min, max] = T.limits[k];
    return `<div><label><input type="checkbox" id="xp-vp-m-lock-${k}">${label}</label>
     <input id="xp-vp-m-value-${k}" type="number" aria-label="${label + ' · ' + unit}" min="${min}" max="${max}" step="any" inputmode="decimal" autocomplete="off" required disabled>
     <small>${unit}</small></div>`;
  }
  function scene() {
    return `<div id="xp-vp-m-scene" hidden>${switches('side', { a: 'A · 3D', b: 'B · 3D' })}<small id="xp-vp-m-pair"></small></div>`;
  }
  function markup(t) {
    return `<section id="xp-vp-matching" class="xp-card vp-pane" hidden>
   <div class="xp-row"><h3>${t('두 집단 비교 · 1,024쌍', 'Compare two groups · 1,024 pairs')}</h3>
     <div class="xp-tools">${btn('swap', t('A ↔ B 교환', 'Swap A ↔ B'))}${btn('reset', t('초기화', 'Reset'))}</div></div>
   <small>${t('쌍마다 같은 난수로 두 조건을 비교합니다. 연령은 모집 당시 값입니다.', 'Each pair shares random draws. Age is set at recruitment.')}</small>
   <div class="vp-m-choose">${side(t, 'a')}${side(t, 'b')}</div>
   <div class="xp-row vp-m-mode">
      ${select('mode', t('체격과 검사값 생성', 'Baseline model'), { joint: t('미국 조사 집단 반영', 'US survey categories'), pooled: t('연령과 성별만 반영', 'Age and sex only'), independent: t('독립 추출', 'Independent draws') })}
      ${btn('mirror', t('B를 A와 같게', 'Copy A to B'))}
   </div>
   <div class="vp-m-pin">
    <div class="xp-row"><b id="xp-vp-m-count"></b><div class="xp-tools">${btn('auto', t('모두 생성', 'Generate all'))}${btn('keep', t('모두 고정', 'Fix all'))}</div></div>
    <details id="xp-vp-m-inputs"><summary>${t('같은 값으로 고정할 항목 선택', 'Set shared values for selected measurements')}</summary>
     <small id="xp-vp-m-anchor"></small>
     <div class="vp-m-fixed">${traits.map((k) => pin(t, k)).join('')}</div>
     <small>${t('선택한 값은 두 집단 전원에게 적용합니다. 체중은 키와 BMI로 계산합니다. 고정한 값에 맞춰 다른 검사를 추정하지 않습니다.', 'Checked values apply to everyone. Height and BMI determine weight. Other assays are sampled without conditioning on fixed inputs.')}</small>
    </details>
   </div>
   <div id="xp-vp-m-warning" class="vp-alert" role="alert" hidden></div>
   <div class="xp-row vp-m-mode">
    ${select('metric', t('비교 지표', 'Compare endpoint'), Object.fromEntries(Object.entries(choices(t)).map(([k, [name]]) => [k, name])))}
    ${select('limit', t('HbA1c 도달 기준', 'Response cutoff'), { '7.0': 'HbA1c < 7.0%', 6.5: 'HbA1c < 6.5%' })}
   </div>
   <section class="vp-m-results">
    <div id="xp-vp-m-values" aria-live="polite"></div>
    <div id="xp-vp-m-effects"></div>
    <small id="xp-vp-m-interpret"></small>
    <small id="xp-vp-m-bounds" class="vp-alert" hidden></small>
    <details id="xp-vp-m-how"><summary>${t('차이를 어떻게 나눴나', 'How did we split the difference?')}</summary>
     <p>${t('각 쌍에서 두 사람의 검사값과 진단 후 기간을 번갈아 기준으로 삼아 연령·성별만 바꾼 결과를 평균합니다. 나머지는 체격·검사값·진단 후 기간의 차이입니다. 상호작용은 두 순서에 걸쳐 나눕니다.', 'For each pair we change age and sex at each set of measurements, then average the two shifts. The rest comes from body size, assays and duration. This splits interactions across the two substitution orders.')}</p>
     <p id="xp-vp-m-order"></p>
     <p>${S.TrialView.groupInfo(t)} ${t('이 차이는 모형 안에서만 성립합니다. 노화 과정이나 집단별 치료 효과를 검증하지 않습니다.', 'Differences describe this model. Aging and group-specific treatment effects remain unverified.')}</p>
    </details>
   </section>
   <div class="vp-m-rank">
    <div class="xp-row"><h4>${t('쌍별 차이 · B − A', 'Paired difference · B − A')}</h4><div class="xp-tools">${[10, 50, 90].map((i) => btn('p' + i, 'P' + i)).join('')}</div></div>
    <div id="xp-vp-m-plot" aria-hidden="true"></div>
    <input type="range" id="xp-vp-m-rank" min="1" max="1024" step="1" aria-label="${t('차이 순위로 쌍 선택', 'Select pair by rank')}">
    <small id="xp-vp-m-spread"></small>
    <b id="xp-vp-m-example"></b>
    <div class="xp-row">${btn('to-scene', t('3D와 혈장 곡선 보기', 'See 3D and plasma'))}${btn('back', t('기준 인물 편집', 'Edit reference'))}</div>
   </div>
   <details id="xp-vp-m-all"><summary>${t('집단 평균과 선택한 한 쌍의 수치', 'Group means and the selected pair')}</summary>
    <div id="xp-vp-m-table"></div>
    <small id="xp-vp-m-note"></small>
   </details>
   <details id="xp-vp-m-method"><summary>${t('미국 조사 근거와 한계', 'Survey support and limits')}</summary>
    <p>${t('NHANES 2021–2023의 연령대 × 기록된 성별 × 조사 집단 조합에서 30명 이상, 가중치 기준 유효 20명 이상을 확인합니다. 30개 조합 중 일반 검사는 4개, 공복혈당은 1개만 해당합니다. 정확한 나이, 고정한 수치, 약물 반응은 검증하지 않았습니다.', 'Support is assessed for age band × recorded sex × category in NHANES 2021–2023. At least 30 observations and effective n ≥20 were available for four of 30 exam cells and one fasting cell. These checks cannot verify an exact age, fixed measurements or drug response.')}</p>
    <p>${t('이 비교는 별도 모의 모집입니다. 현재 집단이나 후보 선별을 바꾸지 않습니다. 공통 난수는 계산을 위한 가정이며 두 사람을 실제로 짝지은 자료는 없습니다.', 'These new simulations are separate from cohort and screening. Sharing random draws is a computation choice. There are no corresponding observed patient pairs.')}</p>
    <div class="xp-links-row">${V.link('COHORT', t('논문·근거', 'Sources'))}${S.WorldView.research(t, 'trialResponse')}</div>
   </details>
   </section>`;
  }
  function create({ node, bind, listen, toggle, mark, t, draw, reference, initial }) {
    const q = (k) => node('m-' + k),
      val = (k) => q(k).value,
      set = (k, v) => {
        q(k).value = v;
      },
      text = (k, v) => {
        q(k).textContent = v;
      },
      html = (k, v) => {
        q(k).innerHTML = v;
      },
      click = (k, f) => bind('m-' + k, f),
      on = (k, e, f) => listen('m-' + k, e, f);
    const labels = inputs(t),
      metrics = choices(t),
      pp = t('%p', 'pp');
    const code = (i) => 'P' + String(i + 1).padStart(4, '0');
    let active = null,
      base,
      design,
      stored,
      last,
      key,
      metric,
      order,
      pos = 0,
      side = 'a',
      frame = 0;
    const renderNum = (k, x, sign = false) => {
      const [, , d, m = 1] = metrics[k] || labels[k];
      return (sign ? signed : num)(x * m, d);
    };
    const value = (r, k) => renderNum(k, r);
    function fill(k, v) {
      set(k + '-age', v.age);
      set(k + '-years', v.age);
      set(k + '-sex', v.female ? 'f' : 'm');
      set(k + '-group', T.groups[v.group]);
    }
    function readSide(k) {
      const input = q(k + '-age');
      if (!input.validity.valid)
        throw RangeError(t('연령은 20~79세 정수로 입력하세요.', 'Use integer ages 20–79.'));
      return {
        age: input.valueAsNumber,
        female: val(k + '-sex') === 'f',
        group: T.groups.indexOf(val(k + '-group')),
      };
    }
    function read() {
      const a = readSide('a'),
        b = readSide('b'),
        fixed = {};
      for (const k of traits) {
        if (!q('lock-' + k).checked) continue;
        const field = q('value-' + k),
          [min, max] = T.limits[k];
        if (!field.validity.valid)
          throw RangeError(labels[k][0] + ' · ' + min + '–' + max + ' ' + labels[k][1]);
        fixed[k] = field.value === stored[k] ? base[k] : field.valueAsNumber;
      }
      if (fixed.duration > Math.min(a.age, b.age) - 20) {
        const limit = Math.min(a.age, b.age) - 20;
        throw RangeError(
          t(
            `진단 후 기간은 두 연령 모두에서 0~${limit}년이어야 합니다. 연령이나 고정값을 바꿔 주세요.`,
            `Duration must fit both ages (0–${limit} years). Adjust the ages or fixed duration.`,
          ),
        );
      }
      return { a, b, fixed, mode: val('mode'), limit: +val('limit') };
    }
    function hold(k, yes) {
      q('lock-' + k).checked = yes;
      q('value-' + k).disabled = !yes;
    }
    function reset(settings = initial) {
      const [a, b] = settings || [
        base,
        { age: base.age >= 40 ? base.age - 20 : base.age + 20, female: !base.female },
      ];
      fill('a', { ...base, ...a });
      fill('b', { ...base, ...b });
      set('mode', design.mode);
      set('limit', '7.0');
      set('metric', 'auc');
      stored = {};
      for (const k of traits) {
        hold(k, false);
        set('value-' + k, +base[k].toFixed(4));
        stored[k] = val('value-' + k);
      }
      text(
        'anchor',
        t(
          `고정값의 시작점은 ${C.id(base.id)}의 현재 입력값입니다. 이 창의 비교에만 사용합니다.`,
          `Fixed values start from the current inputs of ${C.id(base.id)}. Changes here stay in this comparison.`,
        ),
      );
      pos = 0;
      side = 'a';
      key = null;
      last = read();
    }
    function useProfile(person, config) {
      base = person;
      design = config;
      reset([person, { ...person, female: !person.female }]);
      for (const k of traits) hold(k, true);
      q('inputs').open = true;
    }
    function validate() {
      try {
        last = read();
        q('warning').hidden = true;
        text('warning', '');
        return true;
      } catch (err) {
        if (!(err instanceof RangeError)) throw err;
        text(
          'warning',
          err.message + ' ' + t('결과는 직전 유효 설정을 사용합니다.', 'Showing the last valid settings.'),
        );
        q('warning').hidden = false;
        return false;
      }
    }
    const need = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = 0;
        draw();
      });
    };
    for (const k of ['a', 'b']) {
      on(k + '-years', 'input', () => {
        set(k + '-age', val(k + '-years'));
        need();
      });
      on(k + '-age', 'input', () => {
        if (q(k + '-age').validity.valid) set(k + '-years', val(k + '-age'));
        draw();
      });
      for (const field of ['sex', 'group']) on(k + '-' + field, 'change', draw);
    }
    for (const k of traits) {
      on('lock-' + k, 'change', () => {
        hold(k, q('lock-' + k).checked);
        draw();
      });
      on('value-' + k, 'input', draw);
    }
    for (const k of ['mode', 'limit', 'metric']) on(k, 'change', draw);
    click('mirror', () => {
      try {
        fill('b', readSide('a'));
      } catch (err) {
        if (!(err instanceof RangeError)) throw err;
      }
      draw();
    });
    click('swap', () => {
      if (!validate()) return;
      fill('a', last.b);
      fill('b', last.a);
      draw();
    });
    click('reset', () => {
      reset();
      draw();
    });
    click('auto', () => {
      for (const k of traits) hold(k, false);
      draw();
    });
    click('keep', () => {
      for (const k of traits) hold(k, true);
      draw();
      if (!q('warning').hidden) q('inputs').open = true;
    });
    click('back', reference);
    click('to-scene', () => node('view').scrollIntoView({ block: 'start' }));
    toggle('m-side', (k) => {
      side = k;
      draw();
    });
    function select(i) {
      if (!active || !Number.isInteger(i)) return;
      pos = (i + active.n) % active.n;
      draw();
    }
    const rank = (i) => select(order[Math.max(0, Math.min(order.length - 1, i))]);
    on('rank', 'input', () => rank(+val('rank') - 1));
    on('plot', 'click', (e) => {
      const box = q('plot').getBoundingClientRect();
      rank(Math.round(((e.clientX - box.left) / box.width) * (order.length - 1)));
    });
    for (const p of [10, 50, 90]) click('p' + p, () => rank(Math.round(((order.length - 1) * p) / 100)));
    function proof(k, setting) {
      const tag = S.TrialCells.labels(setting),
        [exam, fast] = S.TrialCells.support(tag.join('/'));
      const ok = (v) => (v ? t('충족', 'yes') : t('부족', 'low'));
      text(
        k + '-support',
        tag[0].replace('-', '–') +
          ' · ' +
          t('검사 표본 ', 'Exam n ') +
          ok(exam) +
          ' · ' +
          t('공복 표본 ', 'FPG n ') +
          ok(fast),
      );
    }
    function results() {
      const x = active.endpoints[metric],
        [name, u] = metrics[metric],
        isRate = metric === 'control' || metric === 'rate';
      const unit = isRate ? pp : u;
      const make = (title, v) => `<div><small>${title}</small><strong>${v}</strong></div>`;
      html(
        'values',
        make('A · ' + u, value(x.a, metric)) +
          make('B · ' + u, value(x.b, metric)) +
          make('B − A · ' + unit, renderNum(metric, x.difference, true)),
      );
      const extent = Math.max(1e-12, Math.abs(x.direct), Math.abs(x.measurements), Math.abs(x.difference));
      function line(label, v) {
        const size = (49 * Math.abs(v)) / extent;
        return `<div><span>${label}</span><div aria-hidden="true"><i style="left:${v < 0 ? 50 - size : 50}%;width:${size}%"></i></div><b>${renderNum(metric, v, true)}</b></div>`;
      }
      html(
        'effects',
        line(t('연령·성별 식', 'Age & sex terms'), x.direct) +
          line(t('검사·체격 등', 'Other inputs'), x.measurements) +
          line(t('합계', 'Total'), x.difference),
      );
      const same = last.a.age === last.b.age && last.a.female === last.b.female;
      const note =
        same && last.a.group !== last.b.group
          ? t(
              '연령과 성별이 같습니다. 조사 분류는 모집할 때만 사용하며 약효 계산에는 들어가지 않습니다.',
              'Age and sex match. The category enters recruitment only. The drug model ignores it.',
            )
          : active.fixed.length === traits.length
            ? t(
                '두 집단의 검사값과 체격, 진단 후 기간을 모두 같게 설정했습니다.',
                'Measurements, body size and duration are identical in the two groups.',
              )
            : x.direct * x.measurements < 0
              ? t(
                  '두 요인이 반대 방향으로 작용합니다. 합계만 보면 차이가 작아 보일 수 있습니다.',
                  'The two contributions have opposite signs and partly cancel.',
                )
              : t(
                  '시뮬레이션 평균의 차이입니다. 같은 설정에서 표본을 다시 뽑으면 수치가 달라질 수 있습니다.',
                  'These are differences in simulated means. New draws can change them.',
                );
      const rate = isRate || metric === 'gap';
      const target = rate
        ? t(
            ' · 대조군 평균 변화 0, 가정한 산포에 따라 달라집니다.',
            ' · Zero control drift. Depends on assumed variation.',
          )
        : '';
      text('interpret', name + ' · ' + note + target);
      q('limit').disabled = !rate;
      text(
        'order',
        t(
          `진단이 20세보다 빨라지는 조합을 제외해 ${active.one_order}쌍은 한 순서만 사용했습니다. 모든 쌍을 집계했습니다.`,
          `Only one order allowed diagnosis at age 20 or later in ${active.one_order} pairs. All pairs remain in the analysis.`,
        ),
      );
    }
    function delta(i) {
      const { a, b } = active.rows[i];
      return b.y[metric] - a.y[metric];
    }
    function plot() {
      order = active.rows.map((_, i) => i).sort((i, j) => delta(i) - delta(j) || i - j);
      const min = Math.min(0, delta(order[0])),
        max = Math.max(0, delta(order.at(-1)));
      const y = (v) => (max - min < 1e-12 ? 50 : 7 + (86 * (max - v)) / (max - min));
      const points = order
        .map((id, i) => ((i * 640) / (order.length - 1)).toFixed(2) + ',' + y(delta(id)).toFixed(2))
        .join(' ');
      const zero = y(0);
      html(
        'plot',
        `<svg viewBox="0 0 640 100" preserveAspectRatio="none"><polygon points="0,${zero} ${points} 640,${zero}" fill="#39768a55"/>
      <line x1="0" x2="640" y1="${zero}" y2="${zero}" stroke="#95b5cc" stroke-dasharray="5 5"/>
      <polyline points="${points}" stroke="#80e5d5" fill="none" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><i></i>`,
      );
      const x = active.endpoints[metric],
        u = metrics[metric][1],
        unit = u === '%' ? pp : u;
      const bounds = x.quantiles.map((v) => renderNum(metric, v, true)).join(' / ');
      text(
        'spread',
        t(
          `P10 · 50 · 90 = ${bounds} ${unit}. B가 높은 쌍은 ${num(x.higher * 100)}%, 낮은 쌍은 ${num(x.lower * 100)}%입니다.`,
          `P10 / 50 / 90 = ${bounds} ${unit}. B is higher in ${num(x.higher * 100)}% of pairs and lower in ${num(x.lower * 100)}%.`,
        ),
      );
    }
    function example() {
      const pair = active.rows[pos],
        index = order.indexOf(pos);
      const pct = (index * 100) / (active.n - 1);
      set('rank', index + 1);
      q('rank').setAttribute('aria-valuetext', code(pos) + ' · ' + renderNum(metric, delta(pos), true));
      q('plot').querySelector('i').style.left = pct + '%';
      const label =
        'A ' +
        value(pair.a.y[metric], metric) +
        ' · B ' +
        value(pair.b.y[metric], metric) +
        ' ' +
        metrics[metric][1];
      text('example', code(pos) + ' · ' + label + ' · Δ ' + renderNum(metric, delta(pos), true));
      text('pair', code(pos) + ' · ' + label);
      const cols = ['', t('평균 A', 'Avg A'), t('평균 B', 'Avg B'), code(pos) + ' A', code(pos) + ' B'];
      const rows = (names, table, part) =>
        Object.keys(names).map((k) => [
          names[k][0] + ' · ' + names[k][1],
          ...[active[table][k].a, active[table][k].b, pair.a[part][k], pair.b[part][k]].map((v) =>
            value(v, k),
          ),
        ]);
      html('table', V.table(cols, [...rows(labels, 'inputs', 'q'), ...rows(metrics, 'endpoints', 'y')]));
      mark('m-side', side);
      return {
        row: pair[side],
        other: pair[side === 'a' ? 'b' : 'a'],
        side,
        n: active.n,
        position: pos,
        id: code(pos),
      };
    }
    function render(person, protocol, config) {
      if (base !== person || design !== config) {
        base = person;
        design = config;
        reset();
      }
      validate();
      const args = { ...protocol, seed: design.seed, mode: last.mode, limit: last.limit, fixed: last.fixed };
      const token = JSON.stringify([args, last.a, last.b]);
      const current = val('metric');
      if (token !== key) {
        active = X.compare(last.a, last.b, args);
        proof('a', last.a);
        proof('b', last.b);
        text('count', t(`공통 고정값 ${active.fixed.length} / 6`, `Fixed values ${active.fixed.length} / 6`));
        const [a, b] = active.below_four;
        const sd = protocol.weeks ? 0.6 : 0;
        q('bounds').hidden = !(a + b);
        text(
          'bounds',
          a + b
            ? t(
                `초기값 + Δ HbA1c가 4% 미만인 예측이 A ${a}명, B ${b}명 있습니다. 모형의 적용 한계를 확인하세요.`,
                `Baseline + Δ HbA1c fell below 4% for ${a} in A and ${b} in B. Check model limits.`,
              )
            : '',
        );
        text(
          'note',
          t(
            `노출량은 반복 투여 24시간, Δ는 ${protocol.weeks}주 위약 대비 차이입니다. 도달률은 HbA1c ${last.limit}% 미만, 배경 평균 0, 표준편차 ${sd}%p를 가정합니다. 배경을 더하기 전 종료값이 4% 미만인 A ${a}명, B ${b}명은 모형 한계에 유의하세요.`,
            `AUC covers 24 h at steady state. Δ is relative to placebo at week ${protocol.weeks}. Rates assume HbA1c below ${last.limit}%, zero drift and SD ${sd} pp. Implausible endpoints below 4% before background change occurred for ${a} in A and ${b} in B.`,
          ),
        );
      }
      if (token !== key || metric !== current) {
        key = token;
        metric = current;
        results();
        plot();
      }
      return example();
    }
    function clear() {
      cancelAnimationFrame(frame);
      for (const k of traits) {
        hold(k, false);
        set('value-' + k, '');
      }
      for (const k of ['a', 'b']) {
        set(k + '-age', '');
        set(k + '-years', 20);
        set(k + '-sex', 'm');
        set(k + '-group', '');
      }
      for (const k of [
        'table',
        'example',
        'values',
        'effects',
        'order',
        'plot',
        'anchor',
        'count',
        'note',
        'pair',
        'spread',
        'warning',
        'interpret',
        'bounds',
        'a-support',
        'b-support',
      ])
        text(k, '');
      set('rank', 1);
      q('rank').removeAttribute('aria-valuetext');
      q('inputs').open = false;
      base = key = active = order = last = stored = design = null;
    }
    return { render, clear, select, useProfile, move: (d) => select(pos + d) };
  }
  S.TrialMatchingUI = Object.freeze({ markup, scene, create });
})(globalThis.HWMStudio);

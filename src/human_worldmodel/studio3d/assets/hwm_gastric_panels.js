/* Gastric lab readouts. Keep grams, MRI mL, sagittal area and serum or
 * plasma responses separate even when the same simulated meal is shown. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.GastricData,
    R = S.DrinkData,
    D = S.Dynamics;
  const { icon, btn, unit } = S.WorldView;
  const fixed = (v, n = 1) => v.toFixed(n).replace('-', '−');
  const signed = (v, n = 1) => (v > 0 ? '+' : '') + fixed(v, n);
  const button = (k, label, active = null, html = '') =>
    `<button type="button" data-gm="${k}" title="${label}" aria-label="${label}" ${active === null ? '' : 'aria-pressed="' + active + '"'}>${html || label}</button>`;
  const chips = (key, items, selected) =>
    `<div class="gm-group">${items.map((x, i) => button(key + '-' + i, x, selected === i)).join('')}</div>`;
  const stats = (items) =>
    `<div class="gm-stats">${items.map(([k, v, u]) => `<div><small>${k}</small><b>${v}</b>${u ? `<small>${u}</small>` : ''}</div>`).join('')}</div>`;
  const detail = (summary, content) => `<details><summary>${summary}</summary>${content}</details>`;
  const table = (head, rows) =>
    `<table><thead><tr>${head.map((s) => `<th>${s}</th>`).join('')}</tr></thead><tbody>${rows.map((c) => `<tr>${c.map((z) => `<td>${z}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const gold = '#ffba6f',
    blue = '#82baff',
    green = '#64e1c7';
  function plot(title, x, y, lines, ticks, dots = [], bands = false) {
    const n = x.length - 1;
    const X = (v) => (500 * (v - x[0])) / (x[n] - x[0]);
    const Y = (v) => (120 * (y[1] - v)) / (y[1] - y[0]);
    const coords = (a) => a.map((v, i) => X(x[i]).toFixed(1) + ',' + Y(v).toFixed(2)).join(' ');
    const grid = y[0] < 0 ? [y[1], 0, y[0]] : [y[1], y[1] / 2, 0];
    let bottom = Array(x.length).fill(0);
    return `<div class="gm-keys">${lines.map(([label, color]) => `<span style="--gm-c:${color}">${label}</span>`).join('')}</div>
    <div class="gm-plot" role="img" aria-label="${title}">
      <svg viewBox="0 0 500 120" preserveAspectRatio="none" aria-hidden="true">
        ${grid.map((v) => `<path d="M0 ${Y(v)}h500" stroke="${v === 0 ? '#547380' : '#2b4355'}" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>`).join('')}
        ${lines
          .map(([, color, values, dash]) => {
            if (!values) return '';
            const top = bands ? bottom.map((v, i) => v + values[i]) : values;
            let out = '';
            if (bands) {
              out = `<polygon fill="${color}" opacity=".35" points="${coords(top)} ${coords(bottom).split(' ').reverse().join(' ')}"/>`;
              bottom = top;
            }
            return (
              out +
              `<polyline fill="none" stroke="${color}" stroke-width="${dash ? 1.7 : 2.1}" stroke-linejoin="round" vector-effect="non-scaling-stroke" ${dash ? 'stroke-dasharray="4 4"' : ''} points="${coords(top)}"/>`
            );
          })
          .join('')}
      </svg>
      ${grid.map((v) => `<small style="top:${Y(v) / 1.2}%">${+v.toFixed(1)}</small>`).join('')}
      ${ticks.map((v) => `<em style="left:${X(v) / 5}%">${v}</em>`).join('')}
      ${dots.map(([at, v, color = gold]) => `<i style="background:${color};top:${Y(v) / 1.2}%;left:${X(at) / 5}%"></i>`).join('')}
      <b id="gm-point"></b>
    </div>`;
  }
  const slider = (label, min, max, value, title) =>
    `<label class="gm-slider"><span>${label}</span><output id="gm-time"></output><input type="range" aria-label="${title || label}" id="gm-minute" min="${min}" max="${max}" value="${value}" step="1"></label>`;
  const go = (label, k = 'gas-apply') =>
    btn(k, label, icon(k === 'gas-time' ? 'clock' : 'pair', 15) + label, 'w-primary gm-go');
  function panels(l, st, x) {
    const { t, at, name } = l;
    const minute = t('분', ' min');
    const data = st.result.current;
    const mriNames = [t('고지방', 'Higher fat'), t('고탄수', 'High carb'), t('고단백', 'High protein')];
    const fullNames = [
      t('카레 소시지와 감자튀김', 'Currywurst and fries'),
      t('채소 볶음과 밥', 'Chop suey with rice'),
      t('구운 닭과 샐러드', 'Roast chicken and salad'),
    ];
    const mrSteps = [0, 120, 240, 360];
    const type = (label) => `<div class="gm-label">${label}</div>`;
    const row = (k, v) => `<div class="gm-row"><strong>${k}</strong><small>${v}</small></div>`;
    function flow() {
      if (!x.rows.length)
        return `<div class="gm-empty">${icon('meal', 30)}
        <h3>${t('아직 식사가 없습니다', 'No meals in this schedule')}</h3>
        <p>${t('탄수화물 양과 먹는 시간을 입력해 소화 과정을 확인하세요. 다른 탭의 MRI와 연구 데이터는 바로 볼 수 있습니다.', 'Add a meal with carbohydrate and intake time to see the modeled compartments. You can still explore the MRI studies.')}</p>
        ${btn('add-meal', t('식사 추가', 'Add meal'), '', 'w-primary')}</div>`;
      const now = x.rows[x.meal],
        e = now.event;
      const first = Math.min(x.minute, e.at),
        last = Math.max(x.minute, Math.min(data.n, e.at + Math.max(300, (e.duration || 0) + 240)));
      const step = Math.max(1, Math.ceil((last - first) / 360)),
        times = [];
      for (let i = first; i < last; i += step) times.push(i);
      times.push(last);
      const mark = t('위', 'Stomach'),
        small = t('소장', 'Intestine'),
        absorbed = t('흡수', 'Absorbed');
      const tick = [first, Math.round((first + last) / 2), last];
      const eTime = times.map((m) => m - e.at);
      const part = (key) => times.map((t) => now[key][t]);
      x.axis = [first, last];
      return `${row(t('선택한 한 끼', 'Selected meal'), t('시작', 'Start') + ' ' + at(st.start, e.at))}
      ${
        x.rows.length > 1
          ? chips(
              'meal',
              x.rows.map((v) => at(st.start, v.event.at)),
              x.meal,
            )
          : ''
      }
      <p>${l.eventLine(e)}</p>
      <div id="gm-values"></div>
      ${plot(
        t('식사 시작부터 경과 분과 탄수화물 잔량', 'Grams by minute from intake'),
        eTime,
        [0, now.available],
        [
          [mark, gold, part('stomach')],
          [small, blue, part('intestine')],
          [absorbed, green, part('absorbed')],
        ],
        tick.map((m) => m - e.at),
        [],
        true,
      )}
      ${slider(t('식사 시작 기준', 'From meal start'), first, last, x.minute)}
      <div class="gm-sub" id="gm-mass"></div>
      <div class="gm-sum" id="gm-sugar"></div>
      ${btn('liquid-lab', t('포도당 음료로 위와 소장의 속도 구분하기', 'Can a glucose drink distinguish the rates?'), icon('stomach', 15) + t('위와 소장 학습', 'Fit liquid rates'), 'gm-go')}
      ${btn('absorption-lab', t('선택한 식사를 소장 융모에서 보기', 'Explore this meal at the villus'), icon('lens', 15) + t('소장 융모에서 보기', 'Explore intestinal villi'), 'gm-go')}
      ${go(t('전신을 이 시점으로', 'Jump to this minute'), 'gas-time')}
      ${detail(t('질량과 색을 읽는 법', 'Mass and color'), `<p>${t('한 끼에서 이미 먹은 탄수화물을 위·소장·흡수로 나눕니다. 식이섬유는 제외합니다. 흡수량은 장에서 빠져나온 누적량입니다. 모형에서는 이 중 80%가 순환계에 들어갑니다.', 'Each band is part of the available carbohydrate already ingested, excluding fiber. Absorbed mass has left the intestine. The model assigns 80% of that to systemic availability.')}</p><p>${t('호박색이 선명할수록 그 부위에 남은 비율이 높습니다. 십이지장은 소장 전체를 대표합니다. 크기는 기준 해부 모형으로 고정하고 양을 g으로 나타냅니다. 혈당과 인슐린에는 전체 일정이 반영됩니다.', 'Amber intensity increases with the fraction remaining in each pool. The duodenum stands for the intestinal compartment. The reference size stays fixed. Glucose and insulin use the entire schedule.')}</p>`)}
      ${detail(
        t('한 끼의 분 단위 계산', 'One-minute calculations'),
        `<p>${t('시작 기준 분 · 탄수화물 g', 'Minutes from start · carbohydrate in g')}</p>` +
          table(
            [t('분', 'Min'), t('섭취', 'In'), mark, small, absorbed],
            [0, 5, 10, 15, 30, 45, 60, 90, 120, 180, 240, 300, 360]
              .filter((m) => m + e.at <= data.n)
              .map((m) => [
                m,
                ...['consumed', 'stomach', 'intestine', 'absorbed'].map((k) => fixed(now[k][m + e.at])),
              ]),
          ),
      )}
      `;
    }
    function flowValues() {
      const a = x.rows[x.meal],
        tick = x.minute;
      if (!a) return;
      const row = a.event;
      return {
        pos: tick,
        label: at(st.start, tick) + ' · ' + signed(tick - row.at, 0) + minute,
        values: stats([
          [t('위', 'Stomach'), fixed(a.stomach[tick]), 'g'],
          [t('소장', 'Intestine'), fixed(a.intestine[tick]), 'g'],
          [t('흡수 누계', 'Absorbed'), fixed(a.absorbed[tick]), 'g'],
        ]),
        mass: `${t('지금까지 섭취', 'Consumed')} ${fixed(a.consumed[tick])} / ${fixed(a.available)} g<br>${t('위 고형분', 'Solid pool')} ${fixed(a.solid[tick])} g · ${t('액상분', 'Liquid pool')} ${fixed(a.liquid[tick])} g`,
        sugar: rowForSignals(tick),
      };
    }
    function rowForSignals(tick) {
      return (
        type(t('전체 일정 · 모의값', 'All events · simulated')) +
        row(name('glucose'), fixed(data.data.glucose[tick]) + ' mg/dL') +
        row(name('insulin'), fixed(data.data.insulin[tick]) + ' ' + unit('insulin'))
      );
    }
    function scan() {
      const a = M.volume.arms[x.scan],
        r = a.recipes[x.recipe];
      x.axis = [0, 360];
      return `${row(t('위 내용물 부피', 'Gastric contents'), 'MRI · n = 15')}
      ${chips('scan', mriNames, x.scan)}
      ${row(fullNames[x.scan], r.kcal + ' kcal')}
      ${x.scan === 0 ? chips('recipe', [t('케첩', 'Ketchup'), t('마요네즈', 'Mayonnaise')], x.recipe) : ''}
      <p>${t('탄수화물', 'Carbs')} ${r.amount} g · ${t('단백질', 'Protein')} ${r.protein} g · ${t('지방', 'Fat')} ${r.fat} g</p>
      <div id="gm-values"></div>
      ${plot(
        t('식사 종료 후 분과 MRI 위 내용물 부피', 'Minutes after meal and gastric volume'),
        mrSteps,
        [0, 900],
        [
          [mriNames[x.scan], gold, a.means, true],
          [mriNames[x.reference], blue, M.volume.arms[x.reference].means, true],
        ],
        mrSteps,
        [
          ...a.means.map((v, i) => [mrSteps[i], v]),
          ...M.volume.arms[x.reference].means.map((v, i) => [mrSteps[i], v, blue]),
        ],
      )}
      ${slider(t('식사 종료 후', 'After eating'), 0, 360, x.scanMinute)}
      <div id="gm-mass" class="gm-sub"></div>
      <div class="gm-meter">
        ${row(t('부피를 나타내는 기준 자세', 'Volume gauge orientation'), t('가상 공간', 'Illustrative'))}
        ${chips('posture', [t('바로 누움', 'Supine'), t('바로 섬', 'Upright')], Number(x.upright))}
        <small>${t('촬영은 누운 자세에서 했습니다. 900 mL 기준 공간에서 표시 방향만 바꿉니다. 자세에 따른 배출 변화와 음식물 분포는 모의하지 않습니다.', 'The MRI was supine. This only tilts a level within a 900 mL reference cavity. No posture effect on emptying or food distribution is modeled.')}</small>
      </div>
      ${type(t('전신 비교의 기준 식사', 'Reference for the body comparison'))}
      <div class="gm-group">${mriNames.map((m, i) => (i !== x.scan ? button('base-' + i, m, x.reference === i) : '')).join('')}</div>
      ${go(t('두 식사를 전신에서 비교', 'Compare meals on body'))}
      <p>${t('08:00부터 20분간 먹고 물 200 mL를 추가합니다. GI 65와 내 기준 설정으로 탄수화물과 혈당을 다시 계산합니다. MRI 부피는 계산에 사용하지 않습니다.', 'Starts at 08:00 with a 20 min meal and 200 mL water. Recalculates carbs and glucose with GI 65 and your profile. MRI volume stays in this view.')}</p>
      ${detail(
        t('부피 측정과 절반 시간', 'MRI volumes and half-times'),
        table(
          ['mL', ...mriNames],
          mrSteps.map((m, i) => [
            m + minute,
            ...M.volume.arms.map((a) => (i ? '≈ ' + a.means[i] : fixed(a.means[i], 2))),
          ]),
        ) +
          `<p>${t('식사 직후', 'Immediately after eating')} ${fixed(a.means[0], 2)} ± ${a.initialSD} mL. ${t('개인별 절반 시간 평균', 'Mean of individual half-times')} ${a.t50[0]} ± ${a.t50[1]}${minute}. ${t('집단 평균 곡선의 절반 시점', 'Half of the mean curve')} ≈ ${fixed(a.crossing)}${minute}.</p>
        <p>${t('추가로 물을 마실 수 있었습니다. 위가 비면 촬영을 중단해 뒤쪽 시점에는 느리게 비는 사람이 더 남을 수 있습니다. 고지방 두 소스의 MRI 부피는 통합 평균입니다. 물·위액을 포함하는 부피를 탄수화물 g으로 바꿀 수 없습니다.', 'Water was allowed. Scans stopped as participants reached the emptying endpoint, so later points may overrepresent slower emptying. The two high-fat sauces share one MRI series. The volumes include water and secretions and cannot be converted into grams of carbohydrate.')}</p>`,
      )}
      <small>Farivar et al. 2026 · Tables 3, 5 · Fig. 2 · 10.1007/s00414-026-03836-8 · CC BY 4.0</small>`;
    }
    function scanValues() {
      const t0 = x.scanMinute,
        volume = (m) => S.Gastric.measured(m, t0);
      const a = M.volume.arms[x.scan],
        b = M.volume.arms[x.reference];
      const exact = t0 === 0;
      return {
        pos: t0,
        label: t0 + minute,
        values: stats([
          [mriNames[x.scan], fixed(volume(a), 0), 'mL'],
          [mriNames[x.reference], fixed(volume(b), 0), 'mL'],
          [t('차이', 'Difference'), signed(volume(a) - volume(b), 0), 'mL'],
        ]),
        mass:
          (exact
            ? t('표 3의 평균', 'Table 3 mean')
            : t0 % 120
              ? t('두 연구 시점 사이 직선 보간', 'Linear interpolation between visits')
              : t('그림 2의 평균 표식에서 읽은 근삿값', 'Estimated from mean markers in Fig. 2')) +
          `<br>${t('평균 절반 시간', 'Mean half-time')} ${fixed(a.t50[0])} ± ${fixed(a.t50[1])}${minute}`,
      };
    }
    function motion() {
      const i = x.motion,
        study = M.motion[i];
      return `${row(t('위 전정부 수축', 'Antral contractions'), 'Cine MRI · n = 12')}
      ${chips('state', [t('고형식', 'Solid'), t('액상식', 'Liquid')], Math.floor(i / 2))}
      ${chips('when', [t('캡슐 후 4~7분', '4–7 min after capsule'), t('캡슐 후 82~85분', '82–85 min after capsule')], i % 2)}
      ${stats([
        [t('빈도', 'Frequency'), fixed(study.cpm[0], 2), '± ' + fixed(study.cpm[1], 2) + ' /min'],
        [t('겉보기 속도', 'Apparent speed'), fixed(study.speed[0], 2), '± ' + fixed(study.speed[1], 2) + ' mm/s'],
        [t('평균 폐쇄율', 'Mean narrowing'), fixed(study.occlusion[0]), '± ' + fixed(study.occlusion[1]) + ' %'],
      ])}
      <div class="gm-slice"><canvas id="gm-slice" aria-label="${t('현재 위 전정부의 모의 단면', 'Illustrative antrum section')}"></canvas><div><small>${t('모의 단면적', 'Model area')}</small><b id="gm-area"></b><small>${t('이완 윤곽 대비', 'vs relaxed contour')}</small><b id="gm-ratio"></b></div></div>
      <p>${t('초록 선의 단면입니다. 점선은 이완했을 때의 모형 윤곽입니다. 단면의 모양과 순간 면적은 가상입니다.', 'Section at the green line. The dashed contour is the relaxed reference. Shape and instantaneous area are simulated.')}</p>
      ${type(t('보고된 평균과 표준편차', 'Reported mean ± SD'))}
      ${table(
        [t('식사 · 구간 끝(분)', 'Meal · End (min)'), '/min', 'mm/s', '%'],
        M.motion.map((r) => [
          (r.arm ? t('액상', 'Liquid') : t('고형', 'Solid')) + ' ' + r.minute,
          ...['cpm', 'speed', 'occlusion'].map((k) => r[k].join('±')),
        ]),
      )}
      <p>${t('성인 12명이 두 번에 걸쳐 같은 열량의 흰자 샌드위치와 액상식을 각각 먹었습니다. 식사 시작은 −30분, 캡슐과 물 240 mL를 삼킨 시점은 0분입니다. 누워서 3분씩 촬영했고 보고된 속도는 빈도와 거리로 계산했습니다. 연구의 폐쇄율은 첫 번째 촬영 단면에서 넓은 면적 상위 10%의 중앙값을 기준으로 매 순간 줄어든 비율을 평균한 값입니다. 이 연구와 위 부피 연구는 참가자와 식사가 다릅니다.', 'Twelve healthy adults started an egg-white sandwich or an equal-energy liquid meal at −30 min. At 0 min they swallowed a capsule with 240 mL water. Each supine scan lasted 3 min. Apparent speed was computed from frequency and distance. Mean narrowing in slice 1 used the median of the largest 10% of measured areas as reference, then averaged reductions over time. The volume study used other participants and meals.')}</p>
      <small>Neubauer et al. 2026 · Figs. 5–7 · 10.1016/j.ijpx.2026.100557 · CC BY 4.0</small>`;
    }
    const group = () => (x.drink < 3 ? R[x.drinkGroup ? 'second' : 'first'] : R.oral[x.drink - 3]);
    const signalKey = () => (x.outcome ? 'insulin' : 'glucose');
    function series() {
      if (x.drink < 3) return group()[signalKey()].doses[x.drink];
      return group()[x.outcome ? 'emptied' : 'glucose'];
    }
    const times = () => (x.drink < 3 ? R.minutes : x.outcome ? [0, 45, 90, 120] : R.oralMinutes);
    const trace = (k) => (x.drink < 3 ? series()[k] : [0, ...series()[k]]);
    function drink() {
      const intragastric = x.drink < 3,
        g = group(),
        k = signalKey();
      const units = !intragastric && x.outcome ? '%' : unit(k),
        a = series();
      const obs = trace('observed'),
        standard = trace('meal'),
        liquid = trace('liquid');
      const tms = times(),
        points = obs.concat(standard, liquid);
      const bounds = [
        Math.min(0, Math.floor(Math.min(...points) / 10) * 10),
        Math.ceil(Math.max(...points) / 10) * 10,
      ];
      x.axis = [0, tms.at(-1)];
      const summary = intragastric ? g[k].summary : null;
      const section = intragastric
        ? x.drinkGroup
          ? t('평균 BMI 38.8', 'Mean BMI 38.8')
          : t('평균 BMI 22', 'Mean BMI 22')
        : x.drink === 3
          ? t('말토덱스트린', 'Maltodextrin')
          : t('피토글리코겐', 'Phytoglycogen');
      const stat = summary
        ? `<p>${t('세 용량을 합친 참가자별 평균 절대오차', 'All loads · person-weighted MAE')} · ${summary.n}${t('명', ' people')} · ${summary.visits}${t('회', ' visits')}</p>
        ${stats([
          [t('변화 없음', 'No change'), fixed(summary.zero, 2)],
          [t('기본', 'Meal'), fixed(summary.meal, 2)],
          [t('음료', 'Drink'), fixed(summary.liquid, 2)],
        ])}
        <p>${t('오차 차이', 'Δ MAE')} ${signed(summary.change, 2)} ${units} · 95% [${summary.interval.map((v) => signed(v, 2)).join(', ')}] · ${summary.improved}/${summary.n} ${t('개선', 'improved')}</p>`
        : '';
      return `${row(t('탄수화물 음료', 'Carbohydrate drink'), intragastric ? t('위 내 주입', 'Intragastric') : t('직접 마심', 'Oral'))}
      ${chips('route', [t('위 내 주입', 'Intragastric'), t('직접 마심', 'Oral')], Number(!intragastric))}
      ${intragastric ? chips('cohort', ['BMI 22', 'BMI 38.8'], x.drinkGroup) + chips('dose', ['10 g', '25 g', '75 g'], x.drink) : chips('oral', [t('말토덱스트린', 'Maltodextrin'), t('피토글리코겐', 'Phytoglycogen')], x.drink - 3)}
      ${chips('outcome', [t('혈당 변화', 'Δ glucose'), intragastric ? t('인슐린 변화', 'Δ insulin') : t('위 배출 비율', 'Emptied %')], x.outcome)}
      ${row(section + ' · n = ' + (a.n ?? 5), units)}
      <div id="gm-values"></div>
      ${plot(
        t('연구 평균 및 두 모형의 변화', 'Observed and modeled changes'),
        tms,
        bounds,
        [
          [t('연구', 'Study'), gold],
          [t('기본', 'Meal'), blue, standard, true],
          [t('음료', 'Drink'), green, liquid],
        ],
        tms.at(-1) === 120 ? [0, 45, 90, 120] : [0, 60, 120, 180],
        obs.map((v, i) => [tms[i], v]),
      )}
      ${slider(t('섭취 시작 후', 'From start'), 0, tms.length - 1, x.sample)}
      <div id="gm-mass" class="gm-sub"></div>
      ${go(t('기본과 음료를 전신에서 비교', 'Compare meal vs drink on body'))}
      <p>${t('두 모형을 내 신체 설정으로 다시 계산합니다.', 'Recalculates both models with your profile.')} ${intragastric ? '08:00 · 2' : '09:00 · 5'}${minute} · GI 100 · 2.5 kcal/min</p>
      ${stat}
      ${detail(
        t('측정과 비교 방법', 'Measurement and limitations'),
        intragastric
          ? `<p>${t('포도당을 위에 직접 넣은 실험입니다. 각 방문 시작 때보다 바뀐 값을 비교합니다. 신호별로 7개 시점이 완전한 방문만 사용했습니다. 그래프는 평균이고 오차는 사람마다 계산한 뒤 평균했습니다. 구간은 사람 단위로 1만 번 재표집했습니다.', 'Glucose was delivered directly to the stomach. These are changes from each visit’s baseline. Each signal uses visits complete at all 7 follow-ups. The chart shows means. Errors are calculated within person before averaging, with 10,000 participant bootstrap resamples.')}</p>
        <p>${t('키는 170 cm로 가정하고 평균 BMI로 체중을 추정했습니다. 두 그룹 모두 75 g에서 혈당 오차가 더 커졌습니다. 인슐린 저항성, 질환과 약물은 모의하지 않습니다.', 'Height assumed 170 cm. Mass estimated from mean BMI. Both groups had larger glucose errors for the 75 g drink. Insulin resistance, illness and medication are outside the model.')}</p>`
          : `<p>${t('두 그룹 모두 물 400 mL에 탄수화물 50 g을 타서 마셨습니다. 감마카메라로 위에서 사라진 추적자 비율과 시작 시점 대비 혈당 변화를 따로 비교합니다. 0분은 계산상 기준입니다. 두 탄수화물의 실제 배출 차이를 모형이 구분하지 못합니다. 오차는 집단 평균에 대한 값입니다.', 'Both groups took 50 g in 400 mL of water. We compare tracer emptying by scintigraphy and changes in serum glucose separately. Zero is the reference. The model cannot distinguish these two carbohydrates. Errors are against group means.')}</p>`,
      )}
      ${detail(
        t('모든 시점 보기', 'All time points'),
        table(
          [t('분', 'Min'), t('연구', 'Study'), t('기본', 'Meal'), t('음료', 'Drink')],
          tms.map((m, i) => [m, fixed(obs[i]), fixed(standard[i]), fixed(liquid[i])]),
        ),
      )}
      <small>${intragastric ? 'Meyer-Gerspach et al. 2016 · 10.1371/journal.pone.0150803 · 10.6084/m9.figshare.2743669.v2' : 'Hammond et al. 2022 · Tables 1–3 · 10.3390/nu14183676 · CC BY 4.0'}</small>`;
    }
    function drinkValues() {
      const i = x.sample,
        t = times()[i],
        score = series().errors;
      return {
        pos: t,
        label: t + minute,
        values: stats(
          ['observed', 'meal', 'liquid'].map((k, j) => [
            [l.t('연구', 'Study'), l.t('기본', 'Meal'), l.t('음료', 'Drink')][j],
            fixed(trace(k)[i]),
          ]),
        ),
        mass: `${l.t('선택한 조건의 평균 절대오차', 'Selected condition MAE')}<br>${l.t('기본', 'Meal')} ${fixed(score.meal, 2)} · ${l.t('음료', 'Drink')} ${fixed(score.liquid, 2)}`,
      };
    }
    function trial() {
      const meal = (i, choice) => {
        const { amount, protein, fat } = M.volume.arms[i].recipes[choice];
        return [
          D.makeEvent('meal', 0, { amount, protein, fat, duration: 20 }),
          D.makeEvent('water', 0, { amount: 200 }),
        ];
      };
      if (x.tab === 'scan')
        return {
          events: meal(x.scan, x.recipe),
          pinned: meal(x.reference, 0),
          gastricStart: 480,
          signal: 'gut',
          trialMinute: 20 + x.scanMinute,
        };
      if (x.tab !== 'drink') return null;
      const oral = x.drink >= 3,
        amount = oral ? 50 : [10, 25, 75][x.drink],
        choices = { amount, duration: oral ? 5 : 2, gi: 1 };
      return {
        events: [D.makeEvent('meal', 0, { ...choices, drinkRate: D.drinkRate.value })],
        pinned: [D.makeEvent('meal', 0, choices)],
        gastricStart: oral ? 540 : 480,
        signal: x.outcome ? (oral ? 'gut' : 'insulin') : 'glucose',
        trialMinute: times()[x.sample],
      };
    }
    return {
      render: () => ({ flow, scan, drink, motion })[x.tab](),
      update: () => ({ flow: flowValues, scan: scanValues, drink: drinkValues })[x.tab]?.(),
      trial,
      times,
    };
  }
  S.GastricPanels = Object.freeze({ panels, button, slider, detail, chips });
})(globalThis);

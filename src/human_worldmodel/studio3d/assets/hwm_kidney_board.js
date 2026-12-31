/* Readouts come from the retained junctions. No counts or sums use
   the much smaller set of points drawn in the 3D scene. */
(function (S) {
  'use strict';
  const { icon } = S.WorldView;
  const comma = (x) => Number(x).toLocaleString('en-US');
  const fmt = (n, p = 1) =>
    n === 0
      ? '0'
      : Math.abs(n) < 0.001 || Math.abs(n) >= 1e5
        ? n.toExponential(2)
        : Math.abs(n) < 1
          ? n.toPrecision(3)
          : n.toFixed(p);
  const sign = (n, p = 1) => (Math.abs(n) < 1e-9 ? '0' : (n < 0 ? '−' : '+') + fmt(Math.abs(n), p));
  const pct = (x, ref) => 100 * (x / ref - 1);
  const delta = (v, p = 1) =>
    `<span class="kb-delta" data-sense="${Math.abs(v) < 1e-9 ? 'flat' : v > 0 ? 'up' : 'down'}">${sign(v, p)}%</span>`;
  const elapsed = (x) => (x >= 1 ? fmt(x, 2) + ' s' : fmt(x * 1000, 1) + ' ms');
  const label = (i) => '#' + i;
  const speed = (f, t, j) =>
    (f.flow[j] * 1000) / (60 * Math.PI * (t.radius[j] * 0.001 * (j === f.selected ? f.scale : 1)) ** 2);
  const pair = (name, v, unit, note = '') =>
    `<div><small>${name}</small><b>${v}</b> <small>${unit}</small>${note ? '<div>' + note + '</div>' : ''}</div>`;
  const info = (name, value) => `<div class="kb-line"><span>${name}</span><b>${value}</b></div>`;
  const row = (text, v, f, ref) => info(text, fmt(v) + ' ' + f + ' ' + delta(pct(v, ref)));
  function cutaway(d, r) {
    const x = 27 * r;
    return `<svg viewBox="0 0 84 84" aria-hidden="true"><defs>
      <radialGradient id="kb-tissue" cx=".42" cy=".4" r=".6"><stop stop-color="#1a080e"/><stop offset=".6" stop-color="#74272c"/><stop offset=".83" stop-color="#752831"/><stop offset=".84" stop-color="#ffae86"/><stop offset=".91" stop-color="#ea725c"/><stop offset="1" stop-color="#a44144"/></radialGradient>
     </defs><circle cx="42" cy="42" r="${x}" fill="url(#kb-tissue)"/>
     <circle cx="42" cy="42" r="27" stroke-dasharray="2.6 3.2" fill="none" stroke="#c5e0ed"/>
     <path d="M${42 - x} 42h${2 * x}m0 -3v6m${-2 * x} -6v6" stroke="#fff1cc" stroke-width="1.3"/></svg><span>${fmt(d, 2)} mm</span>`;
  }
  function legend(t, ui) {
    if (ui.tab === 'time')
      return dots([
        ['#576a83', t('도착 전', 'Ahead')],
        ['#ffdf7b', t('선두', 'Front')],
        ['#42d4c4', t('지난 곳', 'Reached')],
      ]);
    if (ui.mode === 'supply' && ui.layer === 'arteries')
      return dots([
        [
          '#acc3d5',
          t('전체 또는 말단을 골라 공급량 비교', 'Choose All layers or Outlets to see the supply comparison'),
        ],
      ]);
    if (ui.mode === 'supply')
      return dots([
        ['#51c9ce', t('공급 이내', 'Within supply')],
        ['#ff7b52', t('필요량 초과', 'Demand exceeds supply')],
      ]);
    if (ui.mode === 'artery') {
      const entries = [];
      if (ui.layer !== 'ends') entries.push(['#f17962', t('동맥', 'Artery')]);
      if (ui.layer !== 'arteries') entries.push(['#59cabb', t('말단 표본', 'Outlet sample')]);
      if (ui.shell && ui.layer === 'all' && !ui.isolate)
        entries.push(['#6fa9cd', t('분포 외곽', 'Density shell')]);
      return dots(entries);
    }
    const [name, scales] = {
      flow: [t('유량 · mL/min', 'Flow · mL/min'), ['≤10⁻⁵', '10⁻³', '0.1', '≥100']],
      pressure: [t('압력 · mmHg', 'Pressure · mmHg'), ['50', '75', '100', '135']],
      change: [t('기준 대비 유량', 'Flow vs reference'), ['≤−50%', '0', '≥+50%']],
    }[ui.mode];
    const colors = S.KidneyColor.ramps[ui.mode].map((v) => 'rgb(' + v.join(',') + ')').join(',');
    const positions = { pressure: [0, 25 / 85, 50 / 85, 1], flow: [0, 2 / 7, 4 / 7, 1], change: [0, 0.5, 1] }[
      ui.mode
    ];
    return `<span>${name}</span><div class="kb-ramp"><div style="background:linear-gradient(90deg,${colors})"></div>
      ${scales.map((v, i) => `<small style="left:${positions[i] * 100}%">${v}</small>`).join('')}</div>`;
  }
  function dots(a) {
    return a.map(([k, v]) => `<span><i style="--ink:${k}"></i>${v}</span>`).join('');
  }
  function family(t, f, tr) {
    const i = f.selected,
      p = t.parent[i];
    const sel = (k, up) =>
      `<button type="button" data-kb-node="${k}" aria-label="${up ? tr('상위 혈관', 'Parent') : tr('하위 혈관', 'Child')} ${t.id[k]}">${icon(up ? 'up' : 'down', 13)}${t.id[k]}</button>`;
    return (p >= 0 ? sel(p, true) : '') + t.branches[i].map((k) => sel(k, false)).join('');
  }
  function readouts(t, f, tr, clock) {
    const i = f.selected,
      b = t.baseField;
    const end = f.pressure[i],
      a = i ? f.pressure[t.parent[i]] : f.inlet;
    return `<div class="kb-fieldgrid">
    ${pair(tr('이 가지의 유량', 'Branch flow'), fmt(f.flow[i]), 'mL/min', delta(pct(f.flow[i], b.flow[i])))}
    ${pair(tr('가지 끝 압력', 'Distal pressure'), fmt(end), 'mmHg', sign(end - b.pressure[i], 2) + ' mmHg')}
    ${
      clock
        ? pair(
            tr('이 지점 도착', 'Distal arrival'),
            elapsed(clock.arrival[i]),
            '',
            tr('구간', 'Edge') + ' ' + elapsed(clock.delay[i]),
          )
        : pair(tr('구간 압력 강하', 'Pressure drop'), fmt(a - end, 2), 'mmHg', fmt(speed(f, t, i)) + ' mm/s')
    }
    </div>`;
  }
  function flux(t, f, tr, j) {
    const width = (100 * f.flow[j]) / f.total,
      b = t.baseField;
    return `<div class="kb-band">
     <div>${label(t.id[j])}<b>${fmt(f.flow[j])} mL/min</b>${delta(pct(f.flow[j], b.flow[j]))}</div>
     <div class="kb-track"><i style="width:${width}%"></i><span style="left:${(100 * b.flow[j]) / b.total}%"></span></div>
     </div>`;
  }
  function split(t, f, tr) {
    const i = f.selected,
      p = t.parent[i];
    const branch = p >= 0 ? p : 0;
    const others = t.branches[branch].filter((j) => j !== i);
    let text = `<div class="kb-heading"><strong>${tr('혈류 분배', 'Distribution')}</strong><span>${tr('막대는 전체 중 비중 · 흰 선은 기준', 'Share of total · White tick at reference')}</span></div>`;
    if (i === 0) text += t.branches[0].map((k) => flux(t, f, tr, k)).join('');
    else text += flux(t, f, tr, i) + others.map((k) => flux(t, f, tr, k)).join('');
    const deltaQ = f.total - t.baseField.total;
    const local = f.flow[i] - t.baseField.flow[i];
    return (
      text +
      `<div class="kb-change-title">${tr('기준 대비 유량 변화 · mL/min', 'Flow change vs reference · mL/min')}</div><div class="kb-offset">
     ${info(tr('선택 가지', 'Selected'), sign(local, 2))}${info(tr('나머지', 'Others'), sign(deltaQ - local, 2))}
     ${info(tr('신장 전체', 'Kidney'), sign(deltaQ, 2))}
   </div>`
    );
  }
  function changes(t, f, tr) {
    const i = f.selected,
      b = t.baseField;
    const ratio = S.Kidney.resistance(t.radius[i] * f.scale, t.length[i]) / t.base[i];
    const parent = i ? f.pressure[t.parent[i]] : f.inlet;
    return `<div class="kb-data">
     ${info(tr('이 구간의 길이', 'Hydraulic length'), fmt(t.length[i] * 0.001, 3) + ' mm')}
     ${info(tr('저항 배율', 'Resistance ratio'), fmt(ratio, 3) + '×')}
     ${info(tr('구간 양끝 압력', 'Proximal and distal pressure'), fmt(parent, 3) + ' → ' + fmt(f.pressure[i], 3) + ' mmHg')}
     ${info(tr('평균 속도 · 기준과 현재', 'Mean speed · reference to now'), fmt(speed(b, t, i), 2) + ' → ' + fmt(speed(f, t, i), 2) + ' mm/s')}
     ${info(tr('강하와 저항으로 푼 유량', 'Flow from pressure loss'), fmt(f.flow[i], 4) + ' mL/min')}
     <p>${tr('혈관을 좁히면 저항이 커집니다. 유량이 줄어도 단면적이 더 크게 줄면 그 구간의 속도는 빨라집니다. 지름에 따른 점도 변화는 반영하지만 혈관 벽 운동과 분기부 관성 손실은 생략했습니다. 큰 변화는 식의 한계를 살피는 용도입니다.', 'Narrowing raises resistance. Speed can rise even as flow falls if area falls faster. Viscosity depends on diameter. The model omits wall motion and inertial losses at branches. Use large changes to explore the limits of these assumptions.')}</p></div>`;
  }
  function vicinity(t, f, tr) {
    const i = f.selected,
      n = t.count[i],
      m = t.hidden[i];
    const summary = tr('이 가지 아래 말단', 'Downstream outlets');
    return `<div class="kb-data">
    ${info(summary, comma(n) + ' / ' + comma(t.count[0]))}
    ${info(tr('여기서 묶어 계산한 말단', 'Outlets grouped here'), comma(m))}
    ${info(tr('신장 말단 유량 변동계수', 'Kidney outlet flow CV'), fmt(f.cv, 3))}
    <p>${tr('원본 번호로 한 번에 한 구간을 바꿉니다. 가는 가지나 점을 고르면 연결된 상위 혈관을 표시합니다.', 'Change one source segment at a time. Thin context paths and dots select the upstream vessel that supplies them.')}</p></div>`;
  }
  function inspect(t, f, tr, j, context) {
    const before = t.baseField;
    return `<div class="kb-heading"><strong>${tr('비교', 'Probe')} ${label(t.id[j])}</strong>
     <span>${context ? tr('연결된 상위 혈관', 'Supplying vessel') : tr('지름 유지', 'Original diameter')}</span>
     <button type="button" data-kb-probe="close" aria-label="${tr('비교 닫기', 'Close comparison')}">${icon('close', 14)}</button></div>
    ${row(tr('유량', 'Flow'), f.flow[j], 'mL/min', before.flow[j])}
    ${info(tr('가지 끝 압력', 'Pressure'), fmt(f.pressure[j], 2) + ' mmHg')}
    <button type="button" data-kb-probe="edit">${tr('지름을 복원하고 이 혈관 조절', 'Reset diameter and edit this branch')} ${icon('right', 14)}</button>`;
  }
  function supply(t, f, tr, ui) {
    const test = S.Kidney.supply(t, f, ui.plasma);
    const fraction = test.count / t.count[0],
      percent = 100 * fraction;
    const units = 'mL/min';
    return `<div class="kb-call">
       <span>${tr('여과 식의 요구량이 공급보다 큰 말단', 'Outlets where filtration demand exceeds supply')}</span><strong>${percent.toFixed(2)}%</strong>
       <div class="kb-track"><i style="background:#ff8d69;width:${percent}%"></i></div>
       <div class="kb-line"><span>${comma(test.low)}–${comma(test.high)} / ${comma(t.count[0])}</span><span>${tr('계수 반올림 범위', 'Rounding interval')}</span></div>
    </div>
    <div class="kb-data">
       ${info(tr('식으로 계산한 전체 여과량', 'Linear rule'), fmt(f.affine, 3) + ' ' + units)}
       ${info(tr('말단별 공급 초과량의 합', 'Sum of local shortfalls'), fmt(test.excess, 3) + ' ' + units)}
       ${info(tr('각 말단에서 공급량으로 제한하면', 'Capped at each outlet'), fmt(test.bounded, 3) + ' ' + units)}
       <p>${tr('각 말단의 유량이 0에 가까워져도 원식에는 양의 상수항이 남습니다. 위의 값은 공급을 넘는 양을 잘라 본 계산입니다. 실제 사구체여과율과 손상률은 이 식으로 알 수 없습니다.', 'The published rule has a positive intercept even at vanishing flow. Capping the demand tests supply feasibility. This cannot estimate measured GFR or injury.')}</p>
       <p>${tr('헤마토크릿은 공급량 계산에만 씁니다. 혈관 저항은 원본 점도 식을 유지합니다. 점은 말단 8개당 하나의 표본입니다. 색은 근사값입니다.', 'Hematocrit changes the supply limit only. Resistances retain the published viscosity law. Dot colors are approximate for a one-in-eight sample.')}</p>
    </div>`;
  }
  function timeChart(clock, ref, limit, tr) {
    const log = limit > 1 ? Math.log1p(20 * limit) : 0;
    const from = (x) => (log ? Math.expm1(log * x) / 20 : x * limit);
    const to = (s) => (log ? Math.log1p(20 * s) / log : s / limit);
    const s = Float64Array.from({ length: 301 }, (_, i) => from(i / 300));
    const points = clock.cdf(s),
      baseline = ref.cdf(s);
    const path = (a) =>
      Array.from(a, (v, i) => (i ? 'L' : 'M') + i + ' ' + (111 - 100 * v).toFixed(3)).join('');
    const times =
      limit <= 1
        ? [0, limit * 0.25, limit * 0.5, limit * 0.75, limit]
        : limit === 5
          ? [0, 0.1, 0.5, 1, 5]
          : [0, 0.1, 1, 10, 60];
    const chart = `<svg viewBox="-8 0 356 143" fill="none" aria-label="${tr('흐른 양으로 가중한 도착 누적 비율', 'Cumulative fraction delivered by flow')}" role="img">
    <defs><linearGradient id="kb-gradient" x2="0" y2="1"><stop stop-color="#33d9c9" stop-opacity=".29"/><stop offset="1" stop-color="#33d9c9" stop-opacity="0"/></linearGradient></defs>
    ${[0, 25, 50, 75, 100].map((v) => `<path stroke="#223a4c" d="M0 ${111 - v}h300"/><text x="308" y="${115 - v}">${v}%</text>`).join('')}
    <path fill="url(#kb-gradient)" d="${path(points)}L300 111L0 111Z"/>
    <path d="${path(baseline)}" stroke="#becced" stroke-width="2.5" stroke-dasharray="4 4"/>
    <path d="${path(points)}" stroke="#58dfcb" stroke-width="1.7"/>
    ${times.map((v) => `<text x="${300 * to(v)}" y="131" text-anchor="middle">${+v.toFixed(3)}</text>`).join('')}
    <text x="313" y="131">s</text>
    <g id="kb-cursor"><path stroke="#ffd68d" d="M0 9V113"/><circle r="4" fill="#ffd68d" stroke="#131d28"/></g>
   </svg>`;
    return { chart, to, from };
  }
  function clockStats(tr, clock, ref) {
    return `<div class="kb-data">
     ${info(tr('50% 도착 · 기준과 현재', '50% delivered · reference to now'), elapsed(ref.quantile(0.5)) + ' → ' + elapsed(clock.quantile(0.5)))}
     ${info(tr('95% 도착 · 현재', '95% delivered · now'), elapsed(clock.quantile(0.95)))}
     ${info(tr('평균 체류시간', 'Mean residence time'), elapsed(clock.mean))}
     ${info(tr('동맥 내 부피', 'Arterial volume'), fmt(clock.capacity, 3) + ' mL')}
     <p>${tr('동맥 입구에 넣은 가상 표식 중 말단에 도착한 비율입니다. 각 가지로 흐르는 양을 반영하므로 점의 개수로 센 비율과 다릅니다. 평균은 부피를 전체 유량으로 나눠 계산합니다.', 'The fraction of an ideal mark reaching the outlets weights each pathway by flow. Counting dots gives a different fraction. Mean residence time is arterial volume divided by total flow.')}</p>
   </div>`;
  }
  function method(tr) {
    return `<p>${tr('한쪽 신장에서 재구성한 1,624,206개 구간을 기반으로 16,384개 조절 지점과 하위 저항을 계산합니다. 관찰 위치에 따라 말단의 유량이 매우 다릅니다. 원본 번호가 남은 구간만 조절할 수 있습니다.', 'One reconstructed kidney has 1,624,206 segments. The reduced solve preserves 16,384 editable segments and the loads below them. Outlet flows vary widely. Only retained source IDs are editable.')}</p>
     <p>${tr('기준은 원래 지름과 출구 50 mmHg입니다. 기준 입구 압력은 단독 실험에서 115 mmHg이며, 전신 연결 시 그 시각의 원래 유량에 맞춥니다. 압력은 각 구간 끝의 값입니다. 표시는 59,520개 경로와 말단 101,741개를 씁니다. 밝기는 깊이와 조명을 함께 반영합니다.', 'The reference uses original diameters and a 50 mmHg outlet. The reference inlet is 115 mmHg in isolation. When connected it matches the initial renal flow at the chosen time. Pressure is reported at the downstream end of each segment. The view draws 59,520 paths and 101,741 sampled outlets. Depth and light affect brightness.')}</p>
     <p>${tr('궤적은 이어진 점을 부드럽게 연결하고 미세 혈관은 굵게 표시합니다. 외곽은 말단 위치를 3.2 mm 폭으로 평활화한 추정면입니다. 조직을 영상에서 직접 분할한 결과가 아닙니다. 저항과 부피에는 원본에 기재된 길이와 지름을 씁니다.', 'Curves smooth the junctions and thin vessels have a minimum display width. The outline estimates where outlets lie, smoothed at 3.2 mm. It does not delineate measured tissue. Resistance and volume use the supplied lengths and diameters.')}</p>
     <p>${tr('이 실험은 한 사람의 콩팥 기능을 추정하지 않습니다. 실험 조건은 전신의 혈압, 여과량, 방광 기록에 반영되지 않습니다.', 'This model cannot estimate individual renal function. The experiment leaves body pressure, filtration and bladder records unchanged.')}</p>`;
  }
  S.KidneyBoard = Object.freeze({
    fmt,
    sign,
    comma,
    pct,
    delta,
    elapsed,
    speed,
    info,
    pair,
    cutaway,
    legend,
    family,
    readouts,
    split,
    changes,
    vicinity,
    inspect,
    supply,
    timeChart,
    clockStats,
    method,
  });
})(globalThis.HWMStudio);

/* Connect a single renal perturbation to the current day's circulation.
 * The experiment has its own cursor. No assignment reaches the daily model.
 * See tools/evidence/KIDNEY_LINK.md for matching choices and the replay grid.
 */
(function (S) {
  'use strict';
  const L = S.KidneyLink,
    K = S.Kidney,
    V = S.KidneyView;
  const { btn, bar } = V,
    { fmt, sign, info } = S.KidneyBoard;
  const state = {
    low: [4000],
    rest: [5040],
    ride: [10000, 0.651456, 0.5],
    high: [18000, 0.651456, 5 / 18],
  };
  const cuts = ['head_neck', 'arms', 'trunk', 'renal', 'pelvis', 'legs', 'left', 'right'];
  const printed = (x, n = 1) => Number(x.toFixed(n));
  function markup(t) {
    const flow = t('심박출량', 'Cardiac output'),
      at = t('일정 시각', 'Day cursor');
    return `<section id="kb-boundary" hidden>
   <div class="kb-bar">
    <div id="kb-source" class="kb-bar">
     <select id="kb-circuit" aria-label="${t('전신 조건', 'Circulation')}">
       <option value="day">${t('현재 일정', 'My day')}</option>
       <option value="low">4 L/min · ${t('기본', 'Fixed')}</option>
       <option value="rest">5.04 L/min · ${t('기본', 'Fixed')}</option>
       <option value="ride">10 L/min · ${t('운동', 'Active')}</option>
       <option value="high">18 L/min · ${t('운동', 'Active')}</option>
     </select>
     <div class="kb-set" id="kb-sides">${bar('side', { 0: t('왼쪽', 'Left'), 1: t('오른쪽', 'Right') })}</div>
    </div>
    ${btn('relink', t('전신 조건 다시 열기', 'Edit systemic input'))}
    ${btn('detach', t('전신 연결 해제와 수동 입력 복원', 'Disconnect and restore manual input'), t('연결 해제', 'Unlink'))}
   </div>
   <div id="kb-schedule">
     <div class="kb-bar">
        <output id="kb-now" for="kb-minute"></output>
        <div id="kb-program">
         <svg id="kb-history" viewBox="0 0 360 32" preserveAspectRatio="none" aria-hidden="true"></svg>
         <input id="kb-minute" type="range" min="0" step="1" aria-label="${at}">
        </div>
        ${btn('here', t('일정의 원래 시각', 'Original day cursor'), t('지금', 'Now'))}
        ${btn('peak', t('심박출량이 가장 높은 시각', 'Peak cardiac output'), t('최고점', 'Peak'))}
     </div>
     <div class="kb-heading"><span id="kb-activity"></span>${btn('adapt', t('활동에 따른 다리 혈류 조절', 'Leg recruitment during activity'), t('다리 혈류 조절', 'Active legs'))}</div>
   </div>
   <div id="kb-constraint" class="kb-heading"><span>${flow}</span><strong id="kb-cardiac"></strong><span id="kb-origin"></span></div>
   </section>`;
  }
  function result(t) {
    return `<section id="kb-network" hidden>
    <div id="kb-balances"></div>
    ${btn('aggregate', t('전신 유량만 저장', 'Save systemic flows only'), t('전신 유량 저장 · JSON', 'Systemic flows · JSON'), 'hidden')}
    <details><summary>${t('입구 압력과 연결 방식 비교', 'How the two models are connected')}</summary>
    <div id="kb-matching"></div></details>
    <p>${t('이 시각의 심박출량과 다른 혈관의 저항을 고정하고 평균 유량을 다시 계산합니다. 원래 지름과 비교합니다. 능동적인 신장 조절이나 배뇨량 변화는 포함하지 않습니다.', 'Cardiac output and other loads stay fixed at this instant. Means are compared with the original diameter. Active renal regulation and changes in urine production are outside this calculation.')}</p>
   </section>`;
  }
  function blank(t) {
    return `<div id="kb-outside" role="status" hidden>
    <div><strong>${t('신장 모형의 압력 범위 밖입니다', 'Outside the kidney pressure range')}</strong>
    <b id="kb-needed"></b>
    <p>${t('기준과 변경 후의 입구 압력이 모두 85–135 mmHg일 때만 신장 내부를 계산해 보여줍니다. 전신 혈류 비교는 아래에서 볼 수 있습니다.', 'The organ view needs both inlet pressures within 85–135 mmHg. The systemic flow comparison remains available.')}</p>
    ${btn('example', t('5.04 L/min에서 비교', 'Compare at 5.04 L/min'))}</div></div>`;
  }
  function driveName(d, t) {
    if (!d.enabled) return t('고정 저항', 'Fixed loads');
    if (d.activity === 'rest') return t('기본 분배', 'Baseline split');
    if (d.recovering) return t('회복 추정', 'Recovery estimate');
    if (d.activity === 'gait') return t('보행·달리기 외삽', 'Gait extrapolation');
    if (d.reserve < 0.3) return t('저강도 외삽', 'Low-load estimate');
    return t('사이클 연구 평균', 'Cycling mean');
  }
  function graph(day) {
    const data = day.data.flow,
      n = day.n;
    let peak = 0;
    for (let i = 1; i <= n; i++) if (data[i] > data[peak]) peak = i;
    const line = Array.from(
      { length: n + 1 },
      (_, i) => printed((i * 360) / Math.max(1, n)) + ',' + printed(31 - (29 * data[i]) / data[peak]),
    ).join(' ');
    const svg = `<polygon points="0,32 ${line} 360,32" fill="#1a414e"/><polyline points="${line}" fill="none" stroke="#77dcda" stroke-width="1.6" vector-effect="non-scaling-stroke"/>`;
    return { peak, svg };
  }
  function bars(t, side, net, x) {
    const labels = [
      t('머리·목', 'Head & neck'),
      t('양팔', 'Arms'),
      t('흉벽·복부', 'Trunk'),
      t('양쪽 신장', 'Kidneys'),
      t('골반', 'Pelvis'),
      t('양다리', 'Legs'),
      t('왼쪽', 'Left'),
      t('오른쪽', 'Right'),
    ];
    const { before: u, after: v } = x;
    const ink = S.Perfusion.colors;
    const delta = v.map((q, i) => q - u[i]);
    const bound = Math.max(...delta.map(Math.abs), 1);
    const signed = (q) => (Math.abs(q) < 1e-8 ? '0' : sign(q));
    function row(i) {
      const primary = 6 + side === i;
      const w = Math.min(50, (50 * Math.abs(delta[i])) / bound);
      const cls = delta[i] < -1e-8 ? 'loss' : delta[i] > 1e-8 ? 'gain' : 'flat';
      return `<div class="kb-balance" data-sense="${cls}" data-index="${i}" style="--color:${ink[i] ?? ink[3]}">
       <span>${i < 6 ? '<i></i>' : primary ? '●' : '○'} ${labels[i]}</span><span>${fmt(u[i])}</span>
       <b>${fmt(v[i])}</b><span class="kb-shift" aria-hidden="true"><i style="width:${w}%"></i></span>
       <strong>${signed(delta[i])}</strong></div>`;
    }
    const total = v.slice(0, 6).reduce((s, e) => s + e, 0);
    const top = `<div class="kb-balance kb-balance-key">
      <span>mL/min</span><span>${t('원래', 'Before')}</span><span>${t('현재', 'Now')}</span>
      <span>−　/　+</span><span>${t('변화', 'Change')}</span></div>`;
    const strip = v
      .slice(0, 6)
      .map((q, i) => `<i style="width:${(100 * q) / net.output}%;background:${ink[i]}"></i>`)
      .join('');
    return `<div class="kb-heading"><strong>${t('전신의 혈류 분배', 'Circulation')}</strong><span>${t('여섯 영역 합계', 'Six regions')} <b id="kb-total">${(total / 1000).toFixed(3)}</b> L/min</span></div>
      <div class="kb-ribbon" aria-hidden="true">${strip}</div>${top}${[0, 1, 2, 3, 4, 5].map(row).join('')}
      <div class="kb-subset"><div class="kb-heading"><strong>${t('양쪽 신장 내역', 'Kidneys in detail')}</strong><span>● ${t('연결한 쪽 · 위 합계에 포함', 'Connected side · Included above')}</span></div>
      ${row(6)}${row(7)}</div>`;
  }
  function explain(t, net, x) {
    const { here } = net,
      unit = ' mL/min';
    const loss = x.before[here] / x.ratio - x.before[here];
    return `<p>${t('같은 신장 모형을 왼쪽이나 오른쪽에 가상으로 연결합니다. 전신 쪽 한 신장의 말단 저항에 신장 모형의 저항 변화 비율을 곱합니다. 입구 압력은 두 유량이 같아지도록 역산합니다. 실제 혈압과는 다릅니다.', 'The same reconstruction can be attached on either side. The organ resistance ratio scales one systemic terminal load. We infer the organ inlet pressure needed to match flows. It has a different reference from arterial blood pressure.')}</p>
     ${info(t('입구 압력', 'Organ inlet'), fmt(x.initial, 2) + ' → ' + fmt(x.inlet, 2) + ' mmHg')}
     ${info(t('등가 저항 비', 'Resistance ratio'), x.ratio.toFixed(4) + '×')}
     ${info(t('연결한 쪽 유량', 'Connected kidney'), fmt(x.after[here], 2) + unit)}
     ${info(t('저항 변화량을 더하면', 'Add the resistance change'), x.alt ? fmt(x.alt[here], 2) + unit : '—')}
     ${info(t('고정 압력 가정의 합계 오차', 'Output error at fixed pressure'), sign(loss, 2) + unit)}
     <p>${t('다리 혈류 조절은 사이클 실험의 평균을 사용합니다. 다른 활동은 외삽입니다. 가상 조작은 현재 일정에 저장되지 않습니다.', 'Leg recruitment uses cycling study means. Other activities are extrapolations. Experiments leave the day unchanged.')}</p>`;
  }
  function record(input, net, x) {
    return {
      boundary: 'fixed cardiac output, relative terminal resistance, cycle mean',
      cardiac_output_mL_min: net.output,
      leg_target: input.share,
      rest_fraction: input.rest,
      side: net.side ? 'right' : 'left',
      site: net.id,
      load_ratio: x.ratio,
      order: cuts,
      renal_components_included: true,
      original_mL_min: x.before,
      altered_mL_min: x.after,
      additive_load_mL_min: x.alt,
      residual_mL_min: x.error,
      required_inlet_mmHg: [x.initial, x.inlet],
      organ_pair_supported: x.inRange && x.baselineInRange,
    };
  }
  function create(t, st, config, ui, q, click, on, press, group, redraw, detach) {
    const day = st.result.current;
    const entry = st.minute;
    const { peak, svg } = graph(day);
    let minute = config.peak ? peak : entry,
      side = config.side === 1 ? 1 : 0;
    let source = Object.hasOwn(state, config.source) ? config.source : 'day',
      enabled = config.adapt !== false;
    let input,
      net,
      current = null,
      baseline,
      raw;
    q('minute').max = day.n;
    q('history').innerHTML = svg;
    function invalidate(fast = false) {
      net = null;
      ui.probe = null;
      redraw(fast);
    }
    const change = (value) => {
      source = value;
      invalidate();
    };
    on(q('circuit'), 'change', () => change(q('circuit').value));
    click('example', () => change('rest'));
    click('adapt', () => {
      enabled = !enabled;
      invalidate();
    });
    group('side', (i) => {
      side = +i;
      invalidate();
    });
    click('here', () => {
      minute = entry;
      invalidate();
    });
    click('peak', () => {
      minute = peak;
      invalidate();
    });
    on(q('minute'), 'input', () => {
      minute = q('minute').valueAsNumber;
      invalidate(true);
    });
    click('detach', detach);
    click('relink', () => {
      ui.tab = 'body';
      redraw();
    });
    function solve(original, index, scale) {
      if (!net) {
        input = source === 'day' ? L.at(day, minute, enabled) : L.state(...state[source]);
        net = L.prepare(input, side);
        current = null;
        baseline = null;
      }
      if (!current || raw.selected !== index || raw.scale !== scale) {
        raw = K.solve(original, { selected: index, scale });
        current = L.transfer(net, original.baseField.total, raw.total);
        if (current.inRange && current.baselineInRange) {
          baseline ??= K.solve(original, { inlet: current.initial });
          current.field = K.solve(original, { selected: index, scale, inlet: current.inlet });
        }
      }
      const blocked = !current.field;
      return { base: blocked ? original.baseField : baseline, field: current.field || raw, blocked };
    }
    function render() {
      const active = ui.connected && ui.tab !== 'people',
        body = ui.tab === 'body';
      q('boundary').hidden = !active;
      q('network').hidden = !body;
      q('inlet-row').hidden = active;
      q('match-row').hidden = !active;
      q('outside').hidden = !ui.blocked;
      q('aggregate').hidden = !ui.blocked;
      q('viewport').inert = !!ui.blocked;
      if (!active) return;
      const x = current,
        d = input.drive;
      const moment = st.l.at(st.start, minute);
      const label = side ? t('오른쪽', 'Right') : t('왼쪽', 'Left');
      const output = (net.output / 1000).toFixed(3) + ' L/min';
      q('circuit').value = source;
      press('side', side);
      q('relink').hidden = body;
      q('source').hidden = q('constraint').hidden = !body;
      q('schedule').hidden = !body || !d;
      q('relink').textContent =
        t('전신', 'Body') + ' · ' + label + ' · ' + (d ? moment + ' · ' : '') + output;
      q('matched').textContent = fmt(x.initial, 2) + ' → ' + fmt(x.inlet, 2) + ' mmHg';
      q('matched').dataset.outside = String(!!ui.blocked);
      q('needed').textContent = q('matched').textContent;
      if (!body) return;
      q('cardiac').textContent = output;
      q('origin').textContent = d
        ? d.high
          ? t('운동 연구 범위 밖', 'Outside cycling range')
          : t('모의 일정 · 평균', 'Simulated day · mean')
        : t('가상 조건 · 평균', 'Test setting · mean');
      if (d) {
        q('now').textContent = moment;
        q('minute').value = minute;
        q('minute').setAttribute('aria-valuetext', moment + ' · ' + output);
        q('activity').textContent = driveName(d, t);
        q('adapt').setAttribute('aria-pressed', String(enabled));
      }
      q('balances').innerHTML = bars(t, side, net, x);
      q('matching').innerHTML = explain(t, net, x);
    }
    return {
      solve,
      render,
      record: () => (ui.connected ? record(input, net, current) : undefined),
      name: () => (side ? t('오른쪽 신장', 'Right kidney') : t('왼쪽 신장', 'Left kidney')),
    };
  }
  S.KidneySystem = Object.freeze({ markup, result, blank, create, record });
})(globalThis.HWMStudio);

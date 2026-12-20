/* Population curves from Cheung et al. and the existing simulation.
 * Only the protocol (timing and dose) can be transferred to the body. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics,
    Q = S.SleepGlucoseData,
    V = S.WorldView;
  const num = (x) => x.toFixed(2);
  const delta = (x) => (x > 0 ? '+' : '') + num(x);
  const key = (st) => (st.signal ? 'insulin' : 'glucose');
  const unit = (st) => (st.signal ? 'mIU/L' : 'mmol/L');
  const area = (st) => (st.signal ? 'mIU·min/L' : 'mmol·min/L');
  const label = (k, t) => [t('기준', 'Baseline'), t('1차', 'Block 1'), t('2차', 'Block 2')][k];
  function buttons(name, values, active) {
    return values
      .map(
        (v, k) =>
          `<button type="button" class="sl-button" data-sg="${name}${k}" aria-pressed="${active === k}">${v}</button>`,
      )
      .join('');
  }
  function selectSignal(st, l) {
    return buttons('signal', [l.name('glucose'), l.name('insulin')], st.signal);
  }
  function protocol(st) {
    const log = Q.groups[st.group].nights;
    return [8, 8, ...log, ...(st.cycle ? [8, 8, ...log] : [])];
  }
  function records(st) {
    const name = key(st),
      g = Q.groups[st.group];
    return [g[name][0], g[name][1 + st.cycle], Q.models[+!!st.group][name]];
  }
  function title(st, t) {
    return [t('기준일', 'Baseline'), label(1 + st.cycle, t), t('모형', 'Model')];
  }
  function plot(st, { t, name }) {
    const data = records(st),
      times = Q.times;
    const vmax = st.signal ? 150 : 10;
    const vmin = st.signal ? 0 : 2;
    const ticks = st.signal ? 5 : 4;
    const start = 41,
      end = 556,
      top = 16,
      bottom = 209;
    const x = (i) => start + ((end - start) * times[i]) / 120,
      y = (v) => top + ((bottom - top) * (vmax - v)) / (vmax - vmin);
    const grid = Array.from({ length: ticks + 1 }, (_, i) => {
      const v = vmin + (i * (vmax - vmin)) / ticks;
      return `<path d="M${start} ${y(v)} H${end}" stroke="#304658"/><text x="${start - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
    }).join('');
    const colors = ['#9baecf', '#6ce5d8', '#ffb773'];
    const items = data
      .map(({ curve, sem }, k) => {
        const path = curve.map((v, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(v)).join(' ');
        const points = curve
          .map((v, i) => {
            const y1 = y(v + (sem?.[i] ?? 0)),
              y2 = y(v - (sem?.[i] ?? 0));
            return `${k === 1 ? `<path d="M${x(i) - 4} ${y1} h8 m-4 0 V${y2} m-4 0 h8" stroke-width="1.8" opacity=".85"/>` : ''}
       <circle cx="${x(i)}" cy="${y(v)}" r="${i === st.reading ? 5.2 : 3.4}" fill="${i === st.reading ? colors[k] : '#0c1c2a'}" stroke-width="2"/>`;
          })
          .join('');
        return `<g stroke="${colors[k]}" fill="none"><path d="${path}" stroke-width="${k === 1 ? 3 : 2.3}" stroke-dasharray="${['4 4', 'none', '10 5'][k]}" stroke-linejoin="round"/>${points}</g>`;
      })
      .join('');
    const description =
      name(key(st)) +
      ' · ' +
      unit(st) +
      ' · ' +
      title(st, t)
        .map((s, k) => s + ' ' + data[k].curve.map(num).join(', '))
        .join(' · ');
    return `<div class="sg-chart-title"><strong>${name(key(st))} · ${unit(st)}</strong>${title(st, t)
      .map((v, i) => `<span style="color:${colors[i]}">${v}</span>`)
      .join('')}</div>
 <svg viewBox="0 0 576 245" id="sg-chart" role="img" aria-label="${description}"><g fill="#abc0d5">${grid}
 ${times.map((v, i) => `<text x="${x(i)}" y="234" text-anchor="middle">${v}</text>`).join('')}</g>
 <path d="M${x(st.reading)} ${top} V${bottom}" stroke="#a0c5d4" opacity=".75"/>${items}</svg>
 <div class="sg-sample"><span>${t('섭취 후', 'Time')} · min</span><div class="sl-cluster">${buttons('reading', times, st.reading)}</div></div>
 <div class="sg-samples">${title(st, t)
   .map(
     (v, k) =>
       `<div style="--sample:${colors[k]}"><span>${v}</span><strong>${num(data[k].curve[st.reading])}</strong>${k === 2 ? `<small>${unit(st)}</small>` : `<small>± ${num(data[k].sem[st.reading])} SEM</small>`}</div>`,
   )
   .join('')}</div>
 <p>${t('연구 평균과 모형을 같은 5개 시점에서 비교합니다. 세로 막대는 선택한 회차 평균의 표준오차입니다.', 'Group estimates and the model share five sample times. Vertical bars show one standard error for the selected block.')}</p>`;
  }
  function chart(st, l) {
    const { t } = l;
    const g = Q.groups[st.group];
    const bars = protocol(st);
    return `<div class="sg-heading"><div><small>75 g OGTT · ${t('싱가포르', 'Singapore')} · n = 48</small>
 <h3>${t('수면 일정과 포도당 반응', 'Sleep and the glucose challenge')}</h3></div><div class="sl-cluster">${buttons('cycle', [label(1, t), label(2, t)], st.cycle)}</div></div>
 <div class="sl-cluster sg-groups">${buttons('group', [t('대조 8 h', 'Control 8 h'), t('매일 6 h', 'Fixed 6 h'), t('변동 8·4·6 h', 'Variable 8·4·6 h')], st.group)}</div>
 <div class="sg-pillars">${bars.map((v, i) => `<div style="--hours:${v}" class="${i < 2 ? 'sg-base' : i === 7 || i === 8 ? 'sg-rest' : ''}"><i>${v}</i></div>`).join('')}</div>
 <div class="sg-caption"><span>${t('침대에 머물도록 정한 시간', 'Scheduled time in bed')} · h</span><span>${t('선택 집단', 'Selected group')} · n = ${g.n}</span></div>
 ${plot(st, l)}`;
  }
  function side(st, { t, name }) {
    const marker = key(st),
      rows = records(st),
      control = Q.groups[0][marker];
    const [base, visit, model] = rows,
      ref = Q.models[0][marker];
    const gap = visit.auc - base.auc;
    const common = control[st.cycle + 1].auc - control[0].auc;
    const { maeZero, maeModel } = Q.contrasts[marker];
    const a = Q.acute,
      difference = (x) => delta(x[1] - x[0]);
    return `<div class="sl-flag">${t('연구 결과', 'STUDY RESULTS')} · ${area(st)}</div>
 <h3>${t('2시간 ', '2-hour ')}${name(marker)} ${t('곡선 면적', 'AUC')}</h3>
 <table class="sl-table sg-table"><thead><tr><th>${t('방문', 'Visit')}</th><th>${t('연구', 'Study')}</th><th>${t('모형', 'Model')}</th></tr></thead><tbody>
 <tr><th>${label(0, t)}</th><td>${num(base.auc)}</td><td>${num(ref.auc)}</td></tr>
 <tr><th>${label(st.cycle + 1, t)}</th><td>${num(visit.auc)}</td><td>${num(model.auc)}</td></tr>
 <tr class="sl-lit"><th>${t('변화', 'Change')}</th><td id="sg-change">${delta(gap)}</td><td>${delta(model.auc - ref.auc)}</td></tr>
 ${st.group ? `<tr><th>${t('대조군 보정', 'Net of control')}</th><td id="sg-contrast">${delta(gap - common)}</td><td>${delta(model.auc - ref.auc)}</td></tr>` : ''}</tbody></table>
 <p>${label(st.cycle + 1, t)} · ${t('연구 평균의 95% 신뢰구간', '95% CI of the study mean')}<br>${num(visit.ci[0])} – ${num(visit.ci[1])} ${area(st)}</p>
 <div class="sl-call">${st.group ? t(`대조군의 변화(${delta(common)})를 빼면 위의 보정값이 됩니다. `, `Subtracting the control change (${delta(common)}) gives the net value. `) : ''}${t('집단에 따라 변화가 다르다는 통계적 근거는 부족합니다.', 'Changes over visits did not differ significantly by group.')} ${t('집단 × 방문', 'Group × visit')} p = ${Q.p[marker].toFixed(2)}</div>
 <p>${t('각 회차의 마지막 밤은 두 수면 단축 집단 모두 6시간입니다. 혈당 모형은 그보다 앞선 밤의 차이를 반영하지 못합니다.', 'Both short schedules end with 6 h. The glucose model does not distinguish previous nights.')}</p>
 <button class="sl-apply" type="button" data-w="sleep-apply" ${!st.group ? 'disabled' : ''}>${V.icon('pair', 16)}${t('전신에서 8시간과 비교', 'Compare with 8 h in 3D')}</button>
 <p>${!st.group ? t('단축 집단을 선택하면 전신 비교를 열 수 있습니다.', 'Select a short schedule to enable replay.') : t(`현재 신체 설정을 유지하고 일정을 선택한 수면 조건과 오전 9시 포도당 음료로 교체합니다. ${Q.times[st.reading]}분 시점에서 시작합니다. 실행 취소로 되돌릴 수 있습니다.`, `Keep your profile and replace events with this sleep schedule and a 09:00 glucose drink. Opens at minute ${Q.times[st.reading]}. Undo restores your schedule.`)}</p>
 <details><summary>${t('두 회차의 모형 오차', 'Errors across both blocks')}</summary>
 <p>${t('두 단축 집단 × 두 회차에서 대조군을 보정한 변화량 네 개의 평균 절대 오차입니다. 참여자와 대조군이 중복됩니다.', 'Mean absolute errors across four changes net of control in the two short groups. The same participants and control group contribute twice.')}</p>
 <p>${t('변화 없음', 'Zero change')} ${num(maeZero)} · ${t('모형', 'Model')} ${num(maeModel)} ${area(st)}</p>
 <p>${st.signal ? t('세 집단의 인슐린 면적이 모두 늘었지만 대조군이 더 늘었습니다. 모형은 대조군을 뺀 변화 방향을 반대로 추정했습니다.', 'Insulin area increased in every group, most in controls. The model gives the wrong sign for the changes net of control.') : t('수면 일정의 효과나 개인 예측력을 입증하기에는 부족합니다.', 'These contrasts cannot establish an effect of the schedule or personal accuracy.')}</p></details>
 <details><summary>${t('하룻밤 3시간 제한 연구', 'One night restricted to 3 h')}</summary>
 <p>${t('별도의 남성 11명 교차 연구에서 8시간과 3시간 수면 기회를 비교했습니다. 두 조건 모두 아침 운동은 없었습니다.', 'An independent crossover in 11 men compared 8 and 3 h sleep opportunities, both without morning exercise.')}</p>
 <p>${t('2시간 혈당 면적 변화', '2-hour glucose area change')} · mmol·min/L</p>
 <p>${t('연구', 'Study')} <b>${difference(a.observed)}</b> · ${t('모형', 'Model')} <b>${difference(a.model)}</b></p>
 <p>${t('모형은 증가폭을 작게 추정했습니다. 두 연구는 서로 다른 조건이므로 합산하지 않습니다.', 'The model underestimated the rise. The two protocols are separate.')}</p>
 <p>Hsu et al. · DOI 10.1007/s00421-025-05909-9</p></details>
 <details><summary>${t('실험 조건과 출처', 'Protocol and source')}</summary>
 <p>${t('기준 이틀 뒤 5일씩 두 회차, 사이에 이틀 회복했습니다. 회차 마지막 날 아침 포도당 75 g을 마시고 채혈했습니다. 총면적은 공복을 포함한 논문 추정치로, 반올림된 선 그래프를 적분한 값과 약간 다릅니다.', 'Two baseline nights, then two five-night blocks with two recovery nights between. A 75 g glucose challenge followed each block. Published total areas include the fasting level and differ slightly from integrating the rounded means.')}</p>
 <p>${t('모형은 정한 시간을 모두 잔다고 가정합니다. 실제 수면은 더 짧을 수 있습니다. 그래프는 23세, 170 cm, 60.7 kg, 공복 90 mg/dL, 09:00부터 5분간 섭취, 위 배출 한도 2.5 kcal/min을 가정했습니다.', 'The model treats assigned time in bed as sleep. Actual sleep can be shorter. Chart assumptions are age 23, 170 cm, 60.7 kg, fasting 90 mg/dL, 5 min intake from 09:00 and 2.5 kcal/min gastric limit.')}</p>
 <p>Cheung et al. · Sleep · T1, S1–S3 · CC BY 4.0 · DOI 10.1093/sleep/zsaf339</p>
 <p>${t('표를 그래프로 다시 그리고 모형과 비교했습니다. 뇌파 자료와 참여자가 다릅니다.', 'Table data adapted for plotting and comparison. The EEG study had different participants.')}</p></details>`;
  }
  function replay(st) {
    if (!st.group) return null;
    const nights = protocol(st);
    const plan = (arr) =>
      D.check([
        D.makeEvent('sleep', 0, { amount: arr.at(-1), earlier: arr.slice(0, -1) }),
        D.makeEvent('meal', 0, { amount: 75, duration: 5, drinkRate: 2.5 }),
      ]);
    return {
      events: plan(nights),
      pinned: plan(nights.map(() => 8)),
      minute: Q.times[st.reading],
      metric: key(st),
    };
  }
  S.SleepGlucose = Object.freeze({ chart, side, selectSignal, replay });
})(globalThis);

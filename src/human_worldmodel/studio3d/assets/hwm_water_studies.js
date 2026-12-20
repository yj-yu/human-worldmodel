/* Water experiments use their own clock. A sample is drawn immediately
 * before the hypothetical emptying at that visit. Reported observations
 * are cumulative group means. See tools/evidence/WATER.md. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics,
    U = S.Urinary;
  const { survey, trials } = S.WaterData;
  const studies = {
    Berry: ['Berry 2020', '10.3390/nu12051502', 'Fig. 2A'],
    Pence: ['Pence & Bloomer 2020', '10.3390/nu12103030', 'Fig. 4'],
    young: ['Rodriguez-Sanchez & Galloway 2023', '10.1007/s00421-023-05241-0', 'Table 3'],
    metered: ['Boyd-Shiwarski 2025', '10.3390/nu17030585', 'Table 3'],
    repeat1: ['Bassett 2026', '10.3390/nu18193279', 'Fig. 3A'],
  };
  studies.older = studies.young;
  studies.repeat2 = studies.repeat1;
  const signed = (a, n = 0) => {
    const v = Number(a.toFixed(n));
    return (v < 0 ? '−' : v > 0 ? '+' : '') + Math.abs(v).toFixed(n);
  };
  const source = (key) => studies[key];
  function trialName(g, t) {
    return {
      Berry: t('30분 · 모형 적합', '30 min · fitting group'),
      Pence: t('30분 · 별도 집단', '30 min · new group'),
      young: t('60분 · 젊은 남성', '60 min · younger men'),
      older: t('60분 · 고령 남성', '60 min · older men'),
      metered: t('4시간 · 16회 분할', '4 h · 16 portions'),
      repeat1: t('30분 · 첫 방문', '30 min · visit 1'),
      repeat2: t('30분 · 재방문', '30 min · visit 2'),
    }[g.id];
  }
  function replay(g, alternate = false) {
    const offset = Math.min(0, g.start, g.alternative?.start ?? 0, ...g.drinks.map((d) => d[0]));
    const list = g.drinks.map(([at, amount]) => D.makeEvent('water', at - offset, { amount }));
    const run = D.plan({}, list, g.times.at(-1) - offset);
    const start = (alternate && g.alternative ? g.alternative.start : g.start) - offset;
    const samples = g.times.map((x) => x - offset),
      rate = 1;
    const total = Float64Array.from({ length: run.n + 1 }, (_, i) =>
      i < start ? 0 : U.collected(run, i, start, rate).total,
    );
    const predicted = samples.map((i) => total[i]);
    const transferred = g.lookup ? g.times.map((i) => trials[0].observed[trials[0].times.indexOf(i)]) : null;
    const intervals = samples.map((i, k) => total[i] - (k ? total[samples[k - 1]] : 0));
    function at(minute) {
      if (minute < start) return { total: 0, extra: 0, baseline: 0, current: null };
      let last = start;
      for (const i of samples) if (i < minute) last = i;
      return U.collected(run, minute, last, rate);
    }
    return { g, offset, start, run, rate, samples, total, predicted, transferred, intervals, at };
  }
  function records() {
    const rows = [
      'trial_id,n,doi,minute_from_test_start,cumulative_observed_approx_ml,primary_start_min,cumulative_model_ml,bias_ml,background_only_ml,interval_model_ml,other_start_min,cumulative_other_start_ml,berry_reference_ml',
    ];
    for (const g of trials) {
      const r = replay(g),
        alt = g.alternative ? replay(g, true) : null;
      for (const [j, t] of g.times.entries()) {
        rows.push(
          [
            g.id,
            g.n,
            studies[g.id][1],
            t,
            g.observed[j],
            g.start,
            r.predicted[j].toFixed(2),
            (r.predicted[j] - g.observed[j]).toFixed(2),
            g.base[j],
            r.intervals[j].toFixed(2),
            g.alternative?.start ?? '',
            alt?.predicted[j].toFixed(2) ?? '',
            r.transferred?.[j] ?? '',
          ].join(','),
        );
      }
    }
    return rows.join('\r\n') + '\r\n';
  }
  function surveyText(t, group) {
    const entry = survey[group],
      [a, b, c] = entry.quartiles;
    const ranges = survey.map((r, i) =>
      i === 0 ? t('성인 전체', 'All adults') : r.age === 75 ? '75+' : r.age + '–' + r.upper,
    );
    return `<div class="wr-study-title"><span>NHANES 2017–2020</span><select id="wr-age" aria-label="${t('연령대', 'Age group')}">${ranges.map((label, i) => `<option value="${i}" ${i === group ? 'selected' : ''}>${label}</option>`).join('')}</select></div>
 <p>${t('미국 검진에서 수집량을 경과 시간으로 나눴습니다.', 'US examination collections divided by elapsed minutes.')} ${t('가중 중앙값', 'Weighted median')} <strong>${b.toFixed(3)}</strong> mL/min · ${t('평균', 'Mean')} ${entry.mean.toFixed(3)} · n = ${entry.n.toLocaleString('en-US')} / ${entry.examined.toLocaleString('en-US')}</p>
 <div class="wr-quartiles"><span>25% <b>${a.toFixed(3)}</b></span><span>50% <b>${b.toFixed(3)}</b></span><span>75% <b>${c.toFixed(3)}</b></span></div>
 <button type="button" data-wr="median">${t('중앙값을 배경값에 적용', 'Use median as background')}</button>
 <p>${t('직전 배뇨 시각과 최근 섭취량의 영향을 받습니다. 하루 배출량이나 개인의 정상 범위를 추정할 수 없습니다.', 'Recent drinks and the previous void influence spot measurements. A spot rate cannot establish daily output or a personal reference range.')}</p>`;
  }
  function sourceNote(g, t) {
    if (g.id === 'Berry')
      return t(
        '500mL 사전 섭취 후 1L를 네 번에 나눠 마신 집단입니다. 이 다섯 시점에 배출 시간 상수 113분을 맞췄습니다. 그림 판독 오차 약 ±15mL, 마지막은 본문 수치입니다.',
        '500 mL preload, then 1 L in four portions. The 113 min output time constant fits these five points. Reading error about ±15 mL. Last value from text.',
      );
    if (g.id === 'Pence')
      return t(
        '473mL 사전 섭취 후 1L를 네 번에 나눴습니다. 그림 판독 오차 약 ±10mL입니다.',
        '473 mL preload followed by 1 L in four portions. Plot reading error about ±10 mL.',
      );
    if (g.id === 'metered')
      return t(
        '15분마다 62.5mL씩 16번 마셨습니다. 사전 음료는 양이 불명확해 제외했습니다. 표의 네 구간을 합산했습니다.',
        'Sixteen 62.5 mL portions at 15 min intervals. An optional unquantified preload was omitted. The four intervals were summed.',
      );
    if (g.id.startsWith('repeat'))
      return t(
        '같은 15명이 두 번 참여했습니다. 500mL 사전 섭취 전을 기준으로 잡았습니다. 그림 판독 오차는 약 ±20mL입니다.',
        'The same 15 people attended both visits. Counting starts before a 500 mL preload. Reading error about ±20 mL.',
      );
    return t(
      '500mL 사전 섭취 뒤 15분마다 250mL씩 네 번 마셨습니다. 두 연령군의 실측값은 달랐지만 이 모형에서는 구분할 수 없습니다.',
      'After 500 mL, four 250 mL portions at 15 min intervals. The age groups differ in the measurements. The model gives both groups the same curve.',
    );
  }
  function studyText(t, r, alternate) {
    const { g, offset, start, transferred } = r;
    const [title, doi, part] = source(g.id);
    const [mae, bias] = alternate ? g.alternative.score : g.score;
    const other = alternate ? g : g.alternative;
    const item = (key, v) => `<span>${key}<b>${v}</b></span>`;
    return `<div class="wr-study-title"><span>${t('생수 1 L · 누적 소변량', '1 L water · cumulative urine')}</span><b>n = ${g.n}</b></div>
 <select id="wr-protocol" aria-label="${t('연구 집단', 'Study arm')}">${trials.map((x, i) => `<option value="${i}" ${x === g ? 'selected' : ''}>${trialName(x, t)} · ${source(x.id)[0].split(' ')[0]}</option>`).join('')}</select>
 <div class="wr-factors"><span>${t('수집 시작', 'Collection starts')} <strong>${signed(offset + start)} min</strong></span>${other ? `<button type="button" data-wr="alternate">${t('시작을 ', 'Set start to ')}${signed(other.start)} min${t('으로 변경', '')}</button>` : `<span>${t('배경', 'Background')} 1 mL/min</span>`}</div>
 <div id="wr-plot"></div>
 <div class="wr-keys"><span>${t('모형', 'Model')}</span><span>${t('집단 실측', 'Observed')}</span>${transferred ? `<span>Berry 2020</span>` : ''}</div>
 <div class="wr-samples">
 <div><span>min</span><span>${t('실측', 'Observed')}</span><span>${t('계산', 'Model')}</span><span>${t('차이', 'Error')} · mL</span></div>
 ${g.times.map((v, i) => `<button type="button" data-wr="point${i}"><span>+${v}</span><span>${g.observed[i]}</span><span>${Math.round(r.predicted[i])}</span><span>${signed(r.predicted[i] - g.observed[i])}</span></button>`).join('')}</div>
 <div class="wr-quartiles">${item(t('평균 절대 오차', 'MAE'), mae.toFixed(1) + ' mL')}${item(t('평균 편향', 'Bias'), signed(bias, 1) + ' mL')}${transferred ? item('Berry MAE', g.lookup[0].toFixed(1) + ' mL') : item(t('배경만 · MAE', 'Base MAE'), (g.observed.reduce((a, x, i) => a + Math.abs(x - (g.times[i] - offset - start)), 0) / g.times.length).toFixed(1) + ' mL')}</div>
 ${other ? `<p>${t('수집 시작을 ', 'With collection from ')}${signed(other.start)} min${t('으로 옮기면 평균 절대 오차는 ', ' the mean absolute error is ')}${other.score[0].toFixed(1)} mL. ${t('시작 시점 선택에 따라 결과가 달라집니다.', 'Timing changes the comparison.')}</p>` : ''}
 ${transferred ? `<p class="wr-warn">${t('같은 시간표로 비교할 수 있는 3개 집단 모두에서 Berry 집단 평균을 그대로 쓴 쪽이 기본 모형보다 오차가 작았습니다.', 'Direct Berry means beat the primary model in all three comparisons with matching schedules.')}</p>` : ''}
 <p>${sourceNote(g, t)} ${t('오차는 집단 누적 평균과 비교했습니다. 3D는 매 채취 직후 비웠다고 가정한 구간량입니다.', 'Errors compare cumulative group means. The 3D view assumes an empty bladder just after each collection.')}</p>
 <details><summary>${t('시각과 출처', 'Timing & source')}</summary>
 <p>${t('첫 시험 음료를 0분으로 둡니다. 배경값은 분당 1mL, 1g은 1mL로 계산했습니다.', 'Time zero is the first test dose. Background 1 mL/min. Mass converted at 1 g per mL.')}</p>
 <p>${g.drinks.map(([min, vol]) => signed(min) + ' min · ' + vol + ' mL').join(' / ')}</p>
 <p>${title} · ${part} · DOI ${doi} · CC BY 4.0</p></details>`;
  }
  function plot(
    target,
    values,
    { offset = 0, marks = [], observed = [], lookup = null, lows = [], inc = null, label, now },
  ) {
    const n = values.length - 1;
    const lower = Math.min(0, ...values, ...lows);
    const upper = Math.max(100, ...values, ...observed, ...(lookup || []), ...(inc || []));
    const step = upper > 1800 ? 500 : upper > 500 ? 200 : upper > 200 ? 100 : 50;
    const top = Math.ceil(upper / step) * step,
      bottom = Math.floor(lower / step) * step;
    const x = (i) => 44 + (320 * i) / n,
      y = (v) => 10 + (113 * (top - v)) / (top - bottom);
    const path = (vs) =>
      Array.from(vs, (v, i) => (i ? 'L' : 'M') + x(i).toFixed(2) + ' ' + y(v).toFixed(2)).join('');
    const cross = (c, d) =>
      d
        .map(
          (v, i) =>
            `<circle cx="${x(marks[i])}" cy="${y(v)}" r="4" fill="${c}" stroke="#102837" stroke-width="1.5" />`,
        )
        .join('');
    const bg = `<path fill="#78e9df12" d="${path(values)} L364 ${y(0)} H44 Z"/>`;
    const labelX = (i) => (offset ? String(i + offset) : i);
    target.innerHTML = `<svg viewBox="0 0 380 149" aria-label="${label}" role="img">
   ${Array.from(new Set([top, Math.round((top + bottom) / 2), 0, bottom]))
     .map(
       (v) =>
         `<path d="M44 ${y(v)}H364" stroke="#728da44a" /><text x="37" y="${y(v) + 4}" text-anchor="end">${v}</text>`,
     )
     .join('')}
   ${[0, Math.round(n / 2), n].map((i) => `<text x="${x(i)}" y="142" text-anchor="middle">${labelX(i)}</text>`).join('')}
   ${bg}
   ${inc ? `<path d="${path(inc)}" stroke="#f9bc7e" fill="none" stroke-width="1.75"/>` : ''}
   <path d="${path(values)}" stroke="#64eadb" stroke-width="2.6" stroke-linejoin="round" fill="none"/>
   ${lookup ? cross('#b6abff', lookup) : ''}${cross('#ffc17d', observed)}
   <line id="wr-seek" y1="4" y2="125" stroke="#cee9fa" stroke-width="1.3" stroke-dasharray="3 2"/>
   <circle id="wr-focus" r="4.5" fill="#68f1e4" stroke="#051626" stroke-width="2"/></svg>`;
    const line = target.querySelector('#wr-seek'),
      dot = target.querySelector('#wr-focus');
    const point = (i) => {
      line.setAttribute('x1', x(i));
      line.setAttribute('x2', x(i));
      dot.setAttribute('cx', x(i));
      dot.setAttribute('cy', y(values[i]));
    };
    point(now);
    return point;
  }
  S.WaterStudies = Object.freeze({ trialName, source, studyText, surveyText, plot, replay, records, signed });
})(globalThis);

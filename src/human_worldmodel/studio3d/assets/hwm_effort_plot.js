/* Every mark spans its half-minute bin. Participant-level absolute
 * errors do not equal the distance between the two group averages. */
(function (S) {
  'use strict';
  const R = S.EffortRun,
    D = S.EffortData,
    A = S.EarlyData,
    L = S.EffortLimb;
  const colors = { issued: '#64e4d1', history: '#98b7d0', observed: '#ffbe82', second: '#bca7ff' };
  const span = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const num = (x, p = 1) => (x == null ? '—' : Number(x).toFixed(p));
  const signed = (x, p = 1) => (x == null ? '—' : (x > 0 ? '+' : '') + num(x, p).replace('-', '−'));
  const fold = (v) => (v == null ? '—' : num(2 ** v, 2) + '×');
  // A partial bin must never read as the next release, even at 14.99 s.
  const clock = (s) => {
    const tenth = Math.floor(s * 10) / 10;
    return (
      (tenth < 0 ? '−' : tenth > 0 ? '+' : '') + num(Math.abs(tenth), Number.isInteger(tenth) ? 0 : 1) + ' s'
    );
  };
  const band = (i) => (i * 30 + '–' + (i + 1) * 30).replace(/^-/, '−');
  const options = (rows) =>
    Object.entries(rows)
      .map(([k, name]) => `<option value="${k}">${name}</option>`)
      .join('');
  const means = (v, metric) => S.EffortResponse.avg(v.history)[metric];
  const upper = (k) => k[0].toUpperCase() + k.slice(1);
  function words(t) {
    const rules = {
      history: t('직전 기록', 'History'),
      coast: t('직전 평균으로 표시', 'Past mean for display'),
      lag: t('45초 반응식', '45 s curve'),
      ridge: t('릿지 회귀', 'Ridge'),
      network: t('신경망 3개 평균', 'Three networks'),
      scalar: t('신호별 반응 계수', 'Fitted gains'),
      instant: t('즉시 변화', 'Instant change'),
      mean: t('직전 2분 평균', 'Previous 2 min'),
      last: t('마지막 30초', 'Last 30 s'),
      target: t('새 운동 기준값', 'New reference'),
      masked: t('기존 운동 유지로 입력', 'Ridge told no change'),
      emg: t('근전도 8개', 'Eight EMGs'),
      motion: t('가속도 4개', 'Four accelerometers'),
      fusion: t('근전도 + 가속도', 'EMG + acceleration'),
      shared: t('근전도 통합', 'Pooled EMG'),
      pulse: t('맥박만 보정', 'Pulse only'),
      joint: t('5개 신호 보정', 'All five signals'),
      shift: t('평균 오차만큼 이동', 'Shift by mean error'),
      repeat: t('첫 1분 평균 반복', 'Repeat recent minute'),
    };
    for (const k of ['ridge', ...R.early])
      rules['blind' + upper(k)] = t('명령 숨김 · ', 'Hidden · ') + rules[k];
    return {
      rules,
      names: [
        t('산소 섭취량', 'O₂ uptake'),
        t('이산화탄소 배출량', 'CO₂ output'),
        t('분당 환기량', 'Ventilation'),
        t('호흡수', 'Respiratory rate'),
        t('심박수', 'Heart rate'),
      ],
      symbols: ['V̇O₂', 'V̇CO₂', 'V̇E', t('호흡', 'Breaths'), t('심박', 'Pulse')],
      units: ['mL/min', 'mL/min', 'L/min', t('회/분', '/min'), 'bpm'],
      digits: [0, 0, 1, 1, 1],
      muscles: L.names(t),
      sites: L.sites(t),
    };
  }
  const left = 52,
    width = 453;
  const axis = (seconds) => left + ((seconds + 120) * width) / 240;
  function elapsed(x) {
    if (!Number.isFinite(x) || x < left - 4 || x > left + width + 4) return null;
    const seconds = span(((x - left) * 240) / width - 120, -120, 120);
    const nearest = 15 * Math.round(seconds / 15);
    return Math.abs(seconds - nearest) < 1.6 ? nearest : Math.round(seconds * 10) / 10;
  }
  function chart(t, c, v, j) {
    const ref = v.reference,
      main = v.active;
    const values = (rows) => rows?.map((r) => r[j]) ?? [];
    const history = values(v.history),
      known = values(v.observed);
    const primary = values(main?.data),
      other = values(ref?.data);
    const baseline = main?.offset === 2 && !v.blind ? values(v.base.data).slice(0, 2) : [];
    const flat = [...history, ...known, ...primary, ...other, ...baseline].filter(Number.isFinite);
    const min = Math.min(...flat),
      max = Math.max(...flat);
    const diff = Math.max(max - min, 0.07 * max, 2);
    const low = Math.max(0, min - 0.17 * diff),
      high = max + 0.17 * diff;
    const x0 = left,
      h = 119,
      top = 12,
      bottom = top + h;
    const x = (q) => +axis(q * 30).toFixed(2);
    const y = (q) => +(top + (h * (high - q)) / (high - low)).toFixed(2);
    const line = (arr, from, color, width, dash = '') =>
      arr
        .map((z, i) => {
          if (z == null) return '';
          const a = x(i + from),
            b = x(i + from + 1),
            k = y(z),
            prev = arr[i - 1];
          return (
            `<path stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-dasharray="${dash}" d="M${a} ${k}H${b}"/>` +
            (prev == null
              ? ''
              : `<path d="M${a} ${y(prev)}V${k}" stroke="${color}" stroke-width="1.15" opacity=".58"/>`)
          );
        })
        .join('');
    const dot = known
      .map((z, i) =>
        z == null
          ? ''
          : `<path d="M${x(i) + 4} ${y(z)}H${x(i + 1) - 4}" stroke="${colors.observed}" stroke-width="1.6"/><circle cx="${x(i + 0.5)}" cy="${y(z)}" r="4.5" fill="${colors.observed}" stroke="#2e1e13" stroke-width="1.3"/>`,
      )
      .join('');
    const d = c.digits[j],
      a = main?.offset ?? 0;
    const body = `<svg id="ys-plot" viewBox="0 0 516 162" role="img" aria-label="${c.names[j]} · ${c.units[j]}" fill="none" focusable="false">
 <rect x="${x(-4)}" y="${top}" width="${x(0) - x0}" height="${h}" fill="#87bfe3" opacity=".042"/>
 <rect x="${x(0)}" y="${top}" width="${x(4) - x(0)}" height="${h}" fill="#72e1cb" opacity=".035"/>
 ${[0, 0.5, 1]
   .map((k) => {
     const q = low + k * (high - low);
     return `<path d="M${x0} ${y(q)}H${x(4)}" stroke="#2a4356" stroke-dasharray="3 4"/><text x="${x0 - 7}" y="${y(q) + 4}" text-anchor="end">${num(q, d)}</text>`;
   })
   .join('')}
 ${[-4, -2, 0, 2, 4].map((k) => `<text x="${x(k)}" y="153" text-anchor="${k === 4 ? 'end' : 'middle'}">${clock(k * 30)}</text>`).join('')}
 <path stroke="#69869c" d="M${x(0)} ${top - 3}V${bottom + 3}"/>
 ${line(history, -4, colors.history, 2.6)}
 ${line(other, ref?.offset ?? 0, colors.second, 2, '5 4')}
 ${line(baseline, 0, colors.issued, 1.6)}
 ${line(primary, a, colors.issued, 3)}
 ${dot}
 <g id="ys-moving" transform="translate(${x(v.seconds / 30)},0)"><path d="M0 5V135" stroke="#f5fbff" stroke-opacity=".83" stroke-width="1.1"/><path fill="#f5fbff" d="M-4 4H4L0 10Z"/></g>
 </svg>`;
    const item = (tint, k) => `<span style="--mark:${tint}">${k}</span>`;
    const legend = `<div class="ef-legend">${item(colors.history, t('직전 2분', 'History'))}${main ? item(colors.issued, c.rules[main.rule]) : ''}${ref ? item(colors.second, c.rules[ref.rule]) : ''}${dot ? item(colors.observed, v.locked ? t('관측 평균', 'Observed mean') : t('입력값', 'Entered')) : ''}</div>`;
    return body + legend;
  }
  function detail(t, c, v, j) {
    const selected = v.active;
    const ref = v.reference;
    const d = c.digits[j];
    const observed = v.locked ? t('관측 평균', 'Observed') : t('입력', 'Entered');
    const mean = means(v, j);
    const value = (x, i) => x?.data[i - x.offset]?.[j];
    const rows = Array.from({ length: 4 }, (_, i) => {
      const measured = v.observed[i]?.[j];
      const model = i < (selected?.offset ?? 0) ? v.base : selected;
      const y = value(model, i);
      const error =
        y != null && measured != null ? (model.mae?.[i - model.offset]?.[j] ?? Math.abs(y - measured)) : null;
      return `<tr data-bin="${i}"><th scope="row">${band(i)}</th><td>${num(y, d)}</td><td>${y == null ? '—' : signed(y - mean, d)}</td>
    <td>${num(measured, d)}</td><td>${num(error, 2)}</td></tr>`;
    }).join('');
    const mae = R.score(v, selected, j),
      comparison = R.score(v, ref, j, selected?.offset || 0);
    const info = mae.n === 0 ? t('관측 대기', 'Awaiting outcome') : num(mae.mae, 2) + ' ' + c.units[j];
    return `<div class="ef-value"><div><span>${t('직전 2분 평균', 'History mean')}</span><b>${num(mean, d)}</b></div>
 <div><span>${t('마지막 30초 예측', 'Final 30 s forecast')}</span><b>${num(value(selected, 3), d)}</b></div>
 <div><span>${t('평균 절대오차', 'Mean absolute error')}${mae.n ? ' · ' + mae.n + t('구간', ' bins') : ''}</span><b>${info}</b></div></div>
 <table class="ef-bins"><thead><tr><th>${t('전환 후 (초)', 'After (s)')}</th><th>${t('예측', 'Forecast')}</th><th>${t('직전 대비', 'Change')}</th><th>${observed}</th><th>${v.locked ? 'MAE' : t('절대오차', 'Abs. error')}</th></tr></thead><tbody>${rows}</tbody></table>
 ${selected?.offset === 2 ? `<p class="ys-small">${v.blind ? t('명령을 숨긴 모델은 두 번째 1분만 예측합니다.', 'Hidden-action models cover the second minute only.') : t('처음 두 행은 기존 예측입니다. 보정 후 오차는 60–120초만 계산합니다.', 'The first two bins retain the initial forecast. Updated error covers 60–120 s only.')}</p>` : ''}
 ${mae.n > 0 && ref ? `<p class="ef-vs">${c.rules[ref.rule]} · MAE ${num(comparison.mae, 2)} · Δ ${signed(mae.mae - comparison.mae, 2)} ${c.units[j]}</p>` : ''}
 <p class="ys-small">${v.locked ? t('예측과 관측은 각각의 집단 평균입니다. MAE는 각 참여자의 절대오차를 먼저 계산한 평균입니다.', 'Forecasts and observations are group means. MAE averages absolute errors computed for each participant.') : t('전환 후 관측은 직접 입력한 값만 사용합니다.', 'Only your entries count as post-switch observations.')}</p>`;
  }
  function sparkline(v, k) {
    const { trace } = v.measures;
    if (!trace.length) return '';
    const w = 158,
      h = 52;
    const marks = trace.map((r, j) => {
      const a = r[k],
        bottom = 26 + Math.min(0, -8 * a),
        height = Math.max(0.85, 8 * Math.abs(a));
      return `<rect x="${4 + j * 10}" y="${bottom}" width="8" rx="1.8" height="${height}" fill="${L.color(a)}"/>`;
    });
    return `<svg class="ef-spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="M0 26H158" stroke="#49657a"/>${marks.join('')}</svg>`;
  }
  function matrix(t, c, v, site) {
    const q = v.measures;
    return c.muscles
      .map((name, k) => {
        const z = q.heat?.[k];
        const tint = L.color(z);
        return `<button type="button" data-ef-site="${k}" aria-pressed="${k === site}" style="--hot:${tint}"><span>${name}</span><b>${fold(z)}</b><i style="--pct:${50 + (span(z ?? 0, -3, 3) * 50) / 3}%;--left:${Math.min(50, 50 + ((z ?? 0) * 50) / 3)}%;--width:${Math.min(50, (Math.abs(z ?? 0) * 50) / 3)}%"></i></button>`;
      })
      .join('');
  }
  function trace(t, c, v, j) {
    const q = v.measures;
    const z = q.heat?.[j];
    const range = q.emg
      ? t('0–15초 전체', 'Whole 0–15 s')
      : q.trace.length
        ? bandSec(q.trace.length - 1)
        : t('신호 대기', 'Awaiting signal');
    function bandSec(i) {
      return i + '–' + (i + 1) + ' s';
    }
    const info = q.trace.length
      ? t(
          '막대는 완료된 각 1초의 변화입니다. 모델은 15초 전체 신호로 다시 계산한 비율을 씁니다.',
          'Bars cover completed seconds. The model uses a separate ratio over all 15 seconds.',
        )
      : t(
          '첫 15초의 평균 신호를 직전 60초와 비교합니다.',
          'Mean signal in the first 15 seconds relative to the previous 60 seconds.',
        );
    return `<div class="ef-signal"><div><small>${range}</small><b>${c.muscles[j]}</b><strong style="color:${L.color(z)}">${fold(z)}</strong></div>${sparkline(v, j)}</div>
 <p class="ys-small">${info}</p>`;
  }
  function study(t, c, j, trial, dataset) {
    const blind = trial === 'blind',
      initial = trial === 'zero',
      update = trial === 'minute';
    const rows = (initial || update ? D : A).scores;
    const sample = rows[update ? (dataset === 'switch' ? 'feedback' : dataset + 'Feedback') : dataset];
    const names = initial
      ? ['lag', 'instant', 'scalar', 'ridge', 'network', 'masked', 'last', 'mean', 'target']
      : update
        ? ['keep', 'pulse', 'joint', 'shift', 'repeat']
        : blind
          ? ['blindRidge', 'blindEmg', 'blindMotion', 'blindFusion', 'blindShared']
          : ['ridge', 'emg', 'lag', 'motion', 'fusion', 'shared', 'emg5', 'emg30', 'placebo'];
    const labels = {
      ...c.rules,
      keep: t('기존 릿지 회귀', 'Original ridge'),
      emg5: t('5초 근전도', '5 s EMG'),
      emg30: t('30초 근전도', '30 s EMG'),
      placebo: t('이전 신호만', 'Earlier signal'),
    };
    const rules = names.filter((k) => sample.methods[k]);
    if (!rules.length)
      return `<p>${t('이 조건은 평가하지 않았습니다.', 'This condition was not evaluated.')}</p>`;
    const metric = (k) => sample.methods[k].mae[j];
    const top = Math.max(...rules.map(metric));
    const order = rules
      .map((k) => {
        const q = sample.methods[k];
        return `<tr><th scope="row">${labels[k]}</th><td><span class="ef-progress"><i style="width:${(metric(k) * 100) / top}%"></i></span></td><td>${num(metric(k), 2)}</td><td>${signed(q.bias[j], 2)}</td></tr>`;
      })
      .join('');
    const base = rules[0],
      probe = initial ? 'ridge' : update ? 'joint' : blind ? 'blindEmg' : 'emg';
    const paired = blind ? sample.extra?.blindEmgMinusBlindRidge : sample.methods[probe].paired;
    const delta = paired
      ? `<div class="ef-vs">
 <strong>${labels[probe]} − ${labels[base]}</strong>
 <span>Δ MAE ${signed(paired.delta[j], 2)} · 95% [${signed(paired.low[j], 2)}, ${signed(paired.high[j], 2)}]</span>
 <span>${t('오차가 줄어든 참여자', 'Lower error')} ${paired.improved[j]} / ${sample.people}</span>
 </div>`
      : '';
    const tasks = S.EffortTask.names(t);
    const byTask = sample.byTask
      .map(
        (row, i) =>
          `<tr><th scope="row">${tasks[i]}</th><td>${row.people}</td><td>${row.n}</td><td>${num(row.methods[base]?.[j], 2)}</td><td>${num(row.methods[probe]?.[j], 2)}</td></tr>`,
      )
      .join('');
    return `<div class="ys-between"><h3>${c.names[j]} · ${c.units[j]}</h3><span class="ys-kicker">${initial ? '0–120' : '60–120'} s · ${sample.people} ${t('명', 'people')} · ${sample.n} ${t('구간', 'cases')}</span></div>
 <table class="ef-results"><thead><tr><th>${t('방법', 'Method')}</th><th></th><th>MAE</th><th>${t('편향', 'Bias')}</th></tr></thead><tbody>${order}</tbody></table>
 ${delta}
 <p class="ys-small">${t('낮은 MAE가 더 정확합니다. 편향은 예측에서 관측을 뺀 값입니다. 구간은 참여자 단위로 1만 번 다시 뽑아 추정했습니다.', 'Lower MAE means smaller errors. Bias is prediction minus observation. Intervals resample participants 10,000 times.')}</p>
 <details><summary>${t('운동별 오차', 'Error by task')}</summary>
 <table><thead><tr><th>${t('운동', 'Task')}</th><th>${t('명', 'People')}</th><th>n</th><th>${labels[base]}</th><th>${labels[probe]}</th></tr></thead><tbody>${byTask}</tbody></table></details>`;
  }
  S.EffortPlot = Object.freeze({
    num,
    signed,
    fold,
    clock,
    options,
    means,
    axis,
    elapsed,
    words,
    chart,
    detail,
    trace,
    matrix,
    study,
  });
})(globalThis.HWMStudio);

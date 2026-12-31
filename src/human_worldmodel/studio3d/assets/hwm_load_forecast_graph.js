/* Curves join model knots. The blue bars are marginal intervals at draws.
 * No band is implied between draws. A diamond is reserved for the score. */
(function (S) {
  'use strict';
  const D = S.LoadForecastData;
  const number = (x, d = 1) => (x == null ? '—' : x.toFixed(d));
  const signed = (x, d = 1) => (x == null ? '—' : (x > 0 ? '+' : '') + number(x, d));
  const percent = (v) => number(v * 100) + '%';
  const row = (k, v) => `<div class="u4h-row"><span>${k}</span><b>${v}</b></div>`;
  const label = (t, mask) => (mask === 'base' ? t('공복만', 'Fasting') : '+' + mask.split('+').join(' · +'));

  function chart(node, t, run, actual) {
    const width = Math.floor(node.clientWidth);
    if (!width) return null;
    const w = Math.max(width, 205),
      left = 32,
      right = w - 17,
      top = 12,
      bottom = 126,
      foot = 158,
      h = 180;
    const { f, values, active, amount, settings } = run;
    const reading = f.input.fasting;
    const cap = settings.threshold;
    const max =
      Math.ceil((Math.max(cap, reading, ...values, ...f.hi, ...f.original, actual || 0) + 9) / 50) * 50;
    const x = (t) => left + ((right - left) * t) / 120;
    const y = (g) => bottom - ((bottom - top) * g) / max;
    const line = (a) => [reading, ...a].map((v, i) => (i ? 'L' : 'M') + x(i * 30) + ' ' + y(v)).join(' ');
    const center = line(f.point);
    const height = y(cap);
    const scale = [];
    for (let v = 0; v <= max; v += max <= 300 ? 50 : 100) {
      scale.push(`<path d="M${left} ${y(v)}H${right}" stroke="#283e51"/>`);
      if (Math.abs(y(v) - height) > 13)
        scale.push(`<text x="${left - 5}" y="${y(v) + 4}" text-anchor="end">${v}</text>`);
    }
    const peak = Math.max(...active.formed);
    const bars = Array.from({ length: 120 }, (_, i) => {
      const value = peak ? (27 * active.formed[i + 1]) / peak : 0;
      return `<rect x="${x(i)}" width="${(right - left) / 120 + 0.15}" y="${foot - value}" height="${value}" fill="#ffb373" opacity=".9"/>`;
    }).join('');
    let ranges = '',
      knots = '';
    const spoken = [];
    for (let i = -1; i < 4; i++) {
      const m = 30 * (i + 1),
        px = x(m),
        v = i < 0 ? reading : f.point[i],
        py = y(v);
      const observed = !f.hidden.includes(m);
      const range = observed ? '' : number(f.lo[i]) + '–' + number(f.hi[i]);
      spoken.push('+' + m + ' ' + number(v) + ' ' + (observed ? t('입력', 'input') : range));
      if (!observed) {
        const lo = y(f.lo[i]),
          hi = y(f.hi[i]);
        ranges += `<rect x="${px - 6}" y="${hi}" width="12" height="${lo - hi}" rx="5" fill="#70aff7" opacity=".2"/>
       <path d="M${px - 5} ${hi}h10m-5 0V${lo}m-5 0h10" fill="none" stroke="#8ebef7" stroke-width="1.3"/>`;
      }
      knots += `<circle cx="${px}" cy="${py}" r="${observed ? 4.5 : 4}" fill="${observed ? '#92f5e3' : '#0c2333'}" stroke="${observed ? '#efffff' : '#76e7d2'}" stroke-width="1.8"/>
       <text x="${px}" y="174" text-anchor="middle" class="${observed ? 'lf-solid' : ''}">${m}</text>`;
    }
    const score =
      actual == null
        ? ''
        : `<path d="M${right - 6} ${y(actual)}l6 -6 6 6 -6 6Z" fill="#ffcf98" stroke="#623914" stroke-width="1.3"/>`;
    node.innerHTML = `<svg width="100%" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${t('예측과 입력 · 분, mg/dL', 'Forecasts and inputs · min, mg/dL')} · ${spoken.join(' · ')}">
      <defs><linearGradient id="lf-fill" x2="0%" y2="100%"><stop stop-color="#53dac4" stop-opacity=".27"/><stop offset="1" stop-color="#53dac4" stop-opacity=".02"/></linearGradient></defs>
      <rect x="${left}" y="${top}" width="${right - left}" height="${height - top}" fill="#fc9b62" opacity=".07"/>
      ${scale.join('')}
      <path d="M${left} ${height}H${right}" stroke-dasharray="3 4" stroke="#dfac7c"/>
      <text x="${left - 5}" y="${height + 4}" text-anchor="end" class="lf-gold">${cap}</text>
      <path d="${center}V${bottom}H${left}Z" fill="url(#lf-fill)"/>
      ${ranges}
      ${f.seen.length ? `<path d="${line(f.original)}" class="lf-before"/>` : ''}
      <path d="${center}" stroke="#69e5ce" stroke-width="2.4" fill="none" stroke-linejoin="round"/>
      ${amount ? `<path d="${line(values)}" fill="none" stroke="#e8aeff" stroke-width="2.1" stroke-linejoin="round"/>` : ''}
      ${bars}${knots}${score}
      <g id="lf-cursor"><path d="M0 ${top}V${foot + 2}" stroke="#fff2cc" opacity=".75"/><circle r="4.7" fill="#ffe6ad" stroke="#293032" stroke-width="1.4"/></g>
    </svg>`;
    const cursor = node.querySelector('#lf-cursor');
    return {
      peak,
      move(m) {
        cursor.setAttribute('transform', 'translate(' + x(m) + ' 0)');
        cursor.lastElementChild.setAttribute('cy', y(active.g[m]));
      },
      pick(px) {
        return Math.max(0, Math.min(120, Math.round(((px - left) * 120) / (right - left))));
      },
    };
  }

  function display(t, mask, mode) {
    const table = D.transfer.sugar,
      v = table.masks[mask][mode],
      primary = D.pairs['GP-survey'];
    const cases = ['base', '30', '60', '90', '30+60', '30+90', '60+90', '30+60+90'];
    const title = mode === 'G' ? t('혈당만', 'Glucose only') : t('신경망과 채혈', 'Network + draws');
    const rows = cases
      .map((k) => {
        const m = table.masks[k];
        return `<tr class="${k === mask ? 'u4h-selected' : ''}"><th scope="row">${label(t, k)}</th><td>${number(m[mode].mae, 2)}</td><td>${number(m.midpoint, 2)}</td><td>${percent(m[mode].coverage)}</td><td>${number(m[mode].massMAE, 2)}</td></tr>`;
      })
      .join('');
    const models = ['fasting', 'body', 'a1c']
      .map((name, i) => {
        const a = D.survey[name + '_linear'],
          b = D.survey[name + '_net'];
        return `<tr><th scope="row">${[t('공복', 'Fasting'), t('+ 나이·BMI', '+ age, BMI'), '+ HbA1c'][i]}</th><td>${number(a.mae, 2)}</td><td>${number(b.mae, 2)}</td><td>${percent(b.coverage)}</td><td>${percent(b.upperMiss)}</td></tr>`;
      })
      .join('');
    const s = table.masks['60'];
    const reverse = D.transfer.norway;
    return `<div class="u4h-panel">
     <h3>${t('실제 120분 혈당과 비교', 'Against measured 120-minute glucose')}</h3>
     <p>${t('노르웨이 53명으로 학습한 뒤 미국 SUGAR 94명에게 적용했습니다. 선택한 모델은 ', 'Trained on 53 Norwegian participants and tested on 94 in SUGAR. Selected model · ')}<b>${title}</b></p>
     <div class="lf-emphasis"><div><small>${label(t, mask)} · ${t('평균 절대오차', 'Mean absolute error')}</small><strong>${number(v.mae, 2)} <small>mg/dL</small></strong></div>
      <div><small>${t('80% 구간에 든 비율', 'Inside the 80% range')}</small><b>${percent(v.coverage)}</b></div></div>
     <p class="u4h-key">${t('실제 120분 혈당이 180 mg/dL 이상이었던 ' + v.high + '명 중 ' + v.aboveHigh + '명은 상한을 넘었습니다. 개인의 위험 확률로 해석할 수 없습니다.', v.aboveHigh + ' of ' + v.high + ' final readings ≥180 mg/dL exceeded the upper bound. These counts cannot estimate individual risk.')}</p>
     <table><thead><tr><th>${t('추가 채혈', 'Draws')}</th><th>${t('모델', 'Model')}</th><th>${t('평균', 'Mean')}</th><th>${t('포함률', 'Inside')}</th><th>${t('요당 mg', 'Mass mg')}</th></tr></thead><tbody>${rows}</tbody></table>
     <p class="u4h-dim">${t('모델과 평균 열은 혈당의 평균 절대오차(mg/dL)입니다. 평균은 공복과 마지막 입력의 산술평균입니다. 요당 열은 같은 신장 계산식에 혈당을 5회 모두 넣었을 때와의 평균 절대 차이입니다. 소변 실측 자료는 없습니다.', 'Model and Mean are plasma MAE in mg/dL. Mean averages fasting and the latest draw. Mass compares modeled glucose in urine against the same equation with all five blood measurements. No urine assays were available.')}</p>
     ${row(t('미측정 시점이 모두 구간 안에 든 비율', 'All hidden draws in range'), percent(v.simultaneous))}
     ${row(t('학습·평가 집단을 맞바꾼 혈당 오차', 'MAE after swapping studies'), number(reverse.masks[mask][mode].mae, 2) + ' mg/dL')}
   </div>
   <div class="u4h-panel">
     <h3>${t('공복 예측에서 얼마나 달라졌을까요?', 'How much did the new information help?')}</h3>
     <p>${t('60분을 추가한 신경망 연계 모델과 단순평균은 비슷했습니다. 공복 예측에서 줄어든 오차의 상당 부분은 노르웨이 집단에 맞춘 보정에서 나왔습니다.', 'At one hour, averaging the two readings worked about as well as the joint model. Much of the gain over the survey came from fitting to the Norwegian study.')}</p>
     ${[
       t('미국 조사 신경망', 'US survey network'),
       t('노르웨이 보정 후', 'After Norwegian fit'),
       t('60분 추가 후', 'After minute 60'),
       t('공복과 60분 평균', 'Fasting + 60 mean'),
     ]
       .map((label, i) => {
         const v = [table.survey.mae, table.masks.base.GP.mae, s.GP.mae, s.midpoint][i];
         return `<div class="lf-meter"><span>${label}</span><i><i style="width:${(100 * v) / 40}%"></i></i><b>${number(v, 2)}</b></div>`;
       })
       .join('')}
     <p class="u4h-dim">${t('평균 절대오차 차이 · 94명 중 ' + primary.better + '명 개선', 'Change in MAE · ' + primary.better + ' of 94 improved')}<br>${signed(primary.delta, 2)} mg/dL · 95% [${primary.ci.map((v) => signed(v, 2)).join(', ')}]</p>
     <div class="u4h-divider"></div>
     <h3>${t('공복 모델의 검증', 'Fasting model checks')}</h3>
     <p>${t('미국 NHANES 4,262명으로 학습하고 1,767명으로 범위를 조정했습니다. 다음 조사 1,585명의 두 번째 혈당과 비교했습니다. 채혈 시각은 105~135분으로 중앙값은 110분입니다.', 'US NHANES supplied 4,262 training and 1,767 calibration visits. The next 1,585 visits tested the second draw at 105–135 minutes, median 110.')}</p>
     <table><thead><tr><th>${t('입력', 'Inputs')}</th><th>${t('선형', 'Linear')}</th><th>${t('신경망', 'Net')}</th><th>${t('포함률', 'Inside')}</th><th>${t('상한 초과', 'Above')}</th></tr></thead><tbody>${models}</tbody></table>
     <p class="u4h-dim">${t('선형·신경망은 가중 평균 절대오차(mg/dL)입니다. 마지막 두 열은 신경망 구간의 전체 포함률과 실제 180 mg/dL 이상 144명의 상한 초과율입니다. 범위 보정 후 여섯 모델 모두 구간 점수가 나빠졌습니다.', 'Linear and Net show weighted MAE in mg/dL. Inside is overall neural interval coverage. Above counts weighted upper misses among 144 outcomes ≥180 mg/dL. Calibration worsened interval scores for all six fits.')}</p>
     <details><summary>${t('자료와 한계', 'Sources and limitations')}</summary>
     <p>${t('SUGAR의 단위는 연구 문헌을 따라 mg/dL로 가정했습니다. 표본 구성과 채혈 시각, 검사법이 다릅니다. 이전 연구에 사용한 두 집단에서의 재분석입니다. 간식·일반 식사나 개인 치료에 적용할 수 없습니다.', 'SUGAR glucose units are assumed from published context. Selection, timing and assays differ. Both studies were previously analyzed here. This cannot guide ordinary meals or treatment.')}</p>
     <p class="u4h-dim">NCHS · NHANES 2007–2016<br>Isaksen et al. · DOI 10.18710/KRYLXN<br>A. Ahmadi · SUGAR v1 · CC BY 4.0 · DOI 10.6084/m9.figshare.24978102.v1<br>tools/evidence/LOAD_UPDATE.md</p></details>
   </div>`;
  }

  S.LoadForecastGraph = Object.freeze({ chart, display, number, signed, percent, row, label });
})(globalThis.HWMStudio);

/* Compare two assumptions about the same entry and renal margins.
 * No witness is applied to the circulating or collected material. */
(function (S) {
  'use strict';
  function markup({ t }) {
    const row = (key, name) => `<div id="jt-d-${key}" class="jd-range">
      <div><span>${name}</span><b id="jt-d-${key}-limits"></b></div>
      <div class="jd-rule" aria-hidden="true"><i></i></div>
      <div><span id="jt-d-${key}-width"></span><strong id="jt-d-${key}-decision"></strong></div>
    </div>`;
    const title = t('시간 순서와 혼합 가정 비교', 'Compare timing and mixing assumptions');
    return {
      button: S.JetMarkup.btn(
        'd-compare',
        t('가정 비교', 'Compare'),
        'aria-expanded="false" aria-controls="jt-d-band" title="' + title + '"',
      ),
      body: `<section id="jt-d-band" aria-label="${title}" hidden>
       <div class="jd-point"><span id="jt-d-question"></span><b id="jt-d-reference"></b></div>
       <div class="jd-axis" aria-hidden="true"><span>0%</span><span>50%</span><span>100%</span></div>
       ${row('time', t('시간 순서만', 'Time order'))}
       ${row('mixing', t('공통 혼합 추가', 'Add mixing'))}
       <p id="jt-d-condition">${t('유입과 배출량은 같습니다. 이미 들어온 몫은 같은 비율로 빠져나가고, 이제 막 들어온 몫은 그보다 더 빨리 빠져나가지 않는다고 가정합니다.', 'Keep both histograms fixed. Older entries lose the same fraction. New entries can lose at most that fraction in their first bin.')}</p>
       <div class="jd-row"><span id="jt-d-center-value"></span><i></i>${S.JetMarkup.btn('d-save-band', t('범위 CSV', 'Ranges CSV'))}</div>
       <details><summary>${t('범위와 표시 읽기', 'How to read the ranges')}</summary>
       <p>${t('점은 원래 모형, 세로선은 절반입니다. 시간 순서만 고정한 범위의 양 끝은 실제로 구성할 수 있습니다. 혼합을 더한 범위는 보수적으로 넓게 잡았습니다. 신뢰구간으로 해석할 수 없습니다.', 'The dot shows the original model and the vertical line marks half. Both time-order limits are attainable. The additional mixing range is conservative. These are mathematical bounds with no confidence level.')}</p>
       <p>${t('최대 엔트로피 기준은 그 분에 들어온 몫에도 같은 배출 비율을 적용합니다. 같은 분에 빠져나갈 양의 불확실성만큼 양쪽을 넓히고 시간 순서 범위에서 자릅니다. 오래 머문 정도에 따라 배출 비율이 달라지면 결과가 이 범위를 벗어날 수 있습니다.', 'Maximum entropy also applies the common rate to new entries. Expand its tail share on each side by the uncertainty in same-bin loss and intersect with the time-order range. If loss depends on the age of older entries the range can fail.')}</p>
       </details>
     </section>`,
    };
  }
  function decision({ low, high }) {
    return low >= 0.5 - 1e-9 ? 'at_least_half' : high < 0.5 - 1e-9 ? 'below_half' : 'ambiguous';
  }
  function show(ui, l, sheet, label) {
    const { t } = l,
      { tail, band } = sheet;
    const set = (name, text) => ui.set('d-' + name, text);
    const get = (k) => ui.el('d-' + k);
    const card = get('band');
    const percent = (x) => (100 * x).toFixed(2) + '%';
    const pp = (x) => (100 * x).toFixed(2) + t('%p', ' pp');
    const verdict = {
      at_least_half: t('절반 이상', 'At least half'),
      below_half: t('절반 미만', 'Below half'),
      ambiguous: t('미결정', 'Unresolved'),
    };
    set('question', t(label + '인 비율', 'Share with ' + label));
    set('reference', t('모형 ', 'Model ') + percent(tail.actual));
    set('center-value', t('최대 엔트로피 ', 'Max entropy ') + percent(band.center) + ' ± ' + pp(band.radius));
    card.style.setProperty('--model', 100 * tail.actual + '%');
    for (const [key, range] of [
      ['time', tail],
      ['mixing', band],
    ]) {
      const { low, high } = range,
        code = decision(range),
        el = get(key);
      Object.assign(el.dataset, { low, high, decision: code });
      el.style.setProperty('--left', 100 * low + '%');
      el.style.setProperty('--range', 100 * Math.max(0, high - low) + '%');
      set(key + '-limits', percent(low) + ' – ' + percent(high));
      set(key + '-width', t('폭 ', 'Width ') + pp(Math.max(0, high - low)));
      set(key + '-decision', verdict[code]);
    }
    Object.assign(card.dataset, { threshold: sheet.d, center: band.center, radius: band.radius });
  }
  function csv(grid, pin) {
    const out = [
      'pin_s,marked_mg,threshold_steps,model_share,ordered_low,ordered_high,ordered_class,entropy_share,radius,mixing_low,mixing_high,mixing_class',
    ];
    for (let d = 0; d <= grid.n; d++) {
      const a = grid.stats.tail(d),
        b = grid.mixing.interval(d, a);
      out.push(
        [
          pin,
          grid.mg,
          d,
          a.actual,
          a.low,
          a.high,
          decision(a),
          b.center,
          b.radius,
          b.low,
          b.high,
          decision(b),
        ].join(','),
      );
    }
    return out.join('\r\n') + '\r\n';
  }
  S.JetMixing = Object.freeze({ markup, show, csv, decision });
})(globalThis.HWMStudio);

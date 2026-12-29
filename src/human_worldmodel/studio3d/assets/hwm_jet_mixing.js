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
       <div id="jt-d-clocks" role="group" aria-label="${t('두 시간 기준', 'Two time scales')}" hidden>
        ${S.JetMarkup.btn('d-steps', '', 'aria-pressed="true"')}
        ${S.JetMarkup.btn('d-minutes', '', 'aria-pressed="false"')}
       </div>
       <div class="jd-point"><span id="jt-d-question"></span><b id="jt-d-reference"></b></div>
       <div class="jd-axis" aria-hidden="true"><span>0%</span><span>50%</span><span>100%</span></div>
       ${row('time', t('시간 순서만', 'Time order'))}
       ${row('mixing', t('혼합 가정 · 보수적 범위', 'Mixing · conservative'))}
       <div id="jt-d-sharp" hidden>
        ${row('older', t('이전 유입분만 혼합', 'Mix older entries'))}
        ${row('capped', t('첫 칸 배출도 제한', 'Cap first-step loss too'))}
         <div id="jt-d-phase" hidden>
           ${row('fixed', t('모형의 짝 고정', 'Fixed model pairs'))}
           <div id="jt-d-continuous"><span>${t('연속 모형 · 중앙값', 'Flow model · median')}</span><b id="jt-d-median-time"></b></div>
           <p>${t('금색 표식은 매 구간의 모형 유량으로 계산한 값입니다. 범위 계산에는 각 분 안의 유입·배출 시각을 쓰지 않습니다. 예를 들어 08:00:50에서 08:15:10까지는 15칸이지만 14분 20초입니다. 마지막 행은 짝까지 고정하고 각 칸 안의 시각만 바꿉니다.', 'Gold markers use the modeled flows within each interval. The ranges leave times within each minute open. For example, 08:00:50 to 08:15:10 spans 15 steps but only 14 min 20 s. The last row fixes every model pair and varies only its times within the bins.')}</p>
         </div>
       </div>
       <div class="jd-row jd-actions">
         ${S.JetMarkup.btn('d-tighten', t('양 끝값 계산', 'Find exact limits'), 'aria-expanded="false" aria-controls="jt-d-sharp"')}
         <span id="jt-d-status" role="status"></span><i></i>
         ${S.JetMarkup.btn('d-witness', t('끝값 CSV', 'Extremes CSV'), 'hidden')}
       </div>
       <p id="jt-d-detail" hidden>${t('먼저 이전에 들어온 몫끼리 같은 비율로 빠져나가게 합니다. 다음은 새로 들어온 몫도 그 비율을 넘지 못하게 합니다. 범위 양 끝은 각각 만들 수 있습니다. CSV에서 네 가지 경우를 확인하세요.', 'First, all older entries lose the same fraction. Then also cap the fraction lost by new entries at that rate. Both limits can be attained separately in each row. The CSV contains all four examples.')}</p>
       <p id="jt-d-condition">${t('유입과 배출량은 같습니다. 이미 들어온 몫은 같은 비율로 빠져나가고, 이제 막 들어온 몫은 그보다 더 빨리 빠져나가지 않는다고 가정합니다.', 'Keep both histograms fixed. Older entries lose the same fraction. New entries can lose at most that fraction in their first bin.')}</p>
       <div class="jd-row"><span id="jt-d-center-value"></span><i></i>${S.JetMarkup.btn('d-save-band', t('범위 CSV', 'Ranges CSV'))}</div>
       <details><summary>${t('범위와 표시 읽기', 'How to read the ranges')}</summary>
       <p>${t('금색 삼각형은 원래 모형, 세로선은 절반입니다. 양 끝값 계산은 15칸까지 가능합니다. 기준 칸 수에 따라 끝값을 만드는 조합도 바뀝니다. 이 범위는 통계적 신뢰구간과 의미가 다릅니다.', 'The gold triangle marks the model and the vertical line marks half. Compute both limits up to 15 steps. Different thresholds may need different pairings. These are mathematical bounds with no confidence level.')}</p>
       <p>${t('최대 엔트로피 기준은 그 분에 들어온 몫에도 같은 배출 비율을 적용합니다. 같은 분에 빠져나갈 양의 불확실성만큼 양쪽을 넓히고 시간 순서 범위에서 자릅니다. 오래 머문 정도에 따라 배출 비율이 달라지면 결과가 이 범위를 벗어날 수 있습니다.', 'Maximum entropy also applies the common rate to new entries. Expand its tail share on each side by the uncertainty in same-bin loss and intersect with the time-order range. If loss depends on the age of older entries the range can fail.')}</p>
       </details>
     </section>`,
    };
  }
  function decision({ low, high }) {
    return low >= 0.5 - 1e-9 ? 'at_least_half' : high < 0.5 - 1e-9 ? 'below_half' : 'ambiguous';
  }
  function show(ui, l, sheet, label, exact, continuous = null) {
    const elapsed = continuous !== null;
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
    const d = sheet.d;
    const clock = elapsed ? t(d + '분 이상', '≥ ' + d + ' min') : label;
    set('question', t(clock + '인 비율', 'Share with ' + clock));
    set('steps', label);
    set('minutes', t(d + '분 이상', '≥ ' + d + ' min'));
    ui.pressed('d-steps', !elapsed);
    ui.pressed('d-minutes', elapsed);
    get('phase').hidden = !elapsed;
    get('clocks').hidden = !exact;
    card.dataset.clock = elapsed ? 'minutes' : 'steps';
    set(
      'reference',
      elapsed
        ? t('연속 모형 ', 'Flow model ') + percent(continuous.share)
        : t('모형 ', 'Model ') + percent(tail.actual),
    );
    set('center-value', t('최대 엔트로피 ', 'Max entropy ') + percent(band.center) + ' ± ' + pp(band.radius));
    card.style.setProperty('--model', 100 * (continuous?.share ?? tail.actual) + '%');
    if (elapsed) {
      const { share, median } = continuous;
      const m = Math.floor(Math.round(median) / 60),
        s = Math.round(median) % 60;
      set('median-time', t(m + '분 ' + s + '초', m + ' min ' + s + ' s'));
      Object.assign(get('continuous').dataset, { share, median });
    }
    const ranges = elapsed
      ? { time: exact.order, ...exact.minutes, fixed: exact.fixed }
      : { time: tail, mixing: band, ...exact?.steps };
    for (const [key, range] of Object.entries(ranges)) {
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
  function witnesses(grid, pin, d, results, elapsed = false) {
    const rows = [
      'pin_s,threshold_steps,marked_mg,bin,entry_mg,renal_mg,older_low_same_mg,older_high_same_mg,capped_low_same_mg,capped_high_same_mg,older_low,older_high,capped_low,capped_high',
    ];
    const continuous = elapsed ? grid.continuous(d) : null;
    if (elapsed)
      rows[0] =
        rows[0].replace('threshold_steps', 'threshold_minutes') +
        ',low_steps,high_steps,model_low,model_high,continuous_share,continuous_median_s,continuous_renal_ge_mg';
    const { older, capped } = elapsed ? results.minutes : results.steps;
    for (let i = 0; i < grid.n; i++)
      rows.push(
        [
          pin,
          d,
          grid.mg,
          i,
          grid.entry[i],
          grid.renal[i],
          older.minimizer[i],
          older.maximizer[i],
          capped.minimizer[i],
          capped.maximizer[i],
          older.low,
          older.high,
          capped.low,
          capped.high,
          ...(elapsed
            ? [
                d + 1,
                d,
                results.fixed.low,
                results.fixed.high,
                continuous.share,
                continuous.median,
                continuous.renal[i],
              ]
            : []),
        ].join(','),
      );
    return rows.join('\r\n') + '\r\n';
  }
  function create(ui, l, opts) {
    const { t } = l,
      get = (k) => ui.el('d-' + k),
      write = (k, x) => ui.set('d-' + k, x);
    let target = null,
      exact = null,
      run = null;
    function reset() {
      if (run !== null) cancelAnimationFrame(run);
      run = null;
      exact = null;
      const button = get('tighten');
      get('center-value').parentElement.hidden = false;
      write('witness', t('끝값 CSV', 'Extremes CSV'));
      for (const key of ['sharp', 'witness', 'detail']) get(key).hidden = true;
      for (const key of ['mixing', 'condition']) get(key).hidden = false;
      button.setAttribute('aria-expanded', 'false');
      button.disabled = false;
      write('tighten', t('양 끝값 계산', 'Find exact limits'));
      write('status', '');
    }
    function clear() {
      target = null;
      reset();
    }
    function update(grid, sheet, label, pin) {
      reset();
      target = { grid, sheet, label, pin };
      show(ui, l, sheet, label);
      const max = S.JetWindows.limit - 1;
      if (sheet.d > max) {
        get('tighten').disabled = true;
        write('status', t(max + '칸까지 지원', 'Up to ' + max + ' steps'));
      }
    }
    function calculate() {
      if (!target || get('tighten').disabled) return;
      if (exact || run !== null) {
        reset();
        show(ui, l, target.sheet, target.label);
        return;
      }
      const { grid, sheet, label } = target;
      const job = S.JetWindows.compare(grid, sheet);
      write('tighten', t('계산 취소', 'Cancel'));
      // Bound each UI slice. A changed histogram, threshold, mode or
      // closed panel cancels the outstanding frame and all its work.
      function advance() {
        run = null;
        if (!get('band')?.isConnected) return;
        const start = performance.now();
        let part;
        do {
          part = job.next();
        } while (!part.done && performance.now() - start < 7);
        if (!part.done) {
          write('status', Math.floor(part.value * 100) + '%');
          run = requestAnimationFrame(advance);
          return;
        }
        exact = part.value;
        show(ui, l, sheet, label, exact);
        get('tighten').setAttribute('aria-expanded', 'true');
        for (const key of ['mixing', 'condition']) get(key).hidden = true;
        for (const key of ['sharp', 'witness', 'detail']) get(key).hidden = false;
        write('status', t('계산 완료', 'Ready'));
        write('tighten', t('보수적 범위', 'Wider bound'));
      }
      run = requestAnimationFrame(advance);
    }
    function clock(useMinutes) {
      if (!target || !exact) return;
      show(
        ui,
        l,
        target.sheet,
        target.label,
        exact,
        useMinutes ? target.grid.continuous(target.sheet.d) : null,
      );
      write('witness', useMinutes ? t('분 기준 CSV', 'Minutes CSV') : t('끝값 CSV', 'Extremes CSV'));
      get('center-value').parentElement.hidden = useMinutes;
    }
    function download() {
      if (!target || !exact) return;
      const { grid, sheet, pin } = target;
      const minutes = get('band').dataset.clock === 'minutes';
      opts.save(
        new Blob([witnesses(grid, pin, sheet.d, exact, minutes)], { type: 'text/csv;charset=utf-8' }),
        (minutes ? 'meal-elapsed-' : 'meal-limits-') + sheet.d + '.csv',
      );
    }
    return { update, clear, calculate, clock, download };
  }
  S.JetMixing = Object.freeze({ markup, create, csv, decision, witnesses });
})(globalThis.HWMStudio);

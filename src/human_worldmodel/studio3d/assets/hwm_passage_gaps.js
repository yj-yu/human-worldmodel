/* Elapsed gaps remain unknown. Expose the optional survival contrast only
 * with support and keep any recovered reading separate from the estimate. */
(function (S) {
  'use strict';
  const P = S.Passage;
  const pct = S.PassagePlot.pct;
  const f = (x) => Number(x.toFixed(1));
  function evidence(t, sites, label) {
    const keys = {
      fill: t('앞뒤 평균', 'Interpolate'),
      integrate: t('빈칸 유지', 'Integrate'),
      recover: t('실제 값 복구', 'Recover'),
    };
    return `<p>${t('5분과 15분 사이의 10분 값만 가렸습니다. 20~60분의 도달 확률을 비교했습니다.', 'We hid only +10 between known +5 and +15 readings. We scored the visit probabilities at +20 through +60.')}</p>
      <div id="fp-mask-results" class="fp-table fp-scores"><b>${t('+10분 누락', 'Missing +10')}</b><span>${label('brno')}</span><span>${label('duke')}</span>
      ${Object.entries(keys)
        .map(
          ([k, text]) =>
            `<b>${text}</b><span>${sites.brno.outage[k].toFixed(5)}</span><span>${sites.duke.outage[k].toFixed(5)}</span>`,
        )
        .join('')}</div>
      <p>${t('빈칸을 그대로 둬도 여러 경로를 계산합니다. 앞뒤 평균으로 채웠을 때보다 확률 오차가 줄었다고 보기 어려웠습니다. 실제 값이 돌아오자 두 자료 모두 오차가 줄었습니다.', 'The model samples possible values at a gap. We found no clear improvement over interpolation. Receiving the true reading lowered the score at both sites.')}</p>`;
  }
  function controls(t) {
    return `<section class="fp-input" aria-label="${t('도중에 센서값 반영', 'Incorporate readings')}">
      <div class="fp-entry-row"><label for="fp-sensors">${t('센서 가정 · +5분부터', 'Assumed CGM · from +5')}</label>
      <button type="button" id="fp-gap-add">${t('누락 추가', 'Add gap')} <b>?</b></button></div>
      <div class="ic-row"><input type="text" id="fp-sensors" placeholder="102, ?, 110" aria-describedby="fp-how" autocomplete="off" spellcheck="false" maxlength="160">
        <button type="button" id="fp-update" class="ic-action">${t('반영', 'Update')}</button>
        <button type="button" id="fp-reset">${t('지우기', 'Clear')}</button></div>
      <p id="fp-how">${t('5분마다 한 칸씩 최대 12개 · 누락은 ?로 표시합니다.', 'One entry per 5 minutes, up to 12. Use ? for a gap.')}</p>
      <p id="fp-prefix" aria-live="polite"></p>
      <div id="fp-late" role="status" hidden></div>
      <div id="fp-gaps" hidden>
        <div id="fp-gap-totals"></div>
        <p>${t('누락된 시점 · 추정 평균 ± 표준편차 (mg/dL)', 'Missing bins · Estimated mean ± SD (mg/dL)')}</p>
        <div id="fp-gap-times"></div>
        <p>${t('시점을 눌러 도착한 값을 넣을 수 있습니다. 마름모는 선택한 경로에서 생성한 값입니다. 세로선은 평균의 위아래로 표준편차 한 개를 표시합니다.', 'Tap a time to enter a late reading. The diamond belongs to the sampled path. The vertical bar spans one SD on either side of the mean.')}</p>
      </div>
    </section>`;
  }
  // A receipt refers to a single revision on one clock and model.
  // Invalidate when another observed value, schedule or model changes.
  function recovery(next, observed, stats, model, memory, rise) {
    if (!stats || next.length !== observed.length) return null;
    const times = [];
    for (let i = 0; i < observed.length; i++) {
      if (observed[i] === next[i]) continue;
      if (observed[i] !== P.gap) return null;
      times.push(5 * (i + 1));
    }
    if (!times.length) return null;
    return { times, previous: stats, model, memory, rise };
  }
  function create(root, t, signal, seek) {
    const $ = (k) => root.querySelector('#fp-' + k);
    const field = $('sensors');
    const on = (key, fn) => $(key).addEventListener('click', fn, { signal });
    function focus() {
      field.focus({ preventScroll: true });
      field.closest('.fp-input').scrollIntoView({ block: 'nearest' });
    }
    on('to-input', focus);
    on('gap-add', () => {
      const raw = field.value.trim();
      const v = raw + (raw && !/[,;]$/.test(raw) ? ', ' : '') + '?';
      if (v.length <= field.maxLength) {
        field.value = v;
        field.dispatchEvent(new Event('input', { bubbles: true }));
      }
      focus();
      field.setSelectionRange(field.value.length, field.value.length);
    });
    on('gap-times', (e) => {
      const btn = e.target.closest('[data-gap-index]');
      if (!btn || btn.disabled) return;
      const i = Number(btn.dataset.gapIndex);
      seek(5 * (i + 1));
      const tokens = [...field.value.matchAll(/[^,;\s，；]+/gu)];
      focus();
      const q = tokens[i];
      if (q) field.setSelectionRange(q.index, q.index + q[0].length);
    });
    function pending(flag) {
      for (const b of $('gap-times').children) b.disabled = flag;
      $('gap-add').disabled =
        field.value
          .trim()
          .split(/[,;\s，；]+/u)
          .filter(Boolean).length >= 12 || field.value.length >= field.maxLength;
    }
    function show(forecast, stats, receipt, stale) {
      const observed = forecast.observed;
      const gaps = observed.flatMap((x, i) => (x === P.gap ? [i] : []));
      const given = observed.length - gaps.length;
      const minute = 5 * observed.length;
      $('seen').hidden = !given;
      $('missing').hidden = $('gaps').hidden = !gaps.length;
      $('to-input').textContent = observed.length
        ? t('입력 ', 'Given ') + given + (gaps.length ? t(' · 누락 ', ' · Gaps ') + gaps.length : '')
        : t('센서값 입력', 'Add CGM');
      $('stop-label').textContent = gaps.length
        ? t('누락 구간을 빼고 첫 도달 시 중단', 'Stop at first visit outside gaps')
        : t('첫 도달 시 먹던 식사 중단', 'Stop current intake on first visit');
      $('late').hidden = !receipt;
      $('late').textContent = receipt
        ? receipt.times.map((m) => '+' + m).join(', ') +
          t('분 복구 · +60분 도달 확률 ', ' min recovered · Visit by +60 ') +
          pct(receipt.previous.by[11]) +
          ' → ' +
          pct(stats.by[11])
        : '';
      $('gap-times').innerHTML = gaps
        .map(
          (i) =>
            `<button type="button" data-gap-index="${i}"><b>+${5 * (i + 1)}</b> ${f(forecast.mu[i + 1])} ± ${f(forecast.sd[i + 1])}</button>`,
        )
        .join('');
      pending(stale);
      $('gap-totals').replaceChildren();
      if (!gaps.length) return;
      const card = (name, value) => `<div><span>${name}</span><b>${value}</b></div>`;
      const p = stats.already;
      let s = card(
        '+' + minute + t('분까지 도달', ' min · Visit by now'),
        p > 0 && p < 0.0005 ? '&lt;0.1%' : p < 1 && p > 0.9995 ? '&gt;99.9%' : pct(p),
      );
      if (minute < 60 && p < 1) {
        const stable = forecast.memory === 'independent' || P.count * (1 - p) >= 128;
        s += card(
          t('아직 미도달했다면 +60분까지', 'By +60 if no visit so far'),
          stable ? pct(stats.ifNoVisit.at(-1)) : t('표본 부족', 'Too few paths'),
        );
      }
      $('gap-totals').innerHTML = s;
    }
    return { show, pending };
  }
  S.PassageGaps = Object.freeze({ evidence, controls, recovery, create });
})(globalThis.HWMStudio);

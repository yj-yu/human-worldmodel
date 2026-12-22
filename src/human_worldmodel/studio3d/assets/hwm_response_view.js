/* Numeric controls and a record of the measurements that actually
 * caused each reaction. User text never enters this markup. */
(function (S) {
  'use strict';
  const R = S.WorldResponse,
    V = S.WorldView,
    W = S.WorldSession;
  const signs = { ge: '≥', gt: '>', le: '≤', lt: '<' };
  function controls({ t, name }) {
    return `<div id="wf-monitor" hidden>
  <label for="wf-channel">${t('매분 확인할 모의값', 'Check each simulated minute')}</label>
  <select id="wf-channel">${Object.keys(R.channels)
    .map((k) => `<option value="${k}">${name(k)} · ${V.unit(k)}</option>`)
    .join('')}</select>
  <div class="wf-bound">
   <select id="wf-op" aria-label="${t('비교 방식', 'Comparison')}">${Object.entries(signs)
     .map(([k, s]) => `<option value="${k}">${s === '<' ? '&lt;' : s}</option>`)
     .join('')}</select>
   <input id="wf-limit" type="number" step="any" required max="1000000" aria-label="${t('기준값', 'Threshold')}"><span id="wf-unit"></span>
  </div>
  <div class="wf-duration">
    <label>${t('유지 시간', 'Hold for')}<span><input id="wf-hold" type="number" required min="0" max="120" step="1">${t('분', 'min')}</span></label>
    <label>${t('확인 종료', 'Check until')}<span><input id="wf-until" type="number" required min="0" max="1439" step="1">${t('분', 'min')}</span></label>
  </div>
  <small id="wf-checking"></small>
 </div>`;
  }
  function controlsFor(dialog, source, gate, l) {
    const $ = (k) => dialog.querySelector('#wf-' + k);
    const { t } = l;
    const number = (k) => $(k).valueAsNumber;
    const limit = $('limit'),
      through = $('until');
    through.value = Math.min(1439, source.n);
    function metric(key = $('channel').value, value = R.channels[key]) {
      if (!Object.hasOwn(R.channels, key)) throw RangeError('rule');
      $('channel').value = key;
      $('unit').textContent = V.unit(key);
      limit.min = key === 'water' ? -1e6 : 0;
      limit.value = value;
    }
    function fill(g) {
      metric(g.metric, g.level);
      $('op').value = g.op;
      $('hold').value = g.hold;
    }
    fill(gate || { metric: 'bladder', op: 'ge', level: R.channels.bladder, hold: 0 });
    function read() {
      for (const el of $('monitor').querySelectorAll('input'))
        if (!el.reportValidity()) throw RangeError('ruleValue');
      return R.checkGate({
        metric: $('channel').value,
        op: $('op').value,
        level: number('limit'),
        hold: number('hold'),
      });
    }
    function info(offset) {
      const key = $('channel').value;
      const start = source.data[key][offset];
      const clock = (m) => l.at(source.start, m);
      $('checking').textContent =
        clock(offset) +
        ' · ' +
        V.value(key, start, 2) +
        ' ' +
        V.unit(key) +
        '  →  ' +
        (through.validity.valid ? clock(number('until')) : '—') +
        t('까지. 0분은 첫 충족 시 실행합니다.', ' inclusive. A zero hold reacts on the first match.');
    }
    return { read, metric, fill, info, until: () => number('until') };
  }
  function describe(t) {
    return t('처음 조건을 만족할 때 한 번 실행합니다.', 'Act once on the first match. Keep all later plans.');
  }
  function observations(result, l, stamp) {
    const { name, t } = l;
    const titles = {
      inactive: t('중단할 활동이 이 구간에 없습니다.', 'No matching activity to stop.'),
      blocked: t('앞 조건이 충족되지 않았습니다.', 'Waiting for the previous condition.'),
      window: t('확인 구간이 끝났습니다.', 'The observation window has ended.'),
    };
    return (
      `<div class="wf-decision-title"><strong>${t('행동을 정한 모의값', 'What caused each action')}</strong><span>${stamp(result.from)} – ${stamp(result.until)}</span></div>` +
      result.records
        .map((r, i) => {
          const { metric: k, op, level, hold } = r.gate;
          const unit = V.unit(k);
          const spec =
            name(k) +
            ' ' +
            signs[op] +
            ' ' +
            level +
            ' ' +
            unit +
            (hold ? ' · ' + hold + t('분 유지', ' min hold') : '');
          const n = (j) => Number(j.toFixed(4));
          const label = `<b>${i + 1} · ${spec}</b>`;
          if (!r.hit) {
            const peak = op[0] === 'g' ? r.max : r.min;
            const info = peak
              ? t('미충족', 'Not met') +
                ' · ' +
                (op[0] === 'g' ? t('최고 ', 'Max ') : t('최저 ', 'Min ')) +
                n(peak.value) +
                ' ' +
                unit +
                ' · ' +
                stamp(peak.minute)
              : titles[r.status];
            return `<div>${label}<small>${info}</small></div>`;
          }
          const { previous, minute: m, value, since } = r.hit;
          const reading = (previous ? n(previous.value) + ' → ' : '') + n(value) + ' ' + unit;
          const change = [
            ...r.stopped.map(
              (e) => (e.kind === 'meal' ? t('식사', 'Meal') : l.eventName(e.kind)) + t(' 중단', ' stopped'),
            ),
            ...r.actions.map((e) => l.eventName(e.kind) + (e.at === m ? '' : ' ' + stamp(e.at))),
          ].join(' · ');
          return `<button type="button" data-hit="${m}" data-channel="${k}">
    ${label}<time>${stamp(m)}</time>
    <small>${hold ? stamp(since) + t('부터 · ', ' onward · ') : ''}${reading} · ${change}</small></button>`;
        })
        .join('') +
      `<p>${t('행동 직전 값을 반올림해 표시합니다. 비교를 적용하면 두 일정과 시각이 고정됩니다. 조건을 다시 시험하려면 새로 계산하세요.', 'Rounded readings just before acting. Apply to keep two fixed schedules. Recalculate to test the conditions again.')}</p>`
    );
  }
  function actions(result, l, stamp, assumption) {
    const { eventLine, eventName, t } = l;
    const progress = [];
    const lines = result.records
      .filter((r) => r.hit)
      .map((r) => {
        const at = r.hit.minute;
        const row = (sign, e, when, info) =>
          `<div><b>${sign} ${eventName(e.kind)}</b><time>${stamp(when)}</time><span>${info}</span></div>`;
        progress.push(
          S.PortionView.progress(
            r.stopped.filter((e) => W.ongoing(e, at)),
            at,
            t,
          ),
        );
        return (
          r.stopped.map((e) => row('−', e, at, at - e.at + t('분 후 중단', ' min elapsed'))).join('') +
          r.actions
            .map((e, j) => {
              const assumed = assumption(r.assumptions[j], e.kind, l);
              return row('+', e, e.at, eventLine(e) + (assumed ? ' · ' + assumed : ''));
            })
            .join('')
        );
      })
      .join('');
    return { lines, progress: progress.join('') };
  }
  function setup(source, l, stamp, assumed, assumption) {
    return (
      `<strong>${l.t('A · 입력한 일정', 'A · Entered schedule')}</strong>` +
      source.events
        .map((e, i) => {
          const guess = assumption(assumed[i], e.kind, l);
          return `<div><time>${stamp(e.at)}</time><span>${l.eventName(e.kind)} · ${l.eventLine(e)}${guess ? ' · ' + guess : ''}</span></div>`;
        })
        .join('')
    );
  }
  S.ResponseView = Object.freeze({ controls, controlsFor, describe, observations, actions, setup });
})(globalThis.HWMStudio);

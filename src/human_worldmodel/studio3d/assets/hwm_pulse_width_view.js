/* Compare alternative +60 pulse scales, with one shared forecast center.
 * Group selector is for scoring only. Never infer a group from the plan. */
(function (S) {
  'use strict';
  const W = S.PulseWidth,
    D = S.PulseWidthData;
  const num = (v) => v.toFixed(1),
    pct = (v) => num(100 * v) + '%';
  const label = (t) => [t('기존 폭', 'Original'), t('일괄 보정', 'Constant'), t('심박에 맞춤', 'Pulse-scaled')];
  const keys = ['original', 'constant', 'pulse'];
  function render(t) {
    const options = [
      ['all', t('전체 식사', 'All meals')],
      ['neither', t('활동 기록 없음', 'None logged')],
      ['past_only', t('처음 30분에만 활동', 'First 30 min only')],
      ['later_only', t('다음 30분에만 활동', 'Last 30 min only')],
      ['both', t('두 구간 모두 활동', 'Both halves')],
      ['active', t('한 시간 내 활동', 'Any in first hour')],
    ];
    return `<details id="pw-panel">
 <summary>${t('활동과 60분 심박 범위', 'Activity and pulse at 60 min')}</summary>
 <div class="pw-body">
 <div class="ds-row"><h3>${t('B · 같은 평균, 다른 폭', 'B · Same mean, different widths')}</h3><span id="pw-mid"></span></div>
 <div id="pw-traces"></div>
 <div class="ds-row"><button type="button" data-cd="width">${t('30분까지 두 센서 사용', 'Use both through 30 min')}</button>
 <button type="button" data-cd="save" aria-label="${t('60분 심박 범위 비교표 CSV', 'Pulse interval comparison CSV')}">CSV</button></div>
 <small id="pw-factor"></small>
 <small id="pw-alert" hidden></small>
 <div class="ds-row"><h3 id="pw-site"></h3><span id="pw-n"></span></div>
 <select id="pw-group" aria-label="${t('평가할 식사의 활동 시각', 'Timing of activity for scoring')}">${options.map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
 <div id="pw-scores"></div>
 <small>${t('평균 폭과 구간 점수 단위는 bpm입니다. 점수는 범위의 폭에 빗나간 거리의 20배를 더합니다. 낮을수록 좋습니다.', 'Width and score are in bpm. Score adds 20 times the distance of a miss to width. Lower is better.')}</small>
 <small id="pw-note"></small>
 <small>${t('심박에 맞춘 폭은 이 표에서만 비교합니다. 경로, 3D, 다른 센서에는 적용하지 않습니다.', 'Pulse scaling is compared here alone. Paths, 3D and other sensors keep their original widths.')}</small>
 <small><code>tools/evidence/PULSE_WIDTH.md</code></small>
 </div></details>`;
  }
  function create(el, t, on) {
    const $ = (k) => el.querySelector('#pw-' + k),
      text = (k, v) => {
        $(k).textContent = v;
      };
    const btn = (k) => el.querySelector('[data-cd="' + k + '"]');
    let ref, policy, stats, edited, held;
    function group() {
      if (!ref) return;
      const at = $('group').value;
      const row = D.sites[ref][policy][at];
      const detail =
        ref === 'brno'
          ? t(
              '활동 시각은 실측 자료를 나눈 기준입니다. 뒷부분의 기록은 예측 후에만 알 수 있습니다.',
              'Activity timing is a scoring subgroup. Later logs are known only in hindsight.',
            )
          : t('듀크에 활동 기록이 없어 전체 식사를 표시합니다.', 'No activity logs at Duke. All meals are shown.');
      const plan = policy === 'index' ? t('선택한 식사만', 'Current meal only') : t('전체 일정', 'Matching plan');
      text(
        'site',
        (ref === 'brno' ? t('브르노', 'Brno') : t('듀크', 'Duke')) + ' · ' + t('실측 평가', 'Recorded data'),
      );
      text('n', row.people + t('명 · ', ' people · ') + row.bins.toLocaleString('en-US') + t('건', ' bins'));
      text('note', plan + ' · ' + t('30분까지 두 센서. ', 'Both sensors through 30 min. ') + detail);
      const head = [t('폭 보정', 'Method'), t('포함률', 'In range'), t('평균 폭', 'Width'), t('점수', 'Score')];
      const line = (cols) => `<div>${cols.map((v) => `<span>${v}</span>`).join('')}</div>`;
      $('scores').innerHTML =
        line(head) +
        keys
          .map((k, i) => {
            const [, coverage, width, score] = row.scale[k];
            return line([label(t)[i], pct(coverage), num(width), num(score)]);
          })
          .join('');
    }
    function reflect(base, r, site, manual, beyond) {
      ref = site;
      policy = r.policy;
      edited = manual;
      held = beyond;
      stats = W.compare(base, r);
      $('group').disabled = site === 'duke';
      if (site === 'duke') $('group').value = 'all';
      group();
      btn('save').disabled = !stats;
      btn('width').hidden = !!stats;
      $('traces').hidden = !stats;
      text('mid', stats ? num(stats.center) + ' bpm' : '');
      $('alert').hidden = true;
      if (!stats) {
        $('traces').replaceChildren();
        text(
          'factor',
          t(
            '관측을 30분으로 두고 두 센서를 모두 사용하면 이 일정에서 폭을 비교할 수 있습니다. 버튼을 누르면 편집된 칸도 복원합니다.',
            'Requires both complete sensors through 30 min. The button restores edited cells and selects that reveal.',
          ),
        );
        return;
      }
      const s = stats;
      const width = Math.max(...keys.map((k) => s[k].width));
      $('traces').innerHTML = keys
        .map((k, i) => {
          const v = s[k];
          return `<div><div class="ds-row"><span>${label(t)[i]}</span><b>${num(v.low)} – ${num(v.high)}</b></div><div class="pw-line"><i style="width:${pct(v.width / width)}"></i></div></div>`;
        })
        .join('');
      const [change, , step, error] = s.raw;
      const sign = (v) => (v > 0 ? '+' : '') + num(v);
      text(
        'factor',
        t('직전 대비 ', 'Since onset ') +
          sign(change) +
          t(' · 최대 변동 ', ' · Max step ') +
          num(step) +
          t(' · 첫 예측 대비 ', ' · vs first ') +
          sign(error) +
          ' bpm. ' +
          t('심박에 맞춘 폭 ', 'Adjusted width ') +
          s.pulse.factor.toFixed(2) +
          '×.',
      );
      const warn = [
        edited ? t('직접 편집한 모의값입니다.', 'Edited simulation.') : null,
        held ? t('입력 상한을 적용했습니다.', 'Input caps applied.') : null,
        s.bounded ? t('심박 특징의 상한을 적용했습니다.', 'Pulse features capped.') : null,
        s.outside ? t('센서 입력 범위를 넘는 폭입니다.', 'Interval extends beyond sensor limits.') : null,
      ].filter(Boolean);
      $('alert').hidden = !warn.length;
      text('alert', warn.join(' '));
    }
    function save() {
      if (!stats) return;
      const header =
        'policy,inputs,meal_capped,cutoff_min,target_min,sensor,unit,scale_method,center,pointwise_p05,pointwise_p95,width,multiplier';
      const csv =
        [
          header,
          ...keys.map((k) => {
            const v = stats[k];
            return [
              policy,
              edited ? 'edited_synthetic' : 'synthetic',
              Number(held),
              30,
              60,
              'pulse',
              'bpm',
              k,
              ...[stats.center, v.low, v.high, v.width, v.factor].map((x) => x.toFixed(6)),
            ].join(',');
          }),
        ].join('\r\n') + '\r\n';
      S.WorldPanels.save(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'pulse-width.csv');
    }
    on($('group'), 'change', group);
    function clear() {
      stats = ref = null;
    }
    return { reflect, clear, save };
  }
  S.PulseWidthView = Object.freeze({ render, create });
})(globalThis.HWMStudio);

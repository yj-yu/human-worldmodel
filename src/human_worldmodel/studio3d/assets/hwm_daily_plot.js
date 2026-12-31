/* Only the visible snapshot supplies probability and signal values.
 * Reference fractions are labels from completed windows, never inputs
 * to the recognizer or its 15 second forecast. */
(function (S) {
  'use strict';
  const { actions } = S.DailyModel,
    { pct, table } = S.DailyView;
  const { pick } = S.DailyRig;
  const tint = S.DailyScene.tones;
  const lead = (p) => pct(Math.max(...p));
  const mini = (p) => (p == null ? '—' : p > 0 && p < 0.001 ? '&lt;0.1%' : pct(p));
  const label = (p, c) => c.actions[pick(p)];
  function summary(sample, model, c, ref, description) {
    return `<div><small>${model}</small><strong>${label(sample, c)} <b>${lead(sample)}</b></strong></div><div><small>${description}</small><strong>${ref ? label(ref, c) + ' <b>' + lead(ref) + '</b>' : '—'}</strong></div>`;
  }
  function matrix(t, c, methods, active, compare, compareName) {
    const keys = Object.keys(methods);
    const head = [t('동작', 'Activity'), ...keys.map((k) => c.models[k]), compareName];
    const rows = actions.map((k, i) => {
      const p = methods[active][i];
      const bars = `<span class="dy-action"><span>${c.actions[k]}</span><span class="dy-rail"><i style="width:${100 * p}%"></i>${compare ? `<em style="left:${100 * compare[i]}%"></em>` : ''}</span></span>`;
      return [bars, ...keys.map((tag) => mini(methods[tag][i])), mini(compare?.[i])];
    });
    return table(head, rows, 'dy-matrix dy-col-' + (keys.indexOf(active) + 2));
  }
  function current(t, c, s, method) {
    const f = s.current;
    const m = { back: f.back, pair: f.pair };
    const ref = f.observed;
    const axes = table(
      ['g', 'x', 'y', 'z', 'RMS'],
      f.signal.map(([r, ...row], i) => [
        Object.values(c.sites)[i],
        ...row.map((v) => v.toFixed(3)),
        r.toFixed(3),
      ]),
    );
    return {
      time: f.end - 3 + '–' + f.end + ' s',
      summary: summary(
        m[method],
        c.models[method],
        c,
        ref,
        ref ? t('영상 판정', 'Video label') : t('정답 없음', 'Unlabelled'),
      ),
      matrix: matrix(t, c, m, method, ref, ref ? t('영상', 'Video') : t('관찰', 'Label')),
      axes,
      hint:
        (ref ? t('주황색 눈금은 영상 비율입니다. ', 'Amber ticks show video shares. ') : '') +
        t(
          '한 센서만 선택해도 두 위치의 가속도는 표시됩니다.',
          'Both acceleration traces remain visible with a single sensor selected.',
        ),
    };
  }
  function forecast(t, c, s, method, grouped, end, blend) {
    const at = s.anchor,
      until = at + 15,
      time = at + ' → ' + until + ' s';
    if (!s.issue)
      return {
        time,
        summary: '',
        matrix: '',
        hint: t('기준 시각에 도달하면 예측을 표시합니다.', 'The forecast appears at the issue time.'),
      };
    const f = s.issue,
      m =
        method === 'blend'
          ? { transition: f.transition, future: f.future, blend: blend.p }
          : { carry: f.pair, transition: f.transition, future: f.future };
    const ref = s.outcome?.observed ?? s.outcome?.pair;
    const what = grouped ? t('영상', 'Video') : t('재추정', 'Reread');
    const note =
      until > end
        ? t(
            '기록이 예측 시각보다 먼저 끝나서 비교할 수 없습니다.',
            'This recording ends before the target. No comparison is available.',
          )
        : !s.outcome
          ? t(
              '결과를 열거나 재생해 목표 시각에 도달하세요. 그때까지 관찰값은 가립니다.',
              'Use Reveal or play to the target time. The comparison stays hidden until then.',
            )
          : grouped
            ? t(
                '주황색으로 표시한 영상 비율과 예측 분포를 비교하세요.',
                'Compare the forecast with the observed video shares in amber.',
              )
            : t(
                '재추정은 15초 뒤 실제 센서에 두 센서 모델을 적용한 값입니다. 영상 판정이 없어 정확도는 알 수 없습니다.',
                'Reread uses both sensors at the target. Without video labels accuracy is unknown.',
              );
    return {
      time,
      summary: summary(
        m[method],
        (method === 'blend' ? blend.label : c.models[method]) + ' · ' + until + ' s',
        c,
        ref,
        what + ' · ' + until + ' s',
      ),
      matrix: matrix(t, c, m, method, ref, what),
      hint: note,
    };
  }
  function change(t, c, s, track) {
    const a = s.alerts.at(-1);
    if (!a) {
      const short = track.end < 45;
      return `<p class="dy-empty">${short ? t('45초 이상이 필요합니다. ‘걷다가 멈춤’으로 바꾸거나 긴 CSV를 열어 보세요.', 'At least 45 seconds are required. Try Walk to stand or open a longer CSV.') : t('45초에 첫 판정을 내립니다.', 'The first reading arrives at 45 seconds.')}</p>`;
    }
    const latest = s.alerts.findLast((x) => x.later);
    // At a local decision boundary both a new call and an updated
    // previous call can exist. Keep them paired to their own interval.
    const show = [a];
    if (latest && latest !== a) show.push(latest);
    return show
      .map((x, i) => {
        const cap = x.end - 15 + '–' + x.end + ' s',
          later = x.end + 15;
        const mode = a === x && !x.later ? 'now' : 'later';
        const p = x[mode].network;
        const delay = !x.later && later <= track.end;
        const ref = x.observed != null;
        const note = ref
          ? t(
              '집단 평균 확률에 판정 기준을 적용하면 실제 감지 횟수와 다를 수 있습니다.',
              'Thresholding the group average does not give individual alert counts.',
            )
          : p >= 0.5
            ? t('기준 50% 이상 · 전환 신호', 'At or above 50% · change flagged')
            : t('기준 50% 미만 · 신호 없음', 'Below 50% · no flag');
        return `<div class="dy-panel"><div class="ys-between"><h4>${i ? t('앞 구간', 'Previous') : t('판정 대상', 'Target')} · ${cap}</h4>
        <span class="dy-note">${(x.later ? later : x.end) + ' s'}</span></div>
        <div class="dy-summary"><div><small>${t('신경망', 'Neural')} · ${x.later ? t('지연', 'Delayed') : t('즉시', 'Now')}</small><strong>${pct(p)}</strong></div><div><small>${ref ? t('영상 전환 비율', 'Video change share') : t('정답 없음', 'Unlabelled')}</small><strong>${pct(x.observed)}</strong></div></div>
        ${table(
          [
            t('감지 모델', 'Detector'),
            t('즉시', 'Now') + ' · ' + x.end + ' s',
            t('지연', 'Later') + ' · ' + later + ' s',
          ],
          Object.entries(c.detectors).map(([k, name]) => [name, pct(x.now[k]), pct(x.later?.[k])]),
        )}
        <p class="ys-small">${note}${delay ? t(' 지연 판정은 15초를 더 관찰하면 보입니다.', ' The delayed call requires 15 more seconds.') : ''}</p>
        </div>`;
      })
      .join('');
  }
  function plot(s, end) {
    const axis = (v) => 4 + (592 * (v - 3)) / Math.max(3, end - 3);
    let peak = 0.125;
    for (const f of s.frames) peak = Math.max(peak, f.signal[0][0], f.signal[1][0]);
    const ceil = Math.ceil(peak * 8) / 8;
    const y = (x) => 52 - (x * 47) / ceil;
    const at = axis(s.anchor),
      until = axis(Math.min(end, s.anchor + 15)),
      last = axis(s.current.end);
    const grid = Array.from({ length: 11 }, (_, i) => `M${4 + i * 59.2} 2V54`).join('');
    const svg = `<path d="${grid} M4 52H596M4 28H596M4 5H596" stroke="#385471" stroke-width=".75" opacity=".66"/>
       <path d="M${at} 2V54H${until}V2Z" fill="#97b7ff" opacity=".07"/>
       <path d="M${at} 2V54M${until} 2V54" stroke="#a6bfe6" opacity=".75" stroke-dasharray="2 3"/>
       <path d="M${last} 1V55" stroke="#dcf1ff" opacity=".91"/>
       ${tint
         .map((color, i) => {
           const points = s.frames
             .map((f) => axis(f.end).toFixed(2) + ' ' + y(f.signal[i][0]).toFixed(2))
             .join('L');
           return `<g fill="${color}"><path d="M4 52L${points}L${last} 52Z" opacity=".095"/><path d="M${points}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round" vector-effect="non-scaling-stroke"/><ellipse cx="${last}" cy="${y(s.current.signal[i][0])}" rx="3.7" ry="3.4"/></g>`;
         })
         .join('')}`;
    return { svg, top: ceil };
  }
  S.DailyPlot = Object.freeze({ plot, change, current, forecast });
})(globalThis.HWMStudio);

/* Compare the same two published cohorts on one clock. Rendering layers
 * share one atlas with the excretion and distribution panels. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    P = S.ExposurePaired,
    G = S.ExposureGraph;
  const { number: f, compact: num } = G,
    { min, max, abs, round } = Math;
  const group = (key, options) => V.group('p-' + key, options);
  const btn = (key, label, attrs) => V.btn('p-' + key, label, attrs);
  const select = (key, label, opts) => V.select('p-' + key, label, opts);
  const x = (v) => (v == null ? '—' : f(v, 2) + '×');
  const signed = (v, d = 2) => (abs(v) < 0.5 * 10 ** -d ? f(0, d) : (v > 0 ? '+' : '−') + f(abs(v), d));
  const pairNames = (t) => Object.fromEntries(Object.entries(V.pairs(t)).filter(([k]) => k !== 'warfarin'));
  function markup(t) {
    return `<div id="xp-paired" hidden>
    <div id="xp-p-bar"><div class="xp-tools"><h3>${t('엠파글리플로진', 'Empagliflozin')} +</h3>
     ${select('drug', t('연구의 병용약', 'Study partner'), pairNames(t))}</div>
     <small id="xp-p-study"></small>
     <div class="xp-tools"><span>${t('예측 입력', 'Input panel')}</span>${select('panel', t('혈장 농도를 반영할 채혈 시점', 'Plasma samples supplied to the model'), {})}</div>
    </div>
    <button id="xp-p-compare" type="button" aria-controls="xp-p-results"></button>
    <div id="xp-p-layout">
     <section class="xp-card" id="xp-p-view">
      <div class="xp-row xp-header">
       ${group('layer', { body: t('전신', 'Body'), abdomen: t('복부', 'Abdomen'), blood: t('혈액', 'Blood') })}
       <div class="xp-tools">
        ${btn('out', '−', `aria-label="${t('축소', 'Zoom out')}"`)}${btn('in', '+', `aria-label="${t('확대', 'Zoom in')}"`)}${btn('reset', S.WorldView.icon('undo', 15), `aria-label="${t('시점 복원', 'Reset view')}"`)}
       </div>
      </div>
      <div id="xp-p-canvas"></div>
      <div class="xp-inset">
       <div class="xp-row">${group('arm', { alone: t('단독', 'Alone'), together: t('병용', 'Combined') })}<span id="xp-p-site"></span></div>
       <div class="xp-scene-key" id="xp-p-key"></div>
       <div class="xp-row xp-p-timebar">
         <div class="xp-tools">${btn('play', t('재생', 'Play'), 'class="xp-fill"')}${select('speed', t('재생 속도', 'Playback speed'), { 30: '30 min/s', 120: '2 h/s', 360: '6 h/s' })}</div>
         <strong id="xp-p-time"></strong>
       </div>
       <input id="xp-p-clock" type="range" min="0" max="2880" step="0.1" aria-label="${t('투입 뒤 경과 시간(분)', 'Minutes since input')}">
       <div class="xp-row xp-times">${btn('start', '0 h')}${btn('early', '1 h')}${btn('six', '6 h')}${btn('last', '24 h')}${btn('late', '36 h')}${btn('end', '48 h')}</div>
       <details id="xp-p-mass"><summary>${t('장기별 잔량과 제거 경로', 'Organ amounts and elimination')}</summary><div id="xp-p-ledger"></div></details>
      </div>
     </section>
     <div id="xp-p-results">
      <section class="xp-card xp-inset xp-p-analysis">
       <div class="xp-row"><strong id="xp-p-at"></strong><span id="xp-p-role"></span>${btn('back', t('↑ 설정', '↑ Controls'), 'aria-controls="xp-p-bar"')}</div>
       <div class="xp-stats">
        <div class="xp-stat xp-gold"><span>${t('관측 농도비', 'Observed ratio')}</span><strong id="xp-p-y"></strong></div>
        <div class="xp-stat xp-mint"><span>${t('모형 농도비', 'Model ratio')}</span><strong id="xp-p-fit"></strong></div>
        <div class="xp-stat"><span>${t('모형 − 관측', 'Model − data')}</span><strong id="xp-p-error"></strong></div>
       </div>
       <div class="xp-row">${group('metric', { ratio: t('병용 / 단독', 'Combined / alone'), plasma: t('혈장 농도', 'Plasma') })}${btn('scale', t('초반 확대', 'Expand early'))}</div>
       ${V.graph('p-plot', t('시간별 농도비와 혈장 농도', 'Plasma ratio and concentration over time'))}
       <div id="xp-p-legend"></div>
       <div class="xp-row xp-times">${btn('prev', t('‹ 이전 채혈', '‹ Previous'))}${btn('worst', t('후기 최대 오차', 'Largest late miss'))}${btn('next', t('다음 채혈 ›', 'Next ›'))}</div>
       <div id="xp-p-read"></div>
       <p id="xp-p-note"></p>
      </section>
      <section class="xp-card xp-inset">
       <div class="xp-row"><h3>${t('첫날 이후 두 채혈 시점', 'Two draws beyond day one')}</h3>${btn('csv', t('채혈값 CSV', 'Samples CSV'))}</div>
       <div id="xp-p-later"></div><p id="xp-p-quality"></p>
       <details><summary>${t('입력 정보와 한계', 'Inputs and limitations')}</summary>
         <p id="xp-p-method"></p>
         <p id="xp-p-area"></p>
         <p>${t('초기 혈장 농도는 양쪽 집단 모두에서 필요합니다. 약 이름이나 화학 구조만으로 상호작용을 예측할 수 없습니다. 장기 색상과 배출량은 모형 가정에 따른 값입니다.', 'Both arms supply early plasma means. A partner name or structure alone cannot determine the interaction. Tissue colors and urinary amounts depend on model assumptions.')}</p>
         <p>${t('관측점은 논문 그래프에서 읽은 집단 평균입니다. 농도가 낮으면 작은 차이도 큰 비율 오차가 됩니다. 개인별 농도, 효과, 안전성 또는 투여량 판단에 사용할 수 없습니다.', 'Observations are group means read from figures. A small error near zero can lead to a large ratio error. No individual estimates or conclusions about efficacy, safety or dose.')}</p>
        </details>
        <div class="xp-links-row">${btn('circulation', t('전신 모형과 비교', 'Compare PBPK'))}${V.link('PAIRED', t('연구와 계산', 'Studies & methods'))}${V.link('10.5281/zenodo.18480677', 'Alejandro et al. · CC BY-SA 4.0')}</div>
      </section>
      ${S.ExposureOffsets.markup(t)}
     </div>
    </div>
   </div>`;
  }

  function create(api, scene, initial) {
    const { q, click, on, signal, group: buttons, press, text, t, download } = api;
    const node = (k) => q('p-' + k),
      write = (k, v) => text('p-' + k, v),
      html = (k, v) => {
        node(k).innerHTML = v;
      };
    const bind = (k, fn) => click('p-' + k, fn);
    const stage = q('stage'),
      origin = stage.parentNode,
      next = stage.nextElementSibling;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const alone = t('단독', 'Alone'),
      both = t('병용', 'Combined'),
      observed = t('관측', 'Observed'),
      estimated = t('모형', 'Model');
    const names = V.organs(t);
    const drugs = pairNames(t);
    let key = Object.hasOwn(drugs, initial.pair) ? initial.pair : 'gemfibrozil';
    let trial,
      mode = 'wide_both',
      arm = 'together',
      layer = 'body',
      focus = 'kidney',
      metric = 'ratio',
      early = false;
    let hour = 36,
      hours,
      rows,
      playing = false,
      stamp = 0,
      frame = 0,
      elapsed = 0,
      active = false,
      visible = true;
    const graph = G.graph(node('plot'), signal, (i) => seek(hours[i]));
    const offsets = S.ExposureOffsets.create(api);
    function layerKey() {
      text('stamp', layer === 'blood' ? 'Ø 21 µm' : 'BodyParts3D');
      html(
        'key',
        layer === 'blood'
          ? V.legend([
              [0, t('비결합', 'Unbound')],
              [1, t('단백질 결합', 'Bound')],
            ]) + `<span>${t('크기와 속도는 예시', 'Size and speed illustrative')}</span>`
          : `<span class="xp-range">0 <i></i> ≥200</span><span>${t('모의 농도 · ng/mL · 로그 눈금', 'Simulated ng/mL · log scale')}</span>`,
      );
    }
    function chooseLayer(k) {
      layer = k;
      press('p-layer', k);
      scene.switchMode(k);
      layerKey();
      paint();
    }
    function paintScene(val) {
      const r = val[arm],
        model = trial[arm].model;
      const site = layer === 'blood' ? 'vein' : focus;
      const point = S.Exposure.point(model, r, site);
      write('site', `${names[site]} · ${num(point.sample?.plasma ?? point.mean)} ng/mL`);
      if (node('mass').open) {
        const mg = (a) => num(a) + ' mg';
        const u = r.mass;
        html(
          'ledger',
          [
            V.row(t('선택한 조건', 'Selected arm'), arm === 'alone' ? alone : both),
            V.row(t('위장관에서 흡수 전', 'Before absorption'), mg(u.oral)),
            V.row(t('흡수되지 않은 양', 'Excluded at entry'), mg(u.excluded)),
            V.row(t('초회 통과 중 제거', 'First-pass loss'), mg(u.first_loss)),
            V.row(t('체내 미변화체', 'Retained parent'), mg(r.retained), 'xp-mint'),
            ...['liver', 'kidney', 'muscle', 'fat'].map((k) => V.row('↳ ' + names[k], mg(u[k]))),
            V.row(t('소변으로 나온 양', 'Urinary parent'), mg(u.urine), 'xp-gold'),
            V.row(t('그 외 제거', 'Other elimination'), mg(u.other_loss)),
            V.row(t('신장 배출 속도', 'Renal loss rate'), num(r.flows[2]) + ' mg/h'),
            V.row(t('혈장 비결합 농도', 'Free plasma'), num(r.sample.free) + ' ng/mL'),
            V.row(t('전혈 농도', 'Whole blood'), num(r.sample.whole) + ' ng/mL'),
          ].join('') +
            `<p>${t('화살표는 체내 잔량의 일부입니다. 장기별 분포는 혈장만으로 확인할 수 없습니다.', 'Indentation shows parts of retained mass. Plasma alone cannot identify tissue distribution.')}</p>`,
        );
      }
      if (visible)
        scene.set({
          model,
          row: r,
          seconds: reduced.matches ? 0 : elapsed,
          sample: r.sample,
          focus,
          filter: 'all',
          moving: playing && !reduced.matches,
        });
    }
    function role(p) {
      return p?.role === 'input'
        ? t('입력으로 사용', 'Used as input')
        : p?.role === 'future'
          ? t('예측 후 대조', 'Held out')
          : p
            ? t('재구성 · 미사용', 'Earlier · unused')
            : hour > trial.cutoff
              ? t('예측 구간', 'Forecast')
              : t('재구성 구간', 'Reconstruction');
    }
    function paint() {
      if (!active || !trial) return;
      const val = trial.at(hour),
        p = trial.draw(hour),
        minutes = round(hour * 600) / 10;
      const when = `${Math.floor(minutes / 60)} h ${String(round((minutes % 60) * 10) / 10).replace(/^(\d)(?=\.|$)/, '0$1')} min`;
      const loc = p ? p.h + ' h' : when;
      node('clock').value = hour * 60;
      node('clock').setAttribute('aria-valuetext', loc);
      write('time', loc);
      write('at', loc + ' · ' + t('혈장', 'Plasma'));
      write('role', role(p));
      node('role').dataset.kind = p?.role || 'none';
      graph.cursor(G.closest(hours, hour));
      write('compare', `${loc} · ${observed} ${x(p?.ratio)} · ${estimated} ${x(val.ratio)}  ↓`);
      write('y', x(p?.ratio));
      write('fit', x(val.ratio));
      write('error', p ? signed(p.residual) : '—');
      node('prev').disabled = hour <= trial.minHour;
      node('next').disabled = hour >= trial.through;
      const fmt = (v) => (v == null ? '—' : f(v, 2));
      const line = (label, y, estimate) =>
        `<div><span>${label}</span><b class="xp-gold">${fmt(y)}</b><b class="xp-mint">${fmt(estimate)}</b><b>${y == null ? '—' : signed(estimate - y)}</b></div>`;
      html(
        'read',
        `<div><span>ng/mL</span><span>${observed}</span><span>${estimated}</span><span>${t('오차', 'Error')}</span></div>` +
          line(alone, p?.x, val.x) +
          line(both, p?.y, val.y),
      );
      write(
        'note',
        p
          ? note(p)
          : t(
              '이 시각에 공통 채혈값이 없습니다. 그래프의 점을 누르거나 앞뒤 채혈값으로 이동하세요.',
              'No common draw here. Select a symbol or jump to a sample.',
            ),
      );
      paintScene(val);
    }
    function note(p) {
      if (p.role === 'input')
        return t(
          '두 집단의 이 시점 혈장 농도를 이미 모형에 반영했습니다.',
          'The model has seen both group means at this time.',
        );
      if (p.role !== 'future')
        return t(
          '이 채혈값은 제외했습니다. 이 구간의 모형 곡선은 이후 채혈값의 영향을 받습니다.',
          'This point was omitted, but later measurements inform this reconstruction.',
        );
      const a = Math.log(p.fit.x / p.x),
        b = Math.log(p.fit.y / p.y);
      const d = 100 * Math.expm1(b - a);
      const side = abs(a) > abs(b) ? t('단독군', 'Alone') : t('병용군', 'Combined');
      return t(
        `농도비 오차 ${signed(d, 1)}% · ${side}의 절대 로그 오차가 더 큽니다.${a * b > 0 ? ' 두 농도의 오차가 비율에서 일부 상쇄됩니다.' : ''}`,
        `Ratio error ${signed(d, 1)}%. ${side} has the larger absolute log error.${a * b > 0 ? ' The two errors partially cancel in the ratio.' : ''}`,
      );
    }
    function plot() {
      const ratio = metric === 'ratio';
      const source = trial.points;
      const marks = source.flatMap((p) => {
        const put = (v, color) => ({ t: p.h, y: v, known: p.role === 'input', color });
        return ratio ? [put(p.ratio, p.role === 'input' ? 2 : 1)] : [put(p.x, 3), put(p.y, 0)];
      });
      const held = t('마지막 입력비 유지', 'Last ratio held');
      const lines = ratio
        ? [
            { label: estimated, y: rows.map((v) => v.ratio), c: 0 },
            { label: held, y: hours.map((h) => (h >= trial.cutoff ? trial.held : null)), c: 3, dash: true },
          ]
        : [
            { label: both, y: rows.map((v) => v.y), c: 0 },
            { label: alone, y: rows.map((v) => v.x), c: 3 },
          ];
      graph.set(
        { hours, lines, marks, early, origin: trial.cutoff, ref: ratio ? 1 : null, snap: true },
        G.closest(hours, hour),
      );
      html(
        'legend',
        V.legend(
          ratio
            ? [
                [0, estimated],
                [1, observed],
                [3, held],
              ]
            : [
                [0, both],
                [3, alone],
              ],
        ) +
          `<small>◆ ${t('입력', 'Input')} · ○ ${t('미사용', 'Unused')} · ${t('음영은 마지막 입력까지', 'Shaded through final input')}${early ? t(' · 시간 로그 눈금', ' · log(1 + h)') : ''}</small>`,
      );
      node('scale').setAttribute('aria-pressed', String(early));
      write('scale', early ? t('등간격', 'Linear time') : t('초반 확대', 'Expand early'));
    }

    function timing() {
      html(
        'later',
        V.table(
          [t('채혈', 'Draw'), observed, estimated, t('마지막 비', 'Last ratio')],
          trial.late.map((p, i) => [btn('jump-' + i, p.h + ' h'), x(p.ratio), x(p.fit.ratio), x(trial.held)]),
        ),
      );
      const better = trial.factor < trial.persistence;
      write(
        'quality',
        t(
          `평균 오차 배수 · 모형 ${f(trial.factor, 3)}배, 마지막 입력비 유지 ${f(trial.persistence, 3)}배. ${better ? '모형이' : '마지막 비를 유지한 쪽이'} 1에 더 가깝습니다.`,
          `Mean error factor · model ${f(trial.factor, 3)} vs last ratio held ${f(trial.persistence, 3)}. ${better ? 'The model' : 'Holding the last ratio'} is closer to 1.`,
        ),
      );
      const info = trial.alone.group;
      html(
        'study',
        `${info.mg} mg · ${info.meal === 'fed' ? t('식후', 'Fed') : t('공복', 'Fasted')} · ${V.link(trial.trial, trial.trial)}`,
      );
      const sizes = `${info.n} / ${trial.together.group.n}`;
      write(
        'area',
        t(
          `원자료에 표시된 인원은 단독 / 병용 ${sizes}명입니다. 등록된 전체 노출량(AUC)의 기하평균비는 ${f(trial.area, 3)}배입니다. 이 값은 시점별 농도비 계산에 쓰지 않았습니다.`,
          `Source group sizes (alone / combined) are ${sizes}. The registered AUC geometric mean ratio of ${f(trial.area, 3)} describes integrated exposure. It is excluded from the time-specific ratio model.`,
        ),
      );
      const list = trial.panel.join(', ') + ' h';
      write(
        'method',
        t(
          `각 집단의 ${list} 농도로 계산했습니다. 두 후기 시점에서 관측비와 모형비의 로그 차이에 절댓값을 취해 평균한 뒤 지수로 되돌렸습니다. ${trial.trial === 'NCT01634100' ? '단독군은 같은 논문의 두 그림에서 각각 읽어 값이 조금 다릅니다.' : ''}`,
          `Both groups supply ${list}. The factor is exp(mean absolute log error) on the two late ratios. ${trial.trial === 'NCT01634100' ? 'Two plots of the same control are read separately. Their points differ slightly.' : ''}`,
        ),
      );
    }
    function setup() {
      stop();
      trial = P.create(key, mode);
      const withLast = trial.through === 47 ? 23 : 24;
      const options = [
        t('6 h · 기본', '6 h · original'),
        t('6 h · 분포 확장', '6 h · wider prior'),
        '6 + 12 h',
        `6 + ${withLast} h`,
        `6 + 12 + ${withLast} h`,
      ];
      node('panel').replaceChildren(...P.modes.map((k, i) => new Option('1, 2, ' + options[i], k)));
      node('panel').value = mode;
      node('drug').value = key;
      node('clock').max = trial.through * 60;
      hour = min(trial.through, hour);
      write('last', withLast + ' h');
      write('end', trial.through + ' h');
      hours = [
        ...new Set([
          ...Array.from({ length: trial.through * 12 + 1 }, (_, i) => i / 12),
          ...trial.points.map((p) => p.h),
        ]),
      ].sort((a, b) => a - b);
      rows = hours.map(trial.at);
      timing();
      offsets(trial);
      plot();
      paint();
    }
    function seek(h) {
      stop();
      hour = max(0, min(trial.through, h));
      paint();
    }
    function stop() {
      cancelAnimationFrame(frame);
      stamp = 0;
      playing = false;
      write('play', t('재생', 'Play'));
    }
    function tick(now) {
      if (!playing || !active || document.hidden) {
        stop();
        return;
      }
      const dt = stamp ? min(0.18, (now - stamp) / 1000) : 0;
      stamp = now;
      elapsed += dt;
      hour = min(trial.through, hour + (dt * Number(node('speed').value)) / 60);
      if (hour >= trial.through) stop();
      paint();
      if (playing) frame = requestAnimationFrame(tick);
    }
    function set(show, selected) {
      if (active === show) return;
      active = show;
      if (!active) {
        stop();
        scene.set({}, false);
        origin.insertBefore(stage, next);
        return;
      }
      if (Object.hasOwn(drugs, selected)) {
        key = selected;
        hour = 36;
      }
      node('canvas').append(stage);
      visible = true;
      press('p-arm', arm);
      press('p-metric', metric);
      setup();
      chooseLayer(layer);
    }
    node('speed').value = '120';
    on(node('drug'), 'change', () => {
      key = node('drug').value;
      hour = 36;
      setup();
    });
    on(node('panel'), 'change', () => {
      mode = node('panel').value;
      setup();
    });
    buttons('p-layer', chooseLayer);
    buttons('p-arm', (k) => {
      arm = k;
      press('p-arm', arm);
      paint();
    });
    buttons('p-metric', (k) => {
      metric = k;
      press('p-metric', metric);
      plot();
    });
    bind('circulation', () => api.go('circulation', S.ExposurePairedData.pairs[key].ref));
    bind('scale', () => {
      early = !early;
      plot();
    });
    bind('out', () => scene.zoom(1 / 1.19));
    bind('in', () => scene.zoom(1.19));
    bind('reset', scene.reset);
    bind('start', () => seek(0));
    bind('early', () => seek(1));
    bind('six', () => seek(6));
    bind('last', () => seek(trial.through === 47 ? 23 : 24));
    bind('late', () => seek(36));
    bind('end', () => seek(trial.through));
    bind('worst', () => seek(trial.worst.h));
    bind('next', () => seek(trial.points.find((p) => p.h > hour + 1e-7)?.h ?? trial.through));
    bind('prev', () => seek(trial.points.findLast((p) => p.h < hour - 1e-7)?.h ?? trial.minHour));
    on(node('later'), 'click', (event) => {
      const hit = event.target.closest('button');
      if (hit) seek(trial.late[Number(hit.id.slice(-1))].h);
    });
    bind('compare', () => {
      node('plot').focus({ preventScroll: true });
      node('results').scrollIntoView({ block: 'start' });
    });
    bind('back', () => {
      node('drug').focus({ preventScroll: true });
      node('bar').scrollIntoView({ block: 'start' });
    });
    on(node('clock'), 'input', () => seek(Number(node('clock').value) / 60));
    on(node('clock'), 'pointerup', () => {
      const hit = trial.points.find((p) => Math.abs(hour - p.h) * 60 < 1);
      if (hit) seek(hit.h);
    });
    on(node('mass'), 'toggle', paint);
    on(document, 'visibilitychange', () => {
      if (document.hidden) stop();
    });
    on(reduced, 'change', stop);
    bind('play', () => {
      if (playing) {
        stop();
        paint();
        return;
      }
      if (hour >= trial.through) hour = 0;
      write('play', t('정지', 'Pause'));
      playing = true;
      frame = requestAnimationFrame(tick);
    });
    bind('csv', () => download(P.exportCsv(trial), `hwm-${key}-${mode}-paired.csv`));
    return {
      set,
      visible(show) {
        visible = show;
        if (!active) return;
        if (visible) paint();
        else scene.set({}, false);
      },
      focus(k) {
        focus = k;
        paint();
      },
      dispose() {
        stop();
        graph.dispose();
      },
    };
  }
  S.ExposurePairedUI = Object.freeze({ markup, create });
})(globalThis.HWMStudio);

/* Interactive, session-local view of the conditional pressure paths.
 * The day, selected pose, pressure measurements and force remain separate. */
(function (S) {
  'use strict';
  const M = S.SolePredict,
    G = S.SolePredictPlot;
  const adjust = (val, d = 1) => (val > 0 ? '+' : '') + val.toFixed(d).replace('-', '−');
  const fmt = (v) => v.toFixed(1).replace('-', '−');
  const labels = (t) => ({
    mean: t('집단 평균', 'Group mean'),
    copy: t('그대로', 'Copy'),
    half: t('절반 반영', 'Half'),
    full: t('전부 반영', 'Full'),
    fixed: t('고정 학습식', 'Fitted weight'),
    adaptive: t('횟수별 학습식', 'Fit by count'),
  });
  function tabs(t, btn) {
    return `<div id="wfp-tabs" class="wfp-choices">
    ${btn('pf-plate', t('힘판 자료', 'Force plate'))}
    ${btn('pf-lab', t('경로 예측', 'Predict path'))}</div>`;
  }
  function markup(t, btn) {
    const row = (key, caption, note) => `<label class="wfp-range">
    <span>${caption}</span><input id="wmv-pf-${key}" type="range" min="-${M.controls[key]}" max="${M.controls[key]}" value="0" step="0.1" aria-label="${note}">
    <b id="wfp-${key}">0.0</b></label>`;
    const pick = (key, caption, label = caption) => btn('pf-' + key, caption, label);
    const names = labels(t);
    return `<div id="wfp" hidden>
     <div class="wfp-choices">
       ${pick('slow', t('느린 걸음 예측', 'Predict a slower walk'), t('느리게', 'Slower'))}
       ${pick('fast', t('빠른 걸음 예측', 'Predict a faster walk'), t('빠르게', 'Faster'))}
     </div>
     <div id="wfp-map" aria-hidden="true">
       <canvas></canvas><svg viewBox="0 0 320 136">${G.marks()}</svg>
     </div>
     <div class="wfp-legend" aria-hidden="true"><span>${t('평소 입력', 'Input')}</span><span>${t('예측', 'Predicted')}</span><span>${t('목표 평균', 'Target mean')}</span></div>
     <div class="wfp-change"><b id="wfp-shift"></b><span id="wfp-dx"></span><span id="wfp-dy"></span></div>
     <div id="wfp-curves"><svg viewBox="0 0 320 80" preserveAspectRatio="none" aria-hidden="true"></svg><input id="wmv-diff" aria-label="${t('접지 시점별 예측과 평소 경로의 차이', 'Difference from the input across stance')}" type="range" min="10" max="90" step="0.1"></div>
     <div id="wfp-edit">
       <p>${t('그림을 끌어 평소 경로를 옮기세요. 눈금은 기준 길이의 %p입니다.', 'Drag the sole to move the comfortable path. Units are points of marker span.')}</p>
       ${row('forward', t('앞뒤', 'Forward'), t('평소 경로 전방 이동', 'Forward shift of comfortable path'))}
       ${row('medial', t('안팎', 'Medial'), t('평소 경로 안쪽 이동', 'Inward shift of comfortable path'))}
       ${row('roll', t('진행 폭', 'Travel'), t('초반을 뒤로, 후반을 앞으로 이동', 'Shift early stance back and late stance forward'))}
     </div>
     <div id="wfp-count">
      <div class="wmv-row"><b>${t('평소 평균에 쓴 통과 횟수', 'Comfortable passes')}</b><small id="wfp-count-hint"></small></div>
      <div class="wfp-choices">${M.counts.map((k) => pick('k-' + k, t(k + '회', k === 1 ? k + ' pass' : k + ' passes'), String(k))).join('')}</div>
     </div>
     <div class="wfp-method">
       <select id="wmv-pf-rule" aria-label="${t('압력중심 예측 방법', 'Prediction rule')}">${Object.keys(
         names,
       )
         .map((key) => `<option value="${key}">${names[key]}</option>`)
         .join('')}</select><b id="wfp-weight"></b>
       ${pick('reset', t('입력 지우고 처음부터', 'Clear input and reset'), S.WorldView.icon('reset', 14))}
     </div>
     <p id="wfp-input"></p>
     <div id="wfp-score">
       <div class="wmv-row"><b id="wfp-br"></b><small id="wfp-units"></small></div>
       <div id="wfp-bars"></div>
       <p id="wfp-explain"></p>
     </div>
     <details>
       <summary>${t('직접 기록한 경로와 CSV', 'Local paths and CSV')}</summary>
       <p>${t('선택한 발의 평소 보행을 1·2·3·5·8회 중 하나로 맞추세요. 매회 접지 10~90%의 81행이 필요합니다. 뒤꿈치 0, 앞꿈치 100, 안쪽은 양수입니다.', 'Use 1, 2, 3, 5 or 8 comfortable passes on the selected side. Each needs 81 rows from 10 to 90% stance. Heel 0, forefoot 100, inward positive.')}</p>
       <p>${t('예시와 같은 숫자만 넣고 개인 식별 정보는 빼세요. 이 탭에서만 계산하며 발을 바꾸거나 예측을 닫으면 지웁니다. 결과 파일에 입력 평균이 포함됩니다.', 'Match the numeric example and omit identifiers. The local mean stays in this tab until you close prediction or switch feet. Export includes the input mean.')}</p>
       <div class="wfp-files">${pick('template', t('예시 CSV', 'Example CSV'))}
       ${pick('import', t('불러오기', 'Import'))}
       ${pick('export', t('결과 CSV', 'Export CSV'))}</div>
       <input type="file" accept=".csv,text/csv" id="wfp-file" hidden>
       <p role="status" id="wfp-status"></p>
     </details>
     <details>
       <summary>${t('단위와 예측의 한계', 'Units and limits')}</summary>
       <p>${t('뒤꿈치부터 첫째·다섯째 발허리뼈 머리의 중점까지가 100입니다. 진행 폭을 키우면 초반은 뒤로, 후반은 앞으로 움직입니다. 점 하나로 특정 부위의 압력이나 부상 위험을 알 수 없습니다.', 'Heel to the midpoint of the first and fifth metatarsal heads is 100. More travel shifts early stance back and late stance forward. One point cannot give local pressures or injury risk.')}</p>
       <p>${t('목표 속도의 평균에 평소 입력과 학습 집단의 평소 평균 간 차이를 일부 더합니다. 그대로는 입력 자체입니다. 실험은 현재 자세의 접지 비율에 맞춰 그리며 일정, 힘과 생리 계산을 바꾸지 않습니다.', 'We add a fraction of the difference between input and training comfortable mean to the target mean. Copy returns the input. Paths share the displayed stance phase. The schedule, pose, forces and physiology stay unchanged.')}</p>
       <p>${t('룩셈부르크 연구에서 학습하고 브라질의 같은 날 보행으로 검증했습니다. 느린 목표는 두 실험실의 속도 지시가 달랐습니다. 수치는 개인 진단에 쓸 수 없습니다.', 'Trained in Luxembourg and tested on same-visit walks in Brazil. Slower speed instructions differed across laboratories. No personal diagnosis.')}</p>
       <p>Schreiber &amp; Moissenet · Figshare 7734767 v8<br>Fukuchi et al. · Figshare 5722711 v6 · CC BY 4.0</p>
     </details>
    </div>`;
  }

  function create(host, t) {
    const q = (k) => host.querySelector('#wfp-' + k);
    const node = () => host.querySelector('#wfp');
    const field = (k) => host.querySelector('#wmv-pf-' + k);
    const ctl = (k) => host.querySelector('[data-w="mv-pf-' + k + '"]');
    const label = (id, text) => {
      const el = q(id);
      if (el && el.textContent !== text) el.textContent = text;
    };
    const press = (key, value) => {
      const el = ctl(key);
      if (el && el.getAttribute('aria-pressed') !== String(value))
        el.setAttribute('aria-pressed', String(value));
    };
    const names = labels(t);
    const stateLabel = (v) =>
      v === 0
        ? t('중앙', 'Centre')
        : (v < 0 ? t('바깥 ', 'Out ') : t('안쪽 ', 'In ')) + fmt(Math.abs(v)) + '%';
    let enabled = false,
      side = null,
      config = null,
      model = null,
      local = null,
      reading = null,
      camera = null,
      head = 0;
    let map = null,
      cursor = null,
      chart = null,
      bound = null,
      token = 0,
      drag = null;
    function clearLocal() {
      token++;
      if (local) {
        q('3d').innerHTML = G.marks();
        if (node()) {
          q('map').querySelector('svg').innerHTML = G.marks();
          q('curves').querySelector('svg').replaceChildren();
        }
        for (const k of ['input-pos', 'input-side', 'output-pos', 'output-side', 'dx', 'dy', 'input'])
          label(k, '');
      }
      local = null;
      drag = null;
      label('status', '');
    }
    function visibility() {
      const panel = node();
      if (!panel) return;
      panel.hidden = !enabled;
      host.querySelector('#wfs-plate').hidden = enabled;
      host.querySelector('#wfs-scene').dataset.predict = String(enabled);
      press('plate', !enabled);
      press('lab', enabled);
      const peak = host.querySelector('[data-w="mv-load-peak"]');
      const name = enabled
        ? t('지지기 중간', 'Midstance')
        : t('표시 구간에서 수직력이 가장 클 때', 'Peak vertical force');
      peak.textContent = enabled ? '50%' : t('최대', 'Peak');
      peak.title = name;
      peak.setAttribute('aria-label', name);
      if (!enabled) q('3d').style.display = 'none';
    }
    function set(next, settings = null) {
      const nextSide = next === 'R' || next === 'L' ? next : null;
      if (nextSide !== side || !settings) clearLocal();
      side = nextSide;
      enabled = !!side && !!settings;
      config = enabled ? M.sanitize(settings) : null;
      map = cursor = chart = model = reading = camera = null;
      if (!enabled) bound = null;
      visibility();
      if (enabled) bind();
    }
    function mode(value) {
      if (!side || value === enabled) return;
      const current = reading;
      set(side, value ? M.defaults(reading?.p?.group.condition === 'C3' ? 'slow' : 'fast') : null);
      reading = current;
    }
    function snapshot() {
      return enabled ? { ...config } : null;
    }
    function info() {
      if (!enabled || !model) return null;
      return {
        ...config,
        local: !!local,
        coefficient: model.coefficient,
        people: model.people,
        external: model.external,
        error: model.errors[config.rule],
        values: local ? null : values(),
      };
    }
    const values = () => (reading?.value ? M.at(model, reading.percent) : null);
    function annotation() {
      G.draw(q('3d'), model, reading, camera, head);
    }
    function paint(f, h) {
      camera = f;
      head = h;
      if (enabled) annotation();
    }
    function stats() {
      const slow = config.target === 'slow';
      const errs = model.errors;
      const max = Math.max(...Object.values(errs));
      label('br', t('브라질 검증 · ', 'Brazil · ') + model.external + t('명', ' people'));
      label('units', slow ? t('평균 제곱오차 · %p²', 'MSE · pt²') : t('평균 오차 · %p', 'Mean RMS · pt'));
      q('bars').innerHTML = M.methods(config.target)
        .map(
          (k) =>
            `<div data-picked="${k === config.rule}"><span>${names[k]}</span><i><i style="width:${((100 * errs[k]) / max).toFixed(3)}%"></i></i><b>${errs[k].toFixed(2)}</b></div>`,
        )
        .join('');
      label(
        'explain',
        t('작을수록 좋습니다. ', 'Lower is better. ') +
          (slow
            ? t(
                '평소 ' + config.k + '회를 골라 얻은 기대 제곱오차입니다. 빠른 걸음과 단위가 다릅니다.',
                'Expected squared distance for ' +
                  config.k +
                  ' pass' +
                  (config.k === 1 ? '' : 'es') +
                  '. Fast scores use different units.',
              )
            : t(
                '모든 유효 통과를 쓴 개인별 RMS 거리의 평균입니다.',
                'Mean of individual RMS distances using all eligible passes.',
              )) +
          t(' 현재 입력의 오차는 알 수 없습니다.', ' The error for this input is unknown.'),
      );
    }
    function prepare() {
      if (!enabled) return;
      const c = config;
      model = M.construct(side, c, local?.mean);
      if (!map) map = S.SoleScan.draw(q('map').querySelector('canvas'), side);
      cursor = G.project(q('map').querySelector('svg'), model, map);
      chart = G.changes(q('curves').querySelector('svg'), model);
      q('map').dataset.local = String(!!local);
      const slow = c.target === 'slow';
      press('slow', slow);
      press('fast', !slow);
      q('edit').hidden = !!local;
      for (const key of Object.keys(M.controls)) {
        const el = field(key),
          v = c[key];
        if (el.valueAsNumber !== v) el.value = String(v);
        label(key, adjust(v));
      }
      q('count').hidden = !slow;
      for (const k of M.counts) {
        ctl('k-' + k).disabled = !!local;
        press('k-' + k, c.k === k);
      }
      label('count-hint', local ? 'CSV' : t('가정', 'Assumed'));
      const select = field('rule');
      select.querySelector('option[value=adaptive]').hidden = !slow;
      select.querySelector('option[value=adaptive]').disabled = !slow;
      select.value = c.rule;
      label('weight', c.rule === 'copy' ? t('입력 유지', 'Identity') : 'a = ' + model.coefficient.toFixed(3));
      label(
        'input',
        (local
          ? t(
              '이 탭의 CSV 평균 · ' + local.k + '회',
              'Local CSV · ' + local.k + ' pass' + (local.k === 1 ? '' : 'es'),
            )
          : t('가상 입력', 'Synthetic input')) +
          t(
            ' · 학습 ' + model.people + '명. 예측 경로만 바뀝니다.',
            ' · ' + model.people + ' training pairs. Only paths change.',
          ),
      );
      stats();
    }

    function frameText() {
      const v = values();
      if (cursor) cursor(v);
      label(
        'shift',
        reading?.value ? t('예측 − 입력', 'Change') : t('접지 구간을 고르세요', 'Select a stance time'),
      );
      if (chart) chart(reading, v);
      label('dx', v ? t('앞 ', 'Fwd ') + adjust(v.delta[0]) : '');
      label('dy', v ? t('안쪽 ', 'In ') + adjust(v.delta[1]) + ' ' + t('%p', 'pt') : '');
      const control = host.querySelector('#wmv-diff');
      control.value = v ? reading.percent : 50;
      control.setAttribute(
        'aria-valuetext',
        v
          ? fmt(reading.percent) + '% · ' + q('dx').textContent + ' · ' + q('dy').textContent
          : t('구간 선택', 'Select stance'),
      );
      label('input-pos', v ? fmt(v.source[0]) + '%' : '—');
      label('input-side', v ? stateLabel(v.source[1]) : '—');
      label('output-pos', v ? fmt(v.predicted[0]) + '%' : '—');
      label('output-side', v ? stateLabel(v.predicted[1]) : '—');
      label('out-name', config.target === 'slow' ? t('느린 예측', 'Slower') : t('빠른 예측', 'Faster'));
    }
    function update(next) {
      reading = next;
      if (!enabled) return;
      if (!model) prepare();
      frameText();
    }
    function refresh() {
      prepare();
      frameText();
      annotation();
    }
    function change(k, x) {
      if (!enabled || (local && (k === 'k' || Object.hasOwn(M.controls, k)))) return;
      const next = M.adjust(config, k, x);
      if (next === config) return;
      config = next;
      refresh();
    }
    function bind() {
      const panel = node();
      if (panel === bound) return;
      bound = panel;
      const el = q('map');
      el.addEventListener('pointerdown', (e) => {
        if (!enabled || local || !map || e.button !== 0 || !e.isPrimary) return;
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        drag = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          start: config,
          rect: el.getBoundingClientRect(),
        };
      });
      el.addEventListener('pointermove', (e) => {
        if (!enabled || local || !map || e.pointerId !== drag?.id) return;
        const d = G.displacement(map, drag.rect, e.clientX - drag.x, e.clientY - drag.y);
        if (!d) return;
        let next = M.adjust(drag.start, 'forward', drag.start.forward + d[0]);
        next = M.adjust(next, 'medial', drag.start.medial + d[1]);
        if (next.forward !== config.forward || next.medial !== config.medial) {
          config = next;
          refresh();
        }
      });
      el.addEventListener('lostpointercapture', () => {
        drag = null;
      });
      q('file').addEventListener('change', async (e) => {
        const file = e.currentTarget.files?.[0];
        e.currentTarget.value = '';
        if (!file || !enabled) return;
        const key = ++token;
        let row;
        try {
          if (file.size <= M.maxBytes) row = M.parse(await file.text());
        } catch {
          row = null;
        }
        if (key !== token || !enabled || !panel.isConnected) return;
        if (!row) {
          label(
            'status',
            t(
              '읽지 못했습니다. 65 kB 이하의 예시 형식과 81행씩인지 확인하세요. 이전 입력은 유지됩니다.',
              'Check the example, 81 rows per pass and 65 kB limit. Previous input kept.',
            ),
          );
          return;
        }
        local = row;
        config = { ...M.defaults(config.target), rule: config.rule, k: row.k };
        label(
          'status',
          t(
            '선택한 발에 ' + row.k + '회 평균을 적용했습니다.',
            'Using the mean of ' + row.k + ' pass' + (row.k === 1 ? '' : 'es') + ' on this foot.',
          ),
        );
        refresh();
      });
    }
    function slider(el) {
      if (!enabled || !el.id.startsWith('wmv-pf-')) return false;
      const k = el.id.slice('wmv-pf-'.length);
      change(k, k === 'rule' ? el.value : el.valueAsNumber);
      return true;
    }
    function command(k) {
      if (!side || !k.startsWith('pf-')) return false;
      const key = k.slice(3);
      if (key === 'lab' || key === 'plate') mode(key === 'lab');
      else if (!enabled) return false;
      else if (key === 'fast' || key === 'slow') change('target', key);
      else if (key.startsWith('k-')) change('k', Number(key.slice(2)));
      else if (key === 'reset') {
        clearLocal();
        config = M.defaults(config.target);
        refresh();
      } else if (key === 'import') q('file').click();
      else if (key === 'template' || key === 'export') {
        const example = key === 'template';
        const text = example ? M.template(side) : M.report(model);
        S.WorldPanels.save(
          new Blob([text], { type: 'text/csv;charset=utf-8' }),
          'sole-' +
            side +
            '-' +
            (example ? 'example' : config.target) +
            '-' +
            (example ? 'input' : 'prediction') +
            '.csv',
        );
      } else return false;
      return true;
    }
    return { set, snapshot, info, enabled: () => enabled, slider, command, update, paint };
  }
  S.SolePredictView = Object.freeze({ tabs, markup, create });
})(globalThis.HWMStudio);

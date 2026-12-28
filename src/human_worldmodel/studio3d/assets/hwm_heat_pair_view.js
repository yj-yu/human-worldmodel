/* Compare two environmental exposures in the same articulated body.
 * The sliders only change the previews. Transferring B requires a separate
 * button and goes through the ordinary event validation and undo history. */
(function (S) {
  'use strict';
  const P = S.HeatPair,
    M = S.ThermalMesh;
  const { btn, icon } = S.WorldView;
  const labels = {
    gap: ['발한−한도', 'Drive − limit'],
    skin: ['피부 온도', 'Skin'],
    core: ['심부 온도', 'Deep tissue'],
    artery: ['동맥혈', 'Arteries'],
    vein: ['정맥혈', 'Veins'],
    flow: ['피부 혈류', 'Skin flow'],
    demand: ['발한 요구량', 'Sweat drive'],
    capacity: ['증발 한도', 'Evap. limit'],
    effective: ['국소 증발', 'Evaporated'],
    loss: ['피부 열 방출', 'Heat loss'],
  };
  const rate = 'mg/cm²/min';
  const fields = ['amount', 'humidity', 'air'];
  const scale = (key) => {
    const s = M.scales;
    switch (key) {
      case 'gap':
        return {
          min: -0.2,
          max: 0.2,
          unit: rate,
          colors: ['398bee', '39c4ec', '8be4db', '98abb0', 'ffcf6e', 'ff8a43', 'ff4054'],
        };
      case 'core':
        return { ...s.layers[1], min: 35 };
      case 'skin':
        return s.layers[0];
      case 'artery':
      case 'vein':
        return s.vessels[0];
      case 'flow':
        return s.exchange[0];
      case 'loss':
        return s.exchange[1];
      default:
        return { ...s.sweat[0], max: 0.6, unit: rate };
    }
  };
  const decimals = (key) => (P.moisture(key) ? 3 : ['flow', 'loss'].includes(key) ? 1 : 2);
  const num = (x, d = 0, signed = false) => {
    if (!Number.isFinite(x)) return '—';
    const m = Math.abs(x).toFixed(d);
    return (+m === 0 ? '' : x < 0 ? '−' : signed ? '+' : '') + m;
  };
  function markup(t) {
    const key = (id, ko, en, html) => btn('ht-ab-' + id, t(ko, en), html);
    const numeric = (id, name, min, max, step) =>
      `<input type="number" required id="wht-${id}" min="${min}" max="${max}" step="${step}" aria-label="${name}">`;
    const controls = [
      [t('기온', 'Air') + ' °C', 20, 42, 0.1],
      [t('습도', 'RH') + ' %', 0, 100, 1],
      [t('풍속', 'Air speed') + ' m/s', 0.1, 4, 0.1],
    ];
    return {
      summary: `<div id="wht-abSummary" hidden>
     ${['Demand', 'Evap', 'Whole'].map((k) => `<div id="wht-ab${k}"><small></small><span></span><span></span></div>`).join('')}
    </div>`,
      tools: `<div id="wht-abControls" hidden>
     <div class="wht-abRow">
      <select id="wht-abField" aria-label="${t('양쪽 몸의 측정 항목', 'Metric on both bodies')}">
      ${P.fields.map((k) => `<option value="${k}">${t(...labels[k])}</option>`).join('')}</select>
      <span id="wht-abTiming">
      ${key('start', '노출 시작 시각으로 이동', 'Go to start of exposure')}
      <span>→</span>
      ${key('end', '노출 종료 시각으로 이동', 'Go to end of exposure')}
      ${key('later', '노출 종료 5분 뒤로 이동', 'Five minutes after exposure', t('+5분', '+5 min'))}
      </span>
      ${key('max', '이 시각에 두 조건의 차이가 가장 큰 부위', 'Largest difference at this minute', t('최대 차이', 'Max Δ'))}
      ${key('csv', '이 부위의 분 단위 모의값 내려받기', 'Download minute estimates for this site', 'CSV')}
     </div>
     <div class="wht-abRow">
      ${key('edit', '두 환경과 시간 설정', 'Set both conditions and interval', icon('sliders', 14) + t('두 환경', 'Edit A/B'))}
      <label for="wht-abRh">${t('B 습도', 'B RH')}</label>
      <input id="wht-abRh" type="range" min="0" max="100" step="1">
      <output id="wht-abPercent" for="wht-abRh"></output>
      ${key('apply', 'B 환경을 일정에 적용하고 땀샘 보기', 'Apply B to day and open gland')}
     </div>
     <small id="wht-abNote"></small>
    </div>
    <div id="wht-abEditor" hidden>
     <div class="wht-abMatrix"><span></span>${controls.map(([title]) => `<small>${title}</small>`).join('')}
      ${['A', 'B'].map((arm, i) => `<strong>${arm}</strong>${controls.map(([text, min, max, step], j) => numeric('ab' + i + fields[j], arm + ' ' + text, min, max, step)).join('')}`).join('')}
     </div>
     <div class="wht-abSettings">
       <div><span id="wht-abStart"></span> ${key('now', '현재 시각부터 비교', 'Start at cursor', t('지금부터', 'From now'))}</div>
       <label>${numeric('abLength', t('비교 시간(분)', 'Exposure minutes'), 1, 480, 1)} ${t('분', 'min')}</label>
       <span>${key('copy', 'A의 환경을 B로 복사', 'Copy A to B', 'A → B')}
       ${key('cancel', '수정 취소', 'Cancel')}
       ${key('solve', '일정은 그대로 두고 비교', 'Preview without editing the day', t('비교', 'Compare'))}</span>
     </div>
     <small id="wht-abWarn" role="status"></small>
    </div>`,
    };
  }
  // The standard day inspector contains a different evaporation model.
  // Show the two regional traces here until the preview closes.
  function inspector(panel, t, format) {
    const groups = [
      [t('체온', 'Temperature'), '°C', ['skin', 'core', 'artery', 'vein']],
      [t('피부', 'Skin'), '', ['flow', 'loss']],
      [t('발한과 증발', 'Sweat'), rate, ['demand', 'capacity', 'effective', 'gap']],
    ];
    const whole = [
      [t('피부 평균', 'Mean skin'), '°C', (r) => r.point?.mean],
      [t('중앙 혈액', 'Central blood'), '°C', (r) => r.point?.central],
      [t('땀 증발', 'Sweat vapor'), 'g/min', (r) => r.step?.sweat],
      [t('누적 수분', 'Total loss'), 'g', (r) => r.step?.total.reference],
    ];
    const values = '<b></b><b></b>';
    const group = (label, u) => `<div class="wab-group"><span>${label}</span><small>${u}</small></div>`;
    panel.innerHTML = `<header><h2></h2><time></time></header>
      <div class="wab-intro">
        <strong></strong><p></p>
        <div class="wab-bar"><i></i><i></i></div>
      </div>
      <div class="wab-key"><span>${t('누르면 3D에 표시', 'Select a layer')}</span><b>A</b><b>B</b></div>
      ${groups
        .map(
          ([label, u, keys]) =>
            group(label, u) +
            keys
              .map((k) => {
                const unit = u ? '' : `<small>${scale(k).unit}</small>`;
                return btn(
                  'ht-ab-view-' + k,
                  t(...labels[k]),
                  `<span>${t(...labels[k])}${unit}</span>${values}`,
                  'wab-reading',
                );
              })
              .join(''),
        )
        .join('')}
      ${group(t('전신', 'Whole body'), '')}
      ${whole.map(([name, unit]) => `<div class="wab-reading"><span>${name} <small>${unit}</small></span>${values}</div>`).join('')}
      <small class="wab-foot">${t('누적 수분은 하루 시작부터 피부 확산과 호흡을 포함한 모의 손실량입니다.', 'Simulated loss since the start of the day includes diffusion and breathing.')}</small>`;
    const rows = [...panel.querySelectorAll('button')],
      totals = [...panel.querySelectorAll('div.wab-reading')];
    const set = (node, s) => {
      if (node.textContent !== s) node.textContent = s;
    };
    function draw(pair, probe, site, name, field, minute) {
      set(panel.querySelector('h2'), name + ' · A/B');
      set(panel.querySelector('time'), format(minute));
      const intro = panel.querySelector('.wab-intro');
      const change = probe.values[1]?.[site] - probe.values[0]?.[site];
      const label = t(...labels[field]);
      set(
        intro.querySelector('strong'),
        label + '  ' + num(change, decimals(field), true) + ' ' + scale(field).unit,
      );
      const note =
        field === 'gap'
          ? t(
              '각 열의 양수는 해당 조건에서 발한 요구량이 한도를 넘는다는 뜻입니다.',
              'A positive value in column A or B means demand exceeds that limit.',
            )
          : t('두 환경에서 같은 부위를 비교합니다.', 'The same site in both conditions.');
      set(intro.querySelector('p'), 'B − A · ' + note);
      const range = scale(field);
      intro.querySelectorAll('i').forEach((node, i) => {
        const v = probe.values[i]?.[site];
        const proportion = Number.isFinite(v) ? (v - range.min) / (range.max - range.min) : 0;
        node.style.width = 100 * Math.min(1, Math.max(0, proportion)) + '%';
      });
      for (const row of rows) {
        const k = row.dataset.w.slice('ht-ab-view-'.length);
        row.setAttribute('aria-pressed', String(k === field));
        const parts = pair.branches.map((b, j) => {
          const v = P.values(b, minute, k)?.[site];
          const text = num(v, decimals(k), k === 'gap');
          set(row.children[j + 1], text);
          return (j ? 'B ' : 'A ') + text;
        });
        row.setAttribute('aria-label', t(...labels[k]) + ' · ' + parts.join(' · ') + ' ' + scale(k).unit);
      }
      totals.forEach((row, j) =>
        probe.readings.forEach((r, i) => set(row.children[i + 1], num(whole[j][2](r), j === 3 ? 1 : 2))),
      );
    }
    return draw;
  }
  function create(ui, buttons, st, actions, panel) {
    const { t, at } = st.l;
    const button = (k) => buttons['ab-' + k];
    const set = (el, s) => {
      if (el.textContent !== s) el.textContent = s;
    };
    const input = (i, k) => ui['ab' + i + k];
    const format = (x) => at(st.result.current.start, x);
    let pair = null,
      request = null,
      source = null,
      field = 'gap',
      editing = false,
      version = 0,
      anchor = 0;
    const drawBoard = inspector(panel, t, format);
    function reset() {
      panel.hidden = true;
      pair = request = source = null;
      field = 'gap';
      editing = false;
    }
    function prepare(run) {
      if (run === source) return false;
      // A locale remount rebuilds the run but keeps the same schedule.
      if (!source && request) {
        source = run;
        return false;
      }
      source = run;
      request = P.initial(run, st.minute);
      pair = null;
      editing = false;
      version++;
      return true;
    }
    function open(input) {
      editing = false;
      const fresh = prepare(st.result.current);
      if (input) {
        request = input;
        version++;
      }
      if (fresh || input) return request.at + request.duration;
      return st.minute;
    }
    function compute(run, choices) {
      prepare(run);
      pair = P.solve(run, choices, request, pair);
      return P.read(pair, st.minute, field);
    }
    function toggle(active) {
      if (panel.hidden === active) {
        panel.hidden = !active;
        if (active) panel.parentElement.scrollTop = 0;
      }
      if (!active) editing = false;
      ui.abControls.hidden = !active || editing;
      ui.abEditor.hidden = !active || !editing;
      ui.abSummary.hidden = !active || editing;
      ui.totals.hidden = ui.readout.hidden = active;
    }
    function begin() {
      actions.play(false);
      editing = true;
      anchor = request.at;
      request.rooms.forEach((r, i) => fields.forEach((k) => (input(i, k).value = r[k])));
      ui.abLength.value = request.duration;
      ui.abWarn.textContent = t(
        '비교는 일정에 저장되지 않습니다.',
        'Preview only. Your day stays unchanged.',
      );
    }
    function accept() {
      const rooms = [{}, {}];
      for (const i of [0, 1])
        for (const key of fields) {
          const control = input(i, key);
          if (!control.reportValidity()) return;
          rooms[i][key] = control.valueAsNumber;
        }
      if (!ui.abLength.reportValidity()) return;
      const duration = ui.abLength.valueAsNumber;
      if (anchor + duration > source.n) {
        set(
          ui.abWarn,
          t('일정 끝을 넘습니다. 남은 시간 ', 'Past the end of this day. Minutes left ') +
            (source.n - anchor),
        );
        return;
      }
      request = { rooms, at: anchor, duration };
      editing = false;
      actions.setTime(anchor + duration);
    }
    function save(site) {
      const blob = new Blob([P.csv(pair, site)], { type: 'text/csv;charset=utf-8' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'thermal-AB-site-' + site + '.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    }
    function command(k, site, pick, apply) {
      const { at, end, events, apply: access } = pair.experiment;
      version++;
      if (k.startsWith('view-') && P.fields.includes(k.slice(5))) {
        field = k.slice(5);
        return;
      }
      switch (k) {
        case 'edit':
          begin();
          break;
        case 'cancel':
          editing = false;
          break;
        case 'now':
          anchor = st.minute;
          if (anchor >= source.n)
            set(ui.abWarn, t('일정 끝입니다. 이전 시각을 선택하세요.', 'Choose an earlier time.'));
          else set(ui.abWarn, '');
          break;
        case 'copy':
          for (const key of fields) input(1, key).value = input(0, key).value;
          break;
        case 'solve':
          accept();
          break;
        case 'start':
          actions.setTime(at);
          break;
        case 'end':
          actions.setTime(end);
          break;
        case 'later':
          if (end + 5 <= source.n) actions.setTime(end + 5);
          break;
        case 'max': {
          const next = P.read(pair, st.minute, field).largest;
          if (next != null) pick(next);
          break;
        }
        case 'csv':
          save(site);
          break;
        case 'apply':
          if (!['add', 'replace'].includes(access)) return;
          apply(events[1], access === 'replace');
          break;
      }
    }
    function slider(el) {
      if (el === ui.abField && P.fields.includes(el.value)) field = el.value;
      else if (el === ui.abRh) {
        request.rooms[1].humidity = el.valueAsNumber;
      } else return false;
      version++;
      return true;
    }
    function material(i, v, site, pose) {
      const inner = field === 'core';
      const vessel = field === 'artery' || field === 'vein';
      return M.material(
        vessel ? 'vessels' : 'layers',
        inner || field === 'vein' ? 1 : 0,
        v,
        site,
        pose,
        false,
        scale(field),
      );
    }
    function describe(probe, site, name) {
      drawBoard(pair, probe, site, name, field, st.minute);
      const exp = pair.experiment;
      const gap = field === 'gap';
      const fmt = (x) => num(x, decimals(field), gap);
      const results = probe.values.map((v) => v?.[site]);
      for (const [i, card] of [ui.first, ui.last].entries()) {
        const r = exp.events[i],
          v = results[i];
        const tag = (i ? 'B' : 'A') + '  ' + r.amount + '° · ' + r.humidity + '% · ' + r.air + ' m/s';
        const state =
          gap && Number.isFinite(v)
            ? Math.abs(v) < 0.0005
              ? t('한도', 'At limit')
              : v > 0
                ? t('초과', 'Over')
                : t('여유', 'Spare')
            : '';
        set(card.children[0], tag);
        set(card.children[1], fmt(v));
        set(card.children[2], state);
        card.title = tag + ' · ' + t(...labels[field]) + ' ' + fmt(v) + ' ' + scale(field).unit;
      }
      const current = scale(field);
      set(ui.caption, current.unit + ' · Δ ' + num(results[1] - results[0], decimals(field), true));
      set(ui.scale.children[0], gap ? t('여유', 'Spare') : String(current.min));
      set(ui.scale.children[2], gap ? t('초과', 'Over') : String(current.max));
      ui.scale.children[1].style.background =
        'linear-gradient(90deg,' + current.colors.map((c) => '#' + c).join(',') + ')';
      ui.scale.title = current.min + ' … ' + current.max + ' ' + current.unit;
      const quantities = (id, label, fn, d) => {
        const el = ui[id];
        set(el.children[0], label);
        probe.readings.forEach((r, i) => set(el.children[i + 1], num(fn(r), d)));
      };
      if (P.moisture(field)) {
        quantities('abDemand', t('요구', 'Drive'), (r) => r.step?.demand[site], 3);
        quantities('abEvap', t('한도', 'Limit'), (r) => r.step?.capacity[site], 3);
        quantities('abWhole', t('국소 증발', 'Local evap.'), (r) => r.step?.effective[site], 3);
      } else {
        quantities('abDemand', t('평균 피부 °C', 'Mean skin °C'), (r) => r.point?.mean, 2);
        quantities('abEvap', t('중앙 혈액 °C', 'Blood °C'), (r) => r.point?.central, 2);
        quantities('abWhole', t('전신 증발 g/min', 'Total g/min'), (r) => r.step?.sweat, 2);
      }
      ui.abField.value = field;
      ui.abRh.value = request.rooms[1].humidity;
      set(ui.abPercent, ui.abRh.value + '%');
      set(button('start'), format(exp.at));
      set(button('end'), format(exp.end));
      button('later').disabled = exp.end + 5 > source.n;
      button('max').disabled = probe.largest == null;
      button('apply').disabled = !['add', 'replace'].includes(exp.apply);
      const replace = exp.apply === 'replace';
      set(button('apply'), replace ? t('B로 교체', 'Replace with B') : t('B 일정 적용', 'Use B'));
      button('apply').setAttribute(
        'aria-label',
        replace
          ? t('기존 기온을 B로 교체하고 땀샘 보기', 'Replace room with B and open gland')
          : button('apply').title,
      );
      set(ui.abStart, format(anchor));
      const stage =
        st.minute <= exp.at
          ? t('노출 전', 'Before')
          : st.minute > exp.end
            ? t('노출 후', 'After')
            : t('노출 중', 'Exposed');
      const note =
        exp.apply === 'overlap'
          ? t('다른 기온 일정과 겹쳐 적용할 수 없습니다', 'Another room overlaps this window')
          : exp.apply === 'count'
            ? t('일정이 가득 찼습니다', 'The day is full')
            : exp.wind
              ? t('맞바람 구간은 해당 풍속 우선', 'Scheduled wind overrides room air')
              : gap
                ? t('발한 요구량 − 증발 한도', 'Sweat drive minus evaporation limit')
                : t(...labels[field]);
      set(ui.abNote, stage + ' · ' + note + ' · ' + t('모의 비교', 'Preview'));
      if (probe.blocked) {
        const names = probe.reasons
          .map((r, i) => (r ? (i ? 'B' : 'A') : ''))
          .filter(Boolean)
          .join(' · ');
        set(
          ui.alert,
          probe.blocked === 'start'
            ? t('1분 뒤부터 표시됩니다.', 'Shown after the first minute.')
            : names +
                ' · ' +
                (probe.blocked === 'vapor'
                  ? t(
                      '수증기압 차가 뒤집혀 계산을 멈췄습니다.',
                      'Vapor gradient reversed. Calculation stopped.',
                    )
                  : t('모형 범위를 벗어났습니다.', 'Outside the model range.')),
        );
      }
    }
    function info(probe, site) {
      return {
        field,
        editing,
        experiment: pair.experiment,
        largest: probe.largest,
        reasons: probe.reasons,
        details: probe.readings.map(({ point: p, step: s }) => ({
          demand: s?.demand[site],
          capacity: s?.capacity[site],
          effective: s?.effective[site],
          whole: s?.sweat,
          mean: p?.mean,
          central: p?.central,
          room: p?.room,
        })),
      };
    }
    return {
      open,
      reset,
      snapshot: () => ({ field, request, editing, anchor }),
      restore(state) {
        ({ field, request, editing, anchor } = state);
        if (editing)
          ui.abWarn.textContent = t(
            '비교는 일정에 저장되지 않습니다.',
            'Preview only. Your day stays unchanged.',
          );
      },
      compute,
      toggle,
      material,
      slider,
      command,
      describe,
      info,
      values: (i) => pair.branches.map((b) => P.values(b, i, field)),
      signature: () => version,
      editing: () => editing,
      period: () => pair.experiment,
      field: () => field,
      format: (x) => num(x, decimals(field), field === 'gap'),
      unit: () => scale(field).unit,
    };
  }
  S.HeatPairView = Object.freeze({ markup, create });
})(globalThis.HWMStudio);

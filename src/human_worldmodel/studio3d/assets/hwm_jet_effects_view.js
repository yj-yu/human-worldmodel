/* Expand the independent meal, water and threshold comparisons on
 * demand. At most one additional simulated day is built per frame. */
(function (S) {
  'use strict';
  const fields = {
    mgDl: ['농도', 'Concentration', 'mg/dL', 2],
    mg: ['포도당 총량', 'Glucose mass', 'mg', 2],
    ml: ['부피', 'Volume', 'mL', 1],
    glucose: ['혈당', 'Blood glucose', 'mg/dL', 1],
    marked: ['표식 포도당', 'Marked glucose', 'mg', 2],
    share: ['표식 비율', 'Marked share', '%', 1],
  };
  function markup({ t }, b) {
    const opt = S.JetMarkup.opt;
    const col = (key, unit) =>
      `<th id="jt-b-f-h-${key}" scope="col"><span></span> <small>${unit}</small></th>`;
    return `<section id="jt-b-factors" hidden>
      ${b('why', '<span id="jt-b-f-title"></span><span aria-hidden="true">⌄</span>', 'aria-expanded="false" aria-controls="jt-b-f-panel"')}
      <div id="jt-b-f-panel" hidden>
        <div class="jb-line">
          <select id="jt-b-f-metric" aria-label="${t('조건별 지표', 'Metric by change')}">${Object.entries(
            fields,
          )
            .map(([k, [ko, en]]) => opt(k, t(ko, en)))
            .join('')}</select>
          <span class="jb-spacer"></span>
          <span id="jt-b-f-time"></span>
          ${b('f-save', 'CSV', 'aria-label="' + t('모든 조건 차이 CSV', 'CSV of all changes') + '"')}
        </div>
        <p role="status" id="jt-b-f-status"></p>
        <div id="jt-b-f-result" hidden>
         <div id="jt-b-f-net"></div>
         <table id="jt-b-f-table">
          <caption>${t('각 조건이 차이에 기여한 양', 'Contribution of each change')}</caption>
          <thead><tr><th scope="col">${t('바꾼 값', 'Change')}</th>
            <th scope="col">${t('단독', 'Alone')}</th>
            <th scope="col">${t('마지막', 'Last')}</th>
            <th scope="col">${t('순서 평균', 'Average')}</th>
          </tr></thead><tbody></tbody>
         </table>
         <p id="jt-b-f-note"></p>
         <details id="jt-b-f-matrix">
          <summary id="jt-b-f-count"></summary>
          <table id="jt-b-f-cases">
           <caption>${t('같은 시각의 모든 조건 조합', 'All combinations at this time')}</caption>
           <thead><tr><th scope="col">${t('몸', 'Day')}</th>${col('grams', 'g')}${col('water', 'mL')}${col('threshold', 'mg/dL')}
            <th scope="col"><span id="jt-b-f-name"></span> <small id="jt-b-f-unit"></small></th></tr></thead><tbody></tbody>
          </table>
         </details>
         <p>${t('하루의 시각과 다른 행동은 고정합니다. 이 모형 안의 계산이며 개인의 실제 반응을 예측하지 않습니다.', 'The times and other actions stay fixed. These simulated changes cannot predict an individual response.')}</p>
        </div>
      </div>
    </section>`;
  }
  function create({ on, panel, t, get, put, save, pause, clock, refresh, stamp, number }) {
    const container = get('factors'),
      body = get('f-panel'),
      toggle = get('why');
    const metric = get('f-metric'),
      saveButton = get('f-save'),
      matrix = get('f-matrix');
    const table = get('f-table').tBodies[0],
      scenarios = get('f-cases').tBodies[0];
    let work,
      frame = 0,
      last = null;
    function stop() {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    function close() {
      stop();
      toggle.setAttribute('aria-expanded', 'false');
      body.hidden = true;
      matrix.open = false;
      last = null;
    }
    function update(lab, pair) {
      close();
      work = null;
      const keys = S.JetEffects.changed(pair);
      const n = keys.length;
      container.hidden = n < 2;
      if (container.hidden) return;
      work = S.JetEffects.create(lab, pair);
      container.dataset.state = 'idle';
      delete container.dataset.total;
      put('f-title', t(n + '개 조건 따로 보기', 'Separate ' + n + ' changes'));
      put('f-count', t((1 << n) + '가지 조합 대조', 'See all ' + (1 << n) + ' combinations'));
      const names = {
        grams: lab.settings.weighed ? t('식사량', 'Food') : t('탄수화물', 'Carbs'),
        water: t('추가 물', 'Water'),
        threshold: t('콩팥 역치', 'Threshold'),
      };
      for (const [key, name] of Object.entries(names)) {
        const th = get('f-h-' + key);
        th.hidden = !keys.includes(key);
        th.firstElementChild.textContent = name;
      }
      table.replaceChildren();
      for (const key of keys) {
        const tr = table.insertRow();
        tr.dataset.change = key;
        heading(tr, names[key]);
        for (let i = 0; i < 3; i++) tr.insertCell();
      }
      scenarios.replaceChildren();
      const all = (1 << n) - 1;
      for (let mask = 0; mask <= all; mask++) {
        const tr = scenarios.insertRow();
        const included = keys.filter((key, i) => mask & (1 << i));
        const arm = !mask ? 'A' : mask === all ? 'B' : String(mask);
        heading(tr, arm);
        for (const key of keys) {
          const edited = included.includes(key);
          const td = tr.insertCell();
          td.className = edited ? 'jbe-b' : 'jbe-a';
          td.textContent = String(+(edited ? pair.b : pair.a)[key].toFixed(3));
        }
        tr.insertCell();
      }
      get('f-result').hidden = true;
      saveButton.disabled = true;
      put('f-status', '');
    }
    function heading(row, title) {
      const th = document.createElement('th');
      th.scope = 'row';
      th.textContent = title;
      row.appendChild(th);
    }
    function calculate() {
      frame = 0;
      if (body.hidden || !panel.isConnected || panel.hidden) return;
      try {
        const ready = work.advance();
        const { done, count } = work.progress();
        if (!ready) {
          put('f-status', t('조합 계산 중 ', 'Simulating ') + done + ' / ' + count);
          frame = requestAnimationFrame(calculate);
          return;
        }
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        container.dataset.state = 'unavailable';
        put(
          'f-status',
          t(
            '허용 범위를 벗어난 조합이 있어 분리할 수 없습니다. A와 B의 결과는 그대로입니다.',
            'One combination exceeds the day limits. A and B are unchanged.',
          ),
        );
        return;
      }
      container.dataset.state = 'ready';
      get('f-result').hidden = false;
      put('f-status', '');
      draw();
      refresh();
    }
    function draft() {
      const busy = panel.dataset.draft !== 'false';
      toggle.disabled = busy;
      saveButton.disabled = busy || container.dataset.state !== 'ready';
    }
    function draw() {
      if (!work || body.hidden) return;
      const { t: time, after } = clock();
      put('f-time', stamp(time));
      if (container.dataset.state !== 'ready') return;
      saveButton.disabled = panel.dataset.draft !== 'false';
      const key = metric.value;
      if (last && last.time === time && last.after === after && last.key === key) return;
      last = { time, after, key };
      const { kind, table: data } = work.at(time, after);
      const { total, parts, values } = data[key];
      const [, , unit, decimals] = fields[key];
      const target = {
        cup: t('검체', 'Sample'),
        bladder: t('방광', 'Bladder'),
        residual: t('배뇨 후', 'Residual'),
      };
      const hasAll = parts.every((p) => p.share != null);
      const suffix = key === 'share' ? t('%p', 'pp') : unit;
      const status = key === 'glucose' ? t('혈액', 'Blood') : target[kind];
      put('f-net', status + ' · B − A  ' + number(total, decimals, true) + ' ' + suffix);
      container.dataset.total = total ?? '';
      container.dataset.metric = key;
      container.dataset.material = kind;
      put(
        'f-name',
        {
          mgDl: t('농도', 'Conc.'),
          mg: t('포도당', 'Glucose'),
          ml: t('부피', 'Volume'),
          glucose: t('혈당', 'Blood'),
          marked: t('표식량', 'Marked'),
          share: t('비율', 'Share'),
        }[key],
      );
      put('f-unit', unit);
      const limit = Math.max(1e-15, ...parts.map((p) => Math.abs(p.share ?? 0)));
      for (const [i, p] of parts.entries()) {
        const tr = table.rows[i];
        for (const [j, k] of ['alone', 'last', 'share'].entries()) {
          const v = p[k],
            cell = tr.cells[j + 1];
          cell.textContent = number(v, decimals, true);
          cell.dataset.amount = v ?? '';
          if (k === 'share') {
            cell.style.setProperty('--jbe-bar', (Math.abs(v ?? 0) / limit) * 100 + '%');
            cell.className = v > 0 ? 'jbe-b' : v < 0 ? 'jbe-a' : '';
          }
        }
      }
      for (let i = 0; i < values.length; i++) {
        const cell = scenarios.rows[i].cells[work.keys.length + 1];
        cell.textContent = number(values[i], decimals);
        cell.dataset.amount = values[i] ?? '';
      }
      put(
        'f-note',
        hasAll
          ? t(
              '단독은 A에서 이 값만 바꾼 차이, 마지막은 다른 값을 바꾼 뒤 남은 차이입니다. 모든 순서에서 구한 평균을 더하면 B − A가 됩니다.',
              'Alone changes one setting on A. Last changes it after all others. The averages across all orders sum to B − A.',
            )
          : t(
              '값을 정의할 수 없는 조합이 있습니다. 평균을 계산하지 않습니다.',
              'At least one combination is undefined. Averages are unavailable.',
            ),
      );
    }
    function command(k) {
      if (!work || !['why', 'f-save'].includes(k)) return false;
      if (k === 'why') {
        if (!body.hidden) close();
        else {
          pause();
          body.hidden = false;
          toggle.setAttribute('aria-expanded', 'true');
          if (container.dataset.state === 'ready') draw();
          else {
            container.dataset.state = 'pending';
            put('f-status', t('조합 계산 중…', 'Simulating combinations…'));
            frame = requestAnimationFrame(calculate);
          }
        }
      } else if (!body.hidden && container.dataset.state === 'ready' && panel.dataset.draft === 'false') {
        pause();
        const { t: time, after } = clock();
        try {
          save(...work.csv(time, after));
        } catch {
          put('f-status', t('저장할 수 없습니다.', 'Export failed.'));
        }
      }
      refresh();
      return true;
    }
    on(metric, 'change', draw);
    return { command, draw, close, update, draft };
  }
  S.JetEffectsView = Object.freeze({ markup, create });
})(globalThis.HWMStudio);

/* A pairing is local to this pinned sample. Changing it never edits the
 * underlying day, the other organs or the amounts on the journey chart. */
(function (S) {
  'use strict';
  const Grid = S.JetDwellGrid,
    Plot = S.JetDwellPlot;
  const modes = ['min', 'model', 'max'];
  function markup({ t }) {
    const b = (k, label, args = '') => S.JetMarkup.btn('d-' + k, label, args);
    const mixing = S.JetMixing.markup({ t });
    const title = t('혈중 체류', 'Pool delay'),
      names = [t('최소', 'Minimum'), t('혼합 모형', 'Model'), t('최대', 'Maximum')];
    const hint = t(
      '좌우로 유입, 위아래로 배출 구간을 고릅니다. Enter는 콩팥, Shift+Enter는 혈중 시각으로 이동합니다.',
      'Left/right to select entry, up/down to select renal loss. Enter opens the kidney view, Shift+Enter the blood view.',
    );
    return {
      button: b(
        'open',
        t('체류', 'Delay'),
        'hidden aria-expanded="false" aria-controls="jt-d-card" title="' + title + '"',
      ),
      card: `<section class="jt-block" id="jt-d-card" aria-label="${title}" hidden>
    <div class="jd-row"><strong>${title}</strong><small id="jt-d-target"></small><i></i>${mixing.button}${b('csv', 'CSV', 'title="' + t('이동 시간 분포 저장', 'Export delay distributions') + '"')}${b('close', '×', 'aria-label="' + t('체류 닫기', 'Close delay') + '"')}</div>
    <div class="jd-metrics">
     <div>${t('평균 칸 수', 'Mean steps')}<b id="jt-d-mean"></b></div>
     <div>${t('모형 중앙값', 'Model median')}<b id="jt-d-median"></b></div>
     <div>${t('가능한 중앙값', 'Median limits')}<b id="jt-d-limits"></b></div>
    </div>
    <div class="jd-row jd-scale"><label id="jt-d-label" for="jt-d-duration"></label><input type="range" id="jt-d-duration" min="1" step="1" value="15"></div>
    <div class="jd-choices">${modes.map((k, i) => b(k, names[i] + '<b id="jt-d-' + k + '-value"></b>', 'aria-pressed="false"')).join('')}</div>
    ${mixing.body}<div id="jt-d-pairing">
    <div class="jd-legend"><b>${t('혈중 유입 →', 'Entry →')}</b><span id="jt-d-now"></span><b>${t('콩팥 배출 ↓', 'Renal loss ↓')}</b></div>
    <div id="jt-d-matrix" tabindex="0" role="group" aria-label="${t('유입과 배출의 짝', 'Entry and renal loss pairs')}" aria-description="${hint}" title="${hint}">
      <canvas id="jt-d-heat" aria-hidden="true"></canvas>
      <canvas id="jt-d-pin" aria-hidden="true"></canvas>
    </div>
    <div class="jd-row jd-pair">${b('entry', '')}<span>→</span>${b('renal', '')}</div>
    <div class="jd-row jd-hit" aria-live="polite"><span id="jt-d-elapsed"></span>${b('center', t('절반 시점', '50% time'), 'title="' + t('이 유입 구간에서 절반이 빠져나간 시각 선택', 'Select the median exit for this entry bin') + '"')}<b id="jt-d-mass"></b></div>
    <p id="jt-d-help"></p>
    <details><summary>${t('1칸은 얼마나 긴가요?', 'How long is a step?')}</summary>
     <p id="jt-d-gap"></p>
     <p>${t('절반 시점은 지금 고른 유입 구간에 속하는 표식만 따집니다. 전체 표식 중 절반이 콩팥을 지나는 시각과 다를 수 있습니다.', '50% time uses only the chosen entry bin. Its median exit can differ from the median exit across all entry bins.')}</p>
     <p>${t('한 칸은 1분 단위 구간 번호의 차이입니다. 같은 분에 유입되고 배출되면 0칸입니다. 마지막 구간은 1분보다 짧을 수 있습니다.', 'One step is one index on a minute grid. Entry and loss within one bin count as zero steps. The last bin may be shorter.')}</p>
     <p>${t('위와 왼쪽의 곡선은 유입량과 배출량입니다. 금색은 3D에서 완료된 마지막 구간을 가리킵니다. 버튼의 시각은 선택한 구간의 끝입니다. 밝을수록 같은 그림 안에서 큰 양입니다. 점선을 경계로 민트색은 기준 이상, 주황색은 미만입니다.', 'The upper and left curves are entry and exit masses. Gold marks the last completed bin on the 3D clock. Both buttons show the end of a selected bin. Brighter cells contain more mass within a plot. Mint meets the threshold and orange falls below it.')}</p>
     <p>${t('최소와 최대는 두 분포와 시간 순서만 고정한 수학적 예입니다. 모형과 다른 연결도 허용합니다. 3D와 검체량은 바뀌지 않습니다.', 'The extremes preserve just the two histograms and chronology. They allow nonphysiological pairings. The 3D model and the collected mass stay fixed.')}</p>
    </details>
    </div></section>`,
    };
  }
  function create(ui, l, opts, visit) {
    const { el, on, pressed, set } = ui,
      { t } = l;
    const get = (k) => el('d-' + k),
      write = (k, v) => set('d-' + k, v);
    const mixing = S.JetMixing.create(ui, l, opts);
    const area = el('area'),
      page = el('meal-page'),
      matrix = get('matrix'),
      card = get('card'),
      drawer = page.querySelector('.jm-info');
    const stamp = (sec) => opts.time(sec).replace(/:00\.0$|\.0$/, '');
    const percent = (v) =>
      v > 0 && v < 0.0005 ? '<0.1%' : v > 0.9995 && v < 0.999999999 ? '>99.9%' : (100 * v).toFixed(1) + '%';
    let show = false,
      table,
      grid,
      sheet,
      hit,
      box,
      minute,
      mode = 'model',
      wanted = 15,
      bring = false;
    const jumpTo = (k) => {
      const i = k === 'entry' ? hit.i : hit.j;
      visit(k === 'entry' ? 2 : 3, i + 1);
      area.scrollTop = 0;
    };
    const describe = (k, i) => {
      const from = stamp(table.time(i)),
        to = stamp(table.time(i + 1));
      const title = k === 'entry' ? t('혈중', 'Blood') : t('콩팥', 'Kidney');
      write(k, title + ' ' + to);
      get(k).title = title + ' · ' + from + ' – ' + to;
      get(k).setAttribute('aria-label', get(k).title);
    };
    function highlight() {
      if (!hit) return;
      for (const [key, index] of [
        ['entry', hit.i],
        ['renal', hit.j],
      ]) {
        const b = get(key);
        if (minute === index + 1) b.setAttribute('aria-current', 'time');
        else b.removeAttribute('aria-current');
      }
      if (box) Plot.hover(get('pin'), box, hit, minute);
    }
    function identify(value) {
      hit = value;
      if (!hit) return;
      describe('entry', hit.i);
      describe('renal', hit.j);
      const delta = hit.j - hit.i;
      write(
        'elapsed',
        t('선택 · ' + delta + '칸', 'Selected · ' + delta + (delta === 1 ? ' step' : ' steps')),
      );
      const unit = hit.v >= 1e-3 ? 0 : hit.v >= 1e-6 ? 1 : hit.v >= 1e-9 ? 2 : 3;
      const caption = (hit.v * 1000 ** unit).toPrecision(4) + ' ' + ['mg', 'µg', 'ng', 'pg'][unit];
      write('mass', caption);
      get('mass').title = hit.v.toPrecision(8) + ' mg';
      Object.assign(card.dataset, { entry: hit.i, renal: hit.j, cell: hit.v });
      let sum = 0;
      for (let j = hit.i; j <= hit.j; j++) sum += sheet.at(hit.i, j);
      const f = Math.min(1, sum / grid.entry[hit.i]);
      card.dataset.cumulative = f;
      write(
        'help',
        mode === 'model'
          ? t(
              '선택한 유입분의 ' + percent(f) + '가 이때까지 배출됩니다. 위 시각을 눌러 몸으로 이동하세요.',
              'By this time ' +
                percent(f) +
                ' of this entry bin has left. Select either time to see the body.',
            )
          : t(
              '시간 순서만 지킨 가상 연결입니다. 실제 몸의 변화나 임상 범위를 뜻하지 않습니다.',
              'Illustrative pairing with ordered times. The range has no clinical interpretation.',
            ),
      );
      highlight();
    }
    function compare(turn) {
      get('pairing').hidden = turn;
      get('band').hidden = !turn;
      get('compare').setAttribute('aria-expanded', turn);
      write('compare', turn ? t('짝 보기', 'Pairs') : t('가정 비교', 'Compare'));
      box = null;
      if (turn && sheet) mixing.update(grid, sheet, get('label').textContent, table.time(grid.n));
      else mixing.clear();
      draw();
    }
    function draw() {
      if (!show || !grid || !sheet || get('pairing').hidden) return;
      if (!box || box.w !== matrix.clientWidth || box.h !== matrix.clientHeight) {
        box = Plot.plot(get('heat'), grid, sheet, (i) => stamp(table.time(i)));
        if (box) Plot.hover(get('pin'), box, hit, minute);
      }
    }
    function update() {
      const d = Math.min(grid.n, wanted),
        old = hit;
      sheet = grid.sheet(d, mode);
      box = null;
      const { stats } = grid;
      const shares = [sheet.tail.low, sheet.tail.actual, sheet.tail.high];
      const range = get('duration');
      range.max = grid.n;
      range.value = d;
      const label = t(d + '칸 이상', '≥ ' + d + (d === 1 ? ' step' : ' steps'));
      range.setAttribute('aria-valuetext', label);
      write('label', label);
      if (!get('band').hidden) mixing.update(grid, sheet, label, table.time(grid.n));
      for (const [i, k] of modes.entries()) {
        pressed('d-' + k, k === mode);
        write(k + '-value', percent(shares[i]));
        get(k).dataset.share = shares[i];
      }
      write('mean', stats.mean.toFixed(1));
      write('median', stats.median);
      write('limits', stats.low + ' – ' + stats.high);
      write('target', stamp(table.time(grid.n)));
      write(
        'gap',
        t(
          '두 중앙값의 차이는 ' +
            stats.gap +
            '칸, 모형에서 짝지은 시간의 중앙값은 ' +
            stats.median +
            '칸입니다.',
          'The gap between the medians is ' +
            stats.gap +
            '. The median paired delay in the model is ' +
            stats.median +
            '.',
        ),
      );
      Object.assign(card.dataset, {
        mode,
        threshold: d,
        mg: grid.mg,
        mean: stats.mean,
        median: stats.median,
        low: stats.low,
        high: stats.high,
      });
      identify(
        old && sheet.at(old.i, old.j) > 0
          ? sheet.near(old.i, old.j)
          : sheet.representative(old ? old.i : (minute ?? 0) - 1),
      );
      draw();
    }
    function open(turn, scroll = true) {
      show = turn;
      card.hidden = !turn;
      get('open').setAttribute('aria-expanded', turn);
      pressed('d-open', turn);
      if (!turn) {
        mixing.clear();
        bring = false;
        grid = sheet = hit = box = null;
        if (scroll) area.scrollTop = 0;
        return;
      }
      mode = 'model';
      compare(false);
      bring = scroll;
      drawer.scrollTop = 0;
      opts.refresh();
    }
    function render(tab, at) {
      get('open').hidden = !tab;
      if (table !== tab) {
        table = tab;
        grid = hit = box = sheet = null;
      }
      if (!tab && show) open(false, false);
      if (!show) return;
      const next = at > table.time(table.n) ? null : tab.at(at);
      const changed = minute !== next;
      minute = next;
      if (changed || !grid)
        write(
          'now',
          '3D ' + (minute == null ? '> ' + stamp(table.time(table.n)) : stamp(table.time(minute))),
        );
      if (changed && grid) highlight();
      if (!grid) {
        grid = Grid.create(table.clock);
        update();
      }
      draw();
      if (bring && matrix.clientWidth > 0) {
        bring = false;
        const y = card.getBoundingClientRect().top - area.getBoundingClientRect().top;
        if (y >= area.clientHeight * 0.67) area.scrollTop += y - 6;
        else area.scrollTop = 0;
      }
    }
    function command(k) {
      if (!k.startsWith('d-')) return false;
      const key = k.slice(2);
      if (key === 'open' && table) open(!show);
      else if (key === 'close') {
        open(false);
        get('open').focus({ preventScroll: true });
      } else if (show && grid) {
        if (key === 'compare') compare(get('band').hidden);
        else if (key === 'tighten') mixing.calculate();
        else if (key === 'witness') mixing.download();
        else if (key === 'minutes' || key === 'steps') mixing.clock(key === 'minutes');
        else if (key === 'save-band')
          opts.save(
            new Blob([S.JetMixing.csv(grid, table.time(grid.n))], { type: 'text/csv;charset=utf-8' }),
            'meal-mixing.csv',
          );
        else if (modes.includes(key)) {
          if (get('pairing').hidden) compare(false);
          mode = key;
          update();
        } else if (key === 'entry' || key === 'renal') jumpTo(key);
        else if (key === 'center') identify(sheet.representative(hit.i));
        else if (key === 'csv')
          opts.save(
            new Blob([Grid.csv(grid, table, sheet.d)], { type: 'text/csv;charset=utf-8' }),
            'meal-residence.csv',
          );
      }
      return true;
    }
    const pick = (e) => {
      if (!box || !sheet) return;
      const { left, top } = matrix.getBoundingClientRect();
      identify(sheet.near(...box.point(e.clientX - left, e.clientY - top)));
    };
    on(matrix, 'pointerdown', (e) => {
      if (e.button !== 0) return;
      matrix.setPointerCapture(e.pointerId);
      matrix.focus({ preventScroll: true });
      pick(e);
    });
    on(matrix, 'pointermove', (e) => {
      if (matrix.hasPointerCapture(e.pointerId)) pick(e);
    });
    on(matrix, 'pointerup', (e) => {
      if (matrix.hasPointerCapture(e.pointerId)) pick(e);
    });
    on(get('duration'), 'input', (e) => {
      if (!grid || !show) return;
      wanted = Number(e.target.value);
      update();
    });
    on(matrix, 'keydown', (e) => {
      if (!sheet || !show) return;
      if (e.key.startsWith('Arrow')) {
        const axis = ['ArrowUp', 'ArrowDown'].includes(e.key) ? 'j' : 'i';
        const sign = ['ArrowUp', 'ArrowLeft'].includes(e.key) ? -1 : 1;
        identify(sheet.step(hit, axis, (e.shiftKey ? 10 : 1) * sign));
      } else if (e.key === 'Home') identify(sheet.peak());
      else if (e.key === 'Enter') jumpTo(e.shiftKey ? 'entry' : 'renal');
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    return { render, open, command };
  }
  S.JetDwellView = Object.freeze({ markup, create });
})(globalThis.HWMStudio);

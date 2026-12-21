/* Two visits, held apart from the body's action clock and the evidence
 * panel. No measurements are persisted when the dialog is closed. */
(function (S) {
  'use strict';
  const P = S.Prior,
    I = S.PriorInput,
    V = S.PriorView,
    C = S.PriorChart;
  const { units, fmt, sign } = V;
  const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
  function create(dialog, l, params = {}, save) {
    const { t } = l,
      root = dialog.querySelector('#vm-root');
    const $ = (id) => root.querySelector('#vm-' + id),
      control = (k) => root.querySelector('[data-vm="' + k + '"]');
    const write = (id, value) => {
      $(id).textContent = value;
    };
    const events = new AbortController();
    const on = (node, k, fn, options = {}) => node.addEventListener(k, fn, { ...options, signal: events.signal });
    const choose = (key, value) =>
      $(key)
        .querySelectorAll('[data-vm]')
        .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.vm === key + value)));
    const names = V.names(t),
      data = Array.from(root.querySelectorAll('[data-assay]'));
    const editInfo = (key) => {
      const [visit, i, j] = key.split('-');
      return { visit, i: +i, j: +j };
    };
    const activeSource = (d, v, k, j) => v === 'iv' || d.mask[k][j];
    let state = I.defaults(),
      result,
      tab = 0,
      channel = 0,
      point = 6,
      ivChannel = 1,
      view = null,
      oldChart = null;
    let drag = null,
      player = 0,
      serial = 0,
      frame = 0,
      disposed = false;
    function message(text = '', bad = false) {
      write('message', text);
      $('message').hidden = !text;
      $('message').classList.toggle('vm-bad', bad);
    }
    function requestPlot() {
      if (!frame && !disposed)
        frame = requestAnimationFrame(() => {
          frame = 0;
          if (tab === 0 && result) C.plot($('curves'), result, channel, $('band').checked, t);
          if (tab === 1) oldChart = C.history($('history'), state.iv, ivChannel, point, drag?.domain);
        });
    }
    function sync(skip) {
      for (const field of data) {
        const key = field.dataset.assay,
          { visit: v, i, j } = editInfo(key);
        const use = activeSource(state, v, i, j);
        const check = root.querySelector('[data-enable="' + key + '"]');
        if (check) check.checked = use;
        if (field !== skip) field.value = use ? state[v][i][j] : '';
        field.required = use;
        field.placeholder = use ? '' : '—';
        field.classList.toggle('vm-custom', use && state.custom[v][i][j]);
      }
      $('clock').value = String(state.cut);
      for (let j = 0; j < 2; j++) $('use' + j).checked = state.mask[1][j];
    }
    function cursor() {
      const key = 'iv-' + point;
      for (const tr of root.querySelectorAll('[data-entry^="iv-"]'))
        tr.classList.toggle('vm-current', tr.dataset.entry === key);
      write(
        'cursor',
        P.ivTimes[point] +
          t('분', ' min') +
          ' · ' +
          names[ivChannel] +
          ' ' +
          fmt(state.iv[point][ivChannel]) +
          ' ' +
          units[ivChannel],
      );
      choose('assay', ivChannel);
      requestPlot();
    }
    function provenance() {
      const placeholders = state.custom.iv.flat().filter((x) => !x).length;
      const base = state.custom.oral[0].filter((x) => !x).length;
      const entered = state.custom.oral.some((r, i) => r.some((flag, j) => flag && state.mask[i][j]));
      if (state.source === 'median' && placeholders === 36 && !entered) {
        write('status', t('가상 검사 · 각 시점의 중앙값', 'Example · Medians at each draw'));
        return;
      }
      const type = state.source === 'csv' ? 'CSV' : t('가상 입력', 'Hypothetical');
      write(
        'status',
        type +
          (placeholders + base
            ? ' · ' +
              t('중앙값 ', 'Medians ') +
              t('정맥 ', 'IV ') +
              placeholders +
              '/36 · ' +
              t('오늘 공복 ', 'oral fasting ') +
              base +
              '/2'
            : ''),
      );
    }
    function explain() {
      const { a } = result;
      const list = [
        t('공복 혈당', 'Fasting glucose'),
        t('공복 인슐린', 'Fasting insulin'),
        t('IV 공복 혈당', 'IV fasting glucose'),
        t('IV 공복 인슐린', 'IV fasting insulin'),
        ...['2–10', '10–30'].flatMap((k) => names.map((v) => 'IV ' + k + t('분 ', ' min ') + v)),
        ...[30, 60, 90].flatMap((k) => names.map((v) => k + t('분 ', ' min ') + v)),
      ];
      if (a.method === 'average') {
        list[4] = 'IV 2–30 ' + names[0];
        list[5] = 'IV 2–30 ' + names[1];
      }
      const header = [
        t('추가한 정보', 'Added information'),
        t('예측 변화', 'Change'),
        t('120분 혈당', '120 min glucose'),
      ];
      let value = a.fasting;
      const details = a.trace
        .map((r) => {
          value += r.change;
          return `<tr><th scope="row">${list[r.index]}</th><td>${sign(r.change)}</td><td>${fmt(value)}</td></tr>`;
        })
        .join('');
      $('trace').innerHTML =
        `<table><thead><tr>${header.map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody><tr><th scope="row">${t('오늘 공복만', 'Today’s baseline')}</th><td>—</td><td>${fmt(a.fasting)}</td></tr>${details}</tbody></table>`;
    }
    function prediction() {
      const { a, b, cut, oral } = result;
      const x = a.path[4][channel],
        y = b.path[4][channel];
      const known = oral.flat().filter((v) => v !== null).length;
      const key = V.when(t, cut);
      write('now', key + t('까지 · 120분 ', ' → 120 min ') + names[channel] + ' · A');
      write('primary', fmt(x));
      write('unit', units[channel]);
      write('a', 'A ' + fmt(x));
      write('b', 'B ' + fmt(y));
      write('change', 'A−B ' + sign(x - y));
      write('progress', key + ' · ' + known + t('개 측정', ' values'));
      const noIV = b.method === 'oral';
      write(
        'interpret',
        noIV
          ? t('A는 두 방문을, B는 오늘 관측만 봅니다.', 'A sees both visits. B sees only today’s readings.')
          : t(
              'A와 B 모두 두 방문의 공복과 오늘 관측을 봅니다. A만 이전 반응을 더합니다.',
              'Both see both fasting pairs and today’s readings. Only A sees the prior response.',
            ),
      );
      const danger = [a, b].some(
        (curve) =>
          curve.path.slice(cut + 1).some((row) => !row.every((v, j) => P.valid(v, j))) ||
          curve.trace.some((v) => Math.abs(v.standardized) > 3),
      );
      $('credit').classList.toggle('vm-bad', danger);
      write(
        'credit',
        danger
          ? t(
              '일부 입력이나 예측이 이 자료에서 매우 이례적입니다. 범위 밖으로 예측한 값에 유의하세요.',
              'Some observations or estimates are extreme for this fit. Beware extrapolation.',
            )
          : t(
              '3D 표식은 이동 방향만 보여 줍니다. 그래프의 가로축은 경구 검사 후 경과 시간(분)입니다.',
              'Routes indicate direction only. The horizontal axis shows minutes since the oral load.',
            ),
      );
      write('preview', t('120분 예측', '120 min') + ' · A ' + fmt(x) + ' · B ' + fmt(y) + ' ' + units[channel]);
      const errors = names.flatMap((name, j) =>
        !state.mask[4][j] ? [] : [name + ' ' + sign(a.path[4][j] - state.oral[4][j]) + ' ' + units[j]],
      );
      write(
        'outcome',
        errors.length
          ? t('120분 A 예측 − 입력값 · ', '120 min A minus input · ') + errors.join(' / ')
          : t('120분 비교값 없음', 'No 120 min values to score'),
      );
      choose('cut', cut);
      choose('signal', channel);
      control('save').disabled = false;
      if ($('explain').open) explain();
      requestPlot();
    }
    function recalc() {
      result = P.issue(state, state.cut, state.mask, $('model').value, $('control').value);
      const [, , g, i, h, j] = P.ivState(state.iv);
      write(
        'phases',
        t('공복에서 평균 변화 · 혈당 / 로그 인슐린', 'Mean change · glucose / log insulin') +
          '　2–10 ' +
          fmt(g) +
          ' / ' +
          fmt(i) +
          '　10–30 ' +
          fmt(h) +
          ' / ' +
          fmt(j),
      );
      provenance();
      prediction();
    }

    function stop() {
      if (player) clearInterval(player);
      player = 0;
      const b = control('play');
      b.innerHTML = S.WorldView.icon('play', 16);
      b.title = t('순서대로 갱신', 'Replay updates');
      b.setAttribute('aria-label', b.title);
    }
    function advance(k) {
      state.cut = k;
      $('clock').value = String(k);
      recalc();
    }
    function play() {
      if (player) {
        stop();
        return;
      }
      if (state.cut === 3) advance(0);
      const b = control('play');
      b.innerHTML = S.WorldView.icon('pause', 16);
      b.title = t('일시 정지', 'Pause');
      b.setAttribute('aria-label', b.title);
      player = setInterval(() => {
        advance(state.cut + 1);
        if (state.cut === 3) stop();
      }, 1600);
    }
    function pick(part) {
      write(
        'picked',
        part ? ((l.ko && part.ko) || part.name) + ' · ' + part.key : t('드래그로 회전', 'Drag to rotate'),
      );
    }
    function changeTab(k) {
      stop();
      tab = k;
      choose('tab', tab);
      root.dataset.tab = String(tab);
      control('save').title =
        tab === 3 ? t('실측 평가 CSV 저장', 'Download study CSV') : t('현재 예측 저장', 'Save forecast');
      control('save').setAttribute('aria-label', control('save').title);
      if (tab >= 2) message();
      for (const [name, show] of Object.entries({
        command: tab <= 1,
        grid: tab === 0 || tab === 2,
        forecast: tab === 0,
        compare: tab === 0,
        routes: tab === 2,
        edit: tab === 1,
        evidence: tab === 3,
      })) {
        $(name).hidden = !show;
      }
      control('pop').title = tab === 2 ? t('예측으로', 'Forecast') : t('두 경로 확대', 'Enlarge routes');
      control('pop').setAttribute('aria-label', control('pop').title);
      if (!view && !$('grid').hidden) {
        view = S.PriorStage.create(root, on, pick);
        pick(null);
      }
      view?.refresh();
      requestPlot();
      dialog.querySelector('.w-dialog-body').scrollTop = 0;
      if (tab === 1) cursor();
    }
    function replace(next) {
      serial++;
      state = next;
      stop();
      message();
      point = 6;
      ivChannel = 1;
      sync();
      cursor();
      recalc();
    }
    function apply(value) {
      const text = value.trim();
      const req = I.request(text);
      if (req?.evidence || req?.routes) {
        changeTab(req.evidence ? 3 : 2);
        return;
      }
      const next = I.parse(req ? req.input : text);
      if (next.error) {
        const errors = {
          ivClock: t('정맥 검사표의 분 단위를 확인하세요.', 'Check the listed IV minutes.'),
          duplicate: t('같은 시각의 같은 항목은 한 번만 적으세요.', 'Only one reading per channel at a time.'),
          dose: t('경구 포도당 75 g 검사에만 적용합니다.', 'Only a 75 g oral test is supported.'),
          range: t('수치와 단위를 확인하세요.', 'Check values and units.'),
        };
        message(
          t('적용하지 않았습니다. ', 'Not applied. ') +
            (errors[next.error] ||
              t(
                '정맥 5분 인슐린 27 경구 공복 혈당 98 인슐린 11처럼 입력하세요.',
                'Try IV 5 min insulin 27 oral fasting glucose 98 insulin 11.',
              )),
          true,
        );
        return;
      }
      replace(next);
      changeTab(0);
      message(
        t(
          '새 기록으로 교체했습니다. 빠진 정맥·공복 값은 시점별 중앙값이며, 적지 않은 경구 부하 후 값은 제외했습니다.',
          'Replaced both records. Missing IV and fasting cells use medians. Unlisted post-load assays are hidden.',
        ),
      );
    }
    function download(text, name) {
      save(new Blob([text], { type: 'text/csv;charset=utf-8' }), name);
    }
    async function open(file) {
      const key = ++serial;
      try {
        const r = I.readCSV(file.size > 16384 ? '' : await file.text());
        if (key !== serial || disposed) return;
        if (r.error) throw new Error('CSV');
        replace(r);
        $('line').value = '';
        message(t('이 탭에서만 파일을 열었습니다.', 'Loaded into this tab only.'));
      } catch {
        if (key !== serial || disposed) return;
        message(
          t(
            '파일을 열 수 없습니다. 16 KiB 이내의 예시 형식과 분 단위, 수치를 확인하세요. 입력은 유지됩니다.',
            'CSV rejected. Check the 16 KiB limit, example layout, minutes and levels. Inputs unchanged.',
          ),
          true,
        );
      }
    }

    function manual(v, k, j, x, skip) {
      stop();
      serial++;
      state[v][k][j] = x;
      state.custom[v][k][j] = true;
      message();
      if (v === 'oral') state.mask[k][j] = true;
      else {
        point = k;
        ivChannel = j;
      }
      sync(skip);
      cursor();
      recalc();
    }
    function input(node) {
      const { visit: v, i, j } = editInfo(node.dataset.assay);
      if (v === 'oral' && i > 0 && !node.value && !node.validity.badInput) {
        state.mask[i][j] = false;
        node.removeAttribute('aria-invalid');
        serial++;
        sync(node);
        recalc();
        return;
      }
      if (!P.valid(node.valueAsNumber, j)) {
        node.setAttribute('aria-invalid', 'true');
        write('preview', names[j] + ' · ' + P.limits[j].join('–') + ' ' + units[j]);
        control('save').disabled = true;
        return;
      }
      node.removeAttribute('aria-invalid');
      manual(v, i, j, node.valueAsNumber, node);
    }
    function recover(node) {
      if (node.getAttribute('aria-invalid') !== 'true') return;
      node.removeAttribute('aria-invalid');
      sync();
      recalc();
      message(t('범위 밖의 수치는 적용하지 않았습니다.', 'Out-of-range entry reverted.'), true);
    }
    for (const n of data) {
      on(n, 'input', () => input(n));
      on(n, 'blur', () => recover(n));
      on(n, 'focus', () => {
        const key = editInfo(n.dataset.assay);
        if (key.visit === 'iv') {
          point = key.i;
          ivChannel = key.j;
          cursor();
        }
      });
    }
    function disclose(node, i, j, jump = false) {
      if (node.checked && state.source !== 'median' && !state.custom.oral[i][j]) {
        node.checked = false;
        const text = t('이 시점의 값이 없습니다. 먼저 직접 입력하세요.', 'No value was provided. Enter it first.');
        if (tab !== 1) changeTab(1);
        message(text, true);
        const field = $('oral-' + i + '-' + j);
        field.focus();
        return;
      }
      state.mask[i][j] = node.checked;
      if (jump) state.cut = Math.max(i, state.cut);
      serial++;
      sync();
      recalc();
    }
    function click(e) {
      const key = e.target.closest('[data-vm]')?.dataset.vm;
      if (!key) return;
      if (key === 'play') {
        play();
        return;
      }
      stop();
      if (/^tab\d$/u.test(key)) {
        changeTab(+key.at(-1));
        return;
      }
      if (/^cut\d$/u.test(key)) {
        advance(+key.at(-1));
        return;
      }
      if (/^signal[01]$/u.test(key)) {
        channel = +key.at(-1);
        prediction();
        return;
      }
      if (/^assay[01]$/u.test(key)) {
        ivChannel = +key.at(-1);
        cursor();
        return;
      }
      if (key.startsWith('select')) {
        point = Number(key.slice(6));
        cursor();
        $('old').focus({ preventScroll: true });
        return;
      }
      if (key === 'reset') {
        $('line').value = '';
        $('model').value = 'prior';
        $('control').value = 'fasting';
        $('band').checked = false;
        channel = 0;
        view?.action('view0');
        view?.action('home');
        replace(I.defaults());
        changeTab(0);
      } else if (key === 'apply') apply($('line').value);
      else if (key === 'open') $('file').click();
      else if (key === 'sample') download(I.inputCSV(I.defaults()), 'visit-example.csv');
      else if (key === 'data') download(I.inputCSV(state), 'visit-inputs.csv');
      else if (key === 'save' && tab === 3) download(I.evidenceCSV(), 'visit-study.csv');
      else if (key === 'save') download(I.outputCSV(result), 'visit-forecast.csv');
      else if (key === 'return') changeTab(0);
      else if (key === 'report') changeTab(3);
      else if (key === 'pop') changeTab(tab === 2 ? 0 : 2);
      else if (key === 'edit-iv' || key === 'edit-oral') {
        changeTab(1);
        const iv = key === 'edit-iv',
          field = iv ? $('old') : $('oral-' + state.cut + '-' + channel);
        field.focus({ preventScroll: true });
        field.scrollIntoView({ block: 'nearest' });
      } else if (key === 'uncheck') {
        for (let k = 1; k <= 4; k++) state.mask[k] = [false, false];
        serial++;
        state.cut = 0;
        sync();
        recalc();
      } else view?.action(key);
    }
    on(root, 'click', click);
    on(root, 'change', (e) => {
      const n = e.target;
      stop();
      if (n === $('file')) {
        const file = n.files[0];
        n.value = '';
        if (file) open(file);
      } else if (n.dataset.enable) {
        const { i, j } = editInfo(n.dataset.enable);
        disclose(n, i, j);
      } else if (n === $('clock')) advance(+n.value);
      else if (n === $('band')) requestPlot();
      else if (n === $('model') || n === $('control')) recalc();
      else if (n === $('use0') || n === $('use1')) {
        disclose(n, 1, n === $('use1') ? 1 : 0, true);
      }
    });
    on($('line'), 'keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      stop();
      apply(e.currentTarget.value);
    });
    on($('explain'), 'toggle', () => {
      if ($('explain').open) explain();
    });
    const zone = $('old');
    function pickDraw(e) {
      if (!oldChart || drag || e.button !== 0 || !e.isPrimary) return;
      const { left, top } = $('history').getBoundingClientRect();
      let nearby = Infinity;
      oldChart.pts.forEach(([x, y], k) => {
        const d = Math.hypot(x + left - e.clientX, y + top - e.clientY);
        if (d < nearby) {
          point = k;
          nearby = d;
        }
      });
      if (nearby < 28) {
        drag = { id: e.pointerId, domain: oldChart.domain, top };
        zone.setPointerCapture(e.pointerId);
      }
      cursor();
    }
    function changeDraw(value) {
      const v = Math.round(10 * clamp(value, ...P.limits[ivChannel])) / 10;
      manual('iv', point, ivChannel, v);
    }
    on(zone, 'pointerdown', pickDraw);
    on(zone, 'pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const py = clamp(e.clientY - drag.top, oldChart.top, oldChart.bottom);
      changeDraw(oldChart.value(py));
    });
    on(zone, 'lostpointercapture', (e) => {
      if (drag?.id === e.pointerId) {
        drag = null;
        cursor();
      }
    });
    on(zone, 'keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        point = clamp(point + (e.key === 'ArrowLeft' ? -1 : 1), 0, 17);
        cursor();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        changeDraw(state.iv[point][ivChannel] + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 5 : 1));
      } else return;
      e.preventDefault();
      e.stopPropagation();
    });
    const observer = new ResizeObserver(requestPlot);
    observer.observe($('chart'));
    observer.observe(zone);
    replace(state);
    changeTab(params.evidence ? 3 : params.routes ? 2 : 0);
    if (params.input) {
      $('line').value = params.input;
      apply(params.input);
    }
    return {
      dispose() {
        disposed = true;
        serial++;
        stop();
        events.abort();
        observer.disconnect();
        cancelAnimationFrame(frame);
        view?.dispose();
      },
    };
  }
  S.PriorLab = Object.freeze({ create });
})(globalThis.HWMStudio);

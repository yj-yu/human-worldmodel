/* Local-only earlier-day training and replay. Every change of meal,
 * source or study invalidates pending reads and releases private values. */
(function (S) {
  'use strict';
  const A = S.CgmResolutionData,
    M = S.CgmResolutionModel,
    V = S.CgmResolutionView,
    Plot = S.CgmResolutionPlot;
  const { fmt, signed } = V,
    { icon } = S.WorldView;
  function create(root, t, on, save, csv, seek, play, inspect) {
    const q = (k) => root.querySelector('#h5-' + k);
    const all = (s) => Array.from(root.querySelectorAll(s));
    const set = (k, txt) => (q(k).textContent = txt);
    const click = (k, fn) => on(q(k), 'click', fn);
    const name = V.labels(t),
      min = t('분', ' min');
    const compare = () => q('compare').value;
    const pause = () => play(false);
    const meters = ['time', 'fine'].map(q);
    const strips = [q('macro'), q('micro')];
    const fields = Array.from({ length: 7 }, (_, i) => q('n' + i));
    const edits = new Map();
    let lap = null,
      age = 0,
      micro = false,
      usingFile = false,
      record = null,
      profile = null,
      panel = null;
    let version = 0,
      site = 'stanford',
      draft = '';
    const origin = (from) => {
      if (usingFile) return record?.example ? 'example' : 'file';
      const adjusted = Array.from(edits.keys()).some((t) =>
        from === undefined ? t <= age : t >= from - 30 && t <= from,
      );
      return adjusted || q('variation').value !== '100' ? 'edited' : 'sim';
    };
    function alert(k, txt = '') {
      set(k, txt);
      q(k).hidden = !txt;
    }
    function clear() {
      version++;
      edits.clear();
      q('file').value = '';
      q('variation').value = '100';
      for (const field of fields) {
        field.value = '';
        field.disabled = true;
      }
      alert('error');
      alert('alert');
      draft = '';
      profile = record = panel = null;
      set(
        'state',
        t(
          '창 안에서만 읽습니다. 파일은 전송하거나 저장하지 않습니다.',
          'Read only in this panel. No upload or storage.',
        ),
      );
    }
    function close() {
      clear();
      usingFile = false;
      q('panel').hidden = true;
      root.classList.remove('h5-active');
      lap = null;
      for (const strip of strips) {
        strip.hidden = true;
        strip.querySelector('svg').replaceChildren();
        for (const el of strip.querySelectorAll('b,small')) el.textContent = '';
      }
      for (const k of [
        'origin',
        'plot',
        'rows',
        'terms',
        'fit-note',
        'count',
        'score',
        'note',
        'error-row',
        'now',
        'new',
        'old',
      ])
        set(k, '');
      for (const el of q('panel').querySelectorAll('details')) el.open = false;
      q('csv').disabled = true;
      q('band').checked = false;
      q('compare').value = 'previous';
    }
    function renderStrip(strip) {
      const current = panel?.current,
        prev = panel?.inputs.at(-1);
      const label = current ? '+' + current.from : prev ? '+' + prev.at : '';
      const now = current ? current.origin : prev?.value;
      const tag = usingFile ? (record?.example ? t('예시', 'Demo') : 'CSV') : t('모의', 'Sim');
      strip.querySelector('.h5-curr small').textContent = tag + ' ' + label;
      strip.querySelector('.h5-curr b').textContent = fmt(now);
      strip.querySelector('.h5-ahead small').textContent =
        t('예측 ', 'Est. ') + (current ? '+' + current.at : '+15');
      strip.querySelector('.h5-ahead b').textContent = fmt(current?.values.local.center);
      strip.querySelector('svg').innerHTML = panel ? Plot.spark(panel) : '';
      strip.querySelector('[data-h5-detail]').title = t('연속혈당센서 · mg/dL', 'CGM · mg/dL');
    }
    function predictions() {
      const current = panel?.current,
        ref = compare();
      const now = panel?.inputs.at(-1);
      const through = current?.from ?? now?.at;
      const future = current ? ' +' + current.at : '';
      set('now-title', 'CGM' + (through ? ' +' + through : ''));
      set('new-title', name.local + future);
      set('old-title', (ref === 'aligned' ? t('계수 3개', '3 terms') : name[ref]) + future);
      set('now', fmt(current ? current.origin : now?.value));
      set('new', fmt(current?.values.local.center));
      set('old', fmt(current?.values[ref]?.center));
      q('plot').innerHTML = panel ? Plot.plot(panel, ref, q('band').checked) : '';
      q('csv').disabled = !panel?.rows.length;
      const target = age < 60 ? 60 : (current?.at ?? Math.min(120, age + 5));
      q('check').disabled = target <= age;
      q('check').textContent =
        age < 60 ? t('첫 예측', 'First forecast') : t('확인 ', 'Check ') + '+' + target + min;
      q('check').dataset.at = String(target);
      q('step').disabled = age >= 120;
      q('back').disabled = age === 0;
      let note;
      if (!panel)
        note = usingFile
          ? t('CSV를 열거나 예시를 선택하세요.', 'Open a CSV or try the sample.')
          : t('모의값이 입력 범위를 벗어났습니다.', 'Simulation outside the input range.');
      else if (age < 60)
        note = t(
          '식후 30분부터 5분마다 관측합니다. 첫 예측은 +60분입니다.',
          'Readings start at +30. The first forecast is at +60.',
        );
      else if (!current)
        note = t(
          '최근 7칸 중 빈칸이 있어 이 시점은 건너뜁니다.',
          'Skipped because one or more of the last seven bins are empty.',
        );
      else {
        const { center, half } = current.values.local;
        const interval = q('band').checked
          ? t(' · 90% 목표 구간 ', ' · 90% target ') + fmt(center - half) + '–' + fmt(center + half)
          : '';
        note =
          '+' +
          current.from +
          ' → +' +
          current.at +
          min +
          ' · ' +
          signed(current.values.local.change) +
          ' mg/dL' +
          interval;
        if (center < 20 || center > 600) note += t(' · 입력 범위 밖', ' · Outside input range');
      }
      set('note', note);
      const chosen = panel?.scored ?? [];
      const mean = (key) =>
        chosen.length
          ? chosen.reduce((s, r) => s + Math.abs(r.values[key].center - r.observed), 0) / chosen.length
          : null;
      const latest = chosen.at(-1);
      const sample = usingFile && !record?.example ? t('파일', 'File') : t('모의', 'Example');
      set(
        'score',
        latest
          ? sample +
              ' · +' +
              latest.at +
              min +
              t(' 확인 ', ' observed ') +
              fmt(latest.observed) +
              t(' · 15분 전 예측 ', ' · Forecast 15 min ago ') +
              fmt(latest.values.local.center)
          : t('예측 15분 뒤에 오차를 확인할 수 있습니다.', 'Each error becomes visible after 15 minutes.'),
      );
      q('error-row').innerHTML =
        `<span>${t('평균 절대오차', 'Mean absolute error')} · ${chosen.length}/10</span><b class="h5-ahead" title="${name.local}">${fmt(mean('local'))}</b><b class="h5-other" title="${name[ref]}">${fmt(mean(ref))}</b>`;
      q('rows').innerHTML =
        `<div class="h5-log"><span>${t('예측 시각', 'Interval')}</span><span>${name.local}</span><span>${t('관측', 'CGM')}</span><span>${t('절대오차', 'Abs. error')}</span></div>` +
        (panel?.rows ?? [])
          .map((r) => {
            const y = chosen.find((v) => v.at === r.at)?.observed;
            return `<div class="h5-log"><button type="button" data-h5-jump="${r.from}">${r.from} → ${r.at}</button><b>${fmt(r.values.local.center)}</b><span>${fmt(y)}</span><span>${fmt(y === undefined ? null : Math.abs(y - r.values.local.center))}</span></div>`;
          })
          .join('');
    }
    function learning() {
      set('percent', q('variation').value + '%');
      q('simulation').hidden = usingFile;
      const from = panel?.current?.from ?? Math.max(60, panel?.inputs.at(-1)?.at ?? 60);
      const key = from + ':' + age + ':' + origin();
      if (draft !== key) {
        draft = key;
        alert('alert');
        fields.forEach((input, i) => {
          const at = from - 30 + i * 5;
          const val = usingFile ? null : panel?.inputs.find((v) => v.at === at)?.value;
          input.disabled = !Number.isFinite(val);
          input.value = input.disabled ? '' : String(val);
          input.parentElement.firstElementChild.textContent = '+' + at;
          input.dataset.minute = String(at);
        });
      }
      set(
        'count',
        profile
          ? t('이전 하루 · ', 'Prior day · ') + profile.count + t('구간 학습', ' training windows')
          : t('이전 하루 학습', 'Prior day fit'),
      );
      if (!profile) {
        set('fit-note', t('유효한 이전 기록이 필요합니다.', 'A complete earlier history is required.'));
        set('terms', '');
        return;
      }
      const parts = panel?.current?.values.local.parts;
      const rows = profile.slopes.local.map((w, i) => {
        const span =
          i === 6
            ? t('평소와 차이', 'Level gap')
            : '−' + (i + 1) * 5 + ' → ' + (i ? '−' + i * 5 : t('현재', '0'));
        return `<div class="h5-coef"><span>${span}</span><span>${signed(A.model.shared[i], 3)}</span><b>${signed(w, 3)}</b><span>${parts ? signed(parts[i], 2) : '—'}</span></div>`;
      });
      set(
        'fit-note',
        profile.filled +
          '/285' +
          t('칸 · 중앙값 ', ' bins · Median ') +
          fmt(profile.median) +
          ' mg/dL · ' +
          t('구간 폭 계산에 쓰인 변동 척도 ', 'Scale for interval widths ') +
          fmt(profile.spread) +
          ' mg/dL · ' +
          t('직전 30분의 5분별 변화', 'Changes over the last 30 min'),
      );
      q('terms').innerHTML =
        `<div class="h5-coef"><span>${t('상대 시각', 'Relative min')}</span><span>${t('공통', 'Shared')}</span><b>${t('보정 후', 'Local')}</b><span>mg/dL</span></div>` +
        rows.join('');
    }
    function evidence() {
      const s = A.sites[site],
        ref = compare(),
        delta = s.paired[ref];
      for (const b of all('[data-h5-site]'))
        b.setAttribute('aria-pressed', String(b.dataset.h5Site === site));
      const context =
        site === 'stanford'
          ? t('종일', 'All day')
          : site === 'brno'
            ? t('학습에서 제외한 사람', 'Held-out people')
            : t('식후', 'After meals');
      set(
        'size',
        context +
          ' · ' +
          s.people +
          t('명', ' people') +
          (s.meals ? ' · ' + s.meals + t('끼', ' meals') : '') +
          ' · ' +
          s.issues.toLocaleString('en-US') +
          t('회 · 평균 절대오차 (mg/dL)', ' forecasts · MAE (mg/dL)'),
      );
      const top = Math.max(...Object.values(s.mae));
      q('bars').innerHTML = ['local', ref, ...M.methods.filter((k) => ![ref, 'local'].includes(k))]
        .map(
          (k) =>
            `<div class="h5-modelbar ${k === 'local' ? 'h5-ahead' : k === ref ? 'h5-other' : ''}"><span>${name[k]}</span><i><i style="width:${(100 * s.mae[k]) / top}%"></i></i><b>${s.mae[k].toFixed(2)}</b></div>`,
        )
        .join('');
      set(
        'result',
        t('5분 보정과 ', '5-min fit minus ') +
          name[ref] +
          t('의 오차 차이 ', ' ') +
          signed(delta.difference, 2) +
          ' mg/dL · 95% ' +
          t('신뢰구간 ', 'CI ') +
          delta.interval.map((v) => signed(v, 2)).join(' ~ ') +
          t(' · 개선 ', ' · Lower error ') +
          delta.improved +
          '/' +
          s.people +
          t('명', ' people'),
      );
      set(
        'limit',
        t('90% 목표 구간의 실제 포함률 ', 'Observed coverage of the 90% band ') +
          (s.coverage * 100).toFixed(1) +
          '% · ' +
          t('평균 폭 ', 'Mean width ') +
          fmt(s.width) +
          ' mg/dL. ' +
          t(
            '사람마다 같은 비중으로 계산한 센서 예측 결과입니다.',
            'Each person carries the same weight. These are sensor outcomes.',
          ),
      );
    }
    function draw() {
      if (!lap) return;
      const kind = origin(),
        tag = usingFile
          ? t('기기 기록은 전신과 별도입니다.', 'File readings are separate from the simulated body.')
          : t('이전 하루와 센서값은 모의값입니다.', 'Prior day and readings are simulated.');
      set(
        'origin',
        (usingFile && !record ? '' : name[kind] + ' · ') + t('5분마다 갱신', 'Updates every 5 min'),
      );
      q('origin').title = tag;
      q('load').hidden = !usingFile;
      q('private').hidden = !usingFile;
      q('erase').disabled = !record;
      for (const el of all('[data-h5-source]'))
        el.setAttribute('aria-pressed', String((el.dataset.h5Source === 'file') === usingFile));
      const when = '+' + age + min;
      set('age', when);
      set('elapsed', when);
      for (const range of meters) {
        range.value = String(age);
        range.style.setProperty('--tg-value', age / 1.2 + '%');
        range.setAttribute('aria-valuetext', when);
      }
      panel = null;
      try {
        if (usingFile) profile = record?.profile ?? null;
        else profile ??= M.simulate(lap.fiveAt(0, age), Number(q('variation').value) / 100);
        const read = usingFile
          ? record?.observe
          : (at, through) => ({ minute: at, value: edits.get(at) ?? lap.fiveAt(at, through) });
        if (profile && read) panel = M.replay(profile, read, age);
      } catch (err) {
        if (usingFile || !(err instanceof RangeError)) throw err;
        profile = null;
      }
      for (const [i, strip] of strips.entries()) {
        strip.hidden = Boolean(i) !== micro;
        renderStrip(strip);
      }
      predictions();
      learning();
    }
    function update(next, at, detail) {
      if (lap !== next) {
        clear();
        usingFile = false;
        evidence();
      }
      lap = next;
      age = at;
      micro = detail;
      root.classList.add('h5-active');
      q('panel').hidden = false;
      draw();
    }
    for (const b of all('[data-h5-site]'))
      on(b, 'click', () => {
        site = b.dataset.h5Site;
        evidence();
      });
    for (const b of all('[data-h5-detail]')) on(b, 'click', () => inspect(b.dataset.h5Detail));
    for (const b of all('[data-h5-source]'))
      on(b, 'click', () => {
        const wanted = b.dataset.h5Source === 'file';
        if (!lap || wanted === usingFile) return;
        pause();
        clear();
        usingFile = wanted;
        draw();
      });
    function load(text, example = false) {
      record = { ...M.read(text), example };
      set(
        'state',
        (record.example ? name.example : name.file) +
          ' · ' +
          record.profile.filled +
          t(
            '/285칸. 이 창에서만 사용하며 전신 모의와 별도입니다.',
            '/285 bins. Local only. Separate from the simulated body.',
          ),
      );
      seek(60);
    }
    click('demo', () => {
      if (!lap || !usingFile) return;
      pause();
      clear();
      load(M.template(), true);
    });
    click('erase', () => {
      pause();
      clear();
      draw();
    });
    click('template', () => csv(M.template(), 'hwm-five-minute-example'));
    click('browse', () => {
      pause();
      q('file').click();
    });
    on(q('file'), 'change', async () => {
      const file = q('file').files?.[0];
      if (!file || !lap || !usingFile) return;
      pause();
      clear();
      const stamp = version;
      draw();
      try {
        if (file.size > S.MealDayModel.limit) throw new RangeError('size');
        const content = await file.text();
        if (stamp !== version || !lap || !usingFile) return;
        load(content);
      } catch (e) {
        if (stamp !== version) return;
        clear();
        draw();
        const tips = {
          early: t(
            '+30~+60분에 5분씩 7개 값이 필요합니다.',
            'Include all seven readings from +30 through +60.',
          ),
          size: t('128 KiB, 최대 4,096행입니다.', 'Use at most 128 KiB and 4,096 rows.'),
          history: t(
            '이전 하루에 5분 구간이 228칸 이상 필요합니다.',
            'Provide at least 228 prior five-minute bins.',
          ),
          windows: t(
            '이전 기록에서 연속 10칸인 구간이 부족합니다.',
            'Too few complete runs of ten earlier bins.',
          ),
          time: t('분 범위를 확인하세요. −1440~+120', 'Check the minute range of −1440 to +120.'),
          level: t('20~600 mg/dL 범위의 센서값만 입력하세요.', 'Use readings from 20 to 600 mg/dL.'),
        };
        alert(
          'error',
          tips[e.message] ??
            t(
              '두 열만 입력하세요. minute,glucose',
              'Use a numeric CSV with two columns headed minute,glucose.',
            ),
        );
      }
    });
    for (const field of fields)
      on(field, 'input', () => {
        pause();
        alert('alert');
      });
    click('apply', () => {
      if (!lap || usingFile || !panel) return;
      pause();
      const edit = fields.filter((el) => !el.disabled);
      if (edit.some((el) => !S.MealNextModel.valid(el.valueAsNumber)))
        return alert('alert', t('20~600 mg/dL 범위를 확인하세요.', 'Check the range of 20 to 600 mg/dL.'));
      for (const el of edit) {
        const at = Number(el.dataset.minute);
        if (el.valueAsNumber === lap.fiveAt(at, age)) edits.delete(at);
        else edits.set(at, el.valueAsNumber);
      }
      draft = '';
      draw();
    });
    click('restore', () => {
      if (!lap || usingFile) return;
      pause();
      clear();
      draw();
    });
    on(q('variation'), 'input', () => {
      if (!lap || usingFile) return;
      pause();
      profile = null;
      draw();
    });
    for (const el of meters) on(el, 'input', () => seek(el.valueAsNumber));
    click('back', () => seek(Math.max(0, (Math.ceil(age / 5) - 1) * 5)));
    click('step', () => seek(Math.min(120, (Math.floor(age / 5) + 1) * 5)));
    click('check', () => seek(Number(q('check').dataset.at)));
    click('view', () => inspect('tip'));
    click('rows', (e) => {
      const item = e.target.closest('[data-h5-jump]');
      if (item) seek(Number(item.dataset.h5Jump));
    });
    click('plot', (e) => {
      const p = q('plot').getScreenCTM();
      if (!p) return;
      const x = new DOMPoint(e.clientX, e.clientY).matrixTransform(p.inverse()).x;
      seek(Math.min(120, Math.max(30, 30 + 5 * Math.round((x - 42) / 21.75))));
    });
    on(q('band'), 'change', predictions);
    on(q('compare'), 'change', () => {
      predictions();
      evidence();
    });
    click('csv', () => {
      if (panel?.rows.length) csv(M.csv(panel.rows, origin), 'hwm-cgm-15min');
    });
    click('weights', () => {
      const payload = {
        purpose: 'Forecast processed CGM 15 minutes ahead. Research only.',
        source: 'Saclova et al. BUT CGM v1.0.0, PhysioNet, doi:10.13026/hv8f-3w60. CC BY 4.0.',
        changes:
          'Converted units, binned readings, fitted population slopes and calibrated pointwise intervals in Brno.',
        method: 'tools/evidence/CGM_RESOLUTION.md',
        units: 'Minutes from a nominal meal and CGM in mg/dL',
        model: A.model,
      };
      save(
        new Blob([JSON.stringify(payload, null, 2) + '\n'], { type: 'application/json' }),
        'hwm-cgm-resolution.json',
      );
    });
    return { close, update };
  }
  S.CgmResolutionLab = Object.freeze({ create });
})(globalThis.HWMStudio);

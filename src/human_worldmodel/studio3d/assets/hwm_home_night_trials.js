/* Repeated, paired synthetic nights. No workers, external requests or saved
 * sessions. A finite matching bound separates the two sets of simulated
 * totals from the assumption used when pairing their outcomes. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    N = S.HomeNight;
  const count = 128;
  const metrics = {
    sleep: (p) => 360 - p.minutes[0],
    slow: (p) => p.minutes[3],
    rem: (p) => p.minutes[4],
    changes: (p) => p.changes,
    pressure: (p) => 100 * p.pressure,
  };
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const sorted = (a) => a.slice().sort((x, y) => x - y);
  function bounds(a, b) {
    if (!a.length || a.length !== b.length || !a.every(Number.isFinite) || !b.every(Number.isFinite))
      throw RangeError('night totals');
    const x = sorted(a),
      y = sorted(b);
    // Maximise B < A. Give the smallest available B to the first A
    // that beats it. Exchanging the two partners cannot lose a win.
    // For the minimum, maximise the complement A <= B, including ties.
    let high = 0,
      notLower = 0;
    for (let i = 0; i < x.length; i++) {
      if (y[high] < x[i]) high++;
      if (x[notLower] <= y[i]) notLower++;
    }
    return [a.length - notLower, high];
  }
  function stats(rows, key) {
    const value = metrics[key];
    const a = rows.map((r) => value(r.a)),
      b = rows.map((r) => value(r.b));
    const differences = b.map((v, i) => v - a[i]);
    const indices = rows.map((r, i) => i).sort((i, j) => differences[i] - differences[j]);
    const d = indices.map((i) => differences[i]);
    const lower = d.filter((v) => v < 0).length,
      equal = d.filter((v) => v === 0).length;
    const q = (u) => d[Math.ceil(d.length * u) - 1];
    return {
      a: mean(a),
      b: mean(b),
      delta: mean(d),
      lower,
      equal,
      upper: d.length - lower - equal,
      range: [q(0.05), q(0.95)],
      bounds: bounds(a, b),
      indices,
      d,
    };
  }
  function next(seed, i) {
    return ((seed + i) % 999999) + 1;
  }
  function csv(rows, { seed, drive, force, model, age }, minute) {
    const labels = ['w_min', 'one_min', 'two_min', 'slow_min', 'rem_min', 'switches', 'pressure_end'];
    const cols = [
      'synthetic',
      'start_minute',
      'drive',
      'b_model',
      'age_bin',
      'wake_epoch',
      'wake_epochs',
      'prefix_seed',
      'preserved_epochs',
      'suffix_seed',
      'different_min',
      ...['a_', 'b_'].flatMap((k) => labels.map((l) => k + l)),
    ];
    const f = force?.at ?? '';
    const length = force ? Math.min(N.size - f, force.length) : 0;
    const fields = (p) => [...p.minutes, p.changes, p.pressure];
    const out = rows.map((r) => [
      1,
      minute,
      drive,
      model,
      model === 'age' ? N.bucket(age) : '',
      f,
      length,
      seed,
      r.keep,
      r.seed,
      r.difference,
      ...fields(r.a),
      ...fields(r.b),
    ]);
    return new Blob([[cols, ...out].map((r) => r.join(',')).join('\r\n') + '\r\n'], {
      type: 'text/csv;charset=utf-8',
    });
  }
  function markup(t, btn) {
    const button = (k, label) => btn('night-' + k, label);
    const options = [
      t('총수면', 'Total sleep'),
      t('서파 수면', 'Slow wave'),
      'REM',
      t('전환 횟수', 'Switch count'),
      t('마지막 압력', 'End pressure'),
    ];
    return `<div id="hn-trials" hidden>
   <div class="hn-row hn-run">
   ${button('repeat', t('처음부터 128쌍', '128 from start'))}
   ${button('resume', t('이 시점부터 128쌍', '128 from here'))}
   </div>
   <p id="hn-start"></p>
   <progress id="hn-progress" aria-label="${t('실험 진행률', 'Trials completed')}" value="0" max="${count}" hidden></progress>
   <div id="hn-results" hidden>
    <div class="hn-row hn-output">
    <select id="hn-measure" aria-label="${t('비교할 수치', 'Measure')}">${Object.keys(metrics)
      .map((k, i) => `<option value="${k}">${options[i]}</option>`)
      .join('')}</select>
    ${button('pairs', t('128쌍 CSV', '128 pairs CSV'))}
    </div>
    <div class="hn-row hn-means"><span>${t('평균', 'Mean')}</span><b id="hn-mean-a"></b><b id="hn-mean-b"></b><b id="hn-shift"></b></div>
    <div class="hn-dist">
     <div class="hn-strip-area"><svg id="hn-strips" viewBox="0 0 384 94" aria-hidden="true" preserveAspectRatio="none"></svg>
     <i id="hn-marker"></i>
     <input type="range" id="hn-rank" min="0" max="${count - 1}" step="1" value="63" aria-label="${t('B와 A의 차이가 작은 순서로 한 쌍 고르기', 'Choose a pair sorted by B minus A')}">
     </div>
     <div class="hn-row">
     ${button('min', t('최솟값 선택', 'Select minimum'))}<span>${t('드래그해서 고르기', 'Drag to select')}</span>${button('max', t('최댓값 선택', 'Select maximum'))}
     </div>
    </div>
    <div class="hn-row hn-selection">
     <div><b id="hn-order"></b><small id="hn-values"></small></div>
     ${button('replay', t('이 한 쌍 보기', 'View pair'))}
    </div>
    <p id="hn-middle"></p>
    <div id="hn-portions" aria-hidden="true"><span></span><span></span><span></span></div>
    <div id="hn-counts"></div>
    <details><summary>${t('A와 B의 짝을 바꾸면?', 'What if we re-pair A and B?')}</summary>
     <p id="hn-bound"></p>
     <p>${t('각 경로를 한 번씩 남겨 두고 짝만 바꿔 계산한 최솟값과 최댓값입니다. B−A 평균은 같습니다. 같은 난수를 쓴 한 쌍으로 개인의 변화를 판단할 수 없습니다.', 'The bounds use each A and B once, changing only their pairing. Mean B−A stays the same. A shared random draw cannot establish an individual effect.')}</p>
    </details>
   </div>
   <p id="hn-caution">${t('각 쌍은 같은 난수를 씁니다. 이 범위는 모형에서 반복한 결과이며 실제 사람의 변동을 측정한 값이 아닙니다.', 'Within each pair the models share random numbers. The spread describes repeated simulations. Individual variation in real sleep is unknown.')}</p>
   </div>`;
  }
  function create({ wrap, t, signal, save }) {
    const $ = (key) => wrap.querySelector('#hn-' + key);
    const set = (k, v) => {
      $(k).textContent = v;
    };
    const button = (k) => wrap.querySelector('[data-hm="night-' + k + '"]');
    let timer,
      rows = [],
      selected,
      showRank,
      config,
      minute,
      clockLabel;
    function stop() {
      clearTimeout(timer);
      $('progress').hidden = true;
      button('repeat').disabled = button('resume').disabled = false;
    }
    function reset() {
      stop();
      rows = [];
      selected = showRank = config = null;
      $('results').hidden = true;
      set(
        'start',
        t(
          '새 난수로 처음부터 다시 뽑거나, 현재 시점 직전까지의 각 경로를 유지한 채 이후만 다시 뽑습니다.',
          'Draw fresh nights, or keep each path up to the cursor and draw new futures from there.',
        ),
      );
    }
    signal.addEventListener('abort', stop, { once: true });
    function plot() {
      if (rows.length !== count) return;
      const key = $('measure').value;
      const q = stats(rows, key);
      const unit = key === 'changes' ? t('회', '') : key === 'pressure' ? '%' : t('분', ' min');
      const diffUnit = key === 'pressure' ? t('%p', ' pp') : unit;
      const digits = key === 'pressure' ? 2 : 1;
      const fmt = (v) => Number(v.toFixed(digits));
      const sign = (v) => (fmt(v) > 0 ? '+' : '') + fmt(v);
      const unitText = key === 'changes' ? t('회', ' switches') : diffUnit;
      set('mean-a', 'A ' + fmt(q.a) + unit);
      set('mean-b', 'B ' + fmt(q.b) + unit);
      set('shift', 'B−A ' + sign(q.delta) + diffUnit);
      const low = q.d[0],
        high = q.d.at(-1),
        scale = 43 / Math.max(-low, high, 0.0001);
      button('min').textContent = sign(low) + diffUnit;
      button('max').textContent = sign(high) + diffUnit;
      const rank = $('rank');
      showRank = () => {
        const i = rank.valueAsNumber;
        selected = rows[q.indices[i]];
        $('marker').style.left = ((i + 0.5) * 100) / count + '%';
        const m = metrics[key];
        const label = i + 1 + ' / ' + count + ' · ' + t('난수 ', 'Seed ') + selected.seed;
        const values =
          'A ' +
          fmt(m(selected.a)) +
          unit +
          ' · B ' +
          fmt(m(selected.b)) +
          unit +
          ' · Δ ' +
          sign(q.d[i]) +
          diffUnit;
        set('order', label);
        set('values', values);
        rank.setAttribute('aria-valuetext', label + ' · ' + values);
      };
      showRank();
      let svg = '<path d="M0 47H384" stroke="#ecf5fa87" stroke-width="1"/>';
      for (let i = 0; i < count; i++) {
        const v = q.d[i],
          height = Math.max(1, Math.abs(v) * scale);
        const top = v > 0 ? 47 - height : v === 0 ? 46.5 : 47;
        svg += `<rect x="${3 * i}" y="${top}" width="2.4" height="${height}" fill="${v < 0 ? '#80ded4' : v > 0 ? '#ffc083' : '#a6b9c4'}"/>`;
      }
      $('strips').innerHTML = svg;
      set(
        'middle',
        t('차이의 5~95백분위 ', '5th–95th percentiles ') +
          sign(q.range[0]) +
          ' ~ ' +
          sign(q.range[1]) +
          unitText,
      );
      const counts = [q.lower, q.equal, q.upper];
      counts.forEach((v, i) => {
        $('portions').children[i].style.width = (v * 100) / count + '%';
      });
      set(
        'counts',
        t('B 감소 ', 'B lower ') +
          q.lower +
          t(' · 같음 ', ' · Tied ') +
          q.equal +
          t(' · B 증가 ', ' · B higher ') +
          q.upper,
      );
      set(
        'bound',
        t('128쌍 중 B가 더 작은 경우의 범위는 ', 'Pairs with smaller B ') +
          q.bounds.join('–') +
          t('쌍입니다.', ' of 128.'),
      );
    }
    $('rank').addEventListener('input', () => showRank?.(), { signal });
    function extreme(key) {
      if (!showRank) return;
      $('rank').value = key === 'min' ? 0 : count - 1;
      showRank();
    }
    $('measure').addEventListener('change', plot, { signal });
    function start(cfg, origin, keep, time) {
      reset();
      config = { ...cfg };
      minute = origin.minute;
      clockLabel = keep
        ? t(time + '부터 다시 뽑기', 'New futures from ' + time)
        : t('처음부터 ' + time, 'From lights out ' + time);
      $('rank').value = String(count / 2 - 1);
      $('progress').value = 0;
      $('progress').hidden = false;
      button('repeat').disabled = button('resume').disabled = true;
      let changed = performance.now();
      set('start', clockLabel + ' · 0 / ' + count);
      function step() {
        // Yield to input without waiting for a slow WebGL frame on software GPUs.
        const end = performance.now() + 12;
        do {
          rows.push(N.trial(config, next(cfg.seed, rows.length), keep));
        } while (rows.length < count && performance.now() < end);
        if (rows.length === count || performance.now() - changed > 125) {
          $('progress').value = rows.length;
          set('start', clockLabel + ' · ' + rows.length + ' / ' + count);
          changed = performance.now();
        }
        if (rows.length < count) timer = setTimeout(step, 0);
        else {
          stop();
          $('results').hidden = false;
          plot();
        }
      }
      timer = setTimeout(step, 0);
    }
    function download() {
      if (config && rows.length === count) save(csv(rows, config, minute), 'synthetic-night-pairs.csv');
    }
    return { start, reset, download, extreme, selected: () => selected };
  }
  S.HomeNightTrials = Object.freeze({ count, stats, bounds, next, csv, markup, create });
})(globalThis);

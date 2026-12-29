/* Immersive circulation lens. Gold means at or above the selected
 * age. The two tones partition the marked pool only. Projected paths
 * show direction, never the spatial location or speed of molecules. */
(function (S) {
  'use strict';
  const old = '#ffbf6c',
    young = '#61ded3';
  const clamp = (x) => Math.max(0, Math.min(1, x));
  function markup({ t }) {
    const b = S.JetMarkup.btn;
    return `<div id="jt-f-age-box" hidden>
    <div class="ja-head">
     ${b('f-age', t('혈중 체류', 'Time in blood'), 'aria-controls="jt-f-age-card" aria-expanded="false"')}
     <span id="jt-f-age-label"></span>
     ${b('f-age-save', 'CSV', 'hidden title="' + t('현재 혈중 체류 분포 저장', 'Export current age distribution') + '"')}
    </div>
    <div id="jt-f-age-card" hidden>
      <div class="ja-row"><span>${t('유효 분포 공간의 표식', 'Label in model pool')}</span><b id="jt-f-age-total"></b></div>
      <div class="ja-parts">
        <span><i id="jt-f-age-young-label"></i> <b id="jt-f-age-young"></b></span>
        <span><i id="jt-f-age-old-label"></i> <b id="jt-f-age-old"></b></span>
      </div>
      <canvas id="jt-f-age-plot" aria-hidden="true"></canvas>
      <input type="range" id="jt-f-age-delay" min="0" max="3600" step="5" value="900" aria-label="${t('혈중에 머문 시간 기준', 'Threshold for time in the pool')}">
      <div class="ja-scale" aria-hidden="true"><span>0</span><span>15</span><span>30</span><span>45</span><span>60+ ${t('분', 'min')}</span></div>
      <div class="ja-row"><span>${t('현재량 중 검체 도달', 'Recovered from current stock')}</span><b id="jt-f-age-future"></b></div>
      <div class="ja-row"><span id="jt-f-age-criterion"></span><b id="jt-f-age-sample"></b></div>
      <details><summary>${t('색과 시간 읽기', 'Colors and time')}</summary>
       <p>${t('모형의 포도당 분포 공간은 혈액보다 큽니다. 이 공간에 남은 식사 표식을 유입 후 경과 시간으로 나눕니다. 금색은 기준 이상, 청록색은 미만입니다. 움직이는 표식은 방향과 구성비를 나타냅니다. 마지막 막대에는 60분 이상도 포함합니다.', 'The effective glucose pool is larger than blood volume. The bars split the current meal label by time since entry. Gold meets the threshold and teal falls below. Moving marks show direction and composition. The last bar includes ages of 60 minutes and above.')}</p>
       <p id="jt-f-age-note"></p>
      </details>
    </div></div>`;
  }
  function ageProfile(snapshot, lag) {
    const edges = new Set([lag]);
    for (let j = 0; j <= 60; j++) edges.add(60 * j);
    const cuts = Array.from(edges).sort((a, b) => a - b);
    const rows = [];
    let prev = snapshot.mg ? 1 : 0;
    for (let i = 0; i < cuts.length; i++) {
      const a = cuts[i],
        b = cuts[i + 1] ?? null;
      const next = b === null ? 0 : (snapshot.share(b) ?? 0);
      const fraction = Math.max(0, prev - next);
      rows.push({
        from: a,
        to: b,
        older: a >= lag,
        fraction,
        mg: snapshot.mg * fraction,
        retained: snapshot.retained * fraction,
      });
      prev = next;
    }
    return rows;
  }
  function csv(model) {
    const { snapshot: s, lag, pin, sample, rows } = model;
    return (
      [
        'now_s,pin_s,threshold_s,pool_meal_mg,future_in_sample_mg,sample_meal_mg,sample_elapsed_share,age_from_s,age_to_exclusive_s,meets,age_mg,age_future_mg',
        ...rows.map((x) =>
          [
            s.at,
            pin,
            lag,
            s.mg,
            s.retained,
            sample.total,
            sample.share,
            x.from,
            x.to,
            +x.older,
            x.mg,
            x.retained,
          ].join(','),
        ),
      ].join('\r\n') + '\r\n'
    );
  }
  function chart(canvas, rows, lag) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const c = S.JetDraw.init(canvas, w, h, 2);
    const x = (u) => 7 + ((w - 14) * u) / 3600;
    // A threshold may split a one-minute bar. Keep its original
    // height and color the two parts separately. The overflow bin
    // is plotted as a short, detached column to the right.
    const mass = new Float64Array(61);
    for (const r of rows) mass[Math.floor(r.from / 60)] += r.mg;
    const max = Math.max(1e-12, ...mass);
    c.fillStyle = '#a9d3e338';
    for (let j = 0; j <= 4; j++) c.fillRect(x(900 * j), 2, 1, h - 2);
    for (const row of rows) {
      const col = Math.floor(row.from / 60);
      const height = ((h - 5) * mass[col]) / max;
      c.fillStyle = row.older ? old : young;
      const left = x(row.from) + (row.to == null ? 2 : 0);
      const width = row.to == null ? 4 : x(row.to) - left - (row.to % 60 === 0 ? 0.8 : 0);
      c.fillRect(left, h - height, Math.max(0.2, width), height);
    }
    c.fillStyle = '#f3fbff';
    c.fillRect(x(lag) - 0.65, 1, 1.3, h - 1);
  }
  // The sector of each moving mark encodes a fraction. Resampling
  // the projected line avoids jumps at the short renal branches.
  function paint(c, pts, share, t, scale) {
    if (pts.length < 2 || share == null) return;
    let len = 0;
    const end = pts.map(([x, y], i) => (i ? (len += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1])) : 0));
    if (len < 1) return;
    c.save();
    c.beginPath();
    for (const p of pts) c.lineTo(p[0], p[1]);
    for (const [px, tone] of [
      [4.4, '#031627af'],
      [1.2, '#95ddd6b3'],
    ]) {
      c.strokeStyle = tone;
      c.lineWidth = scale * px;
      c.stroke();
    }
    const n = Math.max(1, Math.min(8, Math.round(len / (48 * scale))));
    for (let i = 0; i < n; i++) {
      const u = (t * 0.48 + i / n) % 1,
        j = Math.max(
          1,
          end.findIndex((d) => d >= u * len),
        );
      const a = pts[j - 1],
        b = pts[j],
        v = (u * len - end[j - 1]) / (end[j] - end[j - 1] || 1);
      const x = a[0] + (b[0] - a[0]) * v,
        y = a[1] + (b[1] - a[1]) * v,
        r = scale * 4.6;
      c.globalAlpha = clamp(9 * Math.min(u, 1 - u));
      const glow = c.createRadialGradient(x, y, 0, x, y, r * 3.1);
      glow.addColorStop(0, '#efffffbd');
      glow.addColorStop(0.45, '#5abec84a');
      glow.addColorStop(1, '#67c9e000');
      c.fillStyle = glow;
      c.fillRect(x - 3.1 * r, y - 3.1 * r, 6.2 * r, 6.2 * r);
      c.beginPath();
      c.arc(x, y, r, 0, 2 * Math.PI);
      c.fillStyle = young;
      c.fill();
      c.lineWidth = 1.4;
      c.strokeStyle = '#102236';
      c.stroke();
      if (share > 0) {
        c.beginPath();
        c.moveTo(x, y);
        c.arc(x, y, r, -0.5 * Math.PI, (2 * share - 0.5) * Math.PI);
        c.closePath();
        c.fillStyle = old;
        c.fill();
      }
      c.beginPath();
      c.arc(x, y, r, 0, 2 * Math.PI);
      c.lineWidth = 0.8;
      c.strokeStyle = '#fffdeed9';
      c.stroke();
    }
    c.restore();
  }
  function create(ui, l, opts) {
    const { t } = l;
    const get = (k) => ui.el('f-age' + (k ? '-' + k : ''));
    const set = (k, v) => ui.set('f-age' + (k ? '-' + k : ''), v);
    let active = false,
      model,
      source,
      curve,
      estimate;
    const slider = get('delay');
    const change = () => opts.refresh(true);
    ui.on(slider, 'input', change);
    ui.on(slider, 'change', () => opts.refresh());
    const percent = (v) => (v == null ? '—' : (v * 100).toFixed(1) + '%');
    const amount = (mg) =>
      mg >= 1000
        ? (mg / 1000).toFixed(3) + ' g'
        : mg > 0 && mg < 0.001
          ? (mg * 1000).toPrecision(3) + ' µg'
          : mg.toFixed(3) + ' mg';
    function draw(on, at, j, table) {
      const box = get('box');
      box.hidden = !on;
      if (!on) {
        active = false;
        model = null;
        return;
      }
      if (source !== table.clock) {
        source = table.clock;
        curve = S.JetElapsed.cached(source);
        estimate = null;
      }
      const lag = Number(slider.value);
      const seconds = lag % 60;
      const unit = Math.floor(lag / 60) + t('분', ' min') + (seconds ? ' ' + seconds + t('초', ' s') : '');
      const title = t(unit + ' 이상', '≥ ' + unit);
      slider.setAttribute('aria-valuetext', title);
      const button = get('');
      if (at > curve.end) {
        active = false;
        model = null;
        button.disabled = true;
        set('label', t('검체 시각 지남', 'Past sample time'));
      } else button.disabled = false;
      get('card').hidden = !active;
      get('save').hidden = !active;
      button.setAttribute('aria-expanded', String(active));
      box.dataset.open = String(active);
      set('', active ? t('접기', 'Collapse') : t('혈중 체류', 'Time in blood'));
      if (button.disabled) {
        for (const key of ['at', 'seconds', 'mg', 'future', 'share', 'specimen']) delete box.dataset[key];
        return;
      }
      const current = curve.inventory(at),
        share = current.share(lag);
      set('label', title + '  ' + percent(share));
      Object.assign(box.dataset, {
        at,
        seconds: lag,
        mg: current.mg,
        future: current.retained,
        share: share ?? '',
      });
      if (!active) {
        delete box.dataset.specimen;
        return;
      }
      if (!estimate || estimate.lag !== lag) {
        estimate = { lag, share: curve.tail(lag), total: curve.mg };
      }
      const older = (share ?? 0) * current.mg;
      set('total', amount(current.mg));
      set('old-label', title);
      set('old', amount(older));
      set('young-label', t('미만', 'Below'));
      set('young', amount(Math.max(0, current.mg - older)));
      set('future', amount(current.retained));
      set('criterion', t('검체 전체 · ', 'Full sample · ') + title);
      set('sample', (estimate.share * 100).toFixed(2) + '%');
      set(
        'note',
        t(
          '현재량 중 검체 도달량은 지금 순환계에 남아 있는 표식 중 나중에 검체에 담길 몫입니다. 검체 전체 비율의 분모는 이 식사에서 검체에 도달한 ' +
            amount(curve.mg) +
            '입니다. 혈중 유입부터 콩팥 배출까지 모형의 유량을 시간에 따라 적분했습니다. 몸속 위치와 이동 속도는 예시입니다.',
          'Recovery from current stock counts the label now in the pool that later reaches the sample. The full sample uses the ' +
            amount(curve.mg) +
            ' recovered from this meal. Its elapsed time runs from pool entry to renal loss, integrating the model flows. Positions and speeds are illustrative.',
        ),
      );
      box.dataset.specimen = estimate.share;
      const rows = ageProfile(current, lag);
      model = { snapshot: current, lag, pin: curve.end, sample: estimate, rows };
      chart(get('plot'), rows, lag);
      j.age = { share, older, young: current.mg - older, retained: current.retained };
      j.stamp = opts.time(at);
    }
    function toggle() {
      active = !active;
      if (!active) model = null;
    }
    function close() {
      active = false;
      model = null;
    }
    function save() {
      if (model) opts.save(new Blob([csv(model)], { type: 'text/csv;charset=utf-8' }), 'meal-blood-age.csv');
    }
    return { draw, toggle, close, save };
  }
  S.JetAges = Object.freeze({ markup, create, ageProfile, csv, paint });
})(globalThis.HWMStudio);

/* A separate reference clock inside the body explorer. The selected
 * gesture stops at handoff. Scrubbing and replay never advance the day
 * or allocate a portion of the eventual specimen to this mouthful. */
(function (S) {
  'use strict';
  const colors = ['#8cd8ee', '#94a7ff', '#cfacf6', '#ffc473'];
  const names = (t) => [t('식도 상부', 'Upper'), t('중부', 'Middle'), t('하부', 'Lower'), t('위', 'Stomach')];
  const portions = (t) => ({
    grams: t('한입', 'Bite'),
    carbs: t('탄수화물', 'Carbs'),
    sugars: t('당류', 'Sugars'),
  });
  const unit = (x) => x.toFixed(2) + ' s';
  function markup({ t }) {
    const btn = (k, v, attr = '') => S.JetMarkup.btn('e-' + k, v, attr);
    const title = t('식도에서 위까지 · 별도 재생', 'Esophagus to stomach · independent replay');
    const refs = S.HomeSwallow.reference.seated.jelly;
    const label = t('젤리 90% 통과 시간', 'Jelly 90% transit time');
    const study = t(
      '앉아서 젤리 약 2 g을 삼킨 31명의 참고 시간입니다. 선택한 음식의 실측값은 없습니다. 위쪽 신호가 가장 클 때부터 식도 신호가 90% 줄 때까지의 시간을 쓰고, 중간 움직임은 모형으로 그렸습니다.',
      'Reference times for 31 seated volunteers swallowing about 2 g of jelly. This food was not measured. The clock starts at the proximal peak and stops at 90% clearance. Intermediate motion is modeled.',
    );
    return `<section id="jt-e-panel" class="jf-only" aria-label="${title}" hidden>
    <div class="je-row je-tools">
      <div class="je-identity">
        <div class="je-row">
        <select id="jt-e-measure" aria-label="${t('부위별로 볼 성분', 'Component by region')}"></select>
        <b id="jt-e-serving"></b></div>
        <span id="jt-e-hold"></span>
      </div>
      <div class="je-row je-options">
        ${btn('track', t('따라가기', 'Track'), 'aria-pressed="false"')}
        <select title="${label}" id="jt-e-reference" aria-label="${label}">
          ${refs.map((v, i) => '<option value="' + i + '" ' + (i === 1 ? 'selected' : '') + '>Q' + (i + 1) + ' · ' + v.toFixed(1) + ' s</option>').join('')}
        </select>
        ${btn('save', 'CSV', 'title="' + t('이 한입의 식도 통과 기록', 'Export passage for this bite') + '"')}
      </div>
    </div>
    <div id="jt-e-distribution" aria-hidden="true">${colors.map((c, i) => '<i id="jt-e-p' + i + '" style="background:' + c + '"></i>').join('')}</div>
    <div class="je-counts">${names(t)
      .map(
        (k, i) =>
          `<button type="button" data-jt="e-region-${i}" id="jt-e-region-${i}" style="--tone:${colors[i]}" title="${i === 3 ? t('절반이 위에 도달한 시점', 'Half enters the stomach') : t(k + ' 가운데를 지날 때 보기', 'Show the center of the bite in the ' + k.toLowerCase() + ' third')}"><span>${k}</span><b id="jt-e-n${i}"></b></button>`,
      )
      .join('')}</div>
    <div class="je-row je-clock">
     ${btn('play', t('재생', 'Play'), 'aria-pressed="false"')}
     <label for="jt-e-time" id="jt-e-at"></label>
     <input id="jt-e-time" type="range" min="0" value="0" step="0.01" aria-label="${t('젤리 참고 시간', 'Elapsed reference time')}">
     <div class="je-row je-select">
      ${btn('first', t('시작', 'Start'))}
      ${btn('half', '50%', 'aria-label="' + t('절반이 위에 도달한 시점', 'Half reaches stomach') + '"')}
      ${btn('end', '90%', 'aria-label="' + t('90%가 위에 도달한 시점', '90% reaches stomach') + '"')}
     </div>
    </div>
    <div class="je-row je-foot">
      <span id="jt-e-note">${t('젤리 약 2 g · 참고 시계 · 모의 경로', '~2 g jelly reference · modeled path')}</span>
      ${btn('about', t('근거', 'Study'), 'aria-expanded="false" aria-controls="jt-e-explain"')}
    </div>
    <div id="jt-e-explain" aria-labelledby="jt-e-subtitle" role="region" hidden>
      <div class="je-about-head"><b id="jt-e-subtitle">${t('참고 자료와 가정', 'Reference and assumptions')}</b>
        ${btn('dismiss', t('닫기', 'Close'))}</div>
      <p>${study}</p>
      <p>${t('구간을 누르면 한입의 중심이 그곳을 지날 때로 이동합니다. 당류는 탄수화물에 포함됩니다. 모든 부분의 조성이 같다고 가정하며 흡수나 혈당을 계산하는 수치는 아닙니다.', 'Choose a region to see the center of the bite there. Sugars are included in carbs. These values assume uniform composition throughout the bite. They do not measure absorption or blood glucose.')}</p>
      <p>${t('Q1 · Q2 · Q3은 이 집단의 1사분위수, 중앙값, 3사분위수입니다. 하나를 골라도 식사와 검체 시각은 바뀌지 않습니다.', 'Q1, Q2 and Q3 are the lower quartile, median and upper quartile for this group. The day and specimen stay fixed when the reference changes.')}</p>
      <small>Sood et al. (2020) · ${S.HomeSwallow.reference.doi}</small>
    </div>
    </section>`;
  }
  function available(p, pin) {
    return !!p && Number.isFinite(p.handoff) && p.handoff <= Math.min(p.end, pin);
  }
  // Rebuild from a timestamp. Keep the same elapsed seconds across
  // quartile changes, clipped only at the new reference endpoint.
  function session(p) {
    let path = S.BitePassage.program(p),
      seconds = 0,
      running = false,
      previous = null,
      track = false;
    function pause() {
      running = false;
      previous = null;
    }
    function seek(value) {
      if (!Number.isFinite(value)) throw RangeError('Invalid passage time');
      pause();
      seconds = Math.max(0, Math.min(path.end, value));
    }
    function reference(q) {
      path = S.BitePassage.program(p, q);
      seek(seconds);
    }
    function toggle() {
      if (running) {
        pause();
        return;
      }
      if (seconds >= path.end) seconds = 0;
      running = true;
      previous = null;
    }
    function advance(ms) {
      if (!Number.isFinite(ms)) throw RangeError('Invalid replay clock');
      if (running) {
        if (previous != null)
          seconds = Math.min(path.end, seconds + Math.max(0, Math.min(0.5, (ms - previous) / 1000)));
        previous = ms;
        if (seconds >= path.end) pause();
      }
      return { ...path.read(seconds), q: path.q, track, running };
    }
    return {
      clip: p,
      get path() {
        return path;
      },
      advance,
      pause,
      toggle,
      seek,
      reference,
      track() {
        track = !track;
      },
    };
  }
  function create(ui, l, opts) {
    const { el, root, set, pressed, on } = ui,
      { t } = l;
    const get = (k) => el('e-' + k),
      put = (k, v) => set('e-' + k, v);
    const slider = get('time'),
      choice = get('reference'),
      measure = get('measure'),
      panel = get('panel');
    let active;
    function about(show, focus = false) {
      get('explain').hidden = !show;
      if (show) get('explain').scrollTop = 0;
      get('about').setAttribute('aria-expanded', String(show));
      if (focus) get(show ? 'dismiss' : 'about').focus({ preventScroll: true });
    }
    function close(focus = false) {
      if (!active) return;
      active.pause();
      active = null;
      panel.hidden = true;
      delete root.dataset.passage;
      pressed('f-passage', false);
      about(false);
      if (focus) el('f-passage').focus({ preventScroll: true });
    }
    function open(p, from = null) {
      close();
      active = session(p);
      if (from) {
        active.seek(from.time);
        if (from.track) active.track();
      }
      root.dataset.passage = 'true';
      pressed('f-passage', true);
      panel.hidden = false;
      choice.value = '1';
      measure.replaceChildren();
      for (const [key, name] of Object.entries(portions(t))) {
        const v = p.dose?.[key];
        if (v != null) measure.add(new Option(name + ' ' + Number(v.toFixed(2)) + ' g', key));
      }
      measure.hidden = measure.length < 2;
      slider.max = active.path.end;
    }
    function escape() {
      if (!active) return false;
      if (get('explain').hidden) close(true);
      else about(false, true);
      opts.refresh();
      return true;
    }
    function command(k) {
      if (!active) return false;
      if (k === 'play') k = 'e-play';
      if (!k.startsWith('e-')) {
        if (!['f-marks', 'f-stats', 'm-cues', 'minus-2', 'plus-2', 'reset-2'].includes(k)) close();
        return false;
      }
      const action = k.slice(2);
      if (action === 'play') active.toggle();
      if (action === 'first') active.seek(0);
      if (/^region-[0-3]$/.test(action)) active.seek(active.path.region(+action.slice(-1)));
      if (action === 'half') active.seek(active.path.half);
      if (action === 'end') active.seek(active.path.end);
      if (action === 'track') active.track();
      if (action === 'about') {
        active.pause();
        about(get('explain').hidden, true);
      }
      if (action === 'dismiss') about(false, true);
      if (action === 'save') {
        active.pause();
        opts.save(active.path.csv(true), 'bite-passage.csv');
      }
      opts.refresh();
      return true;
    }
    const move = (fast) => {
      if (!active) return;
      active.seek(slider.valueAsNumber);
      opts.refresh(fast);
    };
    on(slider, 'input', () => move(true));
    on(slider, 'change', () => move(false));
    on(measure, 'change', () => {
      if (active) opts.refresh();
    });
    on(choice, 'change', () => {
      if (!active) return;
      active.reference(+choice.value);
      opts.refresh();
    });
    on(document, 'visibilitychange', () => {
      if (active && document.hidden) {
        active.pause();
        opts.refresh();
      }
    });
    function draw(p, pin, mouth, frame) {
      el('f-passage').hidden = !available(p, pin);
      if (!active) return;
      if (!mouth || p !== active.clip || frame.playing || Math.abs(frame.at - active.path.at) > 1e-6) {
        close();
        return;
      }
      const s = active.advance(performance.now());
      const seconds = unit(s.time) + ' / ' + s.end.toFixed(1) + ' s';
      slider.max = s.end;
      slider.value = s.time;
      slider.setAttribute('aria-valuetext', seconds);
      put('at', unit(s.time));
      pressed('e-play', s.running);
      pressed('e-track', s.track);
      put('play', s.running ? t('정지', 'Pause') : s.time >= s.end ? t('다시', 'Replay') : t('재생', 'Play'));
      const key = measure.value || 'grams';
      const amount = key === 'grams' ? s.portions : s[key];
      const prefix = measure.hidden
        ? (s.grams != null ? Number(s.grams.toFixed(2)) + ' g' : t('모의 한입', 'Bite')) + ' · '
        : '';
      put('serving', prefix + t('위 도달 ', 'Entered ') + (100 * s.entered).toFixed(1) + '%');
      put('hold', opts.time(frame.at) + t(' 고정', ' held'));
      for (let i = 0; i < 4; i++) {
        get('p' + i).style.width = s.regions[i] * 100 + '%';
        put('n' + i, amount ? amount[i].toFixed(2) + ' g' : (s.regions[i] * 100).toFixed(1) + '%');
      }
      Object.assign(panel.dataset, {
        second: s.time,
        end: s.end,
        running: s.running,
        track: s.track,
        q: s.q,
        bite: p.i,
        hold: frame.at,
        grams: s.grams ?? '',
        measure: key,
        amounts: amount?.join(',') ?? '',
        entered: s.entered,
        fractions: s.regions.join(','),
        tube: s.inTube ?? '',
        stomach: s.inStomach ?? '',
      });
      if (s.running) {
        frame.moving = true;
        opts.refresh();
      }
      return s;
    }
    return { active: () => !!active, pause: () => active?.pause(), open, close, draw, escape, command };
  }
  // Every point of the cutaway and its continuation uses the chest
  // transform of the held pose. Changing the lens cannot move the food.
  const point = (pose, p) => S.GaitRig.point(pose.bones.subarray(8, 16), p);
  function camera(view, w, h, pose, j) {
    const s = j.bolus;
    const a = j.swallowFrame.point(s.center);
    const u = Math.max(0, Math.min(1, (s.time / s.end - 0.45) / 0.39));
    const mix = u * u * (3 - 2 * u);
    const near = a.map((x, i) => x + ([0.02, 1.175, 0.043][i] - x) * mix);
    // A guided approach interpolates the focal point as well as the
    // scale. Manual wide and tracking modes use the two endpoints.
    const approach = s.approach ?? Number(s.track);
    const center = point(
      pose,
      [0.022, 1.3, 0.018].map((x, i) => x + (near[i] - x) * approach),
    );
    const v = { ...view, yaw: view.yaw - 0.18 * mix * approach, pitch: view.pitch + 0.08 * mix * approach };
    const [x, y] = S.Body.frame({ ...v, x: 0, y: 0, zoom: 1 }, 0.795, 1.825).project(center);
    const wide = Math.min((w - 22) / 0.46, (h - 26) / 0.526);
    const tight = Math.min((w - 20) / 0.198, (h - 22) / (0.175 + 0.052 * mix));
    const scale = wide + (tight - wide) * approach;
    return {
      ...v,
      x: view.x + 0.795 / 2 - x,
      y: view.y + y - 1.825 / 2,
      zoom: (view.zoom * scale) / Math.min(w / 0.795, h / 1.825),
    };
  }
  function mark(d, c, pose, j, t, badge) {
    const s = j.bolus;
    const { project, width, height } = d.cam;
    const xy = (u) => project(point(pose, j.swallowFrame.point(u)));
    const here = xy(s.center);
    const percent = (v) => (v * 100).toFixed(1) + '%';
    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (!s.track) {
      for (let i = 1; i < 4; i++) {
        const [x, y] = xy(i / 3);
        if (y < 10 || y > height - 5) continue;
        c.beginPath();
        c.moveTo(x - 16, y);
        c.lineTo(x - 7, y);
        c.moveTo(x + 7, y);
        c.lineTo(x + 16, y);
        c.strokeStyle = colors[i - 1];
        c.lineWidth = 1.4;
        c.stroke();
      }
    }
    if (!s.track || width >= 500) {
      badge(d, c, here, [t('식도에 남음', 'In esophagus'), percent(s.left)], false, 0.32, '#a0dcf5');
      if (!s.track || s.front > 0.95)
        badge(d, c, xy(1.105), [t('위에 도달', 'In stomach'), percent(s.entered)], true, 0.68, '#ffc473');
    }
    c.restore();
    d.hits = [];
  }
  S.JetBolus = Object.freeze({ markup, available, session, create, camera, mark });
})(globalThis.HWMStudio);

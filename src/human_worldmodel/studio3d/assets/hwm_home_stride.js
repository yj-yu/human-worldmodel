/* Replay just the translation along a collision-checked apartment path.
 * Rendering, contact strips and chart markers use the same feet. No change
 * to HomePlayer, the metabolic clock, the destination or the sound system. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.HomeMap,
    F = S.HomeFootsteps;
  function choices({ p, target, guide, phase }) {
    // During a trip preserve even an approach point chosen for a tray.
    if (target && guide) return [{ id: target, guide }];
    if (target) return [];
    const options = [];
    for (const [id, [end]] of Object.entries(M.stations)) {
      const path = M.route(p, end);
      const trial = path && F.prepare(p, path, phase);
      if (trial) options.push({ id, guide: trial });
    }
    return options;
  }
  function ground(p) {
    return M.covering(...p)?.height || 0;
  }
  function reading(pose, foot) {
    const { hip, knee, ankle, side, toeOut, boot, swing } = foot;
    const { sub } = S.HomeMesh;
    const degrees = S.HomeLimbs.angle(sub(knee, hip), sub(ankle, knee));
    // Clearance is the remaining drop of this bent outsole until contact
    // with the floor or rug, excluding the anticipatory swing margin.
    const floor = S.HomeGait.floorLevel(pose, ankle[0], ankle[2], toeOut, side, boot);
    const gap = Math.max(0, ankle[1] - boot.height - floor);
    const c = Math.cos(pose.heading),
      s = Math.sin(pose.heading);
    const a = pose.heading - toeOut,
      u = Math.cos(a),
      v = Math.sin(a);
    const x = pose.p[0] + ankle[0] * c - ankle[2] * s,
      z = pose.p[1] + ankle[0] * s + ankle[2] * c;
    // Track a point just outside the collar. Its position is independent
    // of camera zoom, frame rate and direction of scrubbing.
    const pin = [x + side * 0.068 * u, ankle[1], z + side * 0.068 * v];
    const [ax, az] = foot.anchor;
    const pad = [pose.p[0] + ax * c - az * s, pose.p[1] + ax * s + az * c];
    return { degrees, gap, swing, pin, pad, u, v };
  }
  function sample(guide, f) {
    const pose = F.sample(guide, f);
    const { feet } = S.HomeGait.frame(pose.phase, pose);
    return { pose, feet: feet.map((foot) => reading(pose, foot)) };
  }
  const plotY = (degrees) => 34 - (30 * degrees) / 78;
  function clip({ guide, id }) {
    const seconds = F.duration(guide);
    const count = Math.max(144, guide.steps * 54);
    const tracks = [[], []],
      landings = [[], []],
      points = [[], []];
    const at = (f) => sample(guide, f);
    const spans = [[], []];
    let peak = 0;
    for (let i = 0; i <= count; i++) {
      const f = i / count;
      const { feet } = at(f);
      for (const [j, foot] of feet.entries()) {
        tracks[j].push((280 * f).toFixed(2) + ',' + plotY(foot.degrees).toFixed(2));
        points[j].push(foot.pin);
        peak = Math.max(peak, foot.degrees);
        if (!foot.swing) {
          const list = spans[j];
          if (list.length && list.at(-1)[1] === i - 1) list.at(-1)[1] = i;
          else list.push([i, i]);
        }
      }
    }
    // A short coloured line shows each stance interval, including the
    // overlap when the two legs are on the ground together.
    for (const [i, segments] of spans.entries()) {
      const scale = (j) => (280 * Math.min(1, Math.max(0, j / count))).toFixed(2);
      for (const [a, b] of segments)
        landings[i].push('M' + scale(a - 0.5) + ',' + (38 + 4 * i) + 'H' + scale(b + 0.5));
    }
    function study(f) {
      const { pose, feet } = at(f);
      const tail = Math.round((count * 0.37) / seconds);
      const end = Math.ceil(f * count);
      const trails = points.map((path, i) => [...path.slice(Math.max(0, end - tail), end), feet[i].pin]);
      return { ...pose, strideStudy: { feet, trails, id, f } };
    }
    return {
      seconds,
      id,
      guide,
      at,
      study,
      peak,
      curves: tracks.map((points) => 'M' + points.join(' ')),
      contacts: landings.map((list) => list.join('')),
    };
  }
  // World-space traces write normal depth and are occluded by the shoe,
  // furniture and the other leg. They are absent from the live avatar.
  function traces(study) {
    const m = S.HomeMesh.create();
    m.part(4, () => {
      for (const [j, foot] of study.feet.entries()) {
        const colour = j === 0 ? 0x53e0e6 : 0xff836f;
        const path = study.trails[j];
        for (let i = 1; i < path.length; i++) {
          const a = path[i - 1],
            b = path[i];
          if (Math.hypot(...S.HomeMesh.sub(b, a)) < 0.0001) continue;
          const r = (n) => 0.001 + (0.0045 * n) / path.length;
          m.rod(a, b, r(i - 1), colour, S.HomeMesh.Mat.bulb, 6, r(i), false);
        }
        m.ball(...foot.pin, 0.0105, 0.0105, 0.0105, colour, S.HomeMesh.Mat.bulb, 8);
        if (foot.swing) continue;
        // Break the ellipse at changes in floor height. Do not draw a
        // diagonal across the vertical edge of the rug.
        const {
          pad: [x, z],
          u,
          v,
        } = foot;
        let previous;
        for (let i = 0; i <= 36; i++) {
          const theta = (i * Math.PI) / 18;
          const dx = 0.078 * Math.cos(theta),
            dz = 0.154 * Math.sin(theta);
          const p = [x + u * dx - v * dz, z + v * dx + u * dz];
          const next = [p[0], ground(p) + 0.005, p[1]];
          if (previous && next[1] === previous[1])
            m.rod(previous, next, 0.0036, colour, S.HomeMesh.Mat.bulb, 6, 0.0036, false);
          previous = next;
        }
      }
    });
    return m.patches;
  }
  function controls(scope, t, signal, redraw) {
    const $ = (id) => scope.querySelector('#hm-' + id);
    const range = $('cycle-track'),
      box = $('cycle'),
      graph = $('cycle-graph'),
      time = $('cycle-time');
    const select = $('stride-place'),
      strip = $('stride-choice'),
      spans = $('cycle-read');
    const dots = graph.querySelectorAll('circle'),
      metric = $('stride-span');
    let options = [],
      signature = '',
      requested = '';
    select.addEventListener(
      'change',
      () => {
        requested = select.value;
        redraw();
      },
      { signal },
    );
    function prepare(player) {
      // One menu for the whole pause. A resumed route invalidates it
      // before the next pause, even if the player is standing still.
      const key = [player.p, player.heading, player.phase, player.target, player.guide?.beat].join('/');
      if (signature !== key) {
        options = choices(player);
        signature = key;
        select.replaceChildren(...options.map(({ id }) => new Option(S.HomeView.place(id, t), id)));
        select.disabled = !!player.target;
      }
      const option =
        options.find((row) => row.id === requested) ??
        options.find((row) => row.guide.span >= 2) ??
        options[0];
      if (!option) return null;
      if (select.value !== option.id) select.value = option.id;
      return { option, key: key + '/' + option.id };
    }
    function start(clip) {
      const label = t('경로를 따라 걷는 동안 두 무릎의 굽힘', 'Knee flexion along the walking route');
      box.setAttribute('aria-label', label);
      range.setAttribute('aria-label', label);
      range.max = 1000;
      const total = clip.guide.span.toFixed(2) + ' m';
      metric.textContent = total + ' · ' + clip.seconds.toFixed(2) + ' s';
      graph.querySelectorAll('.hm-stance').forEach((p, i) => p.setAttribute('d', clip.contacts[i]));
      strip.hidden = false;
    }
    function sampleRoute(clip, f) {
      if (f === null) {
        range.value = '0';
        range.setAttribute('aria-valuetext', t('경로 미리 보기 전', 'Before preview'));
        time.textContent = t('미리 보기', 'Preview');
        delete box.dataset.phase;
        delete box.dataset.support;
        delete box.dataset.metres;
        spans.firstElementChild.textContent = t('왼발 · 하늘색', 'Left · aqua');
        spans.lastElementChild.textContent = t('오른발 · 산호색', 'Right · coral');
        return null;
      }
      const copy = clip.study(f),
        feet = copy.strideStudy.feet;
      box.dataset.phase = f.toFixed(5);
      box.dataset.support = feet[0].swing ? 'right' : feet[1].swing ? 'left' : 'both';
      box.dataset.metres = copy.guide.d.toFixed(5);
      time.textContent = copy.guide.d.toFixed(2) + ' m · ' + (clip.seconds * f).toFixed(2) + ' s';
      range.value = String(Math.round(f * 1000));
      graph.style.setProperty('--at', f * 100 + '%');
      const labels = [];
      for (const [i, foot] of feet.entries()) {
        dots[i].setAttribute('cx', String(280 * f));
        dots[i].setAttribute('cy', String(plotY(foot.degrees)));
        const name = i === 0 ? t('왼발', 'Left') : t('오른발', 'Right');
        const label =
          name + ' · ' + (foot.swing ? (foot.gap * 100).toFixed(1) + ' cm' : t('접지', 'Grounded'));
        spans.children[i].textContent = label;
        labels.push(label + ', ' + t('무릎', 'knee') + ' ' + foot.degrees.toFixed(1) + '°');
      }
      range.setAttribute('aria-valuetext', [time.textContent, ...labels].join(' · '));
      return copy;
    }
    function hide() {
      strip.hidden = true;
      signature = '';
      delete box.dataset.support;
      delete box.dataset.metres;
    }
    return { prepare, start, sample: sampleRoute, hide };
  }
  S.HomeStride = Object.freeze({ controls, choices, sample, plotY, clip, traces });
})(globalThis);

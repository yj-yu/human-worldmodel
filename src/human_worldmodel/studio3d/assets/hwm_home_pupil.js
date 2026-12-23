/* Binocular steady-state reference only. See docs/72-pupil.md.
 * The apartment light volume is unitless. The lux scale is illustrative.
 * No lag estimated from a recording enters the scene. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const clamp = (x, a, b) => Math.min(b, Math.max(x, a));
  const ageOf = (scene) => clamp(scene.shown?.person?.age ?? 35, 20, 80);

  // Watson and Yellott (2012), equations 10 and 21. A uniform centred
  // circular field 60 degrees in diameter gives luminance x area = 3600 E.
  function estimate(lux, age) {
    if (!Number.isFinite(lux) || !Number.isFinite(age) || age < 20 || age > 80 || lux < 1 || lux > 10000)
      throw new RangeError('eyeRange');
    const power = ((3600 * lux) / 846) ** 0.41;
    const base = 7.75 - (5.75 * power) / (power + 2);
    const mm = base + (age - 28.58) * (0.02132 - 0.009562 * base);
    return { mm, area: (Math.PI * mm ** 2) / 4 };
  }

  // Same half-texel clamp, z slabs and squared normal weights as
  // lightAt() in the vertex shader. Only diffuse sky and lamp channels.
  function sample(grid, volume, point, normal) {
    const { size, origin, spacing } = grid;
    const [nx, ny, nz] = size;
    const p = point.map((v, i) => clamp((v - origin[i]) / spacing[i] - 0.5, 0, size[i] - 1));
    const lo = p.map(Math.floor),
      hi = p.map(Math.ceil);
    const [u, v, w] = p.map((x, i) => x - lo[i]);
    let sky = 0,
      lamp = 0;
    for (let j = 0; j < 3; ++j) {
      if (!normal[j]) continue;
      const slab = 2 * j + Number(normal[j] < 0);
      for (let i = 0; i < 8; ++i) {
        const weight = normal[j] ** 2 * (i & 1 ? u : 1 - u) * (i & 2 ? v : 1 - v) * (i & 4 ? w : 1 - w);
        const x = (i & 1 ? hi : lo)[0],
          y = (i & 2 ? hi : lo)[1],
          z = (i & 4 ? hi : lo)[2];
        const a = 3 * (x + nx * (y + ny * (z + nz * slab)));
        sky += volume[a] * weight;
        lamp += volume[a + 2] * weight;
      }
    }
    return [sky / 255, (4 * lamp) / 255];
  }
  function room(scene, grid, volume, light) {
    const { p, heading = 0, sky = 'clear' } = scene;
    const n = [Math.sin(heading), 0, -Math.cos(heading)];
    const [diffuse, local] = sample(grid, volume, [p[0], 1.62, p[1]], n);
    const ambient = { clear: 1, cloudy: 0.852, rain: 0.642, snow: 1 }[sky] ?? 1;
    return clamp(Math.round(1 + 1600 * ambient * light[0] * diffuse + 550 * light[2] * local), 1, 10000);
  }
  function reading(scene, grid, volume, light) {
    return scene.portrait?.pupilMM ?? estimate(room(scene, grid, volume, light), ageOf(scene)).mm;
  }
  function request(input) {
    const s = input.normalize('NFKC').trim().toLowerCase();
    if (!/(?:동공|\bpupils?\b)/u.test(s)) return;
    const trial = S.HomePupilScreen?.request(s);
    if (trial) return trial;
    const values = [];
    let age;
    // Reject stray actions or numbers. A comparison never commits a day.
    const rest = s
      .replace(/\b(\d{1,2}),(\d{3})\s*(?=lx\b|lux\b|럭스)/gu, '$1$2 ')
      .replace(/\b(?:age|aged)\s+(\d{1,3})\b(?!\s*(?:lx|lux|years?|yo))/gu, '$1yo ')
      .replace(/(\d+)(?=\s*(?:to\b|vs\b|and\b|→|에서)\s*\d+\s*(?:럭스|lx\b|lux\b))/gu, '$1lx ')
      .replace(/(\d{1,3})\s*(?:세|살|years? old|yo\b)/gu, (_, a) => {
        if (age !== undefined) throw new RangeError('eyeRange');
        age = Number(a);
        return ' ';
      })
      .replace(/(\d+)\s*(?:럭스|lx\b|lux\b)/gu, (_, a) => {
        values.push(Number(a));
        return ' ';
      })
      .replace(
        /동공|조도|에서|으로|로|크기|반응|변화|지름|비교|어떻게|바뀌면|변하면|알려\s*줘|바꿔|변해|보여\s*줘|보기|얼마|어때|빛|밝기|일\s*때|내|의|이|가|는|은|을|를|에|와|과|도|라면|\b(?:a|the|me|my|pupils?|show|compare|at|and|in|to|vs|from|diameter|size|light|age|aged|for|response|change|under)\b/gu,
        ' ',
      );
    if (
      !/^[?!.,\s→]*$/u.test(rest) ||
      values.length > 2 ||
      values.some((x) => x < 1 || x > 10000) ||
      (age !== undefined && (age < 20 || age > 80))
    )
      throw new RangeError('eyeRange');
    return { values, age };
  }
  function markup(t, btn) {
    const icon = S.WorldView.icon;
    const title = t('빛과 동공', 'Light and pupil');
    const link = 'aria-controls="hm-eye"';
    const option = (id) =>
      btn(
        'eye-' + id,
        t(id + ' 조건 보기', 'View ' + id),
        `<i aria-hidden="true"></i>
      <span><small>${id} · <span id="hm-eye-${id}-level"></span></small>
      <strong><span id="hm-eye-${id}-mm"></span> mm</strong>
      <small id="hm-eye-${id}-area"></small></span>`,
        '',
        `id="hm-eye-${id}" aria-pressed="false"`,
      );
    return (
      btn(
        'eye',
        title + ' (I)',
        icon('show', 17) + t('동공', 'Pupils') + ' <kbd>I</kbd>',
        'hm-glass',
        link + ' id="hm-eye-start"',
      ) +
      `
    <section id="hm-eye" hidden class="hm-glass" aria-label="${title}">
      <header><strong>${title}</strong>
       <span id="hm-eye-delta" aria-live="polite"></span>
       ${btn('eye-back', t('방 조도 비교로 돌아가기', 'Return to light comparison'), t('방 조도', 'Light'), '', 'id="hm-eye-back" hidden')}
       ${btn('eye-zoom', t('한쪽 눈 확대 또는 복원', 'Focus one eye or reset'), icon('lens', 16), '', 'id="hm-eye-zoom" aria-pressed="false"')}
       ${btn('eye-home', t('방의 모의 조도로 돌아가기', 'Use simulated room light'), icon('reset', 15) + t('현재 방', 'Room'))}
       ${btn('eye-close', t('동공 보기 닫기 (I)', 'Close pupil view (I)'), icon('close', 17))}
      </header>
      <div id="hm-eye-compare">
        <div id="hm-eye-cases">${option('A')}${option('B')}</div>
        <div id="hm-eye-controls">
          <div>
            <label for="hm-eye-slider" id="hm-eye-label">${t('조도', 'Light')}</label>
            <input id="hm-eye-slider" type="range" min="0" max="400" step="1"/>
            <label class="hm-eye-n"><input type="number" id="hm-eye-lux" min="1" max="10000" step="1" inputmode="numeric" aria-label="${t('가정한 조도', 'Assumed illuminance')}"/> lx</label>
          </div>
          <div>
            <label for="hm-eye-age">${t('나이', 'Age')}</label>
            <input type="range" min="20" max="80" id="hm-eye-age" step="1"/>
            <output for="hm-eye-age"></output>
          </div>
        </div>
      </div>
      <div class="hm-eye-note" id="hm-eye-series"><span id="hm-eye-room"></span><span>${t('양안 60° · 적응 후 추정', '60° · steady estimate')}</span>${btn('eye-screen', t('동공 4초 실험', 'Pupil experiment'), t('4초 실험', '4 s trial') + icon('arrow', 13))}</div>
      ${S.HomePupilScreen.markup(t, btn)}
    </section>`
    );
  }

  function create({ scope, t, signal, redraw, interactive, save }) {
    const panel = scope.querySelector('#hm-eye');
    const $ = (id) => scope.querySelector('#hm-eye-' + id);
    const task = S.HomePupilScreen.create({ panel, scope, t, signal, redraw, interactive, save });
    const slider = $('slider'),
      manual = $('lux'),
      age = $('age');
    const state = { A: 1, B: 1 };
    let selected = 'A',
      ambient = 1,
      years = 35;
    function update() {
      const estimates = { A: estimate(state.A, years), B: estimate(state.B, years) };
      for (const id of ['A', 'B']) {
        const { mm, area } = estimates[id];
        const describe = state[id] + ' lx · ' + mm.toFixed(2) + ' mm · ' + area.toFixed(2) + ' mm²';
        $(id).setAttribute('aria-label', id + ' · ' + describe);
        $(id).setAttribute('aria-pressed', String(selected === id));
        $(id).style.setProperty('--eye-r', (mm / 11.7) * 100 + '%');
        $(id + '-level').textContent = state[id] + ' lx';
        $(id + '-mm').textContent = mm.toFixed(2);
        $(id + '-area').textContent = area.toFixed(2) + ' mm²';
      }
      const change = Math.round((estimates.B.area / estimates.A.area - 1) * 100);
      $('delta').textContent = t('면적 ', 'Area ') + 'A→B ' + (change > 0 ? '+' : '') + change + '%';
      $('label').textContent = selected + ' ' + t('조도', 'light');
      $('room').textContent = t('방 모의 조도 ', 'Room estimate ') + ambient + ' lx';
      const current = state[selected];
      if (document.activeElement !== manual || manual.valueAsNumber !== current)
        manual.value = String(current);
      slider.value = String(Math.round(100 * Math.log10(current)));
      slider.setAttribute('aria-valuetext', current + ' lx');
      age.value = String(years);
      age.nextElementSibling.textContent = years + t('세', ' yr');
      panel.dataset.selected = selected;
      return estimates[selected].mm;
    }
    function choose(id) {
      selected = id;
      update();
      redraw();
    }
    function show(scene, options = {}) {
      // Use the same volume for the plan fallback as for the WebGL view.
      const light = S.HomeLight;
      const volume = Uint8Array.from(atob(light.volume), (c) => c.charCodeAt(0));
      const sun = S.HomeSun.position(scene.sunMinute ?? scene.minute, scene.sun);
      ambient = room(scene, light.grid, volume, S.HomeSun.daylight(sun.ray, scene.lights, scene.sky));
      const { values = [], age } = options;
      years = age ?? ageOf(scene);
      state.A = values.length === 2 ? values[0] : ambient;
      state.B = values.at(-1) ?? (ambient > 100 ? 10 : 800);
      panel.hidden = false;
      scope.dataset.eye = 'true';
      task.show(options.task);
      choose(values.length ? 'B' : 'A');
    }
    function hide() {
      if (panel.hidden) return;
      task.stop();
      panel.hidden = true;
      scope.dataset.eye = 'false';
      if (panel.contains(document.activeElement))
        scope.querySelector('#hm-surface').focus({ preventScroll: true });
    }
    function change(node, handler) {
      node.addEventListener(
        'input',
        () => {
          if (panel.hidden || !node.validity.valid || !Number.isInteger(node.valueAsNumber)) return;
          handler(node.valueAsNumber);
          update();
          interactive();
        },
        { signal },
      );
    }
    change(slider, (n) => {
      state[selected] = Math.round(10 ** (n / 100));
    });
    change(manual, (n) => {
      state[selected] = n;
    });
    change(age, (n) => {
      years = n;
    });
    manual.addEventListener(
      'blur',
      () => {
        manual.value = String(state[selected]);
      },
      { signal },
    );
    manual.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Enter') manual.blur();
      },
      { signal },
    );
    function place(portrait, w, h) {
      const card = panel.getBoundingClientRect(),
        rect = scope.getBoundingClientRect();
      const bar = scope.querySelector('.hm-top').getBoundingClientRect();
      const side = card.left - rect.left > w * 0.47;
      const frame = {
        top: bar.bottom - rect.top + 6,
        bottom: side ? 12 : h - (card.top - rect.top) + 7,
        right: side ? w - (card.left - rect.left) + 8 : 0,
      };
      $('zoom').setAttribute('aria-pressed', String(portrait.zoom >= 1.8));
      return { ...portrait, frame, pupilMM: task.active() ? task.mm : estimate(state[selected], years).mm };
    }
    return {
      show,
      hide,
      task,
      choose,
      place,
      get active() {
        return !panel.hidden;
      },
    };
  }
  S.HomePupil = Object.freeze({ sample, ageOf, estimate, room, reading, request, markup, create });
})(globalThis);

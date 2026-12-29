/* A local cutaway through the registered whole-body scene. Source
 * surface coordinates stay attached to their triangle as the body moves. */
(function (S) {
  'use strict';
  const { icon, btn } = S.WorldView,
    B = S.Body,
    C = S.DepthCatalog;
  const home = 'FJ2428';
  const active = (st) => st.studyMode === 'depth';
  const path = (hash) =>
    /^#world\/depth(?:\/(?:FJ[0-9]{1,6}M?|lung-(?:left|right)-(?:upper|middle|lower)))?$/.test(hash);
  const link = (st) => '#world/depth' + (st.depth?.address ? '/' + st.depth.address : '');
  const symbol = (n) => icon(n, 16);
  function trigger(t) {
    return btn(
      'dp-open',
      t('한 점에서 깊이별로 구조 보기', 'Explore surfaces along one line of sight'),
      symbol('targets') + '<span>' + t('깊이', 'Depth') + '</span>',
      'wdp-trigger',
    );
  }
  const action = (k, label, html = '', cls = '') => btn('dp-' + k, label, html, cls);
  function markup(t) {
    return `<div id="w-depth" hidden>
  <div id="wdp-head">
    <strong>${symbol('targets')}${t('깊이', 'Depth')}</strong>
    <select id="wdp-site" aria-label="${t('부위로 이동', 'Go to part')}"></select>
    ${action('search', t('구조 검색과 시간 비교', 'Search structures and compare times'), symbol('search'))}
    ${action('focus', t('전신과 선택 부위 전환', 'Switch between whole body and close-up'), symbol('human'))}
    ${action('motion', t('심박과 호흡 동작 재생 또는 정지', 'Play or pause heart and lung motion'), symbol('play'))}
    ${action('widen', t('화면 확장 또는 복귀', 'Toggle expanded view'), symbol('arrow'))}
    ${action('close', t('깊이 탐색 닫기', 'Exit depth view'), symbol('close'))}
  </div>
  <div id="wdp-field">
    <canvas id="wdp-overlay" aria-hidden="true"></canvas>
    <div id="wdp-compass" aria-hidden="true"></div>
    ${S.DepthReading.field(t)}
    <div id="wdp-hint"></div>
  </div>
  <div id="wdp-panel">
   <div id="wdp-name">
    <span id="wdp-ordinal"></span><b id="wdp-part"></b><em id="wdp-mm"></em>
    ${action('more', t('같은 시각에서 더 보기', 'Follow this system at the same time'), symbol('right'))}
   </div>
   <div id="wdp-nav">
    ${action('prev', t('앞쪽 구조', 'Toward viewer'), symbol('left'))}
    <div id="wdp-line"><canvas id="wdp-stops" aria-hidden="true"></canvas>
      <input id="wdp-position" type="range" min="0" max="1" step=".001" aria-label="${t('앞에서부터 구조 선택', 'Select a structure by depth')}">
    </div>
    ${action('next', t('뒤쪽 구조', 'Away from viewer'), symbol('right'))}
   </div>
   <div id="wdp-mode">
     ${action('outer', t('원본', 'Intact'))}
     ${action('cut', t('투시', 'Window'))}
     ${action('only', t('단독', 'Isolate'))}
     <span id="wdp-depth"></span>
     ${action('flip', t('반대편에서 보기', 'See the reverse side'), symbol('rotate') + '<span>' + t('반대편', 'Reverse') + '</span>')}
   </div>
  </div>
 </div>`;
  }
  function panel(t) {
    return `<header class="wdp-row"><strong>${t('한 점의 구조', 'Surface crossings')}</strong><time id="wdp-time"></time></header>
   <div id="wdp-query">
    ${symbol('search')}<input id="wdp-find" type="search" autocomplete="off" spellcheck="false" maxlength="72" placeholder="${t('부위 검색 · 이름, FMA, ID', 'Find by name, FMA or ID')}" aria-label="${t('전신 구조 찾기', 'Find an anatomical structure')}">
    ${action('clear', t('검색 지우기', 'Clear search'), symbol('close'))}
   </div>
   <div id="wdp-matches" hidden>
    <p class="wdp-row" id="wdp-count" role="status"></p>
    <div id="wdp-hits"></div>
    ${action('expand', t('더 보기', 'More results'))}
   </div>
   <div id="wdp-reading">
    <article>
      <small id="wdp-group"></small><b id="wdp-label"></b>
      <div id="wdp-id" class="wdp-row"></div>
      <label class="wdp-row" for="wdp-size">${t('투시 지름', 'Window diameter')}<span id="wdp-width"></span></label>
      <input type="range" id="wdp-size" min="30" max="310" step="1">
      <div class="wdp-row" id="wdp-tools">
       ${action('fit', t('선택에 맞춤', 'Fit part'), symbol('focus') + t('맞춤', 'Fit'))}
       ${action('atlas', t('3D 아틀라스에서 열기', 'Open in 3D atlas'), symbol('cube') + t('아틀라스', 'Atlas'))}
       ${action('csv', t('교차점 저장', 'Export crossings'), 'CSV')}
      </div>
    </article>
    ${btn('tidal-inside-lab', t('같은 시각에 기도 안쪽 보기', 'Enter airways at this time'), symbol('right') + t('한 호흡의 공기 추적', 'Follow air in this breath'), '', 'id="wdp-airway" hidden aria-haspopup="dialog"')}
    <div class="wdp-row" id="wdp-panels">
     ${action('graph', t('두 시각 비교', 'Compare times'))}
     ${action('list', t('깊이 순서', 'Near to far'), t('깊이 순서', 'Near to far') + ' <span id="wdp-total"></span>')}
    </div>
    ${S.DepthReading.board(t)}
    <div id="wdp-stack"></div>
    <p id="wdp-limit">${t('각 구조가 처음 나타난 위치를 첫 표면부터 잽니다. 기준 모형의 거리이며 실제 신체나 조직의 두께를 나타내지 않습니다.', 'Each depth is measured from the first surface to a structure’s first contact. These are reference mesh distances. They cannot measure personal anatomy or tissue thickness.')}</p>
   </div>`;
  }
  function create(host, st, actions) {
    const { t, ko, at, name } = st.l;
    const board = host.querySelector('#w-depthBoard'),
      root = host.querySelector('#w-depth');
    board.innerHTML = panel(t);
    const all = [root, board].flatMap((n) => [...n.querySelectorAll('[id^=wdp-]')]);
    const ui = Object.fromEntries(all.map((el) => [el.id.slice(4), el]));
    const tools = Object.fromEntries(
      [root, board].flatMap((n) =>
        [...n.querySelectorAll('[data-w^=dp-]')].map((el) => [el.dataset.w.slice(3), el]),
      ),
    );
    const print = (el, text) => {
      if (el.textContent !== text) el.textContent = text;
    };
    const press = (el, value) => el.setAttribute('aria-pressed', String(value));
    const title = (p) => (ko ? p.ko : p.name);
    const whole = [0, 0.86, 0];
    const dim = (mm) => mm.toFixed(1) + ' mm';
    const basis = () => B.frame({ ...st.view, x: 0, y: 0, zoom: 1 }, 0.795, 1.825);
    const current = () => st.result.current;
    const reading = S.DepthReading.create(st, actions, ui, tools, context);
    const target = () => rows[which];
    let ray = null,
      rows = [],
      which = 0,
      frame = null;
    let head = 0,
      foot = 0,
      stamp = '',
      scene = null,
      mark = '',
      display = '',
      feature = '',
      points = [],
      resultLimit = 24;
    let note = '',
      noticeUntil = 0,
      previous = '',
      initialized = false;
    function notice(text) {
      note = text;
      noticeUntil = performance.now() + 2400;
    }
    function choose(i, adopt = true) {
      if (i < 0 || i >= rows.length) return;
      which = i;
      if (adopt) st.depth.anchor = target().anchor;
      stamp = mark = feature = '';
    }
    function rescan(axis, q, key) {
      const stack = ray.through(axis, q);
      if (!stack.length) return false;
      rows = stack;
      let i = rows.findIndex((hit) => hit.part.key === key);
      if (i < 0) i = rows.findIndex((hit) => hit.part.layer !== 0);
      choose(Math.max(0, i));
      return true;
    }
    function fit(full = false, orient = false) {
      const d = st.depth,
        item = target();
      if (!d) return;
      const selected = item ? C.preset(item.part) : null;
      if (orient && selected) d.diameter = selected.diameter;
      d.full = full;
      if (!full) d.span = d.diameter * 0.00175;
      st.view = {
        x: 0,
        y: 0,
        zoom: 1,
        yaw: orient && selected ? selected.yaw : st.view.yaw,
        pitch: orient ? 0 : st.view.pitch,
      };
      st.pan = false;
      mark = '';
    }
    function aim(key, sight = null) {
      const part = B.anatomy().ranges.get(key);
      if (!part) return false;
      const camera = C.preset(part);
      if (sight) {
        st.view = { x: 0, y: 0, zoom: 1, yaw: sight.yaw, pitch: sight.pitch };
        const axis = basis();
        if (ray.through(axis, sight.xyz, key).length && rescan(axis, sight.xyz, key)) {
          st.depth.diameter = camera.diameter;
          st.depth.fromTap = true;
          fit();
          return true;
        }
      }
      st.view = { x: 0, y: 0, zoom: 1, yaw: camera.yaw, pitch: 0 };
      const f = basis(),
        p = ray.aim(f, key);
      if (!p || !rescan(f, p, key)) return false;
      fit(false, true);
      return true;
    }
    function find() {
      const q = ui.find.value.trim();
      ui.reading.hidden = !!q;
      ui.matches.hidden = !q;
      tools.clear.hidden = !q;
      if (!q) {
        ui.hits.replaceChildren();
        points = [];
        return;
      }
      points = C.search(q);
      print(ui.count, t('검색 결과 ' + points.length + '개', points.length + ' results'));
      tools.expand.hidden = points.length <= resultLimit;
      ui.hits.replaceChildren(
        ...points.slice(0, resultLimit).map((part, i) => rowButton(part, 'find-' + i, part.key)),
      );
    }
    function rowButton(part, command, metric) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.w = 'dp-' + command;
      b.innerHTML = '<i></i><span></span><small></small>';
      b.children[0].style.background = B.colors[part.layer];
      b.children[1].textContent = title(part);
      b.children[2].textContent = metric;
      b.title = [title(part), part.key, part.fma].filter(Boolean).join(' · ');
      return b;
    }
    // An ordinal step must also reach nearly coincident contacts.
    ui.position.addEventListener('keydown', (event) => {
      const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };
      if (!step[event.key]) return;
      event.preventDefault();
      event.stopPropagation();
      actions.command(step[event.key] < 0 ? 'dp-prev' : 'dp-next');
    });
    ui.find.addEventListener('input', () => {
      resultLimit = 24;
      find();
    });
    ui.find.addEventListener('keydown', (event) => {
      if (event.isComposing) return;
      if (event.key === 'Escape' || (event.key === 'Enter' && points.length)) {
        event.preventDefault();
        event.stopPropagation();
        actions.command(event.key === 'Enter' ? 'dp-find-0' : 'dp-clear');
      }
    });

    function open(picked = null, resume = false, sight = null, reading = null) {
      actions.play(false);
      const bookmark = resume ? st.depthBookmark : null;
      st.depthBookmark = null;
      const key = B.anatomy().ranges.has(picked) ? picked : home;
      const original = st.motion;
      st.motion = false;
      st.studyMode = 'depth';
      st.labels = true;
      st.tall = false;
      st.pan = false;
      if (bookmark) {
        st.depth = { ...bookmark.depth, original };
        st.view = { ...bookmark.view };
        st.beat = bookmark.beat;
        st.breath = bookmark.breath;
      } else {
        if (sight) {
          st.beat = sight.beat;
          st.breath = sight.breath;
        }
        st.depth = {
          original,
          context: Object.hasOwn(S.Dynamics.metrics, reading)
            ? { key, signal: reading === 'bladder' ? 'stored' : reading }
            : null,
          sight: sight ? { xyz: sight.xyz, yaw: sight.yaw, pitch: sight.pitch } : null,
          address: picked === key ? key : '',
          pending: key,
          full: false,
          diameter: 190,
          span: 0.3325,
          mode: 'cut',
          anchor: null,
        };
      }
      rows = [];
      which = 0;
      stamp = mark = display = feature = previous = '';
      note = '';
      ui.find.value = '';
      find();
    }
    function close() {
      reading.reset();
      st.motion = st.depth.original;
      st.depth = null;
      root.hidden = board.hidden = true;
      rows = [];
      frame = scene = null;
      stamp = mark = display = feature = previous = '';
      note = '';
    }
    function go(key) {
      if (!B.anatomy().ranges.has(key)) return false;
      const d = st.depth;
      st.motion = false;
      d.address = key;
      d.pending = key;
      d.anchor = null;
      if (d.mode === 'outer') d.mode = 'cut';
      ui.find.value = '';
      find();
      return true;
    }
    function list() {
      const item = target();
      if (!item) return;
      const p = item.part,
        mode = st.depth.mode;
      const key = rows.map((x) => x.part.id).join(',');
      if (key !== display) {
        display = key;
        ui.stack.replaceChildren(...rows.map((r, i) => rowButton(r.part, 'row-' + r.part.id, dim(r.mm))));
      }
      for (const [i, b] of [...ui.stack.children].entries()) {
        press(b, i === which);
        print(b.lastElementChild, dim(rows[i].mm));
      }
      const count = String(rows.length);
      print(ui.total, '(' + count + ')');
      const text = title(p),
        read = dim(item.mm);
      print(ui.ordinal, which + 1 + ' / ' + rows.length);
      print(ui.part, text);
      ui.part.title = text;
      print(ui.mm, read);
      print(ui.label, text);
      print(ui.id, [p.key, p.fma].filter(Boolean).join(' · '));
      print(
        ui.group,
        name(B.keys[p.layer]) +
          '   ·   ' +
          t(
            '표면 접점 ' + item.distances.length + '곳',
            item.distances.length + (item.distances.length === 1 ? ' contact' : ' contacts'),
          ),
      );
      const first =
        rows[0].part.group === 'skin' ? t('피부부터 ', 'From skin ') : t('첫 표면부터 ', 'From front ');
      ui.mm.title = first + read;
      print(ui.depth, first + read);
      tools.prev.disabled = which === 0;
      tools.next.disabled = which === rows.length - 1;
      for (const k of ['outer', 'cut', 'only']) press(tools[k], k === mode);
      press(tools.focus, st.depth.full);
      press(tools.motion, st.motion);
      if (tools.motion.dataset.on !== String(st.motion)) {
        tools.motion.dataset.on = String(st.motion);
        tools.motion.innerHTML = symbol(st.motion ? 'pause' : 'play');
      }
      ui.size.value = st.depth.diameter;
      print(ui.width, st.depth.diameter + ' mm');
      ui.size.setAttribute('aria-valuetext', ui.width.textContent);
      ui.size.disabled = mode === 'outer';
      const last = rows.at(-1).mm;
      ui.position.disabled = rows.length < 2 || last === 0;
      ui.position.value = last ? item.mm / last : 0;
      ui.position.setAttribute('aria-valuetext', text + ' · ' + first + read);
      if (previous !== p.key) {
        previous = p.key;
        ui.airway.hidden = p.layer !== 5;
        ui.airway.dataset.lobe = ['lung-right-upper', 'lung-right-middle', 'lung-right-lower',
          'lung-left-upper', 'lung-left-lower'].indexOf(p.key);
        const preset = C.sites.some(([k]) => k === p.key);
        ui.site.options[0].textContent = preset ? t('부위로 이동', 'Go to part') : text;
        ui.site.value = preset ? p.key : '';
        ui.site.title = text;
        const label = C.inspect(p, t)[1];
        tools.more.textContent = label;
        tools.more.insertAdjacentHTML('beforeend', symbol('right'));
        tools.more.setAttribute('aria-label', label + ' · ' + tools.more.title);
      }
    }
    function tick() {
      const on = active(st);
      root.hidden = board.hidden = !on;
      if (!on) return;
      const d = st.depth;
      if (!initialized) {
        ui.site.replaceChildren(new Option('', ''), ...C.sites.map(([k, a, b]) => new Option(t(a, b), k)));
        ui.site.options[0].disabled = true;
        initialized = true;
        tools.clear.hidden = true;
      }
      if (!d) return;
      ray ??= S.BodyRay.build();
      const volume = reading.time(),
        tidal = current().data.tidal[st.minute];
      const clock = [st.beat, st.breath, tidal, volume].join('/');
      if (clock !== stamp) {
        ray.set(st.beat, st.breath, tidal, volume);
        stamp = clock;
      }
      if (d.pending) {
        if (!aim(d.pending, d.sight)) {
          d.address = '';
          aim(home);
          actions.layersChanged();
        }
        d.pending = d.sight = null;
      }
      const key = [clock, st.view.yaw, st.view.pitch].join('/');
      if (key !== mark || !rows.length) {
        const pin = d.anchor;
        const q = pin && ray.point(pin);
        if (!q || !rescan(basis(), q, pin.key)) {
          if (!aim(pin?.key)) aim(home);
        } else if (pin.key === target().part.key) d.anchor = pin;
        stamp = clock;
        mark = key;
      }
      press(tools.widen, st.expanded);
      print(ui.time, at(current().start, st.minute));
      const item = target();
      const viewKey = [mark, which, rows.length, d.diameter, d.full, d.mode, st.motion].join('/');
      if (viewKey !== feature) {
        list();
        feature = viewKey;
      }
      head = ui.field.offsetTop;
      foot = root.clientHeight - ui.field.clientHeight - head;
      const part = item.part;
      press(tools.list, !!d.list);
      press(tools.graph, !d.list);
      ui.stack.hidden = ui.limit.hidden = !d.list;
      ui.signal.hidden = !!d.list;
      reading.sync(part, ray);
      const plain = d.mode === 'outer';
      // No anatomical reveal or signal wash inside the window.
      scene = {
        depthRay: ray,
        bladder: volume,
        levels: [0.53, 0.93, 0.93, 0.95, 0.98, 0.96, 0.99, 0.98],
        reveal: false,
        pose: null,
        focus: plain ? -1 : part.layer,
        part: plain ? 0 : part.id,
        effects: [0, 0, 0, 0, 0, 0, 0, 0],
        window3d: plain
          ? null
          : { point: item.point, radius: d.diameter / 2000, id: part.id, solo: d.mode === 'only' },
      };
    }
    function centerY(h) {
      return (h + head - foot) / 2;
    }
    function camera(w, h) {
      const d = st.depth,
        v = st.view;
      if (!d || !target()) return v;
      const where = d.full ? whole : target().point;
      const [x, y] = basis().project(where);
      const height = Math.max(20, h - head - foot - 8);
      const scale =
        v.zoom * (d.full ? Math.min((w - 8) / 0.78, height / 1.81) : Math.min(w - 10, height) / d.span);
      return {
        ...v,
        x: v.x + 0.795 / 2 - x,
        y: v.y + y - 1.825 / 2 + (foot - head) / (2 * scale),
        zoom: scale / Math.min(w / 0.795, h / 1.825),
      };
    }
    function context(canvas) {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return null;
      const r = Math.min(2, devicePixelRatio || 1);
      const W = Math.round(w * r),
        H = Math.round(h * r);
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
      const g = canvas.getContext('2d');
      g.setTransform(W / w, 0, 0, H / h, 0, 0);
      g.clearRect(0, 0, w, h);
      return { g, w, h };
    }

    function annotate(f) {
      if (!active(st) || !target()) return;
      frame = f;
      const box = context(ui.overlay);
      if (!box) return;
      const { g, w, h } = box;
      const d = st.depth,
        item = target();
      const [x, yy] = f.project(item.point),
        y = yy - head,
        r = (d.diameter * f.scale) / 2000;
      const full = d.full;
      const ring = d.mode !== 'outer';
      const ax = Math.min(w - 10, Math.max(10, x)),
        ay = Math.min(h - 10, Math.max(10, y));
      const off = x !== ax || y !== ay;
      function line(a, b, c, k, color, l = 1) {
        g.beginPath();
        g.moveTo(a, b);
        g.lineTo(c, k);
        g.strokeStyle = color;
        g.lineWidth = l;
        g.stroke();
      }
      function circle(x, y, r, color, l = 1) {
        g.strokeStyle = color;
        g.lineWidth = l;
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.stroke();
      }
      if (ring && r > 3) {
        const shade = g.createRadialGradient(x, y, 0, x, y, Math.max(r * 1.62, Math.max(w, h) * 0.56));
        const ratio = r / Math.max(r * 1.62, Math.max(w, h) * 0.56);
        shade.addColorStop(Math.max(0, ratio - 0.04), '#08132000');
        shade.addColorStop(ratio, '#03121f46');
        shade.addColorStop(1, full ? '#0a142118' : '#03101d88');
        g.fillStyle = shade;
        g.fillRect(0, 0, w, h);
        circle(x, y, r, '#031523c8', 3.8);
        circle(x, y, r + 0.2, '#89ebde', 1.35);
        if (r > 47) {
          circle(x, y, r + 9, '#a5f2e644', 0.75);
          for (let j = 0; j < 72; j++) {
            const a = Math.cos((j * Math.PI) / 36),
              b = Math.sin((j * Math.PI) / 36),
              strong = j % 9 === 0;
            const k = r + (strong ? 14 : 7);
            line(
              x + (r + 4) * a,
              y + (r + 4) * b,
              x + k * a,
              y + k * b,
              strong ? '#bdfff4' : '#ade2ec84',
              strong ? 1.7 : 1,
            );
          }
        }
      }
      reading.annotate(g, f, w, h, head);
      g.shadowColor = '#071623';
      g.shadowBlur = 4;
      for (const k of [-1, 1]) {
        line(ax + k * 5, ay, ax + k * 14, ay, '#faffef', 1.6);
        line(ax, ay + k * 5, ax, ay + k * 14, '#faffef', 1.6);
      }
      circle(ax, ay, 2.6, '#faffde', 1.2);
      g.shadowBlur = 0;
      const legend = [1, 2, 5, 10, 20, 50, 100, 200, 500]
        .filter((n) => (n * f.scale) / 1000 < Math.min(w * 0.2, 86))
        .at(-1);
      if (legend && h > 125) {
        const n = (legend * f.scale) / 1000,
          a = 15,
          b = h - 13;
        g.strokeStyle = '#deeff7';
        g.shadowBlur = 3;
        g.shadowColor = '#03121f';
        line(a, b, a + n, b, '#deeff7', 1.6);
        line(a, b - 4, a, b + 2, '#deeff7', 1.6);
        line(a + n, b - 4, a + n, b + 2, '#deeff7', 1.6);
        g.font = '600 11px system-ui';
        g.fillStyle = '#e9f5fb';
        g.fillText(legend + ' mm', a, b - 8);
      }
      const dir = angle(f.m);
      print(ui.compass, dir);
      print(
        ui.hint,
        performance.now() < noticeUntil
          ? note
          : off
            ? t('맞춤으로 복귀', 'Fit to recenter')
            : t('몸을 눌러 위치 이동', 'Tap the body to retarget'),
      );
      const bar = context(ui.stops);
      if (!bar) return;
      const p = bar.g,
        mid = bar.h / 2,
        span = Math.max(0.01, rows.at(-1).mm);
      const at = (i) => 8 + ((bar.w - 16) * rows[i].mm) / span;
      p.lineCap = 'round';
      p.lineWidth = 3;
      p.beginPath();
      p.moveTo(8, mid);
      p.lineTo(bar.w - 8, mid);
      p.strokeStyle = '#395d71';
      p.stroke();
      p.beginPath();
      p.moveTo(8, mid);
      p.lineTo(at(which), mid);
      p.strokeStyle = '#63c9bd';
      p.stroke();
      for (let i = 0; i < rows.length; i++) {
        if (i === which) continue;
        const q = at(i);
        p.lineWidth = 2.6;
        p.strokeStyle = B.colors[rows[i].part.layer];
        p.beginPath();
        p.moveTo(q, mid - 5);
        p.lineTo(q, mid + 5);
        p.stroke();
      }
      p.beginPath();
      p.arc(at(which), mid, 6, 0, Math.PI * 2);
      p.strokeStyle = '#bff9ea';
      p.lineWidth = 2;
      p.fillStyle = '#0d2537';
      p.fill();
      p.stroke();
      p.beginPath();
      p.arc(at(which), mid, 2, 0, Math.PI * 2);
      p.fillStyle = '#85efdb';
      p.fill();
    }
    function angle(m) {
      const axes = [
        [t('왼쪽', 'Left'), t('오른쪽', 'Right')],
        [t('아래', 'Below'), t('위', 'Above')],
        [t('앞', 'Front'), t('뒤', 'Back')],
      ];
      const all = [m[2], m[5], m[8]];
      return all
        .map((v, i) => [Math.abs(v), axes[i][Number(v < 0)]])
        .sort((a, b) => b[0] - a[0])
        .filter((r) => r[0] > 0.28)
        .map((q) => q[1])
        .join(' · ');
    }

    function locate(x, y, hit) {
      if (!frame || !active(st)) return false;
      const q = S.BodyRay.onRay(frame, x, y);
      if (!rescan(frame, q, hit?.key)) {
        notice(t('몸의 표면을 눌러 주세요', 'Tap on a surface'));
        return false;
      }
      const item = target();
      st.depth.address = item.part.key;
      // Keep the tapped pixel stationary. The shared camera can subsequently
      // reframe it, while depth changes along this same line stay centered.
      if (!st.depth.full) {
        st.view.x = (x - frame.width / 2) / frame.scale;
        st.view.y = (centerY(frame.height) - y) / frame.scale;
      }
      st.motion = false;
      actions.layersChanged();
      return true;
    }
    function save() {
      const live = reading.info();
      const records = [
        [
          'atlas_id',
          'fma',
          'layer',
          'minute',
          'from_nearest_mm',
          'contacts',
          'x_mm',
          'y_mm',
          'z_mm',
          'selected',
          'yaw_rad',
          'pitch_rad',
          'beat_phase',
          'breath_phase',
          'window_mm',
          'view',
          'selected_signal',
          'value',
          'unit',
          'reference_minute',
          'reference_value',
          'before_void',
          'reference_before_void',
          'bladder_ml',
          'reference_bladder_ml',
          'reference_beat',
          'reference_breath',
          'max_vertex_shift_mm',
          'motion_sources',
          'signal_scope',
        ],
      ];
      for (const [i, row] of rows.entries()) {
        records.push([
          row.part.key,
          row.part.fma,
          B.keys[row.part.layer],
          st.minute,
          row.mm,
          row.distances.length,
          ...row.point.map((z) => z * 1000),
          Number(i === which),
          st.view.yaw,
          st.view.pitch,
          st.beat,
          st.breath,
          st.depth.diameter,
          st.depth.mode,
          ...(i === which
            ? [
                live.key,
                live.current,
                live.unit,
                live.ref.t,
                live.prior,
                +live.at.pre,
                +live.ref.pre,
                live.volume,
                live.ref.volume,
                live.ref.beat,
                live.ref.breath,
                live.movementMm,
                live.changes.join('+'),
                live.scope,
              ]
            : Array(14).fill('')),
        ]);
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(
        new Blob([records.map((r) => r.join(',')).join('\n') + '\n'], { type: 'text/csv;charset=utf-8' }),
      );
      a.download = 'body-depth-' + target().part.key + '-' + st.minute + '.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
    function command(key) {
      if (!active(st)) return false;
      const d = st.depth,
        p = target()?.part;
      if (key === 'home') key = 'dp-fit';
      if (key === 'motion') key = 'dp-motion';
      if (!key.startsWith('dp-') || !p) return false;
      const k = key.slice(3);
      if (reading.command(k)) return true;
      if (k === 'list' || k === 'graph') {
        d.list = k === 'list';
        return true;
      }
      if (k === 'back' && d.mode === 'only') d.mode = 'cut';
      else if (k === 'close' || k === 'back') actions.command('preset-state');
      else if (k === 'widen') actions.command('expand');
      else if (k === 'fit') fit(false, true);
      else if (k === 'focus') fit(!d.full);
      else if (k === 'motion') st.motion = !st.motion;
      else if (['only', 'cut', 'outer'].includes(k)) d.mode = k;
      else if (k === 'flip') {
        st.view.yaw = (st.view.yaw + Math.PI) % (2 * Math.PI);
        st.view.pitch = -st.view.pitch;
        st.view.x = st.view.y = 0;
      } else if (k === 'prev' || k === 'next' || k.startsWith('row-')) {
        const j =
          k === 'next'
            ? which + 1
            : k === 'prev'
              ? which - 1
              : rows.findIndex((r) => r.part.id === Number(k.slice(4)));
        choose(j);
        st.motion = false;
        d.address = target().part.key;
        actions.layersChanged();
      } else if (k === 'csv') save();
      else if (k === 'clear') {
        ui.find.value = '';
        find();
        ui.find.focus({ preventScroll: true });
      } else if (k === 'expand') {
        resultLimit += 32;
        find();
      } else if (k.startsWith('find-')) {
        if (go(points[Number(k.slice(5))]?.key)) {
          actions.layersChanged();
          board.parentElement.scrollTop = 0;
          ui.site.focus({ preventScroll: true });
        }
      } else if (k === 'atlas')
        location.hash = p.key.startsWith('lung-') ? 'lungs' : p.group === 'skin' ? 'atlas' : p.key;
      else if (k === 'more') {
        const next = C.inspect(p, t)[0];
        if (next !== 'absorption-lab') {
          st.depthBookmark = { depth: { ...d }, view: { ...st.view }, beat: st.beat, breath: st.breath };
          if (next.startsWith('digest-')) actions.command('preset-digest');
        }
        actions.command(next);
      } else return false;
      return true;
    }
    function slider(el) {
      if (!active(st)) return false;
      if (reading.slider(el)) return true;
      if (el === ui.size) st.depth.diameter = el.valueAsNumber;
      else if (el === ui.site) go(el.value);
      else if (el === ui.position) {
        const m = el.valueAsNumber * rows.at(-1).mm;
        let j = 0;
        for (let i = 1; i < rows.length; i++) if (Math.abs(rows[i].mm - m) < Math.abs(rows[j].mm - m)) j = i;
        choose(j);
        st.motion = false;
        st.depth.address = target().part.key;
      } else return false;
      actions.layersChanged();
      return true;
    }
    function advance(dt) {
      const data = current().data,
        m = st.minute;
      st.beat = (st.beat + (dt * data.hr[m]) / 180) % 1;
      st.breath = (st.breath + (dt * data.breaths[m]) / 180) % 1;
      return false;
    }
    return {
      open,
      close,
      command,
      slider,
      locate,
      tick,
      annotate,
      advance,
      camera,
      centerY,
      fit: () => fit(!st.depth.full),
      dual: () => false,
      bodyAt: () => false,
      center: () => target()?.point,
      centerX: (w) => w / 2,
      options: () => (active(st) && scene ? scene : {}),
      info: () =>
        active(st) && target()
          ? {
              minute: st.minute,
              live: reading.info(),
              mode: st.depth.mode,
              full: st.depth.full,
              diameter: st.depth.diameter,
              key: target().part.key,
              which,
              depth: target().mm,
              anchor: { ...st.depth.anchor },
              fromTap: !!st.depth.fromTap,
              point: target().point,
              pitch: st.view.pitch,
              hit: frame?.project(target().point),
              motion: st.motion,
              beat: st.beat,
              breath: st.breath,
              angle: st.view.yaw,
              size: [root.clientWidth, root.clientHeight, head, foot],
              siteCount: ray.size,
              rows: rows.map((row) => [row.part.key, row.mm, row.distances.length]),
            }
          : null,
      dispose() {
        reading.reset();
        ray = frame = scene = null;
        rows = [];
      },
    };
  }
  S.DepthView = Object.freeze({ active, link, path, trigger, markup, create });
})(globalThis.HWMStudio);

/* The whole body and the millimetre cutaway share one second clock.
 * Only the two ureter paths encode a position in transit. Upstream
 * sparks indicate direction, with no claim of tracking molecules. */
(function (S) {
  'use strict';
  const D = S.JetDraw,
    B = S.Body;
  const { clip, colors, sides } = D;
  const home = (mode) => ({
    ...B.initialView(),
    mode,
    ...(mode === 'bite'
      ? { yaw: 1.75, pitch: -0.046 }
      : mode === 'passage'
        ? { yaw: 0.305, pitch: -0.133 }
        : mode === 'mouth'
          ? { yaw: 1.43, pitch: -0.206 }
          : {}),
  });
  const amber = '#ffcd7b',
    ice = '#afeee7';
  function world(p, pose) {
    return pose ? S.ReachRig.point(pose.bones.subarray(0, 8), p) : p;
  }
  function view(v, w, h, pose, path) {
    if (path?.cue?.key === 'reach') return S.JetTour.reach(v, w, h, pose, path.cue);
    v = S.JetTour.lens(v, path?.cue);
    if (v.mode === 'passage') return S.JetBolus.camera(v, w, h, pose, path);
    const pelvic = v.mode === 'tract',
      close = pelvic || v.mode === 'digest' || v.mode === 'circulation';
    const bite = v.mode === 'bite',
      inside = v.mode === 'mouth';
    const seated = path?.inspect && !close ? clip(pose?.seated || 0, 0, 1) : 0;
    const riding = pose?.riding && !bite && !inside && !close;
    if (riding) v = { ...v, yaw: v.yaw + 0.925, pitch: v.pitch - 0.08 };
    if (seated && !bite && !inside) v = { ...v, yaw: v.yaw + 0.26 * seated, pitch: v.pitch - 0.068 * seated };
    const teeth = inside && path?.dental;
    if (teeth) v = { ...v, yaw: v.yaw - 0.66, pitch: v.pitch - 0.11 };
    const center = inside
      ? S.GaitRig.point(pose.bones.subarray(16, 24), [0, 1.54, teeth ? 0.046 : 0.052])
      : bite
        ? [0, 1.147, -0.304]
        : close
          ? world([0, pelvic ? 1.006 : path && v.mode === 'digest' ? 1.04 : 1.12, 0], pose)
          : seated
            ? [0, 0.86 - 0.17 * seated, -0.08 * seated]
            : [0, 0.86, 0];
    const scale0 = Math.min(w / 0.795, h / 1.825);
    const scale =
      v.zoom *
      (bite || inside
        ? Math.min((w - 28) / (bite ? 0.402 : teeth ? 0.155 : 0.165), (h - 30) / (bite ? 0.45 : 0.171))
        : close
          ? path
            ? Math.min((w - 30) / 0.437, (h - 27) / (pelvic ? 0.47 : v.mode === 'digest' ? 0.5 : 0.6))
            : Math.min((w - 18) / 0.54, (h - 18) / (pelvic ? 0.63 : 0.78))
          : seated
            ? (1 - seated) * scale0 * 0.965 + seated * Math.min((w - 20) / 0.91, (h - 21) / 1.42)
            : riding
              ? Math.min(w / 1.237, h / 2.025)
              : scale0 * 0.965);
    const basis = B.frame({ ...v, x: 0, y: 0, zoom: 1 }, 0.795, 1.825);
    const [x, y] = basis.project(center);
    return { ...v, x: v.x + 0.795 / 2 - x, y: v.y + y - 1.825 / 2, zoom: scale / scale0 };
  }
  function liveBody(host, refresh) {
    return B.create(host, {
      studio: true,
      thorax: true,
      tract: true,
      digestive: true,
      rig: S.ReachRig,
      pixels: 694000,
      motionPixels: 92000,
      fallback: () => refresh(),
    });
  }
  function badge(d, c, center, line, isRight, level, hue, system) {
    const [x, y] = center,
      w = d.cam.width,
      h = d.cam.height;
    if (x < 1 || x > w - 1 || y < 9 || y > h - 14 || w < 195 || h < 130) return;
    const [name, value] = line;
    const compact = w < 319 || h < 266;
    const font = 'system-ui,sans-serif',
      size = compact ? 10 : d.immersive && w >= 600 ? 13.5 : 11.5;
    c.font = '600 ' + size + 'px ' + font;
    const width = Math.max(c.measureText(name).width, c.measureText(value).width) + 17;
    const top = clip(h * level, compact ? 52 : 65, h - (isRight ? 61 : 34));
    const pad = d.immersive
      ? Math.max(9, w * 0.5 - width - (d.view.mode === 'state' ? 0.336 : 0.545) * h * d.view.zoom)
      : 9;
    const left = isRight ? w - width - pad : pad,
      edge = isRight ? left : left + width;
    const gap = compact ? 16 : d.immersive && w >= 600 ? 24 : 19;
    if (Math.abs(edge - x) < 10 && Math.abs(top - y) < gap + 7) return;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo((x + edge) / 2, top);
    c.lineTo(edge, top);
    c.strokeStyle = '#04111dbc';
    c.lineWidth = 3;
    c.stroke();
    c.strokeStyle = hue + 'bd';
    c.lineWidth = 1;
    c.stroke();
    c.fillStyle = hue;
    c.beginPath();
    c.arc(x, y, 3, 0, 2 * Math.PI);
    c.fill();
    c.strokeStyle = '#182431';
    c.stroke();
    c.fillStyle = '#051623eb';
    c.strokeStyle = hue + '5f';
    c.beginPath();
    c.roundRect(left, top - gap, width, gap * 2, 7);
    c.fill();
    c.stroke();
    c.textAlign = 'center';
    c.fillStyle = '#d1e2ec';
    c.fillText(name, left + width / 2, top - gap * 0.38);
    c.fillStyle = hue;
    c.fillText(value, left + width / 2, top + gap * 0.39);
    for (const point of [
      [x, y],
      [left + width / 2, top],
      [edge, top],
    ])
      d.hits.push({ x: point[0], y: point[1], system });
  }
  // The projection, zoom and ground contact come from this exact frame.
  // Small, translucent contact pools live behind the transparent atlas.
  function shadows(cam, pose, offset = 0) {
    const { scale, project, m } = cam;
    if (m[4] <= 0 || m[5] < -0.15 || !pose?.markers?.length) return [];
    const shades = [];
    const floor = (p, r, strength, tint = '0,6,13') => {
      const [x, y] = project([p[0], 0, p[2]]);
      const a = Math.min(0.85, strength);
      const u = scale * r,
        v = Math.max(2, u * (0.13 + Math.abs(m[5]) * 0.91));
      shades.push(
        'radial-gradient(ellipse ' +
          u +
          'px ' +
          v +
          'px at ' +
          (x + offset) +
          'px ' +
          y +
          'px, rgba(' +
          tint +
          ',' +
          a +
          '),rgba(' +
          tint +
          ',0))',
      );
    };
    if (pose.seated != null && pose.props) {
      const P = S.ReachProps;
      const base = S.ReachRig.point(pose.bones.subarray(P.still * 8, P.still * 8 + 8), P.dayBase);
      floor(base, 0.32, 0.8);
      floor(base, 0.53, 0.27, '45,108,121');
    }
    for (const leg of pose.markers) {
      const { ankle, ball } = leg;
      if (!ankle || !ball) continue;
      const distance = Math.max(0, Math.min(ankle[1] - 0.077, ball[1] - 0.026));
      const weight = 1 / (1 + distance * 19);
      floor(ankle, 0.113 + distance, 0.82 * weight);
      floor(ball, 0.112 + distance, 0.76 * weight);
      floor(ball, 0.3, 0.2 * weight, '67,153,160');
    }
    return shades;
  }
  function ground(d, pose) {
    d.host.style.backgroundImage = shadows(d.cam, pose).join(',');
  }
  function overlay(d, l, row, scene, o) {
    const M = S.OralMap,
      { mode } = d.view,
      { t } = l;
    const { cam } = d,
      { width: w, height: h, project } = cam;
    d.hits = [];
    d.immersive = !!o.journey?.inspect;
    const c = D.init(d.hud, w, h, o.capture ? 3 : 2);
    if (
      !o.marks ||
      ['mouth', 'bite'].includes(mode) ||
      (o.journey?.inspect && ['muscle', 'skeleton'].includes(mode))
    )
      return;
    const { q, trace } = o,
      pose = row.pose;
    if (o.journey?.bolus) return S.JetBolus.mark(d, c, pose, o.journey, t, badge);
    const screen = (p) => project(world(p, pose));
    const pathPoint = (k, u) => screen(scene[k].locate(u).p.map((x) => x * 0.001));
    const seeUrine = !['circulation', 'digest'].includes(mode);
    const showGut = mode === 'state' || mode === 'digest';
    const showBlood = ['state', 'circulation', 'tract'].includes(mode);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (trace && q.consumed) {
      const { part, label } = trace.v.source,
        i = Math.min(trace.v.source.n, 1 + Math.floor(o.at / 60));
      const routes = M.lines();
      const scale = clip(Math.sqrt(cam.scale / 607), 0.82, 1.66);
      const flows = [
        ['intake', showGut && part.consumed[i] > part.consumed[i - 1] ? 1 : 0],
        ['portal', showGut && label[i] > 0 ? 1 : 0],
        ['aorta', showBlood ? q.bloodShare : 0],
        ...sides.map((k) => [k, showBlood ? q.bloodShare : 0]),
      ];
      for (const [key, value] of flows) {
        if (!(value > 1e-9 && routes[key]?.length)) continue;
        const points = routes[key].map(screen);
        if (o.journey?.age && mode === 'circulation')
          S.JetAges.paint(c, points, o.journey.age.share, o.at, scale);
        else M.route(c, points, value, (o.at * 0.65) % 1, scale);
      }
    }
    if (seeUrine) {
      for (const k of sides) {
        if (mode === 'tract' || mode === 'state') {
          c.beginPath();
          for (let i = 0; i <= 72; i++) {
            const [x, y] = pathPoint(k, i / 72);
            c.lineTo(x, y);
          }
          c.strokeStyle = colors[k] + '9e';
          c.lineWidth = 1.4;
          c.stroke();
        }
        for (const a of scene.f[k].active) {
          const { pulse } = a,
            sideColor = colors[k],
            part = trace?.tag[k].pulses[pulse.index];
          const f = part && pulse.mg > 0 ? clip(part.mg / pulse.mg, 0, 1) : 0;
          const [x, y] = pathPoint(k, (a.back + a.front) * 0.5);
          const r = clip(cam.scale / 97, 3.8, 8.5),
            glow = c.createRadialGradient(x, y, 0, x, y, 3 * r);
          glow.addColorStop(0, sideColor);
          glow.addColorStop(1, sideColor + '00');
          c.beginPath();
          c.arc(x, y, 3 * r, 0, Math.PI * 2);
          c.fillStyle = glow;
          c.fill();
          c.beginPath();
          c.arc(x, y, r, 0, Math.PI * 2);
          c.fillStyle = '#10202e';
          c.fill();
          c.strokeStyle = sideColor;
          c.lineWidth = 1.3;
          c.stroke();
          if (f) {
            c.beginPath();
            c.moveTo(x, y);
            c.arc(x, y, r - 0.8, -Math.PI / 2, 2 * Math.PI * f - Math.PI / 2);
            c.closePath();
            c.fillStyle = amber;
            c.fill();
          }
          d.hits.push({ x, y, side: k });
        }
      }
    }
    const vol = scene.state.volume;
    const site = (i) =>
      project(
        S.BodyTract.center(
          d.renderer.find(S.BodyResponseMesh.sites[M.sites[i].area][1]),
          vol,
          pose,
          S.ReachRig,
        ),
      );
    if (o.journey) {
      const a = o.journey.stock;
      const layers = ['gastric', 'digest', 'circulation', 'tract', 'tube', 'outlet'];
      const tag = (j, index, label, right, y, ink) => {
        const mass = a[index];
        if (d.immersive && mass <= 0) return;
        const value =
          d.immersive && mass < 0.01
            ? (mass < 1e-6 ? '<0.001' : (1000 * mass).toPrecision(3)) + ' µg'
            : mass.toFixed(3) + ' mg';
        const target = o.pin?.cup ? t('검체', 'sample') : t('고정점', 'target');
        // Show the destination on the marks. Their masses are conditional
        // on the pin, while the tour readout shows the whole intake.
        const marked = o.journey.cue ? label + ' → ' + target : label;
        badge(d, c, site(j), [marked, value], right, y, ink, layers[j]);
      };
      if (showGut) {
        tag(0, 1, t('위', 'Stomach'), true, 0.245, amber);
        tag(1, 2, t('소장', 'Intestine'), false, 0.58, '#f89771');
      }
      if (o.journey.age && mode === 'circulation') {
        const mass = o.journey.age.retained;
        if (mass > 0 && d.host.clientWidth >= 920 && d.host.clientHeight >= 460)
          badge(
            d,
            c,
            site(2),
            [t('검체로 갈 몫', 'To sample'), mass < 0.001 ? '<0.001 mg' : mass.toFixed(3) + ' mg'],
            false,
            0.25,
            '#ff89a1',
            'circulation',
          );
      } else if (showBlood && mode !== 'tract') tag(2, 3, t('혈액', 'Blood'), false, 0.25, '#ff89a1');
      if (!o.journey.age && (seeUrine || mode === 'circulation'))
        tag(3, 4, t('이동 중', 'Transit'), true, 0.49, '#c1b5fc');
      if (seeUrine) tag(5, 5, t('방광', 'Bladder'), true, 0.745, ice);
      d.hits = d.immersive ? d.hits.filter((h) => h.system) : [];
      return;
    }
    if (q) {
      const grams = (v) => (v / 1000).toFixed(2) + ' g',
        mg = (v) => v.toFixed(3) + ' mg';
      if (showGut) {
        badge(d, c, site(0), [t('위', 'Stomach'), grams(q.stomach)], true, 0.231, amber, 'digest');
        badge(d, c, site(1), [t('소장', 'Bowel'), grams(q.intestine)], false, 0.6, amber, 'digest');
      }
      if (showBlood && mode !== 'tract')
        badge(d, c, site(2), [t('혈중', 'Blood'), grams(q.blood)], false, 0.23, ice, 'circulation');
      if (mode === 'tract' || mode === 'circulation')
        badge(d, c, site(3), [t('누적 생성', 'Formed'), mg(q.formed)], false, 0.24, amber, 'tract');
      if (mode === 'tract')
        badge(d, c, site(4), [t('요관', 'In transit'), mg(q.pipe)], true, 0.46, ice, 'tract');
      if (seeUrine) badge(d, c, site(5), [t('방광', 'Bladder'), mg(q.stored)], true, 0.7, amber, 'tract');
    } else if (seeUrine)
      badge(d, c, site(5), [t('방광', 'Bladder'), vol.toFixed(1) + ' mL'], true, 0.6, ice, 'tract');
  }
  function create(ui, l, { run, chooseSide, refresh }) {
    const { el, set, pressed, on } = ui,
      { t } = l;
    const names = {
      whole: t('두 요관', 'Ureters'),
      kidney: t('콩팥', 'Kidneys'),
      tube: t('요관 단면', 'Ureter section'),
      outlet: t('방광 안', 'Bladder'),
    };
    const system = el('m-system'),
      mode = el('m-mode');
    const motion = S.LiveMotion.body(run),
      views = {};
    let marks = true,
      scene,
      bodyKey;
    function main() {
      if (el('meal-page').dataset.pane === 'map' && body.host.clientWidth > 0) refresh();
      else swap('main');
    }
    function swap(k) {
      el('meal-page').dataset.pane = k;
      for (const s of ['main', 'detail', 'map']) pressed('m-' + s, s === k);
      refresh();
    }
    function hit(h) {
      if (h.inspect) return h.inspect();
      if (h.system && ui.root.dataset.immersive) {
        el('f-see-' + h.system).click();
        return;
      }
      if (h.system) {
        system.value = h.system === system.value ? 'state' : h.system;
        main();
      }
      if (h.side) {
        chooseSide(h.side);
        mode.value = h.track ? 'tube' : 'auto';
        swap('detail');
      }
      refresh();
    }
    const body = S.JetStage.bind(
      ui,
      hit,
      refresh,
      2,
      (host, update) =>
        liveBody(host, () => {
          bodyKey = null;
          body.revision = (body.revision || 0) + 1;
          update();
        }),
      home,
    );
    const lens = S.JetStage.bind(ui, hit, refresh, 3);
    const both = [body, lens];
    on(system, 'change', main);
    on(mode, 'change', () => swap('detail'));
    swap('main');
    const frame = (d, index, name, info, frames) => {
      set('name-' + index, name);
      set('scene-' + index, info);
      const image = [...d.host.children].find((x) => x.style.display !== 'none');
      frames.push({ image, hud: d.hud, name, info, w: d.host.clientWidth, h: d.host.clientHeight });
    };
    function draw(o) {
      const { plan, side, at, trace, q, active, u, after, capture = false } = o;
      const live = motion.frame(at),
        { state } = live,
        pose = o.journey?.eating ?? live.pose;
      const f = q?.frame ?? plan.at(at),
        tag = trace?.tag;
      if (scene?.plan !== plan || scene.f.t !== at || scene.tag !== (tag ?? null) || scene.after !== after) {
        scene = S.JetMesh.create(plan, f, { after, tag });
        scene.after = after;
      }
      const frames = [],
        moving = !capture && o.moving;
      const h = body.host.clientHeight,
        w = body.host.clientWidth;
      const vol = scene.state.volume;
      set(
        'm-now',
        Math.round(state.hr) +
          ' bpm · ' +
          state.breaths.toFixed(1) +
          t(' 회/분', ' breaths/min') +
          ' · ' +
          vol.toFixed(2) +
          ' mL' +
          (pose?.riding && live.pedal?.assumed ? t(' · 화면 75 rpm', ' · 75 rpm visual') : ''),
      );
      pressed('m-cues', marks);
      if (w > 50 && h > 48) {
        const layer = o.journey?.layer ?? system.value;
        body.view = views[o.journey ? 'journey-' + layer : layer] ??= home(layer);
        // A new label or specimen changes the HUD and the detailed
        // dye, but leaves the posed whole-body surface untouched.
        const { x, y, yaw, pitch, zoom } = body.view;
        const key = [
          layer,
          x,
          y,
          yaw,
          pitch,
          zoom,
          at,
          vol,
          w,
          h,
          moving,
          capture,
          devicePixelRatio,
          !!o.journey,
          !!o.journey?.inspect,
          !!o.journey?.dental,
          o.journey?.clip,
          o.journey?.cue?.time,
          o.journey?.bolus?.q,
          o.journey?.bolus?.time,
          o.journey?.bolus?.track,
        ];
        if (capture || key.some((v, i) => bodyKey?.[i] !== v)) {
          bodyKey = key;
          body.cam = body.renderer.draw(
            view(body.view, w, h, pose, o.journey),
            {
              levels:
                layer === 'passage' && !o.journey.bolus.track
                  ? [0.135, 0, 0.21, 0, 1, 0.12, 0.15, 0.25]
                  : layer === 'mouth' || layer === 'passage'
                    ? [0, 0, 0, 0, 1, 0, 0, 0]
                    : layer === 'bite'
                      ? B.presets.state
                      : B.presets[layer],
              swallowFrame: o.journey?.swallowFrame,
              reveal: layer === 'state' || layer === 'bite',
              pose,
              liveMotion: true,
              highDetail: capture || !!o.journey?.inspect,
              beat: state.beat,
              breath: state.breath,
              tidal: state.tidal,
              tractOnly: layer === 'tract',
              gutMode: layer === 'digest' ? 'route' : null,
              bladder: vol,
            },
            moving,
          );
        }
        if (
          o.journey?.inspect &&
          (['state', 'muscle', 'skeleton'].includes(layer) || o.journey?.cue?.key === 'reach')
        )
          ground(body, pose);
        else body.host.style.backgroundImage = '';
        overlay(body, l, { state, pose }, scene, { ...o, marks });
        const name = o.journey?.title ?? system.selectedOptions[0].textContent;
        const current = q ? t('현재 표식량', 'Live mark') : t('지금의 몸', 'Live body');
        frame(body, 2, name, o.journey?.stamp ?? current, frames);
      }
      if (lens.host.clientWidth > 40 && lens.host.clientHeight > 40) {
        const detail =
          o.journey?.detail ??
          (mode.value === 'auto'
            ? active && at < active.pulse.at && (!f.bladder.event || o.target)
              ? 'tube'
              : 'outlet'
            : mode.value);
        lens.view = views[detail] ??= S.JetRender.home(detail);
        const v = { side, u, active, marks, capture, moving, detail, vessels: true };
        lens.cam = lens.renderer.draw(scene, S.JetTour.lens(lens.view, o.journey?.cue), v);
        lens.hits = D.overlay(lens.hud, lens.cam, scene, v, l);
        if (o.journey) lens.hits = [];
        const label = side === 'left' ? t('좌', 'Left') : t('우', 'Right');
        const share = (r) => (r == null ? '—' : (100 * r).toFixed(1) + '%');
        const p = active?.pulse;
        const span = scene[side].length;
        const tube =
          label +
          ' · ' +
          (u * span).toFixed(1) +
          ' mm' +
          (u > scene[side].join ? t(' 추정', ' inferred') : '');
        const fraction = p?.mg > 0 && tag ? tag[side].pulses[p.index].mg / p.mg : null;
        const info =
          detail === 'tube'
            ? tube + (fraction != null ? ' · ' + t('식사 몫 ', 'Meal ') + share(fraction) : '')
            : detail === 'outlet'
              ? vol.toFixed(1) + ' mL' + (q ? ' · ' + t('식사 몫 ', 'Meal ') + share(q.bladder.share) : '')
              : detail === 'kidney'
                ? f.formed.ml.toFixed(2) + ' mL ' + t('생성', 'formed')
                : label + ' · ' + Math.round(span) + ' mm';
        frame(lens, 3, names[detail], info, frames);
        el('m-pair').dataset.mode = detail;
      }
      return frames;
    }
    function command(k) {
      if (k === 'm-main' || k === 'm-detail') swap(k.slice(2));
      else if (k === 'm-map') {
        swap(el('meal-page').dataset.pane === 'map' ? 'main' : 'map');
        el('meal-page').querySelector('.jm-info').scrollTop = 0;
      } else if (k === 'm-cues') {
        marks = !marks;
        pressed('m-cues', marks);
        refresh();
      } else {
        const [, kind, j] = /^(plus|minus|reset)-(2|3)$/.exec(k) || [];
        if (!kind) return false;
        if (kind === 'reset') both[j - 2].reset();
        else both[j - 2].change(kind === 'plus' ? 1.25 : 0.8);
      }
      return true;
    }
    return {
      draw,
      command,
      follow() {
        mode.value = 'auto';
        swap('detail');
      },
      // Reuse the mounted atlas and its GPU buffers for the two
      // comparison panes. Keep the original per-layer cameras intact.
      compare() {
        bodyKey = null;
        return { body, motion, home, view, shadows };
      },
      info: () => both.map((d) => d.renderer.info()),
      dispose() {
        for (const d of both) d.renderer.dispose();
      },
    };
  }
  S.JetMealScene = Object.freeze({ create, home, view });
})(globalThis.HWMStudio);

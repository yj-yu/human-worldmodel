/* Offline regression driver. Compare two real renderers on one adapter
 * with only the float-attachment extension masked on the reference. */
// SwiftShader occasionally rounds one blue channel differently even
// between two *identical* paths on the settled bathroom frame. Keep the
// original mismatch and require three further, byte-identical frame pairs.
// No per-channel tolerance is applied to any of the six confirming images.
globalThis.checkSettledBath = (a, b, redraw) => {
  const k = a.findIndex((v, i) => v !== b[i]);
  if (
    a.length !== b.length ||
    k % 4 !== 2 ||
    Math.abs(a[k] - b[k]) !== 1 ||
    a.some((v, i) => i !== k && v !== b[i])
  )
    throw Error('Unexpected settled frame difference');
  const matches = (p, q) => p.length === q.length && p.every((v, i) => v === q[i]);
  const pairs = [];
  for (let i = 0; i < 4; i++) {
    const pair = redraw();
    if (pair.length !== 2 || !pair.every((p) => matches(p, a) || matches(p, b)))
      throw Error('New settled frame during comparison');
    pairs.push(pair.map((p) => p[k]));
  }
  const stable = [a[k], b[k]].find(
    (level) => pairs.filter(([x, y]) => x === level && y === level).length >= 3,
  );
  if (stable === undefined) throw Error('Could not reproduce an identical settled frame');
  return { byte: k, initial: [a[k], b[k]], pairs, stable };
};

globalThis.checkMotionRenderer = async () => {
  const S = globalThis.HWMStudio;
  const R = S.HomeRender;
  function setup(hideFloat) {
    const canvas = document.getElementById('out').cloneNode();
    canvas.removeAttribute('id');
    canvas.style.position = 'fixed';
    document.body.appendChild(canvas);
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    if (!gl) return null;
    const extension = gl.getExtension.bind(gl);
    if (hideFloat) gl.getExtension = (name) => (name === 'EXT_color_buffer_float' ? null : extension(name));
    const renderer = R.create(canvas, () => {});
    return { canvas, gl, renderer };
  }
  const fast = setup(false);
  if (!fast?.renderer.software || !fast.gl.getExtension('EXT_color_buffer_float')) return null;
  const reference = setup(true);
  const both = [reference, fast];
  const start = performance.now();
  while (both.some(({ renderer }) => !renderer.info().ready || !renderer.info().glossy)) {
    if (performance.now() - start > 15000) throw Error('Apartment textures failed to load');
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  const D = S.HomeDay,
    places = S.HomeMap.stations;
  const snack = [S.Foods.entry('pie', 2)];
  const meal = D.use(D.initial(), places.table[0], 'table', { kind: 'meal', ...S.Foods.meal(snack) });
  const day = D.use(D.wait(meal, 17), places.bike[0], 'bike', {
    kind: 'ergometer',
    amount: 112,
    rpm: 75,
    duration: 9,
  });
  function draw({ canvas, gl, renderer }, config, moving, portrait) {
    const state = {
      ...S.HomePlayer.initial(),
      at: day.at,
      minute: day.at + 480,
      data: day.run.data,
      lights: 'auto',
      opening: 0,
      temperature: 22,
      humidity: 50,
      air: 0.1,
      follow: false,
      ...config,
    };
    if (config.station) {
      state.p = places[config.station][0];
      [state.yaw, state.pitch] = S.HomePlayer.aim(state, config.station);
      state.heading = state.yaw;
    }
    canvas.style.width = portrait ? '272px' : '524px';
    canvas.style.height = portrait ? '482px' : '316px';
    if (config.size) {
      canvas.style.width = config.size[0] + 'px';
      canvas.style.height = config.size[1] + 'px';
    }
    const v = R.camera(canvas.clientWidth, canvas.clientHeight, state, renderer.rig);
    renderer.render(v, state, moving);
    const pixels = new Uint8Array(canvas.width * canvas.height * 4);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw Error('WebGL frame failed');
    return pixels;
  }
  const clip = S.HomeTyping.note(day.run.data, day.at);
  const typing = {
    ...S.HomeActor.seat('desk', 'rest'),
    action: { id: 'desk', kind: 'rest', phase: (clip.strokes[0].down + 32) / clip.ms, typing: clip },
    follow: true,
    orbit: { azimuth: 0, tilt: 0, zoom: 1 },
  };
  const keyFrame = { x: 8, y: 45, width: 342, height: 250 };
  function noteScene(phrase, phase, screen) {
    const next = S.HomeTypingText.schedule(phrase, 'fast');
    return {
      ...typing,
      action: { ...typing.action, typing: next, phase: phase ?? 282 / next.ms },
      keyFrame,
      ...(screen ? { follow: false, orbit: null, pitch: -0.24 } : {}),
    };
  }
  const eating = {
    ...S.HomeActor.seat('table', 'meal'),
    pitch: -0.88,
    zoom: 1.14,
    action: { id: 'table', kind: 'meal', phase: 0.75, plate: S.HomeServing.plan(meal.events[0]) },
  };
  // Inspect actual framebuffer output. A clear field or a layer accidentally
  // left bound from the motion pass would also match the two renderers.
  function readContacts({ gl, renderer }) {
    const { width, height } = renderer.info().contact;
    const target = gl.createFramebuffer();
    const buffer = new Uint8Array(width * height * 4);
    gl.activeTexture(gl.TEXTURE15);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      gl.getParameter(gl.TEXTURE_BINDING_2D),
      0,
    );
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, buffer);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(target);
    let flat = 0,
      covered = 0;
    for (let k = 0; k < buffer.length; k += 4) {
      if (buffer[k] < 3) flat++;
      if (buffer[k] > 38) covered++;
    }
    if (gl.getError() || flat < width * height * 0.1 || covered < width * height * 0.002)
      throw Error('Incorrect near field ' + [flat, covered, width, height]);
  }
  const stance = (condition, baseline) => {
    const model = baseline ? S.HomeSway.profile(baseline) : null;
    const sample = S.HomeSway.clip(0, condition, model).point(135);
    return {
      follow: true,
      stance: { azimuth: 0, tilt: 0, zoom: 1 },
      sway: {
        ...S.HomeSway.pose(6.75, sample),
        condition,
        profile: baseline,
        pad: condition[1] === 'F' ? 0.051 : 0,
      },
      motion: { lid: 1, look: [0, 0], volume: 0.3 },
    };
  };
  const eyes = (pupilMM) => ({
    follow: true,
    portrait: { eye: true, pupilMM, azimuth: 0, tilt: 0, zoom: 2.2 },
  });
  const district = (minute) => ({
    p: [-0.715, -4.27],
    yaw: 0.09,
    pitch: -0.098,
    zoom: 1.19,
    lights: 'off',
    sky: 'clear',
    minute,
  });
  const cleaner = (shot, cadr, indoor, ahead = 0) => ({
    ...S.HomeParticleView.lens(shot, 524, 316),
    cleaner: { cadr, indoor, ahead },
  });
  const sample = D.use(day, places.toilet[0], 'toilet', { kind: 'void', amount: 100 }).run.samples.at(-1);
  const transfer = (phase) => ({
    station: 'toilet',
    follow: true,
    followFrame: { top: 0.12, bottom: 0.22 },
    action: { id: 'toilet', kind: 'void', phase, facing: Math.PI, bath: S.HomeUroflow.profile(sample) },
  });
  const bedroom = (view, awake = false, minute = 1505) => ({
    follow: true,
    minute,
    motion: { volume: 250, lid: 0, look: [0, -0.09] },
    p: [3.075, -3.09],
    night: { view, width: 320, height: 316 },
    action: { id: 'bed', kind: 'asleep', phase: 310 / 720, awake },
  });
  const cases = [
    ['asleepA', bedroom('face')],
    ['awakeB', bedroom('face', true)],
    ['asleepAgain', bedroom('face')],
    ['stillAsleep', bedroom('face')],
    ['stillAwake', bedroom('face', true)],
    ['bedside', bedroom('clock')],
    ['bedsideLater', bedroom('clock', false, 1513)],
    ['bathTurn', transfer(0.06)],
    ['bathDown', transfer(0.3)],
    ['bathSeated', transfer(0.5)],
    ['stillBath', transfer(0.5)],
    ['panelOff', cleaner('face', 0, 8.9)],
    ['panelOn', cleaner('face', 300, 8.9)],
    ['panelLater', cleaner('face', 300, 4.8, 30)],
    ['outletOff', cleaner('top', 0, 8.9)],
    ['outletOn', cleaner('top', 600, 8.9)],
    ['filter', cleaner('full', 150, 8.9)],
    ['stillFilter', cleaner('full', 150, 8.9)],
    ['blocks', district(1260)],
    ['lateBlocks', district(1590)],
    ['stillBlocks', district(1260)],
    ['stillLateBlocks', district(1590)],
    ['brightEye', eyes(2.3)],
    ['dimEye', eyes(5.2)],
    ['stillBrightEye', eyes(2.3)],
    ['stillDimEye', eyes(5.2)],
    ['firm', stance('CR')],
    ['foam', stance('CF')],
    ['faster', stance('CF', 10)],
    ['stillFoam', stance('CF')],
    ['stillFaster', stance('CF', 10)],
    ['closed', { station: 'window', opening: 0, sky: 'rain' }],
    ['ajar', { station: 'window', opening: 50, sky: 'rain' }],
    ['open', { station: 'window', opening: 100, sky: 'snow' }],
    ['grasp', { station: 'window', opening: 0, reach: S.HomeReach.pose(0, 0.72) }],
    ['handover', { station: 'window', opening: 50, sky: 'rain', reach: S.HomeReach.pose(50) }],
    ['reach', { station: 'window', opening: 88, follow: true, reach: S.HomeReach.pose(88) }],
    ['rain', { p: [-3.32, 0.002], yaw: -1.48, sky: 'rain' }],
    ['walk', { p: [-0.014, 0.256], yaw: -0.45, heading: -0.45, walking: true, follow: true, phase: 2.1 }],
    [
      'settled',
      {
        station: 'sofa',
        follow: true,
        orbit: { zoom: 1, azimuth: 0, tilt: 0 },
        action: { id: 'sofa', kind: 'rest', phase: 0.52, facing: Math.PI / 2 },
      },
    ],
    [
      'rise',
      {
        station: 'sofa',
        studying: true,
        follow: true,
        orbit: { zoom: 1, azimuth: 0, tilt: 0 },
        action: { id: 'sofa', kind: 'rest', phase: S.HomeChair.phase(Math.PI / 2, 'rise', 0.47), facing: Math.PI / 2 },
      },
    ],
    ['mirror', { p: [1.63, 1.135], yaw: 0.86, heading: 0.86, pitch: 0.04 }],
    ['pedals', { station: 'bike', action: { id: 'bike', kind: 'ergometer', phase: 0.72, rpm: 69 } }],
    ['sink', { station: 'sink', action: { id: 'sink', kind: 'water', water: 285, phase: 0.46 } }],
    ['tray', { pitch: -0.53, tray: snack, walking: true, phase: 1 }],
    ['fridge', { station: 'fridge', cabinet: 0.8 }],
    ['screen', { station: 'desk', minute: 1200 }],
    ['typing', typing],
    ['stillTyping', typing],
    ['shifted', noteScene('씻고 물 250mL 마시기')],
    ['stillShifted', noteScene('씻고 물 250mL 마시기')],
    ['latin', noteScene('gksrmf', 1, true)],
    ['hangul', noteScene('한글', 1, true)],
    ['latinAgain', noteScene('gksrmf', 1, true)],
    ['typist', { ...typing, orbit: null, follow: false }],
    [
      'sleep',
      { station: 'bed', follow: true, minute: 1340, action: { id: 'bed', kind: 'asleep', phase: 0.5 } },
    ],
    ['map', { plan: true }],
    [
      'snow',
      { p: [0.52, -2.032], yaw: -1, pitch: -0.22, heading: -1, follow: true, minute: 1257, sky: 'snow' },
    ],
    [
      'still',
      { p: [0.52, -2.032], yaw: -1, pitch: -0.22, heading: -1, follow: true, minute: 1257, sky: 'snow' },
    ],
    ['resume', { station: 'table', action: eating.action }],
    ['stillMeal', eating],
    ['movingAgain', { station: 'window', opening: 20, sky: 'rain' }],
    ['stillPantry', { station: 'fridge', cabinet: 1 }],
    ['stillReturn', eating],
  ];
  let bath;
  function checkPath(name, a, b) {
    if (
      a.length !== b.length ||
      !fast.renderer.info().shadows ||
      both.some((s) => s.renderer.info().contact?.frames !== contacts) ||
      fast.renderer.info().deferredFrames !== expected ||
      reference.renderer.info().deferredFrames !== 0
    )
      throw Error('Wrong rendering path at ' + name);
  }
  const results = {};
  let expected = 0,
    contacts = 0,
    firm,
    bright,
    regular,
    bedside,
    evening,
    closeup,
    roman,
    saved;
  for (const [name, cfg] of cases) {
    const moving = !name.startsWith('still');
    if (moving) expected++;
    else contacts++;
    const [a, b] = both.map((item) =>
      draw(item, cfg, moving, ['fridge', 'screen', 'sleep', 'stillPantry'].includes(name)),
    );
    checkPath(name, a, b);
    if (name === 'settled' || name === 'rise') {
      for (const { renderer } of both) {
        const [seat, back] = renderer.info().cushion;
        if (name === 'settled' ? seat < 0.02 || back < 0.04 : seat !== 0 || back !== 0)
          throw Error('Unexpected sofa shape at ' + name);
      }
    }
    if (['panelOn', 'panelLater', 'outletOn'].includes(name)) {
      // Time, climate and pose are fixed. The visible panel or light ring
      // must still react to a dial turn and a changed preview result.
      let altered = 0;
      for (let i = 0; i < b.length; i += 4) {
        if (Math.abs(b[i + 1] - closeup[i + 1]) > 40) altered++;
      }
      if (altered < 70 || altered > 0.02 * b.length)
        throw Error('Appliance texture change at ' + name + ' ' + [altered, b.length]);
    }
    if (['panelOff', 'panelOn', 'outletOff'].includes(name)) closeup = b;
    if (name === 'blocks' || name === 'stillBlocks') evening = b;
    if (name === 'lateBlocks' || name === 'stillLateBlocks') {
      // Both views are well after sunset. The same individual panes should
      // go dark in the quiet hours without relighting the entire facade.
      let fading = 0,
        rising = 0;
      for (let i = 0; i < b.length; i += 4) {
        if (evening[i] - b[i] > 38) fading++;
        if (b[i] - evening[i] > 38) rising++;
      }
      if (fading < 0.002 * b.length || fading > 0.08 * b.length || rising > fading / 10)
        throw Error('Unexpected light change at ' + name + ' ' + [fading, rising, b.length]);
    }
    if (name === 'brightEye' || name === 'stillBrightEye')
      bright = { pixels: b, uploads: fast.renderer.info().uploads };
    if (name === 'dimEye' || name === 'stillDimEye') {
      // Diameter is a fragment uniform. A comparison must redraw the aperture,
      // and must leave the room, lid positions and uploaded mesh unchanged.
      let altered = 0;
      for (let i = 0; i < b.length; i += 4) {
        if (Math.abs(b[i] - bright.pixels[i]) > 4) altered++;
      }
      if (altered < 8 || altered > b.length / 20 || bright.uploads !== fast.renderer.info().uploads)
        throw Error('Changing pupil size failed to isolate the aperture in ' + name + ' (' + altered + ')');
    }
    // Switch path at the same instant. The clock stays fixed while
    // the eyelids and head turn, then the original image must return.
    if (['asleepA', 'stillAsleep', 'bedside'].includes(name)) bedside = b;
    if (name === 'asleepAgain' && b.some((v, i) => v !== bedside[i]))
      throw Error('Room did not return to A after a forced wake');
    if (['awakeB', 'stillAwake', 'bedsideLater'].includes(name)) {
      let altered = 0;
      for (let i = 0; i < b.length; i += 4) {
        if (Math.abs(b[i] - bedside[i]) > 12) altered++;
      }
      if (altered < 55) throw Error('No visible bedside change at ' + name);
    }
    if (name === 'latin') roman = b;
    if (name === 'hangul') {
      // Identical physical sequence at the same scene time. Switching
      // only the composition rules must still update the desk texture.
      let printed = 0;
      for (let i = 0; i < b.length; i += 4) if (Math.abs(roman[i] - b[i]) > 40) printed++;
      if (printed < 32 || printed > 0.02 * b.length)
        throw Error('Text did not change in isolation ' + printed);
    }
    if (name === 'latinAgain' && b.some((v, i) => v !== roman[i]))
      throw Error('Desk did not restore the original lettering');
    if (name === 'firm') firm = b;
    // Same person, eyes, time, viewpoint and dimensions. Changing only
    // the support must invalidate both the frame and the posed geometry.
    if (name === 'foam' && b.every((v, i) => v === firm[i]))
      throw Error('Unchanged figure after switching to foam');
    if (name === 'foam' || name === 'stillFoam') regular = b;
    if ((name === 'faster' || name === 'stillFaster') && b.every((v, i) => v === regular[i]))
      throw Error('Unchanged figure after adjusting speed on the same surface');
    if (name === 'stillMeal') {
      readContacts(fast);
      saved = b;
    }
    if (name === 'stillReturn' && (saved.length !== b.length || !saved.every((v, i) => v === b[i])))
      throw Error('Still changed after binding the moving and cabinet passes');
    let changed = 0,
      max = 0,
      lit = 0;
    for (let i = 0; i < a.length; i += 4) {
      let d = 0;
      for (let k = i; k < i + 4; k++) d = Math.max(d, Math.abs(a[k] - b[k]));
      if (d) changed++;
      if (b[i] > 10) lit++;
      max = Math.max(max, d);
    }
    results[name] = { max, changed, lit, count: a.length / 4 };
    if (name === 'stillBath' && changed) bath = [a, b];
  }
  if (bath) {
    const replay = () => {
      for (const phase of [0.06, 0.3, 0.5]) {
        for (const item of both) draw(item, transfer(phase), true, false);
        expected++;
      }
      const pair = both.map((item) => draw(item, transfer(0.5), false, false));
      contacts++;
      checkPath('bathroom replay', ...pair);
      return pair;
    };
    results.stillBath.confirmation = globalThis.checkSettledBath(...bath, replay);
  }
  // Crop from the same plate as the regular table view. A macro still
  // resolves one full material sample per pixel on the float path. The
  // masked reference uses MSAA and a lower-resolution contact depth.
  // Compare the frame as well as testing restoration of ordinary views.
  const macroSample = (time, portrait = { snack: true }, k = 1) => ({
    ...eating,
    follow: true,
    minute: 552,
    action: { ...eating.action, phase: (k + time) / 6, served: true, foods: ['pie'] },
    portrait: { azimuth: 0, tilt: 0, zoom: 1, ...portrait },
  });
  const compareImages = (a, b) => {
    if (a.length !== b.length) throw Error('Lens viewport mismatch');
    let changed = 0,
      total = 0,
      large = 0,
      mean = 0,
      max = 0,
      black = 0;
    for (let j = 0; j < a.length; j += 4) {
      const d = Math.max(...[0, 1, 2].map((c) => Math.abs(a[j + c] - b[j + c])));
      const y = (a[j] + a[j + 1] + a[j + 2]) / 3;
      max = Math.max(max, d);
      mean += y;
      if (y < 4) black++;
      if (d > 0) changed++;
      if (d > 24) large++;
      total += d;
    }
    const n = a.length / 4;
    return { changed, meanDelta: total / n, large: large / n, max, light: mean / n, black: black / n };
  };
  const compare = (t, portrait) => both.map((item) => draw(item, macroSample(t, portrait), false, false));
  const first = compare(0.112);
  const still0 = compareImages(...first);
  const cut = compare(0.523);
  const still1 = compareImages(...cut);
  const change = compareImages(first[1], cut[1]);
  const face = compare(0.18, { autoFocus: true, azimuth: -1.34, tilt: -0.185, zoom: 1.28 });
  const side = compareImages(...face);
  draw(fast, macroSample(0.259), true, false);
  const back = draw(fast, macroSample(0.112), false, false);
  const repeat = compareImages(first[1], back);
  const resume = compareImages(saved, draw(fast, eating, false, false));
  const counts = both.map(({ renderer }) => {
    const { focusedFrames, deferredStills } = renderer.info();
    return [focusedFrames, deferredStills];
  });
  results.macro = { still0, still1, side, change, repeat, resume, counts };
  // Test the full apartment at desktop and phone aspect ratios. Each
  // replay changes resolution and pass, then returns to the same camera.
  const wide = {
    follow: true,
    heading: 0.37,
    minute: 480,
    size: [640, 424],
  };
  const vertical = { ...wide, size: [352, 748] };
  const pane = { station: 'window', sky: 'rain', size: wide.size };
  const pair = (config) =>
    both.map((item) => {
      item.renderer.rig.reset();
      return draw(item, config, false, false);
    });
  const home = pair(wide);
  const phone = compareImages(...pair(vertical));
  const zoom = { ...eyes(2.3), size: wide.size };
  const pupils = pair(zoom);
  const iris = compareImages(...pupils);
  const aperture = compareImages(pupils[1], draw(fast, { ...eyes(5.2), size: wide.size }, false, false));
  const rain = compareImages(...pair(pane));
  draw(fast, wide, true, false);
  fast.renderer.rig.reset();
  const replay = compareImages(home[1], draw(fast, wide, false, false));
  const paths = both.map(({ renderer }) => renderer.info().coverageFrames);
  results.room = { landscape: compareImages(...home), phone, iris, aperture, rain, replay, paths };
  for (const { renderer } of both) renderer.dispose();
  return results;
};

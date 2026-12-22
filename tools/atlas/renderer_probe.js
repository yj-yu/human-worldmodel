/* Offline regression driver. Compare two real renderers on one adapter
 * with only the float-attachment extension masked on the reference. */
globalThis.checkMotionRenderer = async () => {
  const S = globalThis.HWMStudio;
  const R = S.HomeRender;
  function setup(hideFloat) {
    const canvas = document.getElementById('out').cloneNode();
    canvas.removeAttribute('id');
    canvas.style.position = 'fixed';
    document.body.appendChild(canvas);
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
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
    const v = R.camera(canvas.clientWidth, canvas.clientHeight, state, renderer.rig);
    renderer.render(v, state, moving);
    const pixels = new Uint8Array(canvas.width * canvas.height * 4);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw Error('WebGL frame failed');
    return pixels;
  }
  const cases = [
    ['closed', { station: 'window', opening: 0, sky: 'rain' }],
    ['ajar', { station: 'window', opening: 50, sky: 'rain' }],
    ['open', { station: 'window', opening: 100, sky: 'snow' }],
    ['grasp', { station: 'window', opening: 0, reach: S.HomeReach.pose(0, 0.72) }],
    ['handover', { station: 'window', opening: 50, sky: 'rain', reach: S.HomeReach.pose(50) }],
    ['reach', { station: 'window', opening: 88, follow: true, reach: S.HomeReach.pose(88) }],
    ['rain', { p: [-3.32, 0.002], yaw: -1.48, sky: 'rain' }],
    ['walk', { p: [-0.014, 0.256], yaw: -0.45, heading: -0.45, walking: true, follow: true, phase: 2.1 }],
    [
      'rise',
      {
        station: 'sofa',
        studying: true,
        follow: true,
        orbit: { zoom: 1, azimuth: 0, tilt: 0 },
        action: { id: 'sofa', kind: 'rest', phase: 0.673, facing: Math.PI / 2 },
      },
    ],
    ['mirror', { p: [1.63, 1.135], yaw: 0.86, heading: 0.86, pitch: 0.04 }],
    ['pedals', { station: 'bike', action: { id: 'bike', kind: 'ergometer', phase: 0.72, rpm: 69 } }],
    ['sink', { station: 'sink', action: { id: 'sink', kind: 'water', water: 285, phase: 0.46 } }],
    ['tray', { pitch: -0.53, tray: snack, walking: true, phase: 1 }],
    ['fridge', { station: 'fridge', cabinet: 0.8 }],
    ['screen', { station: 'desk', minute: 1200 }],
    ['sleep', { station: 'bed', follow: true, minute: 1340, action: { id: 'bed', kind: 'asleep', phase: 0.5 } }],
    ['map', { plan: true }],
    ['snow', { p: [0.52, -2.032], yaw: -1, pitch: -0.22, heading: -1, follow: true, minute: 1257, sky: 'snow' }],
    ['still', { p: [0.52, -2.032], yaw: -1, pitch: -0.22, heading: -1, follow: true, minute: 1257, sky: 'snow' }],
  ];
  const results = {};
  let expected = 0;
  for (const [name, cfg] of cases) {
    const moving = name !== 'still';
    if (moving) expected++;
    const [a, b] = both.map((item) => draw(item, cfg, moving, ['fridge', 'screen', 'sleep'].includes(name)));
    if (
      a.length !== b.length ||
      !fast.renderer.info().shadows ||
      fast.renderer.info().deferredFrames !== expected ||
      reference.renderer.info().deferredFrames !== 0
    )
      throw Error('Wrong rendering path at ' + name);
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
  }
  for (const { renderer } of both) renderer.dispose();
  return results;
};

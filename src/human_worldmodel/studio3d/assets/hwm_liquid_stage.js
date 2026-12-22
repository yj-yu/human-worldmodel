/* Two matched views. Color encodes the fraction of the scheduled grams,
 * never liquid volume. A single camera and phase keep anatomy aligned. */
(function (S) {
  'use strict';
  const bound = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  function create(get, on, t) {
    const initial = () => ({ yaw: -0.19, pitch: 0.08, zoom: 1.04 });
    let view = initial(),
      mode = 'wall',
      sample = null,
      frame = 0,
      dead = false;
    const hands = new Map();
    const nodes = ['F', 'S'].map((id) => get('stage-' + id));
    const views = nodes.map((element) => S.GastricRenderer.create(element, request));
    const camera = get('geometry');
    const size = new ResizeObserver(request);
    function request() {
      if (!frame && !dead) frame = requestAnimationFrame(draw);
    }
    function draw() {
      frame = 0;
      if (!sample || dead) return;
      const [x, m, moving] = sample;
      let count = 0;
      views.forEach((renderer, j) => {
        const arm = x.arms[j];
        const shot = renderer.draw(
          {
            mode,
            cut: 3,
            arteries: mode === 'outer',
            phase: 0.35,
            motion: S.GastricData.motion[0],
            stomach: arm.stomach[m] / x.total,
            intestine: arm.intestine[m] / x.total,
          },
          view,
          moving || hands.size > 0,
        );
        count += shot?.triangles || 0;
      });
      camera.textContent = t('시점 연결', 'Linked views') + ' · ' + Math.round(100 * view.zoom) + '%';
      camera.dataset.triangles = count;
    }
    function move(dx, dy, zoom = 1) {
      view.yaw += dx;
      view.pitch = bound(view.pitch + dy, -1.5, 1.5);
      view.zoom = bound(zoom * view.zoom, 0.65, 2.8);
      request();
    }
    function spread() {
      const [a, b] = hands.values();
      return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    }
    for (const node of nodes) {
      size.observe(node);
      on(node, 'pointerdown', (e) => {
        if (e.button !== 0 || hands.size > 1) return;
        node.setPointerCapture(e.pointerId);
        hands.set(e.pointerId, { x: e.clientX, y: e.clientY });
      });
      on(node, 'pointermove', (e) => {
        const a = hands.get(e.pointerId);
        if (!a) return;
        const old = hands.size === 2 ? spread() : 0;
        const dx = e.clientX - a.x,
          dy = e.clientY - a.y;
        a.x = e.clientX;
        a.y = e.clientY;
        if (old) move(0, 0, spread() / old);
        else move(dx * 0.012, dy * 0.012);
      });
      for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
        on(node, event, (e) => {
          if (hands.delete(e.pointerId)) request();
        });
      on(
        node,
        'wheel',
        (e) => {
          e.preventDefault();
          move(0, 0, Math.exp(-bound(e.deltaY, -100, 100) * 0.002));
        },
        { passive: false },
      );
      on(node, 'dblclick', () => command('home'));
      on(node, 'keydown', (e) => {
        const delta = {
          ArrowLeft: [-0.16, 0],
          ArrowRight: [0.16, 0],
          ArrowUp: [0, -0.16],
          ArrowDown: [0, 0.16],
          '+': [0, 0, 1.15],
          '-': [0, 0, 1 / 1.15],
        }[e.key];
        if (!delta && e.key !== 'Home') return;
        e.preventDefault();
        e.stopPropagation();
        if (delta) move(...delta);
        else command('home');
      });
    }
    function command(key) {
      if (key === 'home') view = initial();
      else if (key === 'plus' || key === 'minus') move(0, 0, key === 'plus' ? 1.2 : 1 / 1.2);
      else if (key === 'wall' || key === 'outer') {
        mode = key;
        for (const id of ['wall', 'outer'])
          get('geometry')
            .parentElement.querySelector('[data-lo="' + id + '"]')
            .setAttribute('aria-pressed', String(id === key));
      } else return false;
      request();
      return true;
    }
    command('wall');
    return {
      command,
      render: (x, m, playing) => {
        sample = [x, m, playing];
        request();
      },
      dispose() {
        dead = true;
        size.disconnect();
        cancelAnimationFrame(frame);
        views.forEach((viewer) => viewer.dispose());
      },
    };
  }
  S.LiquidStage = Object.freeze({ create });
})(globalThis.HWMStudio);

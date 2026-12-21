/* Paired moving lower limbs, anatomical reference and seated view.
 * Only the skin pass is needed. Samples are bilateral averages. The
 * registered bands are illustrative, with fixed scale across both lanes.
 * A single color per region encodes the change relative to no extra walk.
 */
(function (S) {
  'use strict';
  const B = S.Body,
    R = S.ReachRig,
    W = S.WorldStride;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const edge = 2;
  const stops = [
    [40, 79, 197],
    [48, 184, 246],
    [125, 173, 184],
    [255, 173, 65],
    [243, 63, 46],
  ];
  function color(degrees) {
    const u = clamp(degrees, -edge, edge) + edge;
    const j = Math.min(3, Math.floor(u));
    return stops[j].map((x, i) => x + (stops[j + 1][i] - x) * (u - j));
  }
  function tints(thigh, calf) {
    return Float32Array.from([...[59, 105, 140], ...color(thigh), ...color(calf)], (v) => v / 255);
  }
  // The attachment holds quantized undeformed height on both backends.
  // Leave a gap at the knee and end both bands above the ankle and below
  // the pelvis. Excluding hands happens in the reference pose.
  const bands = [
    [136, 192],
    [39, 107],
  ];
  const site = (y) => (y >= bands[0][0] && y <= bands[0][1] ? 1 : y >= bands[1][0] && y <= bands[1][1] ? 2 : 0);
  const shader = `#version 300 es
    precision highp float;
    precision highp sampler2DArray;
    uniform sampler2DArray uColor;
    uniform sampler2DArray uTags;
    uniform ivec2 uPick;
    uniform int uSelected;
    uniform vec3 uTints[3];
    out vec4 result;
    void main(){
      bool picking=uPick.x>=0;
      ivec2 pt=picking?uPick:ivec2(gl_FragCoord.xy);
      vec4 lit=texelFetch(uColor,ivec3(pt,0),0);
      if(lit.a<=0.){result=vec4(0.);return;}
      vec4 tag=texelFetch(uTags,ivec3(pt,0),0);
      int y=int(round(255.*tag.r));
      int id=tag.g>.5 ? 0 :
         ((y>=${bands[0][0]}&&y<=${bands[0][1]})?1:
          ((y>=${bands[1][0]}&&y<=${bands[1][1]})?2:0));
      if(picking){result=vec4(float(id+1)/255.,0.,0.,1.);return;}
      float shade=dot(lit.rgb,vec3(.27,.60,.13));
      float rim=tag.b;
      float light=clamp(.46+1.39*shade,.43,1.22);
      vec3 surface=uTints[id]*light + (id==0?.14:.19)*rim*vec3(.65,.91,1.);
      if(id==0) surface=mix(lit.rgb,surface,.45)*.87;
      bool activeSite=id>0&&uSelected==id;
      float boundary=length(vec2(dFdx(float(id)),dFdy(float(id))));
      if(boundary>.1 && id>0)surface=mix(surface,vec3(.86,.99,.97),activeSite?.96:.31);
      if(id>0&&uSelected>0&&!activeSite) surface*=.83;
      if(tag.g>.5)surface=lit.rgb*.60;
      result=vec4(min(vec3(1.),surface),1.);
    }`;
  function uniforms(gl, mix, s) {
    gl.uniform1i(mix.uSelected, s.focus);
    gl.uniform3fv(mix.uTints, s.tints);
  }
  function paint(f, s, buffer, image, ids) {
    const data = image.data,
      raw = buffer.rgba,
      w = f.width;
    data.fill(0);
    ids.fill(0);
    for (let i = 0; i < ids.length; i++) {
      if (!buffer.ids[i]) continue;
      const j = i * 4,
        prop = buffer.ids[i] === 4095;
      const zone = prop ? 0 : site(raw[j + 3]);
      ids[i] = zone + 1;
      const active = zone && zone === s.focus;
      const boundary = zone && ((ids[i - 1] && ids[i - 1] !== ids[i]) || (ids[i - w] && ids[i - w] !== ids[i]));
      const rim = !buffer.ids[i - 1] || !buffer.ids[i + 1] || !buffer.ids[i + w] || !buffer.ids[i - w];
      const shade = clamp(117 + 1.39 * (0.27 * raw[j] + 0.6 * raw[j + 1] + 0.13 * raw[j + 2]), 110, 310);
      for (let c = 0; c < 3; c++) {
        let value = s.tints[zone * 3 + c] * shade + (rim ? 35 : 0);
        if (!zone) value = (0.55 * raw[j + c] + 0.45 * value) * 0.87;
        if (boundary) value = active ? 246 : 0.69 * value + 72;
        if (zone && s.focus > 0 && !active) value *= 0.83;
        data[j + c] = prop ? 0.6 * raw[j + c] : value;
      }
      data[j + 3] = 255;
    }
  }
  const overlay = Object.freeze({ shader, uniforms, paint, registerHeight: true });
  const keys = ['thigh', 'calf'];
  function scene(el, select, options = {}) {
    const body = B.create(el, { skinOverlay: overlay, rig: R, pixels: 720000, motionPixels: 195000, ...options });
    let turn = 0.45,
      tilt = -0.074,
      zoom = 1,
      camera = 'aligned',
      active = [null, null],
      phase = [10, 10];
    let frame,
      disposed = false,
      pending = 0,
      drag = null,
      current = null;
    const seated = R.neutral();
    function aim(w, h, standing) {
      const aligned = camera === 'aligned';
      const whole = camera === 'whole';
      const angle = (aligned ? Math.PI : 0) + turn;
      const size = whole ? 1.9 : aligned ? 1.02 : 1.14;
      const side = Math.abs(Math.sin(angle));
      const width = aligned ? 0.47 : 0.58 + 0.64 * side;
      const scale = Math.min(w / width, h / size) * zoom;
      const view = { yaw: angle, pitch: tilt, x: 0, y: 0, zoom: scale / Math.min(w / 0.795, h / 1.825) };
      const point = whole
        ? [0, 0.852, 0]
        : aligned
          ? [0, 0.454, 0]
          : [0, standing ? 0.486 : 0.42, standing ? 0 : 0.06];
      const [x, y] = B.frame(view, w, h).project(point);
      view.x = (w / 2 - x) / scale;
      view.y = (y - h / 2) / scale;
      return view;
    }
    function draw(quick = false) {
      const w = el.clientWidth / 2,
        h = el.clientHeight;
      if (!w || !h || !current || disposed) return;
      const lane = (i) => {
        const item = active[i],
          pose = camera === 'aligned' ? null : item ? R.walk(W.makePose(item, phase[i])) : seated;
        return { pose, focus: keys.indexOf(current.key) + 1, tints: current.colors[i], camera: aim(w, h, !!item) };
      };
      const a = lane(0),
        b = lane(1);
      frame = body.draw(b.camera, { ...b, reference: a, levels: [1, 0, 0, 0, 0, 0, 0, 0] }, quick || !!drag);
    }
    function refresh(quick = false) {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => {
        pending = 0;
        draw(quick);
      });
    }
    function set(pair, forecast, t, key, quick) {
      const samples = pair.motion.map((run) => W.sample(run, t));
      phase = samples.map((item, i) => (item && active[i] ? phase[i] : 10));
      active = samples;
      current = { key, colors: forecast.paths.map((path) => tints(path.series.thigh[t], path.series.calf[t])) };
      refresh(quick);
    }
    function view(mode) {
      camera = mode;
      turn = camera === 'aligned' ? 0.45 : -0.56;
      tilt = camera === 'aligned' ? -0.074 : -0.16;
      zoom = 1;
      refresh();
    }
    const listeners = new AbortController(),
      signal = listeners.signal;
    const on = (event, fn) => el.addEventListener(event, fn, { signal });
    on('pointerdown', (e) => {
      if (drag || e.button !== 0) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, turn, tilt, moved: false };
      el.setPointerCapture(e.pointerId);
    });
    on('pointermove', (e) => {
      if (drag?.id !== e.pointerId) return;
      const x = e.clientX - drag.x,
        y = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(x, y) < 4) return;
      drag.moved = true;
      turn = drag.turn - x * 0.012;
      tilt = clamp(drag.tilt + y * 0.007, -0.77, 0.77);
      refresh(true);
    });
    const release = (e) => {
      if (drag?.id !== e.pointerId) return;
      const click = e.type === 'pointerup' && !drag.moved;
      drag = null;
      if (click && frame) {
        const rect = el.getBoundingClientRect();
        const id = body.pick(e.clientX - rect.left, e.clientY - rect.top)?.region;
        if (keys[id]) select(keys[id]);
      }
      refresh();
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) on(type, release);
    function command(k) {
      if (k === 'reset') view(camera);
      else if (k === 'turn') turn += Math.PI * 0.5;
      else if (k === 'in' || k === 'out') zoom = clamp(zoom * (k === 'in' ? 1.23 : 1 / 1.23), 0.72, 2.45);
      else return false;
      refresh();
      return true;
    }
    on('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') turn += e.key === 'ArrowRight' ? 0.18 : -0.18;
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp')
        tilt = clamp(tilt + (e.key === 'ArrowDown' ? 0.1 : -0.1), -0.77, 0.77);
      else if (!command({ '+': 'in', '-': 'out', '=': 'in', 0: 'reset' }[e.key])) return;
      e.preventDefault();
      refresh();
    });
    const resize = new ResizeObserver(() => refresh());
    resize.observe(el);
    return {
      view,
      set,
      command,
      stride(dt) {
        phase = active.map((item, i) => (item ? W.advance(phase[i], item, dt) : 10));
        if (camera !== 'aligned' && active.some(Boolean)) refresh(true);
      },
      info: () => ({
        ...body.info(),
        camera,
        turn,
        zoom,
        phase,
        active: active.map((p) => p?.speed || 0),
        focus: current?.key,
      }),
      dispose() {
        disposed = true;
        resize.disconnect();
        listeners.abort();
        cancelAnimationFrame(pending);
        body.dispose();
      },
    };
  }
  S.BreaksScene = Object.freeze({ scene, overlay, color, tints, site, edge, bands });
})(globalThis.HWMStudio);

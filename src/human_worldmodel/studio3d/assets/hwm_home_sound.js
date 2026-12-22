/* Opt-in apartment audio. Pressure waves, foot contacts and directions
 * are local effects only. Nothing uses audio input or leaves the browser. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    tau = Math.PI * 2;
  const rate = 24000;
  const noise = (seed) => {
    let x = seed;
    return () => {
      x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
      return x / 2147483648 - 1;
    };
  };
  // The tile and rug use the same footprints as HomeRoom.
  function floor([x, z]) {
    return S.HomeMap.covering(x, z)?.material ?? 'wood';
  }
  // The right heel lands at a quarter turn, the left at three quarters.
  // Phase is already wrapped by HomePlayer. Use actual accepted travel,
  // never a position change from restoring a save or scrubbing a replay.
  function footfall(player, metres) {
    if (!(metres > 0)) return null;
    const step = player.stepAngle ?? (tau * metres) / S.HomeActor.stride;
    for (const side of [-1, 1]) {
      const at = (side === 1 ? 0.25 : 0.75) * tau;
      const delta = (player.phase - at + tau + 1e-9) % tau;
      if (delta >= step) continue;
      const pose = player.stepAngle != null ? player : { ...player, walking: true };
      const point = S.HomeActor.floorPose(pose).contact[side > 0 ? 1 : 0];
      return { side, kind: floor(point) };
    }
    return null;
  }
  function ear([x, z], yaw) {
    const room = S.HomeMap.room([x, z]);
    const bath = room === 'bath';
    const source = (X, Z, power) => {
      const a = X - x,
        b = Z - z,
        d = Math.hypot(a, b);
      return [power / (1 + 0.42 * d), (Math.cos(yaw) * a + Math.sin(yaw) * b) / Math.max(d, 0.9)];
    };
    const [a, l] = room === 'bedroom' || bath ? source(3.515, -3.791, 1) : source(-1.48, -3.791, 1);
    const [b, r] = source(-4.84, 0.525, bath || room === 'bedroom' ? 0.025 : 0.44);
    const gain = (a + b) * (bath ? 0.18 : 1);
    return { gain, pan: (0.63 * (a * l + b * r)) / (a + b) };
  }
  function wave(kind, seed = 11) {
    const rnd = noise(seed),
      rain = kind === 'rain',
      tap = kind === 'tap',
      air = kind === 'air';
    const duration = tap ? 2.327 : rain ? 8.137 : air ? 5.373 : kind === 'plate' ? 0.61 : 0.45;
    const data = new Float32Array(Math.ceil(duration * rate));
    if (rain || air || tap) {
      // Low-passed rushing noise for the room and many independent,
      // gently ringing impacts outside. Wrap the tails across loop seams.
      let bass = 0,
        middle = 0,
        treble = 0;
      for (let i = -2048; i < data.length; i++) {
        const v = rnd();
        bass += 0.023 * (v - bass);
        middle += 0.14 * (v - middle);
        treble += 0.69 * (v - treble);
        if (i >= 0)
          data[i] = tap
            ? 0.295 * (treble - middle) + 0.222 * middle + 0.208 * bass
            : air
              ? 0.44 * middle + 0.43 * bass
              : 0.14 * treble + 0.45 * middle + 0.33 * bass;
      }
      if (tap) {
        // Aerated jet, with short rising bubble tones at the basin.
        for (let j = 0; j < 1230; j++) {
          const first = Math.floor((rnd() + 1) * 0.5 * data.length);
          const hz = ((1530 + 1040 * rnd()) * tau) / rate;
          const level = 0.203 * (0.53 + 0.47 * rnd());
          const fall = 1 / ((0.0036 + 0.0022 * rnd()) * rate);
          for (let i = 0; i < 467; i++) {
            const a = level * Math.exp(-i * fall) * Math.min(1, i / 18);
            data[(first + i) % data.length] += a * Math.sin(hz * i * (1 + 0.00082 * i));
          }
        }
      }
      if (rain)
        for (let j = 0; j < 3520; j++) {
          const start = Math.floor(data.length * (rnd() + 1) * 0.5);
          const freq = (tau * (1260 + 878 * rnd())) / rate;
          const decay = 1 / (rate * (0.0019 + 0.0014 * rnd()));
          const strength = 0.043 + 0.57 * Math.pow(rnd(), 8);
          for (let i = 0; i < 390; i++) {
            const thud = Math.sin(freq * i * (1 + 0.00091 * i)) + 0.47 * rnd();
            data[(start + i) % data.length] += thud * strength * Math.exp(-decay * i) * Math.min(1, i / 9);
          }
        }
      // Blend just the wrap of the noise floor.
      for (let i = 0; i < 96; i++) {
        const n = data.length - i - 1;
        data[n] += (data[0] - data[n]) * (1 - i / 96) ** 4;
      }
      // Headroom for overlapping drops, bass and room sounds.
      for (let i = 0; i < data.length; i++) data[i] = 0.84 * Math.tanh(data[i]);
      return data;
    }
    // A short bank of damped resonances excited by an impact. The shoe
    // has two contacts with the floor and a quieter rolling sole.
    function hit(delay, level, hz, tail, hiss, cut, fall = 0) {
      const begin = Math.round(delay * rate),
        speed = tau * hz;
      let breath = 0;
      for (let i = begin; i < data.length; i++) {
        const t = (i - begin) / rate;
        const a = level * Math.min(1, t * 1360) * Math.exp(-t / tail);
        if (a < 0.00003 && t > tail) break;
        breath += cut * (rnd() - breath);
        data[i] += a * (Math.sin(speed * t + fall * (1 - Math.exp(-t * 96))) + hiss * breath);
      }
    }
    if (kind === 'plate') {
      hit(0, 0.18, 1268, 0.035, 0.73, 0.55);
      hit(0.008, 0.22, 2085, 0.082, 0.16, 0.81);
      hit(0.012, 0.11, 3301, 0.031, 0.1, 0.69);
      hit(0.068, 0.13, 872, 0.043, 0.39, 0.83);
    } else if (kind === 'latch') {
      hit(0, 0.53, 109, 0.05, 1.12, 0.18, 4);
      hit(0.016, 0.25, 311, 0.023, 0.37, 0.4);
      hit(0.055, 0.26, 0, 0.071, 2, 0.51);
      hit(0.115, 0.28, 63, 0.036, 0.25, 0.2, 3);
    } else if (kind === 'key') {
      hit(0, 0.48, 558, 0.007, 0.68, 0.48);
      hit(0.012, 0.29, 1349, 0.007, 1, 0.4);
    } else {
      const soft = kind === 'rug',
        hard = kind === 'tile';
      hit(0.001, soft ? 0.34 : 0.52, hard ? 97 : 71, 0.037, 1.26, 0.11, 4.5);
      hit(0.002, soft ? 0.12 : 0.26, hard ? 281 : 152, 0.019, 1, hard ? 0.54 : 0.3, 1);
      hit(0.023, 0.24, 0, 0.062, 1, soft ? 0.14 : 0.28);
      hit(0.072, soft ? 0.16 : 0.29, hard ? 164 : 108, 0.021, 1.23, 0.24, 1.3);
      if (hard) hit(0.004, 0.205, 855, 0.033, 0.47, 0.67);
      else if (!soft) hit(0.044, 0.11, 211, 0.05, 0.27, 0.23);
    }
    // Quiet early returns from floor and walls.
    for (const [delay, level] of [
      [0.013, 0.083],
      [0.034, 0.065],
      [0.058, 0.036],
    ]) {
      const n = Math.round(delay * rate);
      for (let i = data.length - 1; i >= n; i--) data[i] += data[i - n] * level;
    }
    return data;
  }
  function create(signal, unavailable) {
    const Audio = root.AudioContext || root.webkitAudioContext;
    let ctx = null,
      level = 0,
      master,
      wind,
      stream,
      drops;
    const buffers = new Map(),
      active = new Set();
    let serial = 0;
    const visible = () => !document.hidden && document.hasFocus();
    function silence() {
      for (const node of active) node.stop();
      active.clear();
    }
    function close() {
      level = 0;
      if (!ctx) return;
      const old = ctx;
      ctx = null;
      silence();
      master.gain.value = 0;
      old.close().catch(() => {});
      buffers.clear();
      wind = drops = stream = master = null;
    }
    function fail(current) {
      if (signal.aborted || current !== ctx) return;
      close();
      unavailable();
    }
    function sync() {
      if (!ctx) return;
      const current = ctx;
      if (!visible()) {
        silence();
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.value = 0;
        ctx.suspend().catch(() => {});
        return;
      }
      master.gain.setTargetAtTime(level / 100, ctx.currentTime, 0.022);
      ctx.resume().catch(() => fail(current));
    }
    function sample(kind, channels = 1) {
      if (buffers.has(kind)) return buffers.get(kind);
      const a = wave(kind, 19);
      const b = ctx.createBuffer(channels, a.length, rate);
      b.copyToChannel(a, 0);
      if (channels === 2) b.copyToChannel(wave(kind, 131), 1);
      buffers.set(kind, b);
      return b;
    }
    function voice(kind, loop) {
      const node = ctx.createBufferSource(),
        gain = ctx.createGain(),
        pan = ctx.createStereoPanner();
      node.buffer = sample(kind, loop ? 2 : 1);
      node.loop = loop;
      node.connect(gain).connect(pan).connect(master);
      gain.gain.value = 0;
      return { node, volume: gain.gain, direction: pan.pan };
    }
    function track(kind, clip, gain, pan = 0) {
      if (!clip && !gain) return null;
      if (!clip) {
        clip = voice(kind, true);
        clip.node.start();
      }
      if (!gain) {
        clip.volume.setTargetAtTime(0, ctx.currentTime, 0.033);
        clip.node.stop(ctx.currentTime + 0.236);
        return null;
      }
      if (gain !== clip.gain) clip.volume.setTargetAtTime(gain, ctx.currentTime, 0.09);
      if (pan !== clip.pan) clip.direction.setTargetAtTime(pan, ctx.currentTime, 0.036);
      clip.gain = gain;
      clip.pan = pan;
      return clip;
    }
    function listen({ p, yaw, sky, air, opening = 0, tap = 0, source = [4.719, 1.132, 2.952] }) {
      if (!ctx) return;
      const near = ear(p, yaw);
      // The same opening envelope drives the jet radius and sound.
      if (tap > 0 || stream) {
        const dx = source[0] - p[0],
          dz = source[2] - p[1];
        const pan = (0.62 * (dx * Math.cos(yaw) + dz * Math.sin(yaw))) / Math.max(0.21, Math.hypot(dx, dz));
        stream = track('tap', stream, 0.47 * Math.sqrt(tap), pan);
      }
      const room = S.HomeMap.room(p);
      const gap = (opening / 100) * (room === 'bedroom' || room === 'bath' ? 0.13 : 1);
      drops = track('rain', drops, sky === 'rain' ? near.gain * (0.45 + 0.39 * gap) : 0, near.pan);
      const speed = Math.max(0, (air - 0.1) / 3.9);
      const d = Math.hypot(p[0] + 4.65, p[1] + 1.58);
      wind = track('air', wind, (0.23 * speed) / (1 + 0.27 * d) + 0.18 * gap * near.gain, near.pan * gap);
    }
    function play(kind, gain, pan = 0) {
      if (!ctx || !visible() || active.size >= 8) return;
      const { node, volume, direction } = voice(kind, false);
      direction.value = pan;
      volume.value = gain;
      // Small pitch differences between successive impacts.
      node.playbackRate.value = 1 + 0.055 * Math.sin(++serial * 2.41);
      node.onended = () => active.delete(node);
      active.add(node);
      node.start();
    }
    function step(player, metres) {
      if (!ctx) return;
      const hit = footfall(player, metres);
      if (hit) play(hit.kind, hit.kind === 'rug' ? 0.18 : 0.255, hit.side * 0.16);
    }
    function action(cfg, from, to) {
      const { kind, id, foods } = cfg;
      if (!ctx || to <= from) return;
      if (id === 'desk') {
        // Match the two lowest wrist positions in each typing cycle.
        for (const side of [-1, 1]) {
          const index = (x) => Math.floor(x * 7 + 0.25 + side / tau);
          if (index(to) > index(from)) play('key', 0.108, side * 0.22);
        }
      } else if (['meal', 'water', 'coffee'].includes(kind)) {
        const parts = kind === 'water' ? S.HomeCup.cycles(cfg) : foods?.length || 1;
        if (Math.floor(to * parts + 0.07) > Math.floor(from * parts + 0.07)) play('plate', 0.132, 0.135);
      }
    }
    // The first context is only created by an explicit positive setting.
    // Volume stays outside the saved state. Neither undo nor a file can
    // start audio playback or override a listener's mute.
    function set(n) {
      if (!Number.isInteger(n) || n < 0 || n > 100) return;
      if (n === 0) return close();
      try {
        if (!ctx) {
          ctx = new Audio({ latencyHint: 'interactive' });
          master = ctx.createGain();
          master.gain.value = 0;
          master.connect(ctx.destination);
        }
        level = n;
        sync();
      } catch {
        fail(ctx);
      }
    }
    function safe(fn) {
      return (...args) => {
        if (!ctx) return;
        try {
          fn(...args);
        } catch {
          fail(ctx);
        }
      };
    }
    document.addEventListener('visibilitychange', sync, { signal });
    root.addEventListener('focus', sync, { signal });
    root.addEventListener('blur', sync, { signal });
    signal.addEventListener('abort', close, { once: true });
    return {
      set,
      listen: safe(listen),
      step: safe(step),
      action: safe(action),
      play: safe(play),
      get level() {
        return level;
      },
      available: !!Audio,
    };
  }
  S.HomeSound = Object.freeze({ rate, wave, footfall, floor, ear, create });
})(globalThis);

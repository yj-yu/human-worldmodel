"""Compare cached and uncached anatomy pixels with local software WebGL."""

import argparse
import json

from home_browser import ASSETS, launch, room_page
from playwright.sync_api import sync_playwright

EXTRA = """
atlas_data atlas_details skin_model world_data atlas_renderer body
meal_model pathway urinary_data urinary gastric_data gastric gastric_fill gastric_render gastric_cycle_data home_gastric pathway_mesh lv_data lv
breath_data lung_model home_breath home_dishes home_section gait_rig home_limbs home_section_gl home_swallow
"""

COMPARE = """
() => {
  const S = HWMStudio,
    R = S.HomeRender,
    H = S.HomeSection;
  const room = window.probeRoom,
    canvas = document.getElementById('out');
  const gl = canvas.getContext('webgl2');
  const data = S.HomeDay.initial().run.data;
  const base = {
    ...S.HomePlayer.initial(),
    follow: true,
    zoom: 1,
    at: 0,
    data,
    minute: 480,
    lights: 'auto',
  };
  let pairs = 0,
    changed = 0,
    serial = 0;
  const moving = [];
  function draw(mode, peel, phase, reference, trace = null, moving = true, swallow = null, intake = null, gastric = null) {
    const motion = S.HomeBreath.read(data, 0, { elapsed: 0, turns: 0 }, phase);
    const section = {
      mode,
      peel,
      selected: 0,
      solo: false,
      ribs: true,
      azimuth: 0,
      tilt: 0,
      zoom: 1,
      volume: 100,
      contrast: 1,
      transit: intake || [0, 0],
      intake: !!intake,
      gastric,
      trace,
      swallow,
      ...H.sample(data, 0, motion, (phase * data.hr[0]) / data.breaths[0]),
    };
    // A tap uses the full ID and colour passes. Pick the outermost
    // pixel and ignore the result to keep the pose and selection fixed.
    if (reference) section.hit = { x: 0, y: 0, serial: ++serial, finish() {} };
    const scene = { ...base, section, motion };
    room.render(R.camera(canvas.clientWidth, canvas.clientHeight, scene, room.rig), scene, moving);
    const { width: w, height: h } = canvas,
      pixels = new Uint8Array(4 * w * h);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const err = gl.getError();
    if (err || gl.isContextLost() || !room.info().section) throw Error('Illegal frame ' + err);
    return pixels;
  }
  for (let mode = 0; mode < H.sets.length; mode++) {
    for (const peel of [0, 34]) {
      let first;
      for (const phase of [0, 0.23, 0.41, 0.73]) {
        const a = draw(mode, peel, phase, true),
          b = draw(mode, peel, phase, false);
        if (!first) first = a;
        if (!mode && !peel && phase === 0.41)
          changed = a.reduce((n, x, i) => n + Number(x !== first[i]), 0);
        const at = a.findIndex((p, i) => p !== b[i]);
        if (at !== -1) throw Error(JSON.stringify({ mode, peel, phase, at, full: a[at], reuse: b[at] }));
        pairs++;
      }
    }
    moving.push(room.info().section.triangles);
  }
  const { frames, restored } = room.info().section;
  if (frames !== 2 * pairs || restored !== (3 * pairs) / 4 || !changed || moving[0] !== 79554)
    throw Error('Missing frames');
  // Keep volume, pose and camera fixed. Changing the dissolved glucose,
  // a marked band or its status must invalidate both colour caches. A
  // repeated pass has to match a full render including the membrane.
  const changes = [];
  for (const moving of [true, false]) {
    let last;
    const flow = [0.4, 0.5, 0.6, 0.7, 0.8];
    const states = [
      null,
      [0.22, 0, 0, 5, ...flow],
      [0.22, 3, 0, 5, ...flow],
      [0.22, 3, 0, 5, ...flow.slice(0, 3), 0.1, 0.8],
      [0.22, -1, 1, 5, ...flow],
      [0.87, -1, 1, 5, ...flow],
      [-1, -1, 0, 5, ...flow],
    ];
    for (const trace of states) {
      const b = draw(4, 0, 0, false, trace, moving),
        a = draw(4, 0, 0, true, trace, moving);
      const at = a.findIndex((p, i) => p !== b[i]);
      if (at !== -1) throw Error(JSON.stringify({ trace, moving, at, full: a[at], reuse: b[at] }));
      if (last) {
        const n = a.reduce((n, v, i) => n + Number(v !== last[i]), 0);
        if (!n) throw Error('Invisible marker ' + JSON.stringify({ trace, moving }));
        changes.push(n);
      }
      last = a;
    }
  }
  // Reversing through either texture should keep the organ and its
  // moving bolus exactly in step, even with the static cache enabled.
  const transitChanges = [];
  const states = [
    ['jelly', 1.8], ['jelly', 4.3], ['liquid', 4.3],
    ['jelly', 9.9], ['jelly', 11.7], ['jelly', 1.8],
  ];
  for (const moving of [true, false]) {
    let last, first;
    for (const [type, seconds] of states) {
      const { signal } = S.HomeSwallow.sample(type, seconds);
      const b = draw(3, 0, 0, false, null, moving, signal),
        a = draw(3, 0, 0, true, null, moving, signal);
      const at = a.findIndex((p, i) => p !== b[i]);
      if (at !== -1) throw Error(JSON.stringify({ type, seconds, moving, at, full: a[at], reuse: b[at] }));
      if (last) {
        const n = a.reduce((n, v, i) => n + Number(v !== last[i]), 0);
        if (n < 8) throw Error('Invisible swallow ' + JSON.stringify({ type, seconds, moving, n }));
        transitChanges.push(n);
      } else first = a;
      last = a;
    }
    if (first.some((v, i) => v !== last[i])) throw Error('Swallow did not rewind');
  }
  // Re-use the same measured state on both sides of the mode switch.
  // A new label must also invalidate the cached surfaces on its own.
  const intakeChanges = [];
  for (const moving of [true, false]) {
    let last, first;
    for (const intake of [null, [0, 0], [1, 0], [0, .3], [0, 0], null]) {
      const b = draw(3, 0, 0, false, null, moving, null, intake),
        a = draw(3, 0, 0, true, null, moving, null, intake);
      if (a.some((v, i) => v !== b[i])) throw Error('Stale label ' + JSON.stringify({ intake, moving }));
      if (last) {
        const n = a.reduce((n, v, i) => n + Number(v !== last[i]), 0);
        if (n < 8) throw Error('Invisible label ' + JSON.stringify({ intake, moving, n }));
        intakeChanges.push(n);
      } else first = a;
      last = a;
    }
    if (first.some((v, i) => v !== last[i])) throw Error('Intake did not rewind');
  }
  const waveChanges = [];
  for (const moving of [true, false]) {
    let last, first;
    for (const args of [[4,0],[4,.5],[4,.5,0],[4,.5,0,false],[9,.5],[4,1]]) {
      const wave = S.HomeGastric.signal(...args);
      const b = draw(3, 0, 0, false, null, moving, null, null, wave),
        a = draw(3, 0, 0, true, null, moving, null, null, wave);
      if (a.some((v, i) => v !== b[i])) throw Error('Stale stomach ' + JSON.stringify({ args, moving }));
      if (last) {
        const n = a.reduce((n, v, i) => n + Number(v !== last[i]), 0);
        if (n < 8) throw Error('Invisible wave ' + JSON.stringify({ args, moving, n }));
        waveChanges.push(n);
      } else first = a;
      last = a;
    }
    if (first.some((v, i) => v !== last[i])) throw Error('Gastric cycle did not close');
  }
  return { pairs, frames, restored, changed, moving, changes, transitChanges, intakeChanges, waveChanges };
}
"""


SETTLED = """
async () => {
  const S = HWMStudio,
    room = window.probeRoom,
    canvas = document.getElementById('out');
  const gl = canvas.getContext('webgl2'),
    data = S.HomeDay.initial().run.data;
  const motion = S.HomeBreath.read(data, 0, { elapsed: 0, turns: 0 }, 0);
  const base = {
    ...S.HomePlayer.initial(),
    follow: true,
    zoom: 1,
    at: 0,
    data,
    minute: 480,
    lights: 'auto',
    motion,
  };
  // Desktop panel margins and interior points scaled to the test canvas.
  // Exercise the normal, isolated, sliced and single-side projections.
  const states = [
    [
      0,
      {},
      [
        [749, 403, 960],
        [666, 389],
        [132, 518, 0],
      ],
    ],
    [1, {}, []],
    [2, {}, []],
    [3, { solo: true, selected: 805, zoom: 1.59 }, [[720, 434, 805]]],
    [4, {}, []],
    [
      5,
      {},
      [
        [756, 421, 1022],
        [746, 520],
        [432, 398, 0],
      ],
    ],
    [
      6,
      {},
      [
        [883, 315],
        [511, 530],
        [720, 684, 0],
      ],
    ],
    [
      7,
      {},
      [
        [795, 256, 1711],
        [777, 339],
        [600, 495, 0],
      ],
    ],
    [
      7,
      { side: 1, peel: 25 },
      [
        [731, 372],
        [720, 619],
      ],
    ],
    [
      7,
      { muscle: false },
      [
        [795, 256, 1022],
        [764, 620],
      ],
    ],
    // The right leg behind the wheel and the shin behind the shoe
    // both have atlas geometry but must fail the final visibility test.
    [
      7,
      {},
      [
        [590, 260, 1716],
        [636, 477, 0, 1068],
        [842, 570, 0, 1133],
      ],
      true,
    ],
  ];
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  const taps = [[], []],
    paints = [[], []];
  let hits = 0,
    misses = 0;
  // Check that expected occlusions still cover a structure after changes
  // to the rig. An empty background pixel would also return zero.
  const read = gl.readPixels;
  let raw;
  gl.readPixels = function (...args) {
    read.apply(this, args);
    if (args[2] === 1 && args[3] === 1) raw = args[6][0] + 256 * args[6][1];
  };
  const before = room.info();
  for (const [mode, extra, samples, riding] of states) {
    const section = {
      mode,
      peel: 0,
      selected: 0,
      solo: false,
      ribs: true,
      azimuth: 0,
      tilt: 0,
      zoom: 1,
      volume: 100,
      contrast: 1,
      transit: [0, 0],
      extended: true,
      side: 0,
      muscle: true,
      frame: {
        left: (w * 287) / 1440,
        right: (w * 287) / 1440,
        top: (h * 78) / 900,
        bottom: (h * (riding ? 174 : 112)) / 900,
      },
      ...S.HomeSection.sample(data, 0, motion, 0),
      ...extra,
    };
    const scene = { ...base, section };
    if (riding) {
      scene.p = S.HomeMap.stations.bike[0];
      scene.action = { id: 'bike', kind: 'ergometer', phase: 0.44, rpm: 70, hold: true };
    }
    if (S.HomeLimbs.active(section)) section.rig = room.inspectPose(scene, false);
    const view = S.HomeRender.camera(w, h, scene, room.rig);
    function render(fresh) {
      // A new data object forces a full pass at identical numeric state.
      if (fresh) scene.data = { ...data };
      room.render(view, scene, false);
      const err = gl.getError();
      if (err || gl.isContextLost() || !room.info().section) throw Error('Invalid frame ' + err);
    }
    function pick(x, y, fresh) {
      raw = null;
      return new Promise((resolve) => {
        section.hit = { x: x / 1440, y: 1 - y / 900, finish: resolve };
        render(fresh);
      });
    }
    for (const [x, y, id, hidden] of samples) {
      const t0 = performance.now(),
        full = await pick(x, y, true),
        firstRaw = raw,
        t1 = performance.now();
      const tile = await pick(x, y, false);
      taps[0].push(t1 - t0);
      taps[1].push(performance.now() - t1);
      if (full !== tile || (id != null && full !== id) || raw !== firstRaw || (hidden && raw !== hidden))
        throw Error(JSON.stringify({ mode, x, y, full, tile, id, firstRaw, raw, hidden }));
      if (full) hits++;
      else misses++;
    }
    function pixels(fresh) {
      section.hit = null;
      render(fresh);
      const rgba = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      return rgba;
    }
    const first = pixels(true);
    section.contrast = 0.58;
    if (!section.solo) section.selected = [960, 960, 960, 805, 960, 1022, 1948, 1711][mode];
    const t0 = performance.now(),
      reuse = pixels(false),
      t1 = performance.now(),
      full = pixels(true);
    paints[0].push(performance.now() - t1);
    paints[1].push(t1 - t0);
    if (!first.some((c, i) => c !== full[i])) throw Error('No visible change');
    const at = full.findIndex((c, i) => c !== reuse[i]);
    if (at !== -1) throw Error(JSON.stringify({ mode, at, full: full[at], reuse: reuse[at] }));
  }
  gl.readPixels = read;
  const after = room.info(),
    picks = after.section.singlePicks - before.section.singlePicks;
  const images = after.reusedRoom - before.reusedRoom;
  if (images !== states.length || picks !== hits + misses) throw Error('Missing settled frame or pick');
  const detailed = after.deferredStills - before.deferredStills;
  const available = gl.getExtension('EXT_color_buffer_float');
  const expected = available ? 2 * states.length + picks : 0;
  if (detailed !== expected || after.contourReady !== !!available)
    throw Error(JSON.stringify({ detailed, expected, filtered: after.contourReady }));
  function medians([full, reuse]) {
    function median(x) {
      x.sort((a, b) => a - b);
      return Math.round((x[Math.floor((x.length - 1) / 2)] + x[Math.floor(x.length / 2)]) / 2);
    }
    return { full: median(full), reuse: median(reuse) };
  }
  return { images, picks, hits, misses, detailed, tap_ms: medians(taps), redraw_ms: medians(paints) };
}
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium")
    parser.add_argument("--forward", action="store_true", help="Mask float targets")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = launch(pw, args.chromium)
        try:
            page = room_page(browser, 424, 295)
            for name in EXTRA.split():
                page.add_script_tag(path=ASSETS / f"hwm_{name}.js")
            if args.forward:
                page.evaluate("""() => {
                  const c = document.getElementById('out');
                  const create = c.getContext.bind(c);
                  c.getContext = (...args) => {
                    const gl = create(...args);
                    if (gl && !gl.masked) {
                      const ext = gl.getExtension.bind(gl);
                      gl.getExtension = name => name === 'EXT_color_buffer_float' ? null : ext(name);
                      gl.masked = true;
                    }
                    return gl;
                  };
                }""")
            page.evaluate("""() => {
              const room=HWMStudio.HomeRender.create(document.getElementById('out'),()=>{});
              if(!room.software)throw Error('Run with SwiftShader');
              window.probeRoom=room;
            }""")
            page.wait_for_function("probeRoom.info().ready", timeout=45000)
            print(json.dumps(page.evaluate(COMPARE)))
            page.set_viewport_size({"width": 480, "height": 300})
            print(json.dumps(page.evaluate(SETTLED)))
        finally:
            browser.close()


if __name__ == "__main__":
    main()

"""Compare cached and uncached anatomy pixels with local software WebGL."""

import argparse
import json

from home_browser import ASSETS, launch, room_page
from playwright.sync_api import sync_playwright

EXTRA = """
atlas_data atlas_details skin_model world_data atlas_renderer body
meal_model pathway urinary_data urinary gastric pathway_mesh lv_data lv
breath_data lung_model home_breath home_dishes home_section gait_rig home_limbs home_section_gl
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
  function draw(mode, peel, phase, reference) {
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
      transit: [0, 0],
      ...H.sample(data, 0, motion, (phase * data.hr[0]) / data.breaths[0]),
    };
    // A tap uses the full ID and colour passes. Pick the outermost
    // pixel and ignore the result to keep the pose and selection fixed.
    if (reference) section.hit = { x: 0, y: 0, serial: ++serial, finish() {} };
    const scene = { ...base, section, motion };
    room.render(R.camera(canvas.clientWidth, canvas.clientHeight, scene, room.rig), scene, true);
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
  return { pairs, frames, restored, changed, moving };
}
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = launch(pw, args.chromium)
        try:
            page = room_page(browser, 424, 295)
            for name in EXTRA.split():
                page.add_script_tag(path=ASSETS / f"hwm_{name}.js")
            page.evaluate("""() => {
              const room=HWMStudio.HomeRender.create(document.getElementById('out'),()=>{});
              if(!room.software)throw Error('Run with SwiftShader');
              window.probeRoom=room;
            }""")
            page.wait_for_function("probeRoom.info().ready", timeout=45000)
            print(json.dumps(page.evaluate(COMPARE)))
        finally:
            browser.close()


if __name__ == "__main__":
    main()

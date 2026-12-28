"""Measure CPU playback of paired recovery, live motion or a tracked foot on a staged Pages build.

Requires Chromium and Playwright. One write per frame is counted at the single
panel or the right half of the pair. These are canvas updates. Hardware scanout is
not observable here. Run on an idle machine.
"""

from __future__ import annotations

import argparse
import json
import shutil
import statistics
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


NO_WEBGL = """() => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(type,...rest){
    return type === 'webgl2' ? null : get.call(this,type,...rest);
  };
}"""
SWIFT = ["--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
VIEWS = {
    "recovery": ("chest", "heart", "body"),
    "motion": ("state", "muscle", "skeleton", "circulation", "chest", "rest"),
    "foot": ("oblique", "dorsum", "sole"),
}
RECORD = """single=>{
    const proto=CanvasRenderingContext2D.prototype,save=proto.putImageData,log=window.hwmSample={rows:[]};
    proto.putImageData=function(image,x,...args){
      const v=save.call(this,image,x,...args);
      if((single?x===0:x>0)&&this.canvas.closest('#w-surface'))log.rows.push([performance.now(),this.canvas.width,this.canvas.height]);
      return v;
    }
  }"""
SAMPLE = """async single=>{
  const log=window.hwmSample; log.rows=[];
  const read=()=>window.__HWM_STUDIO_API__.world.diagnostics();
  let before=read(),begin=performance.now();
  await new Promise(done=>setTimeout(done,5000));
  let end=performance.now(),after=read();
  let rows=log.rows;
  const active = single ? after.liveMotion : after.recovery;
  const player = single ? active.pipeline : active.playback;
  const foot = active.support;
  const view = foot ? (foot.upper ? "dorsum" : foot.lower ? "sole" : "oblique") :
    single ? (active.posed ? active.layer : "rest") : active.view;
  const gaps=rows.slice(1).map((row,i)=>row[0]-rows[i][0]).sort((a,b)=>a-b);
  return {
    durationMs:end-begin,updates:rows.length,steps:after.frames-before.frames,
    gap50:gaps[gaps.length>>1],gap90:gaps[Math.floor(gaps.length*0.9)],
    view,backend:after.backend,renderer:after.surfaceBackend,
    seconds:single?active.seconds-before.liveMotion.seconds:active.elapsed-before.recovery.elapsed,
    sizes:[...new Set(rows.map(row=>row.slice(1).join('x')))],
    workers:player?.workers||0,disabled:!!player?.disabled,
    submittedHz:1000*rows.length/(end-begin)
  };
    }"""


def measure(pw, site: Path, mode: str, scene: str = "recovery") -> dict:
    single = scene != "recovery"
    route = "motion/foot/right" if scene == "foot" else scene
    cpu = mode == "cpu"
    errors = []
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(site))) as server:
        client = pw.chromium.launch(
            executable_path=shutil.which("chromium"),
            args=["--disable-gpu"] if cpu else SWIFT,
        )
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            page = client.new_page(
                viewport={"width": 1536, "height": 970}, locale="ko-KR", reduced_motion="reduce"
            )
            page.set_default_timeout(120000)
            page.on("pageerror", lambda error: errors.append(str(error)))
            if cpu:
                page.add_init_script(f"({NO_WEBGL})()")
            page.goto(
                f"http://127.0.0.1:{server.server_port}/#world/{route}", wait_until="domcontentloaded"
            )
            page.wait_for_selector("#w-surface canvas:visible")
            page.wait_for_selector("#opening", state="hidden")
            api = "window.__HWM_STUDIO_API__.world.diagnostics()"
            page.wait_for_function(api + ".frames > 0")
            revision = page.evaluate("document.documentElement.dataset.revision")
            net = []
            local = f"blob:http://127.0.0.1:{server.server_port}/"
            page.on("request", lambda req: None if req.url.startswith(local) else net.append(req.url))
            page.context.set_offline(True)
            page.evaluate(RECORD, single)
            rows = []

            prefix = "mv" if single else "rt"

            def tap(key):
                page.locator(f'#hwm-world [data-w="{prefix}-{key}"]:visible').first.click()

            for view in VIEWS[scene]:
                if single:
                    if scene == "foot":
                        if view != "oblique":
                            tap("foot-top" if view == "dorsum" else "foot-bottom")
                        tap("layer-state")
                    else:
                        tap("layer-" + ("state" if view == "rest" else view))
                    # Start well inside the default walk or after its stop.
                    page.locator("#wmv-second").evaluate(
                        "(el,x)=>{el.value=x;el.dispatchEvent(new Event('input',{bubbles:true}))}",
                        3607 if view == "rest" else 3530,
                    )
                else:
                    tap("at-60")
                tap("play")
                page.wait_for_timeout(2700)
                sample = page.evaluate(SAMPLE, single)
                if sample["backend"] != ("Canvas 2D" if cpu else "WebGL 2 · software"):
                    raise RuntimeError(f"Expected {mode}, got {sample['backend']}")
                if (
                    sample["view"] != view
                    or sample["updates"] < 2
                    or sample["seconds"] <= 0
                    or sample["disabled"]
                    or page.evaluate(api + ".shaderErrors")
                    or errors
                    or net
                ):
                    raise RuntimeError(f"Bad sample {sample}, errors {errors}, requests {net}")
                tap("play")
                if not single and view != "body":
                    tap("view")
                rows.append(sample)
            return {"condition": mode, "revision": revision, "chromium": client.version, "views": rows}
        finally:
            client.close()
            server.shutdown()
            thread.join()


def compare(
    site: Path, rounds: int, mode: str, baseline: Path | None = None, scene: str = "recovery"
) -> dict:
    builds = [("candidate", site)]
    if baseline:
        builds.insert(0, ("baseline", baseline))
    if rounds < 1 or any(not (folder / "index.html").is_file() for _, folder in builds):
        raise ValueError("Supply staged Pages directories and at least one round")
    conditions = ("cpu", "swift") if mode == "both" else (mode,)
    runs = []
    with sync_playwright() as pw:
        for i in range(rounds):
            for condition in conditions:
                for version, folder in builds[::-1] if i % 2 else builds:
                    runs.append(
                        {"trial": i + 1, "version": version, **measure(pw, folder, condition, scene)}
                    )
    medians = {}
    for condition in conditions:
        medians[condition] = {}
        for version, _ in builds:
            records = [
                v
                for r in runs
                if r["version"] == version and r["condition"] == condition
                for v in r["views"]
            ]
            medians[condition][version] = {
                k: round(statistics.median(v["submittedHz"] for v in records if v["view"] == k), 2)
                for k in VIEWS[scene]
            }
    return {"scene": scene, "viewport": [1536, 970], "medianHz": medians, "runs": runs}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("site", type=Path)
    cli.add_argument("--baseline", type=Path)
    cli.add_argument("--mode", choices=("cpu", "swift", "both"), default="both")
    cli.add_argument("--scene", choices=tuple(VIEWS), default="recovery")
    cli.add_argument("--rounds", type=int, default=3)
    args = cli.parse_args()
    print(json.dumps(compare(args.site, args.rounds, args.mode, args.baseline, args.scene), indent=2))

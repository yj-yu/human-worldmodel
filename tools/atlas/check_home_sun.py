"""Compare the apartment shadow sampler to direct Embree rays, offline.

The optional second check compares direction against Astronomy Engine.
No rendered image or generated sample is added to the Studio.
"""

import argparse
import base64
import datetime as dt
import json
import math
import statistics
import subprocess
from pathlib import Path

import numpy as np
from embreex import mesh_construction, rtcore_scene
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parents[1] / "src/human_worldmodel/studio3d/assets"
SPEC = {"width": 294, "height": 225, "heights": [0, 0.812, 1.425]}
MODULES = [
    "map",
    "day",
    "sun",
    "mesh",
    "room",
    "materials",
    "cup",
    "kitchen",
    "pantry",
    "tray",
    "footsteps",
    "gait",
    "sneaker",
    "avatar",
    "wash",
    "actor",
    "screen",
    "light",
    "follow",
    "visibility",
    "windows",
    "render",
    "player",
]
CASES = (
    [("2026-05-05", 123, t) for t in (420, 480, 540, 600, 660, 720, 750, 820)]
    + [("2026-12-22", 180, t) for t in (540, 620, 740, 880, 960)]
    + [("2026-06-21", 270, t) for t in (810, 945, 1075)]
    + [("2026-03-20", a, t) for a, t in [(0, 725), (90, 470), (180, 750), (270, 930)]]
)


def render(browser):
    page = browser.new_page(viewport={"width": SPEC["width"], "height": SPEC["height"]})
    page.context.set_offline(True)
    page.set_content(
        '<body style="margin:0"><canvas id="out" style="display:block;width:100%;height:100%"></canvas></body>'
    )
    for n in ["math", "food_data", "foods", "dynamics", "session", "walkway_motion"] + [
        "home_" + i for i in MODULES
    ]:
        page.add_script_tag(path=ASSETS / ("hwm_" + n + ".js"))
    # Only the cosmetic desk clock needs this dependency.
    page.evaluate("HWMStudio.WorldView={clock:()=> '00:00'}")
    page.add_script_tag(path=HERE / "sun_probe.js")
    page.evaluate("spec=>window.probe=checkHomeSun(spec)", SPEC)
    for index, (date, azimuth, t) in enumerate(CASES, 1):
        cfg = {"sun": {"date": date, "facing": azimuth}, "minute": t}
        result = page.evaluate("cfg=>window.probe(cfg)", cfg)
        if result["maps"] != index or result["size"] == 0:
            raise AssertionError("Missing directional shadow map")
        yield result
    page.close()


def geometry():
    # The CPU reference includes even surfaces culled from the eye view.
    script = """
for(const key of ['map','mesh','room'])require('./hwm_home_'+key);
const {HomeMesh:G,HomeRoom:R}=HWMStudio;
const room=R.build();
G.layout(room,2048,54);
const {vertices,indices}=G.arrays(room);
const positions=vertices.filter((x,i)=>i%13<3);
const encode=v=>Buffer.from(v.buffer).toString('base64');
process.stdout.write(JSON.stringify([encode(positions),encode(indices)]));
"""
    pos, tri = json.loads(subprocess.check_output(["node", "-e", script], cwd=ASSETS))
    vertices = np.frombuffer(base64.b64decode(pos), dtype="<f4").reshape(-1, 3)
    triangles = np.frombuffer(base64.b64decode(tri), dtype="<i4").reshape(-1, 3)
    print(f"{len(triangles):,} stationary triangles")
    scene = rtcore_scene.EmbreeScene()
    mesh = mesh_construction.TriangleMesh(
        scene, vertices=vertices.copy(), indices=triangles.copy()
    )
    return scene, mesh


def origins():
    w, h = SPEC["width"], SPEC["height"]
    y, x = np.mgrid[:h, :w]
    x = -4.8 + 9.8 * (x + 0.5) / w
    z = -3.75 + 7.5 * (y + 0.5) / h
    planes = [
        np.stack([x, np.full_like(x, height + 0.0001), z], -1).reshape(-1, 3)
        for height in SPEC["heights"]
    ]
    return np.concatenate(planes).astype("f")


def check_shadow(chromium):
    scene, mesh = geometry()
    points = origins()
    count = positive = expected = both = 0
    error = 0.0
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=chromium,
            headless=True,
            args=[
                "--enable-webgl",
                "--use-gl=angle",
                "--use-angle=swiftshader",
                "--enable-unsafe-swiftshader",
            ],
        )
        for case, result in zip(CASES, render(browser), strict=True):
            levels = (
                np.concatenate(
                    [
                        np.frombuffer(base64.b64decode(b), np.uint8)
                        for b in result["frames"]
                    ]
                )
                / 255
            )
            direction = np.broadcast_to(result["ray"], points.shape).astype("f").copy()
            # Match the depth span. Distant city blocks are scenery.
            visible = scene.run(points, direction, query="DISTANCE") > 18
            predicted = levels > 0.5
            count += len(visible)
            positive += int(predicted.sum())
            expected += int(visible.sum())
            both += int((predicted & visible).sum())
            error += np.abs(levels - visible).sum()
            print(
                *case, result["size"], f"{np.mean(predicted == visible):.3%} agreement"
            )
        browser.close()
    # Keep the triangle mesh alive through the final intersection.
    del mesh
    agreement = 1 - (positive + expected - 2 * both) / count
    precision = both / max(1, positive)
    recall = both / max(1, expected)
    print(
        f"{count:,} points, visibility MAE {error / count:.5f}, agreement {agreement:.3%}, precision {precision:.3%}, recall {recall:.3%}"
    )
    if agreement < 0.99 or min(precision, recall) < 0.96:
        raise AssertionError("Check the depth transform, caster list and receiver bias")


def check_angles():
    import astronomy as ae

    observer = ae.Observer(37.5665, 126.978, 0)
    dates = [
        "2026-05-05",
        "2026-03-20",
        "2026-06-21",
        "2026-09-23",
        "2026-12-22",
        "2024-02-29",
        "2000-01-01",
        "2099-12-31",
    ]
    script = """
require('./hwm_math');
require('./hwm_home_sun');
const dates=JSON.parse(process.argv[1]);
const rays=date=>Array.from({length:1440},(_,t)=>HWMStudio.HomeSun.position(t,{date,facing:123}).ray);
process.stdout.write(JSON.stringify(dates.map(rays)));
"""
    computed = json.loads(
        subprocess.check_output(["node", "-e", script, json.dumps(dates)], cwd=ASSETS)
    )
    errors = []
    for date, rays in zip(dates, computed, strict=True):
        before = dt.date.fromisoformat(date) - dt.timedelta(days=1)
        utc = ae.Time.Make(before.year, before.month, before.day, 15, 0, 0)
        for minute, ray in enumerate(rays):
            t = utc.AddDays(minute / 1440)
            eq = ae.Equator(ae.Body.Sun, t, observer, True, True)
            loc = ae.Horizon(t, observer, eq.ra, eq.dec, ae.Refraction.Airless)
            az = math.radians(loc.azimuth - 123)
            alt = math.radians(loc.altitude)
            ref = [
                math.cos(alt) * math.sin(az),
                math.sin(alt),
                -math.cos(alt) * math.cos(az),
            ]
            dot = sum(v * w for v, w in zip(ray, ref, strict=True))
            errors.append(math.degrees(math.acos(min(1, max(-1, dot)))))
    print(
        f"{len(errors):,} minutes, mean angular error {statistics.mean(errors):.5f}°, maximum {max(errors):.5f}°"
    )
    if max(errors) > 0.02:
        raise AssertionError("Check KST, date and camera axes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium", help="Path to an installed Chromium browser")
    parser.add_argument(
        "--angles", action="store_true", help="Include the independent astronomy check"
    )
    args = parser.parse_args()
    if args.angles:
        check_angles()
    check_shadow(args.chromium)

"""Shared local Chromium setup for the offline apartment builds and probes."""

from pathlib import Path

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parents[1] / "src/human_worldmodel/studio3d/assets"
MODULES = [
    "map",
    "day",
    "sun",
    "rhythm",
    "pupil",
    "mesh",
    "room",
    "contact",
    "materials",
    "cup",
    "serving",
    "kitchen",
    "pantry",
    "tray",
    "footsteps",
    "gait",
    "pedal",
    "chair",
    "uroflow",
    "bath",
    "bed",
    "quilt",
    "bed_lens",
    "sneaker",
    "jaw",
    "avatar",
    "reach",
    "wash",
    "hob_render",
    "typing",
    "typing_text",
    "typing_rig",
    "typing_skin",
    "actor",
    "screen",
    "dial",
    "light",
    "follow",
    "visibility",
    "windows",
    "cushion",
    "render",
    "player",
]


def launch(pw, chromium):
    return pw.chromium.launch(
        executable_path=chromium,
        headless=True,
        args=[
            "--enable-webgl",
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
        ],
    )


def room_page(browser, width, height):
    page = browser.new_page(viewport={"width": width, "height": height})
    page.context.set_offline(True)
    page.set_content(
        '<body style="margin:0"><canvas id="out" style="display:block;width:100%;height:100%"></canvas></body>'
    )
    for n in [
        "math",
        "food_data",
        "time_use_data",
        "foods",
        "dynamics",
        "session",
        "walkway_motion",
        "pedal_data",
        "pedal_model",
        "chair_motion",
        "bed_motion",
    ] + ["home_" + i for i in MODULES]:
        page.add_script_tag(path=ASSETS / ("hwm_" + n + ".js"))
    # Only the cosmetic desk clock needs this dependency.
    page.evaluate("HWMStudio.WorldView={clock:()=> '00:00'}")
    return page

"""Exercise both WebGL motion paths offline on one Chromium adapter."""

import shutil
from pathlib import Path

import pytest

from tools.atlas.home_browser import ASSETS, HERE, launch, room_page


def test_home_renderer_matches_forward_and_restores_still():
    playwright = pytest.importorskip("playwright.sync_api")
    with playwright.sync_playwright() as pw:
        binary = (
            shutil.which("chromium")
            or shutil.which("google-chrome")
            or pw.chromium.executable_path
        )
        if not Path(binary).is_file():
            pytest.skip("Install Chromium for the offline apartment probe")
        browser = launch(pw, binary)
        try:
            page = room_page(browser, 560, 520)
            errors = []
            page.on("pageerror", errors.append)
            for name in (
                "sway_data",
                "sway_tasks",
                "sway_profiles",
                "home_sway",
                "home_section",
                "home_bedside",
                "home_particle_view",
            ):
                page.add_script_tag(path=ASSETS / f"hwm_{name}.js")
            page.add_script_tag(path=HERE / "renderer_probe.js")
            results = page.evaluate("checkMotionRenderer()")
            assert not errors
        finally:
            browser.close()
    if results is None:
        pytest.skip("Software WebGL 2 and EXT_color_buffer_float required")
    print(results)
    assert {"closed", "ajar", "open", "grasp", "handover", "reach"} <= results.keys()
    assert {"resume", "movingAgain"} <= results.keys()
    assert {"firm", "foam", "stillFoam"} <= results.keys()
    assert {"faster", "stillFaster"} <= results.keys()
    assert {"brightEye", "dimEye", "stillBrightEye", "stillDimEye"} <= results.keys()
    assert {"blocks", "lateBlocks", "stillBlocks", "stillLateBlocks"} <= results.keys()
    assert {"panelOn", "panelLater", "outletOn", "filter"} <= results.keys()
    assert {"typing", "stillTyping", "typist"} <= results.keys()
    assert {"shifted", "stillShifted", "latin", "hangul", "latinAgain"} <= results.keys()
    assert {"bathTurn", "bathDown", "bathSeated", "stillBath"} <= results.keys()
    assert {"asleepA", "awakeB", "asleepAgain", "bedside", "bedsideLater"} <= results.keys()
    assert len(results) >= 63
    for name in (
        "still",
        "stillFilter",
        "stillAsleep",
        "stillAwake",
        "stillBath",
        "stillTyping",
        "stillShifted",
        "stillBlocks",
        "stillLateBlocks",
        "stillMeal",
        "stillBrightEye",
        "stillDimEye",
        "stillPantry",
        "stillReturn",
        "stillFoam",
        "stillFaster",
    ):
        assert results[name]["changed"] == 0
    for name, sample in results.items():
        assert sample["lit"] > 0.01 * sample["count"], name
        assert sample["max"] <= 1, (name, sample)
        assert sample["changed"] < 0.005 * sample["count"], (name, sample)

"""Exercise both WebGL motion paths offline on one Chromium adapter."""

import shutil
import subprocess
from pathlib import Path

import pytest

from tools.atlas.home_browser import ASSETS, HERE, launch, room_page


def test_bath_replay_requires_three_exact_pairs_and_rejects_persistent_or_new_errors():
    if not shutil.which("node"):
        pytest.skip("Node checks synthetic image pairs")
    subprocess.run(
        ["node", str(Path(__file__).with_name("renderer_pairs.cjs"))],
        check=True,
        timeout=30,
    )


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
    assert {"settled", "rise"} <= results.keys()
    assert {"faster", "stillFaster"} <= results.keys()
    assert {"brightEye", "dimEye", "stillBrightEye", "stillDimEye"} <= results.keys()
    assert {"blocks", "lateBlocks", "stillBlocks", "stillLateBlocks"} <= results.keys()
    assert {"panelOn", "panelLater", "outletOn", "filter"} <= results.keys()
    assert {"typing", "stillTyping", "typist"} <= results.keys()
    assert {
        "shifted",
        "stillShifted",
        "latin",
        "hangul",
        "latinAgain",
    } <= results.keys()
    assert {"bathTurn", "bathDown", "bathSeated", "stillBath"} <= results.keys()
    assert {
        "asleepA",
        "awakeB",
        "asleepAgain",
        "bedside",
        "bedsideLater",
    } <= results.keys()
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
        sample = results[name]
        proof = sample.get("confirmation")
        if proof is None:
            assert sample["changed"] == 0, (name, sample)
        else:
            assert name == "stillBath"
            assert sample["changed"] == sample["max"] == 1
            assert proof["byte"] % 4 == 2
            assert abs(proof["initial"][0] - proof["initial"][1]) == 1
            assert proof["stable"] in proof["initial"]
            assert len(proof["pairs"]) == 4
            assert proof["pairs"].count([proof["stable"]] * 2) >= 3
    # A detailed food close-up uses a single visible sample and an edge
    # resolve. The forward fallback has multisampled coverage. Check the
    # two paths against each other, and each replay against itself.
    macro = results.pop("macro")
    assert macro["counts"] == [[3, 0], [5, 4]]
    for state in ("still0", "still1", "side"):
        sample = macro[state]
        assert 40 < sample["light"] < 200 and sample["black"] < 0.001
        assert sample["meanDelta"] < 2.5 and sample["large"] < 0.02
    assert macro["change"]["large"] > 0.25
    assert macro["repeat"]["changed"] == macro["resume"]["changed"] == 0
    room = results.pop("room")
    assert room["paths"] == [0, 5]
    for state in ("landscape", "phone"):
        sample = room[state]
        assert 65 < sample["light"] < 210 and sample["black"] < 0.001
        assert sample["meanDelta"] < 1.5 and sample["large"] < 0.012
    assert room["iris"]["meanDelta"] < 0.5 and room["iris"]["large"] < 0.005
    assert 0.002 < room["aperture"]["large"] < 0.08
    assert room["rain"]["changed"] == room["replay"]["changed"] == 0
    for name, sample in results.items():
        assert sample["lit"] > 0.01 * sample["count"], name
        assert sample["max"] <= 1, (name, sample)
        assert sample["changed"] < 0.005 * sample["count"], (name, sample)

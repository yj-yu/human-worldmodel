"""Public crossing-speed benchmark. All generated visits here are synthetic."""

from __future__ import annotations

import json
import shutil
import subprocess

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import breaks_check as check
from tools.evidence import breaks_study as study

model = study.model
data = study.data


def make(n=8):
    rng = np.random.default_rng(120)
    y = rng.normal(70, 5, (n, 3, 4))
    y[:, :, 1:] += np.array([0, 2, 4.5])[None, :, None]
    return y


def test_arbitrary_actions_match_direct_causal_convolution():
    rng = np.random.default_rng(65)
    speed = rng.uniform(0, 6.5, 240)
    states = model.evolve(speed)
    assert states.shape == (241, 2)
    for i, tau in enumerate((10, 90)):
        kernel = np.exp(-np.arange(len(speed)) / tau)
        expected = np.convolve(speed / 3.2, kernel)[: len(speed)] / kernel[:5].sum()
        np.testing.assert_allclose(states[1:, i], expected, atol=1e-12)
    altered = speed.copy()
    altered[133:] = 0
    np.testing.assert_array_equal(model.evolve(altered)[:134], states[:134])
    np.testing.assert_allclose(model.evolve([3.2] * 5)[-1], 1)
    for bad in ([float("inf")], [float("nan")], [-1], [[1]]):
        with pytest.raises(ValueError):
            model.evolve(bad)


@pytest.mark.parametrize("timing", ("closing", "point", "following"))
def test_physical_units_and_alternative_evaluation(timing):
    a = make()
    binary = model.basis(timing, blind=True)
    np.testing.assert_allclose(binary[1], check.remaining(timing), atol=1e-13)
    np.testing.assert_array_equal(binary[1], binary[2])
    x = model.basis(timing)
    np.testing.assert_allclose(x[2], x[1] * (6 / 3.2), atol=1e-13)
    for change in (False, True):
        target, paths, levels, _ = model.forecast(a, change, timing)
        reference = check.independent(a, change, timing, 83)
        np.testing.assert_allclose(
            study.contrast(paths["light"]).mean(0), reference["mean"]
        )
        np.testing.assert_allclose(study.contrast(paths["duration"]), 0)
        expected = (a[:, :, :1] if change else 0) + model.rest_and_mean(target)
        np.testing.assert_allclose(levels["mean"], expected)
        w = study.counts(len(a), 83)
        actual = study.refitted(target, x, w)
        np.testing.assert_allclose(study.limits(actual), reference["refitted_interval"])


def test_permutation_and_exclusions_hold_for_predictions_and_repeated_copies():
    a = make()
    assert study.check_exclusion(a) < 1e-12
    p = np.random.default_rng(7).permutation(len(a))
    first = model.forecast(a, True, "closing")[1]
    second = model.forecast(a[p], True, "closing")[1]
    for k, path in first.items():
        np.testing.assert_allclose(path[p], second[k], atol=1e-12)
    w = np.array([0, 1, 3, 0, 0, 4, 0, 0])
    fits = model.omit_one(w)
    assert (np.diag(fits) == 0).all()
    assert fits[5].tolist() == [0, 1, 3, 0, 0, 0, 0, 0]
    y = model.response(a, False)
    single = np.zeros((1, len(a)))
    single[0, 1] = len(a)
    assert abs(study.refitted(y, model.basis("closing"), single)[0]) < 1e-14
    with pytest.raises(ValueError):
        model.fit(model.basis("point"), y, (1,), -w)
    with pytest.raises(ValueError):
        model.response(y, True)


def test_workbook_alignment_gate_and_numeric_handling():
    good = np.full((21, 3, 4), 81.0)
    systolic = good + 30
    assert data.aligned(systolic, good, good + 10)["include_sbp"]
    systolic[0, 2] += 6
    assert data.aligned(systolic, good, good + 10)["include_sbp"]
    systolic[1, 2, 1] += 8
    assert not data.aligned(systolic, good, good + 10)["include_sbp"]
    assert data.numeric([["71.3", 88]])[0].tolist() == [71.3, 88]
    for bad in [True, None, "71,3", "70 bpm", float("nan"), "NA"]:
        with pytest.raises(ValueError):
            data.numeric([[bad]])


def test_workbook_selection_uses_only_pinned_release_outside_checkout(tmp_path):
    pytest.importorskip("openpyxl")
    with pytest.raises(ValueError, match="outside"):
        data.load(study.OUTPUT)
    fake = tmp_path / "study.xlsx"
    fake.write_bytes(b"no participant data")
    with pytest.raises(ValueError, match="version 1"):
        data.load(fake)


def test_published_estimands_and_reference_paths():
    r = json.loads(study.OUTPUT.read_bytes())
    main = r["primary"]
    assert r["n"] == 21 and r["minutes"] == [60, 120, 180]
    assert r["pressure"]["within_one_mmHg"] == [84] * 3
    assert main["improved_tied_worse"] == [17, 0, 4]
    assert main["held_out_interval"][1] < 0 < main["refitted_interval"][1]
    assert main["minus_zero"] == pytest.approx(-0.55529519)
    assert r["exclusion_max_abs"] == 0
    assert r["references"]["equal_gru_steps"] == 24
    assert r["references"]["gru"][1] == r["references"]["gru"][2]
    for windows in r["channels"].values():
        for window in windows.values():
            for group in window.values():
                v = group["estimates"]["M-L"]["estimates"]
                assert v["duration"]["first_two"] == v["zero"]["first_two"]
                assert len(group["level_mae"]["light"]) == 3
                assert len(v["light"]["first_two"]["refitted_interval"]) == 2
    hr = r["channels"]["hr"]["closing"]
    assert (
        hr["raw"]["estimates"]["M-L"]["estimates"]["light"]["first_two"]["mae"]
        == main["mae"]
    )
    assert (
        hr["change"]["estimates"]["M-L"]["estimates"]["light"]["first_two"][
            "minus_zero"
        ]
        > 0
    )
    assert (
        r["channels"]["calf"]["point"]["change"]["estimates"]["M-L"]["estimates"][
            "light"
        ]["first_two"]["refitted_interval"][1]
        < 0
    )


@pytest.mark.skipif(shutil.which("node") is None, reason="Node is optional")
def test_network_is_speed_blind_when_every_step_is_aligned():
    r = json.loads(study.OUTPUT.read_bytes())["references"]
    script = study.OUTPUT.with_name("breaks_reference.cjs")
    measured = json.loads(subprocess.check_output(["node", str(script)], timeout=20))
    assert measured["equal_gru_steps"] == 24
    assert measured["sha256"] == r["sha256"]
    assert measured["gru"][0] != measured["gru"][1]
    np.testing.assert_allclose(measured["gru"], r["gru"], atol=1e-7, rtol=0)
    for timing, y in measured["fixed"]["hr"].items():
        np.testing.assert_allclose(y, r["fixed"]["hr"][timing], atol=1e-7, rtol=0)

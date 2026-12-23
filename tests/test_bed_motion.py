"""HAPT timing, leakage checks and uncertainty in the offline aggregate."""

import json
from zipfile import ZipFile

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import bed_motion as bed
from tools.evidence import bed_study as study


def test_only_inclusive_interval_enters_curve_and_axis_sign_does_not_matter():
    samples = np.array([[777, 0, 0], [-3, 0, 4], [0, 15, 0], [0, 0, 333]], float)
    clip = bed.Clip(1, "lie", samples)
    phase, time = clip.measure()
    assert time == 2 / 50
    assert phase[::25] == pytest.approx([0, 0.125, 0.25, 0.625, 1])
    assert clip.measure(-1, 0)[1] == 3 / 50
    assert clip.measure(0, -1)[1] == 1 / 50
    assert clip.measure(0, 1)[0][50] == pytest.approx(12.5 / 353)
    assert bed.progress(-samples[1:3, ::-1])[0] == pytest.approx(phase)
    with pytest.raises(ValueError):
        clip.measure(-2)
    for bad in (np.zeros((1, 3)), samples[:, 1:], samples * np.nan):
        with pytest.raises(ValueError):
            bed.progress(bad)


def test_overlapping_participants_rejected_even_with_correct_split_sizes(tmp_path):
    with ZipFile(tmp_path / "split.zip", "w") as z:
        for name, ids in (("Train", range(1, 22)), ("Test", range(21, 30))):
            z.writestr(
                f"{name}/subject_id_{name.lower()}.txt", "\n".join(map(str, ids))
            )
    with ZipFile(tmp_path / "split.zip") as z, pytest.raises(ValueError):
        bed.participants(z)


def test_people_weighted_before_pairing_and_loss_computed_per_bout():
    early = np.minimum(2 * bed.TIMES, 1)
    late = 1 - early[::-1]
    values = {
        (11, "lie"): [(early, 1), (early, 3), (early, 2)],
        (12, "lie"): [(late, 4)],
        (11, "sit"): [(late, 1)],
        (12, "sit"): [(early, 4), (late, 4)],
        (13, "sit"): [(late, 10)],
    }
    fit = bed.fit(values)
    assert study.pairs(values) == [11, 12]
    assert fit["lie"]["seconds"] == 3
    assert fit["sit"]["seconds"] == 4
    assert fit["lie"]["phase"] == pytest.approx(bed.TIMES)
    assert fit["sit"]["phase"][50] == pytest.approx(1 / 6)
    clocks = study.clocks(values)
    assert clocks["lie"]["seconds"]["pooled"] == 2.75
    assert clocks["lie"]["phase"]["pooled"] == pytest.approx(
        1 - clocks["sit"]["phase"]["pooled"][::-1]
    )
    losses = study.errors(values, clocks)
    assert losses["linear"].shape == (2, 2)
    assert losses["linear"][1, 1] == pytest.approx(2500 / 99)
    assert study.interior(bed.TIMES, True) == pytest.approx(bed.TIMES[1:-1])
    errors = {
        "separate": np.array([[2.0, 5.0], [6.0, 7.0]]),
        "baseline": np.array([[3.0, 6.0], [7.0, 8.0]]),
    }
    result = study.comparison(errors)["baseline"]["both_minus_baseline"]
    assert result == {"delta": -1, "wins": 2, "ties": 0, "interval": [-1, -1]}


def test_export_is_monotone_and_both_support_and_null_findings_survive():
    data = json.loads(
        bed.ASSET.read_text().split(".BedMotion = ")[1].strip().rstrip(";")
    )
    report = json.loads(study.OUTPUT.read_text())
    assert report["train"]["both"] == 20 and report["test"]["both"] == 9
    for name, count in (("lie", 21), ("sit", 20)):
        entry = data[name]
        x = entry["phase"]
        assert entry["people"] == report["train"][name]["people"] == count
        assert entry["bouts"] == 42
        assert report["test"][name]["bouts"] == 18
        assert entry["seconds"] == report["duration"][name]["separate"]
        assert len(x) == 101 and x[0] == 0 and x[-1] == 1 and min(np.diff(x)) > 0
    main = report["phase_pp"]
    assert main["separate"]["both"] == pytest.approx(3.35614666)
    assert main["reverse"]["both_minus_baseline"]["wins"] == 8
    for key in ("central_pp", "time_mae_s"):
        lo, hi = report[key]["pooled"]["both_minus_baseline"]["interval"]
        assert lo < 0 < hi
    assert len(report["boundary"]) == 9
    for record in report["boundary"]:
        table = record["phase_pp"]
        assert table["separate"] < table["pooled"] < table["reverse"]

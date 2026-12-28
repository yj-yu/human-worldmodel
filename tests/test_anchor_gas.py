"""Synthetic information-boundary tests and aggregate replication, no source rows."""

from copy import deepcopy
from io import BytesIO
import json
from zipfile import ZipFile

import numpy as np
import pytest

from tools.evidence import anchor_gas as gas
from tools.evidence import mouth_gas as prior
from tools.evidence import treadmill_gas as treadmill


def breaths(levels, u=1000):
    """Twelve equally spaced intervals per minute after a clock origin."""
    t = np.arange(len(levels) * 12 + 1) * 5
    c = np.repeat(levels, 12)
    return np.column_stack((t, np.full(len(t), u), np.r_[0, c], np.zeros((len(t), 3))))


def panel(n=8):
    return gas.prepare(
        [
            (i, breaths([600 + 90 * i, 720 + 14 * i, 820 + i, 800 + 2 * i], u=876 + 20 * i))
            for i in range(n)
            for _ in range(i % 2 + 1)
        ]
    )


def test_same_fluxes_never_merge_separate_sequences():
    x = breaths([500, 800, 930, np.nan, 930, 810, 820, 830])
    d, counts = gas.prepare([(0, np.vstack((x, x))), (0, x)])
    assert counts["restarts"] == 1 and counts["paired_files"] == 2
    assert d["h"].tolist() == [1, 2, 1, 2, 3] * 3
    assert d["first_c"].tolist() == [500, 500, 930, 930, 930] * 3
    assert d["c0"].tolist() == [500, 800, 930, 810, 820] * 3
    assert d["c"].tolist() == [800, 930, 810, 820, 830] * 3
    # Incomplete next minute, no eligible target.
    solo, _ = gas.prepare([(0, breaths([600, np.nan, 900]))])
    assert len(solo) == 0


def test_lambda_recovers_exact_synthetic_decay_and_resolves_ties():
    # Symmetric initial deviations keep fitted r exactly one.
    d, _ = gas.prepare(
        [
            (i, breaths([1000 + k, 1000 + k / 2, 1000 + k / 4, 1000 + k / 8]))
            for i, k in enumerate((-320, 320))
        ]
    )
    model = gas.fit(d)
    assert model["ratio"] == pytest.approx(1) and model["lambda"] == 0.5
    np.testing.assert_allclose(gas.predict(model, d)["discount"], d["c"])
    tied, _ = gas.prepare([(0, breaths([1024, 1024], 1024))])
    assert gas.fit(tied)["lambda"] == 0
    for decay, key in ((0, "ratio"), (1, "initial")):
        values = gas.predict({**model, "lambda": decay}, d)
        np.testing.assert_array_equal(values["discount"], values[key])


def test_discount_rule_is_isolated_from_later_readings():
    d, _ = panel()
    model = {**gas.fit(d), "lambda": 0.82, "forecast": [0.48, 0.52]}
    a = gas.predict(model, d)
    first = d["h"] == 1
    np.testing.assert_allclose(a["discount"][first], a["recent_discount"][first])
    np.testing.assert_allclose(a["initial"][first], a["recent"][first])
    changed = d.copy()
    changed["c0"][~first] += 320
    changed["c"] *= 10
    b = gas.predict(model, changed)
    for key in ("discount", "initial", "ratio", "lag", "fixed"):
        np.testing.assert_array_equal(a[key], b[key])
    for key in ("recent_discount", "recent", "forecast", "carry"):
        assert np.all(b[key][~first] > a[key][~first])
    changed = d.copy()
    changed["u"] *= 2
    c = gas.predict(model, changed)
    np.testing.assert_array_equal(c["forecast"], a["forecast"])
    np.testing.assert_allclose(c["discount"], a["discount"] * 2)


def test_held_code_never_influences_own_fit_even_with_multiple_files():
    d, _ = panel()
    held = d["code"] == 3
    assert len(np.unique(d["file"][held])) == 2
    original, _ = gas.cross_validate(d)
    poisoned = d.copy()
    poisoned["c"][held] += 2500
    changed, _ = gas.cross_validate(poisoned)
    for key in gas.RULES:
        np.testing.assert_array_equal(changed[key][held], original[key][held])
    assert np.any(changed["ratio"][~held] != original["ratio"][~held])
    # Repeating one code's whole file set leaves its total weight unchanged.
    copies = d[held].copy()
    copies["file"] += 1000
    doubled = np.concatenate((d, copies))
    a, b = gas.fit(d), gas.fit(doubled)
    for key in a:
        assert b[key] == pytest.approx(a[key])


def test_transfer_never_refits_either_training_parameter():
    x = panel()
    hold, counts = panel(n=6)
    base = gas.run_trial(x, (hold, counts), x, details=True)
    hold["c"] *= 5
    changed = gas.run_trial(x, (hold, counts), x, details=True)
    for key in ("parameters", "held_out", "treadmill", "fold_lambda_min_median_max"):
        assert base[key] == changed[key]
    assert base["walk"]["all"]["errors"] != changed["walk"]["all"]["errors"]
    assert base["walk"]["later"] == {"codes": 0, "files": 0, "pairs": 0, "suppressed": True}
    d, _ = panel(n=4)
    assert gas.evaluate(d, gas.predict(gas.fit(d), d))["suppressed"]


def sample_book(units="mL/min", clock="01:05"):
    shared = "".join(f"<si><t>{v}</t></si>" for v in ("t", "VO2", "VCO2", "s", units, clock))
    rows = [
        '<c r="J1" t="s"><v>0</v></c><c r="O1" t="s"><v>1</v></c><c r="P1" t="s"><v>2</v></c>',
        '<c r="J2" t="s"><v>3</v></c><c r="O2" t="s"><v>4</v></c><c r="P2" t="s"><v>4</v></c>',
        '<c r="J3"><v>5</v></c>',
        '<c r="J4" t="s"><v>5</v></c><c r="P4"><v>256</v></c><c r="O4"><v>317</v></c>',
        '<c r="O5"><v>995</v></c><c r="M5" t="str"><v>unused</v></c>',
        '<c r="J6"><v>0.001388888888888889</v></c><c r="O6"><v>359</v></c>',
    ]
    body = "".join(f'<row r="{i}">{r}</row>' for i, r in enumerate(rows, 1))
    f = BytesIO()
    with ZipFile(f, "w") as book:
        book.writestr("xl/sharedStrings.xml", f"<sst>{shared}</sst>")
        book.writestr("xl/worksheets/sheet1.xml", f"<worksheet><sheetData>{body}</sheetData></worksheet>")
    return f.getvalue()


def test_workbook_only_keeps_clocks_and_correct_gas_units():
    d = treadmill.workbook(sample_book())
    assert d.shape == (2, 6)
    np.testing.assert_array_equal(d[0, :3], [65, 317, 256])
    np.testing.assert_array_equal(d[1, :2], [120, 359])
    assert np.isnan(d[1, 2]) and np.isnan(d[:, 3:]).all()
    assert treadmill.workbook(sample_book(units="L/min")) is None
    with pytest.raises(ValueError, match="mm:ss"):
        treadmill.workbook(sample_book(clock="11:60"))
    for value in ("1:3", "", "1:04:12", -0.5, 0.5 / 86400, 1):
        with pytest.raises(ValueError):
            treadmill.elapsed(value)


def test_source_pin_checks_inner_bytes_before_workbook_inspection():
    f = BytesIO()
    with ZipFile(f, "w") as archive:
        for i in range(treadmill.SOURCE["files"]):
            archive.writestr(f"entry{i}.xlsx", b"changed")
    with pytest.raises(ValueError, match="release changed"):
        treadmill.contents(f)


def test_frozen_release_replicates_previous_estimates_and_respects_horizon_floor():
    result = json.loads(gas.OUT.read_text(encoding="utf8"))
    old = json.loads(prior.OUT.read_text(encoding="utf8"))
    gas.check_replication(result, old)
    assert result["plan"] == gas.PLAN
    assert result["source"]["treadmill"] == treadmill.SOURCE
    main = result["main"]
    assert main["parameters"]["lambda"] == 0.95
    assert [main[k]["sequences"] for k in gas.SAMPLES] == [84, 42, 52]
    for name in gas.SAMPLES:
        row = main[name]
        assert row["next"]["pairs"] == row["sequences"]
        assert sum(row[key]["pairs"] for key in ("next", "two_to_four", "later")) == row["all"]["pairs"]
        for trial in gas.TRIALS:
            item = result[trial][name]["all"]
            for key in gas.PRIMARY:
                pair = item["discount_minus_" + key]
                assert pair["mean"] == pytest.approx(
                    item["errors"]["discount"]["mae"] - item["errors"][key]["mae"], abs=2e-8
                )
            assert item["discount_minus_ratio"]["mean"] < 0
    assert main["treadmill"]["all"]["pairs"] == 155
    assert main["treadmill"]["later"]["suppressed"] and main["treadmill"]["fall"]["suppressed"]
    assert main["treadmill"]["all"]["discount_minus_initial"]["mean"] == pytest.approx(15.893, abs=0.002)
    assert result["offset30"]["walk"]["all"]["discount_minus_initial"]["mean"] > 0
    assert main["walk"]["all"]["discount_minus_initial"]["mean"] < 0
    assert result["consistent"] is False and not gas.consistent(main)
    modified = deepcopy(result)
    modified["main"]["walk"]["all"]["errors"]["carry"]["mae"] += 1
    with pytest.raises(ValueError, match="scores changed"):
        gas.check_replication(modified, old)


def test_consistency_requires_each_mean_and_strict_majority_for_both_controls():
    summary = {
        k: {
            "all": {"codes": 6, **{"discount_minus_" + c: {"improved": 4, "mean": -1} for c in gas.PRIMARY}}
        }
        for k in gas.SAMPLES
    }
    assert gas.consistent(summary)
    summary["walk"]["all"]["discount_minus_initial"]["mean"] = 0
    assert not gas.consistent(summary)
    summary["walk"]["all"]["discount_minus_initial"] = {"mean": -1, "improved": 3}
    assert not gas.consistent(summary)


def test_bilingual_exchange_draft_uses_only_reviewed_aggregate_scores():
    from tools.evidence import gas_paper as draft

    a, b = draft.load()
    html = draft.PAPER.read_text(encoding="utf-8")
    assert html == draft.render()
    assert "<script" not in html and "default-src 'none'" in html and "noindex" in html
    assert 'href="gas.html"' in draft.PAPER.with_name("index.html").read_text(encoding="utf-8")
    assert not b["consistent"]
    assert sum(b["main"][k]["sequences"] for k in draft.SAMPLES) == 178
    assert sum(b["main"][k]["all"]["pairs"] for k in draft.SAMPLES) == 2308
    for lang in ("ko", "en"):
        edition = html.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        assert edition.count("<section>") == 4 and edition.count("<table>") == 4
        assert edition.count('role="img"') == 2 and "2,308" in edition
        for plan in (a["plan"], b["plan"]):
            assert "/blob/" + plan + "/" in edition
        for key in draft.SAMPLES:
            scores = b["main"][key]["all"]
            assert draft.sign(scores["discount_minus_initial"]["mean"]) in edition
            assert draft.sign(scores["discount_minus_ratio"]["mean"]) in edition
            for method in ("ratio", "discount", "initial", "carry", "forecast", "recent", "lag", "fixed"):
                assert draft.num(scores["errors"][method]["mae"]) in edition
        assert 'href="../#world/gas"' in edition and 'href="../#world/gas/transit"' in edition
        for src in b["source"].values():
            assert "https://doi.org/" + src["doi"] in edition

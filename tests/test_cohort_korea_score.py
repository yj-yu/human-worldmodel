"""Check separation of two Korean comparisons from frozen predictions."""

from __future__ import annotations

from math import sqrt
from statistics import mean

import pytest

from tools.evidence import cohort_korea_outcomes as data
from tools.evidence import cohort_korea_score as m
from tools.evidence import cohort_korea_sources as s


def test_replay_offline_without_fitting_or_external_documents(monkeypatch, tmp_path):
    def denied(*args, **kwargs):
        pytest.fail(
            "Replaying scores must not require fitting, recruiting or external access"
        )

    monkeypatch.setattr(data, "extract", denied)
    monkeypatch.setattr(m.model, "forecast", denied)
    x = m.archive()
    assert m.score(x["observed"]) == x
    assert m.locked()["week"] == 24
    changed = tmp_path / "revised.json"
    changed.write_text("{}")
    monkeypatch.setattr(m.model, "OUT", changed)
    with pytest.raises(ValueError, match="forecast"):
        m.score(x["observed"])


def test_direct_lee_differences_need_units_and_the_right_week():
    p = (
        "week 24, adjusted mean differences for 10 and 25 mg and placebo in HbA1c "
        "−0.7% (95% CI −1.0, −0.4; ...) and − 0.8% (95% CI −1.1, −0.5; ...)"
    )
    assert data.adjusted_lee(p, "a1c") == m.archive()["observed"][s.LEE]["a1c"]
    for text in (
        p.replace("24", "52"),
        p.replace("HbA1c", "FPG"),
        p.replace("0.7%", "0.7 mg/dL"),
        p.replace("−0.5", "−0.9"),
    ):
        with pytest.raises(ValueError):
            data.adjusted_lee(text, "a1c")
    with pytest.raises(ValueError):
        data.verify_image(s.ROOT, "missing.png")
    with pytest.raises(ValueError, match="outside"):
        data.verify_image(s.ROOT, next(iter(data.IMAGES)))


def test_lim_units_and_arm_identities():
    x = m.archive()["observed"][s.LIM]
    rows = [["", "E10 (N = 76)", "E25 (N = 74)", "Placebo (N = 76)"]]
    for name, label in (("a1c", "HbA1c, %"), ("fpg", "FPG, mg/dL")):
        y = x[name]
        rows.append([label])
        rows.append(
            [
                "LS mean ± SE",
                *[
                    f"{v['estimate']:.2f} ± {v['se']:.2f}"
                    for v in y["changes"].values()
                ],
            ]
        )
        rows.append(
            [
                "LS mean difference [95% CI]",
                *[
                    f"{v['estimate']:.2f} [{v['ci95'][0]:.2f}, {v['ci95'][1]:.2f}]"
                    for v in y["differences"].values()
                ],
                "",
            ]
        )
        rows.append(["other"])
    assert data.lim_table(rows) == {k: x[k] for k in ["a1c", "fpg"]}
    for i, j, new in (
        (5, 0, "FPG, mmol/L"),
        (6, 1, "−20.10 ± 3.12"),
        (3, 1, "−0.54 [0.75, 0.88]"),
        (2, 0, "LS mean ± SD"),
        (0, 1, "E25 (N = 76)"),
    ):
        orig = rows[i][j]
        rows[i][j] = new
        with pytest.raises(ValueError):
            data.lim_table(rows)
        rows[i][j] = orig


def test_two_votes_three_arms_per_trial_and_two_dose_gaps():
    frozen = m.locked()
    report = m.archive()
    o = report["observed"]
    assert o[s.LEE]["rates"]["7.0"]["printed_percent"] == {
        "control": "21.4",
        "10": "47.4",
        "25": "43.1",
    }
    assert o[s.LIM]["rates"]["7.0"]["printed_percent"] == {
        "control": "25.00",
        "10": "53.95",
        "25": "55.41",
    }
    assert o[s.LIM]["rates"]["6.5"]["printed_percent"]["25"] == "13.51"
    p = report["primary"]
    assert p["decision"]["training_improved"] is False
    assert p["decision"]["linkage_consistent"] == {"original": False, "trained": True}
    assert p["decision"]["arm_mae_change"]["overall"] == pytest.approx(0.201590475)
    assert p["decision"]["gap_mae_change"] == pytest.approx(1.523196913)
    for t in m.LEVELS:
        for method in ("original", "trained"):
            arms, gaps = [], []
            for k in s.PAPERS:
                active = frozen["studies"][k]["primary"]["active"]
                y = o[k]["rates"][t]["printed_percent"]
                control = 100 * active["10"]["rates"][t][method]["control"] - float(
                    y["control"]
                )
                arms.append(control)
                for d in ("10", "25"):
                    err = 100 * active[d]["rates"][t][method]["linked"] - float(y[d])
                    arms.append(err)
                    gaps.append(err - control)
                    r = p[t]["study_errors"][method][k]
                    assert r["gaps"][d]["error"] == pytest.approx(err - control)
            summary = p[t]["summary"][method]["overall"]
            for v, st in ((arms, summary["arms"]), (gaps, summary["gaps"]["linked"])):
                assert st == pytest.approx(
                    {
                        "mae": mean(map(abs, v)),
                        "bias": mean(v),
                        "rmse": sqrt(mean(x * x for x in v)),
                    }
                )


def test_unmatched_trials_and_changed_rates_rejected():
    x = m.archive()["observed"]
    for k in s.PAPERS:
        with pytest.raises(ValueError):
            m.score({k: x[k]})
    table = x[s.LIM]["rates"]["7.0"]["printed_percent"]
    for bad in ("0.55", "55.4", "55.40", "NaN", "112.99", "55.41%"):
        table["25"] = bad
        with pytest.raises(ValueError):
            m.score(x)


def test_continuous_contrasts_strata_and_study_specific_direction():
    r = m.archive()
    for k, t in r["primary"]["continuous"].items():
        for row in t.values():
            assert (row["a1c"]["linked"]["error"] > 0) == (k == s.LEE)
            assert row["fpg"]["linked"]["error"] > 0
    a = r["summary"]["primary"]["continuous"]
    assert a["a1c"]["linked"]["mae"] == pytest.approx(0.095787673)
    assert a["a1c"]["constant"]["mae"] == pytest.approx(0.0925)
    assert a["fpg"]["linked"]["mae"] == pytest.approx(5.652893118)
    assert list(r["a1c_strata"]) == [s.LIM]
    assert r["a1c_strata"][s.LIM]["25"]["upper"]["observed"] == -0.92
    assert r["a1c_strata"][s.LIM]["25"]["upper_minus_lower"]["observed"] == -0.44
    assert r["a1c_strata"][s.LIM]["10"]["upper_minus_lower"][
        "predicted"
    ] == pytest.approx(-0.10462662)

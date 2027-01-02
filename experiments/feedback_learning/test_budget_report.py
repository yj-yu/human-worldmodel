# SPDX-License-Identifier: MIT
"""Cross-check the patient-level bootstrap report without clinical data."""

import json

import numpy as np

import aggregate
import budget_forecast as bf
import budget_score as bs
import held_score as hs
import held_time as ht
import small_display as sd


def equal(lhs, rhs):
    np.testing.assert_allclose(lhs, rhs, rtol=1e-8, atol=1e-9)


def test_budget_report():
    ref = json.loads(aggregate.reference("personal_forecast").read_text())
    lock = json.loads(aggregate.reference("budget_forecast").read_text())
    report = json.loads(aggregate.reference("budget").read_text())
    assert lock["training"] == aggregate.digest(ref)
    assert lock["labs"] == report["labs"] == list(ht.LABS)
    assert lock["units"] == report["units"] == list(ht.UNITS)
    assert lock["clock"] == list(bf.HOURS)
    assert lock["positions"] == 128 <= lock["donors"]
    assert lock["max_size"] == sd.MAX_SIZE
    assert report["forecast"] == aggregate.digest(lock)
    assert report["bootstrap"] == {"seed": hs.SEED, "replicates": 4000}
    sizes = np.arange(1, sd.MAX_SIZE + 1)
    for site, results in report["cohorts"].items():
        assert set(results) == set(bf.SCHEMES)
        assert len({r["n"] for r in results.values()}) == 1
        for result in results.values():
            assert hs.MIN_PANEL <= result["n"] <= lock["recipients"][site]["recipients"]
            selection = result["selection"]
            s = selection["scores"]
            for name, score in s.items():
                equal(score, np.mean(selection["by_test"][name], axis=0))
                assert 0 <= score[1] <= score[0] <= 1
            for name, row in selection["contrasts"].items():
                a, b = name.split("-")
                equal(row["difference"], np.asarray(s[a]) - s[b])
            b = result["budget"]
            for time in ("early", "late"):
                equal(b[time + "_full"], s[time + "_uniform"][1])
            equal(b["gain"], b["early_full"] - b["late_full"])
            v = s["late_uniform"][0] - b["late_full"]
            equal(b["independent_m_must_exceed"], v / b["gain"])
            curves = b["curves"]
            equal(curves["independent"]["variance"], v / sizes)
            k = lock["positions"]
            equal(
                curves["without_replacement"]["variance"],
                v / sizes * (k - sizes) / (k - 1),
            )
            lower = np.array(curves["lower_bound"]["variance"])
            pair = b["matched_budget_two"]
            for i, key in enumerate(pair["methods"]):
                q = curves[key]
                variance = np.array(q["variance"])
                assert np.all(variance >= lower - 1e-9)
                equal(q["brier"], variance + b["late_full"])
                equal(q["brier"][1], pair["late"][i])
                equal(q["difference"], variance - b["gain"])
                assert bs.first(q["difference"]) == q["first_better"]
                assert bs.first(q["simultaneous"][1]) == q["first_upper_below_zero"]
                equal(np.mean(q["simultaneous"], axis=0), q["difference"])

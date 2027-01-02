# SPDX-License-Identifier: MIT
"""Cross-check joint calibration and pair laws from rounded tables only."""

import numpy as np

from test_reports import agree, read


def check_screens(report):
    if report["complete_repeats"] < 100:
        assert "screens" not in report and "coverage" not in report
        return
    n = report["complete_repeats"]
    for result in report["screens"].values():
        assert result["stays"] == n
        assert result["positions"] == 128
        assert result["fields"] == len(report["tests"])
        assert 0 <= result["count_attaining_all_field_bounds"] <= n
        base = np.array(result["full_brier"])
        screens = result["screens"]
        single = np.array(screens["single"]["variance"])
        agree(screens["independent"]["variance"], single / 2)
        agree(screens["without_replacement"]["variance"], single * 63 / 127)
        for k, s in screens.items():
            v = np.array(s["variance"])
            agree(s["brier"], base + v)
            if k != "single":
                agree(
                    v, single - [s["different_fields"] / 4, s["different_profiles"] / 2]
                )
        paired = np.array(screens["paired"]["variance"])
        assert np.all(paired <= screens["without_replacement"]["variance"])
        agree(paired[1], result["variance_lower_bound"][1])
        assert paired[0] >= result["variance_lower_bound"][0]
        agree(paired * result["independent_draws_for_equal_variance"], single)
        agree(
            paired[0] - single[0] / 2, result["pairs_minus_independent"]["difference"]
        )
    for calibrated in report["coverage"].values():
        for name, q in calibrated.items():
            scale = report["scales"]
            agree(q["width"], 2 * np.array(q["radius"]))
            agree(q["mean_scaled_width"], np.mean(np.array(q["width"]) / scale))
            assert q["joint_hits"] <= min(q["hits"]) <= max(q["hits"]) <= n
            agree(q["joint_hits"] / n, q["joint_coverage"])
            agree(np.asarray(q["hits"]) / n, q["coverage"])
            count = np.asarray(q["n"])
            denominator = 10 * (len(scale) if name == "bonferroni" else 1)
            np.testing.assert_array_equal(
                q["rank"], count + 1 - (count + 1) // denominator
            )
        assert calibrated["complete"]["n"] == report["bank"]["references"]
        assert (
            calibrated["complete"]["joint_hits"]
            <= calibrated["bonferroni"]["joint_hits"]
        )
        agree(
            calibrated["maximum"]["mean_scaled_width"],
            2 * calibrated["maximum"]["multiplier"],
        )


def test_internal_pair_report():
    doc, lock, points, display = map(read, ("pairs", "forecast", "points", "displays"))
    check_screens(doc)
    assert doc["complete_repeats"] == display["complete"]
    assert doc["bank"]["neighbors"] == lock["display"]["neighbors"]
    for k, r in doc["screens"].items():
        assert doc["bank"]["profiles"][k] == lock["display"][k]["profiles"]
        previous = display[k]["displays"]
        agree(r["full_brier"][0], previous["uniform"]["brier"])
        agree(r["medoid_law"][0], previous["hamming"]["brier"])
        agree(r["medoid_as_point_mass"][0], previous["hamming"]["mismatch"])
    q = doc["coverage"]["hybrid"]["eligible"]
    assert q["radius"] == points["intervals"]["radius"]
    assert q["joint_hits"] == points["intervals"]["all_covered"]


def test_transported_points():
    t, lock, src = map(read, ("transfer", "transfer_forecast", "points"))
    assert t["scales"] == src["scales"]
    assert t["eicu_selection"]["one_per_person"] == t["eicu"]["people"]
    assert t["eicu_selection"]["unit_visit_one"] <= lock["eicu"]["panel"]["n"]
    for label in ("c", "eicu"):
        d = t[label]
        assert (
            d["complete"]
            <= min(d["eligible"])
            <= max(d["eligible"])
            <= d["any"]
            <= d["people"]
        )
        tested = {k for k, n in zip(t["labs"], d["eligible"], strict=True) if n >= 100}
        assert set(d["assays"]) == tested
        for panel, idx in (("seven", [0, 1, 2, 3, 4, 6, 7]), ("all", list(range(8)))):
            labs = [t["labs"][j] for j in idx]
            if any(k not in tested for k in labs):
                assert panel not in d["panels"]
                continue
            result = d["panels"][panel]
            assert result["assays"] == labs
            for method, loss in result["loss"].items():
                delta = []
                for j in idx:
                    z = d["assays"][t["labs"][j]][method]
                    assert abs(z["bias"]) <= z["mae"]
                    delta.append(z["mae"] / t["scales"][j])
                    if method != "last":
                        agree(z["hits"] / d["eligible"][j], z["coverage"])
                        agree(z["width"], 2 * lock["intervals"][method]["radius"][j])
                agree(np.mean(delta), loss)
            for key, r in result["contrasts"].items():
                a, b = key.split("-")
                agree(result["loss"][a] - result["loss"][b], r["difference"])
                assert r["ci95"][0] < r["ci95"][1]


def test_transported_pairs():
    pair, source, lock = map(read, ("pairs_transfer", "transfer", "transfer_forecast"))
    idx = [0, 1, 2, 3, 4, 6, 7]
    for name in ("c", "eicu"):
        d = pair[name]
        assert source[name]["complete"] <= d["complete_repeats"] <= source[name]["any"]
        assert d["tests"] == [pair["labs"][j] for j in idx]
        check_screens(d)
        if d["complete_repeats"] >= 100:
            for k, v in d["coverage"].items():
                agree(
                    v["eligible"]["radius"],
                    [lock["intervals"][k]["radius"][j] for j in idx],
                )
    if all(pair[name]["complete_repeats"] >= 100 for name in ("c", "eicu")):
        for model, cal in pair["c"]["coverage"].items():
            for rule, r in cal.items():
                for k in ("n", "rank", "radius", "width"):
                    assert r[k] == pair["eicu"]["coverage"][model][rule][k]

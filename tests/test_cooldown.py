"""Synthetic treadmill examples. No exam records or training runtime in CI."""

import hashlib
import json

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import cooldown_assets as asset
from tools.evidence import cooldown_fit as train
from tools.evidence import cooldown_model as m
from tools.evidence import cooldown_ranges as bounds
from tools.evidence import cooldown_score as s
from tools.evidence import cooldown_support as support


def forecast():
    return json.loads(m.LOCK.read_text(encoding="utf-8"))


def sample():
    r, e, f, p, q = (68, 151, 132, 162, 158)
    return {
        k: np.array([v], float) for k, v in zip("REFPQ", (r, e, f, p, q), strict=True)
    }


def test_plan_and_split_are_fixed_and_no_target_or_identifier_in_a_design():
    d = forecast()
    assert d["plan"] == m.PLAN == "f2861850748942fd8e4a2e48c556899eee9a7d7e"
    assert d["fit"] == {"cycle": "1999", "pulse": 1031, "cuff": 975}
    assert d["calibration"] == {"cycle": "2001", "pulse": 1193, "cuff": 1130}
    assert (
        hashlib.sha256(m.LOCK.read_bytes()).hexdigest()
        == "4c612fba72b63078ead93fd4bfcc269a45980f5fc233e6c07bcbcd6b5d3c4624"
    )
    assert d["models"].keys() == (m.PULSE | m.CUFF).keys()
    for key, (target, features) in (m.PULSE | m.CUFF).items():
        spec = d["models"][key]
        assert spec["inputs"] == list(features) and spec["target"] == target
        assert set(features) <= set("REFPQ") | set(m.CONTEXT)
        assert not {"SEQN", "CVDESVO2", "RIAGENDR", "CVDR2HR", "CVDR2SY"}.intersection(
            features
        )
        if target in ("F", "Q") or key.endswith("Initial") or key == "initial":
            assert not set("FQ").intersection(features)
        assert spec["radius"] > 0
        if key.startswith("net"):
            assert len(spec["net"]) == 3
            for net in spec["net"]:
                assert [np.shape(layer["w"]) for layer in net] == [
                    (12, len(features)),
                    (6, 12),
                    (1, 6),
                ]


@pytest.mark.parametrize(
    ("model", "value"),
    [
        ("early", 139.339874),
        ("initial", 118.066416),
        ("update", 113.396526),
        ("netInitial", 117.476923),
        ("netUpdate", 111.791643),
        ("pressureEarly", 154.957779),
        ("pressureInitial", 149.434987),
        ("pressureUpdate", 151.141858),
        ("pressureBoth", 151.083591),
        ("pulseBoth", 113.184486),
    ],
)
def test_point_predictions_need_only_measurements_available_by_issue(model, value):
    spec = forecast()["models"][model]
    x = {k: sample()[k] for k in spec["inputs"]}
    assert m.predict(spec, x)[0] == pytest.approx(value, abs=0.000001)
    # Including future values (even nonfinite ones) must have no effect.
    for k in set("FQYZ") - x.keys():
        x[k] = np.array([np.nan])
    assert m.predict(spec, x)[0] == pytest.approx(value, abs=0.000001)
    x[spec["inputs"][-1]][0] = np.nan
    with pytest.raises(ValueError, match="Missing"):
        m.predict(spec, x)


def test_no_future_target_in_updates_and_no_cuff_imputation():
    table = sample()
    u = forecast()["models"]["update"]
    initial = forecast()["models"]["initial"]
    no_cuff = {k: table[k] for k in "REF"}
    np.testing.assert_array_equal(m.predict(u, table), m.predict(u, no_cuff))
    shifted = {**table, "F": table["F"] + 10}
    np.testing.assert_array_equal(
        m.predict(initial, table), m.predict(initial, shifted)
    )
    assert m.predict(u, shifted)[0] > m.predict(u, table)[0]
    with pytest.raises(KeyError):
        m.predict(forecast()["models"]["pressureBoth"], no_cuff)


def test_calibration_uses_finite_sample_rank_and_signed_errors():
    assert m.radius(np.arange(1, 20)) == 18
    assert m.radius(-np.arange(1, 21)) == 19
    assert m.radius(np.arange(9)) == 8
    for data in (np.ones(8), np.ones((10, 1)), [0] * 12 + [np.nan]):
        with pytest.raises(ValueError):
            m.radius(data)


def test_regularization_is_independent_of_batch_duplication_and_offset():
    x = np.array([1.0, 4.0, 6.0, 1.0, 3.0, 8.0, 7.0])[:, None]
    y = 40 + 2 * x[:, 0]
    z, mu, sd = train.scaler(x)
    fit = train.ridge(z, y)
    assert fit["slope"][0] == pytest.approx(2 * sd[0] / 1.01)
    double = train.ridge(np.tile(z, (2, 1)), np.tile(y + 5, 2))
    assert double["slope"] == pytest.approx(fit["slope"])
    assert double["intercept"] == pytest.approx(fit["intercept"] + 5)
    assert mu[0] == pytest.approx(x.mean())
    with pytest.raises(ValueError):
        train.scaler(np.ones((4, 2)))


def test_convexity_bound_uses_unequal_durations_and_point_errors():
    assert m.curve(140, 130, 118) == (0, 0)
    assert m.curve(150, 110, 102)[1] == 0
    gap, slack = m.curve(142, 137, 109)
    assert gap == 22 and slack == 5
    assert m.curve(142 + slack, 137 - slack, 109 + slack)[0] == 0


def test_refuse_reading_survey_inside_repository():
    with pytest.raises(ValueError, match="checkout"):
        m.load(m.ROOT, "2003")


def test_coverage_includes_an_exact_boundary_and_mae_is_not_magnitude_of_bias():
    expected = np.array([130.0, 125.0, 110.0])
    got = s.score(expected + np.array([2.0, -2.0, 5.0]), expected, 2)
    assert got["covered"] == 2 and got["width"] == 4 and got["coverage"] == 0.666667
    assert got["mae"] == 3 and got["bias"] == 1.666667
    with pytest.raises(ValueError):
        s.score([1.0], [1, 2])
    with pytest.raises(ValueError):
        s.score([np.nan], [2])


def test_changes_keep_pairs_intact_and_resample_at_person_level():
    a = np.array([120.0, 110.0, 80.0])
    better = s.compare(a + 1, a - 2, a)
    assert better == {
        "difference": -1,
        "interval": [-1, -1],
        "win": 3,
        "loss": 0,
        "tie": 0,
    }
    tied = s.compare(a + 3, a - 3, a)
    assert tied["tie"] == 3 and tied["interval"] == [0, 0]
    with pytest.raises(ValueError, match="paired"):
        s.compare(a, a[:2], a)
    with pytest.raises(ValueError, match="targets"):
        s.assess({"F": a, "Y": a}, {}, {}, {"f": ("F", a), "y": ("Y", a)}, [("f", "y")])


def test_slope_diagnostic_and_strict_five_bpm_cut():
    x = {"E": [140, 142, 142], "F": [130, 137, 137], "Y": [118, 109, 108]}
    got = s.shape(x)
    assert got["n"] == 3 and got["sensitivity"][2]["above"] == 2
    assert got["sensitivity"][2]["above22"] == 1
    assert got["switch"] == 12.5
    assert got["sensitivity"][3]["meanGap"] == 9


def test_small_cells_do_not_leak_and_cutpoints_assign_one_bin():
    n = 60
    y = np.arange(n) + 80.0
    data = {
        "E": np.repeat([135.0, 140.0, 160.0], 20),
        "F": np.repeat([120.0, 135.0, 170.0], 20),
        "Y": y,
        "RIDAGEYR": np.repeat([34, 35], [19, 41]),
        "RIAGENDR": np.repeat([1, 2], [41, 19]),
    }
    groups = s.subgroups(data, y, 0)
    assert "age18to34" not in groups and "female" not in groups
    assert groups["male"]["n"] == 41 and groups["age35to49"]["n"] == 41
    for k in ["rising", "dropSmall", "dropLarge", "endLow", "endMid", "endHigh"]:
        assert groups[k]["n"] == groups[k]["covered"] == 20


def test_complete_evaluation_preserves_failed_controls_and_eligibility():
    d = json.loads(m.RESULTS.read_text())
    assert (
        d["plan"] == m.PLAN and d["lock"] == s.LOCK_COMMIT and d["digest"] == s.DIGEST
    )
    assert s.locked() == forecast()
    assert d["n"] == 1177 and d["paired"] == 1120
    assert d["criteria"] == {"update-initial": True, "update-offsetF": True}
    for block, N in [("pulse", 1177), ("cuff", 1120)]:
        a = d[block]
        for info in a["metrics"].values():
            assert info["n"] == N and info["rmse"] >= info["mae"] >= abs(info["bias"])
            if "covered" in info:
                assert info["coverage"] == round(info["covered"] / N, 6)
        for key, comparison in a["pairs"].items():
            new, old = (a["metrics"][k] for k in key.split("-"))
            assert new["target"] == old["target"]
            assert comparison["win"] + comparison["loss"] + comparison["tie"] == N
            assert comparison["difference"] == pytest.approx(
                new["mae"] - old["mae"], abs=2e-6
            )
        assert set(a["perturb"]) == {"5", "-5"}
    p = d["pulse"]
    assert p["metrics"]["update"]["covered"] == 1054
    assert p["metrics"]["netUpdate"]["mae"] < p["metrics"]["update"]["mae"]
    assert p["metrics"]["context"]["coverage"] < 0.88
    assert p["groups"]["rising"]["covered"] == 15 and p["groups"]["rising"]["n"] == 25
    assert p["perturb"]["5"]["netUpdate"]["mae"] > p["perturb"]["5"]["update"]["mae"]
    assert d["cuff"]["pairs"]["pulseBoth-pulseSubset"]["interval"][1] > 0
    assert d["cuff"]["pairs"]["pressureBoth-pressureUpdate"]["interval"][1] < 0
    assert d["shape"]["2003"]["sensitivity"][3]["meanGap"] < 0


def test_range_estimation_has_no_self_fit_and_inputs_exclude_followups():
    rng = np.random.default_rng(7701)
    x = rng.normal(size=(100, 3))
    y = rng.normal(size=100)
    a = bounds.crossfit(x, y)
    held = bounds.partitions(100)[1]
    change = held[0]
    y[change] += 20
    b = bounds.crossfit(x, y)
    assert sorted(np.concatenate(bounds.partitions(100))) == list(range(100))
    np.testing.assert_allclose(a[held[1:]], b[held[1:]])
    assert a[change] != b[change]
    assert not np.allclose(a, b)
    params = asset.packed()["params"]
    empty = sample()
    local = bounds.scale(empty, params["scale"])
    np.testing.assert_array_equal(
        local, bounds.scale({**empty, "Y": [999.0], "Z": [999.0]}, params["scale"])
    )


def test_group_assignment_handles_rare_rises_and_explicit_drop_boundaries():
    x = {
        "E": np.full(60, 150.0),
        "F": np.array([155, 150, 136, 135, 125, 120] * 10, float),
    }
    g = bounds.groups(x)
    assert [g[key].sum() for key in bounds.STRATA] == [10, 20, 30]
    rules = bounds.group_radii(x, np.arange(60))
    assert rules["rise"] == {"fallback": True, "radius": 54}
    assert not rules["large"]["fallback"] and not rules["small"]["fallback"]
    assert bounds.q95(np.arange(19)) == 18
    with pytest.raises(ValueError):
        bounds.q95(np.arange(18))


def test_simultaneous_inclusion_and_interval_penalty():
    a = np.array([1, 1, 3, 3])
    b = np.array([1, 4, 2, 4])
    q = bounds.rectangle((a, b), 1, 3)
    assert [
        q[k] for k in ("covered", "missPulseOnly", "missPressureOnly", "missBoth")
    ] == [1, 1, 1, 1]
    assert q["area"] == 12 and q["coverage"] == 0.25
    np.testing.assert_array_equal(bounds.score(a, np.full(4, 1)), [2, 2, 42, 42])
    with pytest.raises(ValueError):
        bounds.score(a, -a)


def test_joint_evaluation_reports_coverage_and_actual_area():
    r = json.loads(bounds.PATH.read_text())
    assert r["plan"] == bounds.PLAN and r["criteria"] == {
        "score": True,
        "coverage": True,
    }
    for method, group in r["pulse"].items():
        assert method in bounds.METHODS and set(group) == set(bounds.RULES)
        for rule, x in group.items():
            assert x["n"] == 1177
            for category in (bounds.STRATA, ("endLow", "endMid", "endHigh")):
                assert sum(x["groups"][k]["n"] for k in category) == 1177
                assert sum(x["groups"][k]["covered"] for k in category) == x["covered"]
            assert x["score"] >= x["width"]
    assert r["pulse"]["update"]["scaled"]["groups"]["rise"]["covered"] == 15
    for rule, count in {
        "constant": 992,
        "scaled": 988,
        "marginal": 897,
        "bonferroni": 999,
    }.items():
        result = r["joint"][rule]
        assert result["covered"] == count
        assert (
            count
            + result["missPulseOnly"]
            + result["missPressureOnly"]
            + result["missBoth"]
            == 1120
        )
        assert result["area"] == pytest.approx(np.prod(result["widths"]), abs=0.0001)


def test_group_replay_uses_individual_network_predictions_and_actual_workloads():
    obj = asset.packed()
    assert asset.PATH.read_text(encoding="utf-8") == asset.bundle()
    assert len(obj["protocols"]) == 8 and set(obj["groups"]) == set("234567")
    assert sum(g["n"] for g in obj["groups"].values()) == 818
    changed = 0
    for key, group in obj["groups"].items():
        assert group["n"] >= 50
        u, v, a, b, c = obj["protocols"][int(key) - 1]
        examples = {k: [n] for k, n in group["means"].items()}
        values = [u * 1.609344, v * 1.609344, v * 1.609344, a, b, c]
        examples.update({k: [n] for k, n in zip(m.CONTEXT[2:8], values, strict=True)})
        for name, fit in obj["models"].items():
            p = group["predictions"][name]
            expected = m.predict(fit, examples)[0]
            if name.startswith("net"):
                if abs(p["mean"] - expected) > 1e-4:
                    changed += 1
            else:
                assert p["mean"] == pytest.approx(expected, abs=3e-6)
            assert abs(p["mean"] - examples[fit["target"]][0]) <= p["mae"] + 2e-6
    assert changed >= 10


def test_temporal_clock_browser_inference_and_cuff_complete_replay():
    import subprocess
    from pathlib import Path

    subprocess.run(
        ["node", Path(__file__).with_name("world_cooldown.cjs")],
        check=True,
        timeout=120,
    )


def test_input_distance_has_a_fixed_rank_despite_collinear_workloads():
    x = (np.arange(100) - 49.5) / 100
    z = np.column_stack([x, x, x * x])
    z = (z - z.mean(axis=0)) / z.std(axis=0)
    info = support.reference(z)
    support.verify(z, z[:1] * 0.9, info)
    distance = support.distance(z, info)
    assert info["cut"] == pytest.approx(sorted(distance)[94], abs=1e-10)
    assert support.distance(np.array([[2, -2, 0]]), info)[0] > info["cut"]
    assert support.distance(np.zeros((1, 3)), info)[0] == 0
    with pytest.raises(ValueError):
        support.reference(z + 1)
    with pytest.raises(ValueError):
        support.reference(z[:2])
    with pytest.raises(ValueError):
        support.distance(np.array([[1, 2, np.inf]]), info)
    small = support.summary(x, x, 1, np.arange(100) < 19)
    assert small["tail"] == {"n": 19} and small["usual"]["n"] == 81


def test_input_diagnostics_use_separate_training_columns_and_keep_the_tail():
    models = forecast()["models"]
    a = json.loads(support.PATH.read_text())
    assert a["plan"] == support.PLAN
    assert a["digest"] == s.DIGEST
    assert set(a["test"]) == set(asset.replay.FORECASTS)
    packed = asset.packed()
    for key, rows in a["test"].items():
        k = a["reuse"].get(key, key)
        assert models[k]["inputs"] == models[key]["inputs"]
        assert models[k]["target"] not in models[k]["inputs"]
        info = a["models"][k]
        assert info["n"] == (1031 if key in m.PULSE else 975)
        assert np.min(np.linalg.eigvalsh(info["precision"])) > 0
        score = packed["scores"]["pulse" if key in m.PULSE else "cuff"][key]
        assert sum(v["n"] for v in rows.values()) == score["n"]
        assert sum(v["covered"] for v in rows.values()) == score["covered"]
        for value in ("bias", "mae"):
            weighted = sum(x[value] * x["n"] for x in rows.values()) / score["n"]
            assert weighted == pytest.approx(score[value], abs=1.1e-6)
    for key, n, covered in (
        ("update", 77, 57),
        ("netUpdate", 77, 57),
        ("context", 50, 29),
        ("pressureBoth", 51, 39),
    ):
        row = a["test"][key]["tail"]
        assert row["n"] == n and row["covered"] == covered


def test_report_rebuilds_and_only_connects_a_measurement_when_used():
    import re

    from tools.evidence import cooldown_paper as paper

    report = paper.render()
    assert report == paper.PAGE.read_text(encoding="utf-8")
    assert "default-src 'none'" in report and "<script" not in report
    assert report.count('<figure class="panel test') == 36
    assert report.count('role="img"') == 36
    assert report.count("50 s pressure is withheld") == 6
    panels = re.findall(
        r'<figure class="panel test\d (\w+)">(.*?)</figure>', report, re.DOTALL
    )
    assert len(panels) == 36
    for rule, panel in panels:
        anchor = "224" if rule == "pressurePulse" else "234"
        assert re.findall(r'<path d="M(\d+) [\d.]+L438 ', panel) == [anchor]
    for ref in (
        m.PLAN,
        s.LOCK_COMMIT,
        support.PLAN,
        "cooldown_browser.py",
        "cooldown_verify.py",
        "5.72",
        "−1.01",
        "80.1%",
        "1,120명",
        "1,177 adults",
        "#world/cooldown/update",
    ):
        assert ref in report
    index = paper.PAGE.with_name("index.html").read_text(encoding="utf-8")
    assert 'href="cooldown.html"' in index

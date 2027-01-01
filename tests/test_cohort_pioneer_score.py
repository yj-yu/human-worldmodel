"""PIONEER registry reader, prespecified comparisons and post hoc checks."""

from __future__ import annotations

import csv
import io
from copy import deepcopy
from hashlib import sha256
from itertools import product

import numpy as np
import pytest

from tools.evidence import cohort_pioneer as lock
from tools.evidence import cohort_pioneer_diagnostics as audit
from tools.evidence import cohort_pioneer_outcomes as source
from tools.evidence import cohort_pioneer_score as score
from tools.evidence import cohort_pioneer_tables as tables


def registry_item(i):
    label, unit = source.TITLES[i]
    arm = "control1"

    def pair(x, sd=None):
        rec = {"groupId": arm, "value": str(x)}
        if sd is not None:
            rec.update(spread=str(sd))
        return [{"groupId": "irrelevant", "value": "999"}, rec]

    def denom(n):
        return [{"units": "Participants", "counts": pair(n)}]

    binary = i == 23
    if binary:
        cells = [
            {"title": "No", "measurements": pair(37)},
            {"title": "Yes", "measurements": pair(28)},
        ]
    else:
        cells = [{"measurements": pair("-0.90", 1.2)}]
    return {
        "title": label,
        "unitOfMeasure": unit,
        "timeFrame": source.VISITS[i],
        "groups": [
            {"title": "Irrelevant", "id": "irrelevant"},
            {"title": source.src.ARM, "id": arm},
        ],
        "paramType": "COUNT_OF_PARTICIPANTS" if binary else "MEAN",
        "dispersionType": None if binary else "Standard Deviation",
        "denoms": denom(91),
        "classes": [
            {"title": "Do not use"},
            {"title": "Here", "denoms": denom(65), "categories": cells},
        ],
    }


def test_extract_uses_named_arm_class_and_available_denominator():
    table = {0: registry_item(0), 23: registry_item(23)}
    assert source.outcome(table, 0, "Here") == {
        "outcome": 0,
        "n": 65,
        "digits": 2,
        "mean": -0.9,
        "sd": 1.2,
        "class": "Here",
    }
    assert source.outcome(table, 23, "Here") == {
        "outcome": 23,
        "n": 65,
        "yes": 28,
        "no": 37,
        "class": "Here",
    }
    for k, v in (
        ("title", "X"),
        ("timeFrame", "wrong"),
        ("unitOfMeasure", "units"),
        ("dispersionType", "Standard Error"),
    ):
        altered = deepcopy(table)
        altered[0][k] = v
        with pytest.raises(ValueError):
            source.outcome(altered, 0, "Here")
    table[23]["classes"][1].pop("denoms")
    with pytest.raises(ValueError, match="target counts"):
        source.outcome(table, 23, "Here")
    table[0]["classes"][1].pop("denoms")
    assert source.outcome(table, 0, "Here")["n"] == 91
    table[0]["groups"][1]["title"] = "Some other arm"
    with pytest.raises(ValueError):
        source.outcome(table, 0, "Here")


def test_forecasts_are_frozen_before_aggregate_endpoint_checks(tmp_path, monkeypatch):
    s = score.score()
    r = source.read()
    assert s == score.read()
    assert s["outcomes"] == sha256(source.FILE.read_bytes()).hexdigest()
    assert s["precommit"] == r["precommit"] == source.COMMIT
    a = s["main"]
    assert [a["a1c"][k]["n"] for k in score.LABELS] == [395, 378, 382]
    assert a["fpg"]["26"]["n"] == 391 and a["fpg"]["52"]["n"] == 378
    assert r["registry"]["a1c"]["52"]["redundant_lowerLimit"] == "1.0"
    main = a["a1c"]["26"]
    assert main["observed"] == -0.9 and main["sd"] == 0.9
    assert main["adjusted_minus_simulated"] == pytest.approx(-0.02597456)
    assert main["rounding_stable"] and main["uncertainty"]["hi"] < 0
    assert np.isclose(main["mean_hi"], -0.9 + 1.96 * 0.9 / np.sqrt(395))
    assert np.isclose(a["fpg"]["26"]["error"], 11.4985389)
    assert a["targets"]["26"]["7.0"]["observed"] == 40
    assert a["targets"]["52"]["6.5"]["observed"] == pytest.approx(100 * 83 / 382)
    assert all(
        t["all_missing_fail"] <= t["observed"] <= t["all_missing_pass"]
        for g in a["targets"].values()
        for t in g.values()
    )
    assert a["mean_target_error"]["adjusted"] > a["mean_target_error"]["simulated"]
    assert s["sensitivity"]["registry"]["a1c"]["26"]["adjusted_minus_simulated"] > 0
    path = tmp_path / "changed.json"
    path.write_bytes(lock.FILE.read_bytes() + b" ")
    monkeypatch.setattr(lock, "FILE", path)
    with pytest.raises(ValueError, match="must match"):
        score.score()


def test_rounding_and_different_sizes_are_never_hidden():
    assert score.gap_bounds(1, 2, -1, 0.1) == pytest.approx({"lo": 1.0, "hi": 1.0})
    assert score.gap_bounds(1, 2, -1, 4) == {"lo": -1.0, "hi": 1.0}
    assert score.gap_bounds(1, 1, 0.5, 2) == {"lo": 0.0, "hi": 0.0}
    with pytest.raises(ValueError):
        score.gap_bounds(1, 2, 5, 4)
    with pytest.raises(ValueError):
        score.cell_loss([1, 1, 2], [3, 4], True)
    with pytest.raises(ValueError):
        score.targets({"7.0": {"n": 100, "yes": 57, "no": 42}}, {}, 100)
    d = score.read()["groups"]
    raw = d["raw"]
    assert set(raw["cells"]) == set(source.PRINTED)
    assert set(d["standardized"]["cells"]) == set(source.PRINTED) - {"a1c"}
    assert "observed_first_minus_last" not in raw["cells"]["race"]["adjusted"]
    age = raw["cells"]["age"]["adjusted"]
    assert age["observed_first_minus_last"] == pytest.approx(0.3)
    assert age["model_first_minus_last"] == pytest.approx(-1.25692859)
    mean = raw["average"]["adjusted"]
    assert mean["mae"] == pytest.approx(0.26613627)
    assert mean["centered_mae"] == pytest.approx(0.26510428)
    assert mean["flat_centered_mae"] == pytest.approx(0.16759259)
    for k, entries in raw["average"].items():
        for name, v in entries.items():
            assert v == pytest.approx(
                np.mean([g[k][name] for g in raw["cells"].values()])
            )
    for key, item in source.groups().items():
        assert sum(x["baseline_n"] for x in item["rows"]) == (
            407 if key == "race" else 410
        )
        assert item["figure"].endswith("A")


def test_extrema_include_interior_kinks_and_enclose_a_direct_rounding_grid():
    r = np.random.default_rng(124526)
    for n in [2, 3, 4]:
        y = r.random(n)
        a, b = r.random((2, n))
        pts = y + np.asarray(list(product(np.linspace(-0.2, 0.2, 7), repeat=n)))

        def model_loss(z, points=pts):
            v = z - points
            return abs(v - v.mean(axis=1, keepdims=True)).mean(axis=1)

        gap = model_loss(b) - model_loss(a)
        bounds = audit.rounded_shape_bounds(y, a, b, 0.2)
        assert gap.min() >= bounds["lo"] - 1e-10 and gap.max() <= bounds["hi"] + 1e-10
        assert np.isclose(
            audit.rounded_shape_bounds(y + 3, a + 6, b + 9, 0.2)["lo"], bounds["lo"]
        )
    # Identical forecasts up to a location shift have identical centered losses.
    for v in audit.rounded_shape_bounds([0, 1], [2, 3], [9, 10]).values():
        assert abs(v) < 1e-12
    with pytest.raises(ValueError, match="two to four"):
        audit.rounded_shape_bounds([0], [1], [2])


def test_mean_shape_and_slope_decompositions_are_exact_and_keep_signs():
    results = audit.read()
    assert results["post_hoc"] is True
    assert results["scores"] == sha256(score.FILE.read_bytes()).hexdigest()
    assert (
        audit.precision(source.read(), lock.read(), score.read())["overall"][
            "adjusted_minus_simulated"
        ]["mae"]["lo"]
        > 0
    )
    observed = results["arm"]["26"]
    z = observed["rates"]["7.0"]
    assert z["shape_contribution"] == pytest.approx(-10.5173297)
    assert z["location_contribution"] == pytest.approx(1.138894)
    info = observed["moments"]
    assert info["adjusted"]["fitted_sd"] < info["simulated"]["fitted_sd"]
    for d in info.values():
        assert np.isclose(
            d["baseline_sd"] ** 2 + d["delta_sd"] ** 2 + 2 * d["covariance"],
            d["fitted_sd"] ** 2,
        )
    for arm in results["arm"].values():
        for pair in arm["rates"].values():
            assert np.isclose(
                pair["net"], pair["location_contribution"] + pair["shape_contribution"]
            )
            assert np.isclose(pair["net"], pair["adjusted"] - pair["scheduled"])
    for record in [
        *results["first_minus_last"].values(),
        results["registry_only_minus_primary"],
    ]:
        assert np.isclose(
            record["adjusted_difference"], sum(record["components"].values())
        )
    terms = results["first_minus_last"]["age"]["components"]
    assert terms["a1c"] < terms["duration"] < terms["age"] < 0
    assert "race" not in terms and "group" not in terms
    w = np.array([0.5, 0.25, 0.25])
    y = np.array([8.5, 7.2, 7.9])
    assert abs(audit.two_paths(y, y + 0.35, w, 7.0)["shape_contribution"]) < 1e-12
    assert (
        abs(audit.two_paths(y, y - y.mean() + w @ y, w, 7.0)["shape_contribution"])
        < 1e-12
    )


def test_summary_csv_partitions_and_all_printed_tables_remain_reproducible():
    text = tables.FILE.read_text()
    assert tables.render(text) == text
    assert len(tables.reports()) == 7
    assert "−0.697" in text and "395" in text
    with pytest.raises(ValueError):
        tables.render(text.replace("| Error C |", "| Error C | another |"))
    buf = io.StringIO()
    tables.export(buf)
    rows = list(csv.DictReader(io.StringIO(buf.getvalue())))
    assert len(rows) == 18
    assert all(r["trial"] == source.src.STUDY and r["week"] == "52" for r in rows)
    assert sum(int(r["baseline_n"]) for r in rows if r["family"] == "age") == 410
    for r in rows:
        for key in lock.FIT:
            assert float(r["change_" + key + "_pp"]) - float(
                r["adjusted_change_pp"]
            ) == pytest.approx(float(r["error_" + key + "_pp"]), abs=1e-8)

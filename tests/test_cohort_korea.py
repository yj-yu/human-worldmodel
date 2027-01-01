"""External design lock. No downloaded reports are needed by the test run."""

from __future__ import annotations

from copy import deepcopy
from hashlib import sha256

import numpy as np
import pytest

from tools.evidence import cohort_korea as m
from tools.evidence import cohort_korea_sources as s


def test_only_pinned_documents_outside_checkout(tmp_path):
    assert len(s.links()) == len(s.HASHES) == 6
    for name, url in s.links().items():
        assert url.startswith((s.PM, s.CT))
        assert len(s.HASHES[name]) == 64
        with pytest.raises(ValueError, match="outside"):
            s.checked(s.ROOT, name)
        (tmp_path / name).write_bytes(b"changed")
        with pytest.raises(ValueError, match="snapshot"):
            s.checked(tmp_path, name)
    with pytest.raises(ValueError):
        s.checked(tmp_path, "../other.json")


def test_table_columns_convert_male_counts_and_duration_and_watch_units():
    source = m.read()["inputs"]
    for k in s.PAPERS:
        pos = 4 if k == s.LEE else 1
        a = source[k]
        rows = [[""] * (pos + 1) for _ in range(40)]
        rows[0][pos] = f"Total (N = {a['n']})"
        for name, (i, label) in s.LABELS[k].items():
            rows[i][0] = label
            x = a["means"][name]
            if name in a["sd"]:
                factor = 12 if k == s.LEE and name == "duration" else 1
                y = a["sd"][name] * factor
                rows[i][pos] = f"{x * factor} ({y})" if k == s.LEE else f"{x} ± {y}"
            else:
                if name == "female" and k == s.LIM:
                    x = 1 - x
                rows[i][pos] = f"{round(a['n'] * x)} ({100 * x:.1f})"
        assert s.parse(k, rows) == {key: v for key, v in a.items() if key != "screen"}
        changed = deepcopy(rows)
        changed[1][0] = "Age (months)"
        with pytest.raises(ValueError):
            s.parse(k, changed)
        changed = deepcopy(rows)
        changed[s.LABELS[k]["female"][0]][pos] = "117 (5.1)"
        with pytest.raises(ValueError):
            s.parse(k, changed)
        rows[0][pos] = "Total (N = 230)"
        with pytest.raises(ValueError):
            s.parse(k, rows)
    assert source[s.LEE]["means"]["duration"] == 134.3 / 12
    assert source[s.LEE]["sd"]["duration"] == 81 / 12
    assert source[s.LEE]["means"]["female"] == 62 / 171
    assert source[s.LIM]["means"]["female"] == 109 / 226
    assert source[s.LIM]["means"]["low_egfr"] == 119 / 226
    assert source[s.LIM]["means"]["low_a1c"] == 190 / 226


def test_training_only_depends_on_included_control_summaries():
    fit = m.c
    seen = fit.controls()
    assert set(seen).isdisjoint(s.PAPERS)
    assert (
        seen["NCT01370005"]["rate_n"] == 252 and seen["NCT01370005"]["change_n"] == 271
    )
    for row in seen.values():
        assert set(row) == {"drift", "rate", "change_n", "rate_n"}
    pop = fit.populations()
    loss = {k: fit.losses(pop[k], v) for k, v in seen.items()}
    trained = m.read()["control_fit"]
    for key in seen:
        ids = [x for x in seen if x != key]
        before = fit.fit(ids, loss, seen)
        assert m.same(before, trained["leave_one_study_out"][key]["fit"])
        data = deepcopy(seen)
        data[key] = {"drift": -3333, "rate": 123}
        assert (
            fit.fit(ids, {**loss, key: np.full_like(fit.SIGMAS, np.nan)}, data)
            == before
        )
    assert trained["full"]["sd"] == 0.39 and not trained["full"]["boundary"]
    assert trained["held_mae_pp"]["trained"] == pytest.approx(8.2108764)
    assert trained["held_mae_pp"]["untrained"] == pytest.approx(6.2949769)
    for bad in ([], [s.LEE], list(seen) * 2):
        with pytest.raises(ValueError):
            fit.fit(bad, loss, seen)
    assert fit.fit(ids, {k: np.ones_like(fit.SIGMAS) for k in ids}, seen)["sd"] == 0.1


def test_rate_transfers_an_empirical_mixture_in_probability_space():
    b = np.array([7.12, 7.37, 8.0, 8.1])
    d = np.array([-0.23, -0.66, -0.42, -0.89])
    w = np.array([0.25, 0.15, 0.25, 0.35])
    shifts = [0.30, 0.03, -0.30, -0.13]
    z = m.average_rate(b, d, w, 7, shifts, 0.39)
    controls = [m.c.expected(b, w, s, 0.39) for s in shifts]
    assert z["control"] == pytest.approx(np.mean(controls))
    assert abs(z["control"] - m.c.expected(b, w, np.mean(shifts), 0.39)) > 0.001
    assert z["control"] < z["linked"] < 1


def test_freeze_reproduces_all_matches_and_forecasts_without_korean_outcomes(
    monkeypatch,
):
    def block(*_, **__):
        pytest.fail("No published outcomes or online fetches needed for replay")

    monkeypatch.setattr(s, "article", block)
    monkeypatch.setattr(s, "checked", block)
    assert (
        sha256(m.OUT.read_bytes()).hexdigest()
        == "1b9cafd3f0e029f5640cfe15fbb1f18707161cd60411cdc1affecd295f9a7150"
    )
    z = m.read()
    assert z["baseline_sources"] == s.HASHES and z["week"] == 24
    assert m.same(m.forecast(z["inputs"]), z)
    for k, rows in z["studies"].items():
        proposal = rows["primary"]["balance"]
        assert proposal["targets"] == 13 and proposal["max_gap"] < 1e-7
        assert proposal["effective"] > 8000 and not proposal["low_support"]
        assert rows["means"]["balance"]["targets"] == 7
        assert rows["screen"]["balance"]["targets"] == 0
        for key in ("means", "sd"):
            for field, target in z["inputs"][k][key].items():
                assert proposal[key][field] == pytest.approx(target, abs=1e-7)
        for scenario in rows.values():
            doses = scenario["active"]
            for model in ("original", "trained", "shifts", "scale"):
                for limit in ("7.0", "6.5"):
                    controls = {
                        v["rates"][limit][model]["control"] for v in doses.values()
                    }
                    assert len(controls) == 1
            for cell in doses.values():
                a = cell["a1c_strata"]
                assert sum(
                    v["weight"] * v["change"] for v in a.values()
                ) == pytest.approx(cell["delta_a1c"], abs=1e-8)
                for name, group in cell["rates"]["7.0"].items():
                    assert set(group) == {"control", "linked", "mean", "independent"}
                    assert 0 <= group["control"] <= group["linked"] <= 1
                    assert group["linked"] >= cell["rates"]["6.5"][name]["linked"]
    changed = deepcopy(z["inputs"])
    changed[s.LEE]["observations"] = {}
    with pytest.raises(ValueError):
        m.forecast(changed)
    assert not m.same({"control": 0.13}, {"control": 0.14})
    assert not m.same({"cases": [2]}, {"cases": [2, 3]})

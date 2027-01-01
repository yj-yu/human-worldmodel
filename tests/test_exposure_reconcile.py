"""Cross-check the two-study transport combination and nested integration."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_reconcile as h


def test_prior_nesting_preserves_disposition_cells_and_rates():
    pytest.importorskip("scipy")
    j = next(iter(h.cases().values()))
    keys = ["rate", "area", "capped"]
    blocks = []
    for seed in h.e.SEEDS[:2]:
        a = h.net(j, "linear", seed, 2)
        b = h.net(j, "linear", seed, 1)
        short = h.prefix(a, 2)
        for k in h.e.COLUMNS:
            np.testing.assert_allclose(
                getattr(short.prior, k), getattr(b.prior, k), atol=1e-11
            )
        for k in keys:
            np.testing.assert_allclose(getattr(short, k), getattr(b, k), atol=1e-11)
        assert short.prior.error < 1e-7
        assert np.all(np.diff(short.prior.parent, axis=1) >= -1e-10)
        blocks.append(short)
    joined = h.pool(blocks)
    assert joined.prior.weights.sum() == pytest.approx(1)
    for k in keys:
        left = getattr(joined, k).reshape(27, -1)
        for i, s in enumerate(blocks):
            np.testing.assert_allclose(
                left[:, 6 * i : 6 * i + 6], getattr(s, k).reshape(27, -1)
            )
    with pytest.raises(ValueError):
        h.prefix(blocks[0], 3)
    with pytest.raises(ValueError):
        h.net(j, "unknown", 19000, 2)
    with pytest.raises(ValueError):
        h.pool([])


@pytest.mark.parametrize("held", h.r.s.PRIMARY)
def test_fit_uses_only_other_study_rate_and_early_plasma(held, monkeypatch):
    pytest.importorskip("scipy")
    v = next(x for x in h.cases().values() if x["study"] == held)
    rate = h.target(held, v["egfr"])
    monkeypatch.delitem(h.r.audit.REFERENCES, held)
    assert h.target(held, v["egfr"]) == rate
    bank = h.net(v, "linear", 19000, 2)
    for mode in h.MODES:
        panel = h.m.panel(mode.split("_")[1], 24)
        early = {k: v["early"][k] for k in panel}
        # Supply late sampling times only. Deliberately delete all measured endpoints.
        stub = {"mg": v["mg"], "early": early, "later": list(v["later"])}
        pred = h.predict(bank, stub, mode)
        assert pred == h.predict(bank, v, mode)
        assert 0 < pred["percent"] < pred["eventual"] <= 100
        assert pred["rate"] == pytest.approx(rate)
        assert pred["capped"] == 0
        assert set(pred["later"]) == set(v["later"])
    with pytest.raises(ValueError):
        h.predict(bank, v, "wide_noon")


def verify(doc):
    assert doc["plan"] == h.PLAN and doc["mass_error"] < 1e-7
    data = h.cases()
    assert len(data) == 6 and sum(len(v["later"]) for v in data.values()) == 23
    full = {}
    for k, profiles in doc["profiles"].items():
        assert set(profiles) == set(h.NAMES)
        full[k] = {}
        for name, fit in profiles.items():
            z = doc["accounting"][k][name]
            assert sum(v for c, v in z.items() if c != "total") == pytest.approx(
                z["total"], abs=1e-8
            )
            assert z["total"] == pytest.approx(
                fit["percent"] - data[k]["measured"], abs=1e-8
            )
            assert fit["percent"] <= fit["eventual"] <= 100
            assert fit["effective"] > 1 and 0 <= fit["capped"] <= 1
            full[k][name] = {
                **fit,
                "later": {float(t): u for t, u in fit["later"].items()},
            }
        prev = json.loads(h.r.OUT.read_text())["folds"][data[k]["study"]]["groups"][
            data[k]["group"]
        ]["fit"]
        for rule, values in doc["previous"][k].items():
            assert values == pytest.approx({p: prev[rule][p] for p in values})
    score = h.review(full)
    assert score["rules"] == doc["pooled"]["rules"]
    for name, measures in score["joint"].items():
        for col in ("plasma", "recovery", "area", "rate"):
            assert measures[col] == pytest.approx(
                doc["pooled"]["joint"][name][col], abs=1e-7
            )
    return score


def test_recompute_combination_verdict_and_refinement_trigger():
    first = json.loads(h.OUT.read_text())
    coarse = verify(first)
    assert (
        first["unstable"]
        and first["checks"]["quarter"]["differences"]["jp_severe"]["plasma"] > 0.15
    )
    path = h.OUT.with_name("exposure_reconcile_refined.json")
    second = json.loads(path.read_text())
    assert second["level"] == 11
    final = verify(second)
    for key, z in coarse["joint"].items():
        for endpoint in ("plasma", "recovery"):
            assert second["checks"]["quarter"]["joint"][key][endpoint] == pytest.approx(
                z[endpoint], abs=1e-7
            )
    assert final["passed"] == all(final["rules"].values())

"""Paired tracer errors and strictly nested partial pooling."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_pet as p
from tools.evidence import exposure_pet_pooling as model


def sample():
    r = np.random.default_rng(19044)
    x = r.normal(4, 0.4, (11, 8))
    y = 3 + 0.27 * x + r.normal(0, 0.15, (11, 8))
    a = np.exp(np.stack([x, y], axis=1))
    a[3, 1, 6] = np.nan
    a[4, 0, 6] = np.nan
    return a


@pytest.mark.parametrize("given", [True, False])
def test_nested_by_person_ignores_outer_outcome_and_another_missing_site(given):
    x = sample()
    pred, weights = model.crossfit(x, given)
    x[7, 1, :] *= 1.3
    updated, w = model.crossfit(x, given)
    for m in model.METHODS:
        np.testing.assert_allclose(pred[m][7] * (1.3 if given else 1), updated[m][7])
        np.testing.assert_array_equal(weights[m][7], w[m][7])
    # A common scanner scale cancels from K. A selective tissue change
    # must still affect the folds that train on that volunteer.
    assert np.allclose(pred["mean"][0], updated["mean"][0]) == given
    x[7, 1, 1] *= 1.2
    altered, _ = model.crossfit(x, given)
    assert not np.allclose(altered["mean"][0], updated["mean"][0])
    np.testing.assert_array_equal(altered["mean"][7], updated["mean"][7])
    x[7, 0, 1] *= 1.5
    more, ww = model.crossfit(x, given)
    np.testing.assert_array_equal(w["shared"][7], ww["shared"][7])
    assert not np.allclose(more["half"][7], updated["half"][7])
    np.testing.assert_array_equal(more["mean"][7], updated["mean"][7])
    np.testing.assert_allclose(pred["half"] ** 2, pred["mean"] * pred["paired"])
    full = model.score(x, given)
    assert full["shared"]["brain"]["n"] == 9
    assert full["shared"]["kidney"]["n"] == 11
    assert ("blood" not in full["shared"]) == given


def test_inner_training_centering_not_outer_and_equal_tissue_objective():
    x = sample()
    for given in (False, True):
        a = model.logs(x, given)
        z = model.deviations(a)
        np.testing.assert_allclose(z, model.deviations(a, shortcut=True), atol=1e-13)
        first = 0 if given else 1
        w = model.weights(a, given)["shared"]
        np.testing.assert_allclose(w[first:], w[first])

        def loss(v, z=z, first=first):
            error = z[:, 1, first:] - v * z[:, 0, first:]
            return np.mean(np.nanmean(error**2, axis=0))

        assert all(loss(w[-1]) <= loss(q) + 1e-14 for q in np.linspace(0, 1, 1001))
    train = model.logs(x, False)
    approx = model.weights(train, False)
    extreme = train.copy()
    extreme[:, 1, 0] = 2 * extreme[:, 0, 0]
    s = model.weights(extreme, False)
    np.testing.assert_allclose(s["shared"][1:], approx["shared"][1:])
    assert s["shared"][0] == 1
    assert np.all(model.weights(np.full_like(train, 5.3), False)["shared"] == 0)
    with pytest.raises(ValueError):
        model.deviations(train[:1])
    with pytest.raises(ValueError):
        model.estimate(model.fit(x, True), x[0, 0], 0)


def test_exact_partition_identity_and_no_deletion_leakage():
    a = sample()
    ref = {"archive": p.SHA, "scores": p.score(a)}
    report = model.report(a, ref)
    alt = model.report(a[::-1], ref)
    assert p.format_report(report) == p.format_report(alt)
    for r, z in report["error_sources"].items():
        assert z["better"] + z["tie"] + z["worse"] == z["n"]
        assert z["worse"] <= z["opposed"]
        assert z["error_sq"] == pytest.approx(
            z["blood_sq"] + z["partition_sq"] + z["cross"], abs=1e-12
        )
        assert z["n"] == (9 if r == "brain" else 11)
    ref["scores"]["pool_partition"]["muscle"]["mae"] += 1
    with pytest.raises(ArithmeticError):
        model.report(a, ref)


def test_locked_checks_retain_failures_and_site_costs():
    out = json.loads(model.OUT.read_text())
    ref = json.loads(p.OUT.read_text())
    assert (out["plan"], out["sha256"]) == (model.PLAN, p.SHA)
    for task, anchors in model.TASKS.items():
        d = out[task]
        assert not d["pass"]
        for m, anchor in zip(("mean", "paired"), anchors, strict=True):
            for site, z in d["scores"][m].items():
                a = ref["scores"][anchor][site]
                for k in ("correct", "n", "factor", "mae", "log_bias"):
                    assert z[k] == pytest.approx(a[k], abs=1e-8)
    y = out["given_blood"]["vs"]["mean"]
    assert y["delta"] < 0 < y["delete_max"] and y["wins"] == 8
    assert set(y["worse"]) == {"brain", "pancreas", "myocardium"}
    assert out["baseline"]["vs"]["mean"]["delta"] > 0
    assert sum(s["worse"] for s in out["error_sources"].values()) == 18
    assert sum(s["better"] for s in out["error_sources"].values()) == 51

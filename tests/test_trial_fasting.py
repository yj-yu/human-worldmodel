"""Check the masked glucose analysis without requiring survey microdata."""

import numpy as np
import pytest

from human_worldmodel.trials import fasting as fit
from human_worldmodel.trials import generator as g
from tools.evidence import cohort_fasting_score as audit
from tools.evidence import cohort_sources as src


def test_release_identity_and_isolation():
    audit.verify()
    early = set(src.links("earlier")["earlier"])
    assert early == set(src.HASHES["earlier"])
    assert len(early) == 12 and early.isdisjoint(src.HASHES["survey"])
    assert set(src.EARLIER).isdisjoint(src.TRAIN)
    model = fit.model()
    assert model["training"]["cycles"] == list(src.TRAIN)
    assert model["training"]["n"] == 764
    assert model["training"]["n_supported"] == 707
    assert "SEQN" not in fit.FILE.read_text()
    assert set(fit.SCALE) == {
        "age",
        "female",
        "height",
        "bmi",
        "a1c",
        "egfr",
        "duration",
    }


def test_predictions_need_no_target_or_group_or_unmeasured_effects():
    q = g.generate(900, seed=10)
    q["age"][0], q["duration"][0] = 20, 0
    protected = {k: q[k] for k in fit.SCALE}
    masked = audit.predict(protected)
    assert tuple(masked) == audit.MODELS
    q["fpg"][:] = np.nan
    q["effects"][:] = np.inf
    q["group"][:] = -1
    for name, v in audit.predict(q).items():
        assert v.shape == (900, 3) and np.isfinite(v).all()
        np.testing.assert_array_equal(v, masked[name])
        if name in fit.SPECS:
            np.testing.assert_array_equal(fit.quantiles(q, name), np.sort(v, axis=1))
    assert all(k not in fit.SCALE for k in ("fpg", "group", "effects"))
    np.testing.assert_allclose(
        fit.quantiles({"a1c": [7.5]}, "a1c")[0],
        160 + 40 * np.array(fit.model()["weights"]["a1c"])[:, 0],
    )
    assert fit.quantiles({"a1c": [10.5]}, "a1c")[0, -1] > 260
    assert np.all((masked["copula"] >= 75) & (masked["copula"] <= 260))


@pytest.mark.parametrize(
    ("k", "bad"),
    [
        ("egfr", [np.nan]),
        ("a1c", [6.4]),
        ("bmi", [49]),
        ("age", [35.5]),
        ("duration", [60]),
        ("age", [True]),
        ("female", [1]),
        ("female", False),
        ("a1c", []),
        ("a1c", [8, 9]),
        ("height", ["180"]),
    ],
)
def test_invalid_profile(k, bad):
    with pytest.raises(ValueError):
        fit.raw({**g.generate(1), k: bad}, "profile")


def test_scores_crossing_ties_and_outside():
    raw = np.array(
        [[150, 100, 200], [200, 150, 100], [100, 150, 267], [65, 150, 180.0]]
    )
    y = np.array([100, 75, 270, 180])
    a = audit.losses(y, raw)
    assert a["coverage"].tolist() == [True, False, False, True]
    assert a["crossing"].tolist() == [True, True, False, False]
    assert a["scenario_outside"].tolist() == [False, False, True, True]
    assert (a["lower_miss"] | a["upper_miss"] | a["coverage"]).all()
    np.testing.assert_allclose(3 * a["mql"], 0.5 * a["mae"] + 0.1 * a["interval_score"])
    assert a["interval_score"].tolist() == [100, 350, 197, 115]
    v = audit.metrics(y, {"example": a}, np.array([1, 2, 3, 4]))
    assert v["outside"] == 1 and v["share_outside"] == pytest.approx(0.3)
    assert v["scores"]["example"]["bias"] == pytest.approx((50 + 150 - 360 - 120) / 10)
    with pytest.raises(ValueError):
        audit.losses(y, raw[:-1])
    with pytest.raises(ValueError):
        audit.metrics(y, {"example": a}, np.array([1, 2, 3, 0]))


def test_both_scores_in_both_periods_strictly_required():
    scores = {
        k: {
            "weighted": {
                "scores": {
                    "constant": {"mae": 3, "mql": 1.5},
                    "a1c": {"mae": 2, "mql": 1},
                    "profile": {"mae": 1, "mql": 0.7},
                }
            }
        }
        for k in audit.PERIODS
    }
    assert audit.select(scores) == "profile"
    scores["later"]["weighted"]["scores"]["profile"]["mql"] = 1
    assert audit.select(scores) == "a1c"
    scores["earlier"]["weighted"]["scores"]["a1c"]["mae"] = 3.1
    assert audit.select(scores) is None


def test_gradient_and_optimum():
    pytest.importorskip("scipy")
    pytest.importorskip("pandas")
    from tools.evidence import cohort_fasting_fit as train

    q = g.generate(117)
    x = fit.design(q, "profile")
    w = np.arange(1, len(x) + 1, dtype=float)
    w /= w.sum()
    y = (q["fpg"] - 160) / 40
    for p in fit.PROBS:
        b = np.linspace(-1, 1, x.shape[1])
        _, grad = train.loss(b, x, y, w, p)
        step = 1e-6

        def fn(d, b=b, p=p):
            return train.loss(b + d, x, y, w, p)[0]

        approx = [(fn(d) - fn(-d)) / (2 * step) for d in step * np.eye(len(b))]
        np.testing.assert_allclose(grad, approx, atol=1e-8)
        fitted = train.regress(x, y, w, p)
        assert np.max(np.abs(train.loss(fitted, x, y, w, p)[1])) < 5e-7


def test_linearization_includes_unobserved_unit_in_domain():
    pytest.importorskip("scipy")
    pd = pytest.importorskip("pandas")
    units = pd.DataFrame(
        {"cycle": ["A"] * 4, "stratum": [1, 1, 2, 2], "psu": [1, 2, 1, 2]}
    )
    w = np.array([1.0, 1.0, 2.0])
    x = np.array([0.0, 2.0, 3.0])
    a = audit.design_difference(units.iloc[:3], units, w, x)
    assert a["df"] == 2 and a["delta"] == 2
    # Strata have linearized PSU totals (-.5, 0) and (+.5, 0).
    assert a["se"] == pytest.approx(np.sqrt(0.5))
    assert a["hi"] - a["delta"] == pytest.approx(4.30265273 * a["se"])
    with pytest.raises(ValueError, match="Unpaired"):
        audit.design_difference(units.iloc[:3], units.iloc[:3], w, x)


def test_synthetic_score_block_has_no_individual_rows():
    pytest.importorskip("scipy")
    pd = pytest.importorskip("pandas")
    q = g.generate(100, seed=619)
    q.pop("effects")
    q["group"][:29] = 0
    q["group"][29:] = 1
    frame = pd.DataFrame(q).assign(
        fast=1.0, cycle="L", stratum=1, psu=np.arange(100) % 2
    )
    r = audit.block(frame, frame.iloc[:2], True)
    assert r["weighted"] == r["supported"] == r["unweighted"]
    assert r["weighted"]["n"] == 100
    assert len(r["comparisons"]) == 6
    assert g.GROUPS[0] not in r["groups"]
    assert r["groups"][g.GROUPS[1]]["n"] == 71
    for cell in r["groups"].values():
        assert set(cell) == {"n", "effective", "scores"} and cell["n"] >= 30
        assert set(cell["scores"]["a1c"]) == {"mae", "mql", "coverage", "bias", "width"}

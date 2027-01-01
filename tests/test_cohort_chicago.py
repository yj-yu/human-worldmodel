"""Synthetic visits only. Check strict time limits and person-deletion identities."""

import json
from pathlib import Path

import numpy as np
import pytest

from human_worldmodel.trials import landmark as lm
from tools.evidence import cohort_chicago as audit
from tools.evidence import cohort_chicago_metrics as met
from tools.evidence import cohort_chicago_source as src


def fake(n=128):
    r = np.random.default_rng(5319)
    x = {
        "first": np.arange(n) % 2 == 0,
        "age": r.integers(35, 73, n),
        "female": r.random(n) < 0.6,
        "bmi": r.normal(33, 4, n),
        "duration": r.uniform(0, 25, n),
        "adherence": r.integers(0, 101, n),
        "diet": r.uniform(0, 7, n),
        "exercise": r.uniform(0, 7, n),
        "latino": r.random(n) < 0.44,
    }
    for t in range(0, 25, 6):
        x[f"h{t}"] = r.uniform(6, 11, n)
    x["bmi"][1] = np.nan
    x["h6"][8] = np.nan
    x["h12"][0] = np.nan
    x["h18"][3] = np.nan
    x["h24"][4] = np.nan
    return x


def test_month_gate_and_key_alignment():
    q = {"first": np.array([True, False])}
    link = {"x": 0, "y": 1}

    def rows(t):
        return [
            {
                "study_id": k,
                "months": str(t),
                "percent_a1c": str(7 + j) if t < 24 else "unseen",
                "seq_group": ("AB", "BA")[j],
                "year": str(1 + int(t > 12)),
                "time": str(int(t % 12 == 0)),
                "treatment": str(int(bool(j) == (t > 12))),
            }
            for k, j in reversed(link.items())
        ]

    data = [r for i in (24, 12, 6, 18) for r in rows(i)]
    m = src._join(q, link, data, 18)
    assert set(m) == {"first", "h6", "h12", "h18"}
    np.testing.assert_array_equal(m["h12"], [7, 8])
    with pytest.raises(ValueError, match="measurement"):
        src._join(q, link, data, 24)
    with pytest.raises(ValueError, match="key"):
        src._join(q, link, data + rows(6), 18)
    with pytest.raises(ValueError, match="grid"):
        src._join(q, link, data[:-1], 18)
    with pytest.raises(ValueError, match="outside"):
        src.read(Path(__file__))
    with pytest.raises(ValueError):
        src.read(Path(__file__), through=17)


def test_period_design_contains_no_ethnicity_identity_or_future_measurement():
    x = fake()
    first, target = lm.period(x, 1), lm.period(x, 2)
    assert first.design.shape == (len(x["age"]), len(lm.COLUMNS))
    assert np.all(target.program == ~first.program)
    assert target.design[1, 5] == 0 and target.design[1, 6] == 1
    np.testing.assert_allclose(target.design[:, 3] - first.design[:, 3], 0.1)
    np.testing.assert_allclose(target.design[:, 7] - first.design[:, 7], 0.2)
    changed = {
        **x,
        "latino": ~x["latino"],
        "h24": np.full(128, 20.0),
        "study_id": np.arange(128),
    }
    z = lm.period(changed, 2)
    np.testing.assert_array_equal(z.design, target.design)
    with pytest.raises(ValueError, match="month 18"):
        audit.forecasts(x)
    with pytest.raises(ValueError):
        audit.plan(x)


@pytest.mark.parametrize("model", lm.FEATURES)
def test_weighted_identity_deletes_every_copy_for_unseen_inputs(model):
    x = fake()
    first, target = lm.period(x, 1), lm.period(x, 2)
    w = np.arange(len(x["h0"])) % 5
    test = lm.leave_person_out(first, x["h12"], target, model, w[None, :])[0]
    idx = lm.FEATURES[model]
    y = x["h12"]
    tr = first.available & np.isfinite(y)
    reg = np.diag([0.0, 0.0] + [12.0] * (len(idx) - 2))
    for j in (1, 7, 8, 10, 19, 36, 87):
        keep = tr.copy()
        keep[j] = False
        dense = np.repeat(first.design[keep][:, idx], w[keep], axis=0)
        values = np.repeat(y[keep], w[keep])
        beta = np.linalg.solve(dense.T @ dense + reg, dense.T @ values)
        assert test[j] == pytest.approx(target.design[:, idx][j] @ beta, abs=1.0e-10)


def test_excluded_first_period_never_affects_its_own_second_period_fit_or_envelope():
    x = fake()
    z = lm.period(x, 2)

    def run(q):
        train = lm.period(q, 1)
        return lm.forecasts(train, q["h12"], z), lm.radius(train, q["h12"])

    a, ra = run(x)
    y = {k: v.copy() for k, v in x.items()}
    y["h6"][11] = 18.0
    y["h12"][11] = 4.0
    b, rb = run(y)
    assert a["update"][11] == pytest.approx(b["update"][11], abs=1.0e-10)
    assert ra[11] == pytest.approx(rb[11], abs=1.0e-10)
    assert not np.allclose(a["update"], b["update"], equal_nan=True)
    assert np.isnan(a["update"][3]) and np.isfinite(a["fallback"][3])
    assert np.isnan(a["fallback"][0])
    assert a["fallback"][3] == pytest.approx(a["entry_available"][3])


def test_nested_radius_against_double_deletion():
    q = fake(41)
    f = lm.period(q, 1)
    y = q["h12"]
    ok = lm.fit_needed(f, y)
    cols = lm.FEATURES["update"]
    i = 4
    ok[i] = False
    d = []
    z = f.design[:, cols]
    for j in np.flatnonzero(ok):
        keep = ok.copy()
        keep[j] = False
        x = z[keep]
        ridge = np.diag([0.0, 0.0] + [12.0] * (len(cols) - 2))
        beta = np.linalg.solve(x.T @ x + ridge, x.T @ y[keep])
        d.append(abs(y[j] - z[j] @ beta))
    k = int(np.ceil(0.9 * (len(d) + 1)))
    assert lm.radius(f, y)[i] == pytest.approx(sorted(d)[k - 1], abs=1.0e-11)


def test_stratified_refits_and_never_score_missing_as_zero():
    x = fake()
    a = x["first"]
    u = met._weights(a, 24)
    assert np.all(u[:, a].sum(axis=1) == a.sum())
    assert np.all(u[:, ~a].sum(axis=1) == (~a).sum())
    out = met.evaluate(x, 2, draws=80)
    assert out["complete"]["n"] == 125
    assert out["availability"]["all_pairs"]["n"] == 126
    assert "missing_midpoint" not in out["availability"]
    c = out["complete"]
    assert c["mae_differences"]["update-entry"]["difference"] == pytest.approx(
        c["models"]["update"]["mae"] - c["models"]["entry"]["mae"], abs=2.0e-7
    )
    assert min(d["complete"] for d in out["strata"].values()) >= met.MIN_CELL
    xx = {k: v.copy() for k, v in x.items()}
    xx["h24"][8] = 5.0
    assert met.evaluate(xx, 1, draws=25) == met.evaluate(x, 1, draws=25)


def test_frozen_baseline_and_design():
    d = json.loads(audit.PLAN.read_bytes())
    assert d["hashes"] == audit.hashes()
    assert d["enrollment"]["all"]["n"] == 221
    assert not {"latino", "ethnic", "race", "site", "h24"}.intersection(
        d["models"]["context"]
    )
    assert d["penalty"] == 12.0 and d["resamples"] == 5000
    assert d["source_sha256"] == [src.COHORT[1], src.VISITS[1]]


def test_limits_and_degenerate_donors():
    x = fake()
    with pytest.raises(ValueError):
        lm.period(x, 0)
    with pytest.raises(ValueError):
        lm.period({**x, "first": np.ones(128)}, 1)
    with pytest.raises(ValueError):
        lm.period({**x, "h0": np.arange(2)}, 1)
    f = lm.period(x, 1)
    with pytest.raises(ValueError):
        lm.leave_person_out(f, x["h12"], f, "ethnicity")
    with pytest.raises(ValueError):
        lm.leave_person_out(f, x["h12"], f, "entry", np.zeros((2, 128)))
    with pytest.raises(ValueError):
        lm.leave_person_out(f, x["h12"], f, "entry", np.ones((2, 128)) * -1)

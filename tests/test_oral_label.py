"""Offline protocol, leakage and replay checks. No participant data needed."""

import hashlib
import json
import shutil
import subprocess

import numpy as np
import pytest

from tools.evidence import oral_label as m
from tools.evidence import oral_label_scale as scale


def synthetic():
    t = np.arange(1, 13)
    h = np.array([0.014, 0.02, 0.012])
    # Arbitrary curves with a known grid match, not a physiology model.
    r = np.arange(101)[:, None, None]
    f = (1 - np.exp(-t * h[:, None])) * np.exp(-r * t / 5000)
    retention = np.broadcast_to(np.exp(-(r + 1) * t[3:] / 600), f[:, :, 3:].shape)
    y = np.broadcast_to(f[46] * m.DOSE, (12, 3, 12)).copy()
    return y, (f, retention)


def test_visit_exclusion_and_strict_prefix():
    y, model = synthetic()
    y += np.random.default_rng(6).uniform(-0.006, 0.006, y.shape)
    i = 6
    original, cold, conditional = m.crossfit(y, model, m.DOSE)
    altered = y.copy()
    altered[i, :, :2] = 99
    altered[i, :, 3:] = 45
    ref, p0, p1 = m.crossfit(altered, model, m.DOSE)
    assert np.array_equal(original[i], ref[i])
    for p, q in [(cold, p0), (conditional, p1)]:
        for key in p:
            np.testing.assert_array_equal(p[key][i], q[key][i])
    altered[i, 2, 2] += 0.153
    ref, p0, p1 = m.crossfit(altered, model, m.DOSE)
    for key in cold:
        np.testing.assert_array_equal(p0[key][i], cold[key][i])
    for key in conditional:
        np.testing.assert_array_equal(p1[key][i, :2], conditional[key][i, :2])
    delta = p1["transport"][i, 2] - conditional["transport"][i, 2]
    np.testing.assert_allclose(delta, 0.153 * model[1][original[i, 0], 2])
    # All three held-out histories move together in a bootstrap draw.
    draws = np.random.default_rng(23).integers(0, 12, (10000, 12))
    scores = m.diagnostics(y[:, :, 3:], conditional, m.TRIALS[1], draws)
    diff = (
        np.abs(conditional["transport"] - y[:, :, 3:]) - np.abs(conditional["carry"] - y[:, :, 3:])
    ).mean(axis=(1, 2))
    np.testing.assert_allclose(
        scores["scores"]["all"]["versus"]["carry"]["limits"],
        np.quantile(diff[draws].mean(axis=1), [0.025, 0.975]),
    )


def test_recovery_clipping_ties_and_scale_invariance():
    y, model = synthetic()
    chosen, cold, _ = m.crossfit(y, model, m.DOSE)
    assert np.all(chosen == 46)
    np.testing.assert_array_equal(cold["pooled"], y)
    p = scale.audit(y, model)
    assert p["scale_checks"]["nominal"]["readings"] == 0
    changed = y * 31
    q = scale.audit(changed, model)
    assert p["time_center_min"] == q["time_center_min"]
    assert q["scale_checks"]["nominal"]["readings"] > 0
    assert q["later_mae"]["all_capped"]["carry"] > q["later_mae"]["no_upper_cap"]["carry"]
    tied = np.zeros_like(model[0])
    assert not m.crossfit(y, (tied, model[1]), m.DOSE)[0].any()
    with pytest.raises(ValueError):
        m.analyze(y[1:], model)
    malformed = y.copy()
    malformed[-1, 0, 0] = np.nan
    with pytest.raises(ValueError):
        m.analyze(malformed, model)
    assert "NaN" not in m.render(y, model)


@pytest.mark.skipif(not shutil.which("node"), reason="Node required")
def test_frozen_scores_match_current_oral_predictions():
    result = json.loads(m.OUTPUT.read_text(encoding="utf-8"))
    assert result["protocol"] == m.PROTOCOL
    assert hashlib.sha256((m.BASE / "ORAL_LABEL_PROTOCOL.md").read_bytes()).hexdigest() == m.SHA
    assert result["cold_count"] == 432 and result["conditional_count"] == 324
    f, h = m.curves()
    assert (np.diff(f, axis=0) < 0).all()
    assert (np.diff(h, axis=0) < 0).all()
    assert (np.diff(h, axis=2) < 0).all()
    for k, run in result["experiments"].items():
        assert run["dose_pct"] == pytest.approx(m.SCALES[k])
        assert all(t == {"0.0": 12} for t in run["fits"].values())
        assert not run["cold"]["passes"] and not run["updated"]["passes"]
    nom = result["experiments"]["nominal"]
    for a, key in enumerate(m.ARMS):
        for j, k in [(0, "r0"), (40, "r2"), (0, "pooled")]:
            np.testing.assert_allclose(nom["curves"]["cold"][k][key], m.DOSE * f[j, a], atol=1e-9)
    post = json.loads(scale.OUTPUT.read_text(encoding="utf-8"))
    assert post["post_hoc"]
    for key, value in post["later_mae"]["as_planned"].items():
        assert nom["updated"]["scores"]["all"]["mae"][key] == value
    upper = post["scale_checks"]["nominal"]
    assert sum(upper["counts_by_minute"]) == upper["readings"] == 281
    assert upper["error_floor"] > nom["cold"]["scores"]["all"]["mae"]["history_mean"]
    assert sum(v["count_earlier_than_grid"] for v in post["time_center_min"].values()) == 34
    subprocess.run(["node", str(m.BASE.parents[1] / "tests/world_oral_label.cjs")], check=True, timeout=60)

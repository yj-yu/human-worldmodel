"""Causality, reference isolation and optimization tests on synthetic data."""

from __future__ import annotations

import json
from hashlib import sha256

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import daily_context_model as c
from tools.evidence import daily_context_verify as v


@pytest.fixture
def model():
    raw = c.FIT.read_bytes()
    assert (
        sha256(raw).hexdigest()
        == "c577de5332848f2a17fed521bebd318579697b52420e65a438ec1ed6c0637291"
    )
    fit = json.loads(raw)
    assert fit["people"] == 22 and fit["n"] == 38848
    assert fit["development"] == c.data.SHA[779]
    assert fit["activities"] == list(c.d.ACTIVITY)
    assert fit["format"] == "hwm.daily-context.v1"
    return fit


def sample(n=97):
    rng = np.random.default_rng(701)
    raw = rng.dirichlet(0.25 * np.ones(9), size=(n, 3))
    rms = rng.uniform(0, 1, (n, 2))
    begin = np.zeros(n, bool)
    begin[0] = True
    return raw, rms, begin


def test_reset_and_reference_stream(model):
    p, rms, starts = sample()
    starts[[1, 2, 7, 12, 35, 54, 95]] = True
    x = v.check_input(model, p, rms, starts)
    np.testing.assert_array_equal(x[starts, 17:20], 0)
    a, b = c.mix(model, p, rms, starts)
    beginning = np.flatnonzero(starts)
    for i, j in zip(beginning, [*beginning[1:], len(p)], strict=True):
        for ref, part in zip(
            (a, b), c.mix(model, p[i:j], rms[i:j], starts[i:j]), strict=True
        ):
            for k, r in ref.items():
                np.testing.assert_allclose(r[i:j], part[k], rtol=0, atol=1e-13)
                assert np.isfinite(r).all() and r.min() >= 0
                np.testing.assert_allclose(r.sum(axis=1), 1, rtol=0, atol=1e-12)


def test_no_future_or_labels(model):
    n = 50

    def run(signal, labels):
        seq = c.data.Run(1, 50, np.arange(n * 150) * 20000, signal, labels)
        rows = c.d.intervals(seq)
        return c.mix(
            model,
            c.component(c.base(), rows.features),
            c.movement(rows.features),
            np.arange(n) == 0,
        )

    rng = np.random.default_rng(591)
    signal = rng.normal(size=(150 * n, 6))
    label = rng.integers(1, 9, size=n * 150)
    a = run(signal, label)
    # All labels can change, including current and 15-second targets.
    for before, after in zip(a, run(signal, 9 - label), strict=True):
        for k in before:
            np.testing.assert_array_equal(before[k], after[k])
    for cut in (1, 4, 5, 6, 9, 10, 26, 48):
        changed = signal.copy()
        changed[150 * cut :] = rng.uniform(-3.0, 3.0, size=changed[150 * cut :].shape)
        for before, after in zip(a, run(changed, 9 - label), strict=True):
            for k in before:
                np.testing.assert_array_equal(before[k][:cut], after[k][:cut])
            assert not np.allclose(before["context"][cut:], after["context"][cut:])


def test_capped_memory_and_online_delay(model):
    p, x, starts = sample(50)
    p[:, 0] = p[0, 0]
    p[:, 1] = p[:, 0]
    p[:, 2] = np.roll(p[:, 0], 1, axis=1)
    z = c.design(p, x, starts)
    np.testing.assert_allclose(
        z[:, 17:19], np.minimum(np.arange(50), 9)[:, None] * np.ones((1, 2)) / 9
    )
    feedback = c.adapt(p, starts)
    np.testing.assert_array_equal(feedback[:5], 0)
    error = ((p[0, 2] - p[5, 0]) ** 2).sum()
    np.testing.assert_allclose(feedback[5], np.array([1, 1, -2]) * 0.2 * error / 3)
    assert np.max(abs(feedback)) <= 1.5
    changed = p.copy()
    changed[0, 0] = p[0, 2]
    np.testing.assert_allclose(c.design(changed, x, starts)[10:], z[10:], atol=1e-15)
    assert not np.allclose(c.adapt(changed, starts)[10], feedback[10])
    a, g = c.mix(model, p, x, starts)
    for q in (a, g):
        np.testing.assert_allclose(q["context"][:5], q["online"][:5])
    assert g["online"][5, 2] < g["context"][5, 2]


def test_fixed_interior_boundary_and_degenerate():
    p, _, _ = sample(6)
    share = np.arange(1.0, 7.0) / 21
    for weights in ([0.7, 0.1, 0.2], [0, 0.1, 0.9], [1, 0, 0]):
        target = np.einsum("nki,k->ni", p, weights)
        np.testing.assert_allclose(c.fixed(p, target, share), weights, atol=1e-13)
    p[:] = p[:, :1].copy()
    w = c.fixed(p, p[:, 0], share)
    assert min(w) >= 0
    np.testing.assert_allclose(w.sum(), 1.0)


def test_gradients_against_numeric_loss():
    p, z, _ = sample(31)
    target = np.eye(9)[np.arange(len(z)) % 9]
    error = p - target[:, None]
    mass = np.arange(1, 32) / 496
    w = np.array([[-0.4, 0.6, 0.1], [0.7, 0.0, 0.32]])
    b = np.array([0.4, -0.7, 0.2])

    def loss():
        y = np.exp(z @ w + b)
        y /= y.sum(axis=1, keepdims=True)
        guess = (p * y[:, :, None]).sum(axis=1)
        return mass @ ((guess - target) ** 2).sum(axis=1) + 0.002 * (w**2).sum()

    grad = c.gate_gradient(z, error @ error.transpose(0, 2, 1), mass, w, b)
    for param, derivative in zip((w, b), grad, strict=True):
        eps = 1e-5
        for ix in np.ndindex(param.shape):
            old = param[ix]
            param[ix] = old + eps
            high = loss()
            param[ix] = old - eps
            low = loss()
            param[ix] = old
            assert (high - low) / (2 * eps) == pytest.approx(derivative[ix], abs=1e-9)


def test_rms_rotation_and_validation(model):
    rng = np.random.default_rng(709)
    u = rng.normal(size=(5, 150, 6))
    q = np.linalg.qr(rng.normal(size=(3, 3)))[0]

    def energy(values):
        return c.movement(c.d.features(values, 50))

    np.testing.assert_allclose(
        energy(u), energy((u.reshape(5, 150, 2, 3) @ q).reshape(u.shape) + 2)
    )
    p, x, s = sample()
    with pytest.raises(ValueError, match="starts"):
        c.design(p, x, ~s)
    with pytest.raises(ValueError, match="movement"):
        c.design(p, -x, s)
    with pytest.raises(ValueError, match="experts"):
        c.design(p * 2, x, s)
    with pytest.raises(ValueError, match="model"):
        c.mix({**model, "plan": "different"}, p, x, s)
    with pytest.raises(ValueError, match="mixing"):
        c.mix({**model, "fixed": [-1.0, 0.5, 1.5]}, p, x, s)


def test_conditional_accuracy_on_original_balanced_population():
    from tools.evidence import daily_context_score as s

    who = np.repeat(np.arange(5), [1, 1, 1, 1, 100])
    top = np.full(len(who), 0.4)
    top[:5] = 0.95
    hit = who == 4
    r = s.selection(top, hit, who)["0.8"]
    assert r["people"] == r["n"] == 5
    assert r["coverage"] == pytest.approx((4 + 0.01) / 5)
    assert r["accuracy"] == pytest.approx(0.01 / (4 + 0.01))
    top[4] = 0.79
    assert s.selection(top, hit, who)["0.8"]["accuracy"] is None


def test_scores_follow_targets_only_after_prediction(model):
    from tools.evidence import daily_context_score as s

    p, x, starts = sample(180)
    starts[::30] = True
    paths, gates = c.mix(model, p, x, starts)
    rng = np.random.default_rng(702)
    rows = c.d.Rows(
        np.repeat(np.arange(6), 30),
        rng.normal(size=(180, 102)),
        np.arange(180) % 9,
        np.tile([0, 0, 2, 1, -1], 36),
    )
    result = s.evaluate(rows, paths, gates)
    assert result["next"]["n"] == 144 == result["same"]["n"] + result["changed"]["n"]
    for key in result:
        group = result[key]
        assert group["people"] == 6 and set(group["methods"]) == set(s.METHODS)
        for pair, stats in group["comparisons"].items():
            a, b = (group["methods"][v]["brier"] for v in pair.split("-"))
            assert stats["delta"] == pytest.approx(a - b)
        for key in c.VARIANTS:
            assert sum(group["methods"][key]["weights"]) == pytest.approx(1.0)
    swapped = c.d.Rows(rows.person, rows.features, (rows.current + 1) % 9, rows.future)
    alt = s.evaluate(swapped, paths, gates)
    assert result["next"] == alt["next"] and result["same"] != alt["same"]


def test_frozen_context_release(model):
    from tools.evidence import daily_context_score as s

    assert s.model() == model
    ref = json.loads(c.m.RESULT.read_bytes())
    r = json.loads(c.RESULT.read_bytes())
    assert r["digest"] == s.SHA and r["plan"] == model["plan"] and r["base"] == c.BASE
    assert r["clock"] == ref["clock"] and r["archive"] == c.data.SHA[780]
    assert r["next"]["n"] == 13776 and r["next"]["people"] == 18
    assert r["same"]["n"] == 11367 and r["changed"]["n"] == 2409
    contrast = r["next"]["comparisons"]["context-transition"]
    assert contrast["low"] < 0 < contrast["high"] and contrast["improved"] == 6
    assert contrast["delta"] == pytest.approx(0.004290, abs=1e-6)
    for name in ("next", "same", "changed"):
        section = r[name]
        for k, d in section["methods"].items():
            assert d["select"]["0.6"]["coverage"] >= d["select"]["0.8"]["coverage"]
            if k in c.EXPERTS:
                for metric in ("brier", "accuracy", "confidence", "logloss"):
                    assert d[metric] == pytest.approx(
                        ref[name]["methods"][k][metric], abs=1e-13
                    )
    for k, n in (("context", 233), ("transition", 241)):
        check = r["postHocChangedAt80"][k]
        assert (
            check["correct"] == 0
            and check["matchesVideoNow"] == check["matchesCarry"] == check["n"] == n
        )


def test_aggregated_gate_replay_and_browser():
    import shutil

    from tools.evidence import daily_context_assets as a
    from tools.evidence import daily_context_browser as b

    assert a.packed() == a.ASSET.read_text(encoding="utf-8")
    assert json.loads(a.REPLAY.read_bytes())["stop"][9]["context"]["p"][0] == 0.638834
    if not shutil.which("node"):
        pytest.skip("Install Node.js to check the streaming model")

    def run(hz, sec):
        rng = np.random.default_rng(hz + sec)
        t = np.arange(hz * sec)
        return c.data.Run(
            2,
            hz,
            t * (1000000 // hz),
            rng.normal(size=(len(t), 6)),
            np.ones(len(t), int),
        )

    assert b.verify([run(50, 45), run(50, 2), run(100, 79)]) == 41

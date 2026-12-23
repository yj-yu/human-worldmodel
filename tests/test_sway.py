"""Independent synthetic checks for the PDS motion model, no participant data."""

import json

import numpy as np

from tools.evidence import sway_data as data
from tools.evidence import sway_fit as fit
from tools.evidence import sway_score as score


def test_the_participant_split_and_direction_of_time():
    assert set(data.TRAIN).isdisjoint(data.TEST)
    assert sorted(data.TRAIN + data.TEST) == list(range(1, 50))
    assert len(data.TEST) == 10 and all(i % 5 == 4 for i in data.TEST)
    # Give the second channel a lag and make sure the reference isn't symmetric.
    g = np.random.default_rng(421).normal(size=(3, data.LENGTH, 6))
    g[:, :, 1] += 1.4 * np.roll(g[:, :, 0], 5, axis=1)
    c = fit.covariance(fit.periodogram(g))
    assert c[5, 0, 1] > 1 and abs(c[-5, 0, 1]) < 0.1
    np.testing.assert_allclose(c[5].T, c[-5], atol=1e-12)

    # Circular time-domain regression on precisely the training taper
    # has the same moments as the analytic forecast from the spectrum.
    w = np.hanning(data.LENGTH + 1)[:-1]
    z = (g - g.mean(axis=1, keepdims=True)) * w[None, :, None]
    z /= np.sqrt(np.mean(w**2))
    features = np.concatenate(
        [z - np.roll(z, lag, axis=1) for lag in fit.LAGS], axis=-1
    )
    x = features.reshape(-1, 36)
    for h in fit.HORIZONS:
        y = (np.roll(z, -h, axis=1) - z).reshape(-1, 6)
        xx, xy = fit.moments(c, h)
        np.testing.assert_allclose(xx, x.T @ x / len(x), atol=1e-12)
        np.testing.assert_allclose(xy, x.T @ y / len(x), atol=1e-12)
        for joint in (True, False):
            weight = fit.regress(c, h, joint)
            for j in range(6):
                use = np.arange(36) if joint else np.arange(j, 36, 6)
                design = x[:, use]
                gram = design.T @ design
                reg = gram + fit.RIDGE * np.diag(np.diag(gram))
                oracle = np.linalg.solve(reg, design.T @ y[:, j])
                np.testing.assert_allclose(weight[use, j], oracle, atol=1e-9)
                if not joint:
                    assert np.all(weight[np.arange(36) % 6 != j, j] == 0)


def test_oscillators_reconstruct_the_shared_motion_before_phase_jitter():
    rng = np.random.default_rng(26)
    x = rng.normal(size=(10, data.LENGTH, 6))
    x[:, :, 5] += np.roll(x[:, :, 2], 3, axis=1)
    spec = fit.periodogram(x)
    raw = np.asarray(fit.oscillators(spec)).reshape(fit.N_BINS, -1, 2) / fit.UNITS
    modes = np.zeros((fit.N_BINS, 6, 6), dtype=complex)
    modes[:, *np.triu_indices(6)] = (raw[:, :, 0] - 1j * raw[:, :, 1]) / 2
    back = np.einsum("bki,bkj->bij", modes.conj(), modes)
    np.testing.assert_allclose(back, spec[1 : fit.N_BINS + 1], atol=0.000075)


def test_source_centres_are_causal_block_means_in_mm():
    # Each marker/axis gets a distinct slope, in reverse column order.
    names = [f"{p}_{axis}" for group in data.NAMES for p in group for axis in "XZ"]
    pos = np.arange(6000)[:, None] * np.arange(1, 21)[None, :] / 1e6
    payload = ["\t".join(["Time", *reversed(names)])]
    payload.extend(
        str(i / 100) + "\t" + "\t".join(map(str, row[::-1]))
        for i, row in enumerate(pos)
    )
    centres = data.centres("\n".join(payload).encode())
    assert centres.shape == (1200, 6)
    expected = (
        (5 * np.arange(1200)[:, None] + 2) * np.array([4, 5, 10, 11, 16, 17]) * 0.001
    )
    np.testing.assert_allclose(centres, expected, atol=1e-10)


def test_estimates_are_shift_invariant_and_ignore_unissued_motion():
    g = np.random.default_rng(8918).normal(size=(2, data.LENGTH, 6))
    changed = g.copy() + 1000
    changed[:, 321:] = np.nan
    idx = np.array([32, 320])
    feat = score.features(g, idx)
    np.testing.assert_allclose(score.features(changed, idx), feat, atol=2e-12)
    models = json.loads(fit.FIT.read_text())["displacement_weights"]
    assert score.ORIGINS[0] == 32 and score.ORIGINS[-1] == 1159
    line = np.broadcast_to(np.arange(data.LENGTH)[None, :, None], g.shape)
    x = score.features(line, score.ORIGINS)
    dx = line[:, score.ORIGINS] - line[:, score.ORIGINS - 5]
    for h in fit.HORIZONS:
        estimates = score.predict(x, dx, models, h)
        cost = score.rms(line, estimates, h)
        np.testing.assert_allclose(cost["velocity"], 0)
        np.testing.assert_allclose(cost["hold"], np.sqrt(2) * h)
        assert set(cost) == {"hold", "velocity", "separate", "joint"}


def test_transfer_axes_delay_and_uncertainty_unit():
    from tools.evidence import sway_transfer as transfer

    g = np.random.default_rng(41).normal(size=(3, data.LENGTH, 6))
    c = fit.covariance(fit.periodogram(g))
    # Both controls have the same history span. The denser one sees more inputs.
    assert len(transfer.DENSE) * 2 == 64
    assert len(fit.LAGS) * 6 == 36
    for delay in (0, 2):
        ws = {
            k: transfer.fit_head(c, axes, lags, delay)
            for k, (axes, lags) in transfer.MODELS.items()
        }
        np.testing.assert_allclose(
            ws["joint"], fit.regress(c, 5 + delay, True)[:, 4:], atol=1e-9
        )
        group = g[:1].copy()
        group[:, 35 - delay :] = np.nan
        out = transfer.forecast(group, delay, ws)
        for k, (axes, lags) in transfer.MODELS.items():
            origin = 34 - delay
            issued = g[0, origin]
            expected = issued[4:].copy()
            for j, lag in enumerate(lags):
                diff = issued - g[0, origin - lag]
                expected += (
                    diff[list(axes)] @ ws[k][j * len(axes) : (j + 1) * len(axes)]
                )
            np.testing.assert_allclose(out[k][0, 0], expected)
            assert np.isnan(out[k][0, 1]).all()
    saved = json.loads(transfer.REPORT.read_text())
    assert saved["test_people"] == 10
    assert saved["forecasts_per_trial"] == 1126
    assert all(x["trials"] == 30 for x in saved["coverage"].values())
    for label in ("delay_0_ms", "delay_100_ms"):
        rows = saved[label]
        means = rows["transfer"]["rms_mm"]
        for k, v in means.items():
            assert (
                abs(v - np.mean([rows[c]["rms_mm"][k] for c in transfer.NEW])) < 1.1e-6
            )
        contrast = rows["transfer"]["joint_minus_dense_head"]
        assert abs(means["joint"] - means["dense_head"] - contrast["mean_mm"]) < 1.1e-6

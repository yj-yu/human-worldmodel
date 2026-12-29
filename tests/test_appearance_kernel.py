"""Pre-extraction checks for the test drink's timing paths."""

import json
import math

import pytest

from tools.evidence import appearance_kernel as kernel


def test_training_alone_reproduces_every_locked_prediction():
    locked = kernel.lock()
    assert json.loads(kernel.OUT.read_text()) == locked
    assert (locked["shape"], locked["mean_min"]) == (3, 83)
    assert locked["first_peaks_min"]["erlang"] == 58
    curves = kernel.predict(kernel.training(), locked)
    for model in curves.values():
        for values in model.values():
            assert len(values) == 121 and all(math.isfinite(v) for v in values)
        assert min(model["rate"]) >= 0
    assert max(range(0, 121, 10), key=curves["fixed"]["rate"].__getitem__) == 100
    for t in range(121):
        values = curves["erlang"]
        total = sum(values[k][t] for k in ("remaining", "appeared", "unassigned"))
        assert total == pytest.approx(15 * min(t, 5), abs=1e-11)


def test_rectangular_input_matches_direct_integration_and_mass_derivative():
    for k, m in [(1, 20), (3, 83), (8, 150)]:
        beta = k / m
        for t in [-1, 0, 1, 3.5, 5, 14, 62, 108.5, 150, 300]:
            rate, out, remaining = kernel.rectangular(t, k, m)
            assert min(rate, out, remaining) >= 0
            assert out + remaining == pytest.approx(15 * max(0, min(t, 5)))
            if t <= 0:
                assert rate == out == remaining == 0
                continue
            # Independently integrate the delay density over injection times.
            step = min(t, 5) / 2000
            direct = 0
            for j in range(2000):
                z = (t - (j + 0.5) * step) * beta
                direct += 15 * step * beta * z ** (k - 1) * math.exp(-z) / math.factorial(k - 1)
            assert rate == pytest.approx(direct, abs=1e-8)
            if t != 5:
                h = 1e-3
                speed = (kernel.rectangular(t + h, k, m)[1] - kernel.rectangular(t - h, k, m)[1]) / (2 * h)
                assert speed == pytest.approx(rate, abs=1e-8)
        _, all_out, remaining = kernel.rectangular(10000, k, m)
        assert remaining == pytest.approx(0)
        assert all_out == pytest.approx(75)


def test_sequential_intake_can_be_split_into_uniform_bites():
    for t in [0, 1, 5, 6, 14, 47.5, 134]:
        whole = kernel.rectangular(t, 3, 83)
        parts = [kernel.rectangular(t - start, 3, 83, 1, 15) for start in range(5)]
        for i in range(3):
            assert whole[i] == pytest.approx(sum(q[i] for q in parts), abs=1e-10)
    for args in [(0, 0, 83), (0, 3, -1), (0, 3, 83, 0), (0, 3, 83, 5, -1), (math.nan, 3, 83)]:
        with pytest.raises(ValueError):
            kernel.rectangular(*args)

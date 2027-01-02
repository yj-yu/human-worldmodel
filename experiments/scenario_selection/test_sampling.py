# SPDX-License-Identifier: MIT
"""Check direct candidate matching independently on synthetic banks."""

import numpy as np

import sampling_check as sc


def test_inputs():
    x, flags, seen = sc.grid()
    assert x.shape == (59049, 18)
    np.testing.assert_array_equal(x[1, 8:], [0] * 9 + [1])
    assert seen.sum() == 3456
    assert not seen[0] and not seen[-1]
    np.testing.assert_array_equal(np.bincount(flags[seen]), [9, 18] * 128)
    assert np.array_equal((flags & 32) != 0, x[:, 13] == 1)
    cdf = np.linspace(0.1, 1, 10)
    a, b = sc.sample(12, cdf), sc.sample(19, cdf)
    assert a.shape == b.shape == (2048, 256)
    assert not np.array_equal(a, b)
    assert np.array_equal(a, sc.sample(12, cdf))


def test_candidates():
    import integrated

    # The first two profiles have the same seven other codes. Different
    # seventh codes, an unassessed fourth candidate, exact ties to the
    # target and very uneven weights each change the result.
    d = np.array(
        [
            [-1, 1, -1, 1],
            [-1, 3, -1, 2],
            [-1, 4, -1, 2],
            [-1, 0, -1, 1],
            [-1, 1, -1, 1],
            [-1, 1, -1, 1],
        ]
    )
    bits = np.tile([0, 0, 32, 32], (6, 1))
    bits[4, 2:] += 128
    ok = np.ones_like(bits, bool)
    ok[5, 3] = False
    valid = np.array([[1, 1, 1], [1, 1, 0], [1, 0, 0]] + [[0, 0, 0]] * 3)
    np.testing.assert_array_equal(sc.events(d, bits, ok), valid)
    rng = np.random.default_rng(711313)
    count = 0
    for n in (4, 7, 19, 64, 256, 512):
        for width in (1, 8, 128):
            name = rng.integers(0, width, (96, n))
            codes = sc.ABSENT[name] + 32 * rng.integers(2, size=name.shape)
            observed = rng.random(name.shape) < 0.85
            value = rng.random(name.shape)
            for expected in (np.full(len(value), 0.5), value.mean(axis=1)):
                direct = sc.events(value - expected[:, None], codes, observed)
                old = integrated.limits(value, expected, codes, observed)
                np.testing.assert_array_equal(direct, old)
                count += len(value)
    return count


def test_report():
    import json
    from pathlib import Path

    folder = Path(__file__).resolve().parent / "report"
    observed = json.loads((folder / "sampling-check.json").read_bytes())
    theory = json.loads((folder / "counts.json").read_bytes())
    assert observed["seed"] == sc.SEED == 41729736
    assert observed["n"] == theory["n"] == 6051
    assert observed["bank_size"] == sc.DRAWS == 256
    assert observed["banks_per_recipient"] == sc.BANKS == 2048
    assert observed["banks"] == sc.BANKS * 6051
    assert observed["candidates"] == sc.BANKS * 6051 * sc.DRAWS
    assert observed["max_cdf_error"] < 1e-10
    assert (
        0 <= observed["means"]["squared_error"] <= observed["means"]["absolute_error"]
    )
    frozen = {
        "strict": (68806.4684, 243.2018),
        "quarter": (4695.0608, 67.2956),
        "close": (139.0956, 11.7371),
    }
    prev = {key: observed["banks"] for key in ("integrated", "empirical", "both")}
    for floor in sc.FLOORS:
        a = theory["distribution"][floor + ".256"]
        expected = a["expected"] * sc.BANKS
        sd = np.sqrt(a["variance"] * sc.BANKS)
        np.testing.assert_allclose([expected, sd], frozen[floor], rtol=0, atol=5.01e-5)
        current = observed["events"][floor]
        assert 0 <= current["both"] <= min(current["integrated"], current["empirical"])
        assert (
            current["integrated"] + current["empirical"] - current["both"]
            <= observed["banks"]
        )
        assert all(current[k] <= value for k, value in prev.items())
        prev = current
        # Report signed discrepancies as measured. No pass/fail screen on random counts.
        print(
            f"  {floor} observed {current['integrated']}, predicted {expected:.2f}, simulation SD {sd:.2f}, standardized {(current['integrated'] - expected) / sd:+.3f}"
        )

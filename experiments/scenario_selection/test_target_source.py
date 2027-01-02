# SPDX-License-Identifier: MIT
"""Check matched draws, exact bit order and block standard errors."""

import numpy as np

import target_source as ts


def test_pairing():
    values = np.arange(28)
    y = ts.partner(values)
    assert np.array_equal(y ^ 1, values)
    assert np.array_equal(values, ts.partner(y))
    assert np.array_equal(np.sort(y), values)
    with np.testing.assert_raises(ValueError):
        ts.partner(np.arange(5))


def test_blocks():
    rng = np.random.default_rng(1941)
    e = rng.random((112, 3, 3)) < 0.3
    table, variance = ts.tally(e)
    numeric = ts.summary(table, variance)
    for f, name in enumerate(ts.sc.FLOORS):
        r = numeric[name]
        for index in range(8):
            vec = np.array([index % 2, index // 2 % 2, index // 4])
            assert r["histogram"][index] == np.all(e[:, f, :] == vec, axis=1).sum()
        for a, b in ts.CONTRASTS:
            item = r["contrasts"][f"{ts.TARGETS[a]}-{ts.TARGETS[b]}"]
            delta = e[:, f, a].astype(int) - e[:, f, b]
            block = delta[::2] + delta[1::2]
            assert item["difference"] == int(delta.sum())
            # Variance of the total by the pairwise squared difference identity.
            v = sum((a - b) ** 2 for j, a in enumerate(block) for b in block[:j]) / (
                len(block) - 1
            )
            np.testing.assert_allclose(item["simulation_se"], np.sqrt(v), rtol=1e-12)


def test_candidates():
    rng = np.random.default_rng(94626)
    flags = rng.integers(0, 2, (128, 36)) * 32
    draws = rng.random(flags.shape)
    observed = rng.random(flags.shape) < 0.75
    hits, own = ts.indicators(draws, flags, observed, 0.5)
    assert hits.shape == (128, 3, 3)
    for i in range(128):
        for j, t in enumerate((0.5, own[i], own[i ^ 1])):

            def check(code, target=t, row=i):
                x = draws[row, observed[row] & (flags[row] == code)]
                return max(
                    [
                        min(target - a, b - target) / (b - a)
                        for a in x
                        for b in x
                        if a < target < b
                    ],
                    default=0.0,
                )

            weight = min(check(0), check(32))
            np.testing.assert_array_equal(
                hits[i, :, j], [weight > 0, weight >= 0.25, weight >= 0.45]
            )


def test_report():
    import json
    from pathlib import Path

    folder = Path(__file__).resolve().parent / "report"
    observed = json.loads((folder / "target-source.json").read_bytes())
    theory = json.loads((folder / "counts.json").read_bytes())
    assert observed["seed"] == ts.SEED == 8331247
    assert observed["per_recipient"] == ts.sc.BANKS == 2048
    assert observed["recipients"] == theory["n"] == 6051
    assert observed["size"] == ts.sc.DRAWS == 256
    banks = observed["banks"]
    assert banks == 6051 * 2048
    assert 0 <= observed["absolute_error"] ** 2 <= observed["squared_error"] <= 1
    previous = np.array([banks, banks, banks])
    for key in ts.sc.FLOORS:
        item = observed["events"][key]
        counts = np.array([item["counts"][t] for t in ts.TARGETS])
        h = np.array(item["histogram"])
        assert h.shape == (8,) and min(h) >= 0 and h.sum() == banks
        np.testing.assert_array_equal(
            counts, h @ ((np.arange(8)[:, None] & [1, 2, 4]) != 0)
        )
        assert np.all(counts <= previous)
        previous = counts
        for a, b in ts.CONTRASTS:
            row = item["contrasts"][f"{ts.TARGETS[a]}-{ts.TARGETS[b]}"]
            assert row["difference"] == counts[a] - counts[b]
            assert 0 <= row["simulation_se"] <= np.sqrt(4 * banks)
        exact = theory["distribution"][key + ".256"]
        mean = exact["expected"] * ts.sc.BANKS
        sd = np.sqrt(exact["variance"] * ts.sc.BANKS)
        print(
            f"  {key}: predicted {mean:.2f} (SD {sd:.2f}), observed {counts.tolist()}"
        )

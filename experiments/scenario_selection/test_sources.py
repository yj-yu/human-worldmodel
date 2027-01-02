# SPDX-License-Identifier: MIT
"""Source and explicit-response sensitivity checks on artificial records."""

import json
from pathlib import Path

import numpy as np

import explicit_codes as e
import note_selection as ns
import source_study as ss


def read(name):
    path = Path(__file__).parent / "report"
    return json.loads((path / f"{name}.json").read_bytes())


def test_matching():
    d = np.array([[65, 1], [66, 1], [72, 1], [40, 0], [65, 0], [63, 0], [66, 1]])
    x = np.array([[65, 1], [64, 0], [65, 1]])
    take = ss.matching(d, x, 2, 15623)
    assert take[0, 0] == 0 and take[0, 1] in (1, 6)
    assert set(take[1]) == {4, 5}
    assert np.array_equal(take[0], take[2])
    assert np.array_equal(
        take, ss.matching(np.column_stack((d, np.arange(len(d)))), x, 2, 15623)
    )
    with np.testing.assert_raises(ValueError):
        ss.matching(d, x, 4, 123)
    # An unperformed CT is distinct from negative CT. Drowsiness and
    # unconsciousness are observations. A deficit coded 2 is unassessed.
    a = np.zeros((4, 18))
    a[:, 8] = [0, 1, 2, -1]
    a[:, 9] = [0, 1, 2, -1]
    a[1, 13] = 2
    mask = ss.assessment(a)
    assert mask[:, 0].tolist() == [True, True, True, False]
    assert mask[:, 1].tolist() == [False, True, True, False]
    assert not mask[1, 5] and mask[2].all()


def test_explicit():
    # No positive code in the two low-index cases. Masking the only
    # negative above the mean prohibits the claimed reversal.
    p = np.array([[0.1, 0.9, 0.2, 0.8]])
    c = np.array([[0, 0, 1, 1]])
    h = np.ones((1, 4, ns.DIM), bool)
    assert e.check(p, c, h)[0, :, :, 0].all()
    h[0, 1, 1] = False
    a = e.check(p, c, h)[0, :, :, 0]
    assert a[:, 0].all() and not a[:, 1:].any()
    h[0, 1, 0] = False
    assert not e.check(p, c, h)[0, :, :, 0].any()
    rng = np.random.default_rng(27154)
    count = 0
    for k in (1, 2, 8, 16, 45, 128, 256):
        for _ in range(3):
            p = rng.integers(1, 17, (30, k)) / 16
            h = rng.integers(2, size=(30, k, ns.DIM)).astype(bool)
            h[:10] = True
            c = rng.integers(ns.N, size=(30, k))
            c[:5] %= 4
            e.check(p, c, h)
            count += len(p)
    return count


def paired(data):
    """Check differences computed on the same people before rounding."""
    for source in ss.SOURCES[1:]:
        diff = data[source + "_minus_age_sex"]
        for key, original in data["age_sex"].items():
            assert (
                abs(diff[key]["mean"] - data[source][key]["mean"] + original["mean"])
                < 1e-8
            )


def test_reports():
    base = read("sources")
    explicit = read("explicit")
    reversal = read("reversal")
    vector = read("vector")
    control = read("null")
    assert set(base) == set(explicit) == {"731421", "4753802"}
    for seed, t in base.items():
        rev = reversal["stroke" if seed == "731421" else "stroke_secondary"]
        w = explicit[seed]
        assert t["n"] == w["n"] == rev["n"] == 6051
        assert t["seed"] == w["seed"] == int(seed)
        assert max(w["max_residual"].values()) <= 1e-7
        u = t["estimates"]
        v = w["estimates"]
        paired(u)
        paired(v)
        for key in ("zero", "available"):
            assert u["age_sex"][key] == control[seed]["bank"][key]
        for source in ss.SOURCES:
            a, b = u[source], v[source]
            for field in ns.FIELDS:
                if source == "age_sex":
                    assert (
                        abs(
                            a[field + ".bank"]["mean"]
                            - vector[seed]["estimates"][field + ".bank"]["mean"]
                        )
                        < 1e-8
                    )
                    for label in ("strict", "close"):
                        assert (
                            round(a[field + "." + label]["mean"] * 6051)
                            == rev["counts"][field + "." + label]
                        )
                assert 0 <= b["complete"]["mean"] <= b[field + ".assessed"]["mean"] <= 1
                nested = np.array(
                    [
                        [b[f"{field}.{name}.{k}"]["mean"] for name in e.CONDITIONS]
                        for k, _ in e.FLOORS
                    ]
                )
                assert (np.diff(nested, axis=0) <= 0).all() and (
                    np.diff(nested, axis=1) <= 0
                ).all()
                assert (
                    nested[0, 0] <= a[field + ".strict"]["mean"]
                    and nested[-1, 0] <= a[field + ".close"]["mean"]
                )
                np.testing.assert_allclose(
                    nested * 6051, np.rint(nested * 6051), rtol=0, atol=1e-5
                )
            m = [b["language.vector." + str(q)]["mean"] for q in (1e-9, 1e-7, 1e-5)]
            assert 0 <= m[0] <= m[1] <= m[2] <= 1


def test_language_reports():
    d = read("source-language")
    null = read("null")
    assert set(d) == {"731421", "4753802"}
    for key, s in d.items():
        assert s["seed"] == int(key) and s["n"] == 6051
        assert 0 <= s["max_residual"] <= 1e-7
        assert s["vectors"] == null["vectors"]
        for m in ("e5", "full", "mini"):
            baseline = read("wording-" + m)[key]["statistics"]
            d0 = s["estimates"][m]
            paired(d0)
            for source in ss.SOURCES:
                v = d0[source]
                scores = s["pairs"][m][source]

                def mean(name, r=v):
                    return r[name]["mean"]

                assert (
                    0
                    <= mean("common")
                    <= mean("first") + 1e-8
                    <= mean("second") + 2e-8
                    <= 1 + 3e-8
                )
                assert abs(mean("extra") - mean("second") + mean("first")) < 1e-8
                for tag in ("original", "centered"):
                    z = scores[tag]
                    assert abs(mean(tag + ".matched") - z["matched"]["mean"]) < 1e-8
                    assert (
                        abs(
                            z["matched"]["mean"]
                            - z["shuffled"]["mean"]
                            - z["gap"]["mean"]
                        )
                        < 1e-8
                    )
                    assert (
                        -1e-8
                        <= 1 - mean(tag + ".tv") - mean(tag + ".matched")
                        <= mean("en." + tag + ".tie")
                        + mean("ko." + tag + ".tie")
                        + 1e-8
                    )
                if source == "age_sex":
                    ref = null[key][m]["pairs"]["full_forward"]
                    assert scores == ref
                    for name, b in (
                        ("common", "common.mixture.cost"),
                        ("first", "common.preserve.cost"),
                        ("second", "extended.pairs"),
                        ("original.tv", "language.full_forward.tv"),
                    ):
                        for stat in ("mean", "low", "high"):
                            assert abs(v[name][stat] - baseline[b][stat]) < 2e-8


def test_source_bounds():
    data = read("source-bounds")
    ref = read("vector")
    basic = read("sources")
    explicit = read("explicit")
    assert set(data) == set(ref)
    for seed, doc in data.items():
        assert doc["n"] == 6051 and doc["seed"] == int(seed)
        assert 0 <= max(doc["max_residual"].values()) <= 1e-7
        paired(doc["estimates"])
        for source in ss.SOURCES:
            z = doc["estimates"][source]
            original = basic[seed]["estimates"][source]
            for name in ns.FIELDS:
                a, b, delta, u, v, t = (
                    z[name + "." + k]["mean"]
                    for k in (
                        "lower",
                        "upper",
                        "width",
                        "both.1e-09",
                        "both",
                        "both.1e-05",
                    )
                )
                rate = original[name + ".bank"]["mean"]
                assert -1e-8 <= a <= rate + 1e-8 and rate - 1e-8 <= b <= 1 + 1e-8
                assert abs(b - a - delta) < 1e-8
                assert 0 <= u <= v <= t <= 1
                if name == "language":
                    assert (
                        v + 1e-8
                        >= explicit[seed]["estimates"][source]["language.vector.1e-07"][
                            "mean"
                        ]
                    )
                if source == "age_sex":
                    for tag in ("lower", "upper", "width", "both"):
                        assert (
                            z[name + "." + tag]
                            == ref[seed]["estimates"]["vector." + name + "." + tag]
                        )

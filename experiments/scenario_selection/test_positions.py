# SPDX-License-Identifier: MIT
"""Analytical checks for position averaging and paired TV contrasts."""

import numpy as np

import note_selection as ns
import position_study as pos


def test_order_invariance():
    rng = np.random.default_rng(11031)
    p = ns.distribution(rng.integers(0, ns.N, size=(14, 32)))
    a = ns.kernel(rng.normal(size=(ns.N, 9)))
    b = ns.kernel(rng.normal(size=(ns.N, 11)))
    rows = {
        f"{lang}_{s}_{j}": (a if lang == "en" else b)
        for lang in pos.LANG
        for s in pos.STYLES
        for j in pos.ORDERS
    }
    v = pos.compare_all(p, rows, batch=6)
    gap = pos.compare(ns.select(p, a)[0], ns.select(p, b)[0])
    for j, key in enumerate(("tv", "bits")):
        for tag in (
            "full.language",
            "full.language_minus_order",
            "status.mean_kernel",
            "full.mean_winners",
        ):
            np.testing.assert_allclose(v[tag + "." + key], gap[j], atol=1e-13)
        for tag in ("wording", "status.order", "full.kernel_minus_single"):
            np.testing.assert_allclose(v[tag + "." + key], 0, atol=1e-13)


def test_average_before_selecting():
    # One law only supports codes 0 and 255. On every order the two
    # forms choose opposite profiles, but averaging over orders removes
    # the discrepancy in the winner distributions. The average utilities
    # still strongly prefer opposite profiles in the two languages.
    p = ns.distribution([[0, 255]])
    forms = {}
    for lang in pos.LANG:
        for j in pos.ORDERS:
            v = np.zeros(ns.N)
            v[0], v[-1] = (1, 0) if j < 4 else (0, 0.2)
            if lang == "ko":
                v = v[::-1]
            for style in pos.STYLES:
                forms[f"{lang}_{style}_{j}"] = np.broadcast_to(v[:, None], (ns.N, ns.N))
    result = pos.compare_all(p, forms)
    for key in ("bits", "tv"):
        assert result["full.language." + key][0] == 1
        assert result["full.mean_kernel." + key][0] == 1
        assert result["status.mean_winners." + key][0] == 0
        assert abs(result["full.order." + key][0] - 16 / 28) < 1e-14


def test_reports():
    import json
    from pathlib import Path

    path = Path(__file__).parent / "report"
    for model in ("e5", "full", "mini"):
        report = json.loads((path / f"positions-{model}.json").read_bytes())
        assert report["model"] == model and report["templates"] == pos.DIGEST
        for seed in ("731421", "4753802"):
            assert report[seed]["n"] == 6051
            v = report[seed]["estimates"]

            def mean(k, doc=v):
                return doc[k]["mean"]

            for form in ("full", "status"):
                for metric in ("bits", "tv"):
                    lang = mean(form + ".language." + metric)
                    order = mean(form + ".order." + metric)
                    assert (
                        abs(
                            np.mean(
                                [mean(f"{form}.order{i}.{metric}") for i in range(8)]
                            )
                            - lang
                        )
                        < 1e-8
                    )
                    assert (
                        abs(
                            mean(form + ".language_minus_order." + metric)
                            - lang
                            + order
                        )
                        < 1e-8
                    )
                    assert mean(form + ".mean_winners." + metric) <= lang + 1e-8
                    assert (
                        abs(
                            mean(form + ".mean_kernel." + metric)
                            - mean(form + ".kernel_minus_single." + metric)
                            - lang
                        )
                        < 1e-8
                    )
                    assert (
                        abs(
                            order
                            - np.mean(
                                [mean(f"{l}_{form}.order.{metric}") for l in pos.LANG]
                            )
                        )
                        < 1e-8
                    )
                    for comparison in (
                        "order",
                        "language",
                        "mean_kernel",
                        "mean_winners",
                    ):
                        assert (
                            -1e-8
                            <= mean(form + "." + comparison + ".bits")
                            <= mean(form + "." + comparison + ".tv") + 1e-8
                            <= 1 + 2e-8
                        )

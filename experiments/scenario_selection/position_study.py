# SPDX-License-Identifier: MIT
"""Balanced position contrasts for exactly decodable descriptions.

Encoding uses only the eight-bit grid. The analytic unit is the record.
None of the averaging procedures uses held-out fields or outcomes.
"""

from __future__ import annotations

import json
from itertools import combinations
from pathlib import Path

import numpy as np

import note_selection as ns

DIGEST = "024afc5954dc0f8211cabfd517bbac193804f86d7b2311cedd091d6801f0e894"
LANG = ["en", "ko"]
STYLES = ["full", "status"]
ORDERS = range(8)


def read_vectors(folder, model):
    if model not in ("e5", "mini", "full"):
        raise ValueError("Unknown encoder")
    folder = Path(folder)
    notes = (folder / "positions-notes.json").read_bytes()
    if ns.signature(notes) != DIGEST:
        raise ValueError("Unknown notes")
    labels = [f"{l}_{s}_{t}" for l in LANG for s in STYLES for t in ORDERS]
    if list(json.loads(notes)) != labels:
        raise ValueError("Template order")
    raw = (folder / ("positions-" + model + ".f32")).read_bytes()
    z = np.frombuffer(raw, dtype="<f4").reshape(len(labels), ns.N, 384)
    if not np.allclose(np.linalg.norm(z, axis=2), 1, atol=2e-6, rtol=0):
        raise ValueError("Unnormalized vectors")
    return {key: ns.kernel(v) for key, v in zip(labels, z, strict=True)}, ns.signature(
        raw
    )


def compare(a, b):
    delta = a - b
    tv = abs(delta).sum(axis=1) / 2
    bits = abs(delta @ ns.PROFILES).mean(axis=1)
    if (bits > tv + 1e-9).any() or tv.max() > 1 + 1e-9:
        raise ArithmeticError("Invalid profile or marginal discrepancy")
    return np.stack((tv, bits))


def compare_batch(p, kernels):
    """Average paired contrasts within each bank before resampling sites."""
    chosen = {}
    rows = {}

    def add(tag, measure):
        rows[tag + ".tv"] = measure[0]
        rows[tag + ".bits"] = measure[1]

    for style in STYLES:
        all_orders = []
        pooled = []
        mixtures = []
        within = []
        for lang in LANG:
            key = f"{lang}_{style}"
            scores = [kernels[f"{key}_{i}"] for i in ORDERS]
            draws = [ns.select(p, m)[0] for m in scores]
            all_orders.append(draws)
            chosen[key] = draws
            pooled.append(ns.select(p, np.mean(scores, axis=0))[0])
            mixtures.append(np.mean(draws, axis=0))
            variation = np.mean(
                [compare(a, b) for a, b in combinations(draws, 2)], axis=0
            )
            add(key + ".order", variation)
            within.append(variation)
            rows[key + ".ties"] = np.mean(
                [(q > 0).sum(axis=1) > 1 for q in draws], axis=0
            )
        by_order = []
        for i, (a, b) in enumerate(zip(*all_orders, strict=True)):
            effect = compare(a, b)
            add(style + ".order" + str(i), effect)
            by_order.append(effect)
        lang_change = np.mean(by_order, axis=0)
        order_change = np.mean(within, axis=0)
        averaged = compare(*pooled)
        mixed = compare(*mixtures)
        if (mixed > lang_change + 1e-9).any():
            raise ArithmeticError("Mixture violates convexity")
        for label, item in (
            ("language", lang_change),
            ("order", order_change),
            ("language_minus_order", lang_change - order_change),
            ("mean_kernel", averaged),
            ("mean_winners", mixed),
            ("kernel_minus_single", averaged - lang_change),
            ("winners_minus_single", mixed - lang_change),
        ):
            add(style + "." + label, item)

    wording = []
    for lang in LANG:
        diffs = [
            compare(a, b)
            for a, b in zip(
                chosen[lang + "_full"], chosen[lang + "_status"], strict=True
            )
        ]
        item = np.mean(diffs, axis=0)
        add(lang + ".wording", item)
        wording.append(item)
    add("wording", np.mean(wording, axis=0))
    return rows


def compare_all(p, kernels, *, batch=384):
    parts = [compare_batch(p[i : i + batch], kernels) for i in range(0, len(p), batch)]
    return {key: np.concatenate([v[key] for v in parts]) for key in parts[0]}


def run(study, folder, model):
    from tools.evidence import cohort_stroke_fit as fit

    import cohort_stroke_completion as cc
    import wording_study

    kernels, digest = read_vectors(folder, model)
    report = {"model": model, "vectors": digest, "templates": DIGEST}
    for seed in (cc.SEED, 4753802):
        print("Contrasting positions", model, seed, flush=True)
        p, sites, _ = wording_study.inputs(study, seed)
        rows = compare_all(p, kernels)
        report[str(seed)] = {"n": len(p), "estimates": cc.intervals(rows, sites)}
    return fit.simplify(report, 10)

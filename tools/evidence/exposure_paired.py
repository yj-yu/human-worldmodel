"""Mass-balanced paired plasma and organ replays for the interactive clock.

A sparse positive approximation to a large conditional prior. Only simulated
moments constrain the display compression. See EXPOSURE_PAIRED.md.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import replace
from pathlib import Path

import numpy as np

from . import exposure_integration as e

m = e.m
w = m.a.w
ASSET = w.ASSET.with_name("hwm_exposure_paired_data.js")
OUT = Path(__file__).with_suffix(".json")
CLOCK = tuple(sorted({h for h in w.CLOCK if h <= 48} | {0.3, 0.6, 23.0, 34.0, 47.0}))
MODES = (m.BASE, "wide_six", "wide_noon", "wide_last", m.MAIN)
HOURS = tuple(h for h in m.CLOCK if 0 < h <= 48)
PAIRS = m.b.AGENTS
COUNT = 1024


def balanced(x, wanted):
    """Closest to equal weights with nonnegative support and matched moments.

    Drop negative weights, then solve on the remaining points. Hard errors
    on loss of balance or excessive moment error, never extrapolate mass.
    """
    n = len(x)
    if (
        x.shape != (n, len(wanted))
        or not np.all(wanted > 0)
        or not np.all(x > 0)
        or not np.isfinite(x).all()
        or not np.isfinite(wanted).all()
    ):
        raise ValueError("Expected positive moments")
    a = np.column_stack((np.ones(n), x / wanted))
    active = np.ones(n, dtype=bool)
    for _ in range(30):
        b = a[active]
        if len(b) < len(wanted) + 1:
            raise ArithmeticError("Insufficient support")
        delta = np.linalg.lstsq(b.T, 1.0 - b.mean(axis=0), rcond=1e-8)[0]
        weights = np.zeros(n)
        weights[active] = 1.0 / len(b) + delta
        if min(weights) >= 0:
            weights /= weights.sum()
            break
        active = weights > 0
    else:
        raise ArithmeticError("Cannot form positive approximation")
    error = float(abs(weights @ a - 1.0).max())
    if error > 2e-6:
        raise ArithmeticError(("Moment discrepancy", error))
    return weights, error


def compress(bank, adj, n, offset):
    if not 0 < offset < 1 or type(n) is not int or n < 64:
        raise ValueError("Positive quadrature size and phase")
    sel = np.searchsorted(np.cumsum(adj.prob), (offset + np.arange(n)) / n)
    ix = np.searchsorted(bank.clock, HOURS)
    if not np.array_equal(bank.clock[ix], HOURS):
        raise ValueError("Missing target clock")
    scale = adj.mean[sel, None]
    x = np.column_stack((bank.plasma[sel][:, ix], bank.parent[sel][:, ix])) * scale
    after = adj.prob * adj.mean
    target = np.r_[(after @ bank.plasma)[ix], (after @ bank.parent)[ix]]
    weights, error = balanced(x, target)
    return sel, weights, error


def profiles(meal, seeds):
    return [path for seed in seeds for _, path, _ in e.paths(meal, e.nodes(seed))]


def parameters(core, sel, gain, mode):
    for index, delta in zip(sel, gain, strict=True):
        cell, pos = divmod(int(index), len(core))
        key = m.a.BASE if mode == m.BASE else m.TRIPLES[cell]
        v = m.a.scale_disposition(core[pos], *key)
        yield replace(v, absorbed=min(1.0, v.absorbed * float(delta)))


def simulate(paths, weights, mg, clock):
    amounts = np.array([w.mass_path(v, 1, clock) for v in paths])
    if not (amounts.min() > -1e-9 and abs(amounts.sum(axis=2) - 1.0).max() < 1e-7):
        raise ArithmeticError("Path mass imbalance")
    total = mg * weights
    state = (total @ amounts.reshape(len(total), -1)).reshape(amounts.shape[1:])
    mass = np.array(
        [list(paths[0].ledger(row).values()) for row in np.maximum(0, state)]
    )
    f = w.flow_weights(paths)
    columns = [
        (total * flow) @ amounts[:, :, w.J[k]]
        for flow, k in zip(f, ("artery", "kidney", "kidney", "liver"), strict=True)
    ]
    columns[-1] += (total * f[-1]) @ amounts[:, :, w.J["new_liver"]]
    if (
        abs(mass.sum(axis=1) - mg).max() > 2e-7
        or np.diff(state[:, w.J["urine"]]).min() < -1e-7
    ):
        raise ArithmeticError("Mixture imbalance")
    return np.column_stack((mass, *columns))


def mixture(v, bank, core, mode, n=COUNT, offset=0.5):
    from scipy.special import log_ndtr

    if mode not in MODES:
        raise ValueError("Unsupported profile")
    prior = bank.central() if mode == m.BASE else bank
    mg = v["mg"]
    panel = m.panel(mode.split("_")[1], max(v["early"]))
    adj = m.posterior(prior, mg, panel, [v["early"][h] for h in panel], logcdf=log_ndtr)
    sel, weights, error = compress(prior, adj, n, offset)
    candidates = list(parameters(core, sel, adj.mean[sel], mode))
    return prior, adj, candidates, weights, error


def replay(v, bank, core, mode, clock, n=COUNT, offset=0.5):
    prior, adj, candidates, weights, error = mixture(v, bank, core, mode, n, offset)
    mg = v["mg"]
    trajectory = simulate(candidates, weights, mg, clock)
    # Verify physical coordinates against the original full integral using
    # the common blood volume. No future measurement is supplied here.
    ix = [clock.index(h) for h in HOURS if h <= max(clock)]
    origin = [m.CLOCK.index(clock[i]) for i in ix]
    after = adj.prob * adj.mean
    blood = mg * (after @ prior.plasma)[origin]
    pred = (
        trajectory[ix, w.NAMES.index("vein")] * 1000 / candidates[0].capacity()["vein"]
    )
    urine = mg * (after @ prior.parent)[origin]
    loss = trajectory[ix, w.NAMES.index("urine")]
    np.testing.assert_allclose(pred, blood, atol=1e-7, rtol=2e-6)
    np.testing.assert_allclose(loss, urine, atol=1e-7, rtol=2e-6)
    return trajectory, {
        "mass": abs(trajectory[:, :-4].sum(axis=1) - mg).max(),
        "plasma": abs(pred - blood).max(),
        "parent": abs(loss - urine).max(),
        "moment": error,
        "effective": 1 / (weights @ weights),
    }


def arm(bank, core, v, through, alternate=False):
    clock = tuple(h for h in CLOCK if h <= through)
    points = sorted(
        (h, x) for h, x in (v["early"] | v["later"]).items() if h <= through
    )
    if {h for h, _ in points} - set(clock):
        raise ValueError("Missing measured clock")
    group = {k: v[k] for k in ("study", "n", "mg", "meal")}
    group.update(events=1, through=through, plasma=points, models={})
    diagnostics = {}
    for mode in MODES:
        series, info = replay(v, bank, core, mode, clock)
        if alternate:
            other, _ = replay(v, bank, core, mode, clock, n=COUNT * 2, offset=0.2718)
            info["displacement"] = {
                k: float(q)
                for k, q in zip(
                    w.NAMES, np.max(abs(other - series), axis=0), strict=True
                )
            }
        rows = np.rint(series * w.SCALE).astype(np.int64)
        if rows.min() < 0:
            raise ArithmeticError("Invalid display amount")
        group["models"][mode] = {"trajectory": rows.tolist()}
        diagnostics[mode] = info
    return group, diagnostics


def build(seeds=e.SEEDS, alternate=True):
    report = {}
    pairs = {}
    data = m.inputs()
    published = json.loads(m.b.OUT.read_text())["contrasts"]
    for meal in ("fed", "fast"):
        bank = e.pool([e.net(meal, seed) for seed in seeds])
        core = profiles(meal, seeds)
        for k, agent in PAIRS.items():
            if data[k]["meal"] != meal:
                continue
            observed = published[k]
            through = observed["hours"][-1]
            pair = {
                "ref": k,
                "trial": observed["trial"],
                "area": observed["estimates"]["area"][0],
            }
            for name, ref in (("alone", k + "0"), ("together", k)):
                group, stats = arm(bank, core, data[ref], through, alternate)
                pair[name] = group
                report[ref] = stats
                print(
                    ref, through, max(v["moment"] for v in stats.values()), flush=True
                )
            pairs[agent] = pair
    return {"fields": w.NAMES, "clock": CLOCK, "scale": w.SCALE, "pairs": pairs}, report


def render(data):
    return (
        "// Group means adapted from Alejandro et al. 2026 · 10.5281/zenodo.18480677 · CC BY-SA 4.0 · tools/evidence/EXPOSURE_PAIRED.md\n"
        "(globalThis.HWMStudio ||= {}).ExposurePairedData = "
        + json.dumps(w.simplify(data, 9), separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


def store(data, report, asset=ASSET, out=OUT):
    asset.write_text(render(data))
    out.write_text(
        json.dumps(w.simplify(report, n=13), indent=2, allow_nan=False) + "\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--asset", type=Path, default=ASSET)
    args = parser.parse_args()
    store(*build(), args.asset, args.out)

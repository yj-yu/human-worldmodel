"""Sensitivity to plasma prior integration, after the FDA reading checks.

Use reference filtration and the same late draws as exposure_monitor.py.
Offline calculations, conditional on observed means. No patient inference.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import exposure_monitor_fda as f

m = f.m
r = m.p.model.w
OUT = Path(__file__).with_suffix(".json")
SEEDS = tuple(19000 + i for i in range(8))
LOG_N = 11
BOUND = 3.5


def paths(meal, z):
    """Transform four standardized coordinates as in exposure_reweight.prior."""
    z = np.asarray(z, dtype=float)
    if (
        z.ndim != 2
        or z.shape[1] != 4
        or not len(z)
        or not np.all(np.abs(z) <= BOUND)
        or meal not in ("fed", "fast")
    ):
        raise ValueError("Four bounded log coordinates per point")
    profiles = {k: v for k, v in r.LOCK["profiles"].items() if v["meal"] == meal}
    sd = r.LOCK["log_sd"]
    factors = np.exp(
        z * np.array([sd[k] for k in ("input", "arrival", "tempo", "exposure")])
    )
    weight = 1.0 / (len(profiles) * len(z))
    for k, v in profiles.items():
        p = r.Circulation(**v["pk"])
        ref = p.disposition()
        for ka, lag, speed, gain in factors:
            q = r.train.build(
                ref["auc"] * gain,
                p.ka * speed * ka,
                p.transit * speed * lag,
                p.scale / (gain * speed),
                p.slow / (gain * speed),
                p.ps / gain,
                ref["availability"],
                ref["urine"],
            )
            yield k, q, weight


def nodes(seed, log_n=LOG_N, bound=BOUND):
    from scipy.special import ndtr, ndtri
    from scipy.stats import qmc

    if not (1 <= log_n <= LOG_N and 0.0 < bound <= BOUND):
        raise ValueError("Outside integration protocol")
    u = qmc.Sobol(d=4, scramble=True, seed=seed).random_base2(log_n)
    tail = ndtr(-bound)
    return ndtri(tail + (1.0 - 2.0 * tail) * u)


def net(meal, seed, log_n=LOG_N):
    return m.expand(list(paths(meal, nodes(seed, log_n))))


METHODS = (
    m.BASE,
    "narrow_both",
    "wide_six",
    "wide_noon",
    "wide_last",
    m.MAIN,
    f.SCALE,
    "hold_both",
)
COLUMNS = ("weights", "absorbed", "plasma", "parent")


def restrictions(base, log_n):
    """Take the initial Sobol segment in every profile and discrete cell."""
    n = 2**log_n
    if log_n < 1 or log_n > LOG_N:
        raise ValueError("Bad prefix size")
    parts = []
    for name in COLUMNS:
        raw = getattr(base, name)
        tail = raw.shape[1:]
        block = raw.reshape((-1, 2**LOG_N, *tail))
        parts.append(block[:, :n].reshape((-1, *tail)))
    parts[0] = parts[0] / parts[0].sum()
    return m.Prior(*parts, base.error, base.clock)


def pool(banks):
    """Mix prior quadrature weights before the nonlinear update."""
    if not banks or any(not np.array_equal(b.clock, m.CLOCK) for b in banks):
        raise ValueError("Check replicates")
    pieces = []
    for field in COLUMNS:
        shape = getattr(banks[0], field).shape[1:]
        parts = [getattr(b, field).reshape(len(m.TRIPLES), -1, *shape) for b in banks]
        pieces.append(np.concatenate(parts, axis=1).reshape((-1, *shape)))
    pieces[0] /= len(banks)
    return m.Prior(*pieces, max(b.error for b in banks), banks[0].clock)


def cases():
    data = {k: v for k, v in m.inputs().items() if v["egfr"] == 100}
    for k in f.POINTS:
        data[k] = {**f.inputs(k), "meal": "fed"}
    return data


def evaluate(bank, meal):
    from scipy.special import log_ndtr

    narrow = bank.central()
    items = {}
    for k, v in cases().items():
        if meal != v["meal"]:
            continue
        mg, y = v["mg"], v["early"]
        out = {}
        for name in METHODS:
            if name == f.SCALE:
                init = out[m.BASE][0]
                last = max(y)
                out[name] = (init * (y[last] / init[m.CLOCK.index(last)]), None)
            elif name == "hold_both":
                out[name] = (np.full(len(m.CLOCK), y[max(y)]), None)
            else:
                prior, condition = name.split("_")
                hours = m.panel(condition, max(y))
                out[name] = m.observe(
                    bank if prior == "wide" else narrow,
                    mg,
                    hours,
                    [y[h] for h in hours],
                    logcdf=log_ndtr,
                )
        items[k] = m.reduce_group(v, out)
    return items


def summarize(rows):
    data = cases()
    main = {
        k: v
        for k, v in data.items()
        if k not in f.POINTS and (v["study"] in m.t.STUDIES or k in m.PRIMARY)
    }

    def fda(keys):
        return m.score(
            {k: data[k] for k in keys}, rows, METHODS, lambda h, y, z: h in f.OUTCOMES
        )

    trials = {k: fda((k,)) for k in f.POINTS}
    primary = fda(f.PRIMARY)
    return {
        "primary": primary,
        "transfer": fda(f.TRANSFER),
        "trials": trials,
        "verdict": f.verdict(primary, trials),
        "reference": m.score(main, rows, METHODS),
        "contrasts": m.contrasts(data, rows, methods=METHODS),
        "groups": rows,
    }


def collect(meal, banks):
    """Evaluate the pooled integral, a nested quarter and each full replicate."""
    small = pool([restrictions(bank, LOG_N - 2) for bank in banks])
    result = {"quarter": evaluate(small, meal)}
    for i, base in enumerate(banks):
        result[str(SEEDS[i])] = evaluate(base, meal)
    print(meal, "pooled", flush=True)
    result["full"] = evaluate(pool(banks), meal)
    return result


def audit(order):
    rows = {}
    for path in (m.OUT, f.OUT):
        file = (
            m.OUT.with_name("exposure_monitor_refined.json")
            if path == m.OUT and order == 5
            else path
        )
        d = json.loads(file.read_text())
        if path == f.OUT:
            d = d["central" if order == 3 else "refined"]
        for k, v in d["groups"].items():
            if k not in cases():
                continue
            rows[k] = {
                "study": v["study"],
                "fit": {
                    j: {"later": {float(h): y for h, y in v["fit"][j]["later"].items()}}
                    for j in METHODS
                },
            }
    return summarize(rows)


def discrepancies(estimate, reference):
    """Largest absolute difference on an actual late sampling clock."""
    result = {}
    for method in METHODS:
        points = []
        for k, v in estimate["groups"].items():
            y = v["fit"][method]["later"]
            ref = reference["groups"][k]["fit"][method]["later"]
            points.extend((abs(x - ref[h]), k, h, x, ref[h]) for h, x in y.items())
        worst = max(points)
        result[method] = {
            "mae": m.t.mean(p[0] for p in points),
            "max": worst[0],
            "group": worst[1],
            "hour": worst[2],
            "estimate": worst[3],
            "reference": worst[4],
        }
    return result


def analyze(by_meal, err):
    results = {k: summarize(v | by_meal["fast"][k]) for k, v in by_meal["fed"].items()}
    full = results.pop("full")
    comparison = {}
    for k, result in {**results, "grid3": audit(3), "grid5": audit(5)}.items():
        comparison[k] = {
            "difference": discrepancies(result, full),
            "primary": result["primary"],
            "reference": result["reference"],
            "verdict": result["verdict"],
            "contrasts": result["contrasts"]["factor"],
            "transfer": result["transfer"],
        }
    return {
        "seeds": SEEDS,
        "log_n": LOG_N,
        "bound": BOUND,
        "mass_error": float(f"{err:.3g}"),
        "pooled": full,
        "checks": comparison,
    }


def run():
    batches = {}
    error = 0.0
    for meal in ["fed", "fast"]:
        banks = []
        for seed in SEEDS:
            row = net(meal, seed)
            error = max(error, row.error)
            banks.append(row)
            print(meal, seed, len(row.weights), flush=True)
        batches[meal] = collect(meal, banks)
    return analyze(batches, error)


def save(result, dest):
    dest.write_text(
        json.dumps(m.a.w.simplify(result, n=12), indent=2, allow_nan=False) + "\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    dest = parser.parse_args().out
    save(run(), dest)

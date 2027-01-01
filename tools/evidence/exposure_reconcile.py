"""Can late plasma and renal partition improvements be combined?

See EXPOSURE_RECONCILE_PLAN.md. Group means, retrospective, post hoc.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from itertools import product
from pathlib import Path

import numpy as np

from . import exposure_integration as e
from . import exposure_rate as r

m = e.m
OUT = Path(__file__).with_suffix(".json")
PLAN = "51630514dcd6ebaf76565bc0de0e9b9dc4f994f1"
LEVEL = 9
MODES = (m.BASE, "wide_six", "wide_last", m.MAIN)
RULES = ("linked", "linear")
CLOCK = (0, 1, 2, 6, 12, 24, 36, 48, 72, 96)


def cases():
    archived = json.loads(r.OUT.read_text())
    if archived["protocol"] != r.PROTOCOL:
        raise ValueError("Previous study")
    data = {}
    for k, v in m.inputs().items():
        study = v["study"]
        if study not in r.s.PRIMARY or v["group"] == "normal":
            continue
        group = v["group"]
        ref = archived["folds"][study]["groups"][group]["reference"]
        if (
            ref["egfr"] != v["egfr"]
            or ref["percent"] != v["measured"]
            or v["through"] != 96
            or set(v["later"]) - set(CLOCK[6:])
        ):
            raise ValueError("Held inputs")
        data[k] = v
    if len(data) != 6 or sum(len(v["later"]) for v in data.values()) != 23:
        raise ValueError("Observation count")
    return data


def target(study, egfr):
    if study not in r.s.PRIMARY:
        raise ValueError("Unknown study")
    (other,) = set(r.s.PRIMARY) - {study}
    return r.train(other)["linear"](egfr)


@dataclass(frozen=True)
class Bank:
    prior: m.Prior
    rate: np.ndarray
    area: np.ndarray
    capped: np.ndarray

    def select(self, idx):
        p = self.prior
        weights = p.weights[idx]
        return Bank(
            m.Prior(
                weights / weights.sum(),
                p.absorbed[idx],
                p.plasma[idx],
                p.parent[idx],
                p.error,
                p.clock,
            ),
            self.rate[idx],
            self.area[idx],
            self.capped[idx],
        )


def expand(paths, egfr, renal=None):
    """Apply total, disposition cell and optional held-study rate, in that order."""
    base = [(m.p.kidney.variant(v, egfr, "power"), w) for _, v, w in paths]
    n = len(base) * len(m.TRIPLES)
    weights, absorbed, rate, area, capped = np.empty((5, n))
    plasma, parent = np.empty((2, n, len(CLOCK)))
    i = 0
    error = 0.0
    for key, pr in zip(m.TRIPLES, product(m.PROB, repeat=3), strict=True):
        mass = np.prod(pr)
        for path, w in base:
            q = m.a.scale_disposition(path, *key)
            p, clip = (q, False) if renal is None else m.p.split(q, renal)
            detail = p.disposition()
            state = m.propagate(p, CLOCK)
            error = max(error, abs(state.sum(axis=1) - 1.0).max(), -state.min())
            weights[i] = mass * w
            absorbed[i] = p.absorbed
            area[i] = detail["auc"]
            rate[i] = detail["renal_clearance"] / 0.06
            capped[i] = clip
            plasma[i] = state[:, m.p.model.VEIN] * (1000 / p.capacity()["vein"])
            parent[i] = state[:, m.p.model.URINE]
            i += 1
    if (
        not np.isclose(weights.sum(), 1.0)
        or error > 1e-7
        or not np.isfinite(plasma).all()
        or not np.isfinite(parent).all()
        or np.diff(parent, axis=1).min() < -1e-10
    ):
        raise ArithmeticError("Circulation check")
    prior = m.Prior(weights, absorbed, plasma, parent, float(error), np.array(CLOCK))
    return Bank(prior, rate, area, capped)


def net(v, rule, seed, level=LEVEL):
    if rule not in RULES:
        raise ValueError("Partition")
    rate = target(v["study"], v["egfr"]) if rule == "linear" else None
    paths = list(e.paths("fast", e.nodes(seed, level)))
    return expand(paths, v["egfr"], rate)


def pool(parts):
    if not parts or not all(np.array_equal(p.prior.clock, CLOCK) for p in parts):
        raise ValueError("Integration banks")

    def merge(key):
        raw = [getattr(v.prior, key) for v in parts]
        shape = raw[0].shape[1:]
        cells = [a.reshape(len(m.TRIPLES), -1, *shape) for a in raw]
        return np.concatenate(cells, axis=1).reshape(-1, *shape)

    weights, entered, plasma, parent = [merge(k) for k in e.COLUMNS]
    prior = m.Prior(
        weights / len(parts),
        entered,
        plasma,
        parent,
        max(p.prior.error for p in parts),
        np.array(CLOCK),
    )

    def join(key):
        cells = [getattr(v, key).reshape(len(m.TRIPLES), -1) for v in parts]
        return np.concatenate(cells, axis=1).ravel()

    return Bank(prior, join("rate"), join("area"), join("capped"))


def prefix(bank, n):
    """Select first n nodes within every profile and discrete setting."""
    count = len(bank.prior.weights)
    block = count // (len(m.TRIPLES) * 3)
    if n > block or n <= 0 or block * len(m.TRIPLES) * 3 != count:
        raise ValueError("Nested integration size")
    ix = np.arange(count).reshape(-1, block)[:, :n].reshape(-1)
    return bank.select(ix)


def predict(bank, v, mode):
    from scipy.special import log_ndtr

    if mode not in MODES:
        raise ValueError("Panel")
    if mode == m.BASE:
        n = len(bank.prior.weights) // len(m.TRIPLES)
        j = m.TRIPLES.index(m.a.BASE)
        bank = bank.select(slice(j * n, (j + 1) * n))
    panel = m.panel(mode.split("_")[1], 24)
    mg = v["mg"]
    adj = m.posterior(
        bank.prior, mg, panel, [v["early"][h] for h in panel], logcdf=log_ndtr
    )
    p = adj.prob
    adjusted = p * adj.mean
    plasma = mg * (adjusted @ bank.prior.plasma)
    urine = 100 * (adjusted @ bank.prior.parent)
    if (
        np.any(np.diff(urine) < -1e-8)
        or urine[-1] > 100
        or not np.isfinite(plasma).all()
    ):
        raise ArithmeticError("Exposure forecast")
    product = bank.rate * bank.area
    return {
        "later": {h: plasma[CLOCK.index(h)] for h in v["later"]},
        "area": mg * (adjusted @ bank.area),
        "rate": p @ bank.rate,
        "percent": urine[-1],
        "eventual": 0.006 * (adjusted @ product),
        "capped": p @ bank.capped,
        "effective": 1 / (p @ p),
    }


def legacy(v):
    """Repeat the original 3^4 grid at the center cell in either partition."""
    x = json.loads(r.OUT.read_text())["folds"][v["study"]]["groups"][v["group"]]["fit"]
    y = {}
    for rule in RULES:
        rate = target(v["study"], v["egfr"]) if rule == "linear" else None
        paths = list(e.r.prior("fast", 3))
        bank = expand(paths, v["egfr"], rate)
        z = predict(bank, v, m.BASE)
        for key in ("rate", "percent", "area", "eventual"):
            np.testing.assert_allclose(z[key], x[rule][key], rtol=1e-8)
        y[rule] = {k: z[k] for k in ("percent", "area", "rate", "eventual")}
    return y


def models(bank, v, rule):
    return {rule + "_" + mode: predict(bank, v, mode) for mode in MODES}


def collect(parts, v, rule, level=LEVEL):
    if len(parts) != len(e.SEEDS) or level not in (LEVEL, e.LOG_N):
        raise ValueError("Check scrambles")
    out = {
        "quarter": models(
            pool([prefix(part, 2 ** (level - 2)) for part in parts]), v, rule
        )
    }
    for seed, part in zip(e.SEEDS, parts, strict=True):
        out[str(seed)] = models(part, v, rule)
    out["pooled"] = models(pool(parts), v, rule)
    return out


BASE = "linked_" + m.BASE
PLASMA = "linked_" + m.MAIN
SPLIT = "linear_" + m.BASE
BOTH = "linear_" + m.MAIN
NAMES = [rule + "_" + mode for rule in RULES for mode in MODES]


def components(v, fit):
    reference = r.audit.REFERENCES[v["study"]][r.s.STRATA.index(v["group"])]
    view = {"through": 96, "mg": v["mg"], "observed": v["measured"], "models": fit}
    return {key: r.audit.compare(view, reference, key) for key in NAMES}


def scores(data, rows):
    plasma = m.score(data, {k: {"fit": rows[k]} for k in data}, NAMES)

    def summarize(pred, real):
        estimate = np.asarray(pred)
        observed = np.asarray(real)
        if not np.all(estimate > 0) or not np.all(observed > 0):
            raise ValueError("Endpoint")
        return {
            "mae": np.mean(abs(estimate - observed)),
            "bias": np.mean(estimate - observed),
            "factor": np.exp(np.mean(abs(np.log(estimate / observed)))),
        }

    # Three impaired groups per study. Group counts are equal.
    ref = [
        r.audit.REFERENCES[v["study"]][r.s.STRATA.index(v["group"])]
        for v in data.values()
    ]
    out = {}
    for key in NAMES:
        fits = [rows[k][key] for k in data]
        out[key] = {
            "plasma": plasma[key],
            "recovery": summarize(
                [q["percent"] for q in fits], [v["measured"] for v in data.values()]
            ),
            "area": summarize(
                [q["area"] for q in fits], [x[0] * r.s.c.m.NM for x in ref]
            ),
            "rate": summarize([q["rate"] for q in fits], [x[1] for x in ref]),
            "max_clipping": max(q["capped"] for q in fits),
        }
    return out


def review(rows):
    data = cases()
    by_study = {
        s: scores({k: v for k, v in data.items() if v["study"] == s}, rows)
        for s in r.s.PRIMARY
    }
    joint = scores(data, rows)
    rules = {
        study + "_" + name: bool(z[BOTH][name]["mae"] < z[BASE][name]["mae"])
        for study, z in by_study.items()
        for name in ("plasma", "recovery")
    }
    for name, reference in [("plasma", PLASMA), ("recovery", SPLIT)]:
        rules["joint_" + name] = bool(
            joint[BOTH][name]["mae"] <= joint[reference][name]["mae"] + 0.10
        )
    return {
        "joint": joint,
        "study": by_study,
        "rules": rules,
        "passed": all(rules.values()),
    }


def analyze(raw, level, err, old):
    data = cases()
    full = raw["pooled"]
    main = review(full)
    checks = {}
    for name, rows in raw.items():
        if name == "pooled":
            continue
        a = review(rows)
        changes = {}
        for k, v in data.items():

            def delta(z, v=v):
                return m.errors(v, z)["mae"]

            changes[k] = {
                "plasma": max(
                    abs(delta(full[k][key]) - delta(rows[k][key])) for key in NAMES
                ),
                "recovery": max(
                    abs(full[k][key]["percent"] - rows[k][key]["percent"])
                    for key in NAMES
                ),
            }
        checks[name] = {
            "joint": a["joint"],
            "rules": a["rules"],
            "passed": a["passed"],
            "differences": changes,
        }
    quarter = checks["quarter"]
    unstable = bool(
        quarter["passed"] != main["passed"]
        or max(y for v in quarter["differences"].values() for y in v.values()) > 0.15
    )
    return {
        "plan": PLAN,
        "level": level,
        "mass_error": float(f"{err:.3g}"),
        "previous": old,
        "profiles": full,
        "accounting": {k: components(data[k], v) for k, v in full.items()},
        "pooled": main,
        "checks": checks,
        "unstable": unstable,
    }


def run(level=LEVEL):
    raw = {}
    old = {}
    error = 0.0
    for k, v in cases().items():
        old[k] = legacy(v)
        for rule in RULES:
            parts = [net(v, rule, seed, level) for seed in e.SEEDS]
            error = max(error, max(a.prior.error for a in parts))
            for name, fit in collect(parts, v, rule, level).items():
                raw.setdefault(name, {}).setdefault(k, {}).update(fit)
            print(k, rule, level, flush=True)
    return analyze(raw, level, error, old)


def save(result, dest):
    dest.write_text(
        json.dumps(e.m.a.w.simplify(result, n=11), indent=2, allow_nan=False) + "\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    dest = parser.parse_args().out
    first = run()
    save(first, dest)
    if first["unstable"]:
        save(run(e.LOG_N), dest.with_name(dest.stem + "_refined.json"))

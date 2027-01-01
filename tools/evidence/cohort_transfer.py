"""Freeze fixed-effect, learned-center and learned-spread evaluations.

Forecasts use neither observed changes nor published response rates in
the destination studies. See EXPOSURE_COHORT_TRANSFER_PLAN.md.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

from human_worldmodel.trials import followup, generator, levels, transfer
from human_worldmodel.trials.transfer import Branch

from . import cohort_noise as noise
from . import cohort_transfer_people as people
from . import cohort_transfer_source as src
from .cohort_korea import same
from .exposure_train import simplify

FILE = Path(__file__).with_name("cohort_transfer_lock.json")
BUILD = "fab3284d969211d398ada9450840185cd9a8ab84"
INPUTS = (src.FILE, generator.FILE, followup.FILE, noise.FILE)
DATES = {"fdc": 26, "italy": 39, "early": 16, "jp10": 52, "jp25": 52}
DOSES = {k: 25 if k == "jp25" else 10 for k in DATES}
PRIMARY = {"fdc": 7.0, "italy": 6.5}
CUTS = (7.0, 6.5)
PAIRS = (("wide", "adjusted"), ("wide", "simulated"), ("adjusted", "simulated"))
RADIUS = 0.05


def history(b, mode):
    """Joint proportions for baseline use of metformin and an SGLT2i.

    The overlap isn't reported. Compare independence to both Fréchet
    endpoints. The fractions use reported percentages, not n=1719.
    """
    m = b["metformin"][1]
    s = b["sglt2"][1]
    if mode == "continued":
        m, s = 1.0, 0.0
    if mode == "all_new":
        m, s = 0.0, 0.0
    t = m * s
    if mode == "min_overlap":
        t = max(m + s - 1.0, 0.0)
    if mode == "max_overlap":
        t = min(m, s)
    return [
        (True, True, t),
        (True, False, m - t),
        (False, True, s - t),
        (False, False, 1 - m - s + t),
    ]


def branches(key, source, mode="reference"):
    """The protocol mixture is assumed independent of individual profiles."""
    b = source["arms"][key]
    if key == "fdc":
        if mode not in (
            "reference",
            "min_overlap",
            "max_overlap",
            "continued",
            "all_new",
            "lo",
            "hi",
            "no_shift",
        ):
            raise ValueError("Unknown drug history")
        col = mode if mode in ("lo", "hi") else "estimate"
        a, f = [source["calibration"][k]["vs_empa"][col] for k in ("a1c", "fpg")]
        if mode == "no_shift":
            a, f = 0.0, 0.0
        out = []
        for met, glif, share in history(b, mode):
            if share < 1e-14:
                continue
            for j, smoke in enumerate(("never", "current", "former")):
                out.append(
                    Branch(
                        share * b["smoking"][j] / b["n"],
                        "metformin",
                        smoke,
                        prior_metformin=met,
                        active=not glif,
                        shift_a1c=0.0 if met else a,
                        shift_fpg=0.0 if met else f,
                    )
                )
        return tuple(out)
    if mode != "reference":
        raise ValueError("Unexpected protocol")
    if key == "italy":
        # Approximate all SU users as also on metformin.
        m, s = b["metformin"] / b["n"], b["su"] / b["n"]
        return (
            Branch(1 - m),
            Branch(m - s, "metformin", prior_metformin=True),
            Branch(s, "metformin+su", prior_metformin=True, prior_su=True),
        )
    if key == "early":
        s = b["smoking"] / b["n"]
        return (Branch(s, smoking="current"), Branch(1 - s))
    if key not in people.JAPAN:
        raise ValueError("Unknown cohort")
    # No coefficient for liraglutide or other GLP-1 receptor agonists.
    return (Branch(1.0),)


def predictions(
    key, q, source, *, mode="reference", mg=None, week=None, reduced=False, **options
):
    fit = noise.read()["sensitivity" if reduced else "all"]["fit"]
    return transfer.project(
        q,
        branches(key, source, mode),
        DOSES[key] if mg is None else mg,
        DATES[key] if week is None else week,
        fit,
        reduced=reduced,
        **options,
    )


def signals(pred):
    y = pred.summary()
    return {"measures": y, "rates": {str(c): pred.rates(c) for c in CUTS}}


def group(q, w, y):
    w = w / w.sum()
    return {
        "effective": 1 / (w @ w),
        "start": {k: w @ q[k] for k in ("a1c", "fpg", "bmi", "egfr", "age")},
        "measures": {k: w @ x for k, x in y["measures"].items()},
        "rates": {
            cut: {k: w @ x for k, x in block.items()}
            for cut, block in y["rates"].items()
        },
    }


def summarize(q, w, pred, *, groups):
    y = signals(pred)
    out = {"all": group(q, w, y)}
    if not groups:
        return out
    out["cells"] = {}
    for part, cells in people.cells(q).items():
        rows = {}
        for label, mask in cells.items():
            share = w @ mask
            if share > 0:
                rows[label] = {"share": share, **group(q, w * mask, y)}
        out["cells"][part] = rows
    return out


def envelopes(bal, values):
    """Ranges for calibration errors on *common* distributions.

    For two candidate rates u and v and an observed target y, the sign of
    |u-y|-|v-y| is the sign of (u-v)((u+v)/2-y). Either equality can be
    studied via a separate linear contrast without seeing y first.
    """

    def bounds(z):
        lower = bal.extreme(-z, RADIUS)
        upper = bal.extreme(z, RADIUS)
        return {
            "lo": -lower.mean,
            "hi": upper.mean,
            "dual_lo": -lower.dual,
            "dual_hi": upper.dual,
            "min_effective": min(1 / (r.weights @ r.weights) for r in (lower, upper)),
        }

    result = {
        "rates": {key: bounds(values[key]) for key in ("simulated", "adjusted", "wide")}
    }
    for a, b in PAIRS:
        u, v = values[a], values[b]
        result[a + "__" + b] = {
            "difference": bounds(u - v),
            "midpoint": bounds(0.5 * (u + v)),
        }
    return result


def weighted_quantile(x, w):
    order = np.argsort(x, kind="stable")
    return x[order][np.searchsorted(np.cumsum(w[order]), [0.25, 0.5, 0.75])]


def distributions(pred, w):
    """Primary results may report medians instead of means."""
    fpg = np.concatenate([v.fpg for v in pred.parts])
    weights = np.concatenate([v.share * w for v in pred.parts])
    return {
        "fpg": weighted_quantile(fpg, weights),
        **{
            name: [pred.quantile(name, w, p) for p in (0.25, 0.5, 0.75)]
            for name in ("simulated", "adjusted", "wide")
        },
    }


def diagnostics(cut, pred, w):
    z = pred.rates(cut)
    ok = pred.support
    return {
        "in_range": {k: float(w @ (v * ok)) / (w @ ok) for k, v in z.items()},
        "outside_share": w @ (~ok),
        "outside_contribution": w @ (z["simulated"] * (~ok)),
        "unchanged_with_noise": w
        @ levels.normal((cut - pred.baseline) / transfer.NOMINAL),
        "baseline_below": w @ (pred.baseline < cut),
        "baseline_at": w @ (pred.baseline == cut),
        "rounding": {
            str(c): {k: w @ v for k, v in pred.rates(c).items()}
            for c in (cut - 0.05, cut + 0.05)
        },
    }


def arm(key, source, *, n=people.N, seed=people.SEED, include_envelopes=True):
    b = source["arms"][key]
    q, bal, balance = people.population(key, b, n=n, seed=seed)
    w = bal.weights
    forecast = predictions(key, q, source)
    main = summarize(q, w, forecast, groups=True)
    out = {
        "n": b["n"],
        "week": DATES[key],
        "mg": DOSES[key],
        "balance": balance,
        "main": main,
    }
    if key in PRIMARY:
        target = PRIMARY[key]
        out["diagnostics"] = diagnostics(target, forecast, w)
        if include_envelopes:
            out["sensitivity_to_weights"] = envelopes(bal, forecast.rates(target))
    if key == "fdc":
        out["quartiles"] = distributions(forecast, w)
        earlier = predictions(key, q, source, week=13)
        out["week13"] = {
            **summarize(q, w, earlier, groups=False),
            "quartiles": distributions(earlier, w),
        }
    variations = {}
    cases = ["measured", "variable", "reduced"]
    if key == "italy":
        cases.append("higher")
    if key == "fdc":
        cases.extend(
            [
                "continued",
                "all_new",
                "min_overlap",
                "max_overlap",
                "no_shift",
                "lo",
                "hi",
            ]
        )
    if key in people.JAPAN:
        cases.append("opposite")
    for scenario in cases:
        if scenario in ("measured", "variable", "reduced"):
            opts = {scenario: True}
        elif scenario in ("opposite", "higher"):
            opts = {"mg": 35 - DOSES[key]}
        else:
            opts = {"mode": scenario}
        pred = predictions(key, q, source, **opts)
        variations[scenario] = summarize(q, w, pred, groups=False)
    flags = {"replication": {"seed": seed + 1}, "independent": {"independent": True}}
    if key == "fdc":
        flags["uniform"] = {"uniform": True}
    for name, kwargs in flags.items():
        alt, other, diag = people.population(key, b, **{"n": n, "seed": seed, **kwargs})
        trial = predictions(key, alt, source)
        variations[name] = {
            "balance": diag,
            **summarize(alt, other.weights, trial, groups=False),
        }
    return {**out, "sensitivity": variations}


def standardized(arms):
    """Evaluate both randomized amounts over the same empirical mixture."""
    total = sum(arms[k]["n"] for k in people.JAPAN)
    values = {}
    for mg in (10, 25):
        rows = []
        for key in people.JAPAN:
            d = arms[key]
            z = d["main"] if d["mg"] == mg else d["sensitivity"]["opposite"]
            rows.append((d["n"] / total, z["all"]["measures"]))
        values[str(mg)] = {k: sum(w * x[k] for w, x in rows) for k in rows[0][1]}
    return {
        **values,
        "difference": {k: values["25"][k] - values["10"][k] for k in values["25"]},
    }


def build():
    source = src.read()
    arms = {k: arm(k, source) for k in src.KEYS}
    return simplify(
        {
            "previous": BUILD,
            "inputs": {f.name: sha256(f.read_bytes()).hexdigest() for f in INPUTS},
            "seed": people.SEED,
            "n": people.N,
            "radius": RADIUS,
            "primary": PRIMARY,
            "arms": arms,
            "standardized": standardized(arms),
        }
    )


def read():
    d = json.loads(FILE.read_bytes())
    if (
        d["inputs"] != {f.name: sha256(f.read_bytes()).hexdigest() for f in INPUTS}
        or d["previous"] != BUILD
        or d["primary"] != PRIMARY
    ):
        raise ValueError("Check frozen inputs")
    return d


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    result = build()
    if args.write:
        with FILE.open("x") as handle:
            json.dump(result, handle, indent=2, allow_nan=False)
            handle.write("\n")
    if not same(result, read()):
        raise ValueError("Predictions changed")
    for key, arm in result["arms"].items():
        v = arm["main"]["all"]
        print(key, {k: round(a, 5) for k, a in v["measures"].items()})
        print(v["rates"][str(PRIMARY.get(key, 7.0))])
    print(result["standardized"]["difference"])


if __name__ == "__main__":
    main()

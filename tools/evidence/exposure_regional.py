"""A circulation counterexample calibrated to public plasma profiles.

Use the same fasted area, oral parent recovery and meal anchors as the
original exchange model. Fit Japanese mean curves, then exchange the
location of a reversible store without changing blood or urine.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict, replace
from pathlib import Path

import numpy as np

from human_worldmodel.biology.regional import INDEX, SINK, STATES, VOLUME, Circulation

from . import exposure_model as m
from . import exposure_sources as source

OUT = Path(__file__).with_suffix(".json")
DIGEST = "9a33c3f3d53ae861e9688e50f6ea2d6a57a57d3a75ca63cfcdad450b5436a150"


def generator(p):
    q = np.zeros((len(STATES), len(STATES)))
    for i, j, k in p.flow().routes:
        q[i, j] += k
        q[i, i] -= k
    return q


def matrix(p, step):
    try:
        from scipy.linalg import expm
    except ImportError:
        return np.asarray(p.flow().transition(float(step)))
    return expm(generator(p) * step)


def trajectory(p, times, dose=1.0):
    """Regular grid in twelfths of an hour for the development study."""
    ticks = np.rint(times * 12).astype(int)
    if not np.allclose(ticks / 12, times) or ticks.min() < 0:
        raise ValueError("Expected source time grid")
    dt = matrix(p, 1.0 / 12)
    row = np.eye(len(STATES))[0] * dose
    history = []
    jumps = {}
    for n in np.diff(np.r_[0, ticks]):
        if n < 0:
            raise ValueError("Increasing time required")
        if n not in jumps:
            jumps[n] = np.linalg.matrix_power(dt, int(n))
        row = row @ jumps[n]
        history.append(row)
    return np.array(history)


def profile(p, dose=1.0, steps=60, hours=72):
    t = np.arange(hours * steps + 1) / steps
    y = np.zeros((len(t), len(STATES)))
    y[0, 0] = dose
    dt = matrix(p, 1.0 / steps)
    for i in range(1, len(t)):
        y[i] = y[i - 1] @ dt
    return t, y


def plasma(p, y, site="vein"):
    return 1000.0 * y[:, INDEX[site]] / p.capacity()[site]


def fit(data, model):
    from scipy.optimize import least_squares

    x = data["series"] * m.NM * model.anchor / source.DOSE[:, None]
    count = np.isfinite(x).sum(axis=1)

    def unpack(z):
        ka, transit, scale, slow, ps = np.exp(z)
        return Circulation.from_apparent(
            availability=0.75,
            clearance=model.fast.clearance,
            parent=model.urine_oral,
            ka=float(ka),
            transit=float(transit),
            scale=float(scale),
            slow=float(slow),
            ps=float(ps),
        )

    def err(z):
        p = unpack(z)
        pred = plasma(p, trajectory(p, source.TIME))
        e = np.log(pred / x) / np.sqrt(count[:, None] * len(count))
        return e[np.isfinite(e)]

    fits = []
    for start in (
        [1.7, 7.0, 0.75, 24.0, 2.0],
        [0.5, 10.0, 0.42, 12.0, 6.0],
        [2.8, 4.0, 0.74, 30.0, 3.0],
        [0.2, 8.0, 0.12, 29.0, 3.0],
    ):
        obj = least_squares(
            err,
            np.log(start),
            bounds=np.log(
                [[0.05, 1.0, 0.06, 0.3, 0.03], [12.0, 60.0, 2.0, 180.0, 60.0]]
            ),
            diff_step=1e-5,
            max_nfev=500,
            ftol=1.0e-10,
        )
        if not obj.success:
            raise ArithmeticError(obj.message)
        fits.append(obj)
    p = unpack(min(fits, key=lambda o: o.cost).x)
    pred = plasma(p, trajectory(p, source.TIME))
    return p, {
        "points": int(count.sum()),
        "log_rmse": [float(np.sqrt(o.cost * 2)) for o in fits],
        "by_dose": (np.nanmean(abs(pred - x), axis=1) / np.nanmax(x, axis=1)).tolist(),
    }


def fed(p, model):
    from scipy.optimize import brentq

    def peak(x):
        return float(plasma(x, profile(x, hours=6)[1]).max())

    goal = peak(p) * model.extent * model.fed.peak()[1] / model.fast.peak()[1]
    trial = replace(p, absorbed=p.absorbed * model.extent)
    ka = brentq(lambda k: peak(replace(trial, ka=k)) - goal, 0.01, p.ka)
    return replace(trial, ka=ka)


def integrals(p):
    """Integrated occupancies in mg h per mg from a linear solve."""
    n = len(STATES) - len(SINK)
    a = np.linalg.solve(-generator(p)[:n, :n].T, np.eye(n)[0])
    mass = p.ledger([*map(float, a), *([0.0] * len(SINK))])
    return {
        "auc": 1000.0 * mass["vein"] / (VOLUME["vein"] * p.ratio),
        "means": {k: 1000.0 * mass[k] / v for k, v in VOLUME.items()},
        "occupancy": {k: mass[k] for k in VOLUME},
    }


def trace(p, dose=10.0):
    t, y = profile(p, dose, hours=72)
    cp = plasma(p, y)
    peak = int(cp.argmax())
    return {
        "peak": float(cp[peak]),
        "tmax": float(t[peak]),
        "balance": p.disposition(),
        "integrals_per_mg": integrals(p),
        "largest_mass_error": float(abs(y.sum(axis=1) - dose).max()),
        "time": {
            str(h): p.sample(y[round(h * 60)].tolist())
            for h in (0.25, 1, 2, 4, 8, 12, 24, 48, 72)
        },
    }


def contrast(p, dose=10.0):
    a = replace(p, site="muscle")
    b = replace(p, site="fat")
    t, x = profile(a, dose)
    _, y = profile(b, dose)
    diff = abs(plasma(a, x) - plasma(b, y))
    delta = abs(x[:, INDEX["segment"]] + x[:, INDEX["store"]] - y[:, INDEX["segment"]])
    imax = int(delta.argmax())
    return {
        "work": p.work,
        "peak_vein_gap": float(diff.max()),
        "at": float(t[diff.argmax()]),
        "peak_urine_gap_mg": float(
            abs(x[:, INDEX["urine"]] - y[:, INDEX["urine"]]).max()
        ),
        "peak_muscle_gap_mg": float(delta[imax]),
        "gap_hour": float(t[imax]),
        "muscle_mg": [
            u.ledger(v[imax].tolist())["muscle"] for u, v in ((a, x), (b, y))
        ],
        "fat_mg": [u.ledger(v[imax].tolist())["fat"] for u, v in ((a, x), (b, y))],
    }


def evaluate(p):
    return {
        "traces": {site: trace(replace(p, site=site)) for site in ("muscle", "fat")},
        "interventions": [contrast(replace(p, work=w)) for w in [1.0, 0.5, 2.0, 4.0]],
        "partition": [
            {
                "liver_k": u,
                "kidney_k": v,
                **{k: r[k] for k in ("peak", "tmax", "integrals_per_mg")},
            }
            for u, v in ((0.5, 1.0), (2.0, 1.0), (1.0, 0.5), (1.0, 2.0))
            for r in [trace(replace(p, liver_k=u, kidney_k=v))]
        ],
    }


def radiolabel(p):
    """Conditional read-across of Chen et al. (2015) PMID 25547626.

    Different dose and formulation. Urinary parent is one comparator.
    The total isotope is a separate balance. Absolute F is not measured.
    """
    ref = p.disposition()
    k = 1000.0 / ref["auc"]
    z = k / p.delivery[1]

    def threshold(fa):
        # Solve fa = F / (1 - CLapp*(F-parent)/(B*Qh)).
        return fa * (1.0 + z * ref["urine"]) / (1.0 + fa * z)

    u, f = 0.544, 0.411
    parent_u, parent_f = 0.237, 0.341
    missing = 1.0 - u - f
    return {
        "n": 8,
        "dose_mg": 50,
        "unrecovered": missing,
        "urine_total": u,
        "fecal_total": f,
        "urine_parent": parent_u,
        "fecal_parent": parent_f,
        "modeled_urine_parent_error_pp": 100.0 * (ref["urine"] - parent_u),
        "other_required_as_fecal_parent": max(0.0, parent_f - ref["excluded"]),
        "min_F_if_all_excluded_recovered_as_parent": threshold(1.0 - parent_f),
        "min_F_if_intact_with_missing": threshold(1.0 - parent_f - missing),
        "min_F_if_excluded_in_feces_or_missing": threshold(u),
    }


def replay(p, trial):
    """Retrospective reference arms, with earlier doses by superposition."""
    t = np.asarray(trial["time"])
    daily = matrix(p, 24.0)
    u = np.eye(len(STATES))[0] * trial["mg"]
    y = u.copy()
    for _ in range(trial["events"] - 1):
        y = y @ daily + u
    samples = []
    for dt in np.diff(np.r_[0.0, t]):
        y = y @ matrix(p, float(dt))
        samples.append(y)
    predictions = plasma(p, np.asarray(samples))
    observed = np.array(trial["observed"])
    diff = predictions - observed
    future = (t > 2.0) & (t <= 24.0)
    return {
        "predicted": predictions.tolist(),
        "errors": diff.tolist(),
        "mae_future": float(abs(diff[future]).mean()),
        "normalized_future": float(abs(diff[future]).mean() / observed.max()),
        "bias_future": float(diff[future].mean()),
        "n_future": int(future.sum()),
    }


REFERENCES = ("8089085", "13171293", "10432875")


def benchmarks(p, meal):
    rows = json.loads(OUT.with_name("exposure_forward.json").read_text())["trials"]
    return {
        key: replay(meal if rows[key]["meal"] == "fed" else p, rows[key])
        for key in REFERENCES
    }


def run(pdf):
    model = m.load()[1]["exchange"]
    p, scores = fit(source.japan(pdf), model)
    meal = fed(p, model)
    return {
        "source": source.JAPAN_SHA,
        "s2": DIGEST,
        "dose": 10.0,
        "anchor": model.anchor,
        "fit": scores,
        "fast": asdict(p),
        "fed": asdict(meal),
        "results": evaluate(p),
        "fed_trace": trace(meal),
        "radiolabel": radiolabel(p),
        "replay": benchmarks(p, meal),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    report = run(args.pdf)

    def rounded(o):
        if isinstance(o, float):
            return float(f"{o:.10g}")
        if isinstance(o, list):
            return [rounded(z) for z in o]
        if isinstance(o, dict):
            return {k: rounded(v) for k, v in o.items()}
        return o

    args.out.write_text(json.dumps(rounded(report), indent=2, allow_nan=False) + "\n")
    print(report["fit"])
    print(report["fast"])
    for r in report["results"]["interventions"]:
        print(r)


if __name__ == "__main__":
    main()

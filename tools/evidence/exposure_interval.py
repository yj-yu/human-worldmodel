"""Freeze interval predictions before loading additional urinary outcomes.

Only the first 24 h urinary percentage and plasma AUC fields are read
here. The registry already contains all public outcomes. This separates
the readers in a retrospective analysis, without implying full blinding.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from . import exposure_urinary_trial as u
from . import exposure_urinary_trial_score as past
from .exposure_train import simplify

PLAN = "23857c7f4c5055008a9e283e4c596f61cb93bb56"
OUT = Path(__file__).with_name("exposure_interval_fit.json")
KNOWN = "797c772075107a48188c66ce3f302a01aeddfe3aff2d748b0a1d3559c7d5ccba"
# The preceding registered 24 h comparisons include no new test targets.
STUDIES = dict(
    zip(
        u.FILES,
        [("10", "25", "100"), ("1", "5", "10", "25"), ("2.5", "10", "25", "100")],
        strict=True,
    )
)
FOUR, JAPAN, TWO = tuple(STUDIES)
OLD = ("10", "25")
WHOLE = {
    FOUR: u.AUC[FOUR][0],
    JAPAN: (12, "AUC0-∞", ""),
    TWO: (5, u.AUC[TWO][0][1], "AUC0-∞ after first dose"),
}
I = u.I
P = u.P
H = u.h
SINKS = [I[x] for x in ("urine", "urineEG", "feces")]
LIVE = [i for i in range(len(I)) if i not in SINKS]
PHASES = ("first", "steady")
GRID = H.STORAGE
FIELDS = (
    "single_area",
    "copy",
    "nominal",
    "original",
    "S",
    "H",
    "history",
    "history_ratio",
    "other_mean",
    "within",
    "within_mean",
    "conditional",
    "conditional_S",
)
WINDOWS = ("first12", "first24", "steady12", "steady24")


def known():
    raw = past.OUT.read_bytes()
    if hashlib.sha256(raw).hexdigest() != KNOWN:
        raise ValueError("Known 10/25 mg results changed")
    obj = json.loads(raw)
    if set(obj["observed"]) != set(STUDIES) or any(
        set(t) != set(OLD) for t in obj["observed"].values()
    ):
        raise ValueError(
            "Only the previously published dose groups may define controls"
        )
    return obj["observed"]


def field(rows, k, descriptor, unit, kind="GEOMETRIC_MEAN"):
    ix, title, cls = descriptor
    row = rows[ix]
    if (
        row["title"] != title
        or row["unitOfMeasure"] != unit
        or row["paramType"] != kind
    ):
        raise ValueError("Trial measurement")
    groups = {g["title"]: g["id"] for g in row["groups"]}
    if len(groups) != len(row["groups"]) or len(groups) != len(set(groups.values())):
        raise ValueError("Duplicate study group")
    selected = [c for c in row["classes"] if c.get("title", "") == cls]
    if len(selected) != 1 or len(selected[0]["categories"]) != 1:
        raise ValueError("Measurement class")
    entries = selected[0]["categories"][0]["measurements"]
    result = {}
    for mg in STUDIES[k]:
        group = groups[u.LABEL[k].format(mg)]
        matches = [o for o in entries if o["groupId"] == group]
        if len(matches) != 1:
            raise ValueError("Missing or duplicate value")
        v = float(matches[0]["value"])
        if not np.isfinite(v) or v <= 0:
            raise ValueError("Nonpositive outcome")
        result[mg] = v
    return result


def inputs(folder):
    cases = {}
    for k, amounts in STUDIES.items():
        rows = u.record(folder, k)
        raw = {
            "whole": field(rows, k, WHOLE[k], "nmol*h/L"),
            "steady_auc": field(rows, k, u.AUC[k][1], "nmol*h/L"),
            "first": field(rows, k, past.URINE[k][0], past.UNIT[k]),
        }
        if k != FOUR:
            raw["interval"] = field(rows, k, u.AUC[k][0], "nmol*h/L")
        cases[k] = {m: {name: o[m] for name, o in raw.items()} for m in amounts}
    return cases


def validate(cases, previous):
    if set(cases) != set(STUDIES):
        raise ValueError("Missing registration")
    for k, arms in cases.items():
        if set(arms) != set(STUDIES[k]):
            raise ValueError("Unexpected amount")
        columns = {"whole", "first", "steady_auc"} | (
            {"interval"} if k != FOUR else set()
        )
        for m, r in arms.items():
            if set(r) != columns:
                raise ValueError("Unauthorized input field")
            if (
                not all(np.isfinite(x) and x > 0 for x in r.values())
                or r["first"] > 100
                or r.get("interval", 0) > r["whole"]
            ):
                raise ValueError("Invalid first event")
            if m in OLD and r["first"] != previous[k][m]["first"]:
                raise ValueError("Mismatch with prior comparisons")


def template(bank, c=1.0):
    return H.d.rates(bank, H.f.NEUTRAL, np.array([1.0, 1.0, 1.0, c]))


def start(op):
    """Initial states at a new event. No exits generated before time zero."""
    e = np.eye(len(I))[I["input"]]
    cycle = H.o.STEP(op, 24.0)
    embedded = cycle.copy()
    embedded[:, SINKS] = 0
    block = embedded[np.ix_(LIVE, LIVE)]
    if np.max(np.abs(np.linalg.eigvals(block))) >= 1:
        raise ArithmeticError("No finite periodic solution")
    v = np.zeros_like(e)
    v[LIVE] = np.linalg.solve(np.eye(len(LIVE)) - block.T, e[LIVE])
    if v.min() < -1e-9:
        raise ArithmeticError("Nonpositive steady state")
    np.testing.assert_allclose(v @ embedded + e, v, atol=1.0e-10, rtol=1.0e-9)
    return np.stack((e, v))


def area(op, volume):
    """Two first-event plasma AUCs for the capacity search."""
    block = op[np.ix_(P, P)]
    occ = np.linalg.solve(-block, np.eye(len(P))[:, P.index(I["vein"])])
    it = I["input"]
    w = occ[P.index(it)]
    tail = H.o.STEP(op, 24.0)[it, P] @ occ
    return np.array([w - tail, w]) * 1000 / volume


def window(op, volume, verify=False):
    """All masses in mg equivalents per mg. Recovery in % of one event."""
    initial = start(op)
    step = H.o.STEP(op, 12.0)
    a = initial @ step
    b = a @ step
    total = initial.sum(axis=1)
    for z in (a, b):
        if np.min(z) < -1.0e-10:
            raise ArithmeticError("Negative mass")
        np.testing.assert_allclose(z.sum(axis=1), total, rtol=1e-10)
    np.testing.assert_allclose(
        b[1, LIVE] + initial[0, LIVE], initial[1, LIVE], atol=2e-10
    )
    percent = np.array([z[i, I["urine"]] * 100 for i in range(2) for z in (a, b)])
    # Integrate half by half. Solving the transient system avoids inverting sinks.
    block = op[np.ix_(P, P)]
    col = np.linalg.solve(-block, np.eye(len(P))[:, P.index(I["vein"])])
    early = (initial - a)[:, P] @ col
    late = (a - b)[:, P] @ col
    exposure = (early + late) * 1000 / volume
    np.testing.assert_allclose(exposure, area(op, volume), rtol=2.0e-9)
    np.testing.assert_allclose(early + late, (initial - b)[:, P] @ col, rtol=1.0e-9)
    if verify:
        from scipy.linalg import expm

        aug = np.zeros((len(op) + 1, len(op) + 1))
        aug[:-1, :-1] = op
        aug[I["vein"], -1] = 1000 / volume
        delta = expm(aug * 12.0)
        np.testing.assert_allclose(delta[:-1, :-1], step, atol=2e-9, rtol=1e-7)
        for group, value in ((initial, early), (a, late)):
            np.testing.assert_allclose(
                group @ delta[:-1, -1], value * 1000 / volume, rtol=1.0e-7
            )
        active = expm(op[np.ix_(LIVE, LIVE)] * 24.0)
        expected = initial[0, LIVE].copy()
        for _ in range(256):
            expected = initial[0, LIVE] + expected @ active
        np.testing.assert_allclose(initial[1, LIVE], expected, rtol=2.0e-7, atol=1.0e-9)
        # Cumulative recovery at infinite time from one event.
        np.testing.assert_allclose(
            H.o.STEP(op, 24.0 * 256)[I["input"], I["urine"]] * 100,
            percent[-1],
            rtol=1.0e-8,
            atol=1.0e-7,
        )
    return {
        "mass": total,
        "auc": exposure,
        "early_auc": early * 1000 / volume,
        "percent": percent,
    }


def shape(bank, volume, case, grid_values=None):
    """Bounded fit to single-event area ratio only. Never match an outcome."""
    if "interval" not in case:
        return {"mode": "unavailable", "capacity": 1.0, "roots": 0, "gap": None}
    target = case["interval"] / case["whole"]

    def ratio(g):
        a, b = area(template(bank, np.exp(g)), volume)
        return a / b

    values = (
        grid_values if grid_values is not None else np.array([ratio(g) for g in GRID])
    )
    diff = values - target
    roots = list(GRID[np.abs(diff) < 1.0e-11])
    for i in np.flatnonzero(diff[:-1] * diff[1:] < 0):
        lo, hi = GRID[i : i + 2]
        for _ in range(38):
            mid = (lo + hi) / 2
            if (ratio(mid) - target) * diff[i] > 0:
                lo = mid
            else:
                hi = mid
        if not any(abs(mid - r) < 1.0e-8 for r in roots):
            roots.append(mid)
    chosen = min(roots, key=abs) if roots else GRID[np.argmin(np.abs(diff))]
    return {
        "mode": "matched" if roots else "nearest",
        "capacity": np.exp(chosen),
        "roots": len(roots),
        "gap": ratio(chosen) - target,
        "target": target,
    }


def scale(op, volume, mg, case, verify=False):
    """Calculate the entry and renal split and check the actual propagated path."""
    m = float(mg)
    base = window(op, volume)
    p0 = H.partition(op)
    entry0 = op[I["lumen"], I["gut"]] / -op[I["lumen"], I["lumen"]]
    basis = 0 if "interval" in case else 1
    scale = case.get("interval", case["whole"]) * u.NM / (m * base["auc"][basis])
    entry = entry0 * scale
    normal = base["percent"] * scale
    p = p0 * case["first"] / normal[1]
    corrected = normal * (p / p0)
    feasible = bool(0 < entry < 1 and 0 <= p <= 1)
    result = {
        "entry": entry,
        "partition": p,
        "realizable": feasible,
        "original": normal,
        "corrected": corrected,
        "area": base["auc"] * scale * m / u.NM,
        "nominal": base["percent"],
        "accumulation": corrected[-1] / corrected[1],
    }
    if feasible:
        entered = u.enter(op, entry)
        real = window(H.split(entered, p), volume, verify)
        result["mass"] = real["mass"]
        np.testing.assert_allclose(real["percent"], corrected, rtol=1.0e-9)
        np.testing.assert_allclose(real["auc"], base["auc"] * scale, rtol=1.0e-9)
        np.testing.assert_allclose(real["percent"][1], case["first"], rtol=1.0e-9)
        if verify:
            np.testing.assert_allclose(
                window(entered, volume, True)["percent"], normal, rtol=1.0e-9
            )
    return result


def controls(k, mg, first, previous):
    within = np.array(
        [[r[d] for d in PHASES] for m, r in previous[k].items() if m != mg]
    )
    away = np.array(
        [
            [r[d] for d in PHASES]
            for j in STUDIES
            if k != j
            for r in previous[j].values()
        ]
    )
    return {
        "history": first + np.mean(away[:, 1] - away[:, 0]),
        "history_ratio": first * np.exp(np.mean(np.log(away[:, 1] / away[:, 0]))),
        "other_mean": away[:, 1].mean(),
        "within": first + np.mean(within[:, 1] - within[:, 0]),
        "within_mean": within[:, 1].mean(),
    }


def predict(cases, verify=False):
    previous = known()
    validate(cases, previous)
    bank = H.d.pinned()
    volume = bank["systems"][H.f.NEUTRAL]["volumes"]["vein"]
    base = template(bank)
    areas = np.array([area(template(bank, np.exp(g)), volume) for g in GRID])
    grid = areas[:, 0] / areas[:, 1]
    forecasts = {}
    for k, arms in cases.items():
        forecasts[k] = {}
        for mg, case in arms.items():
            first = case["first"]
            capacity = shape(bank, volume, case, grid)
            fixed = scale(base, volume, mg, case, verify)
            fitted = scale(
                template(bank, capacity["capacity"]), volume, mg, case, verify
            )
            # Repeated plasma observations are used only by the two conditional comparators.
            steady_gain = case["steady_auc"] / fixed["area"][1]
            original = fixed["original"][-1]
            anchored = fixed["corrected"][-1]
            from_area = (
                first * case["whole"] / case["interval"]
                if "interval" in case
                else anchored
            )
            forecasts[k][mg] = {
                "known": mg in OLD,
                "shape": capacity,
                "fixed": fixed,
                "fitted": fitted,
                "conditional_entry": fixed["entry"] * steady_gain,
                "conditional_feasible": bool(
                    0 < fixed["entry"] * steady_gain < 1 and fixed["realizable"]
                ),
                "predicted": dict(
                    single_area=from_area,
                    copy=first,
                    nominal=fixed["nominal"][-1],
                    original=original,
                    S=anchored,
                    H=fitted["corrected"][-1],
                    **controls(k, mg, first, previous),
                    conditional=original * steady_gain,
                    conditional_S=anchored * steady_gain,
                ),
            }
    return simplify(
        {
            "plan": PLAN,
            "known_digest": KNOWN,
            "model": past.locked()["source"],
            "sources": u.FILES,
            "conversion": u.NM,
            "fields": FIELDS,
            "windows": WINDOWS,
            "inputs": cases,
            "forecasts": forecasts,
        }
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    cli.add_argument("--verify", action="store_true")
    cli.add_argument("--sources", type=Path)
    args = cli.parse_args()
    if args.write and args.sources is None:
        cli.error("Supply original records for writing")
    data = (
        inputs(args.sources) if args.sources else json.loads(OUT.read_bytes())["inputs"]
    )
    obj = predict(data, args.verify)
    if args.write:
        OUT.write_text(
            json.dumps(obj, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
        )
    if obj != json.loads(OUT.read_bytes()):
        raise ValueError("Archived interval forecasts differ")
    print(OUT.name, hashlib.sha256(OUT.read_bytes()).hexdigest())
    for k, arms in obj["forecasts"].items():
        for m, a in arms.items():
            print(
                k,
                m,
                a["known"],
                a["shape"]["mode"],
                *(
                    round(a["predicted"][v], 3)
                    for v in ("S", "H", "original", "history")
                ),
            )


if __name__ == "__main__":
    main()

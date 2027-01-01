"""Score locked forecasts of OGTT levels and paired changes in three studies."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from statistics import mean

from . import exposure_return as fit
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
LOCK = "08a2f68e0ee98a1715618c5de02d6230e201184c"
SHA = "4371d1f148f02dc1f61fcc155e76512f966731bdd835814081048323deb66007"
LATER = {
    "imeg0": [85.969, 90.983, 102.748],
    "imeg12": [91.273, 96.239, 108.34],
    "imeg24": [93.442, 97.637, 109.111],
    "met0": [84.715, 90.115, 100.723],
    "met12": [92.815, 96.239, 108.629],
    "met24": [92.381, 97.299, 108.533],
    "control": [236.5, 282.0, 344.0],
    "glic": [263.0, 316.0, 371.5],
    "cd0": [325.0, 388.5, 499.5],
    "cd6": [409.0, 469.0, 571.5],
    "crhp0": [312.5, 374.0, 488.0],
    "crhp6": [403.0, 472.0, 571.0],
}
# Each successive pair is subtracted (+,-). The second pair in
# each difference-in-differences is in reverse order.
CHANGES = {
    "imeg": ("imeg24", "imeg0"),
    "met": ("met24", "met0"),
    "glic_control": ("glic", "control"),
    "cd": ("cd6", "cd0"),
    "crhp": ("crhp6", "crhp0"),
}
PARALLEL = {
    "imeg_met": ("imeg24", "imeg0", "met0", "met24"),
    "crhp_cd": ("crhp6", "crhp0", "cd0", "cd6"),
}
GROUPS = {"level": {k: (k,) for k in LATER}, "change": CHANGES, "parallel": PARALLEL}
KEY = fit.KEY
REF = ("gamma", "equal", "straight")
TIMES = fit.f.TIMES
MINUTES = TIMES[5:]


def archive():
    if hashlib.sha256(fit.OUT.read_bytes()).hexdigest() != SHA:
        raise ValueError("Use the archived forecasts")
    bank = json.loads(fit.OUT.read_text())
    if (
        bank["plan"] != fit.PLAN
        or bank["times"] != list(TIMES)
        or set(bank["fits"]) != set(LATER)
    ):
        raise ValueError("Check schedule and marker keys")
    for study, groups in fit.Y.items():
        for k, y in groups.items():
            row = bank["fits"][k]
            if row["study"] != study or row["centers"] != y or len(row["early"]) != 5:
                raise ValueError("Check time mask")
    return bank


def combine(rows):
    """Add/subtract group levels in order."""
    return [
        sum((-1) ** i * x for i, x in enumerate(z)) for z in zip(*rows, strict=True)
    ]


def residuals(pred, actual):
    return [x - y for x, y in zip(pred, actual, strict=True)]


def make_cases(groups, fits, y):
    rows = {}
    for name, arms in groups.items():
        studies = {fits[k]["study"] for k in arms}
        if len(studies) != 1 or len(set(arms)) != len(arms):
            raise ValueError("Expected unique arms in one publication")
        study = studies.pop()
        target = combine([y[k][5:] for k in arms])
        margin = len(arms) * fit.SOURCES[study]["margin"]
        predictions = {
            m: combine([fits[k]["late"][m] for k in arms])
            for m in fits[arms[0]]["late"]
        }
        err = {m: residuals(v, target) for m, v in predictions.items()}
        bounds = {
            m: fit.ext.dev.v.bounds(
                predictions[KEY], predictions[m], target, margin, shared=False
            )
            for m in REF
        }
        rows[name] = {
            "arms": arms,
            "study": study,
            "margin": margin,
            "target": target,
            "errors": err,
            "mae": {m: mean(map(abs, r)) for m, r in err.items()},
            "late_bounds": bounds,
        }
    return rows


def partition(rows):
    return {
        s: [k for k, z in rows.items() if z["study"] == s]
        for s in dict.fromkeys(z["study"] for z in rows.values())
    }


def summarize(rows):
    """Give each time, each curve within study and each publication equal weight."""
    by = partition(rows)

    def stats(ids, m):
        err = [rows[k]["errors"][m] for k in ids]
        return {
            "bias": [mean(v) for v in zip(*err, strict=True)],
            "abs": [mean(map(abs, v)) for v in zip(*err, strict=True)],
        }

    def report(r):
        return {"mae": mean(r["abs"]), "bias": mean(r["bias"]), "by_minute": r}

    results = {}
    for m in next(iter(rows.values()))["errors"]:
        per = {s: stats(ids, m) for s, ids in by.items()}
        pooled = {
            a: [mean(v) for v in zip(*(z[a] for z in per.values()), strict=True)]
            for a in ("bias", "abs")
        }
        results[m] = {
            "pooled": report(pooled),
            "studies": {s: report(z) for s, z in per.items()},
        }
    return results


def paired(rows):
    by = partition(rows)

    def pool(fn):
        return mean(mean(fn(rows[k]) for k in keys) for keys in by.values())

    paired = {}
    for m in REF:
        gap = pool(lambda z, m=m: z["mae"][KEY] - z["mae"][m])
        bounds = [pool(lambda z, j=j, m=m: z["late_bounds"][m][j]) for j in (0, 1)]
        if not bounds[0] - 1e-9 <= gap <= bounds[1] + 1e-9:
            raise ArithmeticError("Point outside reading sensitivity")
        paired[m] = {"gap": gap, "bounds": bounds}
    return paired


def passes(report, kind):
    if kind == "parallel":
        return None
    needed = REF if kind == "level" else REF[1:]
    pooled = all(
        report[KEY]["pooled"]["mae"] < report[m]["pooled"]["mae"] for m in needed
    )
    if kind == "change":
        return pooled
    return (
        pooled
        and sum(
            u["mae"] < report["equal"]["studies"][s]["mae"]
            for s, u in report[KEY]["studies"].items()
        )
        >= 2
    )


def early_test(rows, fits):
    """One marker at a time. The groups within each question are disjoint."""
    by = partition(rows)
    base = paired(rows)
    arm_map = {k: name for name, row in rows.items() for k in row["arms"]}
    if len(arm_map) != sum(len(row["arms"]) for row in rows.values()):
        raise ValueError("Overlapping contrasts")

    def penalty_change(m, arm, shifted, item):
        pred = combine(
            [
                shifted["late"][m] if a == arm else fits[a]["late"][m]
                for a in item["arms"]
            ]
        )
        return mean(map(abs, residuals(pred, item["target"]))) - item["mae"][m]

    changes = []
    for k, trial in fits.items():
        for shifted in trial["shifted"]:
            gaps = {m: b["gap"] for m, b in base.items()}
            if k in arm_map:
                item = rows[arm_map[k]]
                w = 1 / (len(by) * len(by[item["study"]]))
                model = penalty_change(KEY, k, shifted, item)
                for m in REF:
                    gaps[m] += w * (model - penalty_change(m, k, shifted, item))
            changes.append(
                {
                    "group": k,
                    "minute": shifted["minute"],
                    "offset": shifted["offset"],
                    "gaps": gaps,
                }
            )
    return {
        "ranges": {
            m: [fn(c["gaps"][m] for c in changes) for fn in (min, max)] for m in REF
        },
        "flips": {
            m: sum((z["gap"] < 0) != (c["gaps"][m] < 0) for c in changes)
            for m, z in base.items()
        },
        "variants": changes,
    }


def signs(rows):
    """Descriptive contrast directions, also checking ambiguous small differences."""
    result = {}
    for m in next(iter(rows.values()))["errors"]:
        missing = []
        clear = []
        for name, z in rows.items():
            for t, v, e in zip(MINUTES, z["target"], z["errors"][m], strict=True):
                flag = (v + e) * v <= 0
                if flag:
                    missing.append([name, t])
                if abs(v) > z["margin"]:
                    clear.append(flag)
        result[m] = {
            "opposite_or_zero": missing,
            "clear_total": len(clear),
            "clear_missed": sum(clear),
        }
    return result


def check_areas(y):
    """Separate QC. Extra 10 and 20 minute Japanese symbols never enter models."""
    extra = {
        "imeg0": [102.989, 98.119],
        "imeg12": [105.0615, 100.675],
        "imeg24": [105.2545, 101.253],
        "met0": [101.639, 96.431],
        "met12": [104.387, 99.324],
        "met24": [104.484, 99.662],
    }
    # Approximate coordinates for an auxiliary area check. The first
    # few colored strokes overlap. Never use them to revise locked inputs.
    extra_scotland = {
        "control": [339.0, 324.5, 298.5, 275.0, 214.5, 202.5, 190.5, 169.0],
        "glic": [350.0, 337.5, 319.0, 300.0, 243.0, 232.0, 220.0, 197.0],
    }
    extra_times = (5, 10, 15, 20, 40, 45, 50, 70)

    def area(k, dense=False):
        t = TIMES
        v = y[k]
        if k in extra:
            t = [0, 10, 20, *TIMES[1:]]
            v = [v[0], *fit.values("japan", extra[k]), *v[1:]]
        if dense and k in extra_scotland:
            points = dict(zip(t, v, strict=True))
            points.update(
                zip(extra_times, fit.values("dundee", extra_scotland[k]), strict=True)
            )
            t = sorted(points)
            v = [points[m] for m in t]
        return (
            sum(
                (b - a) * (u + r) / 2
                for a, b, u, r in zip(t[:-1], t[1:], v[:-1], v[1:], strict=True)
            )
            / fit.MMOL
        )

    def compare(integrated, reported):
        return {
            "integrated": integrated,
            "reported": reported,
            "difference": integrated - reported,
        }

    japanese = {
        "imeg12": -529.26,
        "imeg24": -701.67,
        "met12": -749.71,
        "met24": -688.89,
    }
    average = {"control": 12.01, "glic": 10.82, "cd0": 13.9, "crhp0": 14.1}
    diet = {"cd": -19.0, "crhp": -18.0}
    return {
        "extra_centers": extra,
        "dundee_extra": extra_scotland,
        "dundee_extra_minutes": extra_times,
        "dundee_dense_mmol_l": {
            k: compare(area(k, True) / 240, average[k]) for k in extra_scotland
        },
        "japan_auc_change": {
            k: compare(area(k) - area(k[:-2] + "0"), v) for k, v in japanese.items()
        },
        "mean_mmol_l": {k: compare(area(k) / 240, v) for k, v in average.items()},
        "diet_auc_change_percent": {
            k: compare(100 * (area(k + "6") / area(k + "0") - 1), v)
            for k, v in diet.items()
        },
        "fasting_mmol_l": {
            k: compare(y[k][0] / fit.MMOL, v)
            for k, v in {"control": 7.3, "glic": 6.8, "cd0": 8.8, "crhp0": 8.7}.items()
        },
    }


def evaluate():
    bank = archive()
    fits = bank["fits"]
    y = {k: z["early"] + fit.values(z["study"], LATER[k]) for k, z in fits.items()}
    result = {
        "archive": LOCK,
        "sha256": SHA,
        "late_centers": LATER,
        "observed": y,
        "checks": check_areas(y),
    }
    for kind, groups in GROUPS.items():
        cases = make_cases(groups, fits, y)
        report = summarize(cases)
        result[kind] = {
            "cases": cases,
            "methods": report,
            "paired": paired(cases),
            "passes": passes(report, kind),
            "early": early_test(cases, fits),
        }
        if kind != "level":
            result[kind]["signs"] = signs(cases)
    levels = {}
    for method in result["level"]["methods"]:
        points = [
            (k, t, x)
            for k, z in fits.items()
            for t, x in zip(MINUTES, z["late"][method], strict=True)
        ]
        levels[method] = {
            "range": [fn(x for _, _, x in points) for fn in (min, max)],
            "outside_70_400": [p for p in points if not 70 <= p[2] <= 400],
        }
    result["forecast_range"] = levels
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    a = parser.parse_args()
    result = evaluate()
    a.out.write_text(json.dumps(simplify(result), indent=2, allow_nan=False) + "\n")
    for kind in GROUPS:
        z = result[kind]
        print(kind, "passes", z["passes"])
        print("MAE", {m: round(o["pooled"]["mae"], 3) for m, o in z["methods"].items()})
        print("paired", simplify(z["paired"], 4))
        print("early", z["early"]["flips"])

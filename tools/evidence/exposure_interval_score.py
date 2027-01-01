"""Score frozen same-study accumulation forecasts with window-matched checks."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from . import exposure_interval as x
from .exposure_train import simplify

LOCK = "92af6d9ac0b00bc7abcac1da2cc4893b0b7c6d6f"
DIGEST = "202b8cdca0a4def2972165eb88c72923ae9f4e9bc662f810d79e36ae31d6a93a"
FILE = Path(__file__).with_suffix(".json")
HALF = [
    (11, x.past.URINE[x.TWO][0][1], c)
    for c in ("fe0-12 after first dose", "fe0-12 at steady-state (N=9,8,8,9)")
]
CLR = "Apparent and Renal Clearance of the Analyte in Plasma"
CHECKS = {
    x.JAPAN: {
        "first_clr": ((19, "CLR,0-24", ""), "mL/min"),
        "steady_clr": ((29, "CLR,ss", ""), "mL/min"),
        "ratio": ((26, "RA,AUC", ""), "ratio"),
    },
    x.TWO: {
        "steady_clr": ((12, CLR, "CLR (0-24h) at steady-state (N=9,8,8,9)"), "mL/min"),
        "ratio": (
            (15, "Accumulation Ratios", "Accumulated ratio based on AUC0-tau"),
            "Ratio",
        ),
    },
}


def archive():
    raw = x.OUT.read_bytes()
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Change to predictions")
    return json.loads(raw)


def collect(folder):
    locked = archive()
    if folder is None:
        source = json.loads(FILE.read_bytes())
        if source["lock"] != LOCK or source["digest"] != DIGEST:
            raise ValueError("Scoring protocol")
        return source["fields"]
    if x.inputs(folder) != locked["inputs"]:
        raise ValueError("Change to inputs")
    fields = {}
    for k, doses in x.STUDIES.items():
        rows = x.u.record(folder, k)
        selectors = {
            "steady": (x.past.URINE[k][1], x.past.UNIT[k]),
            **CHECKS.get(k, {}),
        }
        if k in x.past.AMOUNT:
            selectors.update(
                {
                    f"{phase}_nmol": (c, "nmol")
                    for phase, c in zip(x.PHASES, x.past.AMOUNT[k], strict=True)
                }
            )
        if k == x.TWO:
            selectors.update(
                {
                    f"{phase}12": (c, x.past.UNIT[k])
                    for phase, c in zip(x.PHASES, HALF, strict=True)
                }
            )
        data = {m: x.field(rows, k, *desc) for m, desc in selectors.items()}
        fields[k] = {
            d: {name: series[d] for name, series in data.items()} for d in doses
        }
    return fields


def pct(nmol, mg):
    # nmol × µg/nmol ÷ 1,000 µg/mg, expressed as a percentage.
    return 100 * nmol * x.u.NM / 1000 / float(mg)


def audit(k, m, row, case):
    if k == x.FOUR:
        return {}
    computed = {"ratio": case["steady_auc"] / case["interval"]}
    observed = {"ratio": row["ratio"]}
    for phase, area in zip(x.PHASES, ("interval", "steady_auc"), strict=True):
        amount = row[phase + "_nmol"]
        computed[phase] = pct(amount, m)
        observed[phase] = case[phase] if phase == "first" else row[phase]
        key = phase + "_clr"
        if key in row:
            computed[key] = amount / case[area] * 1000 / 60
            observed[key] = row[key]
    return {
        key: {
            "derived": v,
            "reported": observed[key],
            "ratio": v / observed[key],
            "flag": bool(abs(v / observed[key] - 1) > 0.05),
        }
        for key, v in computed.items()
    }


def metrics(records):
    # Each study has total weight one, irrespective of number of amounts.
    trials = sorted({r["study"] for r in records})
    if not trials:
        raise ValueError("Empty score")
    out = {}
    for label in records[0]["predicted"]:
        errors = []
        for k in trials:
            pairs = np.array(
                [
                    [r["observed"], r["predicted"][label]]
                    for r in records
                    if r["study"] == k
                ]
            )
            if not np.all(np.isfinite(pairs) & (pairs > 0)):
                raise ValueError("Invalid comparison")
            y, p = pairs.T
            errors.append(
                [np.mean(np.abs(p - y)), np.mean(p - y), np.mean(np.abs(np.log(p / y)))]
            )
        mae, bias, log = np.mean(errors, axis=0)
        out[label] = {"mae": mae, "bias": bias, "log": log, "factor": np.exp(log)}
    return out


def group_scores(records):
    new = [r for r in records if not r["known"]]
    return {
        name: metrics(members)
        for name, members in {
            "test": new,
            "known": [r for r in records if r["known"]],
            "to25": [r for r in new if float(r["mg"]) <= 25],
            **{f"without_{k}": [r for r in new if r["study"] != k] for k in x.STUDIES},
        }.items()
    }


def passes(stats, forecasts):
    def better(key, others):
        return all(
            stats[key][d] < stats[label][d] for d in ("mae", "log") for label in others
        )

    basic = ["original", "copy", "history"]
    return {
        label: bool(
            better(label, comparators)
            and all(
                xp[mode]["realizable"]
                for arms in forecasts.values()
                for xp in arms.values()
            )
        )
        for label, mode, comparators in [
            ("S", "fixed", basic),
            ("H", "fitted", basic + ["S", "single_area"]),
        ]
    }


def score(raw):
    lock = archive()
    known = x.known()
    records = []
    halves = {p: [] for p in x.PHASES}
    shares = {p: [] for p in x.PHASES}
    checks = {}
    alt = []
    if set(raw) != set(x.STUDIES):
        raise ValueError("Study")
    for k, doses in x.STUDIES.items():
        if set(raw[k]) != set(doses):
            raise ValueError("Treatment labels")
        checks[k] = {}
        for m in doses:
            row = raw[k][m]
            case = lock["inputs"][k][m]
            forecast = lock["forecasts"][k][m]
            if not 0 < row["steady"] <= 100:
                raise ValueError("Unphysical recovery")
            if m in x.OLD and row["steady"] != known[k][m]["steady"]:
                raise ValueError("Historical recovery")
            base = {"study": k, "mg": m, "known": forecast["known"]}
            main = {
                **base,
                "predicted": forecast["predicted"],
                "observed": row["steady"],
            }
            records.append(main)
            checks[k][m] = audit(k, m, row, case)
            # Post hoc outcome-only sensitivity. All frozen inputs including F1
            # are unchanged. In the absence of amounts keep the reported fraction.
            alt.append(
                {
                    **main,
                    "observed": checks[k][m]
                    .get("steady", {})
                    .get("derived", row["steady"]),
                }
            )
            if k == x.TWO:
                for i, phase in enumerate(x.PHASES):
                    end = row["steady"] if i else case["first"]
                    mid = row[phase + "12"]
                    if not 0 < mid <= end:
                        raise ValueError("Disjoint intervals")
                    methods = {
                        "S": forecast["fixed"]["corrected"],
                        "H": forecast["fitted"]["corrected"],
                        "original": forecast["fixed"]["original"],
                        "nominal": forecast["fixed"]["nominal"],
                    }
                    halves[phase].append(
                        {
                            **base,
                            "observed": mid,
                            "predicted": {
                                "half": case["first"] / 2,
                                **{key: vals[i * 2] for key, vals in methods.items()},
                            },
                        }
                    )
                    shares[phase].append(
                        {
                            **base,
                            "observed": mid / end,
                            "predicted": {
                                "half": 0.5,
                                **{
                                    key: vals[i * 2] / vals[i * 2 + 1]
                                    for key, vals in methods.items()
                                },
                            },
                        }
                    )
    primary = group_scores(records)
    return simplify(
        {
            "lock": LOCK,
            "digest": DIGEST,
            "fields": raw,
            "scores": primary,
            "advance": passes(primary["test"], lock["forecasts"]),
            "checks": checks,
            "amount_sensitivity": group_scores(alt),
            "recovery12": halves,
            "share12": shares,
            "half_scores": {p: metrics(q) for p, q in halves.items()},
            "share_scores": {p: metrics(q) for p, q in shares.items()},
        }
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--sources", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    if args.write and args.sources is None:
        cli.error("Supply original records")
    result = score(collect(args.sources))
    if args.write:
        FILE.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    if json.loads(FILE.read_bytes()) != result:
        raise ValueError("Unexpected score")
    for n, a in result["scores"]["test"].items():
        print(n, *(round(a[j], 4) for j in ("mae", "bias", "factor")))
    print("advance", result["advance"])


if __name__ == "__main__":
    main()

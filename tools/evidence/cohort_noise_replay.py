"""Post hoc check of residual scale in PIONEER 2. No additional fitting.

Changing the width of a distribution with fixed center cannot change the
arm mean or repair subgroup mean predictions.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

from . import cohort_noise as noise
from . import cohort_pioneer as p
from . import cohort_pioneer_score as scores
from .exposure_train import simplify

FILE = Path(__file__).with_suffix(".json")


def replay(q, w, out, source, fc, target):
    rows = []
    for t in p.DATES:
        key = str(t)
        z = out[t]
        models = noise.predictions(
            q["a1c"] + z["simulated"],
            q["a1c"] + z["adjusted" if source == "all" else "adjusted_116"],
            noise.read()[source]["fit"],
        )
        for limit in p.LEVELS:
            k = str(limit)
            y = target["targets"][key][k]
            rates = {name: 100.0 * (w @ v.cdf(limit)) for name, v in models.items()}
            old = fc["visits"][key]["target"][k]
            if (
                abs(rates["simulated"] - 100 * old["simulated"]) > 2e-6
                or abs(
                    rates["adjusted"]
                    - 100 * old["adjusted" if source == "all" else "adjusted_116"]
                )
                > 2e-6
            ):
                raise ValueError("Cannot reproduce earlier target rates")
            errors = {m: u - y["observed"] for m, u in rates.items()}
            bounds = scores.gap_bounds(
                rates["adjusted"],
                rates["wide"],
                y["all_missing_fail"],
                y["all_missing_pass"],
            )
            rows.append(
                {
                    "week": t,
                    "cutoff": limit,
                    "observed": y["observed"],
                    "yes": y["yes"],
                    "n": y["n"],
                    "rates": rates,
                    "errors": errors,
                    "missing_gap": bounds,
                }
            )
    gaps = [r["missing_gap"] for r in rows]
    return {
        "rows": rows,
        "mae": {m: np.mean([abs(z["errors"][m]) for z in rows]) for m in noise.MODELS},
        "missing_gap": {k: np.mean([z[k] for z in gaps]) for k in ("lo", "hi")},
    }


def build():
    lock = p.read()
    evidence = scores.read()
    b = p.src.read()
    q = p.draws()
    out = p.predictions(q)

    def case(name, training="all"):
        primary = name == "main"
        forecast = lock[name] if primary else lock["sensitivity"][name]
        y = evidence[name] if primary else evidence["sensitivity"][name]
        w, _ = p.arm_balance(
            q, b, registry_only=name == "registry", means_only=name == "means"
        )
        results = (
            out
            if name not in ("measured", "variable")
            else p.predictions(q, **{name: True})
        )
        return replay(q, w, results, training, forecast, y)

    return simplify(
        {
            "post_hoc": True,
            "files": {
                f.name: sha256(f.read_bytes()).hexdigest()
                for f in [noise.FILE, p.FILE, scores.FILE]
            },
            "main": case("main"),
            "sensitivity": {
                **{k: case(k) for k in ("registry", "means", "measured", "variable")},
                "reduced": case("main", "sensitivity"),
            },
        }
    )


def read():
    return json.loads(FILE.read_bytes())


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    data = build()
    if cli.parse_args().write:
        FILE.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")
    if data != read():
        raise ValueError("Stale replay")
    for k, v in {"main": data["main"], **data["sensitivity"]}.items():
        print(k, *[round(s, 4) for s in v["mae"].values()], v["missing_gap"])


if __name__ == "__main__":
    main()

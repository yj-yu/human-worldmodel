"""One-reading gas calibration with blocked development and two frozen transfers.

See ANCHOR_GAS_PROTOCOL.md for the plan and ANCHOR_GAS.md for reproduction.
Outputs are aggregate estimates only. No changes to the running simulator.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import gas_source, mouth_gas, treadmill_gas
else:
    import gas_source
    import mouth_gas
    import treadmill_gas


HERE = Path(__file__).resolve().parent
OUT = HERE / "anchor_gas_results.json"
PLAN = "250aa139d430daed82f0bd385cda4c734db65392"
TRIALS = {"main": {}, "offset30": {"offset": 30}, "equal": {"equal": True}}
RULES = (*mouth_gas.RULES, "initial", "discount", "recent", "recent_discount")
PRIMARY = ("ratio", "initial")
SAMPLES = ("held_out", "walk", "treadmill")


def prepare(files, **options):
    """Check that the anchor fields never change target eligibility or order."""
    d, counts = gas_source.reduce_files(files, **options, anchors=True)
    old, before = gas_source.reduce_files(files, **options)
    if counts != before or not all(np.array_equal(d[k], old[k]) for k in old.dtype.names):
        raise ValueError("Unmatched evaluation targets")
    if (d["h"] < 1).any():
        raise ValueError("The calibration minute cannot be a target")
    return d, counts


def mix(u, r, a, decay, h):
    """Explicit endpoints keep both controls identical at the grid boundaries."""
    if decay == 0:
        return u * r
    if decay == 1:
        return u * a
    return u * (r + (a - r) * np.power(decay, h))


def fit(d):
    model = mouth_gas.fit(d)
    w = mouth_gas.weights(d)
    a = d["first_c"] / d["first_u"]

    def loss(decay):
        prediction = mix(d["u"], model["ratio"], a, decay, d["h"])
        return w @ np.abs(prediction - d["c"])

    # min retains the first candidate in a tie, hence the smallest decay.
    model["lambda"] = min((i / 100 for i in range(101)), key=loss)
    return model


def one_reading(model, u, first_u, first_c, h):
    """The primary candidate cannot access any CO2 observations after baseline."""
    a = first_c / first_u
    return mix(u, model["ratio"], a, model["lambda"], h)


def predict(model, d):
    u = d["u"]
    recent = d["c0"] / d["u0"]
    return {
        **mouth_gas.predict(model, d["u0"], d["c0"], u),
        "initial": u * (d["first_c"] / d["first_u"]),
        "discount": one_reading(model, u, d["first_u"], d["first_c"], d["h"]),
        "recent": u * recent,
        "recent_discount": mix(u, model["ratio"], recent, model["lambda"], 1),
    }


def cross_validate(d):
    memory = {k: np.empty(len(d)) for k in RULES}
    grid = []
    for code in np.unique(d["code"]):
        test = d["code"] == code
        model = fit(d[~test])
        grid.append(model["lambda"])
        for k, values in predict(model, d[test]).items():
            memory[k][test] = values
    return memory, [min(grid), np.median(grid), max(grid)]


def evaluate(d, pred):
    base = mouth_gas.evaluate(d, pred)
    if base.get("suppressed"):
        return base
    errs = {k: pred[k] - d["c"] for k in (*PRIMARY, "discount")}
    w = mouth_gas.weights(d)
    for control in PRIMARY:
        base["discount_minus_" + control] = mouth_gas.paired(d, errs, w, "discount", control)
    return base


def report(d, counts, pred, *, details):
    result = {"counts": counts, "sequences": int(np.sum(d["h"] == 1)), "all": evaluate(d, pred)}
    if not details:
        return result
    since = d["h"]
    for key, keep in (
        ("next", since == 1),
        ("two_to_four", (since >= 2) & (since < 5)),
        ("later", since >= 5),
    ):
        result[key] = evaluate(d[keep], {k: a[keep] for k, a in pred.items()})
    for key, keep in (("rise", d["u"] >= 1.2 * d["u0"]), ("fall", d["u"] <= 0.8 * d["u0"])):
        result[key] = mouth_gas.evaluate(d[keep], {k: a[keep] for k, a in pred.items()}, False)
    return result


def consistent(main):
    for key in SAMPLES:
        summary = main[key]["all"]
        if summary.get("suppressed"):
            return False
        for control in PRIMARY:
            pair = summary["discount_minus_" + control]
            if pair["mean"] >= 0 or 2 * pair["improved"] <= summary["codes"]:
                return False
    return True


def run_trial(development, walk, treadmill, *, details):
    d, counts = development
    pred, grid = cross_validate(d)
    model = fit(d)

    def transfer(data):
        extra, info = data
        return report(extra, info, predict(model, extra), details=details)

    return {
        "parameters": model,
        "fold_lambda_min_median_max": grid,
        "held_out": report(d, counts, pred, details=details),
        "walk": transfer(walk),
        "treadmill": transfer(treadmill),
    }


def check_replication(results, old):
    """Reproduce all published two-release errors and paired contrasts in scope."""
    for trial in TRIALS:
        new = results[trial]
        baseline = old[trial]
        if {k: new["parameters"][k] for k in baseline["parameters"]} != baseline["parameters"]:
            raise ValueError("Fit changed")
        for key, other in (("held_out", "held_out"), ("walk", "transfer")):
            a, b = new[key], baseline[other]
            if a["counts"] != b["counts"]:
                raise ValueError("Targets changed")
            for group in ("all", "rise", "fall") if trial == "main" else ("all",):
                before = b[group]
                current = a[group]
                for k, v in before.items():
                    if k == "errors":
                        if any(current[k][name] != err for name, err in v.items()):
                            raise ValueError("Earlier scores changed")
                    elif current[k] != v:
                        raise ValueError("Earlier comparison changed")


def analyze(directory):
    panels = {}
    for name in (*gas_source.RELEASES, "treadmill"):
        files = (
            treadmill_gas.read(directory / "locomotion.zip")
            if name == "treadmill"
            else gas_source.read(directory / (name + ".json"), name)
        )
        panels[name] = {key: prepare(files, **opts) for key, opts in TRIALS.items()}
        del files
    out = {"plan": PLAN, "source": {**gas_source.RELEASES, "treadmill": treadmill_gas.SOURCE}}
    for key in TRIALS:
        out[key] = run_trial(
            panels["lateral"][key], panels["walk"][key], panels["treadmill"][key], details=key == "main"
        )
    out["consistent"] = consistent(out["main"])
    out = mouth_gas.rounded(out)
    check_replication(out, json.loads(mouth_gas.OUT.read_text(encoding="utf8")))
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "directory", type=Path, help="Folder with lateral.json, walk.json and locomotion.zip"
    )
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = analyze(args.directory)
    content = json.dumps(result, indent=2, allow_nan=False) + "\n"
    if args.write:
        OUT.write_text(content, encoding="utf8")
    elif OUT.read_text(encoding="utf8") != content:
        raise SystemExit("Check " + OUT.name)
    print("Prior scores replicated. Consistent advantage:", result["consistent"])
    for trial in TRIALS:
        print(trial, "lambda", result[trial]["parameters"]["lambda"])
        for sample in SAMPLES:
            r = result[trial][sample]["all"]
            print(
                sample, r["pairs"], "pairs", {k: round(v["mae"], 3) for k, v in r.get("errors", {}).items()}
            )


if __name__ == "__main__":
    main()

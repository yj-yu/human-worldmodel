"""Compare local learning of the center and interval with each frozen forecaster.

See PERSONAL_FEEDBACK_PLAN.md. Writes aggregate results only.
"""

from __future__ import annotations

import argparse
import json
import os
from dataclasses import dataclass
from pathlib import Path
from time import monotonic

import numpy as np

if __package__:
    from . import personal_feedback as f
else:
    import personal_feedback as f

c, study, data, metrics = f.c, f.study, f.data, f.metrics
REFERENCE = "personal_adapt"


@dataclass
class Result:
    people: np.ndarray
    elapsed: np.ndarray
    values: np.ndarray
    last: np.ndarray
    count: np.ndarray
    arms: dict


def run(line, net, base, widths):
    paths = f.paths(line, net, base, widths)
    arms, count = f.arms(line, paths)
    panel = line.panel
    return Result(
        panel.people,
        panel.elapsed,
        panel.targets[:, f.COLUMNS],
        panel.history[:, -1],
        count,
        arms,
    )


def combined(rows):
    def join(name):
        return np.concatenate([getattr(r, name) for r in rows])

    paths = {
        name: f.Paths(
            *(
                np.concatenate([getattr(r.arms[name], k) for r in rows])
                for k in ("point", "left", "right")
            )
        )
        for name in rows[0].arms
    }
    return Result(
        join("people"),
        join("elapsed"),
        join("values"),
        join("last"),
        join("count"),
        paths,
    )


def evaluate(r, select, j):
    both = np.isfinite(r.values[:, j]).all(1)
    keep = both & select
    who, index = np.unique(r.people[keep], return_inverse=True)
    report = {"units": len(who), "issues": int(select.sum()), "pairs": int(keep.sum())}
    if not len(who):
        return report
    n = np.bincount(index)

    def avg(x):
        return np.bincount(index, weights=x) / n

    scaled = {"mae": {}, "wis": {}}
    for k, signal in enumerate(metrics.SENSORS):
        ix = (keep, j, k)
        measured = r.values[ix]
        out = {
            "mean_prior_results": avg(r.count[ix]).mean(),
            "no_feedback": avg(r.count[ix] == 0).mean(),
        }
        for name, path in r.arms.items():
            y = path.point[ix]
            lower, upper = path.left[ix], path.right[ix]
            misses = np.maximum(
                np.maximum(y - lower - measured, measured - y - upper), 0
            )
            width = lower + upper
            score = width + 20 * misses
            err = y - measured
            mae = avg(np.abs(err))
            wis = avg((0.5 * np.abs(err) + 0.05 * score) / 1.5)
            out[name] = {
                "mae": mae.mean(),
                "wis": wis.mean(),
                "bias": avg(err).mean(),
                "coverage": avg(misses == 0).mean(),
                "width": avg(width).mean(),
                "interval_score": avg(score).mean(),
            }
            for metric, v in (("mae", mae), ("wis", wis)):
                scaled[metric][name] = scaled[metric].get(name, 0) + v / (
                    2 * c.SCALE[k]
                )
        last = avg(np.abs(r.last[keep, k] - measured))
        out["last"] = {"mae": last.mean()}
        scaled["mae"]["last"] = scaled["mae"].get("last", 0) + last / (2 * c.SCALE[k])
        report[signal] = out
    for name, vals in scaled.items():
        report[name] = {key: v.mean() for key, v in vals.items()}
        report[name + "_vs"] = {
            key: metrics.paired(vals[REFERENCE] - v)
            for key, v in vals.items()
            if key in ("personal_frozen", "personal_center", "gru_adapt", "last")
        }
    return report


def summarize(result):
    later = result.elapsed >= c.DAY
    return {
        key: {str(h): evaluate(result, cut, j) for j, h in enumerate(f.LEADS)}
        for key, cut in (("later", later), ("first_day", ~later))
    }


def compare_frozen(scores, original):
    """Check the new history reader, forecasts and scoring against the locked study."""
    for period, paths in scores.items():
        for lead, stats in paths.items():
            old = original["blind"][period][lead]
            if any(stats[key] != old[key] for key in ("issues", "units", "pairs")):
                raise ValueError("Unexpected paired sample")
            if not stats["units"]:
                continue
            for key in ("gru", "personal"):
                for channel in metrics.SENSORS:
                    fresh = stats[channel][key + "_frozen"]
                    baseline = old[channel]
                    fields = {m: baseline[m][key] for m in ("mae", "bias")}
                    fields.update(baseline["ranges"][key])
                    for metric, value in fields.items():
                        np.testing.assert_allclose(
                            fresh[metric],
                            value,
                            atol=2e-5,
                            rtol=2e-6,
                            err_msg=f"Drift in {key} {channel} {metric}",
                        )


def log(name, delay, results):
    row = results["later"]["60"]
    print(name, delay, row["units"], row["pairs"], "MAE and WIS", flush=True)
    for k in ("mae", "wis"):
        print(k, {model: round(float(v), 5) for model, v in row[k].items()}, flush=True)
        print(
            k, "vs frozen", study.clean(row[k + "_vs"]["personal_frozen"]), flush=True
        )


def development(args):
    sessions, windows = data.stream.load(args.brno)
    stamp = data.train.signature(windows)
    result = {"immediate": [], "delayed": []}
    for k in range(7):
        train, _, _ = data.m.split(windows.people, k)
        _, cal, test = data.m.split(np.asarray([s.person for s in sessions]), k)
        base = study.original(
            args.original / f"fit-{k}.json", k, stamp=stamp, count=int(train.sum())
        )
        entry = study.read_fold(args.training, k)
        if entry["windows"] != int(train.sum()):
            raise ValueError("Unexpected fit")
        net = entry["net"]
        tune = [s for s, flag in zip(sessions, cal, strict=True) if flag]
        held = [s for s, flag in zip(sessions, test, strict=True) if flag]
        widths = f.fit_scales(f.timeline(tune).panel, net, base)
        for delay, rows in result.items():
            line = f.timeline(held, delay == "delayed")
            rows.append(run(line, net, base, widths))
        print("Brno validation", k, flush=True)
    out = {key: summarize(combined(rows)) for key, rows in result.items()}
    prior = json.loads((data.HERE / "calibration_develop.json").read_bytes())
    compare_frozen(out["immediate"], prior["brno"])
    for k, v in out.items():
        log("brno", k, v)
    return {"brno": out}


def external(args):
    if __package__:
        from . import glucdict_data
    else:
        import glucdict_data
    locked = json.loads(c.checkpoint())
    base = study.original(data.train.FIT, 7)
    widths = {key: np.asarray(v) for key, v in locked["scales"]["blind"].items()}
    groups, _, _ = glucdict_data.release(args.glucdict)
    duke = data.stream.load(args.duke, external=True)[0]
    prior = json.loads((args.reports / "calibration_external.json").read_bytes())
    if prior["model_sha256"] != c.PUBLIC_SHA256:
        raise ValueError("Different frozen model")
    out = {}
    for site, sessions in (
        ("duke", duke),
        ("glucdict", groups["local"]),
        ("utc", groups["utc"]),
    ):
        out[site] = {}
        for delay in ("immediate", "delayed"):
            line = f.timeline(sessions, delay == "delayed")
            view = summarize(run(line, locked["net"], base, widths))
            if delay == "immediate":
                compare_frozen(view, prior[site])
            out[site][delay] = view
            log(site, delay, view)
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    options = parser.add_subparsers(dest="order", required=True)
    for name in ("develop", "external"):
        p = options.add_parser(name)
        for folder in (
            ("brno", "original", "training")
            if name == "develop"
            else ("duke", "glucdict", "reports")
        ):
            p.add_argument(folder, type=Path)
        p.add_argument("output", type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    dst = data.train.private(args.output)
    start = monotonic()
    results = (development if args.order == "develop" else external)(args)
    public = {"model_sha256": c.PUBLIC_SHA256, "plan": f.PLAN, **results}
    with (dst / f"personal_feedback_{args.order}.json").open(
        "x", encoding="utf-8"
    ) as writer:
        json.dump(
            study.clean(public), writer, allow_nan=False, sort_keys=True, indent=1
        )
        writer.write("\n")
    print(
        "Aggregate report written", round(monotonic() - start, 1), "seconds", flush=True
    )


if __name__ == "__main__":
    main()

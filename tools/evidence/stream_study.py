"""Paired evaluation of chronological memory, outages and observation updates."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import stream_data as s
    from . import stream_forward as f
    from . import stream_review as review
    from . import stream_score as score
    from . import stream_train as train
else:
    import stream_data as s
    import stream_forward as f
    import stream_review as review
    import stream_score as score
    import stream_train as train

OUTPUT = s.HERE / "stream_results.json"
S, W = s.STREAM, s.WINDOW
ALL = (S, W, s.CARRY, s.BASIC, score.RESET)
FIXED = ("hold", "fixed", "linear")


def baseline(cohort, index, folder, k, *, endpoints=score.END):
    hashes = json.loads((s.HERE / "composition_fits.json").read_bytes())["fits"]["all"][
        "sha256"
    ]
    path = folder / f"fit-{k}.json" if k < 7 else s.base.FIT
    if s.digest(path) != hashes[k]:
        raise ValueError("Changed baseline")
    original = json.loads(path.read_bytes())
    if original["fold"] != k:
        raise ValueError("Wrong fold")
    s.base.restore(original)
    nets = [
        {key: np.asarray(v, dtype=float) for key, v in row.items()}
        for row in original["net"]
    ]
    rows = [s.replay.replay(session, nets)[0] for session in cohort]
    if not np.array_equal(
        np.concatenate([v.origins for v in rows]), score.times(cohort, index)
    ):
        raise ValueError("Replay does not match chronological issues")
    if not np.array_equal(
        s.gather(cohort, index, 0, 24),
        np.concatenate([v.final for v in rows]),
        equal_nan=True,
    ):
        raise ValueError("Replay outcomes changed")
    return {
        key: np.concatenate([v.values[key][:, endpoints] for v in rows])
        for key in FIXED
    }


def compare_review(record, report):
    for name, row in report.items():
        slot = record.setdefault(name, {"scalars": 0, "max": 0.0})
        slot["scalars"] += row["scalars"]
        slot["max"] = max(slot["max"], row["max"])


def grouped_fit(group, index, key, weights, checks):
    arm = S if key == score.RESET else key
    nets = f.models(weights, arm)
    origin = f.normal(group, index, nets, arm, "H", reset=key == score.RESET)
    raw = f.predict(group, index, nets, arm, origin, "H")
    average = raw.mean(0)
    result = {"hidden": average[:, score.END]}
    if key not in (S, W):
        return result
    compare_review(
        checks[key], review.check(group, index, key == S, weights, origin, raw)
    )
    for j, seed in enumerate(s.m.SEEDS):
        result[str(seed)] = raw[j][:, score.END]
    past = f.normal(group, index, nets, arm, "F")
    for name, (_, mode) in f.PLANS.items():
        if name != "hidden":
            result[name] = f.predict(group, index, nets, arm, past, mode).mean(0)[
                :, score.END
            ]
    support = f.recoverable(group, index)
    for n, forecast, last in f.outages(group, index.subset(support), nets, arm):
        target = "restore_" + str(n)
        result[target] = forecast[:, score.END]
        if arm == S:
            result[target + "_hold"] = np.repeat(last[:, None].astype(float), 3, axis=1)
        if n == 12:
            error = float(np.abs(average[support] - forecast).max())
            if error > 2e-4:
                raise ValueError("Complete replay differs")
            compare_review(
                checks[key], {"recovered": {"max": error, "scalars": forecast.size}}
            )
    return result


def predictions(development, cohort, folder, root, external):
    full = s.locations(cohort, False)
    stress = f.recoverable(cohort, full)
    outputs = {}
    counts = np.zeros(len(full), dtype=int)
    checks = {S: {}, W: {}}
    for k in [7] if external else range(7):
        if external:
            group, selected = cohort, np.ones(len(full), dtype=bool)
        else:
            selected = full.people % 7 == k
            group = [ss for ss in cohort if ss.person % 7 == k]
        index = s.locations(group, False)
        if not (
            np.array_equal(full.people[selected], index.people)
            and np.array_equal(full.step[selected], index.step)
            and np.array_equal(stress[selected], f.recoverable(group, index))
        ):
            raise ValueError("Different test people or issues")
        counts[selected] += 1
        for name in ALL:
            arm = S if name == score.RESET else name
            nets = train.restore(development, root, arm, k)
            table = grouped_fit(group, index, name, nets, checks)
            for rule, y in table.items():
                hold = rule.endswith("_hold")
                if hold:
                    rule = rule.removesuffix("_hold")
                if rule not in outputs:
                    outputs[rule] = {}
                is_outage = rule.startswith("restore_")
                rows = selected[stress] if is_outage else selected
                key = "hold" if hold else name
                if key not in outputs[rule]:
                    outputs[rule][key] = np.full((len(rows), 3, 2), np.nan)
                outputs[rule][key][rows] = y
        for key, y in baseline(group, index, folder, k).items():
            if key not in outputs["hidden"]:
                outputs["hidden"][key] = np.full((len(full), 3, 2), np.nan)
            outputs["hidden"][key][selected] = y
        print(
            "Duke" if external else "Brno",
            k,
            len(index),
            checks[S]["forecast"],
            flush=True,
        )
    if not (counts == 1).all():
        raise ValueError("Evaluation membership")
    return full, outputs, checks


def analyze(cohort, index, outputs, checks):
    masks = score.strata(cohort, index)
    y = s.gather(cohort, index, 0, 24)[:, score.END].astype(float)
    full = outputs["hidden"]
    if set(full) != set(ALL + FIXED):
        raise ValueError("Missing reference comparison")
    _, cost = score.person_errors(index.people, y, full, masks["primary"])
    independent = review.aggregate(cohort, index, full)
    scaled = ((cost[S] - cost[W]) / s.d.SCALE).mean((1, 2))
    if independent.shape != scaled.shape or not np.allclose(
        independent, scaled, rtol=0, atol=1e-10
    ):
        raise ValueError("Independent participant means disagree")
    out = {
        "recording_hash": s.stamp(cohort),
        "checks": checks,
        "independent": independent.mean(),
        "issued": len(index),
        "people": len(np.unique(index.people)),
        "recordings": len(cohort),
        "bins": sum(len(x.series) for x in cohort),
    }
    compact = {k: full[k] for k in (S, W)}
    out["timing"] = {
        k: score.summary(
            index.people, y, full if k in ("primary", "all") else compact, flag
        )
        for k, flag in masks.items()
    }
    out["sensitivities"] = {
        key: score.summary(index.people, y, outputs[key], masks["primary"])
        for key in ("history", "revealed", *[str(k) for k in s.m.SEEDS])
    }
    support = f.recoverable(cohort, index)
    out["restore"] = {
        str(n): score.summary(
            index.people[support],
            y[support],
            outputs[f"restore_{n}"],
            np.ones(int(support.sum()), bool),
        )
        for n in f.RESTORE
    }
    return out


def run(directory, folder, duke, root):
    brno, _ = s.load(directory)
    if train.describe(brno, root) != json.loads(s.MANIFEST.read_bytes()):
        raise ValueError("Different recording models")
    doc = {
        "plan": s.PLAN,
        "fits": s.digest(s.MANIFEST),
        "seed": score.SEED,
        "minutes": [30, 60, 120],
        "signals": list(score.SIGNALS),
    }
    for site in ("brno", "duke"):
        cohort = s.load(duke, True)[0] if site == "duke" else brno
        doc[site] = analyze(
            cohort, *predictions(brno, cohort, folder, root, site == "duke")
        )
        print(
            site,
            doc[site]["timing"]["primary"]["changes"]["stream_minus_window"]["scaled"],
            flush=True,
        )
    return s.replay.score.clean(doc)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("brno", type=Path)
    p.add_argument("folds", type=Path)
    p.add_argument("duke", type=Path)
    p.add_argument("scratch", type=Path)
    flags = p.add_mutually_exclusive_group()
    flags.add_argument("--check", action="store_true")
    flags.add_argument("--write", action="store_true")
    args = p.parse_args()
    results = run(args.brno, args.folds, args.duke, args.scratch)
    raw = json.dumps(results, indent=2, allow_nan=False) + "\n"
    if args.check and OUTPUT.read_text() != raw:
        raise ValueError("Streaming estimates changed")
    if args.write:
        OUTPUT.write_text(raw)


if __name__ == "__main__":
    main()

"""Check the exploratory controls with a second solver and prepare group replays.

Only complete two-minute episodes at the same relative protocol time are
averaged. Replay data never supply training inputs to the browser model.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

import numpy as np

if __package__:
    from . import exercise_step_assets as lock
    from . import exercise_step_controls as study
    from . import exercise_step_verify as v
else:
    import exercise_step_assets as lock
    import exercise_step_controls as study
    import exercise_step_verify as v

m, d = v.m, v.d
DIGEST = "877efea7dce8209a94fc284d0691cbaccb197799d1ace48db5ff422c2a71092d"
REPLAY = m.HOME / "exercise_step_replay.json"


def augmented(train, mode):
    """Solve in native output units. Zero-pad omitted features."""
    x = v.matrix(train.history, train.power)
    y = train.truth[:, 0] - train.history[:, -1]
    counts = Counter(train.group)
    scales = np.array([1.0 / np.sqrt(len(counts) * counts[g]) for g in train.group])
    beta = np.zeros((x.shape[1], 5))
    for j in range(5):
        if mode == "single":
            cols = [0, 1 + j, 6 + j, 11 + j, 16 + j, 21, 22, 23, 24, 25]
        elif mode == "previous":
            cols = list(range(25))
        else:
            raise ValueError("unknown control")
        a = x[:, cols] * scales[:, None]
        b = y[:, j] * scales
        penalty = np.sqrt(0.03) * np.eye(len(cols))[1:]
        beta[cols, j] = np.linalg.lstsq(
            np.vstack([a, penalty]), np.r_[b, np.zeros(len(cols) - 1)], rcond=None
        )[0]
    return beta


def follow(w):
    # A complete held-out rider's data used strictly up to +60 seconds.
    timeline = np.hstack([w.history, w.truth])
    return m.Window(
        w.group, w.end + 60, timeline[:, 2:6], timeline[:, 6:], w.power[:, 2:]
    )


def reference(w, test):
    # The same baseline can be written as the training mean trajectory
    # plus a person-specific offset relative to the training history.
    result = []
    for i in np.where(test)[0]:
        donor = (w.end == w.end[i]) & ~test
        if not np.any(donor) or len(set(w.group[donor])) != int(donor.sum()):
            raise ValueError("non-unique or empty reference group")
        before = w.history[donor].mean((0, 1))
        after = w.truth[donor].mean(0)
        result.append(after + w.history[i].mean(0) - before)
    return np.stack(result)


def estimate(train, episodes):
    result = {
        key: {
            name: np.full_like(w.truth, np.nan)
            for name in ("stage", "action", "single", "previous")
        }
        for key, w in episodes.items()
    }
    for key, w in episodes.items():
        if w.steps == 4:
            for name in ("updated", "updated_stage"):
                result[key][name] = np.full_like(w.truth[:, :2], np.nan)
    for i in range(5):
        donor = train.keep(train.group % 5 != i)
        models = {
            "action": v.solve(donor),
            **{k: augmented(donor, k) for k in ("previous", "single")},
        }
        for name, w in episodes.items():
            test = w.group % 5 == i
            if not np.any(test):
                continue
            out = result[name]
            out["stage"][test] = reference(w, test)
            for mode, beta in models.items():
                out[mode][test] = v.propagate(w.keep(test), beta)
            if w.steps == 4:
                second = follow(w)
                out["updated_stage"][test] = reference(second, test)
                out["updated"][test] = v.propagate(second.keep(test), models["action"])
    return result


def audit(w, all_outputs, report):
    keys = np.unique(w.group)
    if (
        len(keys) != report["people"]
        or len(w.group) != report["issues"]
        or w.steps != report["steps"]
    ):
        raise ValueError("different participants")
    indices = np.random.default_rng(43037).choice(len(keys), size=(10000, len(keys)))

    def match(x, y):
        np.testing.assert_allclose(x, y, rtol=0, atol=5.1e-9)

    for j, name in enumerate(m.SIGNALS):
        row = report["metrics"][name]
        mae = {}
        for mode, scores in row["models"].items():
            err = all_outputs[mode][:, :, j] - w.truth[:, :, j]
            if not np.isfinite(err).all():
                raise ValueError("nonfinite")
            mae[mode] = np.array([np.abs(err[w.group == k]).mean() for k in keys])
            match(mae[mode].mean(), scores["mae"])
            match(np.mean([err[w.group == k].mean() for k in keys]), scores["bias"])
        for label, values in row["paired"].items():
            a, b = label.split("-")
            change = mae[a] - mae[b]
            if int(np.sum(change < 0)) != values["lower"]:
                raise ValueError("count disagreement")
            match(change.mean(), values["delta"])
            interval = np.percentile(change[indices].mean(1), [2.5, 97.5])
            match(interval, values["interval"])
    for dest, detail in report.get("load", {}).items():
        mask = w.power[:, 4] == int(dest)
        audit(w.keep(mask), {k: a[mask] for k, a in all_outputs.items()}, detail)


def stages(w, outputs):
    blocks = {}
    for key in np.unique(w.end):
        rows = w.end == key
        n = len(np.unique(w.group[rows]))
        if n < 10 or n != int(rows.sum()):
            raise ValueError("insufficient or duplicated participants")
        path = w.power[rows]
        if (
            not np.all(path == path[0])
            or np.any(path[:, :4] != path[0, 3])
            or np.any(path[:, 4:] != path[0, 4])
        ):
            raise ValueError("inconsistent stages")

        def curve(x, subset=rows):
            return np.round(x[subset].mean(0), 8).tolist()

        blocks[str(int(path[0, 4]))] = {
            "n": n,
            "from": int(path[0, 3]),
            "to": int(path[0, 4]),
            "history": curve(w.history),
            "observed": curve(w.truth),
            **{
                k: curve(outputs[k])
                for k in ("action", "stage", "updated", "updated_stage")
            },
        }
    return blocks


def compute(files):
    report = json.loads(lock.read("controls", DIGEST))
    replay = {}
    for grid, offset in (("nominal", 0), ("sensitivity", 5)):
        rows = v.bin_agreement(files, True, offset)
        train = d.windows(rows)[0]
        tests = {k: d.windows(rows, *args)[0] for k, args in study.STAGES.items()}
        estimates = estimate(train, tests)
        for key, w in tests.items():
            pred = estimates[key]
            audit(w, pred, report[grid][key])
            if key == "minute":
                first = m.Window(
                    w.group, w.end, w.history, w.truth[:, :1], w.power[:, :5]
                )
                audit(
                    first, {k: v[:, :1] for k, v in pred.items()}, report[grid]["first"]
                )
            else:
                second = follow(w)
                audit(
                    second,
                    {k: v[:, -2:] for k, v in pred.items()},
                    report[grid][key + "_second"],
                )
                if not offset:
                    replay.update(stages(w, pred))
            print(grid, key, len(w.group), "verified", flush=True)
    return {
        "controls": DIGEST,
        "source": "BUT CGM 1.0.0, Šaclová et al., PhysioNet 10.13026/hv8f-3w60, CC BY 4.0. Aggregate curves by work rate.",
        "stages": replay,
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("brno", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    m.save(compute(d.brno(args.brno)), REPLAY, args.check)


if __name__ == "__main__":
    main()

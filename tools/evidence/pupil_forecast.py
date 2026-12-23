"""Retrospective prediction from a half-second of a processed pupil response."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import pupil_screen as screen
else:
    import pupil_screen as screen

REPORT = Path(__file__).with_suffix(".json")
METHODS = ("current", "hold", "offset", "alone", "last", "four")
TIMES = {"all": slice(0, 60), "s1": 0, "s2": 20, "s3": 40}


def design(cases, kind):
    end = cases.target[:, 10:11]
    basic = cases.design("current")
    if kind in ("current", "offset"):
        return basic
    if kind == "hold":
        return end
    if kind == "alone":
        return np.column_stack([np.ones(len(end)), end])
    if kind == "last":
        return np.hstack([basic, end])
    if kind == "four":
        return np.hstack([basic, cases.target[:, [4, 6, 8, 10]]])
    raise ValueError("Unknown predictor")


def fit(cases, kind):
    if kind == "hold":
        return np.ones((1, 60))
    if kind == "offset":
        base = screen.fit(cases, "current")
        return base[:, 20:] - base[:, 10:11]
    total = [len(v.target) for v in cases]
    w = np.sqrt(np.repeat(np.reciprocal(np.asarray(total, dtype=float)), total))[
        :, None
    ]
    a = np.vstack([design(v, kind) for v in cases])
    b = np.vstack([v.target[:, 20:] for v in cases])
    return np.linalg.lstsq(w * a, w * b, rcond=None)[0]


def predict(cases, beta, kind):
    value = design(cases, kind) @ beta
    return value + cases.target[:, 10:11] if kind == "offset" else value


def evaluate(source, held):
    if len(source) != len(held) or len(source) < 2:
        raise ValueError("Matching participants required")
    scores = {k: {method: [] for method in METHODS} for k in TIMES}
    for i, test in enumerate(held):
        rest = source[:i] + source[i + 1 :]
        for method in METHODS:
            diff = predict(test, fit(rest, method), method) - test.target[:, 20:]
            for name, j in TIMES.items():
                errors = diff[:, j]
                scores[name][method].append([np.mean(errors**2), np.mean(abs(errors))])
    out = {"training": screen.inventory(source), **screen.inventory(held)}
    for key, stats in scores.items():
        a = {k: np.array(v) for k, v in stats.items()}
        out[key] = panel = {
            k: {"mse": float(v[:, 0].mean()), "mae": float(v[:, 1].mean())}
            for k, v in a.items()
        }
        for model, ref in (
            ("four", "hold"),
            ("four", "last"),
            ("last", "hold"),
            ("last", "alone"),
            ("last", "offset"),
            ("last", "current"),
        ):
            diff = a[model] - a[ref]
            panel[f"{model}_minus_{ref}"] = {
                "mse": float(diff[:, 0].mean()),
                "mae": float(diff[:, 1].mean()),
                "lower_mse": int((diff[:, 0] < 0).sum()),
                "lower_mae": int((diff[:, 1] < 0).sum()),
            }
    return out


def sensitivity(v):
    keep = (abs(v.target) <= 50).all(axis=1)
    return screen.Trials(v.current[keep], v.previous[keep], None, v.target[keep])


def report(groups):
    data = {k: [screen.pairs(r, False) for r in v] for k, v in groups.items()}
    limited = {k: [sensitivity(r) for r in v] for k, v in data.items()}
    result = {"signals": screen.SIGNALS, "conditions": screen.CONDITIONS}
    for key, blocks in [("all", data), ("within_50", limited)]:
        result[key] = {}
        for layout, source in blocks.items():
            for other, held in blocks.items():
                result[key][f"{layout}_to_{other}"] = evaluate(source, held)
    return screen.p.tidy(result)


def build(groups, check):
    result = report(groups)
    screen.p.save(REPORT, result, check)
    for key in ("all", "within_50"):
        print(key, METHODS)
        for layout, target in result[key].items():
            r = target["all"]
            print(
                layout,
                target["trials"],
                [round(r[m]["mae"], 3) for m in METHODS],
                r["four_minus_hold"],
            )
            print(
                "four vs last, last vs hold, alone, offset, current",
                [
                    (round(r[k]["mse"], 3), r[k]["lower_mse"])
                    for k in (
                        "four_minus_last",
                        "last_minus_hold",
                        "last_minus_alone",
                        "last_minus_offset",
                        "last_minus_current",
                    )
                ],
            )
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("conditions", type=Path)
    parser.add_argument("processed", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    groups, meta = screen.data(args.conditions, screen.signals(args.processed))
    screen.p.save(screen.REPORT, screen.evaluate(groups, meta), True)
    build(groups, args.check)

"""Recount all clocks and check non-neural forecasts with augmented least squares.

Independent signal ordering, feature construction, fold assignment, fitting,
scoring and primary bootstrap. Uses only the numerical archive and reports.
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np

if __package__:
    from . import effort_archive as raw
else:
    import effort_archive as raw

HERE = Path(__file__).resolve().parent
S = np.array((500, 500, 15, 6, 20))
C = np.array((1000, 900, 30, 20, 110))
CODES = (*range(1, 10), *range(11, 22))


def read(q, code, start):
    m = []
    for j in range(4):
        t = start + j * 30
        part = [r for r in q if r[1] == code and t <= r[0] < t + 30]
        if len(part) < 3 or part[-1][0] - part[0][0] < 12:
            return None
        m.append(
            [math.fsum(col) / len(part) for col in list(zip(*part, strict=True))[2:]]
        )
    return np.array(m) * [60, 60, 1, 1, 1]


def recount(folder, *, origins=None):
    refs = {k: [] for k in CODES}
    rows = []
    for p in range(1, 11):
        with raw.open_cache(folder, p) as f:
            for key in f.files:
                if not key.endswith("_motion"):
                    continue
                task = key[:-7]
                clock, labels = f[key][:2]
                samples = f[task + "_breath"]
                breath = []
                for t, code, o, c, _, b, v, _, h in samples.T.tolist():
                    if all(math.isfinite(x) and x > 0 for x in (o, c, b, v, h)):
                        breath.append((t, code, o, c, v, b, h))
                split = np.flatnonzero(np.r_[True, labels[:-1] != labels[1:]])
                old = None
                for start, end in zip(split, [*split[1:], len(labels)], strict=True):
                    code = labels[start]
                    if code not in CODES:
                        old = None
                        continue
                    begin = clock[start]
                    if not np.all(np.abs(np.diff(clock[start:end]) - 1 / 128) < 1e-5):
                        raise ValueError("Clock gap")
                    elapsed = clock[end - 1] - begin + 1 / 128
                    if elapsed < 330:
                        raise ValueError("Short stage")
                    r = read(breath, code, begin + 210)
                    if r is not None:
                        refs[code].append((p, r.mean(axis=0)))

                    def add(control, a, b, x, y, task=task, p=p, begin=begin):
                        if x is not None and y is not None:
                            if origins is not None:
                                origins.append(
                                    (p, task, begin + 150 if control else begin)
                                )
                            rows.append(
                                (
                                    p,
                                    task.rstrip("0123456789"),
                                    int(a),
                                    int(b),
                                    control,
                                    x,
                                    y,
                                )
                            )

                    add(
                        True,
                        code,
                        code,
                        read(breath, code, begin + 30),
                        read(breath, code, begin + 150),
                    )
                    if old is not None:
                        if abs(clock[start] - clock[start - 1] - 1 / 128) > 1e-5:
                            raise ValueError("Disconnected stages")
                        add(
                            False,
                            old,
                            code,
                            read(breath, old, begin - 120),
                            read(breath, code, begin),
                        )
                    old = code
    if any(len(items) != len({p for p, _ in items}) for items in refs.values()):
        raise ValueError("Repeated participant")
    return refs, rows


def prepare(source, rows, held=None, omit=None):
    h = [
        (45 / 30) * (math.exp(-(i + 1) * 2 / 3) - math.exp(-i * 2 / 3)) + 1
        for i in range(4)
    ]

    def ref(k, owner):
        return np.mean([v for p, v in source[k] if p not in (held, owner)], axis=0)

    all_refs = {code: ref(code, None) for code in CODES}
    samples = []
    for p, task, a, b, control, x, y in rows:
        train = p != held
        if train and (control or task == omit):
            continue
        if not train and omit is not None and task != omit:
            continue
        start, target = (ref(k, p) for k in [a, b])
        u = sum(x) / 4
        change = target - start
        recent = (x[2] + x[3] - x[0] - x[1]) / 2
        prior = np.array([u + q * change for q in h])
        x0 = np.hstack(
            [item / S for item in (u - C, u - start, x[3] - u, recent, change)]
        )
        feedback = ((y[:2] - prior[:2]) / S).ravel()
        trials = {
            "ridge": x0,
            "masked": np.r_[x0[:-5], np.zeros(5)],
            "joint": np.r_[x0, feedback],
            "pulse": np.r_[x0, feedback[4::5]],
        }
        samples.append(
            {
                "train": train,
                "p": p,
                "control": control,
                "task": task,
                "target": target,
                "y": y,
                "prior": prior,
                "u": u,
                "last": x[-1],
                "delta": change,
                "fields": {k: np.r_[1, np.clip(v, -4, 4)] for k, v in trials.items()},
            }
        )
    return all_refs, samples, np.array(h)


def regress(samples, h):
    train = [v for v in samples if v["train"]]
    who = [v["p"] for v in train]
    mass = len(who) / len(set(who))
    root = np.sqrt([mass / who.count(p) for p in who])
    x = np.stack([v["delta"] / S for v in train])
    y = np.stack([(v["y"] - v["u"]) / S for v in train])
    num = ((x * root[:, None] ** 2)[:, None, :] * y).sum(axis=0) + h[:, None] * 4
    fit = {"gain": num / (4 + ((root[:, None] * x) ** 2).sum(axis=0))}
    for key, start in (("ridge", 0), ("pulse", 2), ("joint", 2)):
        a = np.stack([v["fields"][key] for v in train])
        b = np.stack([((v["y"] - v["prior"])[start:] / S).ravel() for v in train])
        q = a.shape[1]
        design = np.vstack((a * root[:, None], math.sqrt(8) * np.eye(q)[1:]))
        response = np.vstack((b * root[:, None], np.zeros((q - 1, b.shape[1]))))
        fit[key] = np.linalg.lstsq(design, response, rcond=None)[0]
    return fit


def replay(v, fit):
    def residual(key):
        w = fit["ridge" if key == "masked" else key]
        return (v["fields"][key] @ w).reshape(-1, 5) * S

    prior = v["prior"]
    recent = v["y"][:2]
    u = v["u"]

    def repeat(z):
        return np.tile(z, (4, 1))

    output = {
        "last": repeat(v["last"]),
        "mean": repeat(u),
        "instant": repeat(u + v["delta"]),
        "target": repeat(v["target"]),
        "lag": prior,
        "scalar": u + fit["gain"] * v["delta"],
        "ridge": prior + residual("ridge"),
        "masked": u + residual("masked"),
    }
    updated = {
        "keep": output["ridge"][2:],
        "pulse": prior[2:] + residual("pulse"),
        "joint": prior[2:] + residual("joint"),
        "shift": prior[2:] + (recent - prior[:2]).mean(axis=0),
        "repeat": repeat(recent.mean(axis=0))[2:],
    }
    for results in (output, updated):
        yield {k: np.maximum(v, 1) for k, v in results.items()}


def score(cases, summary):
    people = sorted({p for p, _, _, _ in cases})
    if len(people) != summary["people"] or len(cases) != summary["n"]:
        raise ValueError("Counts")
    by_method = {}
    for key, stats in summary["methods"].items():
        if key == "network":
            continue
        diffs = [
            np.stack([est[key] - y for p, _, est, y in cases if p == held])
            for held in people
        ]
        ave = np.stack([np.abs(e).mean(axis=0) for e in diffs])
        mean = np.array([e.mean(axis=(0, 1)) for e in diffs])
        by_method[key] = ave.mean(axis=1)
        same(stats["mae"], ave.mean(axis=(0, 1)))
        same(stats["bias"], mean.mean(axis=0))
        if "time" in stats:
            same(stats["time"], ave.mean(axis=0))
    for k, v in by_method.items():
        if k == summary["baseline"]:
            continue
        change = v - by_method[summary["baseline"]]
        row = summary["methods"][k]
        pair = row.get("paired", row)
        same(pair["improved"], (change < 0).sum(axis=0))
        same(pair["delta"], change.mean(axis=0))
        if "paired" in row:
            rng = np.random.default_rng(271004)
            samples = rng.choice(change, len(change) * 10000, axis=0).reshape(
                10000, len(change), 5
            )
            bounds = np.percentile(samples.mean(axis=1), [2.5, 97.5], axis=0)
            same(bounds[0], pair["low"])
            same(bounds[1], pair["high"])
    for kind, target in summary.get("byTask", {}).items():
        score([t for t in cases if t[1] == kind], target)


def same(a, b):
    if not np.allclose(a, b, atol=5.01e-7, rtol=0):
        raise ValueError("Mismatch at report precision")


def check(folder):
    scores = json.loads((HERE / "effort_results.json").read_text())
    fit = json.loads((HERE / "effort_fit.json").read_text())
    refs, rows = recount(folder)
    table, full, gain = prepare(refs, rows)
    for k, x in table.items():
        np.testing.assert_allclose(fit["actions"][str(k)], x, atol=2e-10, rtol=0)
    for k, x in regress(full, gain).items():
        np.testing.assert_allclose(fit["matrix"][k], x, atol=2e-10, rtol=0)
    print("Checked deployment references, gains and three ridge fits", flush=True)
    keys = (
        "switch",
        "feedback",
        "steady",
        "steadyFeedback",
        "transfer",
        "transferFeedback",
    )
    pool = {k: [] for k in keys}
    for p in range(1, 11):
        for task in [None, *sorted({r[1] for r in rows if r[0] == p and not r[4]})]:
            _, cases, h = prepare(refs, rows, p, task)
            fitted = regress(cases, h)
            for v in cases:
                if v["train"] or (task and v["control"]):
                    continue
                i = 4 if task else 2 if v["control"] else 0
                for j, readings in enumerate(replay(v, fitted)):
                    pool[keys[i + j]].append((p, v["task"], readings, v["y"][j * 2 :]))
    for key, items in pool.items():
        score(items, scores[key])
        print(key, "verified", len(items), "cases")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    check(parser.parse_args().folder)

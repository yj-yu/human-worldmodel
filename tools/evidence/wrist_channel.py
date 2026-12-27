"""Cross-action audit of two CeTI-Age calibration releases.

See WRIST_CHANNEL_PROTOCOL.md. Tables describe signals in this release
only. Individual observations and coefficients never leave memory.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

from tools.evidence import finger_goal as g

OUTPUT = g.HERE / "wrist_channel.json"
TOL = 1e-6
FORMS = ("linear", "absolute", "square")
LABELS = (
    "thumb CMC",
    "thumb MCP",
    "thumb IP",
    "thumb abduction",
    "index MCP",
    "index PIP",
    "index DIP",
    "middle MCP",
    "middle PIP",
    "middle DIP",
    "middle-index spread",
    "ring MCP",
    "ring PIP",
    "ring DIP",
    "ring-middle spread",
    "little MCP",
    "little PIP",
    "little DIP",
    "little-ring spread",
    "palm arch",
    "wrist pitch",
    "wrist yaw",
)


def predictors(x):
    return np.stack((x, np.abs(x), x * x))


def fit(x, y):
    features = predictors(x)
    denom = (features * features).sum(axis=1)
    if np.any(denom == 0):
        raise ValueError("Non-identifiable training scale")
    return (features * y).sum(axis=1) / denom


def residual(x, y, scale):
    return np.abs(predictors(x) * scale[:, None, :] - y)


def paired(archive, checks):
    """Read matching trials including tails, then apply the main exclusion rule."""
    with archive.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != g.SHA:
            raise ValueError("Unexpected CeTI-Age archive")
    with zipfile.ZipFile(archive) as z:
        names = z.namelist()
        if len(names) != len(set(names)):
            raise ValueError("Duplicate path")
        names = set(names)
        codes = defaultdict(list)
        copies = Counter()
        participants = defaultdict(set)
        for name in sorted(names):
            match = re.fullmatch(
                r"Data/(S[0-9]+)/kinem_recalibrated/([ABC][0-9]+)_ex.*\.csv", name
            )
            if not match:
                continue
            person, key = match.groups()
            if key not in g.ACTIONS:
                raise ValueError("Unexpected action code")
            checks["recalibrated_files"] += 1
            data = z.read(name)
            y = g.checked_trial(data, g.duration(key))
            if y is None:
                checks["invalid_recalibrated"] += 1
                continue
            sha = hashlib.sha256(data).digest()
            sig = hashlib.sha256((y + 0.0).tobytes()).digest()
            copies[sha] += 1
            participants[sig].add(person)
            raw = name.replace("kinem_recalibrated/", "kinem/").replace(
                "-recalibrated-", "-"
            )
            if raw not in names:
                checks["no_offset_match"] += 1
                continue
            codes[person].append((key, raw, y, sha, sig))
        for person, entries in codes.items():
            paired_trials = defaultdict(list)
            for key, raw, y, sha, sig in entries:
                if copies[sha] > 1 or len(participants[sig]) > 1:
                    checks["duplicates"] += 1
                    continue
                x = g.checked_trial(z.read(raw), g.duration(key))
                if x is None:
                    checks["invalid_offset"] += 1
                    continue
                paired_trials[key].append((x, y))
            if set(paired_trials) != set(g.ACTIONS):
                checks["incomplete_people"] += 1
                continue
            yield paired_trials


def audit(people):
    n = len(LABELS)
    max_res = np.zeros((3, n))
    err_sum = np.zeros_like(max_res)
    exact_frames = np.zeros_like(max_res, dtype=np.int64)
    exact_people = np.zeros_like(exact_frames)
    signs = np.zeros((4, n), dtype=np.int64)
    scales = []
    count = Counter()
    families = defaultdict(Counter)
    for person in people:
        a, b = zip(*(trial for k in g.WRIST for trial in person[k]), strict=True)
        x, y = np.concatenate(a), np.concatenate(b)
        count["training_trials"] += len(a)
        count["training_frames"] += len(x)
        count["people"] += 1
        model = fit(x, y)
        scales.append(model)
        worst = np.zeros_like(max_res)
        local = np.zeros((3, n), dtype=np.int64)
        for k in g.ACTIONS:
            if k in g.WRIST:
                continue
            u, v = zip(*person[k], strict=True)
            x, y = np.concatenate(u), np.concatenate(v)
            count["test_trials"] += len(u)
            count["test_frames"] += len(x)
            errors = residual(x, y, model)
            worst = np.maximum(worst, errors.max(axis=1))
            err_sum += errors.sum(axis=1)
            exact_frames += (errors <= TOL).sum(axis=1)
            local += np.stack(
                [(x < 0).sum(axis=0), (x > 0).sum(axis=0), (y < 0).sum(axis=0)]
            )
            part = families[k[0]]
            part["trials"] += len(u)
            part["frames"] += len(x)
            part["pitch_pass_frames"] += int((errors[2, :, 20] <= TOL).sum())
            part["pitch_negative_before"] += int((x[:, 20] < 0).sum())
            part["pitch_negative_after"] += int((y[:, 20] < 0).sum())
        signs[:3] += local
        signs[3] += (local[0] > 0) & (local[1] > 0) & (local[2] == 0)
        exact_people += worst <= TOL
        max_res = np.maximum(max_res, worst)
    if not scales:
        raise ValueError("No complete observations")
    pooled = np.stack(scales)

    def metrics(c, j):
        maximum = max_res[c, j]
        return {
            "max_error": float(f"{maximum:.8g}"),
            "mean_error": float(f"{err_sum[c, j] / count['test_frames']:.8g}"),
            "within_tolerance_frames": int(exact_frames[c, j]),
            "within_tolerance_people": int(exact_people[c, j]),
            "distinct_scales": len(np.unique(pooled[:, c, j].round(8))),
        }

    def channel(j, label):
        return {
            "channel": j + 1,
            "name": label,
            "negative_offset": int(signs[0, j]),
            "positive_offset": int(signs[1, j]),
            "negative_recalibrated": int(signs[2, j]),
            "people_both_to_nonnegative": int(signs[3, j]),
            **{name: metrics(c, j) for c, name in enumerate(FORMS)},
        }

    return {
        "tolerance_degrees": TOL,
        "counts": dict(count),
        "test_families": dict(families),
        "channels": [channel(j, label) for j, label in enumerate(LABELS)],
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive", type=Path)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    counts = Counter(
        dict.fromkeys(
            (
                "recalibrated_files",
                "duplicates",
                "invalid_recalibrated",
                "no_offset_match",
                "invalid_offset",
                "incomplete_people",
            ),
            0,
        )
    )
    report = audit(paired(args.archive, counts))
    report["quality"] = dict(counts)
    if report["counts"]["people"] != 63:
        raise ValueError("Missing people")
    doc = json.dumps(report, indent=2, allow_nan=False) + "\n"
    print(report["counts"], counts)
    if args.check:
        if OUTPUT.read_text(encoding="utf-8") != doc:
            raise SystemExit("Stale report")
    else:
        OUTPUT.write_text(doc, encoding="utf-8")


if __name__ == "__main__":
    main()

"""Independent reconstruction of sagittal power and every personal holdout.

Uses the shared file digest guard. Array extraction, timing, derivatives,
calibration, integration and uncertainty calculations are independent.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import joint_power_score as published
else:
    import joint_power_score as published


def equal(x, y):
    np.testing.assert_allclose(x, y, rtol=1e-11, atol=1e-11)


def velocity(theta, seconds):
    # Average the rates of the two incident segments in the interior.
    slope = (
        np.diff(theta, axis=-1)
        * (np.pi / 180)
        * 149
        / np.asarray(seconds)[..., None, None]
    )
    return np.concatenate(
        [slope[..., :1], 0.5 * (slope[..., 1:] + slope[..., :-1]), slope[..., -1:]],
        axis=-1,
    )


def extract(archive, meta):
    field_counts = np.zeros((2, 5), int)
    deriv = []
    minus = []
    cosine = [[], []]
    aligned = [[], []]
    reversed_error = [[], []]
    with published.d.source.source(archive) as f:
        for person in f["Normalized"].values():
            primary = {}
            alt = {}
            for k, speed in enumerate(["s0x8", "s1", "s1x2"]):
                for grade, label in zip(
                    [-10, -5, 0, 5, 10], ["in10", "in5", "i0", "i5", "i10"], strict=True
                ):
                    ref = person[f"Walk/{speed}/{label}"]
                    meta0 = ref["events/StrideDetails"][()]
                    seconds = (meta0[1] - meta0[0]) * 0.01

                    def read(group, code, r=ref):
                        return np.stack(
                            [
                                r[f"{group}/{key}{code}"][()][:, 0]
                                for key in ["Hip", "Knee", "Ankle"]
                            ],
                            axis=1,
                        )

                    angle = read("jointAngles", "Angles")
                    moment = read("jointMoments", "Moment")
                    supplied = read("jointPowers", "Power")
                    derived = velocity(angle, seconds) * moment
                    j = int(abs(grade) == 5)
                    complete = np.isfinite(derived).all((1, 2))
                    zero = np.all(supplied == 0, axis=(1, 2))
                    kept = complete & ~zero
                    assert np.allclose(meta0[2], seconds * 100)
                    assert kept.sum() + np.sum(complete & zero) == complete.sum()
                    assert np.isfinite(supplied[kept]).all()
                    assert np.all(np.linalg.norm(derived[zero & complete], axis=-1) > 0)
                    field_counts[j] += np.array(
                        [
                            len(seconds),
                            complete.sum(),
                            np.sum(zero & complete),
                            kept.sum(),
                            np.sum(~complete),
                        ]
                    )
                    a, b = derived[kept, :, 1:-1], supplied[kept, :, 1:-1]
                    cosine[j].append(
                        (a * b).sum(2) / np.sqrt(np.sum(a * a, 2) * np.sum(b * b, 2))
                    )
                    aligned[j].append(abs(a - b).mean(2))
                    reversed_error[j].append(abs(a + b).mean(2))
                    for dataset, mask, power in (
                        (primary, complete, derived),
                        (alt, kept, -supplied),
                    ):
                        if mask.sum() < 3:
                            continue
                        dataset[k, grade] = tuple(
                            np.percentile(x[mask], 50, axis=0)
                            for x in (power, seconds, angle, moment)
                        )
            assert len(primary) == 15
            deriv.append(primary)
            if len(alt) == 15:
                minus.append(alt)
    for j, key in enumerate(("inputs", "withheld")):
        a = meta[key]
        equal(
            field_counts[j],
            [a[k] for k in ("input", "included", "allZero", "nonzero", "rejected")],
        )
        cc = np.concatenate(cosine[j])
        equal(np.percentile(cc, [0, 50, 100], axis=0), a["cosine"])
        equal((cc < 0).sum(0), a["negativeByJoint"])
        equal(np.concatenate(aligned[j]).mean(0), a["directMAE"])
        equal(np.concatenate(reversed_error[j]).mean(0), a["oppositeMAE"])
    assert len(minus) == meta["completePowerPeople"]
    return deriv, minus


def bench(train, speed, grade):
    # q[0] power, q[1] duration, q[2] angles, q[3] moments
    return [
        np.mean(x, axis=0) for x in zip(*(z[speed, grade] for z in train), strict=True)
    ]


def weights(train, direction):
    # Three independent regressions with no intercept, fit by least squares.
    pairs = []
    for k in range(3):
        level = bench(train, k, 0)[0]
        far = bench(train, k, direction * 10)[0]
        for z in train:
            pairs.append(np.stack([z[k, 0][0] - level, z[k, 10 * direction][0] - far]))
    result = []
    for j in range(3):
        x, y = np.concatenate([q[:, j] for q in pairs], axis=1)
        coefficient = np.linalg.lstsq(x[:, None], y, rcond=None)[0].item()
        result.append(0.5 + 0.5 * min(max(0.0, coefficient), 1.0))
    return np.asarray(result)[:, None]


def bootstrap(x, expected):
    means = np.random.default_rng(71101).choice(x, size=(10000, len(x))).mean(axis=1)
    equal(np.percentile(means, [2.5, 97.5]), [expected["low"], expected["high"]])
    equal(x.mean(), expected["delta"])
    assert (x < 0).sum() == expected["improved"] and len(x) == expected["people"]


def work(y, t):
    parts = np.stack([np.where(y > 0, y, 0), np.where(y < 0, -y, 0)], axis=-1)
    scale = np.ones(150)
    scale[[0, -1]] = 0.5
    return np.einsum("jti,t->ji", parts, scale) * t / 149


def confirm(subjects, ref):
    n = len(subjects)
    assert ref["people"] == n
    errors = {k: [] for k in ref["metrics"]}
    integral = {k: [] for k in errors}
    means = []
    misassigned = []
    for i, person in enumerate(subjects):
        train = [z for j, z in enumerate(subjects) if i != j]
        for direction in (-1, 1):
            coef = weights(train, direction)
            means.append(coef)
            for k in range(3):
                y, t = person[k, 5 * direction][:2]
                level = bench(train, k, 0)
                steep = bench(train, k, 10 * direction)
                mid, dt, joint, moment = [
                    0.5 * (x + z) for x, z in zip(level, steep, strict=True)
                ]
                calibration = person[k, 0][0]
                paths = {
                    "level": level[0],
                    "midpoint": mid,
                    "mechanics": velocity(joint, dt) * moment,
                    "own": calibration,
                    "transfer": calibration + (mid - level[0]),
                    "learned": (1.0 - coef) * level[0]
                    + coef * calibration
                    + mid
                    - level[0],
                }
                for key, p in paths.items():
                    errors[key].append(abs(p - y).mean(1))
                    integral[key].append(
                        [abs(work(p, td) - work(y, t)).mean(0) for td in (t, dt)]
                    )
                misassigned.append(
                    np.mean(
                        [
                            abs(mid + (z[k, 0][0] - level[0]) * coef - y).mean()
                            for z in train
                        ]
                    )
                )
    all_person = {}
    equal(np.asarray(means).reshape(n, 2, 3).mean(0), ref["meanRetention"])
    for k, rows in errors.items():
        stats = ref["metrics"][k]
        per_case = np.asarray(rows).reshape(n, 2, 3, 3)
        all_person[k] = per_case.mean((1, 2, 3))
        equal(per_case.mean(0).swapaxes(0, 1), stats["profile"])
        equal(per_case.mean(), stats["mae"])
        equal(
            np.mean(integral[k], axis=0),
            [stats["work"], stats["workWithPredictedTime"]],
        )
    for k, estimate in ref["vsMidpoint"].items():
        a, b = {
            "learnedVsTransfer": ("learned", "transfer"),
            "midpointVsLevel": ("midpoint", "level"),
        }.get(k, (k, "midpoint"))
        bootstrap(all_person[a] - all_person[b], estimate)
    baseline = np.reshape(misassigned, (n, 6)).mean(1)
    eq = ref["identity"]["one"]
    equal(baseline.mean(), eq["other"])
    bootstrap(all_person["learned"] - baseline, eq["contrast"])
    own = []
    other = []
    for i, receiver in enumerate(subjects):
        a = []
        b = []
        for j, donor in enumerate(subjects):
            if j == i:
                continue
            train = [z for ix, z in enumerate(subjects) if ix not in (i, j)]
            for direction in (-1, 1):
                coef = weights(train, direction)
                for k in range(3):
                    level = bench(train, k, 0)[0]
                    mid = 0.5 * (level + bench(train, k, direction * 10)[0])
                    y = receiver[k, direction * 5][0]
                    a.append(np.mean(abs((receiver[k, 0][0] - level) * coef + mid - y)))
                    b.append(np.mean(abs((donor[k, 0][0] - level) * coef + mid - y)))
        own.append(np.mean(a))
        other.append(np.mean(b))
    q = ref["identity"]["two"]
    equal([np.mean(own), np.mean(other)], [q["own"], q["other"]])
    bootstrap(np.subtract(own, other), q["contrast"])
    print(n, "people verified", flush=True)


def verify(archive):
    result = json.loads(published.d.RESULT.read_bytes())
    source, subset = extract(archive, result["quality"])
    confirm(source, result["primary"])
    if len(subset) >= 5:
        confirm(subset, result["sensitivity"])
    for i, l in enumerate((-10, -5, 0, 5, 10)):
        curve = bench(source, 1, l)[0][2]
        equal(np.argmax(curve) / 149, result["diagnostic"]["peakPhase"][i])
        equal(np.max(curve), result["diagnostic"]["peakAnkle"][i])
        for s in range(3):
            terms = []
            for v in source:
                power, t = v[s, l][:2]
                parts = work(power, t)
                terms.append(parts[:, 0].sum() - parts[:, 1].sum())
            equal(np.mean(terms), result["diagnostic"]["netWork"][s][i])
    print("Independent joint power, transfer, assignment and work checks passed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    verify(parser.parse_args().archive)

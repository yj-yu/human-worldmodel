"""Step responses and predictor families after the alignment audit.

Analysis decisions follow PUPIL_TRANSFER.md. Offsets and event tests are
exploratory and these signals do not drive the browser character.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import pupil as p
    from . import pupil_alignment as align
    from . import pupil_timing as time
else:
    import pupil as p
    import pupil_alignment as align
    import pupil_timing as time

REPORT = Path(__file__).with_suffix(".json")
REP = 2000


def columns(v, kind):
    if kind == "linear":
        return p.design(v, "photopic")[:, :4]
    if kind == "medi":
        return p.design(v[:, [0, 1, 3, 2]], "photopic")
    return p.design(v, kind)


def errors(train, test, kind, lag):
    if kind == "watson":
        return [p.watson(b[:, lag + 5, 2], b[:, lag + 5, 1]) - b[:, 0, 0] for b in test]
    table = np.vstack(train)[:, lag + 5, :]
    x = columns(table, kind)
    w = np.repeat([1 / len(b) for b in train], list(map(len, train)))
    # A separate solve with augmented rows also checks the normal equations.
    penalty = np.sqrt(p.PENALTY) * np.eye(x.shape[1])[1:]
    inputs = np.vstack([x * np.sqrt(w[:, None]), penalty])
    target = np.r_[table[:, 0] * np.sqrt(w), np.zeros(len(penalty))]
    beta = np.linalg.lstsq(inputs, target, rcond=None)[0].round(10)
    return [
        np.clip(columns(b[:, lag + 5, :], kind) @ beta, 1.0, 9.0) - b[:, 0, 0]
        for b in test
    ]


def models(train, test, optical=True):
    result = {
        "development": len(train),
        "people": len(test),
        "rows": sum(map(len, test)),
    }
    for kind in ["linear", "photopic", "medi", "static", "watson"]:
        if kind == "watson" and not optical:
            continue
        checked = (
            test if kind != "watson" else [b for b in test if 20 <= b[0, 0, 1] <= 80]
        )
        result[kind] = entry = {"people": len(checked), "rows": sum(map(len, checked))}
        mse = {}
        for lag in (0, -4):
            residual = errors(train, checked, kind, lag)
            mse[lag] = v = np.array([np.mean(e**2) for e in residual])
            entry[str(lag)] = {
                "mae": float(np.mean([np.abs(e).mean() for e in residual])),
                "bias": float(np.mean([e.mean() for e in residual])),
                "mse": float(v.mean()),
            }
        entry["difference"] = p.paired(mse[-4] - mse[0])
    return result


def events(runs):
    """t0 is defined by the jump in lux alone. x contains log10(lux), y is -D."""
    pairs = []
    for v in runs:
        for i in range(1, len(v) - 4):
            x, y = v[i - 1 : i + 5].T
            if not np.isfinite(x).all() or abs(x[1] - x[0]) + 1e-12 < np.log10(2):
                continue
            sign = np.sign(x[1] - x[0])
            isolated = np.max(np.abs(x[2:] - x[1])) <= np.log10(1.5) + 1e-12
            pairs.append([sign, isolated, sign * (y[1] - y[0]), sign * (y[5] - y[4])])
    return np.asarray(pairs).reshape(-1, 4)


def event_summary(blocks):
    result = {}
    changes = [events(person) for person in blocks]
    for sign, name in [(1, "rise"), (-1, "fall")]:
        result[name] = {}
        for isolated, label in [(False, "all"), (True, "isolated")]:
            matched = []
            candidates = 0
            count = 0
            for seq in changes:
                use = seq[seq[:, 0] == sign]
                if isolated:
                    use = use[use[:, 1] == 1]
                candidates += len(use)
                eligible = use[np.isfinite(use[:, 2:]).all(axis=1)]
                if len(eligible):
                    matched.append(eligible[:, 2:].mean(axis=0))
                    count += len(eligible)
            result[name][label] = cell = {
                "people": len(matched),
                "events": count,
                "candidates": candidates,
            }
            if len(matched) >= 5:
                now, later = np.array(matched).T
                # Larger direction-adjusted change means pupil motion in the
                # expected direction. Do not expose individual event summaries.
                diff = later - now
                interval = p.paired(diff)["interval"]
                cell.update(
                    same=float(now.mean()),
                    after_four=float(later.mean()),
                    difference=float(diff.mean()),
                    interval=interval,
                    larger=int((diff > 0).sum()),
                )
    return result


def vote_table(signal, radius=14):
    """All integer rotations of an already differenced or level series.

    Entry j is a right rotation by j. The matched endpoints for each lag
    still lie strictly inside the original interval. Rotate the missing
    mask with light. The pupil series and its own mask stay in place.
    """
    n = len(signal)
    result = np.full((n, 2 * radius + 1), np.nan)
    if n < 7:
        return result
    x, y = signal.T
    rotated = x[(np.arange(n)[None, :] - np.arange(n)[:, None]) % n]
    for k in range(-radius, radius + 1):
        length = n - abs(k)
        if length < 7:
            continue
        t = max(0, -k)
        lamp = rotated[:, t + k : t + k + length]
        eye = y[t : t + length]
        ok = np.isfinite(lamp + eye)
        counts = ok.sum(axis=1)
        m = np.maximum(counts, 1)
        a, b = np.where(ok, lamp, 0), np.where(ok, eye, 0)
        u = ok * (a - (a.sum(axis=1) / m)[:, None])
        v = ok * (b - (b.sum(axis=1) / m)[:, None])
        norm = np.linalg.norm(u, axis=1) * np.linalg.norm(v, axis=1)
        select = (norm > 1e-12) & (counts >= 7)
        result[select, k + radius] = (u * v).sum(axis=1)[select] / norm[select]
    return result


def controls(blocks, difference):
    rng = np.random.default_rng(104831)
    matched = 0
    counted = 0
    simulated = np.zeros(REP, dtype=int)
    for runs in blocks:
        seq = max(runs, key=len)
        data = np.diff(seq, axis=0) if difference else seq
        if len(data) < 30:
            continue
        table = vote_table(data)
        valid = np.isfinite(table).any(axis=1)
        score = np.where(np.isfinite(table), table, -np.inf)
        tied = (
            np.isclose(score, score.max(axis=1)[:, None], rtol=0, atol=1e-12).sum(
                axis=1
            )
            != 1
        )
        hit = valid & ~tied & np.isin(score.argmax(axis=1) - 14, [-5, -4])
        if not valid[0]:
            continue
        matched += int(hit[0])
        counted += 1
        indexes = rng.integers(15, len(data) - 15 + 1, size=REP)
        simulated += hit[indexes]
    return {
        "people": counted,
        "observed": matched,
        "rotations": REP,
        "random_min_p025_median_p975_max": np.percentile(
            simulated, [0, 2.5, 50, 97.5, 100]
        ).tolist(),
    }


def analyse(path):
    rows, train, test = p.load(path)
    bad, _ = align.gaps(path)

    def sample(keys, phase):
        return align.windows(rows, keys, phase, bad, -5, 0)

    result = {"source": p.DIGEST}
    training = sample(train, "Field")
    for phase in ("Field", "Lab"):
        blocks = time.segments(rows, train + test, phase, bad)
        held = sample(test, phase)
        result[phase] = {
            "models": models(training, held),
            "changes": event_summary(blocks),
        }
        if phase == "Lab":
            result[phase]["local"] = models(sample(train, phase), held, optical=False)
        else:
            result[phase]["rotated"] = {
                "levels": controls(blocks, False),
                "changes": controls(blocks, True),
            }
    return p.tidy(result)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    report = analyse(args.csv)
    p.save(REPORT, report, args.check)
    for key in ("Field", "Lab"):
        table = report[key]
        for row in ("models", "local"):
            if row not in table:
                continue
            print(key, row)
            for k, v in table[row].items():
                if isinstance(v, dict):
                    print(k, v["0"]["mae"], v["-4"]["mae"], v["difference"]["mean"])
        print(key, table["changes"])
    print(report["Field"]["rotated"])

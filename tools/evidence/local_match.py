"""Exchange equally trained corrections within a held-out fold at a time."""

from __future__ import annotations

import argparse
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import local_study as study
else:
    import local_study as study

sim = study.sim
PLAN = "e606faffd94e6840a59826adf28db88a1745899a"
EARLIER = "5fc15da931926084c38737468311ca1b62873bb8c17075fb1c9f23639596a279"
OUTPUT = Path(__file__).with_name("local_match_results.json")
PAIRS = (
    ("action", "exchange"),
    ("action", "context"),
    ("action", "fixed"),
    ("action", "donor_action"),
    ("context", "donor_context"),
    ("action", "last_five"),
)
COSTS = (
    "fixed",
    "action",
    "context",
    "exchange",
    "donor_action",
    "donor_context",
    "last_five",
    "bound",
)


@dataclass(frozen=True)
class Record:
    # Only the two coefficient vectors and the post-calibration test issues.
    context: np.ndarray
    action: np.ndarray
    design: np.ndarray
    base: np.ndarray
    target: np.ndarray

    @property
    def added(self):
        return self.action - self.context


def coefficients(x, z, width):
    xx = x[:, :width]
    gram = xx.T @ xx + 32 * np.eye(width)
    b = np.linalg.solve(gram, xx.T @ z)
    # Independent fit by augmented least squares on the same calibration pairs.
    inputs = np.vstack((xx, np.sqrt(32) * np.eye(width)))
    result = np.linalg.lstsq(inputs, np.r_[z, np.zeros(width)], rcond=None)[0]
    if not np.allclose(b, result, atol=1e-10, rtol=0):
        raise ValueError("Least squares disagreement")
    return np.pad(b, (0, 11 - width))


def prepare(stream, n, meal):
    v = sim.features(stream, 0, 0)
    known = np.isfinite(v.target)
    ids = np.flatnonzero(known)[:n]
    if n < 1 or len(ids) < n:
        return None
    stop = v.step[ids[-1]] + 6
    test = known & (v.step >= max(sim.s.DAY, stop))
    if meal:
        test &= stream.exposure[:, 0] * 50 >= 10 - 1e-5
    if not test.any():
        return None
    if test[ids].any() or stop > v.step[test].min():
        raise ValueError("Outcome not yet available")
    y = ((v.target[ids] - v.frozen[ids]) / 20).clip(-2, 2)
    x = v.design[ids]
    return Record(
        coefficients(x, y, 6),
        coefficients(x, y, 11),
        v.design[test],
        v.frozen[test],
        v.target[test],
    )


def predict(row, beta):
    return row.base + 20 * (row.design @ beta).clip(-1, 1)


def costs(a, b):
    own = predict(a, a.action)
    baseline = predict(a, a.context)
    donor = predict(a, a.context + b.added)
    use_only = np.r_[a.action[:6], b.action[6:]]
    return np.array(
        [
            abs(a.base - a.target).mean(),
            abs(own - a.target).mean(),
            abs(baseline - a.target).mean(),
            abs(donor - a.target).mean(),
            abs(predict(a, b.action) - a.target).mean(),
            abs(predict(a, b.context) - a.target).mean(),
            abs(predict(a, use_only) - a.target).mean(),
            abs(donor - own).mean(),
        ]
    )


def matrix(records):
    n = len(records)
    values = np.zeros((n, n, len(COSTS)))
    common = np.zeros(n)
    for i, recipient in enumerate(records):
        donor_means = [
            np.mean([r.added for r in group], axis=0)
            for j, group in enumerate(records)
            if i != j
        ]
        mean_delta = np.mean(donor_means, axis=0)
        size = sum(len(r.target) for r in recipient)
        for a in recipient:
            common[i] += abs(predict(a, a.context + mean_delta) - a.target).sum() / size
            for j, donor in enumerate(records):
                if i == j:
                    continue
                for b in donor:
                    values[i, j] += costs(a, b) * (len(a.target) / size) / len(donor)
    return values, common


def direct(records):
    """Independently pool issues within each owner and average over other people."""
    result = []
    for i, recipient in enumerate(records):
        by_donor = []
        for j, group in enumerate(records):
            if i == j:
                continue
            cells = []
            for b in group:
                episodes = []
                for a in recipient:
                    betas = np.stack(
                        [
                            np.zeros(11),
                            a.action,
                            a.context,
                            a.context + b.action - b.context,
                            b.action,
                            b.context,
                            np.concatenate([a.action[:6], b.action[6:]]),
                        ]
                    )
                    response = 20 * (betas @ a.design.T).clip(-1, 1)
                    errors = np.abs(response + a.base - a.target)
                    episodes.append(
                        np.vstack([errors, np.abs(response[1] - response[3])])
                    )
                cells.append(np.concatenate(episodes, axis=1).mean(1))
            by_donor.append(np.mean(cells, axis=0))
        result.append(np.mean(by_donor, axis=0))
    return np.array(result)


def resample(matrix, rng):
    n = len(matrix)
    if n < 2 or (matrix[np.arange(n), np.arange(n)] != 0).any():
        raise ValueError("Self as donor")
    w = np.zeros((10001, n), dtype=int)
    w[0] = 1
    ids = rng.integers(n, size=(10000, n))
    np.add.at(w[1:], (np.arange(10000)[:, None], ids), 1)
    used = w.max(1) < n
    out = []
    for k in range(len(COSTS)):
        donors = (w @ matrix[:, :, k].T) / np.maximum(1, n - w)
        out.append((w * donors).sum(1))
    return used, np.column_stack(out)


def score(streams, n, meal, external):
    sites = defaultdict(lambda: defaultdict(list))
    for stream in streams:
        row = prepare(stream, n, meal)
        if row is not None:
            k = 7 if external else stream.person % 7
            if not external and not sim.s.m.split(np.array([stream.person]), k)[2][0]:
                raise ValueError("Wrong fold")
            sites[k][stream.person].append(row)
    records = [
        [rows for _, rows in sorted(site.items())]
        for _, site in sorted(sites.items())
        if len(site) > 1
    ]
    people = sum(map(len, records))
    result = {
        "people": people,
        "groups": len(records),
        "singleton_groups": sum(len(site) == 1 for site in sites.values()),
        "recordings": sum(len(rows) for group in records for rows in group),
        "issues": sum(
            len(row.target) for group in records for rows in group for row in rows
        ),
        "pairs": sum(len(group) * (len(group) - 1) for group in records),
    }
    if people < 10:
        return result

    rng = np.random.default_rng(60851 + int(external))
    valid = np.ones(10001, dtype=bool)
    sampled = np.zeros((10001, len(COSTS)))
    checks = []
    common = 0.0
    for group in records:
        costs, mean = matrix(group)
        checks.append(direct(group))
        common += sum(mean)
        ok, totals = resample(costs, rng)
        valid &= ok
        sampled += totals
    result["discarded"] = int((~valid).sum())
    values = sampled[valid] / people
    if len(values) < 2:
        raise ValueError("No bootstrap draws with other donors")
    direct_scores = np.concatenate(checks)
    if not np.allclose(values[0], direct_scores.mean(0), atol=1e-10, rtol=0):
        raise ValueError("Mismatch in direct estimate")
    scores = dict(zip(COSTS, values.T, strict=True))
    diff = scores["action"] - scores["exchange"]
    if (np.abs(diff) > scores["bound"] + 1e-10).any():
        raise ValueError("Pairwise distance bound")
    result["mean_impact"] = float(scores["bound"][0])
    result["mae"] = {k: float(z[0]) for k, z in scores.items() if k != "bound"}
    result["mae"]["common"] = float(common / people)
    result["paired"] = {}
    for a, b in PAIRS:
        change = scores[a] - scores[b]
        raw = direct_scores[:, COSTS.index(a)] - direct_scores[:, COSTS.index(b)]
        result["paired"][a + "-" + b] = {
            "mean": float(change[0]),
            "improved": int((raw < 0).sum()),
            "interval": np.percentile(change[1:], [2.5, 97.5]).tolist(),
        }
    return result


def run(brno, duke, fits):
    if sim.s.digest(study.OUTPUT) != EARLIER:
        raise ValueError("Parent analysis changed")
    report = {"protocol": PLAN, "parent": EARLIER, "model": study.source.PIN}
    for site, source in (("brno", brno), ("duke", duke)):
        external = site == "duke"
        streams = tuple(sim.dataset(source, fits, external))
        report[site] = {}
        for n in (96, 48, 192):
            group = report[site][str(n)] = {}
            for subset in ("meal", "all"):
                z = score(streams, n, subset == "meal", external)
                group[subset] = z
                print(
                    site,
                    n,
                    subset,
                    z["people"],
                    z["issues"],
                    z.get("paired", {}).get("action-exchange"),
                    flush=True,
                )
    return report


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    for item in ("brno", "duke", "fits"):
        p.add_argument(item, type=Path)
    group = p.add_mutually_exclusive_group()
    group.add_argument("--check", action="store_true")
    group.add_argument("--write", action="store_true")
    args = p.parse_args()
    data = study.render(run(args.brno, args.duke, args.fits))
    if args.write:
        OUTPUT.write_text(data)
    if args.check and OUTPUT.read_text() != data:
        raise ValueError("Exchange changed")

"""Exchange only the part of a predicted difference that is odd in the recipe swap."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import arrival_pair_study as study
else:
    import arrival_pair_study as study

PROTOCOL = "0c221b37a6f4965748b4e90d1c0f79b766a2a292"
OUTPUT = Path(__file__).with_name("arrival_match_results.json")
BOOT = 10000
SEED = 60832


def samples(n: int, size: int = BOOT):
    """One row of unit weights, then the bootstrap frequency of each identity."""
    rng = np.random.default_rng(SEED)
    ids = rng.integers(n, size=(size, n))
    counts = np.zeros((size + 1, n), dtype=np.int64)
    counts[0] = 1
    np.add.at(counts[1:], (np.arange(size)[:, None], ids), 1)
    keep = counts.max(axis=1) < n
    return counts[keep], int((~keep).sum())


def paths(pair, path):
    from_device, to_device = zip(*study.PATHS[path], strict=True)
    r = study.diff(pair.forecasts["reported"])[:, from_device]
    x = study.diff(pair.forecasts["exchanged"])[:, from_device]
    y = study.diff(pair.targets)[:, to_device]
    h, c = (r + x) / 2, (r - x) / 2
    if any(z.ndim != 2 or not np.isfinite(z).all() for z in (y, h, c)):
        raise ValueError("Invalid recipe comparison")
    if not np.allclose(r, h + c, atol=1e-10, rtol=0):
        raise ValueError("Component mismatch")
    return h, c, y


def estimates(h, c, y, samples):
    """Each recipient keeps their two histories. Exclude all copies of that person."""
    n, d = c.shape
    if h.shape != (n, d) or y.shape != (n, d) or samples.shape[1] != n:
        raise ValueError("Incompatible paths")
    if (samples < 0).any() or (samples.sum(axis=1) != n).any():
        raise ValueError("Invalid participant weights")
    weights = samples.astype(float)
    count = n - weights
    if (count < 1).any():
        raise ValueError("No other donor available")

    def without_recipient(values):
        # Rows of samples, recipients, then device paths.
        return ((weights @ values)[:, None, :] - weights[:, :, None] * values) / count[
            :, :, None
        ]

    def mean_error(error):
        return (weights * np.abs(error).mean(axis=-1)).sum(axis=-1) / n

    def exchanged(cost):
        # Retain a common donor for both devices. Row i receives from column j.
        cost = np.abs(cost).mean(axis=-1)
        np.fill_diagonal(cost, 0)
        donor_error = (weights @ cost.T) / count
        return (weights * donor_error).sum(axis=-1) / n

    h_error = h - y
    r_error = h_error + c
    result = {
        "matched": mean_error(r_error),
        "donor": exchanged(h_error[:, None, :] + c[None, :, :]),
        "common": mean_error(h_error + without_recipient(c)),
        "history": mean_error(h_error),
        "site_only": mean_error(y - without_recipient(y)),
        "site_matched": mean_error(r_error - without_recipient(r_error)),
        "site_history": mean_error(h_error - without_recipient(h_error)),
        "bound": exchanged(c[:, None, :] - c[None, :, :]),
    }
    if (np.abs(result["matched"] - result["donor"]) > result["bound"] + 1e-10).any():
        raise ValueError("Donor inequality violated")
    return result


def direct(h, c, y):
    """Check full point estimates with loops over actual recipients and donors."""
    errors = []
    for i in range(len(y)):
        others = [j for j in range(len(y)) if j != i]
        row = []
        for k in range(y.shape[1]):
            target = y[i, k]
            base = h[i, k]
            own = c[i, k]
            other = [c[j, k] for j in others]
            donor = [abs(base + v - target) for v in other]
            site = np.mean([y[j, k] for j in others])
            residual = [y[j, k] - h[j, k] for j in others]
            fit = [y[j, k] - h[j, k] - c[j, k] for j in others]
            row.append(
                {
                    "matched": abs(base + own - target),
                    "donor": np.mean(donor),
                    "common": abs(base + np.mean(other) - target),
                    "history": abs(base - target),
                    "site_only": abs(site - target),
                    "site_matched": abs(base + own + np.mean(fit) - target),
                    "site_history": abs(base + np.mean(residual) - target),
                    "bound": np.mean([abs(own - v) for v in other]),
                }
            )
        errors.append(row)
    return {
        name: np.mean([r[name] for row in errors for r in row]) for name in errors[0][0]
    }


def interval(values):
    lo, hi = np.percentile(values[1:], [2.5, 97.5])
    return {"estimate": float(values[0]), "lower": float(lo), "upper": float(hi)}


def report(pair, path, weights):
    h, c, y = paths(pair, path)
    result = estimates(h, c, y, weights)
    check = direct(h, c, y)
    if any(abs(check[k] - z[0]) > 1e-10 for k, z in result.items()):
        raise ValueError("Mismatch with direct calculation")
    change = c.mean(axis=1)
    return {
        "change": {
            "mean": float(change.mean()),
            "sd": float(change.std(ddof=1)),
            "min": float(change.min()),
            "max": float(change.max()),
        },
        "mae": {k: interval(z) for k, z in result.items() if k != "bound"},
        "mean_donor_distance": interval(result["bound"]),
        "matched_minus": {
            k: interval(result["matched"] - z)
            for k, z in result.items()
            if k not in ("bound", "matched")
        },
    }


def summarize(pair):
    n = len(pair.people)
    if n < 10:
        return {"people": n}
    weights, discarded = samples(n)
    return {
        "people": n,
        "discarded": discarded,
        "device": {path: report(pair, path, weights) for path in study.PATHS},
    }


def compare(records):
    results = {}
    for cut in study.model.CUT:
        answer = study.model.run(records.issues, cut)
        results[cut] = {
            study.data.NAMES[alt]: summarize(study.combine(records, answer, alt))
            for alt in (study.model.ALTS if cut == "guard" else [3])
        }
    return {
        "protocol": PROTOCOL,
        "parent": study.PROTOCOL,
        "model": study.PUBLIC_SHA256,
        "source": study.data.source.SHA,
        "samples": BOOT,
        "seed": SEED,
        "estimates": results,
    }


def show(report):
    for cut, groups in report["estimates"].items():
        for name, value in groups.items():
            print(cut, name, value["people"])
            if value["people"] < 10:
                continue
            for path in ("same", "switch"):
                z = value["device"][path]
                print(path, {k: round(a["estimate"], 4) for k, a in z["mae"].items()})
                for k in ("donor", "common"):
                    print(k, *(round(x, 5) for x in z["matched_minus"][k].values()))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    a = parser.parse_args()
    result = compare(study.data.dataset(a.archive))
    show(result)
    content = study.render(result)
    if a.write:
        OUTPUT.write_text(content)
    if a.check and OUTPUT.read_text() != content:
        raise ValueError("Component exchange results changed")

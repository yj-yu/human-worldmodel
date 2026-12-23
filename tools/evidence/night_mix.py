"""Rescore the sleep generator when only the cohort age mix is known.

Use local files as specified in NIGHT_MIX_PROTOCOL.md. Compare an average
of scores with the proper score of a mixture on the same forecast bank.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import night_reassign as study
else:
    import night_reassign as study

base = study.base
OUT = Path(__file__).with_name("night_mix_results.json")
MEASURES = ("energy_minutes", "switch_crps")


def components(x, y, blocks):
    """Return first terms and symmetric half spread by cue and block.

    x has axes cue, path, coordinate. Every two adjacent paths form an
    independent pair. Common random numbers are shared *across cues* only.
    """
    cues, n, width = x.shape
    if n % (2 * blocks) or y.shape != (width,) or not cues or not n:
        raise ValueError("Expected whole pairs and one observed vector")
    first = np.linalg.norm(x - y, axis=-1).reshape(cues, blocks, -1).mean(axis=2)
    # Gram products save the full cube of differences. All inputs here are
    # small multiples of a half minute or integer counts.
    a = np.ascontiguousarray(x[:, ::2].transpose(1, 0, 2))
    b = np.ascontiguousarray(x[:, 1::2].transpose(1, 0, 2))
    d = a @ b.transpose(0, 2, 1)
    d *= -2
    d += np.einsum("bcd,bcd->bc", a, a)[:, :, None]
    d += np.einsum("bcd,bcd->bc", b, b)[:, None, :]
    np.sqrt(d, out=d)
    spread = d.reshape(blocks, -1, cues, cues).mean(axis=1).transpose(1, 2, 0)
    return first, 0.25 * (spread + spread.swapaxes(0, 1))


def night_parts(banks, truth, blocks):
    rows = [base.masked(path, summary, truth) for path, summary in banks]
    y = rows[0]
    values = np.stack([x.times.reshape(len(x.times), -1) for x in rows])
    switches = np.stack([x.flips for x in rows]).astype(float)
    return {
        "energy_minutes": components(values, y.actual.ravel(), blocks),
        "switch_crps": components(switches[:, :, None], np.array([y.count]), blocks),
    }


def estimate(first, spread, own, boot):
    """Recipient averages are computed before any comparisons.

    own[i,a] is one if subject i supplies cue a. Resampling changes both
    the frequency of the person as a recipient and as a cue donor.
    """
    n, cues, blocks = first.shape
    if own.shape != (n, cues) or spread.shape != (n, cues, cues, blocks):
        raise ValueError("Shape mismatch")
    if not np.all(own.sum(axis=1) == 1) or not np.isin(own, [0, 1]).all():
        raise ValueError("Expected one assigned cue per person")
    w = own.mean(axis=0)
    diag = spread[:, np.arange(cues), np.arange(cues)]
    score = first - diag
    matched = np.einsum("ic,icb->ib", own, score)
    random = np.einsum("c,icb->ib", w, score)
    anonymous = np.einsum("c,icb->ib", w, first) - np.einsum(
        "c,d,icdb->ib", w, w, spread
    )
    delta = matched - anonymous
    draw = np.zeros((len(boot), n))
    np.add.at(draw, (np.arange(len(boot))[:, None], boot), 1 / n)
    freq = draw @ own
    left = np.sum((draw @ first.mean(axis=2)) * freq, axis=1)
    cross = (draw @ spread.mean(axis=3).reshape(n, -1)).reshape(len(draw), cues, cues)
    penalty = np.einsum("ij,ik,ijk->i", freq, freq, cross)
    difference = draw @ matched.mean(axis=1) - left + penalty
    return {
        "matched": float(matched.mean()),
        "random": float(random.mean()),
        "mixture": float(anonymous.mean()),
        "random_minus_mixture": float((random - anonymous).mean()),
        "matched_minus_mixture": float(delta.mean()),
        "interval": list(map(float, np.percentile(difference, [2.5, 97.5]))),
        "wins": int((delta.mean(axis=1) < 0).sum()),
        "mc_se": float(delta.mean(axis=0).std(ddof=1) / np.sqrt(blocks)),
    }


def cohort(nights, keys, parts, keep):
    mix = base.participants(nights, keep)
    age = study.cues(nights)
    ids = sorted({n.person for n, v in zip(nights, keep, strict=True) if v})
    own = np.eye(len(keys))[[keys.index(study.age.bucket(age[i])) for i in ids]]
    n = len(mix)
    draws = np.random.default_rng(4943).integers(n, size=(5000, n))

    def group(k, index):
        return np.tensordot(mix, np.stack([p[k][index] for p in parts]), axes=1)

    return {
        "people": n,
        "nights": sum(keep),
        "scores": {
            key: estimate(group(key, 0), group(key, 1), own, draws) for key in MEASURES
        },
    }


def report(directory):
    frozen = study.frozen()
    previous = json.loads(study.OUT.read_text())
    samples = {g: study.data.read(directory, g)[0] for g in ("home", "hospital")}
    u = np.random.default_rng(804377).random((study.data.SCORED, base.DRAWS))
    ages = sorted({study.age.bucket(n.age) for rows in samples.values() for n in rows})
    forecasts = {}
    for i, a in enumerate(ages):
        print("Age forecaster", i + 1, "of", len(ages), flush=True)
        path = study.age.generator(frozen, a).draws("memory", u)
        forecasts[a] = (path, base.allocation(path))
    out = {"paths": base.DRAWS, "fit": study.REF, "blocks": base.BLOCKS}
    for g, nights in samples.items():
        keys = sorted({study.age.bucket(x.age) for x in nights})
        banks = [forecasts[x] for x in keys]
        parts = []
        for i, n in enumerate(nights):
            if i % 10 == 0:
                print("Scoring", g, i + 1, "of", len(nights), flush=True)
            parts.append(night_parts(banks, n.stages[: len(u)], base.BLOCKS))
        out[g] = {}
        for subset, take in (
            ("all", [True] * len(nights)),
            ("complete", [n.known == study.data.SCORED for n in nights]),
            ("in_range", [25 <= n.age <= 95 for n in nights]),
        ):
            r = cohort(nights, keys, parts, take)
            for key, metric in r["scores"].items():
                check = previous[g][subset]["scores"][key]
                if (
                    abs(metric["matched"] - check["matched"]) > 1e-8
                    or abs(metric["random"] - check["permuted"]) > 1e-8
                ):
                    raise ValueError("Published assignment mismatch")
            out[g][subset] = r
        print(g, base.snapshot(out[g]["all"]), flush=True)
    return out


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--write", action="store_true")
    a = p.parse_args()
    text = (
        json.dumps(base.snapshot(report(a.directory)), allow_nan=False, indent=2) + "\n"
    )
    if a.write:
        OUT.write_text(text)
    elif text != OUT.read_text():
        raise SystemExit("Mixture scores changed")
    print("Verified anonymous mixture")

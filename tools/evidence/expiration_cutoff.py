"""Read no suffix when selecting a current effort or building its predictors.

A retrospective audit after all survey cycles were public in EXPIRATION.md.
Neither a new test sample nor an acquisition-time guarantee. The only previous
records used are already-completed, qualifying maneuvers. See EXPIRATION_AUDIT.md.
"""

from __future__ import annotations

from dataclasses import dataclass
import re

import numpy as np

from .expiration_data import CUT, START, STOP, TICKS, Traces

N = (STOP - CUT) // TICKS


@dataclass(frozen=True, repr=False)
class Cutoff:
    previous: Traces
    x: np.ndarray
    order: np.ndarray
    first_count: int
    candidate_count: int


def read_prefix(raw, factor):
    """Read through the fixed boundary. No declared duration or quality fields."""
    if not isinstance(raw, bytes) or not np.isfinite(factor) or factor <= 0:
        return None
    start = 0
    values = []
    for i in range(CUT):
        stop = raw.find(b",", start)
        if stop < 0 and i != CUT - 1:
            return None
        word = raw[start : stop if stop >= 0 else None].strip()
        if not re.fullmatch(rb"[+-]?[0-9]{1,3}", word):
            return None
        value = int(word)
        if not -63 <= value <= 192:
            return None
        values.append(value)
        start = stop + 1
    return np.array(values[START:]).reshape(-1, TICKS).sum(axis=1) * factor / 1000


def targets(raw, n, factor):
    """Read final record only for scoring. No padding or carry-forward."""
    missing = np.full(N, np.nan)
    if (
        not isinstance(raw, bytes)
        or not np.isfinite(n)
        or n < CUT
        or not np.isfinite(factor)
        or factor <= 0
    ):
        return missing
    try:
        z = np.fromstring(raw, sep=",", dtype=float)
    except (ValueError, UnicodeError):
        return missing
    if len(z) != n or not np.all((z >= -63) & (z <= 192) & (z == np.trunc(z))):
        return missing
    size = (min(len(z), STOP) - CUT) // TICKS
    if size:
        missing[:size] = z[CUT : CUT + TICKS * size].reshape(-1, TICKS).sum(axis=1).cumsum() * factor / 1000
    return missing


def choose(first: Traces, pre):
    """Only order and position can decide which standing baseline is next."""
    take = pre[pre.SPAPOS == b"Standing"].sort_values(["SEQN", "SPAMANU"])
    if (
        not np.isfinite(take.SPAMANU).all()
        or not np.all(take.SPAMANU == np.floor(take.SPAMANU))
        or take.duplicated(["SEQN", "SPAMANU"]).any()
    ):
        raise ValueError("Ambiguous order")
    index = {int(v): i for i, v in enumerate(first.subject)}
    chosen = {}
    # Decide before seeing prefix, factor, duration, validity or quality.
    for row in take[["SEQN", "SPAMANU"]].itertuples():
        j = index.get(int(row.SEQN))
        if j is not None and row.SPAMANU > first.order[j]:
            chosen.setdefault(j, row.Index)
    return chosen


def offer(first: Traces, pre):
    if not pre.index.is_unique:
        raise ValueError("Ambiguous record index")
    pairs = choose(first, pre)
    if not pairs:
        raise ValueError("Missing later efforts")
    order = []
    keep = []
    current = []
    keys = []
    for j, k in sorted(pairs.items()):
        x = read_prefix(pre.at[k, "SPXRAW"], pre.at[k, "SPAFACT"])
        if x is None:
            continue
        order.append(int(pre.at[k, "SPAMANU"]))
        keep.append(j)
        current.append(x)
        keys.append(k)
    if not current:
        raise ValueError("Missing input windows")
    prior = first.take(keep)
    return Cutoff(prior, np.stack(current), np.array(order), len(first), len(pairs)), keys


def score_inputs(cut: Cutoff, records, keys, original: Traces):
    """Now recover the observable outcomes, including incomplete efforts."""
    later = records.loc[keys]
    o = cut.previous
    if (
        not np.array_equal(o.subject, later.SEQN)
        or not np.array_equal(cut.order, later.SPAMANU)
        or np.any(o.order >= cut.order)
    ):
        raise ValueError("Effort mismatch")
    y = np.stack([targets(r.SPXRAW, r.SPXPTS, r.SPAFACT) for r in later.itertuples()])
    complete = np.isfinite(y[:, -1])
    eligible = (
        complete
        & (later.SPAACC == b"Y").to_numpy()
        & (later.SPAPLAT == b"Y").to_numpy()
        & (later.SPAQEFF == b"A").to_numpy()
    )
    # This participant/effort identity is known from the older analysis.
    lookup = dict(
        zip(zip(original.subject, original.order, strict=True), range(len(original)), strict=True)
    )
    pos = np.array([lookup.get((i, n), -1) for i, n in zip(o.subject, cut.order, strict=True)])
    if not np.array_equal(eligible, pos >= 0):
        raise ValueError("Mismatch with the qualifying sample")
    shared = pos[eligible]
    if not (
        np.array_equal(original.x[shared], cut.x[eligible])
        and np.array_equal(original.y[shared], y[eligible])
    ):
        raise ValueError("Comparable inputs or outcomes changed")
    return y, eligible


def outside(cut: Cutoff, limits):
    def flag(a, bounds):
        low, high = np.asarray(bounds).T
        return ((a < low) | (a > high)).any(axis=1)

    p = cut.previous
    return (
        flag(cut.x, limits["current"])
        | flag(cut.x - p.x, limits["delta"])
        | flag(p.x, limits["previous"])
        | flag(cut.x.sum(axis=1, keepdims=True), [limits["total"]])
        | flag(p.y[:, -1:], [limits["previousLast"]])
    )

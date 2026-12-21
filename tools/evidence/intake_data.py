"""Select eligible intake starts and keep glucose targets out of model inputs.

The checked upstream readers also load the reference pulse streams to select
the same paired sessions. We never select on availability of a pulse bin.
All episode rows live only in memory, outside public output.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime, time
from pathlib import Path

import numpy as np

if __package__:
    from . import dose_data as source
    from . import intake_state as model
else:
    import dose_data as source
    import intake_state as model

PLAN = "abf19466c70b950d7cd2d82fd47464b73e74a0fa"
d = source.d
HERE = Path(__file__).resolve().parent
FIT = HERE / "intake_fit.json"
RESULTS = HERE / "intake_results.json"
LIMITS = tuple(model.DOSE * 3)
EXPECTED = {"brno": (60, 831, 56, 594, 56, 0, 0), "duke": (15, 172, 14, 61, 11, 65, 90)}


@dataclass(frozen=True)
class Episode:
    person: int
    minute: int
    history: np.ndarray
    target: np.ndarray
    items: tuple[model.Intake, ...]
    quiet: bool
    reported: float | None

    @property
    def single(self):
        return self.items[-1].at < 5

    @property
    def second(self):
        return next((a.at for a in self.items if a.at >= 5), np.inf)

    @property
    def later_ten(self):
        grams = Counter()
        for a in self.items:
            if 5 <= a.at < 60:
                grams[int(a.at // 5)] += a.grams[0]
        return any(v >= 10 for v in grams.values())

    def actions(self, mode):
        return model.schedule(self.items, mode, self.reported)

    def design(self, mode="timed", *, audit=None):
        return model.features(
            self.history, self.minute, self.actions(mode), audit=audit
        )


@dataclass(frozen=True)
class Selection:
    single: list[Episode]
    sequence: list[Episode]
    durations: list[Episode]
    counts: dict


def end_minutes(when, end):
    if not end:
        return None
    stop = d.duke.date(end)
    if stop is None:
        try:
            stop = datetime.combine(when.date(), time.fromisoformat(end))
        except ValueError:
            return None
    if stop.date() != when.date():
        return None
    return (stop - when).total_seconds() / 60


def align(rows, start, length):
    groups = defaultdict(list)
    for raw, end, values in rows:
        when = d.duke.date(raw)
        if when is None or not 0 <= (j := d.index(when) - start) < length:
            continue
        offset = (when - (d.EPOCH + (start + j) * d.BIN)).total_seconds() / 60
        grams = tuple(d.source.numeric(v) for v in values)
        if len(grams) != 3:
            raise ValueError("Unexpected nutrients")
        groups[j].append((offset, grams, end_minutes(when, end)))
    return groups


def invalid(rows):
    return any(g is None or g < 0 for _, v, _ in rows for g in v)


def session(person, start, glucose, groups, counts):
    for j, initial in sorted(groups.items()):
        counts["starts"] += 1
        if len({r[0] for r in initial}) != 1:
            counts["inconsistent_start"] += 1
            continue
        if invalid(initial):
            counts["invalid_initial"] += 1
            continue
        if sum(r[1][0] for r in initial) < 10:
            counts["under_ten"] += 1
            continue
        if not (24 <= j <= len(glucose) - 24):
            counts["short_span"] += 1
            continue
        history = glucose[j - 24 : j]
        target = glucose[j : j + 24]
        if not np.isfinite(history[-1]) or np.isfinite(history).sum() < 18:
            counts["short_history"] += 1
            continue
        if np.isfinite(target).sum() < 20:
            counts["sparse_target"] += 1
            continue
        future = [(i, groups[i]) for i in range(j, j + 24) if i in groups]
        if any(invalid(rows) for _, rows in future):
            counts["invalid_later"] += 1
            continue
        if any(
            sum(v[k] for _, rows in future for _, v, _ in rows) > bound
            for k, bound in enumerate(LIMITS)
        ):
            counts["out_of_range"] += 1
            continue
        items = tuple(
            model.Intake((i - j) * 5 + offset, 15.0, v)
            for i, rows in future
            for offset, v, _ in sorted(rows, key=lambda r: r[0])
        )
        # End offsets are a separate audit only. Availability cannot
        # change timing or eligibility in the main sequence analysis.
        spans = {r[2] for r in initial}
        duration = next(iter(spans)) if len(spans) == 1 else None
        if len(future) != 1 or duration is None or not 5 <= duration <= 60:
            duration = None
        quiet = not any(k in groups for k in range(j - 24, j))
        counts["quiet" if quiet else "earlier_food"] += 1
        yield Episode(
            person,
            ((start + j) % 288) * 5,
            history.copy(),
            target.copy(),
            items,
            quiet,
            duration,
        )


def load(root, site):
    if site not in EXPECTED:
        raise ValueError("Choose brno or duke")
    root = Path(root).resolve()
    if root.is_relative_to(HERE.parents[1]):
        raise ValueError("Keep source files outside the checkout")
    counts = Counter()
    table = iter(source.logs(root, site))
    episodes = []

    def add(person, start, signals, log):
        counts["sessions"] += 1
        key, rows = next(table)
        groups = align(rows, start, len(signals))
        if key != person or sorted(groups) != np.flatnonzero(log[:, 2]).tolist():
            raise ValueError("Clock mismatch")
        glucose = signals[:, 0].astype(float)
        episodes.extend(session(person, start, glucose, groups, counts))

    (d.brno if site == "brno" else d.external)(root, on_session=add)
    if next(table, None) is not None:
        raise ValueError("Unmatched diary")
    single = [e for e in episodes if e.quiet and e.single]
    seq = [e for e in episodes if e.quiet and not e.single]
    audit = [e for e in episodes if e.reported is not None]
    observed = (
        counts["sessions"],
        len(single),
        len({e.person for e in single}),
        len(seq),
        len({e.person for e in seq}),
        sum(e.quiet for e in audit),
        len(audit),
    )
    if observed != EXPECTED[site]:
        raise ValueError(f"Recheck population and bin counts {observed}")
    return Selection(single, seq, audit, dict(counts))

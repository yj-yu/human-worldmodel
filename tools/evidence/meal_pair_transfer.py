"""Score the frozen Bath models against paired venous and CGM changes.

The Loughborough source is CC BY-NC 4.0. Noncommercial research only.
No external sample or coefficient derived from it enters the Studio.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path
from statistics import median

import numpy as np

if __package__:
    from . import meal_pair_model as m
    from . import meal_pair_score as score
    from . import sensor_sources as source
else:
    import meal_pair_model as m
    import meal_pair_score as score
    import sensor_sources as source

LOCK = "d9d24a194c6b4e9661a77b346abbe34e2081602c"
FIT = "31e9d1f16d0e81af82dbd1055d71be304d9d0b3f5d67c5ca6dac4390c412b042"
DEV = "c023cb12491681eed6e8e92c0f06df852e0e44ca06dc57c0ddd3a2eff5f9eff8"
SIM = "4554776e8ea011a3d770f0bc72e49032eac1686a7a16ec95c94ad6f6eda2bf4e"


def frozen():
    fit = m.FIT.read_bytes()
    dev = m.DEV.read_bytes()
    if (
        sha256(fit).hexdigest() != FIT
        or sha256(dev).hexdigest() != DEV
        or sha256((m.ROOT / "meal_pair_sim.cjs").read_bytes()).hexdigest() != SIM
    ):
        raise ValueError("Use the frozen paired models and simulation")
    saved = json.loads(fit)
    report = json.loads(dev)
    if not all(saved[k] == v == report[k] for k, v in m.SPEC.items()):
        raise ValueError("Unmatched paired model specification")
    return saved, report


@dataclass(frozen=True)
class Panel:
    """Person by checkpoint. Missing cells stay missing for both models."""

    onset: int
    sensor: np.ndarray
    plasma: np.ndarray
    baseline: np.ndarray
    units: tuple[float, float]

    @property
    def ready(self):
        return np.isfinite(self.baseline).all(axis=1)

    @property
    def available(self):
        # Each of the five tests requires both outcomes, latest CGM and
        # one previous CGM. The first issue uses the fasting reference as C(0).
        j = np.array(m.TARGETS) // 15
        valid = np.isfinite(self.sensor)
        earlier = valid[:, j - 2].copy()
        earlier[:, 0] = True
        return (
            self.ready[:, None]
            & valid[:, j]
            & valid[:, j - 1]
            & earlier
            & np.isfinite(self.plasma)
        )

    @property
    def complete(self):
        return self.available.all(axis=1)

    def flow(self):
        n = int(self.complete.sum())
        return {
            "sheets": len(self.sensor),
            "no_baseline": int((~self.ready).sum()),
            "incomplete": int(self.ready.sum() - n),
            "complete": n,
            "available": int(self.available.sum()),
            "with_zero": int(np.sum(self.complete & np.isfinite(self.sensor[:, 0]))),
            "people_any": int(self.available.any(axis=1).sum()),
        }

    def rows(self, body, mask):
        if (
            mask.shape != self.available.shape
            or mask.dtype != bool
            or np.any(mask & ~self.available)
        ):
            raise ValueError("Unavailable measurement")
        who, slot = np.nonzero(mask)
        ticks = (np.array(m.TARGETS) // 15)[slot]
        now = self.sensor[who, ticks - 1] - self.baseline[who, 1]
        before = np.where(
            ticks == 2, 0, self.sensor[who, ticks - 2] - self.baseline[who, 1]
        )
        x = m.features(before, now, body[slot])
        y = (
            np.column_stack([self.plasma[who, slot], self.sensor[who, ticks]])
            - self.baseline[who]
        )
        return who, slot, x, y

    def estimates(self, body, model, keep=None):
        mask = self.available
        if keep is not None:
            if (
                keep.shape != self.complete.shape
                or keep.dtype != bool
                or np.any(keep & ~self.complete)
            ):
                raise ValueError("Incomplete visits selected")
            mask = mask & keep[:, None]
        who, slot, x, y = self.rows(body, mask)
        params = {k: np.asarray(v)[slot] for k, v in model["params"].items()}
        return score.report(who, slot, y, m.predict(x, params), model["half"])

    def absolute(self):
        if self.onset != -15:
            raise ValueError("Use primary clock")
        people = self.complete & np.isfinite(self.sensor[:, 0])
        who, slot = np.nonzero(np.broadcast_to(people[:, None], self.available.shape))
        tick = (np.array(m.TARGETS) // 15)[slot]
        hold = self.sensor[who, tick - 1]
        earlier = self.sensor[who, tick - 2]
        trend = hold + np.clip((hold - earlier) / 2, -60, 60)
        y = np.column_stack([self.plasma[who, slot], self.sensor[who, tick]])
        return score.compare(who, y, np.column_stack([trend, hold]))


def panel(sheets, onset):
    if onset not in (-15, 0):
        raise ValueError("Unexpected time origin")
    units = (set(), set())

    def scale(stream, seen):
        if not stream:
            return np.nan
        factor = source.units(list(stream.values()))
        seen.add(factor)
        return factor

    def value(values, t, factor):
        x = values.get(t, np.nan) * factor
        return x if 20 <= x <= 600 else np.nan

    cgms, plasmas, bases = [], [], []
    for rows in sheets:
        c, p = source.paired_record(rows)
        a, b = scale(c, units[0]), scale(p, units[1])
        prior = [value(c, t, a) for t in (-30, -25, -20)]
        prior = [v for v in prior if np.isfinite(v)]
        bases.append([value(p, -45, b), median(prior) if len(prior) >= 2 else np.nan])
        cgms.append([value(c, onset + t, a) for t in range(0, 121, 15)])
        plasmas.append([value(p, onset + t, b) for t in m.TARGETS])
    if any(len(x) != 1 for x in units):
        raise ValueError("Inconsistent units")
    return Panel(
        onset,
        np.asarray(cgms),
        np.asarray(plasmas),
        np.asarray(bases),
        (units[0].pop(), units[1].pop()),
    )


def run(directory, download=False):
    model, _ = frozen()
    body = m.reference(breakfast=True)
    sheets = source.paired_release(directory, download)
    early = panel(sheets, -15)
    late = panel(sheets, 0)
    common = early.complete & late.complete
    return {
        "plan": m.PLAN,
        "lock": LOCK,
        "fit": FIT,
        "dev": DEV,
        "sim": SIM,
        "source": source.WORKBOOK,
        "factors": dict(zip(("sensor", "plasma"), early.units, strict=True)),
        "flow": {
            "start": early.flow(),
            "completion": late.flow(),
            "common": int(common.sum()),
        },
        "primary": early.estimates(body, model, early.complete),
        "available": early.estimates(body, model),
        "completion": late.estimates(body, model, late.complete),
        "common_start": early.estimates(body, model, common),
        "common_completion": late.estimates(body, model, common),
        "absolute": early.absolute(),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("breakfast", type=Path)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--download", action="store_true")
    args = parser.parse_args()
    result = run(args.breakfast, args.download)
    score.common.dump(m.EXT, result, args.check)
    print(result["flow"])
    for k in (
        "primary",
        "available",
        "completion",
        "common_start",
        "common_completion",
        "absolute",
    ):
        a = result[k] if k == "absolute" else result[k]["cross"]
        print(
            k,
            a["people"],
            a["checks"],
            np.round(a["mae"].ravel(), 3),
            round(float(a["blood"]["difference"]), 3),
            np.round(a["blood"]["interval"], 3),
            flush=True,
        )


if __name__ == "__main__":
    main()

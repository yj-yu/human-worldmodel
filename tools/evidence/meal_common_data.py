"""Assemble anonymous first-breakfast histories and later lunch outcomes.

Use the pinned CGMacros release and the exact selection code of the
earlier studies. Only a local development membership mask is retained.
See MEAL_COMMON_PROTOCOL.md for timing, access and sharing terms.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from zipfile import ZipFile

import numpy as np

if __package__:
    from . import dual_cgm_data as d
else:
    import dual_cgm_data as d

LUNCHES = (
    (81, 88, 54.5, 18),
    (92, 17, 42, 10),
    (16, 66, 14, 4),
    (94, 12, 13, 5),
    (19, 32, 15, 5),
    (93, 84, 44, 4),
    (76, 22, 18.5, 11),
    (40, 76, 17, 13),
    (43, 20, 20, 13),
    (94, 44, 20, 4),
)
GAP = 12 * 60 * 60


@dataclass(frozen=True)
class Release:
    panel: d.Panel
    lunches: np.ndarray  # person, recipe, device, sample
    starts: np.ndarray  # person, recipe
    developed: np.ndarray  # person

    def subset(self, keep):
        return Release(
            self.panel.subset(keep),
            self.lunches[keep],
            self.starts[keep],
            self.developed[keep],
        )

    def complete(self):
        return (self.panel.starts[:, :, 0] >= 0).all(axis=1)

    def later_lunches(self):
        cutoff = self.panel.starts[:, :, 0].max(axis=1) + GAP
        return self.complete()[:, None] & (self.starts >= cutoff[:, None])

    def repeated(self):
        time = self.panel.starts
        return self.panel.pairs().all(axis=1) & (
            time[:, :, 1].min(axis=1) >= time[:, :, 0].max(axis=1) + GAP
        )


def development(archive):
    # Preserve the *same* exclusion, including the previous lab and weight
    # rules. No other field from this reader is used here.
    if __package__:
        from . import benchmark
    else:
        import benchmark
    ids = [row[0] for row in benchmark.meal_cases(archive, "lunch")]
    if len(ids) != 58 or len(set(ids)) != 8:
        raise ValueError("Recheck development recipients")
    return set(ids)


def load(archive):
    old = development(archive)
    flags = []
    batches = []
    counts = Counter()
    history = Counter()
    with ZipFile(archive) as z:
        for name in sorted(z.namelist()):
            match = d.PATH.fullmatch(name)
            if not match:
                continue
            flags.append(int(match[1]) in old)
            with z.open(name) as f:
                values = d.rows(f, counts, include_lunch=True)
            x, s = d.aggregate(values, history)
            y, t = d.aggregate(values, counts, lunches=LUNCHES)
            batches.append((x, s, y, t))
    if (
        counts["files"] != 45
        or counts["lunches"] != 415
        or sum(flags) != 8
        or history["usable"] != 262
    ):
        raise ValueError("Unexpected meal selection")
    x, s, y, t = map(np.stack, zip(*batches, strict=True))
    studies = [
        Release(
            d.Panel(x[:, j, :, 0], x[:, j, :, 1], s),
            y[:, j, :, 0],
            t[:, :, 0],
            np.array(flags),
        )
        for j in range(2)
    ]
    r = studies[0]
    flow = dict(counts)
    selected = r.later_lunches()
    flow.update(
        firstComplete=int(r.complete().sum()),
        fullRepeat=int(r.repeated().sum()),
        previousRecipients=int(r.developed.sum()),
        referenceSupportByLunch=(r.starts >= 0).sum(axis=0).tolist(),
        afterGap=int(selected.sum()),
        atLeastTwo=int((selected.sum(axis=1) >= 2).sum()),
        atLeastTwoOutsideDevelopment=int(
            ((selected.sum(axis=1) >= 2) & ~r.developed).sum()
        ),
    )
    return *studies, flow

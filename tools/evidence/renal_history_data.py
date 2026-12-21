"""Construct directed differences between graph-derived plasma histories."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import renal_time_source as src
else:
    import renal_time_source as src


@dataclass(frozen=True)
class Histories:
    panel: np.ndarray
    minute: np.ndarray
    ages: np.ndarray
    lo: np.ndarray
    hi: np.ndarray
    rate_low: np.ndarray
    rate_high: np.ndarray
    c_low: np.ndarray
    c_high: np.ndarray
    weight: np.ndarray

    def directed(self, duration, individual=False):
        if not 0 <= duration <= 60 or int(duration) != duration:
            raise ValueError("Whole-minute memory")
        mask = self.ages <= duration
        low, high = self.lo[:, mask], self.hi[:, mask]
        # Best-case direction for a relaxation. In an exact fit high==low.
        d = np.maximum(0, (high[:, None, :] - low[None, :, :]).max(axis=2))
        np.fill_diagonal(d, 0.0)
        if individual:
            d[self.panel[:, None] != self.panel[None, :]] = np.inf
        return high.max(axis=1), d

    def extension(self, q, duration, gain=1.0, individual=False):
        """Evaluate fitted extension on the original histories by direct definition."""
        if not np.array_equal(self.lo, self.hi):
            raise ValueError("Only nominal histories")
        out = []
        xx = self.hi[:, self.ages <= duration]
        for i, row in enumerate(xx):
            ok = self.panel == self.panel[i] if individual else np.ones(len(q), bool)
            x = xx[ok]
            if gain is None:
                vals = q[ok][(x <= row).all(axis=1)]
            else:
                vals = q[ok] - gain * np.maximum(x - row, 0).max(axis=1)
            out.append(max(0.0, vals.max()))
        return np.array(out)


def collect(pixels=0.0, spread=0.0, jump=False, duplicate=False, exclude=None):
    """All times are relative to that panel's input. Include both sides of a jump."""
    if pixels < 0 or not 0 <= spread < 1:
        raise ValueError("Bounds")
    # x(t=0) takes the first post-input level on the jump run.
    # Duplicate as a left limit immediately before it. That limit belongs
    # in a window only when the corresponding lag is strictly below the right endpoint.
    ages = np.arange(61)
    if jump:
        ages = np.sort(np.r_[ages, np.nextafter(ages[:-1].astype(float), np.inf)])
    persona = []
    mins = []
    rate = []
    c = []
    g = []
    source = src.marks()
    sizes = []
    for j, t in enumerate(src.series("overlap" if duplicate else "mean")):
        if exclude == j + 1:
            continue
        plasma, a, b = [src.read_chart(source, i, j) for i in (2, 3, 4)]
        levels = t.plasma.copy()
        margin = pixels * abs(plasma[0].units_per_pixel)
        if jump:
            levels[0] = levels[1]
        sizes.append(len(t.times))
        for u in t.times:
            persona.append(j + 1)
            mins.append(u)
            p = np.interp(u - np.floor(ages), t.at, levels, left=t.plasma[0])
            # Use comparisons on ages to avoid cancellation in u-ages.
            if jump:
                p[ages > u] = t.plasma[0]
            g.append([np.maximum(0, p - margin), p + margin])
            obs = [chart[u] for chart in (a, b) if u in chart]
            rate.append(
                [
                    src.MOLAR
                    * np.mean(
                        [
                            max(0, z.value + r * pixels * abs(z.units_per_pixel))
                            for z in obs
                        ]
                    )
                    for r in (-1, 1)
                ]
            )
            c.append(t.filtration * src.MOLAR)
    denom = np.array(c)
    w = np.repeat(1 / np.array(sizes) / len(sizes), sizes)
    return Histories(
        np.array(persona),
        np.array(mins),
        ages,
        np.array(g)[:, 0, :],
        np.array(g)[:, 1, :],
        *np.array(rate).T,
        denom * (1 - spread),
        denom * (1 + spread),
        w,
    )

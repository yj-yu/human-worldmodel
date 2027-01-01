"""A conservative circulation and oral first-pass tracer for research.

Fixed volumes and reference flows adapted from Zake et al., PLoS ONE
2021 S2 Table (CC BY 4.0, doi:10.1371/journal.pone.0249594.s002).
Metformin parameters are not used for the example compound. See
tools/evidence/EXPOSURE_REGIONAL.md for assumptions and limitations.

Units are mg, L, h and, for reported concentrations, ng/mL. This is a
model of an aggregate experiment. Partition and permeability parameters
are hypothetical. There is no dosing or individual response estimator.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, replace

from .exposure import _check
from .kinetic_flow import Flow

HCT = 2.198 / 5.194
OUTPUT = 312.0
VOLUME = {
    "artery": 1.2985,
    "vein": 3.8955,
    "portal": 0.198,
    "lungs": 0.532,
    "brain": 1.4,
    "heart": 0.35,
    "gut": 0.714,
    "stomach": 0.147,
    "liver": 1.799,
    "kidney": 0.306,
    "other": 16.31,
    "muscle": 28.0,
    "fat": 15.05,
}
# A second muscle bed with the same baseline perfusion as adipose.
# Only the split within muscle and labels change in the exchange argument.
BRANCH = {
    "brain": 0.114,
    "heart": 0.040,
    "gut": 0.106,
    "stomach": 0.011,
    "portal": 0.064,
    "liver": 0.046,
    "kidney": 0.175,
    "other": 0.201,
    "muscle": 0.139,
    "segment": 0.052,
    "fat": 0.052,
}
INPUT = ("start", "transit", "depot")
FIRST = ("new_portal", "new_liver")
SINK = ("excluded", "first_loss", "urine", "other_loss")
STATES = (*INPUT, *FIRST, *VOLUME, "segment", "store", *SINK)
INDEX = {s: i for i, s in enumerate(STATES)}
BLOOD = ("vein", "artery", "portal")


def perfusion(work: float = 1.0, cardiac: float = 1.0) -> dict[str, float]:
    """Vary muscle blood flow independently of the common output factor.

    All other bed flows stay fixed under a change of work alone. The
    additional flow returns via the lung. No extrapolation to exercise
    physiology or instruction for changing activity is intended.
    """
    _check(work, 0.1, 8.0, "muscle flow")
    _check(cardiac, 0.25, 3.0, "cardiac factor")
    return {
        s: OUTPUT * cardiac * fraction * (work if s in ("muscle", "segment") else 1.0)
        for s, fraction in BRANCH.items()
    }


def circulation(q: dict[str, float]):
    """Edges in L/h whole blood. Splanchnic branches reach the liver once."""
    total = math.fsum(q.values())
    portal = q["portal"] + q["gut"] + q["stomach"]
    yield "vein", "lungs", total
    yield "lungs", "artery", total
    for organ, rate in q.items():
        yield "artery", organ, rate
        if organ in ("gut", "stomach"):
            yield organ, "portal", rate
        elif organ == "portal":
            yield "portal", "liver", portal
        else:
            yield organ, "vein", rate + (portal if organ == "liver" else 0.0)


@dataclass(frozen=True)
class Circulation:
    """A research realization of oral absorption and regional disposition.

    'scale' multiplies base tissue/plasma capacity. 'slow' is the effective
    capacity (L) of an additional exchanging store. PS is a bidirectional
    plasma-equivalent exchange (L/h). Storage may be assigned to a muscle
    segment or adipose while keeping their fast capacities equal. These
    assignments cannot be identified from the reference blood curve.

    'renal' and 'hepatic' are local sink clearances per plasma-equivalent
    outlet concentration (L/h). They already include binding effects.
    'absorbed' is a portal entry fraction, before liver extraction.
    """

    transit: float
    ka: float
    absorbed: float
    renal: float
    hepatic: float
    scale: float
    slow: float
    ps: float
    site: str = "muscle"
    cells: float = 0.37
    hct: float = HCT
    unbound: float = 0.138
    work: float = 1.0
    cardiac: float = 1.0
    liver_k: float = 1.0
    kidney_k: float = 1.0

    def __post_init__(self):
        for key, lo, hi in (
            ("transit", 0.05, 200.0),
            ("ka", 0.01, 60.0),
            ("absorbed", 0.001, 1.0),
            ("renal", 0.0, 300.0),
            ("hepatic", 0.0, 300.0),
            ("scale", 0.03, 10.0),
            ("slow", 0.05, 500.0),
            ("ps", 0.01, 200.0),
            ("cells", 0.0, 5.0),
            ("hct", 0.1, 0.8),
            ("unbound", 0.0, 1.0),
            ("work", 0.1, 8.0),
            ("cardiac", 0.25, 3.0),
            ("liver_k", 0.05, 20.0),
            ("kidney_k", 0.05, 20.0),
        ):
            _check(getattr(self, key), lo, hi, key)
        if self.site not in ("fat", "muscle") or self.renal + self.hepatic < 0.01:
            raise ValueError("Invalid store or removal")

    @classmethod
    def from_apparent(
        cls, *, clearance: float, availability: float, parent: float, **kwargs
    ):
        """Construct one reference experiment, using the specified flows.

        clearance = CL/F, availability = systemic F and parent = fraction
        of oral input eventually recovered unchanged in urine. Modify flow
        *after* this conversion for a fixed-intrinsic-clearance experiment.
        """
        _check(clearance, 0.01, 300.0, "apparent clearance")
        _check(availability, 0.001, 1.0, "availability")
        _check(parent, 0.0, availability, "oral parent recovery")
        base = cls(renal=1.0, hepatic=1.0, absorbed=1.0, **kwargs)
        r, h = base.delivery
        cr = clearance * parent
        ch = clearance * (availability - parent)
        if cr >= r or ch >= h or availability > 1.0 - ch / h + 1e-13:
            raise ValueError("Insufficient perfusion or impossible portal entry")

        return replace(
            base,
            renal=cr / (1.0 - cr / r),
            hepatic=ch / (1.0 - ch / h),
            absorbed=min(1.0, availability / (1.0 - ch / h)),
        )

    @property
    def ratio(self):
        return 1.0 - self.hct + self.hct * self.cells

    @property
    def branches(self):
        return perfusion(self.work, self.cardiac)

    @property
    def delivery(self):
        q = self.branches
        return q["kidney"] * self.ratio, self.ratio * math.fsum(
            q[s] for s in ("portal", "gut", "stomach", "liver")
        )

    def disposition(self):
        """Analytic AUC per mg and eventual output fractions."""
        r, h = self.delivery
        er = self.renal / (r + self.renal)
        eh = self.hepatic / (h + self.hepatic)
        f = self.absorbed * (1.0 - eh)
        cr = r * er
        ch = h * eh
        return {
            "renal_extraction": er,
            "hepatic_extraction": eh,
            "renal_clearance": cr,
            "other_clearance": ch,
            "availability": f,
            "auc": 1000.0 * f / (cr + ch),
            "excluded": 1.0 - self.absorbed,
            "first_loss": self.absorbed * eh,
            "urine": f * cr / (cr + ch),
            "other_loss": f * ch / (cr + ch),
        }

    def renal_window(self):
        """Feasible effective renal clearance (L/h) at fixed systemic F and CL.

        Each intrinsic sink is bounded by 300 L/h in this realization.
        At fixed F, the allowed hepatic extraction also has to permit
        a portal entry fraction between 0.001 and one.
        """
        d = self.disposition()
        total = d["renal_clearance"] + d["other_clearance"]
        r, h = self.delivery
        f = d["availability"]
        high = min(h * 300 / (h + 300), h * (1.0 - f))
        low = max(0.0, h * (1.0 - f / 0.001))
        return max(0.0, total - high), min(total - low, r * 300 / (r + 300))

    def partition(self, renal_l_h: float):
        """Reassign clearance routes at fixed systemic F and total CL.

        Adjust the portal input probability consistently with the new
        first pass. The AUC is unchanged. The full concentration-time
        course can still vary as liver and kidney transit times differ.
        """
        lo, hi = self.renal_window()
        _check(
            renal_l_h, max(0.0, lo - 1.0e-11), hi + 1.0e-11, "effective renal clearance"
        )
        d = self.disposition()
        total = d["renal_clearance"] + d["other_clearance"]
        cr = min(hi, max(lo, renal_l_h))
        ch = total - cr
        r, h = self.delivery
        return replace(
            self,
            renal=min(300.0, cr / (1.0 - cr / r)),
            hepatic=min(300.0, ch / (1.0 - ch / h)),
            absorbed=min(1.0, max(0.001, d["availability"] / (1.0 - ch / h))),
        )

    def capacity(self):
        # Assign equal plasma-equivalent fast capacities to the two
        # matched beds. The residual muscle has uniform base capacity.
        cap = {
            s: v * (self.ratio if s in BLOOD else self.scale) for s, v in VOLUME.items()
        }
        cap["muscle"] *= BRANCH["muscle"] / (BRANCH["muscle"] + BRANCH["segment"])
        cap["segment"] = cap["fat"] = 0.5 * (
            self.scale * VOLUME["muscle"] - cap["muscle"] + cap["fat"]
        )
        cap["kidney"] *= self.kidney_k
        cap["liver"] *= self.liver_k
        cap["new_portal"] = cap["portal"]
        cap["new_liver"] = cap["liver"]
        cap["store"] = self.slow
        return cap

    def flow(self):
        routes = []

        def edge(a, b, k):
            routes.append((INDEX[a], INDEX[b], k))

        edge("start", "transit", self.transit)
        edge("transit", "depot", self.transit)
        edge("depot", "excluded", self.ka * (1.0 - self.absorbed))
        edge("depot", "new_portal", self.ka * self.absorbed)
        cap = self.capacity()
        for a, b, q in circulation(self.branches):
            k = q * self.ratio / cap[a]
            edge(a, b, k)
            # Trace the original pass in parallel through the very same
            # volume and at the same hazard as recirculating material.
            if a == "portal":
                edge("new_portal", "new_liver", k)
            if a == "liver":
                edge("new_liver", "vein", k)
        edge("new_liver", "first_loss", self.hepatic / cap["liver"])
        edge("liver", "other_loss", self.hepatic / cap["liver"])
        edge("kidney", "urine", self.renal / cap["kidney"])
        site = "segment" if self.site == "muscle" else "fat"
        edge(site, "store", self.ps / cap[site])
        edge("store", site, self.ps / cap["store"])
        return Flow(len(STATES), tuple(routes))

    def ledger(self, amounts):
        """Collapse tracer labels before reporting physical mass in mg."""
        m = dict(zip(STATES, amounts, strict=True))
        for x in m.values():
            _check(x, 0.0, 1.0e6, "amount")
        out = {k: m[k] for k in (*VOLUME, *SINK)}
        out["oral"] = math.fsum(m[k] for k in INPUT)
        out["liver"] += m["new_liver"]
        out["portal"] += m["new_portal"]
        out["muscle"] += m["segment"]
        out[self.site] += m["store"]
        return out

    def sample(self, amounts, site="vein"):
        """Whole-organ means and a hypothetical blood sample. Each is a
        concentration per volume of *its own* material. Do not sum them.
        """
        if site not in BLOOD:
            raise ValueError("Unknown sampling site")
        mass = self.ledger(amounts)
        mean = {s: mass[s] * 1000.0 / v for s, v in VOLUME.items()}
        plasma = mean[site] / self.ratio
        return {
            "mass": mass,
            "mean": mean,
            "plasma": plasma,
            "whole": mean[site],
            "free": plasma * self.unbound,
            "bound": plasma * (1.0 - self.unbound),
            "cells": plasma * self.cells,
        }

    def at(self, hour: float, dose_mg: float, site="vein"):
        _check(dose_mg, 0.0, 5000.0, "input mass")
        return self.sample([dose_mg * p for p in self.flow().transition(hour)[0]], site)

"""After-outcome checks. How much of each error gap survives table rounding?

For each block in Frankfurt use one shared, unknown control mean. Allow
each published arm mean its full half-unit rounding interval. Treat the
two-hour mean (published separately) as no further constraint. This is
a reporting-precision calculation, not a sampling uncertainty interval.
"""

from __future__ import annotations

import argparse
import json

import numpy as np

if __package__:
    from . import meal_ride_transfer as t
else:
    import meal_ride_transfer as t

m, c = t.m, t.c
FILE = m.HERE / "meal_ride_precision.json"
HASH = "a5d639c5691c503749ad05189fba376ed14ff9db52bfccb1be806f9e3d51554e"


def gap_bounds(difference, estimate, reference, half):
    """Tight bounds for a single control shared across one or more arms.

    At fixed control, |p-y| - |q-y| is monotone in y. Choose the
    appropriate endpoint of each active mean. The remaining function
    of the shared control is piecewise linear with explicit knots.
    """
    d, p, q = [
        np.atleast_1d(np.array(a, float)) for a in (difference, estimate, reference)
    ]
    if (
        d.shape != p.shape
        or p.shape != q.shape
        or d.ndim != 1
        or not d.size
        or not np.isfinite([d, p, q]).all()
        or half < 0
        or not np.isfinite(half)
    ):
        raise ValueError("Invalid arm data")
    bounds = []
    for sign in (1, -1):
        active = d + sign * np.sign(p - q) * half
        control = np.clip(np.r_[-half, half, active - p, active - q], -half, half)
        y = active[:, None] - control[None, :]
        gaps = np.mean(abs(p[:, None] - y) - abs(q[:, None] - y), axis=0)
        bounds.append(np.min(sign * gaps) * sign)
    return np.array(bounds)


def compare(signal, reference, pred):
    bins = {}
    each = {}
    half = 0.5 if signal == "sensor" else 0.05 * c.MG
    for tag in t.fit.SCHEDULES[signal]:
        _, target = t.target(signal, tag)
        p = pred[tag][signal]
        q = np.zeros_like(target) if reference == "zero" else pred[tag][reference]
        row = []
        for val, estimate, other in zip(target, p, q, strict=True):
            sample = (val, estimate, other)
            row.append(gap_bounds(*sample, half))
            bins.setdefault(len(row), []).append(sample)
        each[tag] = np.mean(row, axis=0)
    if signal == "capillary":
        # Different timing groups, each with their own control.
        total = np.mean(list(each.values()), axis=0)
    else:
        total = np.mean(
            [gap_bounds(*np.transpose(items), half) for items in bins.values()], axis=0
        )
    return {"each": each, "overall": total}


def dunedin(pred):
    rows = {}
    for tag, data in t.DUNEDIN.items():
        _, obs = t.target("capillary", tag)
        base = (data["active"][0] - data["seated"][0]) * c.MG
        y = obs - base
        rows[tag] = {
            "capillary": m.assess(y, pred[tag]["capillary"])["mae"],
            "zero": np.mean(abs(y)),
        }
    late = t.target("capillary", "late")[1].copy()
    late[0] = -0.44 * c.MG
    return {
        "baseline_adjusted": rows,
        "late_text_60": {
            "capillary": m.assess(late, pred["late"]["capillary"])["mae"],
            "zero": np.mean(abs(late)),
        },
    }


def run():
    pred = t.locked()["primary"]
    if m.digest(m.TRANSFER) != HASH:
        raise ValueError("Expected original analysis")
    primary = json.loads(m.TRANSFER.read_text())
    out = {
        "transfer": HASH,
        "units": "mg/dL, MAE of learned readout minus reference MAE",
        "exploratory": dunedin(pred),
    }
    for signal in m.SIGNALS:
        refs = {}
        source = primary[signal]["summary"]
        for ref in t.ARMS[signal]:
            if ref == signal:
                continue
            bounds = compare(signal, ref, pred)
            gap = source[signal]["mae"] - source[ref]["mae"]
            if not bounds["overall"][0] - 2e-6 <= gap <= bounds["overall"][1] + 2e-6:
                raise ValueError("Gap outside rounding bounds")
            refs[ref] = {"gap": gap, **bounds}
        out[signal] = refs
    return m.rounded(out, 6)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    value = m.serialize(run())
    if args.check:
        if FILE.read_text() != value:
            raise SystemExit("Stale " + FILE.name)
    else:
        FILE.write_text(value, encoding="utf-8")
    print(FILE.name, m.digest(FILE))
    print(json.dumps(run(), ensure_ascii=False))


if __name__ == "__main__":
    main()

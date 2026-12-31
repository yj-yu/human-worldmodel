"""Build pooled 3D walking profiles and frozen model summaries for the Studio."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import joint_power_score as jp
    from . import ramp_transfer_score as rt
else:
    import joint_power_score as jp
    import ramp_transfer_score as rt

d = jp.d
ASSET = (
    d.HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_joint_power_data.js"
)
HEADER = (
    "// Pooled Reznick and Baetens study profiles (CC0) and our transfer fits. "
    "See tools/evidence/RAMP_TRANSFER.md.\n(globalThis.HWMStudio ||= {}).JointPowerData = "
)


def digits(x, n=6):
    return np.asarray(x).round(n).tolist()


def foot_audit(data):
    """Compare two pitch conventions before averaging over people."""
    hip, knee, ankle, pelvis, progress = data.angle.transpose(3, 0, 1, 2, 4)
    delta = (-progress - 90) - (hip - pelvis - knee + ankle)
    return {
        "points": delta.size,
        "medianAbsolute": digits(np.median(np.abs(delta))),
        "over90": int((np.abs(delta) > 90).sum()),
        "peakPooledDifference": digits(np.abs(delta.mean(axis=0)).max()),
    }


def group(data, s, a):
    cut = np.s_[:, s, a]
    p = data.power[cut]
    support = data.support[cut]
    ok = np.isfinite(support)
    if len(p) != 10 or ok.sum() < 6:
        raise ValueError("Insufficient records to pool")
    return {
        "seconds": digits(data.duration[cut].mean()),
        "support": digits(100 * support[ok].mean(), 4),
        "supportPeople": int(ok.sum()),
        "angle": digits(data.angle[cut][:, :4].mean(0), 4),
        "moment": digits(data.moment[cut].mean(0), 5),
        "power": digits(p.mean(0)),
        "p10": digits(np.quantile(p, 0.1, axis=0), 4),
        "p90": digits(np.quantile(p, 0.9, axis=0), 4),
    }


def comparisons(report, base, names):
    summary = {}
    for k in names:
        item = report["metrics"][k]
        summary[k] = {v: digits(item[v]) for v in ["mae", "direction", "joint"]}
        summary[k]["peaks"] = digits(
            item["peaks"]
            if "peaks" in item
            else [item["generation"], item["absorption"]]
        )
    for k in ("vsGroup", "vsFull"):
        key = (
            ("learned" if k == "vsGroup" else "learnedVsTransfer")
            if base == "midpoint"
            else ("group" if k == "vsGroup" else "full")
        )
        x = report["vsMidpoint" if base == "midpoint" else "frozenVs"][key]
        summary[k] = {
            key: digits(v) if isinstance(v, float) else v for key, v in x.items()
        }
    return summary


def release(primary, over, joint, ramp):
    """Ship no participant-level rows, references or predictions."""
    if len(primary.power) != 10 or len(over.power) != 19:
        raise ValueError("Population changed")
    internal = joint["primary"]
    external = ramp["primary"]
    b = ramp["source"]["b"]
    keys = ["group", "full", "frozen"]

    def wave(t, paths, label, candidate):
        curves = [np.abs(paths[k] - t).mean(0) for k in (label, candidate)]
        return digits(curves, 4)

    held = jp.m.forecast(jp.m.endpoints(primary))
    far = rt.m.forecast(over, rt.d.train(primary))
    if not np.all(far.shifts == far.shifts[0]) or external["lag"] != [
        int(far.shifts[0]),
        int(far.shifts[0]),
    ]:
        raise ValueError("Cannot align pooled local errors with one shared ascent lag")
    outcomes = over.power[:, 1:]
    direct = {k: p[:, 1] for k, p in far.direct.items()}
    return {
        "format": "hwm.joint-power.grid.v1",
        "source": ["10.6084/m9.figshare.14558184.v1", ramp["target"]],
        "plans": [joint["plan"], ramp["plan"]],
        "joints": list(d.LABELS),
        "angleSeries": list(d.JOINTS[:4]),
        "footAudit": foot_audit(primary),
        "units": {
            "speed": "m/s",
            "angle": "degree",
            "moment": "N m/kg",
            "power": "W/kg",
            "seconds": "s",
            "support": "%",
        },
        "speeds": joint["speeds"],
        "degrees": joint["degrees"],
        "people": len(primary.power),
        "b": b,
        "grid": [[group(primary, s, a) for a in range(5)] for s in range(3)],
        "overground": {
            "people": len(over.power),
            "shift": ramp["directLag"],
            "localShift": int(far.shifts[0]),
            "speedAssumption": 1.0,
            "power": digits(over.power.mean(0)),
            "order": list(rt.d.TASKS),
        },
        "validation": {
            "treadmill": comparisons(
                internal, "midpoint", ["level", "midpoint", "transfer", "learned"]
            ),
            "local": comparisons(external["local"], "group", keys + ["unshifted"]),
            "direct": comparisons(external["direct"][1], "group", keys),
            "phaseMAE": {
                "treadmill": wave(
                    primary.power[:, :, d.MID], held.paths, "midpoint", "learned"
                ),
                "local": wave(outcomes, far.local, "group", "frozen"),
                "direct": wave(outcomes, direct, "group", "frozen"),
            },
        },
    }


def render(payload):
    return (
        HEADER + json.dumps(payload, allow_nan=False, separators=(",", ":")) + ";\n"
    ).encode()


def build(archive, folder):
    x = d.load(archive)
    y = rt.d.load(folder)
    joint = jp.report(*x)
    ramp = rt.report(*y, rt.d.train(x[0]))
    if (
        jp.encode(joint).encode() != d.RESULT.read_bytes()
        or rt.encode(ramp).encode() != rt.d.RESULT.read_bytes()
    ):
        raise SystemExit("Source study changed")
    return render(release(x[0], y[0], joint, ramp))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    content = build(args.archive, args.folder)
    if args.check:
        if ASSET.read_bytes() != content:
            raise SystemExit("Stale joint power profiles")
    else:
        ASSET.write_bytes(content)
    print(ASSET.name, len(content), "bytes")

"""Turn verified aggregate CGM fits into small offline observation updates."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256

if __package__:
    from . import meal_sensor_transfer as transfer
else:
    import meal_sensor_transfer as transfer

m = transfer.m
SHA = "7c9fee606462425bf1e4d91adb7dbaf00052a28fe78c2d3f94b7b4f67edd25d9"
DEST = m.ASSETS / "hwm_meal_update_data.js"


def load():
    moments = transfer.frozen()
    raw = m.DEV.read_bytes()
    replay = m.EXT.read_bytes()
    if (
        sha256(raw).hexdigest() != transfer.INTERNAL
        or sha256(replay).hexdigest() != SHA
    ):
        raise ValueError("Different development or transfer report")
    dev, ext = json.loads(raw), json.loads(replay)
    if (
        dev["plan"] != m.PLAN
        or ext["plan"] != m.PLAN
        or ext["fit"] != transfer.SHA
        or ext["commit"] != transfer.LOCK
    ):
        raise ValueError("Reports do not match the locked model")
    return moments, dev, ext


def render():
    moments, dev, ext = load()
    sites = {
        "bath": dev["meals"],
        "hall": ext["hall"]["all"],
        "duke": ext["duke"]["all"],
    }
    evidence = {}
    for name, site in sites.items():
        data = {k: site[k] for k in ("people", "visits")}
        data["methods"] = {
            k: {
                field: stats[field]
                for field in ("mae", "coverage", "coverage_by_time", "times")
                if field in stats
            }
            for k, stats in site["methods"].items()
        }
        evidence[name] = data
    weights = {}
    for kind in m.FITS:
        fits = {}
        for issue in ("prior", "first", "both"):
            gain, intercept, width = m.kernel(moments[kind], issue)
            fits[issue] = {"coeff": gain, "intercept": intercept, "half": width}
        weights[kind] = fits
    payload = {
        "plan": m.PLAN,
        "fit": transfer.SHA,
        "clock": m.CLOCK,
        "weights": weights,
        "sites": evidence,
    }
    return (
        "// Learned from the Bath aggregate moments, then compared in Hall and Duke.\n"
        "// Provenance, changes and reuse terms in tools/evidence/MEAL_SENSOR_UPDATE.md.\n"
        "globalThis.HWMStudio.MealUpdateData = "
        + json.dumps(
            transfer.score.rounded(payload),
            sort_keys=True,
            allow_nan=False,
            separators=(",", ":"),
        )
        + ";\n"
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    if p.parse_args().check:
        if DEST.read_text(encoding="utf-8") != render():
            raise SystemExit("Outdated post-meal update")
    else:
        DEST.write_text(render(), encoding="utf-8")

"""Publish the locked Brno fit and comparison summaries only."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256

if __package__:
    from . import cgm_resolution_transfer as release
else:
    import cgm_resolution_transfer as release

m = release.m
LOCK = "2f1ad4aa83159ba29c35efb972edea88351f193f"
EXT = "2e3593d0e71c9afb60f6a67c2d05c55d28b56e1655bf64ea37d330c48ae5dbb8"
DEST = (
    m.ROOT.parents[1]
    / "src/human_worldmodel/studio3d/assets/hwm_cgm_resolution_data.js"
)


def study():
    params = release.frozen()
    raw = m.EXT.read_bytes()
    if sha256(raw).hexdigest() != EXT:
        raise ValueError("Transfer results changed")
    external = json.loads(raw)
    if external["fit"] != release.FIT or external["internal"] != release.DEV:
        raise ValueError("Unmatched releases")
    sites = {
        "brno": json.loads(m.DEV.read_text()),
        "stanford": external["stanford"],
        "duke": external["duke"],
    }
    return params, sites


def bundle():
    params, sites = study()
    benchmarks = {}
    for k, study_site in sites.items():
        brief = study_site["all"]
        benchmarks[k] = {
            "people": brief["people"],
            "issues": brief["issues"],
            "meals": brief.get("meals"),
            "mae": {a: b["mae"] for a, b in brief["methods"].items()},
            "coverage": brief["methods"]["local"]["coverage"],
            "width": brief["methods"]["local"]["width"],
            "paired": {a: b["mae"] for a, b in brief["local_minus"].items()},
        }
    return {
        "model": {**params, "sha256": release.FIT, "lock": LOCK},
        "sites": benchmarks,
    }


def render():
    return (
        "// Adapted from Saclova et al., BUT CGM 1.0.0 and Hall et al., S1 (CC BY 4.0).\n"
        "// Contains information from Cho et al., BIG IDEAs Lab 1.1.3 (ODC-By 1.0).\n"
        "// Attribution and transformations in tools/evidence/CGM_RESOLUTION.md.\n"
        "globalThis.HWMStudio.CgmResolutionData = "
        + json.dumps(bundle(), sort_keys=True, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    if cli.parse_args().check:
        if DEST.read_text(encoding="utf8") != render():
            raise SystemExit("Regenerate five-minute CGM assets")
    else:
        DEST.write_text(render(), encoding="utf8")

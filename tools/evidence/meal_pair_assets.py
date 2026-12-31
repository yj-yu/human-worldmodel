"""Use only the CC BY Bath fit and held-out means for the local renderer."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256

if __package__:
    from . import meal_pair_replay as replay
else:
    import meal_pair_replay as replay

m = replay.m
GROUP = "54a663592a9d303efe4116a9782d2f2d02bdd052f37cc9af1828784df154030b"
DEST = m.source.ROOT / "src/human_worldmodel/studio3d/assets/hwm_meal_pair_data.js"


def bundle():
    fit, dev = replay.transfer.frozen()
    raw = replay.FILE.read_bytes()
    if sha256(raw).hexdigest() != GROUP:
        raise ValueError("Paired replay changed")
    body = json.loads(raw)
    if body["dev"] != replay.transfer.DEV or body["size"] != 15:
        raise ValueError("Unmatched replay")
    options = ("paired", "history", "body", "hold")
    for key, item in body["menu"].items():
        item["observed"] = dev["menu"][key]["observed"]
    return {
        "model": {**fit, "sha256": replay.transfer.FIT},
        "meter": list(m.source.METER),
        "menu": body["menu"],
        "people": body["size"],
        "mae": {k: dev["results"]["methods"][k]["mae"] for k in options},
    }


def render():
    return (
        "// Adapted from Javier Gonzalez, Mendeley Data v1 (CC BY 4.0).\n"
        "// doi:10.17632/3m82byt9s3.1. See tools/evidence/MEAL_PAIR.md.\n"
        "globalThis.HWMStudio.MealPairData = "
        + json.dumps(bundle(), sort_keys=True, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    if cli.parse_args().check:
        if render() != DEST.read_text(encoding="utf8"):
            raise SystemExit("Regenerate paired meal assets")
    else:
        DEST.write_text(render(), encoding="utf8")

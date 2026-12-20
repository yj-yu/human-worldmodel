"""Package the two development fits for the offline runner."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_run_data.js"


def build():
    joint = json.loads((HERE / "run_fit.json").read_text())
    native = json.loads((HERE / "run_motion.json").read_text())
    for k in ("people", "trials", "source", "license", "center_m_s"):
        if joint[k] != native[k]:
            raise ValueError("Inconsistent fit metadata")
    payload = {"angles": joint, "native": native}
    text = json.dumps(
        payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False
    )
    return (
        "/* Group estimates from Fukuchi, Fukuchi & Duarte (CC BY 4.0). See tools/evidence/RUNNING.md. */\n"
        "globalThis.HWMStudio.RunData = Object.freeze(" + text + ");\n"
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    mode = cli.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = cli.parse_args()
    result = build()
    if args.write:
        OUT.write_text(result, encoding="utf8")
    elif result != OUT.read_text(encoding="utf8"):
        raise ValueError("Running asset does not match the source fits")
    print("Verified" if args.check else "Wrote", OUT.name)

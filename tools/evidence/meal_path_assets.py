"""Package only the frozen Brno fit and small aggregate comparisons."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256

if __package__:
    from . import meal_path_transfer as transfer
else:
    import meal_path_transfer as transfer

m = transfer.m
EXT = "34d2cb2e134a19482c68cda6895d73110ce830dd68ade3f42ddd3069b21eab98"
DEST = transfer.data.day.data.sim.ASSETS / "hwm_meal_path_data.js"


def load():
    saved = transfer.frozen()
    dev = json.loads(m.DEV.read_bytes())
    raw = m.EXT.read_bytes()
    if sha256(raw).hexdigest() != EXT:
        raise ValueError("Transfer results changed")
    ext = json.loads(raw)
    if (ext["fit"], ext["internal"], ext["lock"]) != (
        transfer.FIT,
        transfer.DEV,
        transfer.LOCK,
    ) or not m.PLAN == dev["plan"] == ext["plan"]:
        raise ValueError("Different study or training files")
    return saved, dev, ext


def initial(dev, ext):
    early = dev["all"]["paired"]["gru_vs_linear"]["mae"]["difference"]
    test = ext["duke"]["all"]
    upper = test["paired"]["gru_vs_linear"]["mae"]["interval"][1]
    rows = test["methods"]
    acceptable = rows["gru"]["joint"] >= rows["linear"]["joint"] - 0.02
    return "gru" if early < 0 and upper < 0 and acceptable else "linear"


def render():
    saved, dev, ext = load()
    model = {
        k: saved[k]
        for k in (
            "issue",
            "horizons",
            "observations",
            "step",
            "hidden",
            "methods",
            "clip",
            "iqr_center",
            "lag",
            "scale",
            "radius",
            "parameters",
            "plan",
        )
    }
    model["fit"] = transfer.FIT
    studies = {}
    for tag, test in {"brno": dev["all"], "duke": ext["duke"]["all"]}.items():
        studies[tag] = {
            **{k: test[k] for k in ("people", "meals")},
            "methods": {
                name: {
                    k: v
                    for k, v in values.items()
                    if k in ("mae", "bias", "width", "joint", "point_mae")
                }
                for name, values in test["methods"].items()
            },
        }
    return (
        "// Processed BUT CGM (CC BY 4.0) and BIG IDEAs Lab (ODC-By 1.0).\n"
        "// Credits, training and use in tools/evidence/MEAL_PATH.md.\n"
        "globalThis.HWMStudio.MealPathData = "
        + json.dumps(
            {"model": model, "initial": initial(dev, ext), "scores": studies},
            sort_keys=True,
            separators=(",", ":"),
            allow_nan=False,
        )
        + ";\n"
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    text = render()
    if cli.parse_args().check:
        if text != DEST.read_text(encoding="utf-8"):
            raise SystemExit("Regenerate the second-hour model")
    else:
        DEST.write_text(text, encoding="utf-8")

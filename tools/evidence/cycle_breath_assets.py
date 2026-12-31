"""Export only the reviewed weights and person-balanced group means and errors."""

from __future__ import annotations

import argparse
import json

if __package__:
    from . import cycle_breath_transfer as release
else:
    import cycle_breath_transfer as release

m = release.m
LOCK = "fbb3d60ef497274ab4d6c50e74542f32f761b924"
EXT = "f464d9da747647992e210e0451f89923db2d8da01fa50269f80d62f4937c8bb0"
DEST = (
    m.ROOT.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_cycle_breath_data.js"
)


def study():
    release.frozen()
    if m.checksum(m.EXTERNAL) != EXT:
        raise ValueError("Expected the reviewed transfer report")
    test = json.loads(m.EXTERNAL.read_bytes())
    if test["fit"] != release.FIT or test["development"] != release.DEV:
        raise ValueError("Mismatched transfer results")
    return json.loads(m.FIT.read_bytes()), {
        "brno": json.loads(m.INTERNAL.read_bytes())["primary"],
        **{key: test[key] for key in ("bag", "toronto", "breath", "mixing")},
    }


def summary(row, paired=False):
    def metric(d):
        values = {"measured": round(d["mean"], 6)}
        for name in m.ARMS:
            if name == "donor":
                continue
            parts = d["methods"][name]
            values[name] = {k: round(parts[k], 6) for k in ("mean", "mae")}
            if name != "personal" and paired:
                effect = d["paired"][name]
                values[name].update(
                    improved=effect["improved"],
                    delta=round(effect["difference"], 6),
                    interval=[round(x, 6) for x in effect["interval"]],
                )
        return values

    return {
        "people": row["people"],
        "stages": row["stages"],
        "metrics": {k: metric(d) for k, d in row["metrics"].items()},
    }


def bundle():
    params, sites = study()
    return {
        "model": params,
        "sha256": release.FIT,
        "lock": LOCK,
        "sites": {
            key: {
                "anchor": site["anchor"],
                "minutes": 5 if key == "toronto" else 6,
                "all": summary(site["all"], True),
                "loads": {w: summary(rows) for w, rows in site["by_load"].items()},
            }
            for key, site in sites.items()
        },
    }


def render():
    return (
        "// Adapted from Saclova et al., BUT CGM 1.0.0, Crouter et al., S1, and\n"
        "// Bentley et al., Supporting Information. CC BY 4.0. Methods and credits\n"
        "// in tools/evidence/CYCLE_BREATH.md. No individual records.\n"
        "globalThis.HWMStudio.CycleBreathData = "
        + json.dumps(bundle(), sort_keys=True, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    if cli.parse_args().check:
        if DEST.read_text(encoding="utf8") != render():
            raise SystemExit("Regenerate respiratory calibration assets")
    else:
        DEST.write_text(render(), encoding="utf8")

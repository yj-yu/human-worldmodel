"""Export the exact frozen CPU model and aggregate checks for Studio."""

from __future__ import annotations

import argparse

if __package__:
    from . import sensor_trend_verify as verify
else:
    import sensor_trend_verify as verify

m, transfer = verify.m, verify.transfer
DEST = (
    m.ROOT.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_sensor_trend_data.js"
)
PREFIX = """// Šaclová et al., Zhu, Hidalgo et al., Hall et al. CC BY 4.0.
// Two-site fit and held-out aggregates. See tools/evidence/SENSOR_TREND.md.
globalThis.HWMStudio.SensorTrendData = """


def subset(row):
    return {
        "n": row["people"],
        "count": row["targets"],
        "error": {k: row["metrics"][k]["mae"] for k in m.POINT},
        "intervals": {k: row["metrics"][k] for k in (m.MAIN, m.DYNAMIC)},
    }


def panel(row):
    full = row["all"]
    return {
        "all": subset(full),
        "point": full["point"],
        "band": full["conditional_minus_fixed"],
        **{k: {g: subset(v) for g, v in row[k].items()} for k in ("recent", "future")},
    }


def values():
    transfer.load()
    files = verify.read_frozen(m.EXT, verify.RESULT)
    return {
        "revision": verify.LOCK,
        "digest": transfer.FIT,
        # Keep exact decimal and newline bytes for offline downloads.
        "raw": m.FIT.read_bytes().decode(),
        "report": verify.RESULT,
        "gates": files["decisions"],
        "sites": {k: panel(row) for k, row in files["sites"].items()},
    }


def script():
    return PREFIX + m.encoded(values()).decode().rstrip() + ";\n"


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    if cli.parse_args().check:
        if script() != DEST.read_text(encoding="utf-8"):
            raise SystemExit("Stale sensor predictions")
    else:
        DEST.write_text(script(), encoding="utf-8")
    print("Checked the locked CGM parameters and both transfer summaries")

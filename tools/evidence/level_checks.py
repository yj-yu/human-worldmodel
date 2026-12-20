"""Independent absolute uptake and cadence checks on the locked level rules.

CC BY 4.0 source data from Molina Arias et al. and Baček et al. See
WALKING.md for protocol, licenses and handling of the PNOE trial windows.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import math
import re
import subprocess
from itertools import pairwise
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import gas_exchange
from cadence import predict, score
from ergometry import DYNAMICS, verify

PAPER = "9e170fa03a7ca2df0e789aa2df0d45c4835ccc22073e7192531a8aa375fabc22"
RANGES = "12f9344e4c1a59576e486d31a0164267f8c8caa6718714d205656eb27733925b"
TAIL = 196608
FIGSHARE = "https://api.figshare.com/v2/articles/24296032/versions/1"
PREF = re.compile(
    r"(?:[^/]+/)?MC/Sub(\d+)_MC_Pref(Start|End)_Session([23])\.csv", re.IGNORECASE
)


def fetch(target):
    """Read the final 192 KiB of each v1 ZIP. No extraction of raw files."""
    target.mkdir(parents=True, exist_ok=True)
    cmd = ["curl", "-fsSL", "--retry", "3", "--max-time", "60", "--proto", "=https"]
    obj = json.loads(subprocess.check_output([*cmd, FIGSHARE]))
    if obj["doi"] != "10.26188/24296032.v1" or len(obj["files"]) != 21:
        raise ValueError("Unexpected release")
    for f in obj["files"]:
        if not re.fullmatch(r"RAW_csv_Sub\d+\.zip", f["name"]):
            raise ValueError("Archive name")
        n = int(f["id"])
        dst = target / str(n)
        if not dst.exists():
            data = subprocess.check_output(
                [
                    *cmd,
                    "--max-filesize",
                    str(TAIL),
                    "-r",
                    f"-{TAIL}",
                    f"https://ndownloader.figshare.com/files/{n}",
                ]
            )
            if len(data) != TAIL:
                raise ValueError("Byte range was not served")
            with dst.open("xb") as out:
                out.write(data)


def records(target):
    files = sorted(p for p in target.iterdir() if p.is_file() and p.name.isdigit())
    blob = [p.read_bytes() for p in files]
    if len(files) != 21 or hashlib.sha256(b"".join(blob)).hexdigest() != RANGES:
        raise ValueError("Incomplete or altered archive tails")
    for data in blob:
        with ZipFile(io.BytesIO(data)) as z:
            for info in z.infolist():
                match = PREF.fullmatch(info.filename)
                if not match:
                    continue
                if info.header_offset < 0:
                    raise ValueError("Incomplete trial")
                uid, when, session = match.groups()
                yield "S" + uid, when.lower(), session, z.read(info).decode("utf-8-sig")


def table(directory):
    root = ET.fromstring(verify(directory / "oa11189391.xml", PAPER))
    if "10.1038/s41597-024-03444-4" not in "".join(root.itertext()):
        raise ValueError("Article identifier missing")
    data = root.findall(".//table-wrap")

    def rows(index):
        return [
            ["".join(c.itertext()).strip() for c in row]
            for row in data[index].findall("table/tbody/tr")
        ]

    info = rows(0)
    if len(info) != 21 or [r[0] for r in info] != [f"S{i}" for i in range(1, 22)]:
        raise ValueError("Check Table 1")
    if not all(
        x in "".join(data[0].itertext())
        for x in ["Cadence", "Pref. walk speed", "Weight"]
    ):
        raise ValueError("Check headers")
    subjects = {
        r[0]: {
            "ID": r[0],
            "height": 100 * float(r[2]),
            "kg": float(r[3]),
            "v": float(r[8]) * 3.6,
            "cadence": float(r[7]),
        }
        for r in info
    }
    set_speed = []
    for r in rows(2):
        if r[0] not in subjects:
            continue
        for speed, col in ((0.8, 3), (1.1, 5)):
            set_speed.append(
                {**subjects[r[0]], "v": round(speed * 3.6, 2), "cadence": float(r[col])}
            )
    if len(set_speed) != 42:
        raise ValueError("Check preferred cadences")
    return subjects, set_speed


def preferred(directory, subjects):
    # Compare gross oxygen, not the paper's net metabolic cost in W/kg.
    rows = []
    seen = set()
    for uid, when, session, text in records(directory / "gait" / "melbourne"):
        if (uid, when, session) in seen:
            raise ValueError("Duplicate test")
        seen.add((uid, when, session))
        obs = list(csv.DictReader(io.StringIO(text), delimiter=";"))
        times = [float(item["T(sec)"]) for item in obs]
        if any(b <= a for a, b in pairwise(times)):
            continue
        q = subjects[uid]
        data = [float(item["VO2(ml/min)"] or "nan") / q["kg"] for item in obs]
        measured = gas_exchange.ending_mean(times, data)
        if math.isfinite(measured):
            rows.append(
                {**q, "oxygen": measured, "span": times[-1] - times[0], "when": when}
            )
    if len(seen) != 75:
        raise ValueError("Number of preferred speed tests changed")
    return rows


def krakow(directory):
    gas_exchange.verify(directory)
    with (directory / "participants.csv").open(encoding="utf-8-sig", newline="") as f:
        subjects = list(csv.DictReader(f))
    return [
        {
            "ID": p["subject_id"],
            "v": float(p["preferred_speed_km_h"]),
            "height": float(p["height_cm"]),
            "oxygen": gas_exchange.observations(
                directory / (p["subject_id"] + "_free_breathing_spirometry.csv")
            )["oxygen"],
        }
        for p in subjects
    ]


def summarize(df, target="oxygen"):
    models = (
        ("spm", "noHeight", "fixed")
        if target == "cadence"
        else ("demand", "acsm", None)
    )
    if df.ID.nunique() < 10 or not df.v.between(1.6, 6.5).all():
        raise ValueError("Check sample or speed")
    return {"n": int(df.ID.nunique()), "bouts": len(df), **score(df, target, *models)}


def results(directory, agh):
    import pandas as pd

    subjects, fixed = table(directory)
    selected = predict(pd.DataFrame(subjects.values()))
    speeds = predict(pd.DataFrame(fixed))
    oxygen = predict(pd.DataFrame(preferred(directory, subjects)))
    polish = predict(pd.DataFrame(krakow(agh)))
    return {
        "agh": summarize(polish),
        "preferred": summarize(selected, "cadence"),
        "set": summarize(speeds, "cadence"),
        "slow": summarize(speeds[speeds.v == 2.88], "cadence"),
        "fast": summarize(speeds[speeds.v == 3.96], "cadence"),
        "oxygen": summarize(oxygen),
        "start": summarize(oxygen[oxygen.when == "start"]),
        "end": summarize(oxygen[oxygen.when == "end"]),
        "duration": summarize(oxygen[oxygen.span.between(330, 420)]),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("agh", type=Path)
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if args.fetch:
        fetch(args.directory / "gait" / "melbourne")
    result = results(args.directory, args.agh)
    for key, r in result.items():
        print(key, r)
    js = (
        "// Group checks on CC BY 4.0 walking studies. Sources and changes in tools/evidence/WALKING.md.\n"
        "(globalThis.HWMStudio ||= {}).LevelChecks = "
        + json.dumps(result, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )
    path = DYNAMICS.with_name("hwm_level_checks.js")
    if args.check:
        if path.read_text() != js:
            raise SystemExit("Walking transfer results changed")
    else:
        path.write_text(js)

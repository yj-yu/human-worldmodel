"""Read the outcomes only after 3c70dc02. Public summary statistics only."""

from __future__ import annotations

import argparse
import json
import re
from hashlib import sha256
from pathlib import Path

from . import cohort_effisaem as sim
from . import cohort_effisaem_source as src
from .exposure_train import simplify

LOCK = "3c70dc02b717a9167f6d0b98368274165453819f"
DIGEST = "f191b055af7c270cc50bfbc1b4e09bcc110cc807cdf6e79af4ddc9b38049c39b"
FILE = Path(__file__).with_suffix(".json")


def change(value):
    """Convert a published baseline minus endpoint to endpoint minus baseline."""
    match = re.fullmatch(r"(\d+\.\d+) \((\d+\.\d+), (\d+\.\d+)\)", value)
    if not match:
        raise ValueError("Unexpected change notation")
    mean, lo, hi = map(float, match.groups())
    if not lo <= mean <= hi or lo < 0:
        raise ValueError("Review interval")
    return {
        "change": -mean,
        "lo": -hi,
        "hi": -lo,
        "digits": len(match[1].split(".")[1]),
    }


def observation(row, expected):
    base = src.pair(src.text(row[-4]))
    if expected != base:
        raise ValueError("Baseline differs from frozen file")
    end = src.pair(src.text(row[-3]))
    diff = change(src.text(row[-2]))
    raw = end["mean"] - base["mean"]
    half = 0.5 * 10 ** (-diff["digits"])
    # Both displayed means have precision 0.1 in these rows.
    ok = abs(raw - diff["change"]) <= 0.1 + half + 1e-10
    return {"end": end, **diff, "subtraction": raw, "consistent": ok}


def flow(x):
    body = next(
        s
        for s in x.findall("body/sec/sec")
        if src.text(s.find("title")) == "Patients’ disposition"
    )
    numbers = [int(s) for s in re.findall(r"\b\d+\b", src.text(body.find("p")))]
    if numbers != [
        1,
        1600,
        1498,
        10,
        1449,
        1411,
        1299,
        10,
        112,
        25,
        1355,
        15,
        1340,
        1238,
        10,
        102,
        25,
        12,
    ]:
        raise ValueError("Review disposition " + str(numbers))
    if "1449 subjects initiating" not in src.text(
        x.find("front/article-meta/abstract")
    ):
        raise ValueError("Recheck starting denominators")
    return {
        "screened": 1600,
        "enrolled_body": 1498,
        "initiated_abstract": 1449,
        "week6": 1449,
        "continued": 1411,
        "week12": 1355,
        "finished": 1340,
        "continued_at_10": 1238,
        "switched_by_end": 102,
    }


def extract(path):
    if sha256(sim.FILE.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Changed pre-scoring forecasts")
    if src.extract(path) != src.read():
        raise ValueError("Different baseline extraction")
    x = src.article(path)
    b = src.read()
    table = src.table(x, 2)
    if src.text(table.find("thead/tr")[-2]) != "Mean difference (95% CI-Lower, Upper)":
        raise ValueError("Check outcome column")
    rows = table.findall("tbody/tr")
    obs = {"all": observation(rows[0], b["baseline"]["a1c"])}
    for group, j in zip(src.FAMILIES, (1, 3, 5, 10, 13), strict=True):
        for i, key in enumerate(src.FAMILIES[group]):
            obs[key] = observation(rows[i + j], b["partitions"][group][key]["baseline"])
    glc = src.table(x, 3).findall("tbody/tr")
    if (
        src.text(glc[15][0]) != "FPG (mmoL/L)"
        or src.text(glc[18][0]) != "PG 2HABF (mmoL/L)"
        or any(src.text(glc[k][1]) != "All subjects" for k in (15, 18))
    ):
        raise ValueError("Unexpected glucose endpoint")
    return simplify(
        {
            "lock": LOCK,
            "digest": DIGEST,
            "source": src.SHA,
            "flow": flow(x),
            "a1c": obs,
            "fpg_mmol": observation(glc[15], b["baseline"]["fpg_mmol"]),
            "post_hoc_two_hours_mmol": observation(glc[18], {"mean": 16.4, "sd": 3.5}),
        }
    )


def read():
    d = json.loads(FILE.read_bytes())
    if (
        d["lock"] != LOCK
        or d["source"] != src.SHA
        or d["digest"] != DIGEST
        or sha256(sim.FILE.read_bytes()).hexdigest() != DIGEST
    ):
        raise ValueError("Check scoring source")
    return d


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("path", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    d = extract(args.path)
    if args.write:
        FILE.write_text(json.dumps(d, indent=2, allow_nan=False) + "\n")
    if d != read():
        raise ValueError("Review encoded outcomes")
    print(d["flow"])
    print(len(d["a1c"]), [k for k, v in d["a1c"].items() if not v["consistent"]])


if __name__ == "__main__":
    main()

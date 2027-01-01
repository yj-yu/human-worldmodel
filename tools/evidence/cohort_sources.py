"""Pinned public survey and registry snapshots. Never cache data in a checkout."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]
HASHES = json.loads(Path(__file__).with_name("cohort_sources.json").read_bytes())
EARLIER = ("E", "F")
YEARS = {"E": 2007, "F": 2009, "G": 2011, "H": 2013, "I": 2015, "P": 2017, "L": 2021}
TRAIN = ("G", "H", "I", "P")
PREFIX = "https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public"
PARTS = ("DEMO", "DIQ", "BMX", "GHB", "BIOPRO", "GLU")


def name(cycle, part):
    if cycle not in YEARS or part not in PARTS:
        raise ValueError("Unknown NHANES release")
    return ("P_" + part if cycle == "P" else f"{part}_{cycle}") + ".xpt"


def links(scope):
    if scope == "earlier":
        return {
            "earlier": {
                f"{name(cycle, part)}": f"{PREFIX}/{YEARS[cycle]}/DataFiles/{name(cycle, part)}"
                for cycle in EARLIER
                for part in PARTS
            }
        }
    if scope in ("fit", "validation"):
        return {
            "survey": {
                f"{filename}": f"{PREFIX}/{YEARS[c]}/DataFiles/{filename}"
                for c in (TRAIN if scope == "fit" else ["L"])
                for part in PARTS
                if (filename := name(c, part))
            }
        }
    if scope == "trials":
        return {
            "trials": {
                k: "https://clinicaltrials.gov/api/v2/studies/" + k[:-5]
                for k in HASHES[scope]
            }
        }
    if scope == "model":
        return {
            "article": {
                "fgart5014782.xml": "https://pmc-oa-opendata.s3.amazonaws.com/PMC5014782.1/PMC5014782.1.xml"
            },
            "supplement": {
                "hmBaron.docx": "https://pmc-oa-opendata.s3.amazonaws.com/PMC5014782.1/13300_2016_174_MOESM1_ESM.docx"
            },
        }
    raise ValueError(scope)


def checked(folder, block, filename, *, url=None):
    expected = HASHES[block][filename]
    path = (Path(folder) / filename).resolve()
    if path.is_relative_to(ROOT):
        raise ValueError("Keep the source cache outside the checkout")
    if path.exists():
        data = path.read_bytes()
    elif url:
        with urlopen(url, timeout=60) as response:
            data = response.read(50_000_000)
    else:
        raise FileNotFoundError(filename)
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError(
            f"{filename} differs from the public snapshot. Review the revision before use."
        )
    if not path.exists():
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with path.open("xb") as stream:
            path.chmod(0o600)
            stream.write(data)
    return data


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "scope", choices=("fit", "validation", "trials", "model", "earlier")
    )
    cli.add_argument("cache", type=Path)
    cli.add_argument("--download", action="store_true")
    args = cli.parse_args()
    for block, paths in links(args.scope).items():
        for file, url in paths.items():
            checked(args.cache, block, file, url=url if args.download else None)
            print(file, HASHES[block][file])


if __name__ == "__main__":
    main()

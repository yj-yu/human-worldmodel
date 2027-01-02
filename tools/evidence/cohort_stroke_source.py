"""International Stroke Trial release 2. Anonymised ODC-By database.

Keep the official file outside the repository. No individual or hospital
identifiers, dates, auxiliary treatments, follow-up comments or existing
trial forecasts enter a model. Return only a non-identifying cluster
index for split and variance calculations. Never log rows.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import urllib.request
from pathlib import Path

import numpy as np

from human_worldmodel.trials import stroke

ROOT = Path(__file__).resolve().parents[2]
DOI = "10.7488/ds/104"
LICENSE = "https://opendatacommons.org/licenses/by/1-0/"
CREDIT = "Sandercock et al., International Stroke Trial database (version 2), University of Edinburgh, https://doi.org/10.7488/ds/104. ODC-By 1.0. New split, simulations and aggregate analysis by Human World Model."
URL = "https://datashare.ed.ac.uk/server/api/core/bitstreams/eca52b56-6d1b-47b3-814a-0b7089f8c870/content"
NAME = "IST_corrected.csv"
SIZE = 4798288
CHECKSUM = "c233a72eef0aa30b23569b2017ed17dd"
N = 19435
SALT = b"hwm-ist-hospital-v1/"
BASE = (
    "HOSPNUM",
    "RDELAY",
    "RCONSC",
    "SEX",
    "AGE",
    "RSLEEP",
    "RATRIAL",
    "RCT",
    "RVISINF",
    "RHEP24",
    "RASP3",
    "RSBP",
    *(f"RDEF{i}" for i in range(1, 9)),
    "RXASP",
    "RXHEP",
)
FOLLOW = ("SET14D", "ID14", "OCCODE", "ISC14", "H14", "TRAN14")
OUTCOMES = ("early", "final", *stroke.EVENTS)


def verified(b):
    if len(b) != SIZE or hashlib.md5(b, usedforsecurity=False).hexdigest() != CHECKSUM:
        raise ValueError("Use the corrected CSV from Edinburgh, version 2")
    return b


def location(directory):
    folder = Path(directory).resolve()
    path = folder / NAME
    if folder.is_relative_to(ROOT) or path.is_symlink():
        raise ValueError("Use a private working directory outside this repository")
    return path


def fetch(directory):
    path = location(directory)
    if path.exists():
        verified(path.read_bytes())
        return
    with urllib.request.urlopen(URL, timeout=90) as src:
        b = verified(src.read(SIZE + 1))
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with path.open("xb") as f:
        path.chmod(0o600)
        f.write(b)


def _rows(b):
    text = b.decode("cp1252", errors="replace").lstrip("ï»¿")
    delim = max(",;\t", key=text.splitlines()[0].count)
    rows = csv.reader(io.StringIO(text, newline=""), delimiter=delim)
    head = [a.strip().upper() for a in next(rows)]
    use = BASE + FOLLOW
    if any(head.count(a) != 1 for a in use):
        raise ValueError(
            "Missing or duplicate study columns: "
            + ",".join(a for a in use if head.count(a) != 1)
        )
    columns = {key: head.index(key) for key in use}
    for row in rows:
        if not row:
            continue
        if len(row) != len(head):
            raise ValueError("Check row width and delimiter")
        yield row, columns


def _clean(raw):
    v = raw.strip().strip('"').upper()
    return v.removesuffix(".0") if v.endswith(".0") else v


def hospital(raw):
    label = _clean(raw)
    if not label:
        raise ValueError("Missing hospital number")
    if label.isdecimal():
        label = str(int(label))
    return hashlib.sha256(SALT + label.encode("utf-8")).digest()


def held(code):
    return int.from_bytes(code[:4], "big") % 3 == 0


def _number(v, lo, hi):
    try:
        x = float(v.replace(",", "."))
    except ValueError:
        return -1
    return x if lo <= x <= hi else -1


def bit(v):
    if v in ("Y", "1"):
        return 1
    if v in ("N", "0"):
        return 0
    if v in ("", "NA", "N/A", "U", "?", "9", "8", ".", "C", "UNK"):
        return -1
    raise ValueError("Unexpected binary encoding")


def profile(r):
    if r["SEX"] not in ("M", "F"):
        raise ValueError("Unknown recorded sex code")
    conscious = {"F": 0, "D": 1, "U": 2}.get(r["RCONSC"], -1)
    scan = bit(r["RCT"])
    if scan == 1:
        flag = bit(r["RVISINF"])
        scan = 1 + flag if flag >= 0 else -1
    signs = [bit(r[f"RDEF{i}"]) for i in range(1, 9)]
    return [
        _number(r["AGE"], 18, 110),
        int(r["SEX"] == "F"),
        _number(r["RSBP"], 40, 320),
        _number(r["RDELAY"], 0, 48),
        *[bit(r[k]) for k in ("RSLEEP", "RASP3", "RHEP24", "RATRIAL")],
        conscious,
        scan,
        *[v if v >= 0 else 2 for v in signs],
    ]


def assignment(r):
    a = bit(r["RXASP"])
    h = {"N": 0, "L": 1, "M": 2, "H": 2}.get(r["RXHEP"])
    if a < 0 or h is None:
        raise ValueError("Unknown allocation")
    return a, h


def responses(r):
    known = bit(r["SET14D"])
    early = bit(r["ID14"]) if known == 1 else -1
    final = _number(r["OCCODE"], 1, 4)
    if final not in (-1, 1, 2, 3, 4):
        raise ValueError("Unexpected month-six code")
    return [early, int(final), *[bit(r[k]) for k in FOLLOW[-3:]]]


def _unpack(rows, *, score=False):
    x = []
    arms = []
    labs = []
    cluster = []
    test = []
    groups = {}
    for row, columns in rows:
        start = {key: _clean(row[columns[key]]) for key in BASE}
        code = hospital(start.pop("HOSPNUM"))
        unseen = held(code)
        cluster.append(groups.setdefault(code, len(groups)))
        test.append(unseen)
        x.append(profile(start))
        arms.append(assignment(start))
        if score or not unseen:
            labels = {key: _clean(row[columns[key]]) for key in FOLLOW}
            labs.append(responses(labels))
        else:
            labs.append([-1] * len(OUTCOMES))
    outcomes = dict(zip(OUTCOMES, np.asarray(labs, dtype=int).T, strict=True))
    return (
        stroke.check(x),
        np.array(arms, dtype=int),
        np.array(cluster, dtype=int),
        np.array(test, dtype=bool),
        outcomes,
    )


def load(directory, *, score=False):
    b = verified(location(directory).read_bytes())
    data = _unpack(_rows(b), score=score)
    if (
        len(data[0]) != N
        or len(np.unique(data[2])) < 100
        or not 0.1 < data[3].mean() < 0.6
    ):
        raise ValueError("Unexpected hospital split, stop and verify the release")
    return data


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--download", action="store_true")
    args = p.parse_args()
    if args.download:
        fetch(args.directory)
    x, arms, cluster, test, y = load(args.directory)
    assert all((v[test] == -1).all() for v in y.values())
    print(
        f"Enrollment {len(x)} across {len(np.unique(cluster))} hospital numbers, {test.sum()} held and masked"
    )

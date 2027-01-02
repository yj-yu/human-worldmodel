"""Verify the public file IDs, then read only the requested time window.

Use a scratch directory outside the checkout. No individual trajectory is
written into the public archive. The figure table and the study exports
are two representations of the same published curves.
"""

from __future__ import annotations

import argparse
import csv
import io
from hashlib import sha1
from pathlib import Path
from urllib.request import urlopen

import numpy as np

from . import cohort_kinetic_plan as plan

ORIGIN = (
    f"https://raw.githubusercontent.com/matthiaskoenig/dapagliflozin-model/{plan.REF}/"
)


def get(folder, ref, digest, fetch=False):
    path = Path(folder) / Path(ref).name.lstrip(".")
    if path.exists():
        source = path.read_bytes()
    elif fetch:
        with urlopen(ORIGIN + ref, timeout=45) as r:
            source = r.read(1500000)
    else:
        raise FileNotFoundError(path)
    if (
        sha1(
            f"blob {len(source)}\0".encode() + source, usedforsecurity=False
        ).hexdigest()
        != digest
    ):
        raise ValueError("Profile source changed")
    if not path.exists():
        folder = Path(folder)
        folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        path.write_bytes(source)
    return source


def parse(data):
    return csv.DictReader(io.StringIO(data.decode("utf-8")), delimiter="\t")


def selected(data, subject, *, future=False, figure=False):
    """Keep the observed stage and the held stage in separate calls."""
    allowed = plan.HELD if future else plan.OBSERVED
    out = {}
    for r in parse(data):
        if figure and r["individual"] != subject:
            continue
        # The branch precedes any conversion, checking, comparison or
        # output of a concentration. The acquisition grid is public.
        if r["time_unit"] != "min":
            raise ValueError("Expected minutes")
        hours = float(r["time"]) / 60
        j = int(np.argmin(abs(plan.TIMES - hours)))
        if not np.isfinite(hours) or abs(plan.TIMES[j] - hours) > 0.1:
            raise ValueError("Check visit time")
        if future != (j > plan.LAST):
            continue
        if (
            r["study"] != plan.NAME
            or r["individual"] != subject
            or r["intervention"] != "DAP10"
            or r["substance"] != "dapagliflozin"
            or r["measurement_type"] != "concentration"
            or r["tissue"] != "plasma"
            or r["label"] != "dapagliflozin_" + subject
            or float(r["count"]) != 1
        ):
            raise ValueError("Check profile metadata")
        if figure:
            if r["unit"] != "μg/l":
                raise ValueError("Check figure units")
            factor = 1.0
        else:
            if r["value_unit"] != "mole/meter^3" or r["mean"]:
                raise ValueError("Check exported concentration units")
            factor = 408.873 * 1000
        val = float(r["value"]) * factor
        if j in out or not np.isfinite(val) or val < 0:
            raise ValueError("Duplicate or invalid observation")
        out[j] = val
    if sorted(out) != [int(2 * t) for t in allowed]:
        raise ValueError("Incomplete profile")
    return np.array([out[j] for j in sorted(out)])


def read(folder, *, future=False, fetch=False):
    figure = get(folder, plan.FIGURE, plan.FIG_HASH, fetch)
    curves = []
    for path, h in sorted(plan.BLOBS.items()):
        original = get(folder, path, h, fetch)
        subject = Path(path).stem.split("_dapagliflozin_")[-1]
        x = selected(original, subject, future=future)
        y = selected(figure, subject, future=future, figure=True)
        if not np.allclose(x, y, atol=1e-8, rtol=0):
            raise ValueError("Check molar conversion")
        curves.append(x)
    return np.stack(curves)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path)
    cli.add_argument("--fetch", action="store_true")
    args = cli.parse_args()
    print("Early window shape", read(args.directory, fetch=args.fetch).shape)

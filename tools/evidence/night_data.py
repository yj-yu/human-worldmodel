"""Sleep-EDF Expanded v1.0.0 annotations. Only read the requested split.

Kemp et al., PhysioNet, https://doi.org/10.13026/C2X676, ODC-By 1.0.
Local inputs only. No raw hypnograms, ages or identifiers go in the bundle.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import sleep
else:
    import sleep

SPLITS = ("train", "home", "hospital")
STAGES = ("W", "1", "2", "3+4", "R")
CODE = {s: i for i, k in enumerate(("W", "1", "2", "34", "R")) for s in k}
EPOCHS = 960
SCORED = 720
MINIMUM = 648
SOURCE = "https://physionet.org/files/sleep-edfx/1.0.0/"


@dataclass(frozen=True)
class Night:
    person: int
    stages: np.ndarray
    age: int | None = None

    @property
    def known(self):
        return int((self.stages[:SCORED] >= 0).sum())


def align(blob, lights, hospital):
    """Second arithmetic on the nearest recorded day, including −30 s."""
    labels = sleep.annotations(blob, allow_gaps=hospital)
    h, m, s = map(int, blob[176:184].split(b"."))
    delay = (lights - (3600 * h + 60 * m + s) + 43200) % 86400 - 43200
    if delay % 30 or (not hospital and delay < 0):
        raise ValueError("Lights off is outside the recorded grid")
    start = delay // 30
    text = "?" * max(-start, 0) + labels[max(start, 0) :]
    return np.array(
        [CODE.get(k, -1) for k in text[:EPOCHS].ljust(EPOCHS, "?")], dtype=np.int8
    )


def verified(directory, key, digest, fetch):
    path = directory / key
    if fetch and not path.is_file():
        import hashlib
        import urllib.request

        # Keys come only from the authenticated PhysioNet manifest.
        with urllib.request.urlopen(SOURCE + key, timeout=60) as response:
            raw = response.read()
        if hashlib.sha256(raw).hexdigest() != digest:
            raise ValueError("Source version changed")
        path.parent.mkdir(exist_ok=True, parents=True)
        with path.open("xb") as stream:
            stream.write(raw)
    return sleep.verify(path, digest)


def entries(directory, files, split, fetch):
    if split not in SPLITS:
        raise ValueError("Unknown split")
    if split != "hospital":
        verified(directory, "SC-subjects.xls", files["SC-subjects.xls"], fetch)
        for person, age, lights, _, key in sleep.records(directory, files):
            if person % 2 == int(split == "home"):
                yield person, lights, key, age
        return
    import xlrd

    key = "ST-subjects.xls"
    sheet = xlrd.open_workbook(
        file_contents=verified(directory, key, files[key], fetch)
    ).sheet_by_index(0)
    if (
        sheet.nrows != 24
        or sheet.row_values(0)[3] != "Placebo night"
        or sheet.row_values(1)[3:5] != ["night nr", "lights off"]
    ):
        raise ValueError("Unrecognized ST workbook")
    for i in range(2, sheet.nrows):
        num, age, _, night, lights, _, _ = sheet.row_values(i)
        prefix = f"sleep-telemetry/ST7{int(num):02}{int(night)}"
        (key,) = [
            k for k in files if k.startswith(prefix) and k.endswith("-Hypnogram.edf")
        ]
        yield int(num), round(lights * 86400), key, int(age)


def read(directory, split, fetch=False):
    manifest = verified(directory, "SHA256SUMS.txt", sleep.SUMS, fetch)
    files = {
        k: h for h, k in (row.split() for row in manifest.decode("ascii").splitlines())
    }
    out = []
    for person, lights, key, age in entries(directory, files, split, fetch):
        raw = verified(directory, key, files[key], fetch)
        out.append(Night(person, align(raw, lights, split == "hospital"), age))
    if len(out) != {"train": 78, "home": 75, "hospital": 22}[split]:
        raise ValueError("Study size changed")
    nights = [n for n in out if n.known >= MINIMUM]
    return nights, {
        "input_people": len({n.person for n in out}),
        "input_nights": len(out),
        "people": len({n.person for n in nights}),
        "nights": len(nights),
        "complete": sum(n.known == SCORED for n in nights),
        "scored_epochs": sum(n.known for n in nights),
        "missing_epochs": sum(SCORED - n.known for n in nights),
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path)
    cli.add_argument(
        "--fetch",
        action="store_true",
        help="Download only missing workbooks, manifest and required annotations",
    )
    cli.add_argument("--split", choices=SPLITS)
    args = cli.parse_args()
    for split in [args.split] if args.split else SPLITS:
        print(split, read(args.directory, split, args.fetch)[1])

"""Verify the five-material primary-transmission table against NIST SRD 126.

Run with a directory holding six HTML files. Use --download only for a
fresh retrieval. No source download or upload occurs in the demo.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
from decimal import Decimal
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]
TABLE = ROOT / "src/human_worldmodel/studio3d/assets/hwm_projection_physics.js"
BASE = "https://physics.nist.gov/PhysRefData/XrayMassCoef/"
DIGESTS = {
    "tissue": "fbf297f69630eece350aaebf2bc9f24639f31f191199f895faae34bcc28af1ac",
    "bone": "03b92a3dd278a35918516df050a92d9fa68fe022aa95aaa1bdf81756fe45d7aa",
    "lung": "a2bb1528306ab3c8f3f20a9d8a01f54cf33b18e6e89192ca951177e78b767828",
    "water": "7a0b198eeaab8d003b41ba77f166aecff2d534ea1a5dec61bbefee8f022696d9",
    "air": "c77eaff90018214f3a85e989d3fd7cfa1a64836fe9d356742630a0e9261072e8",
    "tab2": "03bf9815d39f83de30e46b549b3ffb717dad10fafef5b8842f8b7a0f57177f9a",
}
ROWS = {
    "air": "Air, Dry (near sea level)",
    "water": "Water, Liquid",
    "lung": "Lung Tissue (ICRU-44)",
    "tissue": "Tissue, Soft (ICRU-44)",
    "bone": "Bone, Cortical (ICRU-44)",
}
KEV = (40, 50, 60, 80, 100)


def source(folder: Path, key: str, download: bool) -> str:
    path = folder / (key + ".html")
    if download:
        url = BASE + ("" if key == "tab2" else "ComTab/") + path.name
        with urlopen(url, timeout=60) as reply:
            data = reply.read()
    else:
        data = path.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    if digest != DIGESTS[key]:
        raise ValueError(f"{key} SHA-256 changed to {digest}. Inspect the source before changing any pin.")
    if download:
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_bytes(data)
    return data.decode("latin-1")


def table(densities: str, title: str, content: str) -> list[Decimal]:
    """Density + µ/ρ in five explicit rows. Never read the µ_en/ρ column."""
    pattern = (
        rf"<td>\s*{re.escape(title)}\s*</td>"
        + r"\s*<td[^>]*>[^<]*</td>" * 2
        + r"\s*<td[^>]*>\s*([0-9.E+-]+)\s*</td>"
    )
    (density,) = re.findall(pattern, densities, re.I)
    rows = {}
    for line in content.splitlines():
        match = re.fullmatch(r"\s*([0-9.]+E[-+]\d+)\s+([0-9.]+E[-+]\d+)\s+([0-9.]+E[-+]\d+)\s*", line)
        if not match:
            continue
        mev, mu, _ = map(Decimal, match.groups())
        energy = 1000 * mev
        if energy in KEV:
            if energy in rows:
                raise ValueError("Duplicate energy row")
            rows[energy] = mu
    if missing := sorted(set(KEV).difference(rows)):
        raise ValueError(f"Missing energies for {title} in keV {missing}")
    return [Decimal(density), *(rows[e] for e in KEV)]


def verify(folder: Path, download: bool = False) -> None:
    props = json.loads(
        subprocess.check_output(
            [
                "node",
                "-e",
                "globalThis.HWMStudio={};require(process.argv[1]);console.log(JSON.stringify(HWMStudio.ProjectionPhysics))",
                str(TABLE),
            ],
            text=True,
        ),
        parse_float=Decimal,
    )
    if tuple(props["energies"]) != KEV:
        raise ValueError("Unexpected energies")
    data = source(folder, "tab2", download)
    expected = {key: table(data, name, source(folder, key, download)) for key, name in ROWS.items()}
    if expected != props["reference"]:
        raise ValueError("The studio differs from the pinned material tables")
    print("NIST SRD 126 · 6 sources · 5 densities · 25 mass attenuation coefficients verified")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--download", action="store_true")
    args = parser.parse_args()
    verify(args.folder, args.download)

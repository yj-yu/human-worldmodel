"""Verified public building streams from two Harvard CGBC at GSD releases."""

from __future__ import annotations

from hashlib import sha256
from pathlib import Path
from urllib.request import urlopen

# Each item is (Figshare file id, published byte count, SHA-256).
RELEASES = {
    2024: {
        "Weather_station": (
            58434562,
            22644622,
            "58acc6899cdc66ab708527f1f7c893470c64359ff0b9b152293a4c55caceb0c8",
        ),
        "Zone_CO2": (
            58434586,
            65653288,
            "077f1cfb4f7e7d6a745122f95475bed667cbc106a1587b20b7b00052564806ca",
        ),
        "Zone_window": (
            58434577,
            86020875,
            "72cfc42fc83c8561ed769c209973d9583c7c15fb0f6afb61ce9283c81b1cf51b",
        ),
    },
    2025: {
        "Weather_station": (
            65863293,
            25039663,
            "848e10de8559a54f8043aba45b9f69d282d42e44cb2cc177a70d7b72b1a801b1",
        ),
        "Zone_CO2": (
            65863323,
            67188702,
            "0b23b6be6c0d425985111f92c2a37a2c6c493081f5d73e595fa03ff4c0b8fe58",
        ),
        "Zone_window": (
            65863335,
            88159504,
            "1cbe8944bc6f041e1c64e9622559c65a3f156f56eced5972cbf943f55f40df28",
        ),
    },
}


def file_for(root: Path, year: int, name: str, download: bool = False) -> Path:
    ident, size, digest = RELEASES[year][name]
    path = root / str(year) / f"{name}.csv"

    def verify(raw):
        if len(raw) != size or sha256(raw).hexdigest() != digest:
            raise ValueError(f"Unexpected building data in {path.name} for {year}")

    if not path.exists() and download:
        url = f"https://ndownloader.figshare.com/files/{ident}"
        with urlopen(url, timeout=120) as src:
            raw = src.read(size + 1)
        verify(raw)
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_bytes(raw)
    else:
        verify(path.read_bytes())
    return path

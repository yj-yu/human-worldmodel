"""Download just the supervised chair files from the two published ZIPs."""

from __future__ import annotations

import argparse
import gzip
import io
from http.client import IncompleteRead
from pathlib import Path
from time import sleep
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from zipfile import ZipFile

if __package__:
    from .chair_data import STUDIES, records, selected
else:
    from chair_data import STUDIES, records, selected

# Release id, exact ZIP length, prefix of the central directory from the end.
ZIPS = {
    "comfi": (18163808, 10802744268, 625000),
    "miar": (15913753, 3311388143, 350000),
}


class Slice(io.RawIOBase):
    """Seek the ZIP64 directory, then read one requested member at a time."""

    def __init__(self, study):
        release, self.size, tail = ZIPS[study]
        self.url = f"https://zenodo.org/api/records/{release}/files/{STUDIES[study][0]}/content"
        self.pos = 0
        self.fetch(self.size - tail, tail)

    def readable(self):
        return True

    def seekable(self):
        return True

    def seek(self, n, whence=0):
        self.pos = (0, self.pos, self.size)[whence] + n
        if self.pos < 0:
            raise ValueError("Negative seek")
        return self.pos

    def tell(self):
        return self.pos

    def read(self, n=-1):
        n = self.size - self.pos if n < 0 else min(self.size - self.pos, n)
        j = self.pos - self.start
        if j < 0 or j + n > len(self.data):
            raise OSError("Unexpected ZIP extent")
        self.pos += n
        return self.data[j : j + n]

    def fetch(self, start, n):
        if n > 10_000_000 or start < 0 or start + n > self.size:
            raise ValueError("Unexpected record length")
        span = f"{start}-{start + n - 1}"
        headers = {
            "Range": "bytes=" + span,
            "Accept-Encoding": "identity",
            "User-Agent": "HumanWorldmodel/1.0 (optical motion research; https://github.com/yj-yu/human-worldmodel)",
        }
        for attempt in range(3):
            if attempt:
                sleep(2**attempt)
            try:
                with urlopen(Request(self.url, headers=headers), timeout=135) as r:
                    if (
                        r.status != 206
                        or r.headers.get("Content-Range") != f"bytes {span}/{self.size}"
                    ):
                        raise ValueError("Expected byte ranges for this ZIP version")
                    data = r.read(n + 1)
                    if len(data) != n:
                        raise OSError("Short transfer")
                    self.data = data
                    self.start = start
                    return
            except HTTPError as e:
                if e.code < 500 or attempt == 2:
                    raise
            except (OSError, IncompleteRead):
                if attempt == 2:
                    raise


def cache(folder, study):
    f = Path(folder).resolve()
    if f.is_relative_to(Path(__file__).resolve().parents[2]):
        raise ValueError("Choose an external folder")
    f.mkdir(parents=True, exist_ok=True)
    with Slice(study) as source, ZipFile(source) as archive:
        names = selected(study, archive)
        if len(names) != STUDIES[study][1]:
            raise ValueError("Unexpected study contents")
        for i, name in enumerate(names):
            info = archive.getinfo(name)
            if info.file_size > 10_000_000:
                raise ValueError("Unexpected member size")
            filename = (
                f"{i:02}_centers.csv.gz"
                if study == "comfi"
                else f"LGMIAR{i:02}_sit2stand.edf.gz"
            )
            dest = f / filename
            if not dest.exists():
                source.fetch(info.header_offset, info.compress_size + 512)
                payload = archive.read(info)
                with dest.open("xb") as g:
                    g.write(gzip.compress(payload, mtime=0))
    print(study, len(records(f, study)), "verified")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data", type=Path)
    args = parser.parse_args()
    for study in STUDIES:
        cache(args.data, study)

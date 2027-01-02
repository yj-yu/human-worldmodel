# SPDX-License-Identifier: MIT
"""Obtain the fixed sample from the public 2019 release, without parsing measurements."""

from __future__ import annotations

import argparse
import gzip
import hashlib
import os
import re
import tempfile
import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import urlopen

import records

RELEASE = "challenge-2019/1.0.0/training/training_setB/"
PROVIDERS = {
    "s3": "https://physionet-open.s3.amazonaws.com/" + RELEASE,
    "physionet": "https://physionet.org/files/" + RELEASE,
}
TOP = 5000
LIST_SHA = "eb6b07b71efbe8d7a3539c06a9b84268708d30603d2cfc5b0b6603f006074e48"
SAMPLE_SHA = None
MAX_BYTES = 2**19


def get(url, max_bytes):
    """Read a size-bounded blob. Never include URLs containing record keys in errors."""
    for retry in range(4):
        try:
            with urlopen(url, timeout=45) as response:
                if response.status != 200:
                    raise ValueError("Unexpected HTTP status")
                data = response.read(max_bytes + 1)
            if len(data) > max_bytes or not data:
                raise ValueError("Unexpected body length")
            return data
        except HTTPError as e:
            status = e.code
            if status in (400, 401, 403, 404, 429):
                break
        except (OSError, URLError):
            status = "network error"
        if retry < 3:
            time.sleep(2 ** (retry + 1))
    raise OSError(f"Could not read the public release ({status})") from None


def listing(html):
    names = sorted(re.findall(rb'href="(p[0-9]+[.]psv)"', html))
    sha = hashlib.sha256(b"".join(k + b"\n" for k in names)).hexdigest()
    if len(set(names)) != 20000 or len(names) != 20000 or sha != LIST_SHA:
        raise ValueError("Unexpected training set listing")
    return sorted(
        names, key=lambda name: hashlib.sha256(b"HWM-directions-1/" + name).digest()
    )[:TOP]


def path(folder, n):
    if not 0 <= n < TOP:
        raise ValueError("Only the planned sample is available")
    return records.external(records.external(folder) / f"series-{n:04d}.gz")


def raw(folder, n):
    with gzip.open(path(folder, n), "rb") as stream:
        data = stream.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES or not data.startswith(b"HR|O2Sat|"):
        raise ValueError("Unexpected measurement file")
    return data


def digest(folder):
    """Length framing makes concatenation unambiguous. One digest for all files."""
    hasher = hashlib.sha256()
    for i in range(TOP):
        data = raw(folder, i)
        hasher.update(len(data).to_bytes(8, "big"))
        hasher.update(data)
    answer = hasher.hexdigest()
    if SAMPLE_SHA and answer != SAMPLE_SHA:
        raise ValueError("Different release or sample")
    return answer


def fetch(folder, provider, limit=TOP):
    """Resume by ordinal number. At most two outstanding requests, with pacing."""
    if not 1 <= limit <= TOP:
        raise ValueError("Sample size fixed")
    folder = records.external(folder)
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    paths = listing(get(PROVIDERS["physionet"], 4000000))
    missing = [j for j in range(limit) if not path(folder, j).exists()]
    print(
        "Planned sample",
        TOP,
        "checkpoint",
        limit,
        "unavailable locally",
        len(missing),
        flush=True,
    )

    def one(j):
        content = get(PROVIDERS[provider] + paths[j].decode("ascii"), MAX_BYTES)
        if not content.startswith(b"HR|O2Sat|"):
            raise ValueError("Unexpected header")
        outfile = path(folder, j)
        with tempfile.TemporaryDirectory(dir=folder) as local:
            tmp = Path(local) / "part"
            tmp.write_bytes(gzip.compress(content, mtime=0))
            os.chmod(tmp, 0o600)
            os.link(tmp, outfile)

    pending = deque()
    with ThreadPoolExecutor(max_workers=2) as pool:
        for done, j in enumerate(missing):
            if len(pending) == 2:
                pending.popleft().result()
            if done and done % 100 == 0:
                print("Fetched batch", done, "of", len(missing), flush=True)
            pending.append(pool.submit(one, j))
            time.sleep(0.3)
        for job in pending:
            job.result()
    if limit == TOP:
        print("Complete sample", digest(folder), flush=True)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--hospital", type=Path, required=True)
    p.add_argument("--provider", choices=PROVIDERS, default="s3")
    p.add_argument("--verify", action="store_true")
    args = p.parse_args()
    if args.verify:
        print("Complete sample", digest(args.hospital))
    else:
        fetch(args.hospital, args.provider)


if __name__ == "__main__":
    main()

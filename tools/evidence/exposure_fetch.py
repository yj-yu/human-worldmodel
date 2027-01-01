"""Optional public sources for the adult empagliflozin research examples.

Use the publisher's terms. Download to a new private directory outside
the checkout. Public group data only. Never fetch for the client or CI.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from .exposure_outcomes import ARTICLES, BARS, REGISTRY
from .exposure_sources import JAPAN_SHA

STORE = "https://pmc-oa-opendata.s3.amazonaws.com/"
CLINICAL = "https://clinicaltrials.gov/api/v2/studies/"
ROOT = Path(__file__).resolve().parents[2]


def requests():
    yield (
        "fgJapan.pdf",
        "https://www.jstage.jst.go.jp/article/dmpk/28/3/28_DMPK-12-RG-082/_pdf",
        JAPAN_SHA,
    )
    for key, h in ARTICLES.items():
        v = f"PMC{key}.1"
        yield ("fgart" + key + ".xml", STORE + v + "/" + v + ".xml", h)
    yield ("fgSeman.jpg", STORE + "PMC3927118.1/40262_2013_126_Fig2_HTML.jpg", BARS)
    for k in ("01451775", *REGISTRY):
        name = "NCT" + k
        yield (name + ".json", CLINICAL + name, None)


def check(name, body, digest):
    value = hashlib.sha256(body).hexdigest()
    if digest:
        if digest != value:
            raise ValueError(f"Check source version for {name}")
    else:
        r = json.loads(body)
        key = r["protocolSection"]["identificationModule"]["nctId"]
        if name != key + ".json" or not r.get("resultsSection", {}).get(
            "outcomeMeasuresModule"
        ):
            raise ValueError(f"Check registry identity for {name}")
    return value


def combination_requests():
    from .exposure_combination import MEXICO, TRIALS

    for name, (url, sha) in MEXICO.items():
        yield name, url, sha
    for k in TRIALS:
        name = "NCT" + k
        yield name + ".json", CLINICAL + name, None


def fetch(directory, combination=False, profiles=False):
    folder = Path(directory).resolve()
    if folder.is_relative_to(ROOT):
        raise ValueError("Use a directory outside the repository")
    folder.mkdir(exist_ok=True, parents=True, mode=0o700)
    resources = combination_requests() if combination else requests()
    if profiles:
        from . import exposure_profiles

        resources = exposure_profiles.requests()
    for name, url, digest in resources:
        path = folder / name
        if path.is_symlink():
            raise ValueError("Refusing symbolic link")
        if path.exists():
            value = check(name, path.read_bytes(), digest)
        else:
            req = Request(
                url,
                headers={
                    "User-Agent": "human-worldmodel/1.0 public adult trial summaries"
                },
            )
            for attempt in range(3):
                try:
                    with urlopen(req, timeout=70) as response:
                        if urlsplit(response.url).scheme != "https":
                            raise ValueError("Expected HTTPS")
                        body = response.read(8_000_001)
                    break
                except OSError as exc:
                    if attempt == 2 or (
                        isinstance(exc, HTTPError)
                        and exc.code not in (408, 429, 500, 502, 503, 504)
                    ):
                        raise
                    time.sleep(2 ** (attempt + 1))
            if len(body) > 8_000_000:
                raise ValueError("Unexpected size")
            value = check(name, body, digest)
            with path.open("xb") as stream:
                stream.write(body)
        print(name, value, flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory")
    group = p.add_mutually_exclusive_group()
    group.add_argument(
        "--profiles", action="store_true", help="Only the third transfer check"
    )
    group.add_argument(
        "--combination", action="store_true", help="Only the second transfer check"
    )
    args = p.parse_args()
    fetch(args.directory, args.combination, args.profiles)

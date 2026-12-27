"""Independent, channel-only verifier for the exploratory pitch relation.

No least squares, NumPy, or training code. Obtain a scale from one sample
of B13 for each participant. Then test all trials of every other code.
"""

import csv
import hashlib
import math
import sys
import zipfile
from collections import Counter, defaultdict
from io import TextIOWrapper
from pathlib import Path


def audit(path):
    counts = Counter()
    with path.open("rb") as archive:
        if (
            hashlib.file_digest(archive, "sha256").hexdigest()
            != "85172bb3c61f93339250f1824078bbc8870040cf3227f5cb39562c29081e3157"
        ):
            raise ValueError("Unexpected archive")
    with zipfile.ZipFile(path) as z:
        subjects = defaultdict(list)
        exists = set(z.namelist())
        sha = Counter()
        for f in z.infolist():
            bits = f.filename.split("/")
            if (
                len(bits) != 4
                or bits[2] != "kinem_recalibrated"
                or not f.filename.endswith(".csv")
            ):
                continue
            k = bits[-1].split("_")[0]
            partner = "/".join(
                bits[:2] + ["kinem", bits[3].replace("-recalibrated-", "-")]
            )
            h = hashlib.sha256(z.read(f)).digest()
            sha[h] += 1
            subjects[bits[1]].append((k, partner, f, h))
        assert sum(sha.values()) == 14885 and len(subjects) == 63
        counts["excluded"] = sum(n for n in sha.values() if n > 1)
        factors = []
        max_res = 0.0
        for trials in subjects.values():
            coef = None
            for k, name, f, h in sorted(trials, key=lambda r: r[0] != "B13"):
                if sha[h] > 1:
                    continue
                assert name in exists
                train = k in ("B13", "B14", "B15", "B16")
                counts["trials"] += 1
                with z.open(name) as raw, z.open(f) as corrected:
                    left = csv.reader(TextIOWrapper(raw, encoding="ascii"))
                    right = csv.reader(TextIOWrapper(corrected, encoding="ascii"))
                    for i in range(396 if k.startswith("C") else 198):
                        x, y = float(next(left)[20]), float(next(right)[20])
                        if coef is None:
                            if k != "B13":
                                raise ValueError("missing pitch calibration")
                            if abs(x) < 2:
                                continue
                            coef = y / (x * x)
                            factors.append(coef)
                        if train:
                            continue
                        diff = abs(y - x * x * coef)
                        assert math.isfinite(diff) and diff <= 1e-6 and coef > 0
                        max_res = max(diff, max_res)
                        counts["frames"] += 1
                        counts["negative_before"] += x < 0
                        counts["negative_after"] += y < 0
        assert counts == {
            "excluded": 4,
            "trials": 14881,
            "frames": 4129488,
            "negative_before": 2534801,
            "negative_after": 0,
        }
        assert len(factors) == 63 and len({round(x, 8) for x in factors}) == 2
        print(dict(counts), len(factors), len({round(x, 8) for x in factors}), max_res)


if __name__ == "__main__":
    audit(Path(sys.argv[1]))

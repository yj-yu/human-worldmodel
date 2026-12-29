"""Evaluate fixed IBC spatial summaries on two ds000114 visits.

FitLins run-level t maps are read only from an external directory. The only
released output is aggregate. See MOTOR_TRANSFER_PLAN.md and MOTOR.md.
"""

from __future__ import annotations
import argparse
import csv
import hashlib
import gzip
import json
from pathlib import Path
import struct
from urllib.request import urlopen
import numpy as np

if __package__:
    from . import ibc_motor as ibc
else:
    import ibc_motor as ibc

HERE = Path(__file__).resolve().parent
ORIGIN = (-96.5, -132.5, -78.5)
SHAPE = (97, 115, 97)
SPACING = 2
BUCKET = "https://openneuro-derivatives.s3.amazonaws.com/"
RUN = "fitlins/ds000114-fitlins/task-fingerfootlips/node-runLevel/"
MANIFEST = "19c85f5bc1b0803d1a3372a9a952f99819f46b1de71b367a21f56eedf8d463e0"
VISITS = ("ses-test", "ses-retest")
TARGETS = ("finger", "foot")


def sources():
    s = (HERE / "motor_transfer.tsv").read_text(encoding="ascii")
    if hashlib.sha256(s.encode("ascii")).hexdigest() != MANIFEST:
        raise ValueError("Unexpected transfer manifest")
    hashes = {
        (r["unit"], r["visit"], r["field"]): r["sha256"]
        for r in csv.DictReader(s.splitlines(), delimiter="\t")
    }
    if len(hashes) != 80:
        raise ValueError("Incomplete transfer manifest")
    return hashes


def paths(p, v):
    tag = p + "_" + v
    return {
        "finger": RUN + f"{p}/{v}/{tag}_contrast-footlipsvfinger_stat-t_statmap.nii.gz",
        "foot": RUN + f"{p}/{v}/{tag}_contrast-fingerlipsvfoot_stat-t_statmap.nii.gz",
        "motion": f"fmriprep/ds000114-fmriprep/{p}/{v}/func/{tag}_task-fingerfootlips_desc-confounds_timeseries.tsv",
        "design": RUN + f"reports/{p}/{v}/figures/{tag}_task-fingerfootlips_design.svg",
    }


def fetch(folder, download=False):
    folder = folder.resolve()
    if folder.is_relative_to(ibc.ROOT):
        raise ValueError("Use a source directory outside this repository")
    if download:
        folder.mkdir(parents=True, exist_ok=True)
    hashes = sources()
    for n in range(1, 11):
        p = f"sub-{n:02d}"
        for v in VISITS:
            files = {}
            for k, key in paths(p, v).items():
                path = folder / Path(key).name
                local = path.exists()
                if download and not local:
                    with urlopen(BUCKET + key, timeout=120) as src:
                        blob = src.read(10_000_000)
                else:
                    blob = path.read_bytes()
                if hashlib.sha256(blob).hexdigest() != hashes[p, v, k]:
                    raise ValueError("Unexpected bytes for " + path.name)
                if not local:
                    with path.open("xb") as f:
                        f.write(blob)
                files[k] = blob
            yield files


def read_t(blob):
    raw = gzip.decompress(blob)
    for off, fmt, expected in [
        (0, "i", (348,)),
        (40, "8h", (3, *SHAPE, 1, 1, 1, 1)),
        (70, "2h", (64, 64)),
        (76, "4f", (1, 2, 2, 2)),
        (108, "3f", (352, 1, 0)),
        (252, "2h", (0, 2)),
        (280, "12f", (2, 0, 0, ORIGIN[0], 0, 2, 0, ORIGIN[1], 0, 0, 2, ORIGIN[2])),
        (344, "4s", (b"n+1\0",)),
    ]:
        if struct.unpack_from("<" + fmt, raw, off) != expected:
            raise ValueError("Unexpected FitLins header")
    return np.frombuffer(raw, dtype="<f8", offset=352).reshape(SHAPE[::-1])


def locator(indices):
    # Convert IBC cell centres to millimetres first. The two sform origins
    # differ by half steps in addition to the different fields of view.
    ijk = np.array(np.unravel_index(indices, ibc.SHAPE[::-1])[::-1])
    xyz = ijk * ibc.SPACING + np.asarray(ibc.ORIGIN)[:, None]
    return (xyz - np.asarray(ORIGIN)[:, None]) / SPACING


def sampler(xyz):
    low = np.floor(xyz).astype(int)
    if np.any(low < 0) or np.any(low + 1 >= np.asarray(SHAPE)[:, None]):
        raise ValueError("A training position is outside the released grid")
    frac = xyz - low
    near = np.ravel_multi_index(np.floor(xyz + 0.5).astype(int)[::-1], SHAPE[::-1])
    terms = []
    for dx, dy, dz in np.ndindex((2, 2, 2)):
        corner = np.array([dx, dy, dz])[:, None]
        w = np.prod(np.where(corner, frac, 1 - frac), axis=0)
        ix = np.ravel_multi_index((low + corner)[::-1], SHAPE[::-1])
        terms.append((ix, w))

    def sample(field):
        v = field.ravel()
        available = np.isfinite(v[near]) & (v[near] != 0)
        values = np.where(np.isfinite(v), v, 0.0)
        out = np.zeros(len(near))
        for ix, w in terms:
            out += values[ix] * w
        return out, available

    return sample


def design(files):
    text = files["design"].decode()
    if not all("trial_type." + k in text for k in ("Finger", "Foot", "Lips")):
        raise ValueError("Incomplete task design")
    if not all(k in text for k in ("trans_x", "trans_y", "trans_z", "rot_x", "rot_y", "rot_z")):
        raise ValueError("Missing motion regressor")
    table = csv.DictReader(files["motion"].decode().splitlines(), delimiter="\t")
    fd = [r["framewise_displacement"] for r in table]
    motion = np.array([float(v) for v in fd if v not in ("n/a", "")])
    return len(fd), motion[np.isfinite(motion)]


def bilateral(four):
    return np.stack([(four[:, 0] + four[:, 1]) / 2, (four[:, 2] + four[:, 3]) / 2], axis=1)


def summarize(predictions):
    """Each entry has shape person × visit × contrast, with 2 denoting a tie."""
    output = {}
    scores = {}
    truth = np.arange(2)
    for method, pred in predictions.items():
        ok = pred == truth
        scores[method] = ok.sum(axis=(1, 2))
        output[method] = {
            "correct": int(ok.sum()),
            "byVisitAndMovement": ok.sum(axis=0).tolist(),
            "bothVisits": ok.all(axis=1).sum(axis=0).tolist(),
            "repeat": ((pred[:, 0] == pred[:, 1]) & (pred[:, 0] != 2)).sum(axis=0).tolist(),
            "allFour": int(ok.all(axis=(1, 2)).sum()),
            "ties": int(np.sum(pred == 2)),
        }
    paired = {}
    for a, b in (("region", "peak"), ("full", "region")):
        diff = scores[a] - scores[b]
        paired[a + "_" + b] = [int(np.sum(diff > 0)), int(np.sum(diff == 0)), int(np.sum(diff < 0))]
    return {"scores": output, "winsTiesLosses": paired}


def evaluate(training, external):
    support, templates = ibc.training(training, list(range(len(training))))
    bank = templates[:4]
    chosen = ibc.selections(bank)
    sample = sampler(locator(support))
    answers = {k: [] for k in ibc.METHODS}
    sizes = {k: np.zeros((4, 2), dtype=int) for k in ibc.METHODS}
    motion = []
    for files in external:
        motion.append(design(files))
        # Both selected FitLins contrasts put the target last with weight -1.
        q = []
        available = []
        for who in TARGETS:
            values, mask = sample(read_t(files[who]))
            q.append(-values)
            available.append(mask)
        for mask in available:
            for k, rows in zip(ibc.METHODS[:2], chosen, strict=True):
                for j, ix in enumerate(rows):
                    sizes[k][j] += (np.count_nonzero(mask[ix]), len(ix))
            sizes["full"][:] += (np.count_nonzero(mask), len(mask))
        scores = ibc.score(np.stack(q), bank, chosen)
        for key, matrix in scores.items():
            answers[key].append(ibc.decide(bilateral(matrix)))
    if len(motion) != 20:
        raise ValueError("Expected 10 test/retest pairs")
    results = summarize({k: np.array(rows).reshape((10, 2, 2)) for k, rows in answers.items()})
    fd = [v for n, v in motion if len(v)]
    combined = np.concatenate(fd)
    results.update(
        {
            "participants": 10,
            "labels": list(TARGETS),
            "visits": list(VISITS),
            "designs": len(motion),
            "coverage": {k: v.tolist() for k, v in sizes.items()},
            "motion": {
                "validRuns": len(fd),
                "frames": sum(n for n, v in motion),
                "finite": len(combined),
                "exceed": int(np.sum(combined > 0.5)),
                "meanMM": round(float(combined.mean()), 5),
                "flagged": sum(int(np.mean(f > 0.5) > 0.2) for f in fd),
            },
        }
    )
    return results


def browser(results):
    return (
        "/* ds000114 transfer counts. Generated by tools/atlas/motor_transfer.py. */\n"
        "globalThis.HWMStudio.MotorRepeat=Object.freeze("
        + json.dumps(results, separators=(",", ":"), allow_nan=False)
        + ");\n"
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("ibc", type=Path)
    p.add_argument("external", type=Path)
    p.add_argument("--download", action="store_true")
    modes = p.add_mutually_exclusive_group()
    modes.add_argument("--write", action="store_true")
    modes.add_argument("--check", action="store_true")
    args = p.parse_args()
    results = evaluate(ibc.load(args.ibc, args.download), fetch(args.external, args.download))
    path = HERE / "motor_transfer.json"
    body = json.dumps(results, indent=2, allow_nan=False) + "\n"
    if not args.check and not args.write:
        print(body, end="")
        return
    file = ibc.ROOT / "src/human_worldmodel/studio3d/assets/hwm_motor_repeat_data.js"
    for target, expected in [(path, body), (file, browser(results))]:
        if args.write:
            target.write_text(expected, encoding="utf8")
        elif target.read_text(encoding="utf8") != expected:
            raise ValueError(f"Mismatch for {target.name}")
        print(target.name, len(expected))


if __name__ == "__main__":
    main()

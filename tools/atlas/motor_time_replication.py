"""Independent check of ds000114 motor RMSE with NiBabel, SciPy and QR.

Optional research environment only. Run after validating the source files
against ibc_maps.tsv, motor_time.tsv and motor_transfer.tsv. No downloaded
inputs or individual results are written. Peak memory is about 4 GB.
"""

import argparse
import csv
import json
from pathlib import Path

import nibabel as nib
import numpy as np
from scipy.linalg import lstsq
from scipy.ndimage import map_coordinates
from scipy.stats import gamma


HERE = Path(__file__).resolve().parent
VISITS = ("test", "retest")


def table(path):
    with path.open(encoding="utf-8") as stream:
        return list(csv.DictReader(stream, delimiter="\t"))


def locations(folder):
    files = table(HERE / "ibc_maps.tsv")
    points = []
    for name in ("left_hand", "right_hand", "left_foot", "right_foot"):
        scans = []
        for row in files:
            if row["contrast"] == name:
                image = nib.load(folder / (row["image"] + ".nii.gz"))
                scans.append(np.asarray(image.dataobj))
        if len(scans) != 12:
            raise ValueError("Expected twelve images per region")
        usable = np.all(np.array(scans) != 0, axis=0)
        ix = np.argwhere(usable & (np.median(scans, axis=0) >= 2))
        points.append(nib.affines.apply_affine(image.affine, ix))
    if list(map(len, points)) != [310, 308, 414, 214]:
        raise ValueError("IBC region size mismatch")
    return points


def scan(folder, tag, points):
    return scanner_contrast(
        folder / (tag + ".nii.gz"),
        folder / (tag + "_mask.nii.gz"),
        folder / (tag + "_task-fingerfootlips_desc-confounds_timeseries.tsv"),
        points,
        184,
    )


def scanner_contrast(series_path, mask_path, confounds_path, points, frames):
    """Check a single preprocessed MNI2009c run without using the production reader."""
    image = nib.load(series_path)
    mask = nib.load(mask_path)
    if image.shape != (97, 115, 97, frames) or not np.array_equal(mask.affine, image.affine):
        raise ValueError("Unexpected four-dimensional scan geometry")
    # Scatter interpolation weights onto the native scanner lattice once.
    # The main pipeline gathers intensities separately on each frame.
    weights = np.zeros((4, *image.shape[:3]))
    for i, p in enumerate(points):
        ijk = nib.affines.apply_affine(np.linalg.inv(image.affine), p).T
        coverage = map_coordinates(mask.get_fdata(), ijk, order=1)
        inside = ijk[:, coverage >= 1 - 1e-7]
        if inside.shape[1] == 0:
            raise ValueError("Missing region")
        base = np.floor(inside).astype(int)
        for offset in np.ndindex((2, 2, 2)):
            cells = base + np.array(offset)[:, None]
            area = np.prod(1 - np.abs(inside - cells), axis=0)
            np.add.at(weights[i], tuple(cells), area / inside.shape[1])
    voxels = np.any(weights != 0, axis=0)
    raw = np.asarray(image.dataobj, dtype=np.float64)
    observed = raw[voxels, :].T @ weights[:, voxels].T
    del raw
    lines = table(confounds_path)
    valid = np.array(
        [
            not any(float(row[k]) for k in row if k.startswith("non_steady_state"))
            and not float(row["framewise_displacement"].replace("n/a", "nan")) > 0.5
            for row in lines
        ]
    )
    # Form the scalar contrast first. Project nuisance effects out of this
    # contrast via QR, separately with and without the six motion regressors.
    out = np.full((2, frames), np.nan)
    motion = {"trans_y", "rot_x", "trans_x", "rot_y", "trans_z", "rot_z"}
    y = observed[valid]
    contrast = (y / y.mean(0) - 1) @ np.array([50, 50, -50, -50])
    for mode in range(2):
        nuisance = np.array(
            [
                [1]
                + [float(v) for k, v in row.items() if k.startswith("cosine") or mode == 0 and k in motion]
                for row in lines
            ]
        )[valid]
        q = np.linalg.qr(nuisance)[0]
        out[mode, valid] = contrast - q @ (q.T @ contrast)
    return out


def verify(y, cues, summary, mode, visit):
    t = np.arange(0, 35, 2.5)
    ref = gamma.pdf(t, 6) - gamma.pdf(t, 16) / 6
    kernels = {
        "zero": np.zeros((1, 1)),
        "current": np.ones((1, 1)),
        "fixed": (ref / ref.sum())[None, :],
        "learned": np.eye(10),
    }
    scores = {}
    for name, bank in kernels.items():
        x = np.column_stack(
            [np.ones(184)] + [np.convolve(signal, h)[:184] for signal in cues.T for h in bank]
        )
        rms = []
        for i in range(10):
            train = np.delete(y[:, 0, mode, :], i, axis=0).ravel()
            test = y[i, visit, mode, :]
            ok = np.isfinite(train)
            if name == "zero":
                pred = np.zeros(184)
            else:
                a = np.tile(x, (9, 1))[ok]
                b = train[ok]
                if name == "learned":
                    a = np.vstack([a, np.eye(31)[1:] * np.sqrt(10)])
                    b = np.r_[b, np.zeros(30)]
                pred = x @ lstsq(a, b, lapack_driver="gelsy")[0]
            rms.append(np.sqrt(np.nanmean((test - pred) ** 2)))
        scores[name] = np.array(rms)
    block = summary["adjusted" if not mode else "withoutMotionRegressors"][visit]

    def quartiles(values, target):
        np.testing.assert_allclose(np.quantile(values, [0.25, 0.5, 0.75]), target, atol=5.1e-7, rtol=0)

    for name, values in scores.items():
        quartiles(values, block["rmse"][name])
        if name == "learned":
            continue
        diff = values - scores["learned"]
        paired = block["paired"][name]
        quartiles(diff, paired["difference"])
        if np.sum(diff > 0) != paired["improved"] or np.sum(diff == 0) != paired["tied"]:
            raise ValueError("Mismatch in paired sign counts")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ibc", type=Path)
    parser.add_argument("timeseries", type=Path)
    args = parser.parse_args()
    points = locations(args.ibc)
    runs = []
    for i in range(1, 11):
        runs.append([scan(args.timeseries, f"sub-{i:02d}_ses-{v}", points) for v in VISITS])
        print(2 * i, "of 20 scans processed", flush=True)
    y = np.array(runs)
    cues = np.zeros((184, 3))
    for row in table(args.timeseries / "task-fingerfootlips_events.tsv"):
        start = int(float(row["onset"]) / 2.5)
        if float(row["duration"]) != 15 or float(row["weight"]) != 1:
            raise ValueError("Unexpected task duration or amplitude")
        cues[start : start + 6, ["Finger", "Foot", "Lips"].index(row["trial_type"])] = 1
    summary = json.loads((HERE / "motor_time_results.json").read_text(encoding="utf-8"))
    for mode in (0, 1):
        for visit in (0, 1):
            verify(y, cues, summary, mode, visit)
    print("Both visits and both adjustments reproduced within rounding.")


if __name__ == "__main__":
    main()

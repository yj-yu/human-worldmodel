"""Fit and cross-validate separate cadence and crank linkage models.

See PEDAL_PROTOCOL.md before interpreting the results. Raw inputs stay
outside the repository. This module also builds the small browser export.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import numpy as np

HERE = Path(__file__).resolve().parent
RESULT = HERE / "pedal_results.json"
ASSET = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_pedal_data.js"
PROTOCOL = "01bd50e0f4d0b9eefcfe1d31bfb6b5ad61da55ad"
FILES = {
    "knee.csv": "c2b0d3c36c0977bb12f220c47c9ddd6953d9c533cb4c094e5e1a9e696967a871",
    "monark.zip": "17b10afaf3e026840db2d21ae91619baef0b6310f6c438a574ac068672421a66",
}
CREDIT = [
    "J. Ebbecke (2026), OSF, doi:10.17605/osf.io/dkp4j, CC BY 4.0",
    "R. Rico-Bini, J. Hunter, B. Collins, S. Tucker, M. Mally, M. Kingsley (2026), La Trobe, doi:10.26181/32978849.v1, CC BY 4.0",
]
SETTINGS = [(c, p) for c in (60, 80, 100) for p in (157, 210, 261)]
CENTER = SETTINGS.index((80, 210))
PAIR = (SETTINGS.index((60, 157)), SETTINGS.index((100, 261)))
LABEL = "Knee Moments (Nm), (Sagittal, Frontal, Transverse)"
MODELS = ("mean", "torque", "proposed", "power_cadence")
PHASE = np.deg2rad(np.arange(360))


def basis(theta, order):
    return np.array(
        [np.ones_like(theta)]
        + [f(i * theta) for i in range(1, order + 1) for f in (np.cos, np.sin)]
    )


BASIS = basis(PHASE, 6)
ANALYZE = np.linalg.pinv(BASIS)


def check_file(path):
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != FILES[path.name]:
            raise ValueError(f"Unexpected release of {path.name}")


@dataclass
class Curves:
    rider: np.ndarray
    setting: np.ndarray
    moment: np.ndarray

    def training(self, person, omit):
        return (self.rider != person) & ~np.isin(self.setting, omit)


def moments(path):
    check_file(path)
    lookup = {f"{c} rpm / {p} W": i for i, (c, p) in enumerate(SETTINGS)}
    rows = {}
    with path.open(encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            key = row["Subject ID"], lookup[row["Condition"]]
            trace = np.asarray(json.loads(row[LABEL]), dtype=float)
            if (
                not key[0]
                or key in rows
                or trace.shape != (361, 3)
                or not np.isfinite(trace).all()
            ):
                raise ValueError("Duplicate or incomplete sagittal trace")
            rows[key] = trace[:-1, 0]
    people, setting = np.array(sorted(rows)).T
    labels, ids = np.unique(people, return_inverse=True)
    if len(rows) != 492 or len(labels) != 56:
        raise ValueError("Wrong moment cohort")
    return Curves(ids, setting.astype(int), np.stack([rows[k] for k in sorted(rows)]))


def design():
    c, p = np.asarray(SETTINGS).T
    torque = (p * 60 / (2 * np.pi * c) - 25) / 10
    one = np.ones_like(c)
    return {
        "mean": one[:, None],
        "torque": np.column_stack([one, torque]),
        "proposed": np.column_stack([one, torque, (c / 80) ** 2 - 1]),
        "power_cadence": np.column_stack([one, (p - 210) / 50, (c - 80) / 20]),
    }


def fit(data, train):
    """Each rider contributes total weight one after all exclusions."""
    who = data.rider[train]
    w = 1 / np.sqrt(np.bincount(who)[who, None])
    target = (data.moment[train] @ ANALYZE) * w
    fits = {}
    for key, matrix in design().items():
        x = matrix[data.setting[train]] * w
        coeff, _, rank, _ = np.linalg.lstsq(x, target, rcond=None)
        if rank != x.shape[1]:
            raise ValueError("Unidentified cycling design")
        fits[key] = coeff
    return fits


def predictions(data, person, excluded):
    fits = fit(data, data.training(person, excluded))
    return {k: x @ fits[k] @ BASIS for k, x in design().items()}


def person_mean(ids, scores):
    people, which, count = np.unique(ids, return_inverse=True, return_counts=True)
    return np.bincount(which, weights=scores, minlength=len(people)) / count


def compare(ids, actual, forecasts, against="torque", peak=False):
    def size(x):
        return np.abs(x).max(axis=1)

    error = {}
    for name, pred in forecasts.items():
        if peak:
            ae = np.abs(size(actual) - size(pred))
        else:
            ae = np.mean(np.abs(pred - actual), axis=1)
        error[name] = person_mean(ids, ae)
    delta = error["proposed"] - error[against]
    return {
        "rows": len(ids),
        "people": len(delta),
        "mae": {k: float(v.mean()) for k, v in error.items()},
        "proposed_minus": against,
        "delta": float(delta.mean()),
        "improved": int(np.count_nonzero(delta < 0)),
    }, delta


def evaluate(data):
    predictions_by_row = {k: np.empty_like(data.moment) for k in MODELS}
    anchor = {k: [] for k in ["proposed", "corrected", "copy"]}
    selected = []
    paired = {k: [] for k in (*MODELS, "zero")}
    contrasts, matched = [], []
    for person in np.unique(data.rider):
        idx = np.flatnonzero(data.rider == person)
        seen = dict(zip(data.setting[idx], idx, strict=True))
        for s, i in seen.items():
            forecast = predictions(data, person, [s])
            for k, v in forecast.items():
                predictions_by_row[k][i] = v[s]
            if s != CENTER and CENTER in seen:
                ref = data.moment[seen[CENTER]] @ ANALYZE @ BASIS
                shift = forecast["proposed"][s] - forecast["proposed"][CENTER]
                anchor["copy"].append(ref)
                anchor["proposed"].append(forecast["proposed"][s])
                anchor["corrected"].append(ref + shift)
                selected.append(i)
        lo, hi = PAIR
        if lo in seen and hi in seen:
            matched.append(person)
            contrasts.append(data.moment[seen[hi]] - data.moment[seen[lo]])
            for name, v in predictions(data, person, PAIR).items():
                paired[name].append(v[hi] - v[lo])
            paired["zero"].append(np.zeros_like(contrasts[-1]))

    main, delta = compare(data.rider, data.moment, predictions_by_row)
    rng = np.random.default_rng(17061)
    boot = rng.choice(delta, (10000, len(delta))).mean(axis=1)
    main["limits"] = np.percentile(boot, [2.5, 97.5]).tolist()
    per = {}
    for s, (rpm, watts) in enumerate(SETTINGS):
        keep = data.setting == s
        per[f"{rpm}rpm_{watts}W"] = compare(
            data.rider[keep],
            data.moment[keep],
            {k: v[keep] for k, v in predictions_by_row.items()},
        )[0]
    calibration, cal_delta = compare(
        data.rider[selected],
        data.moment[selected],
        {k: np.stack(v) for k, v in anchor.items()},
        against="corrected",
    )
    calibration["improved_with_reference"] = int(np.count_nonzero(cal_delta > 0))
    return {
        "primary": main,
        "settings": per,
        "peak": compare(data.rider, data.moment, predictions_by_row, peak=True)[0],
        "matched": compare(
            np.array(matched),
            np.stack(contrasts),
            {k: np.stack(v) for k, v in paired.items()},
        )[0],
        "reference": calibration,
    }


# Segment lengths from HWMStudio.GaitRig. These geometry parameters
# never enter the moment fit.
A = np.linalg.norm([0.014, 0.437, -0.0015])
B = np.linalg.norm([0.002, 0.375, 0.005])
FORWARD = np.sqrt(0.047**2 + 0.097**2 - 0.021**2)
JOINTS = ("hipExcursion", "knee", "ankleExcursion")


def angles(path):
    from scipy.io import loadmat

    check_file(path)
    with ZipFile(path) as z:
        buf = BytesIO(z.read("MO_MB_SnPM_ready_data.mat"))
    src = loadmat(buf, simplify_cells=True)
    keep = src["MB_MO"] == 2
    raw = np.stack([src[k + "Flex"] for k in ("Hip", "Knee", "Ankle")], axis=1)
    if raw.shape != (78, 3, 360) or not np.isfinite(raw[keep]).all():
        raise ValueError("Missing joint angles")
    means = []
    for person in np.unique(src["SUBJ"][keep]):
        take = keep & (src["SUBJ"] == person)
        if sorted(src["Time"][take]) != [4, 9, 14]:
            raise ValueError("Expected three records per rider")
        means.append(relative(raw[take].mean(axis=0)))
    if len(means) != 13:
        raise ValueError("Wrong motion cohort")
    return np.stack(means)


def relative(q):
    q = q.copy()
    for j in [0, 2]:
        q[j] -= q[j].mean()
    return q


def linkage(params, theta=PHASE, offset=0):
    height, setback = params[:2]
    pitch = params[2:] @ basis(theta, (len(params) - 3) // 2)
    theta = theta + np.deg2rad(offset)
    beta = np.deg2rad(pitch)
    u = -height + 0.17 * np.cos(theta) + 0.095 * np.cos(beta) - FORWARD * np.sin(beta)
    v = setback + 0.17 * np.sin(theta) - 0.095 * np.sin(beta) - FORWARD * np.cos(beta)
    r = np.hypot(u, v)
    knee = np.arccos(np.clip((r**2 - A**2 - B**2) / (2 * A * B), -1, 1))
    hip = np.arctan2(v, -u) + np.arccos(
        np.clip((r**2 + A**2 - B**2) / (2 * A * r), -1, 1)
    )
    angles = np.rad2deg(np.stack([hip, knee, beta - hip + knee]))
    return angles, pitch, r


def solve(target, order=3, *, display=False):
    """Display variant explores phase ambiguity after the original evaluation."""
    from scipy.optimize import least_squares

    def outside(v, lo, hi):
        return v - np.clip(v, lo, hi)

    def residual(params):
        q, beta, r = aligned(params) if display else linkage(params)
        return np.concatenate(
            [
                *list(relative(q) - target),
                0.18 * (beta + 8),
                2 * outside(beta, -35 if display else -40, 15),
                2 * outside(q[1], 18, 125),
                2000 * outside(r, abs(A - B), A + B),
                np.full_like(r, 20 * (params[0] - 0.68)),
                np.full_like(r, (80 if display else 20) * (params[1] - 0.195)),
            ]
        )

    x0 = np.array([0.68, 0.195, -8] + [0.0] * (2 * order))
    lower = np.array([0.58, 0.05] + [-np.inf] * (2 * order + 1))
    upper = np.array([0.84, 0.32] + [np.inf] * (2 * order + 1))
    if display:
        x0, lower, upper = np.r_[x0, 0.0], np.r_[lower, -30.0], np.r_[upper, 30.0]
    result = least_squares(residual, x0, bounds=(lower, upper), ftol=1e-11, xtol=1e-11)
    if not result.success:
        raise ValueError("Linkage fit failed")
    return result.x


def aligned(params, theta=PHASE):
    return linkage(params[:-1], theta, params[-1])


def geometry(sample):
    errors = []
    for i, test in enumerate(sample):
        target = np.delete(sample, i, axis=0).mean(axis=0)
        estimates = {
            "static": target.mean(axis=1, keepdims=True),
            "free": target @ ANALYZE @ BASIS,
            "constant": relative(linkage(solve(target, 0))[0]),
            "hinge": relative(linkage(solve(target))[0]),
            "display_post_hoc": relative(aligned(solve(target, display=True))[0]),
        }
        errors.append({k: np.abs(v - test).mean(axis=1) for k, v in estimates.items()})
    original = solve(sample.mean(axis=0))
    params = solve(sample.mean(axis=0), display=True)
    q, beta, r = aligned(params, np.linspace(0, 2 * np.pi, 36000, endpoint=False))
    if r.max() > A + B or r.min() < abs(A - B):
        raise ValueError("Unreachable pedals")
    result = {
        "people": len(sample),
        "original_linkage": original.tolist(),
        "display_offset_degrees": float(params[-1]),
        "mae_degrees": {
            k: dict(
                zip(
                    JOINTS,
                    np.mean([row[k] for row in errors], axis=0).tolist(),
                    strict=True,
                )
            )
            for k in errors[0]
        },
        "minimum_reach_margin_mm": float(1000 * (A + B - r.max())),
        "deployed_degree_ranges": {
            k: [float(v.min()), float(v.max())]
            for k, v in zip(
                ("thigh", "knee", "ankle", "pitch"), [*q, beta], strict=True
            )
        },
    }
    return params, result


def rounded(v):
    if isinstance(v, dict):
        return {k: rounded(x) for k, x in v.items()}
    if isinstance(v, list):
        return [rounded(x) for x in v]
    if isinstance(v, float):
        return round(v, 7)
    return v


def write(path, content, check):
    if check:
        if path.read_text(encoding="utf8") != content:
            raise ValueError(f"{path.name} mismatch")
    else:
        path.write_text(content, encoding="utf8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    data = moments(args.directory / "knee.csv")
    grade = evaluate(data)
    params, kin = geometry(angles(args.directory / "monark.zip"))
    models = fit(data, np.ones(len(data.rider), bool))
    export = rounded(
        {
            "credit": CREDIT,
            "linkage": params[:-1].tolist(),
            "offset": float(params[-1]),
            "torque": models["torque"].tolist(),
            "proposed": models["proposed"].tolist(),
            "mae": grade["primary"]["mae"],
            "angleMAE": kin["mae_degrees"]["display_post_hoc"],
            "matched": grade["matched"]["mae"],
            "nPaired": grade["matched"]["people"],
        }
    )
    result = rounded(
        {
            "protocol": PROTOCOL,
            "files": FILES,
            "motion": kin,
            "moments": grade,
            "browser": export,
        }
    )
    write(
        RESULT,
        json.dumps(result, sort_keys=True, indent=2, allow_nan=False) + "\n",
        args.check,
    )
    script = (
        "/* Population fits from two CC BY 4.0 releases. Credits below. See tools/evidence/PEDAL.md. */\n"
        "(globalThis.HWMStudio ||= {}).PedalData = "
        + json.dumps(export, sort_keys=True, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )
    write(ASSET, script, args.check)
    print("Omitted setting and rider", result["moments"]["primary"])
    print("Omitted rider", result["motion"]["mae_degrees"])


if __name__ == "__main__":
    main()

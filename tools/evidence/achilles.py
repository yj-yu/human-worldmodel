"""Reproduce the stance reference and Achilles transfer analysis.

Read only the pinned CC BY workbook outside the repository. Published
assets contain group statistics only. See ACHILLES_PROTOCOL.md and ACHILLES.md.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import string
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

import numpy as np

HERE = Path(__file__).resolve().parent
ASSET = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_achilles_data.js"
DIGEST = "adaa43840014218332700dd3bc7bdc85c230584e71df20bee4e28f9c9ebb211e"
SHEETS = (
    "MTU displacement",
    "Tendon Displacement",
    "Muscle Displacement",
    "RMS EMG",
    "AT Force",
)
METHODS = ("baseline", "half", "full", "previous", "followup", "ridge")
COLUMNS = [a + b for a in ("", "A", "B") for b in string.ascii_uppercase]


def workbook(path: Path) -> list[np.ndarray]:
    """Read the five fixed worksheets as visit x leg assignment x ID x time."""
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Unexpected version of S1")
    arrays = []
    with ZipFile(io.BytesIO(raw)) as src:
        sheets = ET.fromstring(src.read("xl/workbook.xml")).findall(".//{*}sheet")
        if tuple(s.get("name") for s in sheets) != SHEETS:
            raise ValueError("Unexpected sheet order")
        strings = [
            "".join(s.itertext())
            for s in ET.fromstring(src.read("xl/sharedStrings.xml"))
        ]
        for j, _sheet in enumerate(SHEETS, 1):
            xml = ET.fromstring(src.read(f"xl/worksheets/sheet{j}.xml"))
            cells = {}
            for c in xml.iterfind(".//{*}c"):
                v = c.findtext("{*}v")
                if v is None:
                    continue
                cells[c.get("r")] = strings[int(v)] if c.get("t") == "s" else float(v)
            a = np.full((2, 2, 14, 100), np.nan)
            for visit, start in enumerate((0, 29)):
                caption = str(cells[COLUMNS[start] + "1"]).lower()
                if not caption.startswith(("pre", "post")[visit]):
                    raise ValueError("Unexpected visit heading")
                for leg, label in enumerate(("SRT", "LRT")):
                    for person in range(14):
                        col = COLUMNS[start + 14 * leg + person]
                        if (
                            cells.get(col + "2") != f"ID{person + 1}"
                            or cells.get(col + "3") != label
                        ):
                            raise ValueError("Unpaired workbook columns")
                        a[visit, leg, person] = [
                            cells.get(col + str(i), np.nan) for i in range(4, 104)
                        ]
            arrays.append(a)
    return arrays


def predict(train: np.ndarray, prior: np.ndarray) -> np.ndarray:
    """Predict without access to the held-out person's second visit."""
    baseline, target = train
    b = baseline.mean(axis=0)
    peaks = baseline.max(axis=1)
    scale = prior.max() / peaks.mean()
    later = target.mean(axis=0)
    sd = peaks.std()
    if sd > 0:
        z = (peaks - peaks.mean()) / sd
        slope = (z @ (target - later)) / (z @ z + 3)
        ridge = later + (prior.max() - peaks.mean()) * slope / sd
    else:
        ridge = later
    return np.stack((b, b * (1 + scale) / 2, b * scale, prior, later, ridge))


def evaluate(force: np.ndarray) -> dict:
    """Score original signed curves, weighting each complete person equally."""
    complete = np.isfinite(force).all(axis=(0, 1, 3))
    n = int(complete.sum())
    if n < 3:
        raise ValueError("Insufficient paired measurements")
    paired = force.mean(axis=1)[:, complete]
    held = np.stack(
        [predict(np.delete(paired, i, axis=1), paired[0, i]) for i in range(n)]
    )
    truth = paired[1, :, None, :]
    mae = abs(held - truth).mean(axis=-1)
    peak = abs(held.max(axis=-1) - truth.max(axis=-1)).mean(axis=0)
    timing = abs(held.argmax(axis=-1) - truth.argmax(axis=-1)).mean(axis=0)
    delta = mae[:, 1] - mae[:, 0]
    draws = np.random.default_rng(251221).integers(0, n, (10000, n))
    lo, hi = np.percentile(delta[draws].mean(axis=1), [2.5, 97.5])
    reduction = 1 - mae[:, 1].mean() / mae[:, 0].mean()
    accepted = bool(reduction >= 0.10 and hi < 0 and peak[1] <= peak[0])
    return {
        "people": n,
        "excluded": len(complete) - n,
        "methods": {
            k: {
                "curve_N": float(mae[:, j].mean()),
                "peak_N": float(peak[j]),
                "time_pp": float(timing[j] * 100 / 99),
                "improved": int((mae[:, j] < mae[:, 0]).sum()),
            }
            for j, k in enumerate(METHODS)
        },
        "delta_N": float(delta.mean()),
        "lower_N": float(lo),
        "upper_N": float(hi),
        "reduction": float(reduction),
        "accepted": accepted,
    }


def sensitivity(force: np.ndarray, *, exact: bool) -> dict:
    """Post hoc exclusion of people with repeated or near-identical traces."""
    flat = force.reshape(-1, force.shape[-1])
    similar = (
        (flat[:, None] == flat[None]).all(axis=-1)
        if exact
        else np.corrcoef(flat) > 0.99999
    )
    matches = np.where(np.triu(similar, k=1))
    people = np.unique(np.hstack(matches) % force.shape[2])
    scores = evaluate(np.delete(force, people, axis=2))
    return {
        "pairs": len(matches[0]),
        "across_people": int(np.sum((matches[0] - matches[1]) % force.shape[2] != 0)),
        "omitted": len(people),
        "scores": scores,
    }


def reference(tables: list[np.ndarray], accepted: bool) -> str:
    _, tendon, _, emg, force = tables
    peaks = force[0].mean(axis=0).max(axis=1)

    def summary(a: np.ndarray, places: int) -> dict:
        if not np.isfinite(a).all():
            raise ValueError("Incomplete baseline")
        persons = a.mean(axis=0)
        q1, q3 = np.percentile(persons, [25, 75], axis=0)
        return {
            "mean": persons.mean(axis=0).round(places).tolist(),
            "q1": q1.round(places).tolist(),
            "q3": q3.round(places).tolist(),
        }

    obj = {
        "n": int(peaks.size),
        # Table 1 gives mean heel-strike length in mm. S1 lists
        # displacements, with a small non-zero offset in sample zero.
        "contact": 191.3,
        "speed": 3.96,
        "length": summary(tendon[0] - tendon[0, :, :, :1], 4),
        "emg": summary(emg[0], 3),
        "force": summary(force[0], 3),
        "prior": (
            {
                "min": int(np.ceil(peaks.min())),
                "max": int(np.floor(peaks.max())),
                "mean": round(float(peaks.mean()), 5),
            }
            if accepted
            else None
        ),
    }
    data = json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    return f"""// Waugh & Scott (2021), PLoS ONE, CC BY 4.0, S1 baseline and Table 1.
// Bilateral averages reanalysed by tools/evidence/achilles.py. See ACHILLES.md.
globalThis.HWMStudio.AchillesData = {data};
"""


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("s1", type=Path)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    data = workbook(args.s1)
    force = data[-1]
    result = evaluate(force)
    report = {
        "primary": result,
        "exact_repeats": sensitivity(force, exact=True),
        "correlation_above_0.99999": sensitivity(force, exact=False),
        "workbook_mean_limb_peaks_N": force.max(axis=3).mean(axis=(1, 2)).tolist(),
        "table1_mean_peaks_N": [1965.7, 2012.7],
    }
    print(json.dumps(result, indent=2))
    if args.report:
        args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    code = reference(data, result["accepted"])
    if args.check:
        if ASSET.read_text(encoding="utf-8") != code:
            raise SystemExit("Stance data differ from the published source")
    else:
        ASSET.write_text(code, encoding="utf-8")


if __name__ == "__main__":
    main()

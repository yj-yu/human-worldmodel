"""Rebuild the population parameters for offline NumPy inference from a frozen fit."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parents[1] / "src/human_worldmodel/learning/sensor_weights.json"
RECEIPT = HERE / "arrival_fits.json"
FROZEN = "bba74932b86b1fa1e107ce48a1086d1107cbbaab"
RECEIPT_SHA = "fb549dd87f369ee4506e3a284dbd1c254b4e589ff2510d2da9c9b562f90ca273"
CREDIT = (
    "Derived from Šaclová, Nemcova, Goldschmidt, Kralik, Chlíbková, Smital, Smisek and Hubálek, "
    "Brno University of Technology Continuous Glycaemia, ECG, Activity and Food Intake Database "
    "(BUT CGM), PhysioNet v1.0.0, https://doi.org/10.13026/hv8f-3w60 (https://creativecommons.org/licenses/by/4.0/). "
    "Human World Model aligned five-minute bins and fitted two gated transition networks. "
    "Research use only. This estimates interstitial sensor glucose and pulse. No clinical validation."
)


def export(full):
    raw = RECEIPT.read_bytes()
    if sha256(raw).hexdigest() != RECEIPT_SHA:
        raise ValueError("Changed training receipt")
    receipt = json.loads(raw)
    src = Path(full).read_bytes()
    digest = sha256(src).hexdigest()
    if digest != receipt["fits"][7]["sha256"]:
        raise ValueError("Expected the full development fit")
    model = json.loads(src)
    if model["fold"] != 7 or model["train"]["people"] != 56:
        raise ValueError("Check membership")
    doc = {
        "plan": receipt["plan"],
        "receipt": FROZEN,
        "source_sha256": digest,
        "format": model["config"]["encoder"],
        "credit": CREDIT,
        "net": model["net"],
    }
    return (
        json.dumps(
            doc,
            ensure_ascii=False,
            sort_keys=True,
            separators=(",", ":"),
            allow_nan=False,
        )
        + "\n"
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("full", type=Path)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    text = export(args.full)
    if args.check:
        if PUBLIC.read_text(encoding="utf-8") != text:
            raise ValueError("Stale population model")
    else:
        PUBLIC.write_text(text, encoding="utf-8")
    print(sha256(text.encode()).hexdigest())

"""Predefined inputs to the oral study. See EXPOSURE_COHORT_DISPOSITION_PLAN.md.

No concentration, summary exposure or endpoint file is needed to run
the forecast. Study names follow the fixed public repository snapshot.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

import numpy as np

from human_worldmodel.trials import dapa_disposition as pk
from human_worldmodel.trials import dapagliflozin as original

from . import cohort_disposition_numeric as numeric

HERE = Path(__file__).parent
LOCK = HERE / "cohort_disposition_lock.json"
REF = "3ecbb902b09fee2b3b0990d430bc82bd50d26b8a"
SOURCE = "https://github.com/matthiaskoenig/dapagliflozin-model"
CREDIT = "Nemitz, Elias & König (2026), doi:10.5281/zenodo.13987865. Derived aggregates CC BY-SA 4.0."
BLOBS = {
    "Cho2021/DAP10": "8b3b1e810c94716d5238a5c28b5ccc98539dd849",
    "Jang2020/DAP10": "a9775f2cc679eabfbf6d1bb3e30343b1feef58ef",
    "Jang2020/DAP10__LOB05": "5ccfcf4c2f0fd6b6e63df443447dc6f84437fed4",
    "Kim2023/DAP10": "13207e68e4393ea19a81fbc853f65e8c136f60e4",
    "Kim2023/EV5__DAP10": "89a76742f553a3992c187d8ec7f82549722dccd5",
    "Kim2023a/DAP10": "69bd3a6af54036cd7c8b38081d55003a5b47317c",
    "Yang2013/SD_DAP10": "2e159a037cbccd2ee8883b06e56ff440a63d308c",
    "Yang2013/MD_DAP10": "0f834551fb81c6a3baf19abc6c32cabe4de452cf",
    "Yang2013/3_o_glucuronide_SD_DAP10": "68bcd5511d1c7047b2138b18a7d27a5965656d43",
    "Yang2013/3_o_glucuronide_MD_DAP10": "5ed40e46e68ff9d64004f7036ea5bcaa1c515c50",
    "Imamura2013/DAP10": "f3012ea90a6c5fb91477068e0ed08a2c56eaf3a7",
    "Imamura2013/DAP10__VOG": "67669a97ddc5fa338c15c1b39c847d26199e4ec0",
    "Sha2015/DAP10": "bf2eb28cfa217ea03c54f7edeed39003401adf4e",
}
DOI = {
    "Cho2021": "10.3390/pharmaceutics13010070",
    "Kim2023a": "10.2147/dddt.s404182",
    "Kim2023": "10.1111/cts.13566",
    "Jang2020": "10.1016/j.clinthera.2020.01.003",
    "Yang2013": "10.1016/j.clinthera.2013.06.017",
    "Imamura2013": "10.1007/s13300-012-0016-5",
    "Sha2015": "10.1111/dom.12418",
}


@dataclass(frozen=True)
class Arm:
    source: str
    age: float
    kg: float
    female: float
    history: tuple[int, ...] = (0,)

    def describe(self):
        study = self.source.split("/")[0]
        return {
            "source": self.source,
            "article": DOI[study],
            "age": self.age,
            "kg": self.kg,
            "female_fraction": self.female,
            "history_h": list(self.history),
        }


FIFTH = (-96, -72, -48, -24, 0)
ARMS = {
    "kim_single": Arm("Kim2023a/DAP10", 24.2, 71.49, 0.0),
    "yang_single": Arm("Yang2013/SD_DAP10", 28.9, 62.2, 4 / 14),
    "jang_fifth": Arm("Jang2020/DAP10", 23.65, 71.45, 0.0, FIFTH),
    "kim_fifth": Arm("Kim2023/DAP10", 30.5, 69.1, 0.0, FIFTH),
    "yang_tenth": Arm("Yang2013/MD_DAP10", 28.9, 62.2, 4 / 14, (-216, -120, *FIFTH)),
    "sha_fourth": Arm("Sha2015/DAP10", 36.1, 78.9, 7 / 54, (-72, -48, -24, 0)),
    "imamura": Arm("Imamura2013/DAP10", 55, 67.3, 9 / 22),
    "cho": Arm("Cho2021/DAP10", 23.3, 72.8, 0.0),
}
PRIMARY = ("kim_single", "yang_single", "jang_fifth", "kim_fifth")
PAIRS = {
    "jang_fifth": "Jang2020/DAP10__LOB05",
    "kim_fifth": "Kim2023/EV5__DAP10",
    "imamura": "Imamura2013/DAP10__VOG",
}
METABOLITE = {
    "yang_single": "Yang2013/3_o_glucuronide_SD_DAP10",
    "yang_tenth": "Yang2013/3_o_glucuronide_MD_DAP10",
}
HOURS = (
    0.0,
    1 / 12,
    1 / 6,
    0.25,
    0.5,
    0.75,
    1.0,
    1.25,
    1.5,
    2.0,
    2.5,
    3.0,
    4.0,
    5.0,
    6.0,
    8.0,
    10.0,
    12.0,
    24.0,
    48.0,
)
PARENT = ("one", "lag", "transit", "virtual", "reference", "bayes_proxy")
MET = ("transit", "virtual", "reference")


def mono(t, arm):
    """Same structural parameters as the existing 84-day study."""
    k = original.CL * (arm.kg / 77) ** 0.41 / (24 * original.VOLUME)
    a = original.KA / 24
    e = t[None, :] - np.array(arm.history)[:, None]
    return (
        10000 / original.VOLUME * a / (a - k) * (np.exp(-k * e) - np.exp(-a * e))
    ).sum(axis=0)


def lag(t, arm):
    """Previous T2D/healthy reference column of doi:10.1002/jcph.2062 S2.

    Evaluate at the population reference, with no covariate adjustment.
    """
    cl, vc, vp, q, ka = 22.9, 73.9, 113, 8.85, 2.97
    b = q / vp
    s = (cl + q) / vc + b
    fast = (s + np.sqrt(s * s - 4 * (cl / vc) * b)) / 2
    slow = s - fast
    a = (fast - b) / (fast - slow)
    e = np.maximum(t[None, :] - np.array(arm.history)[:, None] - 0.248, 0)

    def component(k):
        return ka / (ka - k) * (np.exp(-k * e) - np.exp(-ka * e))

    return (10000 / vc * (a * component(fast) + (1 - a) * component(slow))).sum(axis=0)


def proxy(t, arm):
    """Exploratory mass-conserving interpretation of 2026 Tables S4, S1 file.

    Five transit states at ktr feed one absorption state at ka. The
    supplement writes inconsistent Tr5 inflow/outflow rates. This is a
    sensitivity analysis, not a reproduction of the published software.
    """
    from scipy.linalg import expm

    cl, vc, q, vp = 17.57, 77.48, 8.34, 142.6
    generator = np.zeros((8, 8))
    for i, k in enumerate([11.36] * 5 + [9.85]):
        generator[i, i] = -k
        generator[i + 1, i] = k
    generator[6:, 6:] = [[-(cl + q) / vc, q / vp], [q / vc, -q / vp]]
    initial = np.zeros(8)
    initial[0] = 10000 / vc
    # Backward offsets are non-positive event times.
    state = sum(expm(-h * generator) @ initial for h in arm.history)
    return np.array([(expm(h * generator) @ state)[6] for h in t])


def mix(t, arm, crcl, z=None):
    """Means by recorded sex, combined using the study proportions."""
    curves = []
    for female, share in [(False, 1 - arm.female), (True, arm.female)]:
        if share == 0:
            continue
        p = pk.cohort(age=arm.age, kg=arm.kg, female=female, crcl_ibw=crcl)
        if z is None:
            y = pk.profile(p, t, history=arm.history)
            item = np.array([y.plasma_ng_ml[0], y.d3og_ng_ml[0]])
        else:
            item = numeric.average(p, t, arm.history, z)
        curves.append(share * item)
    return sum(curves)


def predict(arm, hours, z):
    t = np.array(hours, dtype=float)
    r = Arm(arm.source, 53.5, 70.0, 0.0, arm.history)
    row = {
        "one": mono(t, arm),
        "lag": lag(t, arm),
        "bayes_proxy": proxy(t, arm),
    }
    curves = {
        "transit": mix(t, arm, 100),
        "virtual": mix(t, arm, 100, z),
        "reference": mix(t, r, 80.14),
    }
    return {
        **row,
        **{k: v[0] for k, v in curves.items()},
        **{k + "_d3og": v[1] for k, v in curves.items()},
    }


def freeze():
    z = numeric.normals()
    files = [
        Path(x) for x in (__file__, numeric.__file__, pk.__file__, original.__file__)
    ]
    return {
        "primary": list(PRIMARY),
        "contrast": "virtual - one",
        "primary_metric": "mean per-profile integrated absolute error / observed area through 24 h",
        "secondary": [k for k in ARMS if k not in PRIMARY],
        "no_pk_interaction": PAIRS,
        "metabolite": METABOLITE,
        "input_mg": pk.INPUT_MG,
        "schedule": {k: a.describe() for k, a in ARMS.items()},
        "crcl_ibw_ml_min": 100.0,
        "reference": [53.5, 70.0, False, 80.14],
        "population_n_per_sex": len(z),
        "seed": numeric.SEED,
        "origin": SOURCE,
        "commit": REF,
        "git_blobs": BLOBS,
        "credit": CREDIT,
        "hours_after_last": list(HOURS),
        "mean_ng_ml": {
            name: {
                k: np.round(v, 7).tolist() for k, v in predict(arm, HOURS, z).items()
            }
            for name, arm in ARMS.items()
        },
        "sha256": {p.name: sha256(p.read_bytes()).hexdigest() for p in files},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    opts = parser.add_mutually_exclusive_group(required=True)
    opts.add_argument("--write", action="store_true")
    opts.add_argument("--check", action="store_true")
    args = parser.parse_args()
    record = freeze()
    if args.write:
        LOCK.write_text(
            json.dumps(record, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
            encoding="utf-8",
        )
    if json.loads(LOCK.read_bytes()) != record:
        raise ValueError("Check locked predictions")
    print(sha256(LOCK.read_bytes()).hexdigest())

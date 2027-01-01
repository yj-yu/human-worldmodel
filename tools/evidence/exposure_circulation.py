"""Compile the oral parent and conjugate network for the browser.

No clinical records or downloaded code are embedded. These are group
observations, physical constants and rates obtained from the published
SBML as documented in EXPOSURE_CIRCULATION.md (data CC BY-SA 4.0).
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import exposure_external as x
from . import exposure_transient as t
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
JS = (
    Path(__file__).parents[2]
    / "src/human_worldmodel/studio3d/assets/hwm_exposure_circulation_data.js"
)
CASES = (
    "rif0",
    "rif",
    "prob0",
    "prob",
    "gem0",
    "gem",
    "vera0",
    "vera",
    "jp_mild",
    "jp_moderate",
    "jp_severe",
    "ckd_mild",
    "ckd_moderate",
    "ckd_severe",
)
POOL = {
    "kidney": "Cki_plasma",
    "liver": "Cli_plasma",
    "lung": "Clu_plasma",
    "gut": "Cgu_plasma",
    "rest": "Cre_plasma",
    "artery": "Car",
    "vein": "Cve",
    "portal": "Cpo",
    "hepatic": "Chv",
}
STATE = {
    "input": "PODOSE_emp",
    **{k: v + "_emp" for k, v in POOL.items()},
    "lungTissue": "Clu_emp",
    "other": "Cre_emp",
    "deep": "Cre_deep_emp",
    "urine": "Aurine_emp",
    **{k + "EG": v + "_eg" for k, v in POOL.items()},
    "urineEG": "Aurine_eg",
    "lumen": "Cgu_emp",
    "feces": "Afeces_emp",
    **{f"gut{j}": f"GU__emp_intestine_{j}" for j in range(5)},
}
INDEX = {s: i for i, s in enumerate(STATE)}
LICENSE = "Rates and group means adapted from Alejandro, Elias, Babaeva and König (2026), Zenodo 18480677, v0.6.0, CC BY-SA 4.0. Converted to 31 mass states per minute."


def operator(model, cfg):
    """Derive transfer rates in mmol/min per mmol of input, also valid for mg equivalents."""
    for k, v in cfg.items():
        model[f"init({k})"] = float(v)
    model.resetAll()
    if any(not np.isclose(model[k], v) for k, v in cfg.items()) or not np.isclose(
        model["Mr_emp"], x.MW
    ):
        raise ValueError("Check model settings")
    names = list(STATE.values())
    expected = {
        k
        for k in model.model.getFloatingSpeciesIds()
        if k != "KI__glc_urine" and not k.endswith("_emptot")
    }
    if set(names[1:]) != expected or len(names) != 31:
        raise ValueError("Missing compartments")
    s = model.getFullStoichiometryMatrix()
    a = np.zeros((len(names), len(s.colnames)))
    a[1:] = np.asarray(s)[[s.rownames.index(k) for k in names[1:]]]
    a[0, s.colnames.index("GU__dissolution_emp")] = -1
    if model.model.getReactionIds() != s.colnames:
        raise ValueError("Reaction names")

    def rate():
        values = np.asarray(model.getReactionRates())
        if values[s.colnames.index("iv_emp")] != 0:
            raise ValueError("Oral event only")
        return a @ values

    model["PODOSE_emp"] = 0
    if np.any(rate() != 0):
        raise ValueError("Unexpected source")
    # Each reaction is first order in amounts in this release, including
    # bidirectional tissue transport. Check superposition off the axes.
    mat = np.zeros((len(names), len(names)))
    volumes = {}
    for i, k in enumerate(names):
        model[k] = 1 if i else x.MW
        mat[i] = rate()
        if i and (key := list(STATE)[i]) in POOL:
            volumes[key] = 1 / model[f"[{k}]"]
        model[k] = 0
    for q in (
        np.linspace(0.0001, 0.005, len(names)),
        np.arange(len(names), 0, -1) / 100,
    ):
        for i, k in enumerate(names):
            model[k] = float(q[i]) * (1 if i else x.MW)
        np.testing.assert_allclose(rate(), q @ mat, rtol=1e-12, atol=1e-12)
    np.testing.assert_allclose(mat.sum(axis=1), 0, rtol=0, atol=1e-10)
    mat[np.diag_indices(len(names))] = 0
    if np.min(mat) < 0 or not np.isfinite(mat).all():
        raise ValueError("Transfer coefficients")
    return {
        "rates": [
            [int(i), int(j), mat[i, j]] for i, j in zip(*np.nonzero(mat), strict=True)
        ],
        "volumes": volumes,
        "unbound": model["KI__fu_emp"],
        "activity": model["LI__f_oatp"],
        "oat3": model["KI__f_oat3"],
        "gfr": model["KI__GFR"],
        "kg": model["BW"],
    }


def generate(folder, fetch=False):
    import roadrunner

    xml, sets = x.sources(folder, fetch)
    groups = x.groups()
    systems = {}
    for key in CASES:
        op = operator(roadrunner.RoadRunner(xml), x.preinit(key, groups[key], sets))
        systems[key] = op
    return simplify(
        {
            "source": LICENSE,
            "release": x.REV,
            "states": list(STATE),
            "systems": systems,
        },
        n=15,
    )


def matrix(archive, key, hepatic=None):
    """A row generator. Every transition removes and deposits an equal amount."""
    n = len(STATE)
    m = np.zeros((n, n))
    r = archive["systems"][key]
    for i, j, v in r["rates"]:
        if i == j or m[i, j] != 0 or not v > 0 or not np.isfinite(v):
            raise ValueError("Check rate")
        m[i, j] = v
    if hepatic is not None:
        if not 0 <= hepatic <= 1:
            raise ValueError("Check activity")
        m[INDEX["liver"], INDEX["liverEG"]] *= hepatic / r["activity"]
    m[np.diag_indices(n)] = -m.sum(axis=1)
    return m


def transition(m, minutes):
    """Uniformize a rate matrix and square the small-interval solution."""
    rate = max(-m.diagonal())
    h = rate * minutes
    if not np.isfinite(h) or h < 0 or rate <= 0:
        raise ValueError("Transition interval")
    n = max(0, int(np.ceil(np.log2(max(h, 1)))))
    h /= 2**n
    result = power = np.eye(len(m))
    jump = power + m / rate
    for j in range(1, 21):
        power = power @ jump * (h / j)
        result = result + power
    for j in range(n + 1):
        if j:
            result = result @ result
        result /= result.sum(axis=1, keepdims=True)
    return result


def verify(archive):
    if (
        archive["release"] != x.REV
        or archive["states"] != list(STATE)
        or set(archive["systems"]) != set(CASES)
    ):
        raise ValueError("Unexpected network")
    groups = x.groups()
    external = x.read_external()
    errors = []
    for key in CASES:
        op = archive["systems"][key]
        m = matrix(archive, key)
        profile = external[key]
        mg = groups[key]["mg"]
        for i, h in enumerate(profile["times"]):
            y = transition(m, h * 60)[0]
            if abs(y.sum() - 1) > 1e-10 or min(y) < 0:
                raise ValueError("Invalid mass")
            errors.append(
                (
                    abs(
                        y[INDEX["vein"]] * mg * 1000 / op["volumes"]["vein"]
                        - profile["released"]["plasma"][i]
                    ),
                    abs(100 * y[INDEX["urine"]] - profile["released"]["parent"][i]),
                )
            )
    a = np.max(errors, axis=0)
    if not np.all(a < [0.0001, 0.00001]):
        raise ArithmeticError(a)
    return {"count": len(errors), "plasma": float(a[0]), "parent": float(a[1])}


def public_data(archive):
    """Keep generator, measured endpoints and conditional comparators separate."""
    groups = x.groups()
    report = json.loads(x.OUT.read_text())
    subset = report["primary"]
    data = {}
    edges = None
    for k in CASES:
        v = groups[k]
        op = archive["systems"][k]
        edge = [[i, j] for i, j, _ in op["rates"]]
        if edges is not None and edges != edge:
            raise ValueError("Unexpected molecule transfer")
        edges = edge
        row = {
            "mg": v["mg"],
            "meal": v["meal"],
            "n": v["n"],
            "rates": [v for _, _, v in op["rates"]],
            "volumes": op["volumes"],
            **{k: op[k] for k in ("activity", "unbound", "oat3", "kg", "gfr")},
            "cutoff": max(v["early"]),
            "hours": list(v["early"]) + list(v["later"]),
            "observed": [*v["early"].values(), *v["later"].values()],
        }
        if k in subset["blood"]:
            b = subset["blood"][k]
            u = subset["recovery"][k]
            row.update(
                {
                    "egfr": v["egfr"],
                    "nu": v["nu"],
                    "recovery": u["observed"],
                    "hoursLate": b["hours"],
                    "hwm": {
                        name: {
                            "plasma": b["prediction"][official],
                            "parent": u["prediction"][official],
                        }
                        for name, official in (
                            ("regional", "regional"),
                            ("joint", x.h.BOTH),
                        )
                    },
                }
            )
        if k in x.PARTNERS:
            b = report["pairs"]["pairs"][k]
            row.update({"hoursLate": b["hours"], "joint": b["prediction"]["wide_both"]})
        data[k] = row
    return {
        "states": list(STATE),
        "edges": edges,
        "cases": data,
        "probe": {"h": t.HOURS, "c": t.MORI, "k": t.K},
        "registry": t.endpoints(),
    }


def render(archive):
    data = public_data(archive)
    return (
        "// "
        + LICENSE
        + " See tools/evidence/EXPOSURE_CIRCULATION.md and Mori et al. 2020, Figure 1.\n"
        "(globalThis.HWMStudio ||= {}).ExposureCirculationData = "
        + json.dumps(data, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


def load(src=OUT):
    return json.loads(src.read_text())


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--archive", type=Path, default=OUT)
    p.add_argument("--asset", type=Path, default=JS)
    p.add_argument("--model-dir", type=Path)
    p.add_argument("--fetch", action="store_true")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    if args.fetch and not args.model_dir:
        p.error("Specify a directory for the reference model")
    s = generate(args.model_dir, args.fetch) if args.model_dir else load(args.archive)
    print(verify(s))
    js = render(s)
    if args.check:
        if js != args.asset.read_text() or (args.model_dir and s != load(args.archive)):
            raise SystemExit("Check the derived model constants")
    else:
        if args.model_dir:
            x.write(s, args.archive)
        args.asset.write_text(js)

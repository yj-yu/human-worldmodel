"""Compare locked empirical and published PBPK curves on known adult group summaries.

Regenerate the external trajectories only from local, checksum-verified,
published SBML. The optional solver is separate from project dependencies.
See EXPOSURE_EXTERNAL.md for study design, licensing and inputs.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from functools import lru_cache
from pathlib import Path
from statistics import fmean

import numpy as np

from . import exposure_reconcile as h
from .exposure_train import simplify

PLAN = "a70c352ec3f99cab5ff14a567f8530477806cbcb"
OUT = Path(__file__).with_suffix(".json")
INPUTS = OUT.with_name("exposure_external_profiles.json")
REV = "14369f425c66c87e1a65e0aca561edc35fb839ea"
URL = f"https://raw.githubusercontent.com/matthiaskoenig/empagliflozin-model/{REV}/"
MANIFEST = "8fb3f3fed887d01a8761077e89549976f2071da3e8e3fcef0e7a42b1beebabfc"
XML = "models/empagliflozin_body_flat.xml"
MW = 450.909
PARTNERS = ("gem", "rif", "prob", "vera")
UPDATES = {
    "seman10": "EMP10",
    "seman25": "EMP25",
    "seman50": "EMP50",
    "liver0": "normal",
    "chen_fast": "po_emp10_Fasting_R",
    "chen_fed": "po_emp10_Fed_R",
    "li_fast": "po_emp25_fasting",
    "li_fed": "po_emp25_fed",
    "vera": "po_emp25_single",
    "vera0": "po_emp25_single",
    "gem0": "po_emp25",
    "gem": "po_emp25_gem",
    "rif0": "po_emp10",
    "prob0": "po_emp10",
    "rif": "po_emp10_rif",
    "prob": "po_emp10_prob",
}


def groups():
    matched = {
        k: v for k, v in h.m.inputs().items() if k not in {"shared", "zhao10", "zhao25"}
    }
    if len(matched) != 27 or len({v["study"] for v in matched.values()}) != 8:
        raise ValueError("Check the adult single-event mapping")
    if any(
        k not in UPDATES and not k.startswith(("jp_", "ckd_", "hepatic_"))
        for k in matched
    ):
        raise ValueError("Unmapped group")
    return matched


def clock(v):
    ts = sorted({0, v.get("through", 0), *v["early"], *v["later"]})
    if ts[0] != 0 or max(v["early"]) not in {23, 24} or min(v["later"]) <= 24:
        raise ValueError("Check observation schedule")
    return ts


def digest(b):
    return hashlib.sha256(b).hexdigest()


def verified(root, name, wanted, download):
    target = root / name
    if not target.exists() and download:
        import urllib.request

        with urllib.request.urlopen(URL + name, timeout=50) as stream:
            b = stream.read(1_000_000)
        if digest(b) != wanted:
            raise ValueError("Unexpected content for " + name)
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("xb") as out:
            out.write(b)
    b = target.read_bytes()
    if digest(b) != wanted:
        raise ValueError("Check published content " + name)
    return b


def sources(root, download=False):
    raw = verified(root, "release.json", MANIFEST, download)
    d = json.loads(raw)
    if d["version"] != "0.6.0":
        raise ValueError("Unexpected comparison release")

    def get(path):
        return verified(root, path, d["files"][path], download)

    xml = get(XML).decode()
    settings = {}
    for study in sorted({v["study"] for v in groups().values()}):
        f = f"simulations/{study}/{study}.json"
        cfg = json.loads(get(f))
        if cfg["experiment_id"] != study:
            raise ValueError("Wrong study file")
        settings[study] = cfg["simulations"]
    return xml, settings


def preinit(key, v, sets):
    name = UPDATES[key] if key in UPDATES else v["group"]
    s = sets[v["study"]][name]
    if (
        s["time_unit"] != "hr"
        or s["changes"]
        or s["presimulation"]
        or s["start"]
        or s["time_shift"]
        or s["end"] < max(clock(v))
    ):
        raise ValueError("Unexpected timing")
    cfg = {k: z["value"] for k, z in s["preinit_changes"].items()}
    if cfg["PODOSE_emp"] != v["mg"] or cfg.keys() - {
        "PODOSE_emp",
        "BW",
        "[KI__fpg]",
        "KI__f_renal_function",
        "GU__fed",
        "LI__f_oatp",
        "KI__f_oat3",
        "f_cirrhosis",
    }:
        raise ValueError("Check published settings")
    return cfg


def replay(xml, cfg, times, tight=False, *, monitor=()):
    """Start from fresh equations, optionally returning fluxes and the ledger."""
    import roadrunner

    model = roadrunner.RoadRunner(xml)
    for k, x in cfg.items():
        model[f"init({k})"] = float(x)
    model.resetAll()
    if not np.isclose(model["Mr_emp"], MW) or any(
        not np.isclose(model[k], v) for k, v in cfg.items()
    ):
        raise ValueError("Initial state not applied")
    integrator = model.getIntegrator()
    integrator.relative_tolerance = 1e-10 if tight else 1e-8
    integrator.absolute_tolerance = 1e-15 if tight else 1e-13
    integrator.maximum_num_steps = 200000
    # All species below are *amounts*. Never add a derived total to its
    # components, and never include urinary glucose in a drug mass check.
    species = [
        k
        for k in model.model.getFloatingSpeciesIds()
        if k != "KI__glc_urine" and not k.endswith("_emptot")
    ]
    if len(species) != 30 or any(
        not (s.endswith(("_emp", "_eg")) or s.startswith("GU__emp_intestine_"))
        for s in species
    ):
        raise ValueError("Recheck SBML species ledger")
    ledger = ["time", "[Cve_emp]", "PODOSE_emp", *species]
    cols = [*ledger, *monitor]
    if len(set(cols)) != len(cols):
        raise ValueError("Monitoring a field already included")
    grid = np.asarray(times, dtype=float) * 60
    out = np.asarray(model.simulate(times=grid.tolist(), selections=cols))
    if not np.all(np.isfinite(out)) or np.max(abs(out[:, 0] - grid)) > 1e-8:
        raise ArithmeticError("Solver times")
    mg = cfg["PODOSE_emp"]
    mass = out[:, 2] + MW * out[:, 3 : len(ledger)].sum(axis=1)
    defect = float(abs(mass / mg - 1).max())
    plasma = out[:, 1] * 1000 * MW
    recover = 100 * MW * out[:, cols.index("Aurine_emp")] / mg
    if (
        defect > 1e-7
        or out.min() < -1e-9
        or np.diff(recover).min() < -1e-8
        or recover[-1] > 100
        or plasma[0] != 0
        or recover[0] != 0
    ):
        raise ArithmeticError(
            f"Check mass or monotonicity {defect:.3g}, {out.min():.3g}"
        )
    return {
        "plasma": plasma,
        "parent": recover,
        "gfr": model["KI__GFR"],
        "bw": model["BW"],
        "mass_error": defect,
        **({"detail": dict(zip(cols, out.T, strict=True))} if monitor else {}),
    }


def run_external(root, download=False):
    """Preserve aggregate predictions at observed hours, plus a GFR sensitivity."""
    import roadrunner

    xml, sets = sources(root, download)
    rows = {}
    for key, v in groups().items():
        settings = preinit(key, v, sets)
        ts = clock(v)
        small = replay(xml, settings, ts)
        high = replay(xml, settings, ts, True)
        dp = np.max(abs(high["plasma"] - small["plasma"]))
        du = np.max(abs(high["parent"] - small["parent"]))
        if dp > 0.01 or du > 0.001:
            raise ArithmeticError("Tolerance check failed")
        # Post hoc. In these two trials body mass scales the model GFR,
        # in addition to the factor supplied to the experiment. Make the
        # numerical GFR equal the indexed input as a stress test only.
        same = None
        if key.startswith(("jp_", "ckd_")):
            original = settings["KI__f_renal_function"]
            if not np.isclose(original * 101, v["egfr"]) or not np.isclose(
                v["egfr"] * high["bw"] / 75, high["gfr"]
            ):
                raise ValueError("Check GFR mapping")
            same = replay(
                xml,
                {
                    **settings,
                    "KI__f_renal_function": original * v["egfr"] / high["gfr"],
                },
                ts,
                True,
            )
            if not np.isclose(same["gfr"], v["egfr"]):
                raise ValueError("Stress test")
        rows[key] = {
            "times": ts,
            "released": high,
            "same_number": same,
            "max_plasma_difference": float(dp),
            "max_parent_difference": float(du),
        }
    return simplify(
        {
            "plan": PLAN,
            "release": REV,
            "manifest": MANIFEST,
            "attribution": "Numerical results from Alejandro, Elias, Babaeva and König (2026), Zenodo 18480677, v0.6.0, CC BY-SA 4.0. Recomputed, with a separate GFR perturbation.",
            "version": str(roadrunner.__version__),
            "groups": rows,
        },
        n=18,
    )


def write(data, dest):
    dest.write_text(
        json.dumps(data, allow_nan=False, indent=2, ensure_ascii=False) + "\n"
    )


def read_external(src=INPUTS):
    data = json.loads(src.read_text())
    if data["plan"] != PLAN or data["release"] != REV or data["manifest"] != MANIFEST:
        raise ValueError("Wrong settings or model")
    return data["groups"]


def propagate(path, ts):
    """Evaluate the same positive transfer matrix at hundredths of an hour."""
    model = h.m.p.model
    size = len(model.STATES)
    ticks = np.rint(np.asarray(ts) * 100).astype(int)
    if (
        ticks[0] != 0
        or ticks[-1] > 9600
        or np.diff(ticks).min() <= 0
        or max(abs(ticks / 100 - ts)) > 1e-9
    ):
        raise ValueError("Check the clock")
    powers = [model.step(path)[:size, :size]]
    while (1 << len(powers)) <= ticks[-1]:
        powers.append(powers[-1] @ powers[-1])
    state = np.eye(size)[0]
    rows = [state]
    for gap in np.diff(ticks).tolist():
        while gap:
            n = gap.bit_length() - 1
            state = state @ powers[n]
            gap -= 1 << n
        rows.append(state)
    return np.asarray(rows)


@lru_cache(maxsize=32)
def region(meal, egfr, rate, order, ts):
    """Prior means per unit event, with no plasma or recovery input."""
    if order not in (3, 5):
        raise ValueError("Check prior order")
    cp = np.zeros(len(ts))
    parent = np.zeros(len(ts))
    paths = h.e.r.prior(meal, order)
    mass = cap = error = 0.0
    for _, path, w in paths:
        q = h.m.p.kidney.variant(path, egfr, "power")
        if rate is not None:
            q, projected = h.m.p.split(q, rate)
            cap += w * projected
        a = propagate(q, ts)
        error = max(error, np.max(abs(a.sum(axis=1) - 1)), -a.min())
        cp += w * 1000 * a[:, h.m.p.model.VEIN] / q.capacity()["vein"]
        parent += w * 100 * a[:, h.m.p.model.URINE]
        mass += w
    if (
        abs(mass - 1) > 1e-9
        or error > 1e-7
        or np.min(np.diff(parent)) < -1e-10
        or not np.isfinite(cp).all()
    ):
        raise ArithmeticError("Mass or quadrature")
    return {"plasma": cp, "parent": parent, "capped_weight": cap, "mass_error": error}


def unconditioned(order):
    groups_ = groups()
    ts = tuple(sorted({t for v in groups_.values() for t in clock(v)}))
    primary = h.cases()
    profiles = {}
    for key, v in groups_.items():
        seq = clock(v)
        ix = np.searchsorted(ts, seq)
        row = {"times": seq}
        rates = {"regional": None}
        if key in primary:
            rates["split"] = h.target(v["study"], v["egfr"])
        for name, rate in rates.items():
            path = region(v["meal"], v["egfr"], rate, order, ts)
            row[name] = {
                **path,
                "plasma": v["mg"] * path["plasma"][ix],
                "parent": path["parent"][ix],
            }
        profiles[key] = row
    return profiles


def metrics(pred, truth, *, allow_zero=False):
    x, y = np.array(pred, dtype=float), np.array(truth, dtype=float)
    if (
        not x.size
        or x.ndim != 1
        or x.shape != y.shape
        or x.min() <= 0
        or y.min() < 0
        or (y.min() == 0 and not allow_zero)
        or y.max() == 0
        or not np.isfinite(x + y).all()
    ):
        raise ValueError("Expected matching positive measurements")
    err = x - y
    return {
        "mae": float(abs(err).mean()),
        "bias": float(err.mean()),
        "factor": float(np.exp(abs(np.log(x[y > 0] / y[y > 0])).mean())),
    }


def aggregate(rows):
    if not rows:
        raise ValueError("Empty score")
    return {
        "mae": fmean(x["mae"] for x in rows),
        "bias": fmean(x["bias"] for x in rows),
        "factor": float(np.exp(fmean(np.log(x["factor"]) for x in rows))),
    }


def pool(rows):
    studies = sorted({z["study"] for z in rows.values()})
    methods = next(iter(rows.values()))["metrics"].keys()
    if not all(q["metrics"].keys() == methods for q in rows.values()):
        raise ValueError("Inconsistent comparison")
    pooled = {}
    for method in methods:
        parts = {
            s: aggregate(
                [x["metrics"][method] for x in rows.values() if x["study"] == s]
            )
            for s in studies
        }
        pooled[method] = {"studies": parts, "pooled": aggregate(list(parts.values()))}
    return pooled


def conditional():
    d = json.loads(h.OUT.with_name("exposure_reconcile_refined.json").read_text())
    if d["plan"] != h.PLAN or d["level"] != 11:
        raise ValueError("Check renal comparison")
    return d["profiles"]


def primary(rows, truth):
    draws = conditional()
    plasma = {}
    urine = {}
    severe = {}
    for k in h.cases():
        item = rows[k]
        ts = item["times"]
        v = truth[k]
        later = sorted(v["later"])
        ix = [ts.index(t) for t in later]
        known = ts.index(24)
        start = v["early"][24]
        blood = [v["later"][t] for t in later]
        parent = v["measured"]
        if ts[-1] < 96:
            raise ValueError("Need urine through 96 h even with no blood draw")
        end = ts.index(96)
        pred = {}
        pc = {}
        for method in ("regional", "split", "released", "same_number"):
            x = item[method]["plasma"]
            cp = np.array([x[i] for i in ix])
            pred[method] = cp
            pred[method + "_anchor"] = cp * start / x[known]
            pc[method] = item[method]["parent"][end]
        for method in (h.BASE, h.BOTH):
            f = draws[k][method]
            pred[method] = [f["later"][str(float(t))] for t in later]
            pc[method] = f["percent"]
        plasma[k] = {
            "study": v["study"],
            "hours": later,
            "observed": blood,
            "prediction": pred,
            "metrics": {m: metrics(x, blood) for m, x in pred.items()},
        }
        urine[k] = {
            "study": v["study"],
            "observed": parent,
            "prediction": pc,
            "metrics": {m: metrics([x], [parent]) for m, x in pc.items()},
        }
        if v["group"] == "severe":

            def slopes(x):
                # Natural log loss per hour, positive for a decline.
                return -np.diff(np.log(x)) / 12

            severe[k] = {
                "observed": slopes([start, *blood[:2]]),
                **{
                    m: slopes([item[m]["plasma"][known], *pred[m][:2]])
                    for m in ("regional", "split", "released", "same_number")
                },
            }
    return {
        "blood": plasma,
        "recovery": urine,
        "slopes": severe,
        "plasma_scores": pool(plasma),
        "urine_scores": pool(urine),
    }


def displayed_ratios():
    from . import exposure_paired as p

    d = json.loads(
        p.ASSET.read_text().split("ExposurePairedData = ")[1].removesuffix(";\n")
    )
    j = d["fields"].index("vein")
    out = {}
    for key, name in p.PAIRS.items():

        def vector(which, mode, name=name):
            return np.array(d["pairs"][name][which]["models"][mode]["trajectory"])[
                :, j
            ].astype(float)

        out[key] = {}
        for mode in (p.m.BASE, p.m.MAIN):
            # The two curves have identical venous capacity and rounding scale.
            a, b = vector("alone", mode), vector("together", mode)
            out[key][mode] = {
                t: b[i] / a[i] for i, t in enumerate(d["clock"][: len(a)]) if t > 24
            }
    return out


def interactions(rows, truth):
    display = displayed_ratios()
    out = {}
    for k in PARTNERS:
        ref = k + "0"
        v = truth[k]
        other = truth[ref]
        anchor = max(v["early"])
        ts = sorted(v["later"].keys() & other["later"].keys())
        if len(ts) != 2 or anchor != max(other["early"]):
            raise ValueError("Mismatched design")
        held = v["early"][anchor] / other["early"][anchor]
        obs = [v["later"][t] / other["later"][t] for t in ts]

        def cp(name, t):
            return rows[name]["released"]["plasma"][rows[name]["times"].index(t)]

        at = cp(k, anchor) / cp(ref, anchor)
        estimated = np.array([cp(k, t) / cp(ref, t) for t in ts])
        pred = dict(
            released=estimated,
            anchored=estimated * held / at,
            unity=[1.0, 1.0],
            carry=[held, held],
            **{m: [series[t] for t in ts] for m, series in display[k].items()},
        )
        out[k] = {
            "hours": ts,
            "anchor": anchor,
            "observed_start": held,
            "model_start": at,
            "observed": obs,
            "prediction": pred,
            "metrics": {m: metrics(x, obs) for m, x in pred.items()},
        }
    return {
        "pairs": out,
        "scores": {
            m: aggregate([v["metrics"][m] for v in out.values()])
            for m in out["gem"]["metrics"]
        },
    }


def context(rows, truth):
    def phase(row, v, when):
        times = sorted(v[when])
        target = [v[when][t] for t in times]

        def describe(z):
            x = [z["plasma"][row["times"].index(t)] for t in times]
            i = int(np.argmax(abs(np.subtract(x, target))))
            return {
                **metrics(x, target, allow_zero=True),
                "n": len(target),
                "n_factor": sum(t > 0 for t in target),
                "worst": {"time_h": times[i], "observed": target[i], "forecast": x[i]},
            }

        return {m: describe(row[m]) for m in ["regional", "released"]}

    return {
        k: {
            "study": truth[k]["study"],
            **{when: phase(v, truth[k], when) for when in ("early", "later")},
        }
        for k, v in rows.items()
    }


def analyze(external, prior, refined):
    data = groups()
    if (
        data.keys() != external.keys()
        or data.keys() != prior.keys()
        or data.keys() != refined.keys()
    ):
        raise ValueError("Missing curves")
    rows = {}
    checks = {}
    for k, v in data.items():
        times = clock(v)
        row = external[k]
        a = prior[k]
        b = refined[k]
        if not (times == a["times"] == b["times"] == row["times"]):
            raise ValueError("Clock mismatch")
        z = rows[k] = {"times": times, "released": row["released"]}
        if row["same_number"] is not None:
            z["same_number"] = row["same_number"]
        checks[k] = {}
        for method in ("regional", "split"):
            if method not in a:
                continue
            path = z[method] = a[method]
            err = checks[k][method] = {
                q: float(np.max(abs(np.subtract(path[q], b[method][q]))))
                for q in ("plasma", "parent")
            }
            err["capped_weight"] = path["capped_weight"]
            err["mass_error"] = max(path["mass_error"], b[method]["mass_error"])
            err["later"] = max(
                abs(
                    path["plasma"][times.index(t)] - b[method]["plasma"][times.index(t)]
                )
                for t in v["later"]
            )
    extra = {k: {**q, **external[k]} for k, q in refined.items()}
    fine = primary(extra, data)
    return simplify(
        {
            "plan": PLAN,
            "revision": REV,
            "attribution": "Group records and external model outputs adapted from Alejandro, Elias, Babaeva and König (2026), Zenodo 18480677. Comparisons and derivatives CC BY-SA 4.0.",
            "primary": primary(rows, data),
            "refined": {k: fine[k] for k in ["plasma_scores", "urine_scores"]},
            "pairs": interactions(rows, data),
            "context": context(rows, data),
            "quadrature": checks,
        },
        n=10,
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--model-dir",
        type=Path,
        help="Replay the published SBML here and use the new trajectories",
    )
    p.add_argument(
        "--fetch",
        action="store_true",
        help="Fetch missing verified files into --model-dir",
    )
    p.add_argument("--save-profiles", type=Path)
    p.add_argument("--out", type=Path, default=OUT)
    args = p.parse_args()
    if args.model_dir is not None:
        run = run_external(args.model_dir, args.fetch)
        if args.save_profiles:
            write(run, args.save_profiles)
        released = run["groups"]
    else:
        if args.fetch or args.save_profiles:
            p.error("Supply --model-dir")
        released = read_external()
    result = analyze(released, unconditioned(3), unconditioned(5))
    write(result, args.out)
    print("Scored", len(result["context"]), "groups in", args.out)

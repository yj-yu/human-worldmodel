"""Build mass-resolved posterior replays for the offline route explorer.

See EXPOSURE_ROUTES.md. Use the single- or fifth-event clocks and only
published group means. Compare to frozen endpoints before serializing.
"""

from __future__ import annotations

import argparse
import json
from functools import lru_cache
from pathlib import Path

import numpy as np

from human_worldmodel.biology.regional import HCT

from . import exposure_browser as web
from . import exposure_rate as rate
from . import exposure_split_audit as first
from .exposure_train import simplify

ASSET = web.TARGET.with_name("hwm_exposure_routes_data.js")
t = rate.t
s = rate.s
p = t.p
r = p.model.regional
J = r.INDEX
NAMES = (
    *r.VOLUME,
    *r.SINK,
    "oral",
    "renal_in",
    "renal_out",
    "renal_loss",
    "other_rate",
)
SUPPLEMENT = (
    0.01,
    0.02,
    0.03,
    0.04,
    0.05,
    0.07,
    0.10,
    0.15,
    0.2,
    0.4,
    0.6,
    0.8,
    0.9,
    1.1,
    1.2,
    1.3,
    1.4,
    1.6,
    1.7,
    1.8,
    1.9,
    2.2,
    2.4,
    2.6,
    2.8,
    3.25,
    3.5,
    3.75,
    4.5,
    5.0,
    5.5,
    7.0,
    9.0,
    11.0,
    13.0,
    15.0,
    18.0,
    20.0,
    22.0,
    28.0,
    32.0,
    40.0,
    44.0,
    54.0,
    60.0,
    66.0,
    78.0,
    84.0,
    90.0,
)
CLOCK = tuple(sorted(set(t.CLOCK) | set(SUPPLEMENT)))
CONTROL = ("seman10", "seman25", "seman50", "brand", "friedrich", "liver0")
LABEL = {s.JP: "jp", s.KIDNEY: "ckd", s.HEPATIC: "hepatic", s.CN: "zhao"}


def flow_weights(paths):
    fields = []
    for v in paths:
        if v.site != "muscle" or v.hct != HCT or v.unbound != 0.138 or v.cells != 0.37:
            raise ValueError("Study realization")
        cap = v.capacity()
        dk, _ = v.delivery
        fields.append(
            (
                dk / cap["artery"],
                dk / cap["kidney"],
                v.renal / cap["kidney"],
                v.hepatic / cap["liver"],
            )
        )
    return np.array(fields).T


def mass_path(v, events, clock):
    # Independently propagate the rates, including previous oral events.
    return p.model.w.paths(v, 1.0, events, np.asarray(clock))


@lru_cache(4)
def support(events, mode, egfr, through, target, order=3):
    clock = tuple(t for t in CLOCK if t <= through)
    raw = p.design(
        events,
        "linked" if mode == "renal" else mode,
        clock,
        egfr,
        "renal" if mode == "renal" else "power",
        center=target / (egfr / 100) if target is not None else p.CENTER,
        order=order,
    )
    if tuple(raw.net.clock) != clock:
        raise ValueError("Extra draw")
    a = np.array([mass_path(v, events, clock) for v in raw.candidates])
    if not (
        np.isfinite(a).all()
        and a.min() > -1e-10
        and abs(a.sum(axis=2) - events).max() < 1e-7
    ):
        raise ArithmeticError("Unit path mass")
    return raw, a, flow_weights(raw.candidates)


def posterior(support, mg, blood, collection=None):
    """Scale only the paths that enter the body. Avoid a sink residual."""
    raw, a, flux = support
    fit = raw.infer(mg, blood, collection)
    net = raw.net
    weight = mg * fit.prob
    after = weight * fit.mean
    state = after @ a.reshape(len(after), -1)
    state = state.reshape(a.shape[1:])
    state[:, :3] = np.einsum("p,ptk->tk", weight, a[:, :, :3])
    state[:, J["excluded"]] = (weight * (1 - net.absorbed * fit.mean)) @ (
        net.events - net.upstream
    )
    if (
        not np.allclose(state.sum(axis=1), mg * net.events, rtol=1e-8, atol=1e-7)
        or state.min() < -1e-10
    ):
        raise ArithmeticError("Posterior balance")
    nonnegative = np.maximum(0.0, state)
    mass = np.array(
        [list(raw.candidates[0].ledger(row).values()) for row in nonnegative]
    )
    # At each instant, kidney storage increases by delivery minus return and loss.
    cols = [
        (after * c) @ a[:, :, J[k]]
        for c, k in zip(flux, ("artery", "kidney", "kidney", "liver"), strict=True)
    ]
    cols[-1] += (after * flux[-1]) @ a[:, :, J["new_liver"]]
    y = np.column_stack((mass, *cols))
    plasma = 1000 * mass[:, NAMES.index("vein")] / raw.candidates[0].capacity()["vein"]
    urine = 100 * (state[:, J["urine"]] - state[0, J["urine"]]) / mg
    if not np.allclose(
        plasma, after @ net.plasma, rtol=1e-7, atol=1e-7
    ) or not np.allclose(urine, fit.mean * fit.prob @ raw.loss(), rtol=1e-7, atol=1e-7):
        raise ArithmeticError("Different path reproduction")
    return y, plasma, urine, float(fit.prob @ raw.rate), float(after @ net.area)


def data(folder, recovery):
    controls = p.r.src.study(recovery)
    for k in CONTROL:
        v = p.r.src.ARMS[k]
        yield (
            k,
            {
                "study": v.name,
                "group": k,
                "mg": v.mg,
                "through": 24,
                "plasma_n": v.count,
                "urine_n": v.count,
                "egfr": 100.0,
                "plasma": controls[k]["plasma"],
                "urine": controls[k]["urinary"],
                "events": v.repeats,
            },
        )
    for study, arms in s.load(folder).items():
        for name, v in arms.items():
            yield (
                LABEL[study] + ("_" + name if study != s.CN else name[4:]),
                {**v, "events": 1},
            )


def variants(key, v):
    if key in CONTROL:
        for mode, d in archive(first.OUT)["cases"][key]["estimates"].items():
            yield mode, d, d["dose_percent"], d["error"]
        return
    study = v["study"]
    group = v["group"]
    block = archive(t.OUT)["profiles"][study][group]
    for mode, d in block["models"].items():
        if mode != "unchanged":
            yield mode, d, d["percent"], d["peak_error"]
    for hour, w in block["early"].items():
        d = w["joint"]
        yield "urine" + hour, d, d["percent"], d["peak_error"]
    if study in s.PRIMARY and group != "normal":
        for name in ("power", "linear"):
            d = archive(rate.OUT)["folds"][study]["groups"][group]["fit"][name]
            yield name, d, d["percent"], d["peak_error"]


@lru_cache(4)
def archive(path):
    return json.loads(path.read_text())


SCALE = 10_000_000


def case(key, v):
    through = v["through"]
    clock = tuple(h for h in CLOCK if h <= through)
    blood = [v["plasma"][k] for k in (1, 2, 6)]
    out = {}
    for name, d, expected, peak in variants(key, v):
        hour = int(name[5:]) if name.startswith("urine") else 0
        collect = (hour, v["urine"][hour], p.WIDTH[hour]) if hour else None
        target = d.get("target")
        mode = "fixed" if target is not None else "varied" if hour else name
        raw = support(v["events"], mode, v["egfr"], through, target)
        m, c, u, q, auc = posterior(raw, v["mg"], blood, collect)
        late = [
            abs(c[clock.index(k)] - y)
            for k, y in v["plasma"].items()
            if k > max(6, hour)
        ]
        err = np.mean(late) / max(v["plasma"].values())
        np.testing.assert_allclose(
            [u[-1], q, auc, err],
            [expected, d["rate"], d["area"], peak],
            rtol=1e-7,
            atol=1e-7,
        )
        out[name] = {
            "rate": q,
            "area": auc,
            "interval": d["interval"],
            "trajectory": np.rint(m * SCALE).astype(np.int64).tolist(),
        }
    result = {
        k: v[k]
        for k in ("study", "group", "mg", "plasma_n", "urine_n", "events", "through")
    }
    if v["study"] in s.PRIMARY:
        anchor = rate.audit.REFERENCES[v["study"]][s.STRATA.index(v["group"])]
        result.update(
            egfr=v["egfr"], reference=anchor[1], reported_area=anchor[0] * s.c.m.NM
        )
    for sample in ("plasma", "urine"):
        result[sample] = [
            [a, b]
            for a, b in v[sample].items()
            if a <= min(24, through) or a == through
        ]
    return {**result, "models": out}


def build(folder, recovery):
    profiles = {}
    for key, v in data(folder, recovery):
        profiles[key] = case(key, v)
        print(key, "verified", len(profiles[key]["models"]), flush=True)
    return {"fields": NAMES, "clock": CLOCK, "scale": SCALE, "profiles": profiles}


def render(data):
    return (
        "// Aggregate replays · Alejandro et al. 2026 · 10.5281/zenodo.18480677 · tools/evidence/exposure_routes.py\n"
        "(globalThis.HWMStudio ||= {}).ExposureRoutesData = "
        + json.dumps(simplify(data, 7), separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("recovery", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = render(build(args.folder, args.recovery))
    if args.check:
        if result != ASSET.read_text():
            raise SystemExit("Stale route explorer")
    else:
        ASSET.write_text(result)
    print(len(result))

"""Independent equation and provenance checks for the cohort simulator."""

from __future__ import annotations

import argparse
import re
import xml.etree.ElementTree as ET
import zipfile
from io import BytesIO
from pathlib import Path

import numpy as np

from human_worldmodel.trials import response as r

from . import cohort_baselines as b


def source_check(folder):
    def checked(section):
        return b.src.checked(folder, section, next(iter(b.src.HASHES[section])))

    xml = ET.fromstring(checked("article"))
    text = " ".join("".join(xml.find("body").itertext()).split())
    if set(re.findall(r"NCT[0-9]{8}", text)) != set(b.BARON):
        raise ValueError("Source trial set")
    with zipfile.ZipFile(BytesIO(checked("supplement"))) as archive:
        root = ET.fromstring(archive.read("word/document.xml"))

    def textcell(c):
        return (
            "".join(t.text or "" for t in c.findall(".//{*}t"))
            .strip()
            .replace("–", "-")
        )

    def rows(t):
        return [
            [textcell(c) for c in row.findall("./{*}tc")]
            for row in t.findall("./{*}tr")
        ]

    s1, s2, s3, s4 = map(rows, root.findall(".//{*}tbl"))
    if (
        s2[5][1] != "<1 year1-5 years>5 years"
        or s4[4][2] != "10-3/h"
        or s1[27][2] != "1/h"
    ):
        raise ValueError("Covariate or unit mismatch")
    for items, want in [
        (
            s1,
            [
                10.6,
                -0.241,
                0.320,
                0.886,
                1.02,
                1.06,
                0.333,
                0.88,
                -0.219,
                0.02,
                -0.0421,
                -0.0488,
                0.011,
                3.14,
                0.795,
                1.25,
                2.07,
                1.04,
                1.27,
                6.34,
                70.6,
                0.135,
                0.831,
                -0.196,
                0.672,
                0.959,
                0.196,
                0.108,
                1.17,
                1.23,
                0.5,
                0.142,
                0.0744,
                0.0262,
                0.0447,
            ],
        ),
        (
            s3,
            [
                12.8,
                14.1,
                14.7,
                14.8,
                14.2,
                0.0407,
                -0.497,
                -0.100,
                0.0248,
                -0.0364,
                0.996,
                0.977,
                0.948,
                0.0512,
                0.995,
                1.01,
                0.999,
                0.217,
                1.76,
                -0.401,
                -0.288,
                0.512,
                0.89,
                0.979,
                1.07,
                0.0117,
                0.931,
                1.27,
                1.02,
                703,
                0.0165,
                0.237,
            ],
        ),
        (
            s4,
            [
                0.466,
                3.57,
                3.99,
                1.59,
                -0.241,
                0.328,
                -0.119,
                0.858,
                1.05,
                -0.577,
                1.48,
                0.0242,
            ],
        ),
    ]:
        np.testing.assert_allclose(
            [float(v[1]) for v in items[1 : 1 + len(want)]], want
        )


def references():
    # The literature includes an eGFR 15 benchmark. Evaluate its clearance
    # ratio in isolation, outside the supported synthetic population.
    ratios = {k: 100 * ((k / 100) ** (-0.333) - 1) for k in [60, 30, 15]}
    dynamics = {}
    for key, f, g, example in [
        ("reference", 8.0, 100.0, -0.71),
        ("filtration", 8.0, 60.0, -0.59),
        ("glucose", 9.0, 100.0, -0.89),
    ]:
        q = r.profile(fpg=f * r.MM, egfr=g)
        dynamics[key] = {
            "reported": example,
            **{
                k: float(r.response(r.parameters(q, measured=d), 25)["delta_a1c"][0])
                for k, d in [("latent", False), ("direct", True)]
            },
        }
    return ratios, dynamics


def mass(p, mg, t, steady):
    from scipy.linalg import expm

    # Column-vector depot, central and peripheral mass and cumulative
    # plasma integral. Independently solve the periodic boundary.
    cl, vc, vp, ka = [float(p[k][0]) for k in ("cl", "vc", "vp", "ka")]
    matrix = np.array(
        [[-ka, 0, 0], [ka, -(cl + 6.34) / vc, 6.34 / vp], [0, 6.34 / vc, -6.34 / vp]]
    )
    unit = np.array([mg, 0.0, 0.0])
    lag = 0.5
    history = np.zeros(3)
    if steady:
        after = np.linalg.solve(np.eye(3) - expm(24 * matrix), unit)
        history = expm((24 - lag) * matrix) @ after
    aug = np.zeros((4, 4))
    aug[:3, :3] = matrix
    aug[3, 1] = 1000 / vc
    start = np.r_[history, 0.0]
    out = expm(aug * t) @ start
    if t >= lag:
        out += expm(aug * (t - lag)) @ np.r_[unit, 0.0]
    else:
        out[:3] += unit
    return out


def verify_mass(p):
    t = np.array([0.0, 0.1, 0.499999, 0.5, 0.500001, 0.91, 1.5, 4.0, 11.0, 20.0, 24.0])
    for steady in (False, True):
        x = r.plasma(p, 25, t, steady=steady)
        values = np.column_stack(
            [x[k][0] for k in ("depot", "central", "peripheral", "auc")]
        )
        expected = np.stack([mass(p, 25, h, steady) for h in t])
        np.testing.assert_allclose(values, expected, atol=1.0e-8, rtol=1.0e-9)
        total = values[:, :3].sum(axis=1) + x["eliminated"][0]
        np.testing.assert_allclose(total, total[0])
        if steady:
            np.testing.assert_allclose(values[-1, 3], r.area(p, 25)[0], rtol=1.0e-10)


def verify_turnover(p):
    from scipy.integrate import solve_ivp

    for stepped in (False, True):
        pair = np.zeros(2)
        for start, end, mg in [(0, 4, 10 if stepped else 25), (4, 24, 25)]:
            auc = mg * 1000 / 0.45091 / p["cl"][0]
            stim = p["gmax"][0] * auc / (703 + auc)

            def rhs(t, y, stimulus=stim):
                return (
                    0.0407 * (p["baseline"][0] - (1 + stimulus) * y[0]),
                    p["kh"][0] * (0.466 * y[0] + 3.99 - y[1]),
                )

            # Solve in absolute units with a common initial condition for both
            # arms. Subtract the time-varying no-exposure arm afterwards.
            if start == 0:
                pair = np.tile([p["baseline"][0], p["a1c"][0]], (2, 1))
            for j, level in enumerate([0.0, stim]):
                sol = solve_ivp(
                    rhs,
                    (start * 168, end * 168),
                    pair[j],
                    args=(level,),
                    rtol=1.0e-11,
                    atol=1.0e-12,
                )
                if not sol.success:
                    raise ValueError("ODE integration")
                pair[j] = sol.y[:, -1]
            target = r.response(p, 25, end, stepped=stepped)
            np.testing.assert_allclose(
                pair[1] - pair[0],
                [target["delta_fpg"][0] / r.MM, target["delta_a1c"][0]],
                atol=1.0e-8,
                rtol=1.0e-9,
            )


def check():
    for q in (
        r.profile(),
        r.profile(age=20, duration=0.0, female=True, bmi=18.0, egfr=135.0, fpg=75.0),
        r.profile(age=79, bmi=48.0, duration=39.0, egfr=30.0, fpg=260.0),
    ):
        p = r.parameters(q)
        verify_turnover(p)
        verify_mass(p)
        # Equal-rate limit of the oral absorption convolution.
        total = (p["cl"] + 6.34) / p["vc"] + 6.34 / p["vp"]
        p["ka"] = (
            total - np.sqrt(total**2 - 4 * p["cl"] * 6.34 / p["vc"] / p["vp"])
        ) / 2
        verify_mass(p)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--sources", type=Path)
    args = cli.parse_args()
    if args.sources:
        source_check(args.sources)
    print(references())
    check()
    print("Mass, clearance and paired turnover agree with independent solvers.")


if __name__ == "__main__":
    main()

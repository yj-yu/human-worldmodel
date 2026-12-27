"""Rebuild the leg-flow estimate from published group means.

Only group results enter this calculation. No participant-level records or
figures ship with the app. The two plots were read manually and are treated
as approximate. See LEG_FLOW.md for the cohort selection and assumptions.
"""

from __future__ import annotations

import argparse
import hashlib
import itertools
import json
from dataclasses import dataclass
from pathlib import Path
from statistics import mean

HERE = Path(__file__).resolve().parent
ASSET = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_perfusion_data.js"
FILES = {
    "EPH-100-1118-g006.jpg": "1b2d4075addd1c1715a976fe88d0b972bfd40831a3e640921df92faa4b1b6341",
    "421_2025_5715_Fig2_HTML.jpg": "df0821f6c55b70be89abf6ec64c0f2fbb6300596a100f7935cbea5eff4d448c0",
    "PMC12174300.1.xml": "9c2aab28a87fa8be0968c5d3f95e6e1e56458171cdaaf738cd85ce7d2ffb4681",
    "PMC13532924.1.xml": "f0fd1eb733b5825ff2216c14b17a9bff3e080630865e2ecf195e2038bba9f802",
}
# Resting bilateral iliac outflow as a fraction of aortic inflow, rounded
# for the comparator. The viewer calculates this from its own DC network.
REST = 0.0942


@dataclass(frozen=True)
class Stage:
    paper: int
    work: str
    reserve: float
    cardiac: float
    legs: float

    @property
    def share(self) -> float:
        return self.legs / self.cardiac


def stages(shift: int = 0) -> list[Stage]:
    """Positive shift increases leg flow and reduces output in both plots."""
    data = []
    # González-Alonso et al., study 2, Fig 6B. Use the six loaded
    # stages in sequence. The open and filled symbols have different
    # x variables. Only the filled symbols give whole-body change.
    # Zero and 30 L/min at rows 445.4 and 254.6 of the 270 x 493 image.
    for work, x, y_central, y_legs in [
        (25, 130, 332.5, 388.5),
        (40, 154, 306.5, 363.5),
        (55, 178, 295.5, 347.0),
        (70, 198, 284.0, 333.5),
        (85, 219, 273.5, 323.5),
        (100, 224, 280.5, 324.0),
    ]:
        step = 30 / (445.4 - 254.6)
        data.append(
            Stage(
                26268717,
                f"{work}% Wmax",
                (x - 73) / (224 - 73),
                (445.4 - y_central - shift) * step,
                (445.4 - y_legs + shift) * step,
            )
        )

    # Pedrinolla et al., CTRL only, Tables 1/3, Fig 2 top right.
    # 750 x 1173 raster. 0 and 10,000 mL/min at rows 231 and 21.5.
    # The middle row of Table 3 says 10 W. Protocol and figure say 100 W.
    rest = 3.5 * 82.6 / 1000
    for work, uptake, output, right, left in [
        ("60 W", 1.225, 10.3, 157.5, 164),
        ("100 W", 1.639, 13.7, 133, 139),
        ("80% PPO", 2.610, 18.5, 102.5, 126),
    ]:
        leg_flow = (2 * (231 + shift) - right - left) * 10 / (231 - 21.5)
        data.append(
            Stage(39971786, work, (uptake - rest) / (3.3 - rest), output, leg_flow)
        )

    # Iannetta et al., Table 1, CTRL only. Use ratios of unmatched
    # group means (13 central and 11 peripheral, see figure captions).
    # Double the proximal femoral flow, assuming symmetry.
    for work, fraction, output, one in [
        ("moderate 5 min", 0.50, 9.4, 3.489),
        ("moderate 20 min", 0.52, 10.9, 3.547),
        ("heavy 5 min", 0.74, 13.9, 4.450),
        ("heavy 20 min", 0.76, 14.2, 4.526),
    ]:
        data.append(
            Stage(42546182, work, (fraction * 46 - 3.5) / (46 - 3.5), output, 2 * one)
        )
    return data


def group(data: list[Stage]) -> dict[int, list[Stage]]:
    return {
        i: [s for s in data if s.paper == i] for i in sorted({s.paper for s in data})
    }


def fit(data: list[Stage]) -> float:
    return mean(mean(r.share for r in rows) for rows in group(data).values())


def monotone(data: list[Stage]) -> list[tuple[float, float]]:
    """Weighted isotonic alternative for comparison. Equal total study weights."""
    ordered = sorted(
        (s.reserve, 1 / len(rows), s.share)
        for rows in group(data).values()
        for s in rows
    )
    blocks: list[tuple[float, float, float, float]] = []
    for x, w, y in ordered:
        blocks.append((x, x, w * y, w))
        while len(blocks) > 1:
            a, b, mass, total = blocks[-2]
            _, c, other, weight = blocks[-1]
            if mass / total <= other / weight:
                break
            blocks[-2:] = [(a, c, mass + other, total + weight)]
    knots = [(0.0, REST)]
    for a, b, mass, weight in blocks:
        knots.append((a, mass / weight))
        if a != b:
            knots.append((b, mass / weight))
    return knots


def interpolate(knots: list[tuple[float, float]], x: float) -> float:
    for (a, u), (b, v) in itertools.pairwise(knots):
        if x <= b:
            return u + (v - u) * (x - a) / (b - a)
    return knots[-1][1]


def evaluate(data: list[Stage]) -> dict[int, dict[str, float]]:
    scores = {}
    for paper, test in group(data).items():
        train = [row for row in data if row.paper != paper]
        plateau = fit(train)
        iso = monotone(train)
        # All loaded stages exceed 30% reserve, including in each fold.
        # The low-load ramp is a modeling choice, never evaluated here.
        if min(row.reserve for row in test) < 0.30:
            raise ValueError("Study outside the exercise domain")
        scores[paper] = {
            "fixed": mean(abs(REST * r.cardiac - r.legs) for r in test),
            "isotonic": mean(
                abs(interpolate(iso, r.reserve) * r.cardiac - r.legs) for r in test
            ),
            "plateau": mean(abs(plateau * r.cardiac - r.legs) for r in test),
        }
    return scores


def build(data: list[Stage]) -> str:
    per_study = {i: round(fit(rows), 6) for i, rows in group(data).items()}
    return f"""/* Group-mean cycling estimates. Generated by tools/evidence/leg_flow.py.
 * González-Alonso et al. 2015, Fig 6B (CC BY 3.0), Pedrinolla et al. 2025,
 * Tables 1/3 and Fig 2, Iannetta et al. 2026, Table 1 (both CC BY 4.0).
 * Transcriptions and adaptations in tools/evidence/LEG_FLOW.md.
 */
globalThis.HWMStudio.PerfusionData = Object.freeze({{
  share: {round(fit(data), 6)},
  maxOutput: {round(max(row.cardiac for row in data), 3)},
  studies: Object.freeze({json.dumps(per_study)}),
}});
"""


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--sources", type=Path)
    args = parser.parse_args()
    if args.sources:
        for name, expected in FILES.items():
            if (
                hashlib.sha256((args.sources / name).read_bytes()).hexdigest()
                != expected
            ):
                raise ValueError(f"Unexpected version of {name}")
    data = stages()
    scores = evaluate(data)
    for p, rows in group(data).items():
        print(p, len(rows), round(fit(rows), 5), json.dumps(scores[p]))
    print(
        "Equal-study MAE",
        {k: mean(d[k] for d in scores.values()) for k in next(iter(scores.values()))},
    )
    print(
        "One-pixel sensitivity and central value", *[fit(stages(i)) for i in (-1, 0, 1)]
    )
    code = build(data)
    if args.check:
        if ASSET.read_text(encoding="utf-8") != code:
            raise SystemExit("Exercise parameters differ from the evidence")
    else:
        ASSET.write_text(code, encoding="utf-8")


if __name__ == "__main__":
    main()

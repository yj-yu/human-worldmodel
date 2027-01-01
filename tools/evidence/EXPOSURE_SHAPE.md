# Can a glucose response learned at 48 hours reproduce day 14?

[Specification, 19f70a0f](EXPOSURE_SHAPE_PLAN.md) · [Source coordinates](exposure_shape_data.py) · [Calibration](exposure_shape.py) · [Checks and parameters](exposure_shape.json) · [Long table](exposure_shape.csv)

**No.** The 14-day errors exceed the error from carrying the 48-hour
observations forward. A subsequent reciprocal calibration improves the
type 2 diabetes (T2D) estimate and worsens the other group's. The
fitted parameter is pinned at its lower bound. None of these exercises
changes the default world simulation or establishes a pharmacological
cause for the time effect.

## What was measured

[Al-Jobori et al., Diabetes 2017](https://doi.org/10.2337/db17-0100)
studied two groups of 15, with and without T2D. They used stepped
hyperglycemic clamps before and after starting 25 mg empagliflozin
daily. [Figure 2, lower panels](https://pmc.ncbi.nlm.nih.gov/articles/PMC7301160/#F2)
shows the percentage of filtered glucose excreted in urine. Glucose
filtration used iohexol clearance and measured plasma glucose. Here
the inputs are the nine **nominal** 40-minute targets from 140 to
460 mg/dL, excluding fasting. Pre-clamp insulin in T2D, oral water
loading, urine transit, achieved rather than target concentrations,
and the time from the latest tablet can all matter. The fitted h
summarizes a visit, without estimating a drug concentration.

Each graph uses its own scale. The left axis is 0–120%, y = 518 to
318. The right is 0–100%, y ≈ 518.5 to 318.5. Coordinates refer
to pixel edges in the 747 × 577 original. Read filled circles at
baseline, open circles at 48 h and downward triangles at day 14.
Circle rims and triangle bases remain visible where the centers
overlap in the left panel. The two earliest treated stages there
are particularly close. A 1.5 pixel allowance equals 0.90 or 0.75
percentage points (pp), respectively. It is not a standard error.

| Visit | No diabetes, 9-stage mean / text (%) | T2D, 9-stage mean / text (%) |
| --- | ---: | ---: |
| Baseline | 20.37 / 20 | 16.06 / 16 |
| 48 h | 59.53 / 62 | 57.50 / 57 |
| Day 14 | 67.50 / 69 | 73.47 / 73 |

The baseline sentence lists T2D first. The treatment paragraph ends
with the opposite group order. The table uses the latter order for
both treated visits. The difference of 2.47 pp without diabetes at
48 h exceeds the assumed marker allowance even after rounding the
text to a whole percent. Different denominators, aggregation or
extraction could be involved. The individual data needed to resolve
this are unavailable here. No normalization to the text was applied.

## Estimation

Use the [planned recovery function](EXPOSURE_SHAPE_PLAN.md) with equal
squared-percentage loss per group and stage. At b > 0, set A =
(1 − h)^(−b) − 1. Differentiating recovered glucose R with respect to
untreated recovery R0 gives (1 + A (R0/R*)^b)^(−1/b−1). This lies
between 0 and 1. The fractional limit follows from a first-order
expansion in b. Evaluate with `expm1` and `log1p`. The mass ledger in
[the kernel](../../src/human_worldmodel/biology/glycosuria.py) still
has two destinations, excreted and recovered.

Fit baseline T0 first. Hold its fitted values fixed when learning h
and the shared curvature from 48 h. The T0 estimates are 246.64
and 279.85 mg/dL without and with T2D. These are shape parameters
and differ from the measured onset of glucose in urine. Keep
h at 0.4837 and 0.4977 and b at 0.03 at both treated visits. All
nine initializations for the graded response lead to the same SSE
to 0.000001. Each cohort in isolation also drives b to the lower
bound. The data offer no support for requiring appreciable extra
curvature in this family. Estimating one population's curvature
and refitting only h in the other's 48 h data gives the same results
to two decimals.

| Model | 48 h training MAE | Day 14 without diabetes | Day 14 T2D | Day 14 pooled |
| --- | ---: | ---: | ---: | ---: |
| Graded | 3.88 | 9.83 | 15.58 | 12.70 |
| Fraction | 3.85 | 9.85 | 15.60 | 12.73 |
| Single threshold | 9.82 | 9.49 | 14.80 | 12.15 |
| Carry 48 h observation | 0.00 | 8.30 | 15.97 | 12.14 |

All errors above are in pp. Graded minus carry MAE without diabetes
ranges from +0.93 to +2.13 pp under the specified day 14 center
shifts. In T2D the graded estimate is below all nine day 14 means.
The largest deficit there is 23.00 pp at 180 mg/dL. Without diabetes
the largest deficit is 26.51 pp at 460 mg/dL. Within that group
the model also overshoots at 180 and 340 mg/dL. The 14-day data
are later observations in the same people. Stage residuals cannot
be treated as independent replicates.

## Transfer to the earlier acute and renal comparisons

Replace the visit-level h by the previously fixed h(C) applied to
each venous midpoint. Only b is transferred in the main replay.
As a sensitivity use the two fitted T0 values, assigning the group
without diabetes to MODY only as a proxy. All target data were
already known. [Original endpoints and study limitations](EXPOSURE_CLAMP.md).

| Setting | MODY contrast | T2D contrast | Pooled gross | Whole contrast (g) | Japan change (g) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original base | 13.18 | 8.02 | 37.34 | 0.58 | 8.71 |
| Graded, fixed T0 | 13.11 | 18.18 | 13.37 | 3.12 | 8.64 |
| Graded, fitted T0 | 10.73 | 6.27 | 17.85 | 1.45 | 8.65 |

First three columns are MAE in mg/min. Even the favorable sensitivity
violates the 0.50 g non-worsening margin on whole contrasts. An
improved score on one endpoint does not justify substitution.

## Reciprocal time update

[Post hoc plan, 89c6a5fb](EXPOSURE_DRIFT_PLAN.md) · [Implementation](exposure_drift.py) · [Diagnostics](exposure_drift.json)

After seeing the failure, leave the target's late visit out of each
update, and transfer the other group's change in remaining recovery.
The donor without diabetes retains 84.0% of the earlier modeled
reference recovery. The T2D donor retains 63.7%. The update gives
too little change for T2D and too much in the reverse direction.

| Day 14 MAE (pp) | Without diabetes | T2D | Average |
| --- | ---: | ---: | ---: |
| Frozen graded | 9.83 | 15.58 | 12.70 |
| Carry forward | 8.30 | 15.97 | 12.14 |
| Multiply remaining recovery | 12.02 | 9.79 | 10.90 |
| Add donor's mean change | 11.04 | 8.01 | 9.52 |
| Add donor's same-stage change | 10.47 | 10.47 | 10.47 |
| Fit the target's own late h, in sample | 7.84 | 5.89 | 6.87 |

Deleting one donor stage at a time gives update MAE ranges of
11.50–12.72 and 8.68–10.87 pp in the two targets. Shifting the
donor centers together by ±1.5 pixels gives 11.61–12.49 and
9.23–10.35 pp. The simple mean change beats the mechanistic
correction in both directions. Measuring a shared drift can be
useful, but here the difference between groups is substantial.
Treatment duration, selection, glycemia, plasma exposure, filtration
and lower-level transport cannot be separated with two aggregate
visits. A more informative independent study would report serial
concentrations, measured filtration and urine at the same times.

## Reproduce

With NumPy and SciPy installed, run

```sh
python -m tools.evidence.exposure_shape --out /tmp/shape.json
python -m tools.evidence.exposure_drift --out /tmp/drift.json
python -m pytest -q tests/test_exposure_shape.py
```

The shape export includes a sibling CSV. Supply `--figure PATH` for
an optional SHA-256 check on the [original figure](https://cdn.ncbi.nlm.nih.gov/pmc/blobs/3961/7301160/1f37a5e03b42/db170100f2.jpg).
Only group facts, pixel coordinates, calculations and provenance
are included. Earlier project use of baseline quantities is described
in [the renal glucose notes](RENAL_GLUCOSE.md).

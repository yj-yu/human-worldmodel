# Exposure and the glucose challenge

[Analysis plan](EXPOSURE_OGTT_PLAN.md) · [Shape check plan](EXPOSURE_MEDIAN_PLAN.md) ·
[Delay experiment](EXPOSURE_DELAY.md) · [External test](EXPOSURE_MIXTURE.md)

[Liu et al., Nature Communications (2026)](https://doi.org/10.1038/s41467-026-71798-x)
reported a single-sequence phase I interaction study in 16 adults with type 2
diabetes and obesity. [NCT03790787](https://clinicaltrials.gov/study/NCT03790787)
confirms the endpoints. Its record at extraction contained no results.
After ≥14 days on empagliflozin 25 mg daily, participants continued for five
days, added dorzagliatin 75 mg twice daily for five days, then continued
dorzagliatin alone for five days. They took 75 g glucose 30 ± 5 min after
the morning dose at the end of each period. Period and treatment can be
confounded. All numbers below refer to groups.

## What moved?

| Endpoint | Alone | With partner | Comparison in the paper |
|---|---:|---:|---|
| Empagliflozin AUC₀–₂₄, ng·h/mL | 3102 | 3026 | 0.9753 [0.9435, 1.0082] |
| Empagliflozin peak, ng/mL | 393 | 387 | 0.9843 [0.8407, 1.1525] |
| Dorzagliatin AUC per interval, ng·h/mL | 6492 | 6469 | 0.9965 [0.9525, 1.0425] |
| Glucose iAUC₀–₄, mg·h/dL | 465.10 ± 161.28 (15) | 290.30 ± 98.87 (14) | p < 0.0001 |
| Insulin iAUC₀–₄, μIU·h/mL | 96.05 ± 35.64 (14) | 118.39 ± 62.90 (14) | p = 0.18 |
| C-peptide iAUC₀–₄, ng·h/mL | 11.47 ± 4.22 (14) | 14.95 ± 8.25 (13) | p = 0.030 |

Table 3 gives geometric means with adjusted ratios and 90% intervals.
Figure 1 gives arithmetic means ± SD (n), relative to empagliflozin for
the glucose and hormone comparisons. The difference of the glucose means
is −174.80 mg·h/dL (−37.58%). The dorzagliatin-only glucose mean was
381.00 ± 104.25 (14). Urinary glucose results were deferred. No estimate
of that endpoint here can be checked against this study.

## A constrained counterfactual

The [plan](EXPOSURE_OGTT_PLAN.md) at `4527cd6f` follows inspection of
the aggregate results and precedes the counterfactual calculation.
Use the daily periodic 24-state circulation. Its own area was 2497.0,
so we scale the venous *signal* to 3102. The normalized reference peak
is 360.03 ng/mL at 106 min, below 393. A proportional signal change
predicts 351.14 and a clearance-only change 357.02 ng/mL. Their peak
ratios are 0.9753 and 0.9916. Matching AUC supplies no independent evidence
that the concentration curve is correct.

Start at 160.4 mg/dL, with 14 L effective glucose volume and absolute
filtration 100 mL/min. Use 80% effective appearance, a shape-two gamma
input at 2/h and the [fractional renal model](EXPOSURE_CLAMP.md).
Subtract basal glucose excretion at the same concentration each minute.
The reported single-period area sets a net removal rate k = 0.491757/h.

| Condition | iAUC, mg·h/dL | Error vs corresponding mean | Extra urinary glucose, g |
|---|---:|---:|---:|
| Single, calibrated | 465.10 | 0.00 | 21.29 |
| Combination, unchanged | 465.10 | +174.80 | 21.29 |
| Plasma amplitude only | 465.16 | +174.86 | 21.28 |
| Clearance only | 465.12 | +174.82 | 21.28 |
| Half k follows insulin area | 442.78 | +152.48 | 20.05 |
| Also use fitted sensitivity | 377.61 | +87.31 | 16.58 |
| Solve k = 1.130055/h | 290.30 | 0.00 | 12.15 |
| Solve appearance fraction = 0.480122 | 290.30 | 0.00 | 11.66 |

The exposure change alone moves the central estimate slightly in the
wrong direction. All 64 parameter corners allowed a fit, giving 465.063
to 465.368 under the amplitude assumption. These are scenario extremes.
Changing the clock or renal background in the plan gave 465.10–465.23.
The hormonal proxies reuse the outcome window. Sensitivity (3.85 to
6.37) itself came from fitting the challenge. The last two rows use the
combination mean directly. They demonstrate ambiguity, with concentration
peaks of 302.55 at 66 min and 277.83 at 80 min despite equal areas.
Their difference reaches +34.60 mg/dL at 47 min and changes sign between
109 and 110 min. Effective appearance can include splanchnic handling.
Neither parameter identifies an organ or a causal treatment mechanism.

The midpoint step checks incremental mass and area. An independent
coupled Radau calculation across all seven simulated paths differed
by <0.0063 mg/dL and <0.0045 mg·h/dL. This checks numerical implementation.

## Does the time profile resolve the tie?

Before examining the median lines, we fixed the comparison at `f96bcebc`.
We read the red lines in [Supplementary Figure S3](https://pmc-oa-opendata.s3.amazonaws.com/PMC13287472.1/41467_2026_71798_MOESM1_ESM.pdf),
panels a and b, using the embedded 1280 × 355 image. The ordinate appears
to be mmol/L. Scaling by 18.0156 matches the
[Source Data](https://pmc-oa-opendata.s3.amazonaws.com/PMC13287472.1/41467_2026_71798_MOESM4_ESM.xlsx)
observed median column within 2.55 mg/dL, inside the two-pixel check.
Use `Data in FigureS3`, E10–17 and E107–114, 15 observations per time.
The drink is time zero. The 210-minute point belongs to the drawn line
alone. Use the eight sampled times 0, 30, 60, 90, 120, 150, 180 and
240 min for the following source-table comparisons, excluding zero from MAE.

| Combination scenario | Level MAE | Increment MAE | Difference of increments MAE |
|---|---:|---:|---:|
| Plasma amplitude | 60.92 | 30.52 | 40.44 |
| Higher removal | 27.54 | 28.45 | 11.67 |
| Lower appearance | 24.47 | 35.15 | 28.61 |

All errors in mg/dL. The final column subtracts the corresponding single
increment. The preferred explanation depends on the quantity scored.
The ranking of absolute levels also depends on small shifts in the
figure, while the increment contrast favors higher removal across the
pixel bounds. The areas of the median increments are 504.25 and 349.50.
Means of individual areas and areas of group medians can differ, and the
analysis samples differ here. At four hours the combination median was
102 versus a starting 130. A positive input with instantaneous removal
proportional to the increment cannot reproduce this crossing. This led
to the [delayed response test](EXPOSURE_DELAY.md).

## Reproduction

Use the repository Python environment with NumPy, SciPy and openpyxl.
The computations run offline with the checked-in aggregate inputs.

```sh
python -m tools.evidence.exposure_ogtt --out /tmp/challenge.json
python -m tools.evidence.exposure_ogtt_check --out /tmp/radau.json
python -m tools.evidence.exposure_median --out /tmp/shape.json
python -m pytest -q tests/test_exposure_ogtt.py
```

The first and third commands also write CSV histories. For source
version checks pass `--sources DIR` to those two commands. Supply the
[article XML](https://pmc-oa-opendata.s3.amazonaws.com/PMC13287472.1/PMC13287472.1.xml),
[registration](https://clinicaltrials.gov/api/v2/studies/NCT03790787)
as `NCT03790787.json` and the linked PDF and workbook under their
original filenames. Hash mismatches require review. The analysis uses
published group data only. No clinical or individual predictions.

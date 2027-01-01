# Does the model reproduce within-trial differences?

[Locked forecasts and plan](EXPOSURE_COHORT_SUBGROUP_PLAN.md) ·
[Transcribed cells](cohort_subgroups_s2.csv) · [Score with all estimates](cohort_subgroup_score.json) ·
[Study and supplement](https://pmc.ncbi.nlm.nih.gov/articles/PMC7065067/)

**Differences by age, initial HbA1c and filtration were closer to the
published estimates than the zero-gradient benchmark. Differences by
sex and BMI were worse.** Adding the extra baseline measurements
increased mean absolute error of the subgroup levels. These observations
do not justify sex-specific or BMI-specific recalibration.

## What was fixed before reading the numerical results?

After the overall [trial audit](EXPOSURE_COHORT.md), we identified
Sone and colleagues' 16-week placebo comparisons of 10 and 25 mg
empagliflozin on background insulin in Japan. We knew the overall
results and qualitative discussion. We inspected the labels of
supplementary Figure S2. We then committed both sets of
[model predictions](https://github.com/yj-yu/human-worldmodel/commit/b75949381c054d925ebd30b9ea97a355432de827)
before reading the subgroup estimates. The outcome is the change
in HbA1c compared with placebo in percentage points (pp).
This retrospective analysis revisits NCT02589639, one of the ten
studies. No new participants or independent trials enter the benchmark.

## Score within each amount before averaging

For two levels A and B, take the difference between their treatment
contrasts. The loss is the absolute error of that difference. A common
offset cancels. In each split use all unordered pairs, average them
within amount, then average the two amounts. Each of five splits has
equal weight. The baseline predicts zero difference between levels
within a split, using the same arm-specific overall model estimate
for each level. Figures below show mean absolute error in pp.

| Baseline split | Original model | Extra measurements | Zero difference |
|---|---:|---:|---:|
| Age | 0.264 | 0.259 | 0.313 |
| HbA1c | 0.385 | 0.387 | 0.470 |
| BMI | 0.427 | 0.422 | 0.417 |
| Sex | 0.379 | 0.378 | 0.270 |
| eGFR | 0.313 | 0.321 | 0.477 |
| **Five splits** | **0.354** | **0.353** | **0.389** |
| Both arms ≥20 per cell | 0.408 | 0.408 | 0.449 |

The two original and expanded gradient errors differ by **0.000107 pp**
before rounding. Both use the same PK and response equations. The
expanded version also matches the published BMI, eGFR, diabetes duration
and fasting glucose means. Absolute error of the **cell effects** rises
from 0.237 to 0.278 pp (constant 0.257). With at least 20 people on both
sides it rises from 0.248 to 0.292 pp (constant 0.258). The original
estimates fall inside 16 of 26 published confidence intervals, as does
the constant. The expanded version falls inside 15. These are intervals
on trial contrasts. The counts do not estimate predictive coverage.

The full comparison includes 26 effects and 22 paired differences.
Restricting cell denominators removes under 50 years, BMI 30 to <35
and eGFR 45 to <60, leaving 20 effects and 10 differences. Both analyses
retain all 10 split–amount pairs. The same participants enter multiple
splits. Both active groups share a control. Do not pool cells as if
they were independent replications or infer effects at intersections.

## Where did the estimates fail?

* **Sex.** For women minus men the original model gave +0.100 / +0.118 pp.
  Observed differences were −0.24 / −0.30. The investigators report
  an interaction P of 0.3233. In the 10 mg comparison there were 23
  women in the active arm and 21 in the control arm. Neither the
  direction nor a clinically actionable modifier is established.
* **BMI.** At 10 mg the 25 to <30 group minus the <25 group gives
  −0.55 pp compared with +0.020 modeled. The published analysis adjusts for
  covariates, while the simulation compares weighted marginal means. BMI,
  absorption, insulin treatment and correlated baseline glucose may
  differ within each level. Aggregate data cannot separate them.
* **Filtration.** At 25 mg the eGFR ≥90 group minus the 60 to <90
  group gives −0.52 pp against −0.165 modeled. The predicted magnitude
  is small even where the direction agrees.
* **Baseline HbA1c.** The ≥8.5% versus <8.5% contrast at 10 mg is
  −0.52 pp, compared with −0.079. Baseline HbA1c enters the current
  response only through population correlations with other inputs.
  Changing just the initial value on a fixed profile leaves the modeled
  contrast unchanged. The weak fasting correlation on survey transfer
  suggests a missing link. Testing a new glucose-history or meal model
  will require a separate population and locked comparison.

The age and BMI strata in S2 do not exhaust the analysis sample.
Use the printed <75 and <35 cutoffs. The figure omits eGFR <45.
We cannot compare insulin type without a validated model of background
insulin. No race or origin strata are present in this figure. The US
survey proxy and the Japanese trial have different populations,
measurement practices and selection. The registry-matched generator
also cannot replicate the adjusted subgroup analysis, rescue procedures
or missing-data model.

## Reproduction and transcription

From the repository root with NumPy available, run

```sh
python -m tools.evidence.cohort_subgroups
python -m tools.evidence.cohort_subgroup_score
python -m pytest -q tests/test_cohort_subgroups.py
```

The source is Figure S2 in
[the archived supplement](https://pmc-oa-opendata.s3.amazonaws.com/PMC7065067.1/DOM-22-417-s001.docx).
We read the labels and printed values, checked them against OCR and
confirmed all 26 point markers and 52 interval caps on the native TIFF.
OCR missed the minus sign for the 25 mg, BMI 30 to <35 estimate. Both
the printed limits and the marker support −1.30. Use
`--supplement FILE` on the second command with ImageMagick available
to check hashes and repeat the position check. The maximum discrepancy
was 0.416 pixel on a 137.2 pixel/pp scale. The repository stores
only aggregate numbers and verification code.

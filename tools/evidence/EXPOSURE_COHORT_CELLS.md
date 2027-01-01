# How far can we split a virtual trial?

[Fixed comparison plan, a39f56ed](EXPOSURE_COHORT_CELLS_PLAN.md) ·
[Generator fit](EXPOSURE_COHORT_FIT.md) · [Scoring](cohort_cells.py) ·
[Aggregate results](cohort_cells.json) · [Model decomposition](../../src/human_worldmodel/trials/intersections.py)

A generator can fill 30 demographic cells by drawing more synthetic
adults. The later US survey supported a measurement check in just **four**
of these cells for general laboratory and examination data and **one**
for fasting glucose. Even perfect agreement in the four cells would
tell us little about the other 26, or how the drug works.

## What we could check

The comparison reuses restricted 2021–23 [NHANES](https://wwwn.cdc.gov/nchs/nhanes/continuousnhanes/default.aspx?Cycle=2021-2023)
data from the [earlier evaluation](cohort_validation.py). Training used
2011–March 2020 only. The earlier survey errors were known before this
retrospective extension. We did not retrain on the later period.

We crossed age (20–44, 45–64, 65–79), recorded sex (female, male) and
the five US survey race and Hispanic origin categories. We required at
least 30 observations and Kish effective size 20 in each cell. This
research threshold does not ensure a precise estimate.

| Axes | Exam cells | Exam weight covered | Fasting cells | Fasting weight covered |
|---|---:|---:|---:|---:|
| Age × sex | 4/6 | 88.6% | 3/6 | 81.9% |
| Age × survey category | 5/15 | 73.8% | 2/15 | 50.4% |
| Sex × survey category | 4/10 | 72.8% | 2/10 | 51.7% |
| Age × sex × survey category | **4/30** | **49.9%** | **1/30** | **15.5%** |

Weights refer to the restricted population in each analysis. The
383-person examination sample uses phlebotomy weights. Its five
measurements are height, BMI, eGFR, HbA1c and time since diagnosis.
The 201-person fasting sample uses fasting weights and measures FPG.
An overall cell flag cannot tell us about additional restrictions such
as an entry HbA1c of at least 8%, a narrow recruitment age range or
treatment exposure. We saved no real subgroup means or participant rows.

## Comparing baseline differences

At each observed age, recorded sex and survey category we drew 512
synthetic sets of baseline measurements. We first averaged each set
of predictions, then computed survey-weighted cell means and differences
between cells within each table. We divided each absolute prediction
error by the corresponding **training** standard deviation. Lower is
better. Each comparison of one measurement in two cells is a term.
The same cells, respondents and measurements appear repeatedly.

| Quantity, seed 240401 | Terms | Joint | Age and sex only | Independent |
|---|---:|---:|---:|---:|
| All crossed differences | 145 | **0.1627** | 0.2280 | 0.4352 |
| Exam differences | 140 | 0.1642 | 0.2319 | 0.4430 |
| Fasting glucose differences | 5 | 0.1196 | **0.1167** | 0.2172 |
| Only category varies among crossed axes | 30 | 0.1287 | 0.3087 | 0.3213 |
| Crossed means | 93 | 0.1126 | 0.1598 | 0.2948 |
| One-way differences for context | 43 | 0.0948 | 0.1707 | 0.2489 |

The joint model had lower overall and category-only errors than both
comparators on both seeds, meeting the descriptive criterion.
Seed 240402 gave overall errors of 0.1623, 0.2273 and 0.4339.
The second seed probes simulation noise only.

* **The result is dominated by examination measurements.** All 30
  category-only comparisons came from age-by-category or
  sex-by-category examination tables. They do not hold all other
  demographics and measurements constant. No qualifying three-way
  pair differed only in category.
* Age-by-sex examination errors were a little larger with the joint
  model (0.1551 vs 0.1513). In the full three-way examination table
  the difference between models narrowed (0.1887 vs 0.1934).
  For fasting glucose the age-and-sex model had slightly lower gap
  error over just five terms. No fasting three-way contrast was
  available. A missing contrast never contributes a zero.
* Coverage excludes many strata with few observations. No survey
  sampling intervals, independent replications or hypothesis tests
  are implied. These results do not identify biological differences
  between survey labels, treatment-effect heterogeneity or dosing.

## Link to the synthetic trial

Run `hwm cohort --intersections --n 500 --seed 1245 --json`. Without
additional filters 29 of 30 three-way cells contain at least one
synthetic adult. Four reach 30 synthetic adults. A larger simulation
can improve Monte Carlo precision while available survey support stays
fixed.

The optional analysis decomposes the paired HbA1c difference, paired
FPG difference and steady-state plasma AUC. For each person, start
from a common age of 60, five years since diagnosis, BMI 30, eGFR 90,
FPG 150, zero random effects and an equal mixture of the two recorded
sex terms. For the sex block use the average of the two **outcomes**
until the actual synthetic term is substituted. Average the marginal
change from adding each of six blocks over all 720 substitution
orders, evaluated once per coalition. Age and duration move together
to keep diagnosis age in range. The remaining blocks are BMI, eGFR,
FPG, random effects and recorded sex.

Subtract the mean contributions in one set of people from the mean in
the other. The six differences sum to the modeled gap even with overlap.
The total gap is independent of the anchor, individual contributions
can depend on it. This exercise explains the simulator. It does not
establish a causal attribution or a clinical comparison. Changing a
label on an existing synthetic person has zero effect on these outputs.

For a worked individual example and sensitivity to test timing see the
[Korean walkthrough](../../docs/173-virtual-trials.md). For actual drug
outcomes, see the separate [trial subgroup comparison](EXPOSURE_COHORT_SUBGROUPS.md).

## Reproduce the survey assessment

Use the hash-checked survey files from the [training instructions](EXPOSURE_COHORT_FIT.md)
outside the repository. With an evidence environment including NumPy
and pandas, run

```sh
python -m tools.evidence.cohort_cells --folder "$SURVEY_DIR"
python -m pytest -q tests/test_cohort_cells.py tests/test_trial_intersections.py
```

Omit `--folder` to check and summarize the stored aggregates only.

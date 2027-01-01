# When two inaccurate glucose predictions give a good effect estimate

[Plan, fec0cf6a](EXPOSURE_CLAMP_PLAN.md) · [Inputs](exposure_clamp_data.py) · [Solver](exposure_clamp.py) · [Minute integration and group results](exposure_clamp.json) · [Per-period table](exposure_clamp.csv)

**The proposed single moving threshold fails.** It improves the two
arms taken separately, especially high-glucose placebo, while making
their difference much less accurate. The original model's accurate
whole-clamp contrast comes partly from large errors in the same direction.
Neither result validates predicting treatment response for an individual.

## Observations

[The 2025 crossover study](https://doi.org/10.2337/dc25-0737)
compared one 25 mg empagliflozin event with placebo in adults with
HNF1A-MODY or type 2 diabetes (T2D). The [registration](https://clinicaltrials.gov/study/NCT05417646)
identifies the three-hour clamp outcome. Measurements here come from
the [paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC12368380/).
Use group means only. Table 1 reports measured unindexed GFR from a
separate tracer study of 113 and 103 mL/min respectively. The indexed
values of 105 and 93 are different quantities.

The event at −120 min was followed by a void, discarded. The first
collection ended at −15 min. For the next **187 min** we use the actual
analysis windows, including fasted time and portions of the preceding
step. Prescribe the reported fasting means then targets from t=0,
60 and 120 min, using 18.0156 mg/dL per mmol/L. Achieved concentrations
varied. The nominal glucose AUC over 180 min is 2,520 mmol·min/L,
compared with Table 2 values 2,486 and 2,451 in MODY, 2,450 and 2,430
in T2D (placebo and active). No glucose infusion model was fitted.

Figure 1A shows mean urinary glucose excretion (UGE) in mg/min.
Centers of circles and triangles were read on a 777 × 1,109 image.
Pixel edges start at zero at the upper left. The four 100 mg/min ticks
are at y ≈ 493.12, 353.02, 212.99, 72.96. Use (493.1 − y)/1.4005 and
allow a shift of 1.5 pixels per mean. Circle centers, triangle centers
and visible error bars help locate overlapping marks. The T2D placebo
fasting marker is obscured. It remains missing. The reading range is
a sensitivity check, not a sampling interval.

| Collection (min) | MODY placebo | MODY active | Difference | T2D placebo | T2D active | Difference |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| −120 to −15 | 3.6 | 34.3 | 30.7 | — | 35.8 | — |
| −15 to 52 | 11.1 | 115.4 | 104.2 | 3.6 | 84.7 | 81.0 |
| 52 to 112 | 46.5 | 173.2 | 126.7 | 21.5 | 151.1 | 129.6 |
| 112 to 172 | 103.2 | 263.5 | 160.3 | 55.1 | 204.6 | 149.6 |

Multiplying the separate whole-clamp markers by 187 minutes gives
9.69 and 34.06 g in MODY, 5.62 and 29.12 g in T2D. Each is within
0.15 g of Table 2. Summing the individual stages instead gives 9.73
and 33.94, 4.84 and 27.02 g. Eleven people with MODY contributed to
both assessments. In T2D the stepwise data cover eight and the total
covers ten, with two unable to void after the first step. Keep the
original reported whole-clamp estimates and the extreme MODY result
included by the authors. Do not combine separate-arm CIs into paired
uncertainty measures. Figure 1B is GFR-normalized and excluded.

## Conservation and reference constraint

The [24-state circulation](EXPOSURE_REGIONAL.md) supplies venous drug
concentration every minute at its midpoint after the single event.
The [reference curve](EXPOSURE_DEVELOPMENT.md) gives the effective
fraction h(C) lost from otherwise recovered glucose. One mg/dL
of glucose at 100 mL/min corresponds to 1 mg/min or 0.06 g/h.
Filtration equals recovery plus urinary loss. Glucose and parent drug
have separate balances.

* **Base** uses a constant healthy background of 0.0443 g/day, limited
  by filtered load, then fractional loss h(C).
* **Capacity** uses the smooth loss L and shifted T in the plan. With
  T0 = 225.195 mg/dL from [PMID 26511213](https://pubmed.ncbi.nlm.nih.gov/26511213/),
  the reference constraint gives s = 18.9823 mg/dL. For any C let
  Y be the loss at reference glucose and flow expressed in mg per dL
  filtered, and R = Gref − Y. Invert by T = R + s log[(1 − exp(−R/s)) /
  (1 − exp(−Y/s))]. Matching at the reference holds at every C.
  At high G the model recovers at most s log(1 + exp(T/s)) mg/dL.
  The borrowed population threshold supplies an approximate scale.
* **Lower** starts at 181 mg/dL from [PMID 29251772](https://pubmed.ncbi.nlm.nih.gov/29251772/),
  with s = 12.8698. **Fraction** first applies glucose-dependent
  placebo loss at T0 = 225.195 then uses h(C) on the remainder.

## Clinical comparison

MAE gives time points and groups equal weight. Gross averages the
12 arm-specific stage errors. Recovered compares the four last-step
arm means. Total compares the two whole-clamp paired contrasts in g.
Fasting uses only the three readable means. Other columns are in mg/min.

| Rule | MODY difference | T2D difference | Pooled | Gross | Recovered | Total (g) | Fasting |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Base | 13.18 | 8.02 | 10.60 | 37.34 | 77.04 | 0.58 | 16.80 |
| Capacity | 38.63 | 34.96 | 36.79 | 25.78 | 29.52 | 6.03 | 22.70 |
| Lower | 17.11 | 17.68 | 17.39 | 37.25 | 51.69 | 0.69 | 23.23 |
| Fraction | 14.72 | 19.07 | 16.90 | 13.69 | 15.58 | 3.40 | 16.81 |

**Example of cancellation.** MODY total glucose losses of 9.7 and
34.2 g give a reported effect of 24.5 g (95% CI 20.6–28.3).
Base gives 0.006 and 25.56 g. The deficits partly cancel and the
difference is 25.56 g. Capacity instead gives 8.05 and 39.38 g.
The difference rises to 31.33 g. In T2D the respective differences
are 23.40 and 28.74 g vs 23.5 g (20.4–26.5). The GFR-adjusted
contrasts in Table 2 are 22.1 and 23.5 g per 100 mL/min. Those use
each participant's GFR and are separate from these predictions.

At the highest step capacity recovers only 59 and 54 mg/min during
active treatment, below the reported 104 (81–127) and 101 (49–153).
Placebo estimates of 254 and 231 compare with 250 and 254. The
reported paired changes of −148 and −152 mg/min differ slightly
from differences of rounded arm means. One MODY reabsorption
observation was excluded by the paper. In the fasted active arms
the model instead gives 64 and 70 mg/min **excreted**, well above
34 and 36. A single capacity shift is especially suspect when
transport is far from the reference filtered load.

**Checks.** Under independent center shifts, capacity increases the
two groups' contrast MAE by 24.02–26.87 and 25.52–28.37 mg/min
while decreasing gross error by 10.31–12.81. Bounds compare both
forecasts against the same shifted observation. A five-minute delay
gives pooled contrast MAE 9.64 vs 33.92. Nominal one-hour windows give
12.88 vs 43.52. Halving the step changes any mean glucose rate by
under 0.000008 mg/min and totals by under 0.000003 g. No check
rescues the primary rule. The exploratory follow-up was
[specified separately](EXPOSURE_SHAPE_PLAN.md).

## Independent setting, already examined outcomes

[PMDA review](https://www.pmda.go.jp/drugs/2014/P201400167/530353000_22600AMX01387000_A100_3.pdf#page=43)
tables 15–16 (printed p. 42) and [NCT01581658](https://clinicaltrials.gov/study/NCT01581658?tab=results)
cover the same Japanese single-event study. The registry's least squares
changes from baseline and spreads, converted from mg to g, agree with
the review to its displayed precision. The registered 95% CIs are shown
below. The contrast differs from post minus pre arithmetic means and
from the unadjusted simulation. The review has seven mild observations
for some descriptive means, eight severe post-event observations, and
six and seven respectively for adjusted changes. Never infer a paired
difference by matching individual values.

| Group | n | Mean glucose pre → post (mg/dL) | UGE pre → post (g) | Adjusted change (g) | Base | Capacity |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Preserved | 8 | 146 → 125 | 2.79 → 78.0 | 74.97 (64.98–84.96) | 82.75 | 99.73 |
| Mild | 6 | 145 → 129 | 4.77 → 66.5 | 62.58 (50.71–74.45) | 60.95 | 74.82 |
| Moderate | 8 | 134 → 126 | 1.59 → 58.7 | 57.89 (47.86–67.92) | 38.29 | 45.78 |
| Severe | 7 | 128 → 127 | 0.95 → 21.7 | 23.73 (12.92–34.53) | 17.87 | 21.28 |

In the [earlier renal model](EXPOSURE_RENAL.md), indexed filtration of
109.1, 75.3, 46.8 and 20.8 drives the cube-root clearance adjustment.
Keep that drug covariate fixed while varying the assumed *absolute*
filtration of glucose. At BSA 1.73 m² the numerical values are the
same. Base and capacity change MAE are 8.71 and 12.89 g. At 85% of the
assumed flow they are 12.32 and 8.86. At 115% they are 11.18 and 17.30.
Holding post-event glucose at the pre-event mean instead gives 12.63
and 23.80 g. Post-event glucose is a measured outcome, so using it
is conditional. A mean glucose input omits fluctuations and their
covariance with drug concentration. Accurate drug clearance alone does
not establish accurate glucose handling.

## Reproduction

From repository root, run

```sh
python -m tools.evidence.exposure_clamp --out /tmp/clamp.json
python -m pytest -q tests/test_exposure_clamp.py
```

The sibling CSV contains the compared fasting and stage estimates.
The optional `--verify-sources FOLDER` checks the five original file
versions against SHA-256 digests and parses registry units, summaries,
counts and intervals. The exact filenames are in the input module.
Use [PMC's XML](https://pmc-oa-opendata.s3.amazonaws.com/PMC12368380.1/PMC12368380.1.xml)
and [Figure 1](https://pmc-oa-opendata.s3.amazonaws.com/PMC12368380.1/dc250737f1.jpg),
the PMDA document and each registry's `/api/v2/studies/NCT…` response
as JSON. A changed file requires a new review. Only the extracted group
facts, provenance, methods and calculations are included here.

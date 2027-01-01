# Individual forecasts in SAFE-PAK

[Research draft in English and Korean](../../docs/research/trial-followup.html) ·
[Before scoring, 1df63ef3](https://github.com/yj-yu/human-worldmodel/commit/1df63ef3b82104851fccff998afce0a102556023) ·
[Plan and attribution](EXPOSURE_COHORT_SAFEPAK_PLAN.md) ·
[Predictions](cohort_safepak_lock.json) · [Full results](cohort_safepak_score.json)

**Varying the effect for each participant did not clearly improve
week 24 HbA1c forecasts.** Holding baseline HbA1c fixed for each person,
the mean absolute error (MAE) was 1.017 percentage points (pp) using
a personalized increment and 1.029 pp using one common increment.
The paired change was −0.0123 pp (95% bootstrap interval −0.0536 to
+0.0281). The interval includes zero. The comparison used the 72
participants with supported inputs and recorded week 24 measurements
in the active arm of one open-label trial in Pakistan.

## What is observed?

[SAFE-PAK](https://doi.org/10.1186/s12902-022-01213-1) randomized
244 adults with type 2 diabetes to empagliflozin plus usual care
(A) or usual care (B). Other treatment could change in either arm.
We reused [Aamir's public workbook](https://doi.org/10.17632/9g3bvkyjzw.1)
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
We knew study summaries. We committed the analysis plan, baseline
code and aggregate forecasts before examining individual outcomes.
This retrospective evaluation has no prospective validation.

| Participants | A | B |
|---|---:|---:|
| Enrolled | 129 | 115 |
| Week 24 measurement before input screen | 84 | 87 |
| Supported baseline | 112 | 102 |
| Supported with week 12 measurement | 72 | 79 |
| Supported with week 24 measurement | 72 | 77 |
| Both visits and supported | 72 | 77 |

The 171 observed before screening agree with Table 3 denominators.
Mean HbA1c changes of −0.906 and −0.791 pp agree with the publication
after rounding. After screening, 35.7% of eligible A and 24.5% of B
lacked week 24 HbA1c. Using every possible value of the missing outcomes,
the all-112 primary MAE difference lies between **−0.0589 and +0.0431 pp**.
The bound follows from the triangle inequality. It is separate from the
sampling interval. Attrition could change the estimated arm contrasts.

## Forecasts and observed outcomes

The fixed model uses age, recorded sex, body mass index, eGFR, fasting
glucose, years since diagnosis, smoking and two background drug flags.
Both approaches start with individual baseline HbA1c. The comparison
changes only the assigned increment. It uses the mean of simulations
for the two reported amounts because individual doses are unknown.
The reference increment averages those predictions over 214 people,
including usual care, before viewing outcomes. Usual care is modeled
as no change. The study included no untreated group.

| Visit | Measurement | A change | B change | Difference [approx. 95% interval] | Model |
|---|---|---:|---:|---:|---:|
| 12 | HbA1c pp | −0.932 | −0.772 | −0.160 [−0.566, +0.246] | −0.596 |
| 24 | HbA1c pp | −0.872 | −0.812 | −0.061 [−0.477, +0.356] | −0.610 |
| 12 | Fasting mg/dL | −5.96 | +4.42 | −10.38 [−25.97, +5.22] | −23.60 |
| 24 | Fasting mg/dL | −5.94 | −0.92 | −5.02 [−20.73, +10.69] | −23.60 |

The predicted increment is much more negative than the observed
difference. At the same time the model forecasts too little absolute
HbA1c reduction in A and much too little in B. These can coexist when
usual care has a substantial change. Background management, differential
completion and enrollment at elevated HbA1c could all contribute.

| A, week 24 | Baseline alone | Common | Individual | 10 only | 25 only | Direct fasting | No background |
|---|---:|---:|---:|---:|---:|---:|---:|
| HbA1c MAE pp | 1.272 | 1.029 | 1.017 | 1.022 | 1.012 | 1.026 | 1.000 |
| Fasting MAE mg/dL | 37.33 | 39.93 | 36.47 | 36.22 | 36.78 | 33.10 | 36.54 |

With the preselected Gaussian SD of 0.60 pp the common and individual
forecasts yielded 28.91% and 28.58% below 7%, versus 36.11% observed.
Their Brier losses were 0.3122 and 0.3121. In B the baseline forecast
gave 11.89% versus 32.47% observed. No sensitivity replaces the default.

## Can we rank groups by benefit?

Compute A minus B changes in each group, then subtract the two
contrasts. Negative means a larger relative reduction in the first
group. The model column covers all eligible participants. Observed
estimates use complete week 24 values. The approximate 95% intervals
use four independent change variances, with no multiplicity adjustment.

| First group vs complement | Model pp | Observed pp | Interval pp |
|---|---:|---:|---:|
| Larger simulated reduction | −0.334 | +0.220 | [−0.625, +1.065] |
| Female | +0.103 | +0.161 | [−0.688, +1.010] |
| Age ≥55 years | +0.139 | +0.550 | [−0.261, +1.361] |
| Baseline HbA1c ≥8% | −0.106 | −0.296 | [−1.002, +0.410] |
| Fasting glucose ≥140 mg/dL | −0.278 | −0.317 | [−1.154, +0.519] |
| BMI ≥30 | +0.053 | −0.825 | [−1.703, +0.054] |
| eGFR <90 | +0.114 | −0.731 | [−1.564, +0.102] |

Observed contrasts were +0.024 in the half predicted to respond more
strongly and −0.196 in the other half. **All seven intervals include
zero.** Opposite signs are a warning against ranking people. They
cannot establish a reversed mechanism. These groups overlap. No estimate
of an origin-specific treatment effect is available. Only one potential
outcome per participant was observed.

Residualized squared loss at the planned 1:1 randomization probability
was 1.149, 1.217 and 1.224 pp² for zero, common and individual increments.
This secondary score favoured zero. Differential attrition can compromise
the comparison. It cannot establish no treatment effect.

## Learning and follow-up

We fitted [ridge models](cohort_safepak_learn.py) with a fixed penalty
of 12. Every trained forecast excludes that person's outcome. This is
internal validation. The reported score for a model using week 12
requires a measurement made much later than the baseline forecasts.

| Information for 24-week HbA1c | A MAE pp | B MAE pp |
|---|---:|---:|
| Mean of other participants in arm | 0.857 | 0.868 |
| Baseline HbA1c and assignment | 0.857 | 0.850 |
| All 11 features and assignment | 0.831 | 0.859 |
| All features, assignment and fixed simulated offset | 0.816 | 0.880 |
| All features, assignment and week 12 HbA1c | 0.468 | 0.445 |
| Carry week 12 forward | 0.418 | 0.357 |
| Week 12 with simulated remaining change | 0.421 | 0.357 |

The simple week 12 observation provides most of the apparent advantage.
For A, adding the remaining modeled change gave a paired MAE difference
of +0.0029 pp [−0.0010, +0.0066]. For fasting glucose, using the week
12 value gave MAE 19.21 and 21.23 mg/dL in A and B.

### Repeated measurements, investigated after scoring

Of 171 people before the input screen, 39 had identical values on all
18 numerical fields across visits 3 and 4, including a blood count and
lipid panel. There were 33 among the 149 eligible pairs. The workbook
does not establish whether these were separate measurements. We left
the primary analysis intact and repeated comparisons with three exclusions.

| Exclusion | A / B left | A baseline model MAE | A week 12 alone | B week 12 alone | A minus B change |
|---|---:|---:|---:|---:|---:|
| None | 72 / 77 | 1.017 | 0.418 | 0.357 | −0.061 |
| All 18 equal | 59 / 57 | 1.023 | 0.510 | 0.482 | +0.180 |
| Both glucose fields and ≥13 others equal | 55 / 54 | 1.050 | 0.547 | 0.509 | +0.124 |
| HbA1c and fasting glucose equal | 55 / 53 | 1.050 | 0.547 | 0.519 | +0.140 |

Everything in the four rightmost columns uses pp of HbA1c.
The difference between arms changes sign across these checks.
Excluding rows based on observed outcomes also selects participants
and can itself cause bias. Do not interpret those exclusions as a
correction. The next study should verify independently collected
samples, visit dates, actual exposure and concurrent treatment.

### A denominator check after scoring

We mapped the paper's four percentages below 7% to the arm and visit
fields in the workbook. Their order in the published prose is ambiguous.
Each denominator is the count with a measured HbA1c in that arm and visit.

| Week | Before A | Before B | In range A | In range B |
|---|---:|---:|---:|---:|
| 12 | 35 / 84 (41.7%) | 25 / 89 (28.1%) | 29 / 72 (40.3%) | 24 / 79 (30.4%) |
| 24 | 30 / 84 (35.7%) | 27 / 87 (31.0%) | 26 / 72 (36.1%) | 25 / 77 (32.5%) |

The first two columns of rates reproduce the four published numbers
to one decimal place. Only the screened cohorts enter the model check.
The [reconciliation](cohort_safepak_rates.py) uses a strict cutoff
and neither rounds measurements nor replaces missing values.

## Try a synthetic participant

[Open the trial replay](https://yj-yu.github.io/human-worldmodel/?lang=en#world/trial/followup)
in the public studio. Start with synthetic profile S0002. Change the
assumed week 12 HbA1c from 7.10% to 8.34%. The 24-week visit regression
moves from 7.06% to 8.05%. Switch to the 116-person sensitivity analysis
and the latter prediction becomes 7.90%. Neither the simulated baseline
trajectory nor any earlier visit uses the assumed measurement. The
10 and 25 mg selections affect the plasma illustration only. SAFE-PAK
provides no reference plasma concentrations here. The display does not
infer individual doses. The 3D subject is synthetic.

The [Python replay](../../src/human_worldmodel/trials/followup.py) and
local browser use [refits](cohort_safepak_fit.py) on all 149 supported
pairs or on the 116 remaining after the 18-field exclusion. Each button
changes both the coefficients and the internal evaluation sample. MAEs
come from the original forecasts or the corresponding leave-one-out
evaluation. Refitting a model on all available pairs for display does
not give an independent performance estimate.

The regression uses age, sex, BMI, eGFR, fasting glucose, HbA1c,
duration, biguanide, sulfonylurea, DPP-4 inhibitor and insulin history
and randomized arm. The last model adds the week 12 HbA1c. Smoking
affects the pharmacological simulation only. No race or ethnicity
coefficient is fitted. The study cannot identify such effects.
Approximate marginal display limits prevent some extrapolation. The
browser also checks the centered ridge leverage against the training
95th percentile for each model with and without the visit. The flag
indicates an unusual combination of inputs. It gives no probability
of harm or benefit and no guarantee of individual accuracy.

## Replay

Follow the [source and environment instructions](EXPOSURE_COHORT_SAFEPAK_PLAN.md#reproduce-the-baseline).
With the pinned file outside the checkout, run

```sh
python -m tools.evidence.cohort_safepak "$SOURCE"
python -m tools.evidence.cohort_safepak_score "$SOURCE"
python -m tools.evidence.cohort_safepak_rates "$SOURCE"
python -m tools.evidence.cohort_safepak_fit "$SOURCE"
python -m tools.evidence.cohort_browser
python -m pytest -q tests/test_cohort_safepak*.py tests/test_trial_followup.py tests/test_cohort_paper.py
```

With no source workbook, verify all seven tables and both languages, or
export a long-format CSV of model errors. Each of the 116 rows summarizes
an arm, endpoint, visit and method under one exclusion rule. Many share
the same underlying participants and outcomes. Bias is forecast minus
observation. Use pp for HbA1c and mg/dL for fasting glucose. The method
`equal` uses equal weights on the two amounts for an individualized
increment. `common` gives everyone the same increment in the active arm.
`original` refers to the study forecast in a restricted sensitivity set.

```sh
python -m tools.evidence.cohort_followup_tables
python -m tools.evidence.cohort_followup_paper --check
python -m tools.evidence.cohort_followup_tables --csv > aggregate-errors.csv
```

The [reader](cohort_safepak_visits.py) checks Excel cell types since
missing fields can be stored as error cells with numerical code zero.
The [scorer](cohort_safepak_score.py) rechecks the prediction lock and
the full aggregate output. Tests exercise deletion refits, missing
outcomes, cell suppression, timing and scoring on synthetic examples.
No personal forecasts, clinical decisions or treatment guidance.

# Does a different simulated effect for each person improve a clinical forecast?

[SAFE-PAK article](https://doi.org/10.1186/s12902-022-01213-1) ·
[Aamir, Mendeley Data v1](https://doi.org/10.17632/9g3bvkyjzw.1) ·
[Baseline reader and predictions](cohort_safepak.py) ·
[Frozen aggregates](cohort_safepak_lock.json)

**Retrospective specification before scoring individual outcomes.**
The question is whether individual baseline measurements add predictive
information in one randomized trial. Predicting what is observed in one
arm and estimating how the effect of assignment varies across people
are different problems. Each participant contributes only one observed
outcome at each visit. No individual's causal treatment effect can be
measured here. No clinical or dosing use.

## Information boundary

We found the workbook through DataCite and the article's data availability
statement. The study, its results and other literature are publicly known.
We saw the study summary, methods, baseline table, workbook headings and
baseline distributions. We know both groups improved and that medication
changes were allowed. This is not prospective registration or independent
blinding. Before inspecting visit 3 or 4 participant values or missingness
we freeze this plan, the baseline program and the forecast summaries.
The spreadsheet library can parse a whole sheet. The reader selects
specific columns, never follow-up values. It verifies the workbook digest.
No source respondents, individual model outputs, free text, row keys or
medical files are included in git or the public demo.

## Cohort

[Aamir et al. 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9703399/)
report an open-label 24-week randomized study in Pakistan. Group A was
assigned empagliflozin plus usual care, group B usual care. Other drugs
could be titrated or added in both arms. Follow-up occurred during
Ramadan and the COVID-19 disruption. Glycaemia was secondary to safety.
We do not use safety endpoints. Visits 1, 3 and 4 denote baseline,
12 and 24 weeks. We do not equate the country with an ancestry category
or enter origin, religion or nationality in response equations.

| Baseline | A | B |
|---|---:|---:|
| Enrolled | 129 | 115 |
| Recorded female | 69 | 50 |
| Mean age in years | 50.05 | 50.10 |
| Mean HbA1c % | 8.30 | 8.25 |
| Mean fasting blood glucose mg/dL | 149.83 | 148.37 |
| Mean eGFR mL/min/1.73 m² | 100.88 | 101.05 |
| Within model support | 112 | 102 |

All 244 have these baseline fields. Group A has 110 biguanide flags
in the file versus 111 in Table 1. Keep the file. The mean durations in
the file are 4.05 and 3.72 years. Keep those values as given. Use the
existing bounds in [response.py](../../src/human_worldmodel/trials/response.py),
including integer age and diagnosis from age 20. Exclude 21 eGFR above
135, 2 fasting values below 75, 6 above 260 and 1 incompatible duration.
There is no overlap. Never clip to retain a row. Height is not used.

## Forecast made with baseline information alone

Run each of the 214 profiles under both historical protocols with
`variable=False` and `measured=False`. The latter still uses fasting
glucose as a covariate in the published baseline function. Assume no
change from usual care, and average the **increments** for daily 10 and
25 mg with equal weights because the individual regimen cannot be
reconstructed from baseline. This is a scenario assumption. Map a
biguanide flag to metformin, together with sulphonylurea to metformin
plus sulphonylurea. No biguanide maps to no modeled background, including
26 enrolled people with sulphonylurea alone relative to that pair.
Other classes, dose changes, adherence and fasting behaviour are outside
the model. Use the recorded smoking category. Sensitivities use each
amount alone, the direct fasting value, or no background in either arm.
Do not select between variants after scoring.

Mean simulated increments for all supported participants are −0.5960
and −0.6099 percentage points (pp) of HbA1c at weeks 12 and 24, and
−23.60 mg/dL fasting glucose at both. Split at the median week 24
HbA1c increment for the full supported sample. The halves have means
−0.7770 and −0.4429 pp. The predicted gradient is −0.3341 pp.
This cutoff is computed without observed follow-up.

## Primary comparison

Use active participants with numeric week 24 HbA1c. Accept finite
numbers and unambiguous decimal strings. Count missing or implausible
values outside 3–20% (20–700 mg/dL for glucose) separately. Report arm
denominators and compare with the workbook completion flag without
requiring completion of unrelated fields. No last observation carried
forward for missing targets.

For each active participant take baseline plus their modeled increment
and, separately, the same baseline plus the fixed mean increment over
all 214 supported people. Compare absolute errors against the recorded
week 24 value in pp. Report the mean of the paired difference
**individual minus common**, with a two-sided 95% percentile interval
from 10,000 resamples of observed participants with replacement
(NumPy PCG64 seed 124524). Hold the forecast and baseline pool fixed.
A negative difference favours varying the increment. Report whether
the upper bound is below zero. No automatic change to the simulator.

For all 112 supported active participants bound that difference under
missing outcomes. By the reverse triangle inequality each missing value
contributes between minus and plus the distance between the two
forecasts. This bound requires no missing-at-random assumption. The
bootstrap interval describes sampling among observed participants. It
does not account for clustering by site, treatment changes or selective
completion.

## Declared secondary analyses

1. Report mean signed prediction error, MAE and RMSE at both visits
   for both analytes. Include persistence at baseline, the common and
   individual models, sensitivities and usual care. Estimate the
   difference in observed changes (A minus B) at each visit. Describe
   how it varies across the two predicted halves at week 24. Also
   contrast female versus male, age ≥55 versus younger, HbA1c ≥8%,
   fasting glucose ≥140 mg/dL, BMI ≥30 and eGFR <90 versus complements.
   Use the frozen gradients, no new matching. Show an interaction
   only if all four observed cells have ≥20 people. Use independent
   sample variances of change divided by cell sizes for an approximate
   95% interval on the difference of differences. The overlapping
   splits do not constitute independent trials.
2. Score observed HbA1c <7% at 24 weeks with Brier loss. Compare
   no increment, the common and individual predictions with the same
   Gaussian residual SD 0.60 pp. Keep underlying continuous predictions
   unrounded. No estimation of individual probabilities of benefit.
3. To ask if the shape of the predicted contrast helps across arms,
   report residualized squared loss in pp² at week 24. Let `A` be
   assignment (0 or 1), `Y` the measured HbA1c, `m` a leave-one-out
   treatment-blind ridge prediction of `Y`, and `t` the simulated
   increment. Compare mean `(Y − m − (A − 0.5)t)²` for zero, common
   and individual `t`. This uses the planned 1:1 probability.
   Differential follow-up can invalidate the randomized comparison.
   This score is motivated by the
   [R-learner objective](https://doi.org/10.1093/biomet/asaa076).
4. Among people observed twice, compare the original week 24 forecast
   with a week 12 update. Add the remaining simulated change to the
   week 12 value for active participants. Compare with the week 12
   observation alone on exactly the same rows. Show arm-specific
   results. A later visit has more information by construction.
5. For week 24 HbA1c compare statistical learning against the fixed
   model. Use pooled leave-one-participant-out ridge regression with
   unpenalized intercept, no hyperparameter selection and penalty 12
   times the sum of squared slopes added to the sum of squared
   residuals. Features are baseline HbA1c, age / 10, BMI / 5, eGFR / 25,
   fasting glucose / 40, diabetes duration / 5, and indicators of
   recorded female sex, biguanide, sulphonylurea, DPP4 inhibitor and
   insulin. For the residualized loss above use these features alone.
   For clinical forecasts compare a simple HbA1c plus assignment fit,
   the full features plus assignment, and the full fit with the
   simulated increment times assignment included as a fixed offset.
   Also compare with a pooled arm-mean predictor trained on other
   participants in that arm. On the paired subset, include week 12
   HbA1c as an additional feature for one full ridge model. Train only
   on the other eligible participants for each held-out prediction.
   Report active and usual care errors separately. This measures
   internal validation in one study. A new trial remains essential.

All secondary comparisons are exploratory. Report errors even if
taking another measurement is more informative than any simulator.
The week 24 primary comparison is the only one with a prespecified
success criterion. Any later model development must be distinguished
from these evaluations.

## Reproduce the baseline

Use the project's forecast extra and `xlrd==2.0.2` in an isolated
research environment. Obtain the public workbook or the v1 archive
from [Mendeley Data](https://data.mendeley.com/datasets/9g3bvkyjzw/1).
Keep it in a private directory outside the repository. With `SOURCE`
pointing at that file, run

```sh
python -m tools.evidence.cohort_safepak "$SOURCE"
python -m pytest -q tests/test_cohort_safepak.py
```

The workbook SHA-256 is
`d09aae18e568bddaba00b2aa3e76fe3edb8c3afb3256a0bf2d440a8985cb51da`.
Data credit to Aziz Ul Hasan Aamir, *Safety and efficacy of Empagliflozin
in Pakistani Muslim Patients with Type 2 Diabetes (SAFE-PAK)*, v1
(2022), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The published summary here selects, filters and aggregates fields
and adds model-derived values. It is not the source workbook.

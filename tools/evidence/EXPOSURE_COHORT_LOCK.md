# Baseline-matched forecasts before the trial outcome reader

[Analysis plan](EXPOSURE_COHORT_PLAN.md) ·
[Generator frozen at 233c38d3](EXPOSURE_COHORT_FIT.md) ·
[Baseline reader](cohort_baselines.py) · [Computation](cohort_forecast.py) ·
[All numerical forecasts and comparison methods](cohort_forecast.json)

SHA-256 `a26a0989de8baa780a7bc2f829cb3ce2010cfe14736133f1d198c07a35fc86f9`.
The registry files are public and include results. At this point we have
read their protocol, baseline fields and outcome metadata, without
extracting their primary HbA1c result numbers for this experiment.
Prior reading about the drug and overlapping publications limits
independence. No clinical use.

## Frozen estimates

Predicted difference in HbA1c change versus the background-only
condition, in **percentage points**. Both simulated conditions use
the same covariates and latent effects. Each row uses the planned
week. Effective sample size describes synthetic weights.

| Registry | Week | 10 mg | 25 mg | Synthetic effective n |
|---|---:|---:|---:|---:|
| NCT01193218 | 12 | −0.6660 | −0.7599 | 47,613 |
| NCT01306214 | 18 | −0.6919 | −0.7874 | 35,029 |
| NCT01370005 | 12 | −0.6198 | −0.7049 | 57,823 |
| NCT01649297 | 16 | −0.6304 | −0.7186 | 54,787 |
| NCT01734785 | 24 | −0.7354 | −0.8389 | 28,986 |
| NCT02453555 | 24 | −0.7314 | — | 33,430 |
| NCT02589639 | 16 | −0.7276 | −0.8268 | 27,559 |
| NCT03351478 | 26 | — | −0.7822 | 59,831 |
| NCT04233801 | 24 | −0.7109 | −0.8068 | 35,302 |
| NCT04531462 | 52 | −0.5714 | — | 9,433 |

The stepped experiment NCT02182830 predicts −0.8332 after 24 weeks,
including the initial four weeks at the lower amount. A US survey
sampling sensitivity restricted to non-Hispanic Black adults predicts
−0.8014. This coding differs from actual trial recruitment. Neither
number can estimate a between-race effect.

We reused the same 100,000 synthetic draws (seed 124501) across
protocols and solved for exponential weights on eligible rows. Mean
age and recorded female share are matched. HbA1c, eGFR and duration
are added only when reported in the baseline table. The numerical
residuals are below 0.00000001. The largest change when repeating with
seed 124502 is 0.00755 points. We did not infer unreported FPG values
from the registered outcomes. Fasting glucose in the matched samples
ranges from 164 to 184 mg/dL on average. Uncertainty in that distribution,
particularly for older ages and outside the US, is a material limitation.

## Time, exposure and paired response

[Equations in code](../../src/human_worldmodel/trials/response.py) ·
[Source and independent solver checks](cohort_verify.py) ·
[Baron et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC5014782/)

* The analytic solution uses absorption beginning at 0.5 h and two
  disposition modes. Periodic sums use exp(−k t) / (1 − exp(−24 k)).
  Between administration and the lag boundary the new event is pending
  and only earlier events contribute to plasma. The previous mass
  persists at a period boundary. Apparent volumes and clearance
  include unknown bioavailability. The displayed amounts are in
  oral-event equivalents. Neither compartment resolves individual
  organs.
* AUC per interval at periodicity is 1000 × mg / (CL/F) in ng·h/mL.
  Divide by 0.45091 to obtain nM·h. With glucose in mM, the modeled
  fasting baseline starts at 14.2 × exp(−0.497 × 8 / observed FPG),
  followed by the S3 covariate terms. An alternate run uses observed
  FPG directly. The oral amount scenarios are fixed historical study
  arms. Use stimulation S = Gmax × AUC / (703 + AUC) as the interval
  driver throughout each phase. Within-day concentration is a separate
  output. This cannot predict an acute hypoglycemia event.
* Let F and H be differences from a common no-additional-exposure arm,
  initially zero. For each phase integrate
  dF/dt = −0.0407 × ((1 + S) F + S × baseline) and
  dH/dt = kh × (0.466 F − H). A step retains both states. Adding H to
  baseline HbA1c assumes a flat comparison trajectory. Extreme random
  effects can produce implausible endpoints. For transparency the file
  records the share below 4% (at most 0.018%, a software flag only).
  We keep all simulated changes in the means. This tail is unsuitable
  for individual risk estimation.
* We use S1's printed equation with BMI centered at 25 and S4's
  10⁻³/h scale. The duration bins in S2 are interpreted as 1, 2, 3.
  The original study's group coefficients are omitted. The fitted
  random-effects covariance is used where given and all other random
  effects are independent. No sampling of measurement noise or missed
  doses. No survival, adverse event or dropout model.

The reference plasma exposure increases by 18.54%, 49.32% and
88.09% at eGFR 60, 30 and 15 versus 100. The paper reports 18.5%,
49.2% and 88.1%. The last level is an isolated equation check outside
generator support. At 24 weeks and 25 mg the three Figure 3 median
changes are −0.71, −0.59 and −0.89 for reference, eGFR 60 and FPG
9 mM. Deterministic results are −0.722, −0.617 and −0.826. Using
observed glucose directly gives −0.598, −0.486 and −0.798.
These replays use the development article and cannot count as
independent tests.

## Earlier fit against the later survey

[Validation scores](cohort_validation.json) ·
[Validation code](cohort_validation.py)

In the later NHANES subset, 383 adults meet the criteria and 201
also qualify for fasting glucose. Effective sizes are 252.7 and
122.4. We generated 128 draws for each set of matching demographics.
Correlations use all 21 pairs of age and six measurements, with the
fasting subpopulation used for pairs involving FPG.

| Mean absolute discrepancy | Joint | Pooled | Independent |
|---|---:|---:|---:|
| Correlation | 0.056 | 0.058 | 0.146 |
| Subgroup means in training SD | 0.074 | 0.105 | 0.172 |
| By age | 0.068 | 0.065 | 0.143 |
| By sex | 0.071 | 0.074 | 0.232 |
| By survey group | 0.079 | 0.145 | 0.156 |

Pooled sampling has a slight advantage by age. HbA1c and FPG have
correlation 0.628 observed and 0.478 generated. The observed FPG
90th percentile is 227 mg/dL, compared with 218 generated. These
are transport errors in the generator. The joint model’s central
80% bands contain about 77–80% of observed values across traits,
with average widths of 2.67 points for HbA1c and 100 mg/dL for FPG.
Agreement at the population level leaves wide individual uncertainty.

Published cells require at least 30 records. The youngest band and
the non-Hispanic Asian group do not meet this minimum. Only two
survey groups have a reportable fasting comparison. Effective sizes
below 30 include the main other/multiracial cell and the fasting
Hispanic cell. No ranking of demographic groups is supported.

## Replay

```sh
python -m tools.evidence.cohort_validation
python -m tools.evidence.cohort_verify
python -m tools.evidence.cohort_forecast
python -m pytest -q tests/test_trial_{generator,response}.py tests/test_cohort_forecast.py
```

For a replay from sources, use `python -m tools.evidence.cohort_sources`
with `validation`, `model` or `trials`, an external folder and
`--download`. Point the corresponding command above to that folder with
`--sources`. The independent equation checks require SciPy. Source-level
survey analysis also requires pandas.

# Fitted synthetic adult generator

[Plan feea37ab](EXPOSURE_COHORT_PLAN.md) ·
[Training](cohort_fit.py) · [Parameters](../../src/human_worldmodel/trials/cohort.json) ·
[Sampler](../../src/human_worldmodel/trials/generator.py) ·
[Later-survey scoring rules](cohort_validation.py)

Frozen generator SHA-256
`c01e7297722b7dd02654b7156c5b0fe0e1134f9ba7ad804d45f195ed7ed43cdb`.
The later diabetes subset was held back during this fit.
This is for research on simulated populations only.

## Run it

Install `pip install -e ".[forecast]"`. With NumPy installed the
deployed model has no survey, Internet or local health store dependency.

```python
from human_worldmodel.trials.generator import generate

base = generate(n=1000, seed=1245)
balanced = generate(n=1000, seed=1245, low=45, high=74,
                    female_share=.5, mix=[1, 1, 1, 1, 1])
print(balanced["egfr"].mean(), balanced["fpg"].mean())
```

The five sampling weights use this order.

| Code | Survey race and Hispanic origin | Training n |
|---|---|---:|
| hispanic | Both Hispanic origin categories, RIDRETH3 1 and 2 | 443 |
| white | Non-Hispanic White, 3 | 449 |
| black | Non-Hispanic Black, 4 | 407 |
| asian | Non-Hispanic Asian, 6 | 186 |
| other | Other including multiracial, 7 | 62 |

These US survey descriptors do not identify national or genetic groups.
RIAGENDR records two categories. It does not capture all sex and gender
variation. Use `mix="asian"` for a single survey category or leave
`mix` unset for the observed weighted mix conditional on age bounds.
Requested proportions are probabilities. With both margins specified,
sample recorded sex independently of group. Otherwise preserve the
remaining conditional survey composition. Within each stratum, smooth
integer-age frequencies with a Gaussian kernel of width three years.
Pool sparse cells using 10 effective observations from the same recorded
sex for the age curves, and eight from independent margins for the joint
sex and group frequencies. Out-of-support designs can contain plausible
looking but poorly grounded combinations, especially young ages and
small groups. These counts do not measure precision within age strata.

## Inputs and laboratory changes

[Hashes](cohort_sources.json) · [Reader](cohort_survey.py) ·
[NHANES weighting](https://wwwn.cdc.gov/nchs/nhanes/tutorials/weighting.aspx)
· [Demographics](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/P_DEMO.htm)
· [Diabetes interview](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2021/DataFiles/DIQ_L.htm)

The earlier waves yield **1,547** eligible observations (272, 298, 362,
615). Of these **707** qualify for the separately weighted fasting
regression (129, 124, 162, 292). The Kish effective sizes from weights
alone are 653.8 and 297.5. Survey clustering and nonresponse need further
analysis for population inference. The fitted distribution is conditional
on complete fields, eligibility and the relevant positive weights. Adults
80 and older are top coded and excluded.

* [GLU_I](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2015/DataFiles/GLU_I.htm)
  gives the forward bridge 1.023 × glucose − 0.5108 mg/dL. We apply
  this to 2011–14 before screening. Treating the earlier assays as
  compatible for this transfer is an assumption. Changes within the
  2015–16 release were already handled by NCHS.
* [P_BIOPRO](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/P_BIOPRO.htm)
  gives the creatinine bridge 0.9515 × creatinine + 0.06608 mg/dL.
  Apply it in 2011–16 before the CKD-EPI 2021 calculation.
  [BIOPRO_L](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2021/DataFiles/BIOPRO_L.htm)
  recommends no further creatinine adjustment. eGFR in the clinical
  model is approximated with this estimate, despite differences in
  trial equations.
* Combine WTMEC2YR or WTMECPRP and separately WTSAF2YR or WTSAFPRP
  with period factors 2/9.2 or 3.2/9.2. In the later release use WTPH2YR
  for [blood analytes](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2021/DataFiles/GHB_L.htm)
  and WTSAF2YR for [fasting glucose](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2021/DataFiles/GLU_L.htm).

## How it generates a new adult

1. Map each measured variable to a standardized normal score using its
   weighted midrank, keeping ties together. For time since diagnosis,
   use the fraction of years since age 20. Store an inverse map from
   25 equal-probability bin means with protocol bounds at ±3.7 normal
   units. Convert time back to whole years, and derive weight from BMI
   and height.
2. Fit the first five scores to age centered at 60 in units of 15 years,
   squared centered age, recorded sex and five category indicators.
   Use weighted ridge penalties 1, 2, 1 and 18 respectively in effective
   observation units with an unpenalized intercept. Retain the lower
   Cholesky factor of the residual covariance.
3. Estimate the fasting score in a separate regression with the preceding
   predictors and those five scores (penalty 3). Substitute the first
   model into this conditional equation. One matrix multiplication and
   six independent Gaussian draws can now generate a correlated vector.
   The pooled comparison omits category indicators from both regressions.
   The independent comparison uses the inverse maps alone, retaining the
   age limit on duration.
4. Draw fresh innovations from seed and row number. No sampled survey
   row, contact details, subject identifier or nearest-neighbor matching.
   The released statistics are aggregate. This is not a differential
   privacy guarantee.

## Reproduce

We used NumPy, pandas and SciPy for fitting. Keep public source files
outside the repository. The download flag accepts only the URLs and
digests specified in [the reader](cohort_sources.py). If a source changes,
check the revision before making any new comparison.

```sh
python -m tools.evidence.cohort_sources fit /tmp/hwm-nhanes --download
python -m tools.evidence.cohort_fit /tmp/hwm-nhanes
python -m pytest -q tests/test_trial_generator.py
```

The separate validation reader compares correlations using the appropriate
weights for each pair. It averages the standardized errors of available
group-by-variable means with one vote per cell. A companion check
examines model interval coverage and width at matched demographics.
These intervals omit survey design and parameter uncertainty.

# Does a different forecast per person improve week-12 predictions?

[Baseline reader](cohort_addenda_source.py) · [Training](cohort_addenda_fit.py) ·
[Oral kinetics and turnover](../../src/human_worldmodel/trials/dapagliflozin.py) ·
[Predictions](cohort_addenda.py) · [Loss functions](cohort_addenda_metrics.py) ·
[Aggregate lock](cohort_addenda_lock.json)

## Question and separation

The [previous transport experiment](EXPOSURE_COHORT_TRANSFER.md) compared
target rates in whole studies. An arm mean can be accurate while nearly
all the individuals are predicted badly. Here each included participant
has a forecast made before reading their final labs. The first test is
**paired absolute error in week-12 HbA1c in the dapagliflozin arm**.
Does using weight and starting HbA1c improve on giving everyone the
same mean change while keeping each person's actual starting value?

This is a retrospective external test using a public file.
The investigators of the original trial did not pre-register this analysis.
We inspected release metadata, column headings, selected baseline data,
the protocol, methods and reported baseline tables. No selected post-treatment
values entered the forecast or its checks. The lock and this plan go on
`main` before opening the Brazilian follow-up columns. The trial has
published results and the file is public, so this is a check of the analysis
sequence, with no claim of prospective or independent blinding.

- Sheila Tatsumi Kimura-Medorima and Andrei Carvalho Sposito (2026).
  [Assessment of dapagliflozin effect on diabetic endothelial dysfunction
  of brachial artery – Brazilian Heart Study 2 (ADDENDA-BHS2)](https://doi.org/10.25824/REDU/7IB3LY),
  REDU v1, 13 August 2026. [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).
  The changes made here are a baseline selection, unit checks, and new aggregate
  calculations for noncommercial research. No participant rows, linked keys,
  individual forecasts or target-fitted weights are distributed. No endorsement
  by the source investigators is implied.
- [NCT02919345](https://clinicaltrials.gov/study/NCT02919345) and
  [Cintra et al.](https://doi.org/10.1186/s13098-019-0457-3) describe
  the 16-week run-in, vascular outcomes and the subsequent 12 weeks.
  The registered primary outcome concerns flow-mediated dilation.
  Both glucose outcomes here are separate research checks.
  The regimens on metformin were daily dapagliflozin 10 mg and
  glibenclamide 5 mg. We simulate only the specified historical protocol.
- The [earlier report](https://pmc.ncbi.nlm.nih.gov/articles/PMC8004411/)
  has 48 and 49 people in Table 1. The file matches the
  [2026 substudy](https://doi.org/10.1186/s12933-026-03142-y), Table 1.
  This is the released subset of 47 and 49. We cannot recover the missing
  participant or establish why the denominators differ.

## Baseline integrity and scope

`rdzgrou` 1 and `grupo` 1 both mark dapagliflozin. The other pair is
0 and 2. The male code 1 is consistent with 28/47 and 30/49, respectively.
Cross-check sex, age, BMI, HbA1c and fasting glucose against duplicate
columns. All 96 weights from `Peso_Pre_g` in grams agree with measured
height and BMI within 0.01 kg/m². Use no deltas, ratios, later body
weights, visit identifiers, or post-treatment features as predictors.

| Starting data | Dapagliflozin | Glibenclamide |
|---|---:|---:|
| Participants | 47 | 49 |
| Recorded female | 19 | 19 |
| Age ≥60 years | 22 | 24 |
| Median age | 59 | 59 |
| Median HbA1c % | 7.8 | 7.9 |
| Median fasting glucose mg/dL | 165 | 169 |
| Missing fasting glucose | 1 | 0 |
| Missing diabetes duration | 0 | 4 |
| Starting HbA1c 7–9% | 40 | 37 |
| Weight and HbA1c in Japanese ranges | 42 | 40 |
| Complete inputs inside the learning ranges | 40 | 32 |

Keep all available pairs. The difference between entry criteria and file
values could reflect timing or data quality. We will show results restricted
to the stated entry HbA1c band as well. No ethnicity or individual kidney
function is inferred from nationality, a reported median, age or sex.
The two recorded sex categories cannot represent all sex and gender variation.
These data cannot validate ancestry interactions or determine an individual's
counterfactual treatment response.

## Fixed population model

Reconstruct [Kobuchi et al. (2025)](https://doi.org/10.7150/ijms.111519)
using the [equations in the PDF](https://www.medsci.org/v22p2333.pdf)
and Tables 2–3. There were 415 **trough** concentrations and 508 HbA1c
values in 85 Japanese adults. Absorption and apparent volume were fixed.
The study's sustained 10 mg exposure was simulated. Peak timing is highly
model dependent. No concentration assay is being scored in Brazil.

- One oral compartment, first-order absorption 57.4/day, CL/F
  229.3 × (kg/77)^0.41 L/day, V/F 73.9 L. Sum the exact exponentials
  of all previous oral inputs. Convert central mg divided by apparent
  liters to ng/mL by multiplying by 1,000. Calculate cumulative area
  from eliminated oral equivalents and apparent clearance. Zero is
  immediately after the first oral event. Positive exact multiples of
  24 h precede the next event. Day 84 ends with the 84th trough.
- For H in percent and t in days, dH/dt = k(H₀ − H) − E(t), where
  k = ln(2)/16.1, E(t) = 0.034 × C(t)/(23.7 + C(t)) × (H₀ − 5)/3.
  Equation 2 and the stated drug-free stationary initial condition
  require kᵢₙ = k × H₀. We resolve the conflicting division in the prose
  by dimensional balance. Integrate the forcing against the exact decay
  kernel using 48 Gauss–Legendre nodes per day with a quadratic change
  of variable. A separate Runge–Kutta solver, grid doubling, no-input
  stationarity and mass balance are tested.
- **K** uses these typical parameters. **C** assigns the arm mean of
  K's changes to all 47 for comparison. A weight ablation uses mean
  weight in K and recenters the changes to C. The same change for
  everyone still gives different endpoint forecasts when their starts differ.
- For sensitivity, integrate independent lognormal clearance and
  turnover half-life effects by 17 × 17 Gauss–Hermite quadrature. Use
  log SD √log(1 + CV²) for CV 13.9% and 103.9%, and 0.139 and 1.039
  directly in a second interpretation. Add independent 0.24 pp
  Gaussian measurement noise at the endpoint for distribution scores.
  The 39.8% PK residual describes observations and does not enter the
  turnover equation. Large half-life variation can imply implausible tails.
  Treat these as assumptions to challenge. No individual probability or
  clinical interval is reported.

## Independent anchors and learning

For glibenclamide use the difference of the two means in
[Cosenso-Martin et al., Table 1](https://doi.org/10.2147/DMSO.S257096),
7.9 to 7.5% and 164 to 139 mg/dL (25 to 24 people). The study allowed
adjustment after three weeks. For fasting glucose on dapagliflozin use
−1.91 mmol/L × 18.0156 from [Zainordin et al., EDIFIED, Table 3](https://doi.org/10.1210/jendso/bvz017)
(36 participants on metformin and insulin, with higher initial glucose).
These are crude external 12-week **within-arm** anchors. Protocols differ.
Only the dapagliflozin HbA1c arm has a pharmacological model here.

Fit three prognostic gradients using [SAFE-PAK](https://doi.org/10.1186/s12902-022-01213-1),
Aziz Ul Hasan Aamir (2022), [Mendeley Data v1](https://doi.org/10.17632/9g3bvkyjzw.1),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Use the [frozen support rules](EXPOSURE_COHORT_SAFEPAK_PLAN.md)
and observed visit 3 values alone for follow-up, 151 people per endpoint
(72 and 79). Prior missingness and repeated-lab concerns are detailed
[in the analysis](EXPOSURE_COHORT_SAFEPAK.md). Fit change by ridge with
penalty 12 after subtracting each source arm's own mean from features
and targets. Discard both intercepts. No empagliflozin treatment effect
is carried to a different molecule.

| Added information | Predictors and units |
|---|---|
| B | Starting value of the outcome being scored |
| L | HbA1c per pp and fasting glucose per 40 mg/dL |
| P | L plus age per decade, BMI per 5 kg/m², duration per 5 years, recorded female indicator |

In the target, use the pretreatment arm mean for missing fasting glucose
or duration as predictors only. Bound each feature to its derivation
range. Apply the same fitted slopes to each arm. Center predicted changes
on each arm's external anchor over **all** baselines before looking for
complete pairs. Thus added features move people relative to their peers
without unlocking a new mean. B, L and P are cohort forecasts. They
depend on a reference population. Associations may include regression
to the mean and measurement error, especially for a change regressed on
its own baseline. Evaluation must include endpoint ranks too.

## Locked forecasts

| Week 12 | Dapagliflozin | Glibenclamide |
|---|---:|---:|
| C change in HbA1c, pp | −0.39966 | −0.40000 |
| K SD of HbA1c changes, pp | 0.11036 | — |
| B SD of changes, pp | 0.60087 | 0.66330 |
| L SD of changes, pp | 0.55299 | 0.57379 |
| P SD of changes, pp | 0.63525 | 0.61895 |
| Integrated mean change, pp | −0.45393 | — |
| Integrated fraction below 7%, % | 32.234 | — |
| C change in fasting glucose, mg/dL | −34.410 | −25.000 |

Modeled dapagliflozin mean plasma levels are 108.34 ng/mL at hour 2
and 6.03 ng/mL before the next input at week 12. Day 84 mean area
is 1,008.91 ng h/mL.

## Scoring order

1. Score `HbA1c_pos` and `Glicose_pos` as the week-12 measurements.
   Check reported differences against post minus pre and its negative,
   with a 0.01 tolerance as a consistency audit only. Retain original
   paired levels. Report missing, out-of-range and inconsistent values.
   Exclude missing or invalid pairs per outcome, using 3–20% and
   20–700 mg/dL as in the earlier study. No imputation of outcomes
   or missing starting values in scoring. Do not remove large errors.
2. Primary loss difference is MAE(K) − MAE(C) for HbA1c in the
   dapagliflozin group. Negative favors personalization. A 95% paired
   percentile interval entirely below zero supports improvement in this
   sample. Otherwise report uncertainty or harm. Use 20,000 participant
   bootstrap resamples with numpy PCG64 seed 19345, frozen forecasts,
   no refitting or recentering. Intervals condition on model, training
   data, anchors and release and omit uncertainty in all four.
3. All other comparisons are exploratory. Include carry-forward,
   integrated K, K without weight variation, B, L and P. Report MAE,
   RMSE, mean signed error (forecast minus measured), median absolute
   error, Spearman ranks of endpoints and changes, and the squared error
   contributions from bias, observed variance, forecast variance and
   −2 × covariance. Compare P with L to isolate the added profile block.
   Do not select a winner for other populations after seeing results.
4. Compare observed changes across arms with independent resampling
   within each arm (second seed 19346). Show gaps by recorded female
   versus male, age ≥60 versus younger, starting HbA1c ≥8 versus lower,
   and BMI ≥30 versus lower. Suppress contrasts with either cell below
   15. Show sensitivity to entry HbA1c, the Japanese baseline HbA1c
   and weight ranges, and complete profiles within learning bounds.
   No claim of a treatment interaction follows from these gaps.
5. For integrated dapagliflozin predictions, compare Brier loss for
   strict HbA1c <7% with a constant probability equal to the full
   baseline group's average model probability. Check central 90%
   predictive coverage by evaluating the CDF at measured values.
   Never use measured prevalence to set the comparison probability.

## Reproduce

Use Python 3.11+, NumPy 2.2–2.x, xlrd 2.0.2 and the installed project.
Obtain the two versioned releases under their separate licenses and
store them outside the checkout. The readers check the exact binaries
inside the archives as well as study dimensions and key margins.
The command verifies the published lock without reading Brazilian
follow-up outcomes. The CI tests use synthetic fixtures only.

```bash
python -m tools.evidence.cohort_addenda /data/addenda.zip /data/safe-pak.zip
python -m pytest -q tests/test_cohort_dapagliflozin.py tests/test_cohort_addenda.py
```

This experiment supports research on model errors. It cannot establish
therapeutic efficacy, guide dosing, or justify individual treatment decisions.

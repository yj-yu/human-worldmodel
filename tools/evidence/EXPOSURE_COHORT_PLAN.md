# From a recruitment design to synthetic adults and a trial mean

**Retrospective analysis plan.** Research software. No clinical decision,
personal prognosis, medication selection or dosing use. No identifiable
records, treatment logs or person-level results from a trial.

Can an observed *distribution of baseline characteristics* help us
forecast the **mean between-arm difference in HbA1c change**? Test
generation, drug dynamics and transport across studies separately.
A cohort can look plausible and still predict an outcome badly.

## Information boundary

* We inspected public-file layouts, earlier US survey counts, eligibility,
  design, arm labels, time points, available baseline characteristics,
  related papers and existing model code. The 2021–2023 survey has been
  used elsewhere here, for example for population quartiles. Reserve its
  eligible diabetes subset for the generator comparison. Publish the fitted
  generator before inspecting those validation distributions.
* The public registry files were available in full. Record their digests,
  fix the code and publish the numerical forecasts before reading the
  primary endpoint numbers from their results tables. Keep baseline and
  outcome readers separate. This is a targeted historical exercise, with
  possible prior knowledge of related results. Neither the survey
  comparison nor the clinical check is prospective or blinded.
* Exclude the ten trials used by [Baron et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC5014782/)
  including the ones in our previous urinary analyses. The model, parameters
  and drug are shared. The two checks have different targets and units.

## A. Joint distribution of characteristics

Use the US [NHANES public files](https://wwwn.cdc.gov/nchs/nhanes/)
DEMO, DIQ, BMX, GHB, BIOPRO and GLU. Fit on 2011–12, 2013–14,
2015–16 and 2017–March 2020. Evaluate on August 2021–August 2023.
Use survey weights scaled in proportion to period length (2, 2, 2,
3.2) for training, examination weights for the main block, the new
phlebotomy weight for 2021–23 blood measurements and separate fasting
weights for glucose. Apply forward laboratory bridges for serum
creatinine and fasting glucose. Use the [2021 creatinine equation](https://pubmed.ncbi.nlm.nih.gov/34554658/)
without a race coefficient. Keep units, source hashes and analysis
weights in the reproduction materials. This estimates a conditional
distribution. It cannot estimate disease prevalence or survey
uncertainty as a simple random sample.

Eligible ages 20–79 with reported clinician-diagnosed diabetes
(DIQ010 = 1), reported age at diagnosis 20 to current age, no known
pregnancy, height 130–208 cm, BMI 18–48 kg/m², eGFR 30–135 mL/min/1.73 m²,
HbA1c 6.5–10.5%. This is an adult-onset proxy, with no confirmation of
diabetes type. Learn the fasting component from the subset with a
positive fasting weight and FPG 75–260 mg/dL. No claim about the tails
or individuals outside these bounds.

Model integer age, survey-recorded sex and the joint self-reported
race and Hispanic origin categories. Combine both Hispanic codes.
Keep non-Hispanic Asian, non-Hispanic Black, non-Hispanic White and
other/multiracial categories. These are US sampling descriptors.
Do not infer ancestry from nationality, appearance or name. Do not
infer clinical covariates for a real person from a group label.

Fit an aggregate weighted Gaussian copula with smooth quantile maps,
ridge regression for demographic effects and a correlated innovation
for height, BMI, filtration, HbA1c and time since diagnosis as a
fraction of years since age 20. Fit conditional fasting glucose in a
second stage. Share estimates across ages and shrink group terms.
No row resampling for deployment. Preserve a pooled version without
group terms and a control drawing independent marginal measurements.
Test that changing only the label on the **same** clinical vector
cannot change any PK or PD result. A change in recruitment may alter
the distribution of measured covariates. No interpretation as a
causal race or ethnicity effect.

**Generator check.** In the later survey, compare weighted means,
10th/50th/90th percentiles, inter-variable correlations and differences
by sex, age (20–44, 45–64, 65–79) and recorded group. Suppress cells
with fewer than 30 actual records, flag low effective sample sizes,
and use the fasting block for glucose comparisons. Compare generated
and observed characteristics at the **same** age, sex and group mix.
Primary checks are mean absolute error in off-diagonal correlations
and macro-average absolute subgroup mean error divided by training
SD. Compare joint vs independent on both and joint vs pooled on
group means. Report failures and sampling composition separately.
Keep the option of pooled sampling even if conditioning improves fit.

## B. Response and plasma exposure

Use the two-compartment oral model with a lag, the printed parameter
equations and Tables S1–S4 of the
[2016 supplement](https://pmc.ncbi.nlm.nih.gov/articles/PMC5014782/#MOESM1).
Compare first and periodic plasma profiles, analytic area and mass
against an independent matrix solution. Test the published renal
exposure ratios and report the discrepancies from three Figure 3
HbA1c reference simulations. Drug regimens are fixed historical
experiments, restricted to once-daily 10 and 25 mg and placebo.
No translation to individual treatment recommendations.

Use age, BMI, eGFR, recorded sex and observed glucose. Use a median
nonsmoking scenario with centered protein and enzyme covariates.
Apply metformin where mandatory. Do not impute other background
drug effects or use group labels as clearance or response coefficients.
Use duration category indices 1, 2, 3 for <1, 1–5, >5 years per
Table S2, centered at 2, a modeling assumption. Use the studies 6–10
baseline FPG specification with the observed FPG in mM and the
exponential of −0.497 × 8 / FPG. Simulate reported between-person
log-normal variation, preserving the CL and peripheral volume
covariance. Omit unreported random effects, residual assay noise
and parameter uncertainty. Report the direct measured-FPG and
no-random-effect sensitivities.

Integrate glucose turnover under interval AUC stimulation followed
by HbA1c turnover. Compute paired changes from a common baseline.
This cancels the shared HbA1c limit and any common natural history.
Model the outcome as an increment over a stable background. For the
stepped protocol carry the terminal glucose and HbA1c differences
into the next phase. No dropout, missed doses or placebo drift.
Report simulation percentiles as model heterogeneity only.

## C. Locked trial check

Primary set is 17 historical contrasts in ten registrations.
Compare the registered primary HbA1c change in each listed group
minus concurrent placebo or background-only change, percentage
points at the registered week. Use the posted arm summaries
(including least squares means), without substituting another
analysis after seeing the values. Preserve rounding, method and
direction. Record any unscorable field. No pooling of safety or
tissue endpoints.

| Registration | Week | Empagliflozin mg | HbA1c screen % | Additional numeric filters* | Metformin |
|---|---:|---|---|---|---|
| [NCT01193218](https://clinicaltrials.gov/study/NCT01193218) | 12 | 10, 25 | 7–10 | eGFR ≥60, FPG ≤240 | — |
| [NCT01306214](https://clinicaltrials.gov/study/NCT01306214) | 18 | 10, 25 | 7.5–10 | FPG ≤240 | mixed |
| [NCT01370005](https://clinicaltrials.gov/study/NCT01370005) | 12 | 10, 25 | 7–10 | FPG ≤240 | mixed |
| [NCT01649297](https://clinicaltrials.gov/study/NCT01649297) | 16 | 10, 25 QD | 7–10 | BMI ≤45, FPG ≤240 | yes |
| [NCT01734785](https://clinicaltrials.gov/study/NCT01734785) | 24 | 10, 25 | 8–10.5 | BMI ≤45 | yes |
| [NCT02453555](https://clinicaltrials.gov/study/NCT02453555) | 24 | 10 | 7.5–10 | BMI ≤40 | — |
| [NCT02589639](https://clinicaltrials.gov/study/NCT02589639) | 16 | 10, 25 | 7.5–10 | age ≤74, 22 < BMI ≤40 | mixed |
| [NCT03351478](https://clinicaltrials.gov/study/NCT03351478) | 26 | 25 | 7–11 | 20 < BMI ≤45, eGFR ≥45 | mixed |
| [NCT04233801](https://clinicaltrials.gov/study/NCT04233801) | 24 | 10, 25 | 7.5–11 | age ≤75, 18.5 ≤ BMI ≤45 | mixed |
| [NCT04531462](https://clinicaltrials.gov/study/NCT04531462) | 52 | 10 | 7–10 | age ≥65, BMI ≥22 | mixed |
| [NCT02182830](https://clinicaltrials.gov/study/NCT02182830) | 24 | 10 then 25 at week 4 | 7–11 | distinct stepped check | mixed |

\* Apply generator limits throughout. Use eGFR ≥45 as a working
approximation in all but the first trial, including records that
specify impaired renal function without a numerical cutoff. Use the
broad screen when limits depend on background therapy. Do not impose
non-quantified criteria. Approximate the all-Black recruitment in
the stepped study by the US non-Hispanic Black stratum as a separate
sensitivity. Leave group mix unspecified elsewhere. These are
incomplete approximations of selection and concomitant care.

Generate at least 50,000 candidate adults per design, then weight
eligible synthetic participants by exponential tilting to the
**total** reported baseline means for age, female fraction, and,
where available, HbA1c, eGFR and duration. Do not match post-baseline
summaries. Report effective sample sizes, target residuals and
Monte Carlo stability. Use the same virtual adults and innovations
for both conditions. No simulated person is a participant in these
trials.

**Primary** trial-balanced mean absolute prediction error. Average
within trial first, weight trials equally, compare to a fixed
−0.71 percentage points from Figure 3, the deterministic reference
at each protocol and the unselected survey simulation at each
protocol. Report signed bias, RMSE, leave-one-trial-out influence,
all individual contrasts and two-dose differences. Evaluate a
single additive bias correction trained on only the first five
fixed-dose registrations, with transfer to the last five fixed-dose
registrations. Keep stepped dosing separate. Report calibration
only as an experiment. Require improvement in MAE and RMSE over all
controls and stable leave-one-study-out MAE before claiming an
advantage. A positive result still cannot validate individual
effects, demographic subgroup outcomes or clinical benefit.

## Further reading

* [Generating virtual populations with diffusion models](https://pubmed.ncbi.nlm.nih.gov/42527765/)
  compares synthetic covariate distributions and PK series. We test a
  small, interpretable statistical model that can run offline.
* [SGLT2 inhibitor model-based meta-analysis](https://pubmed.ncbi.nlm.nih.gov/39433865/)
  discusses an alternative urinary glucose mediator. Unchanged urinary
  drug recovery measures a different quantity.
* [Evidence and validation for digital twins](https://pubmed.ncbi.nlm.nih.gov/43245747/)
  discusses the gap between computational and clinical evaluation.

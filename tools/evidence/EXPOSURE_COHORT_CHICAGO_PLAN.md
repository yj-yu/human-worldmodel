# Can an interim lab improve a later person's forecast after support switches?

[Design snapshot](cohort_chicago_plan.json) · [Time-gated reader](cohort_chicago_source.py)
· [Longitudinal model](../../src/human_worldmodel/trials/landmark.py)
· [Forecast builder](cohort_chicago.py) · [Scoring rules](cohort_chicago_metrics.py)

## One target and a difficult transfer

The [Brazilian test](EXPOSURE_COHORT_ADDENDA.md) suggested that adding
baseline attributes can worsen forecasts. Here we test one new reading
in a different setting with repeated measurements, recorded self-identification
and randomized program sequences. Clinical pharmacists and health coaches
supported diabetes care in Chicago. This is a test of HbA1c trajectories
during a care program. It does not measure pharmacokinetics.

**Primary comparison** — predict the 24-month HbA1c from the start of
year two, with and without the month-18 HbA1c. Score the difference in
mean absolute error (MAE, percentage points) on participants with observed
months 12, 18 and 24. Fit all model coefficients from year one alone,
removing every training observation belonging to the person being tested.
Negative favors adding the reading. The midpoint model has six more
months of information. Also compare with carrying the latest reading
forward to test whether modeling adds anything beyond recency.

This is an internal person-disjoint, forward-in-period validation.
Calendar recruitment overlapped. No assertion of real-time deployment,
new-site generalization, patient-specific treatment benefit or drug effects
is justified. The year-one comparisons use deletion within the training
period. Year two is a protocol switch with possible carryover. There is
no known untreated counterfactual.

## Evidence and disclosure

- Lisa Sharp, Alana Biggers, Jessica Tilton, Daphne Smith Marsh, Dan
  Mihailescu, Ben Gerber, Jung Ae Lee and Rachel Lane, 2023.
  [UIC INDIGO v1](https://doi.org/10.25417/uic.24002007.v1).
  The repository marks the release In Copyright. The included
  [README](https://ndownloader.figshare.com/files/42410220) explicitly
  permits use for any purpose without investigator support. Only derived
  aggregate results and low-dimensional model summaries are published.
  Original records, identifiers, study forms and individual forecasts stay out
  of this repository. We use no post-period labels as features.
- [Gerber et al., 2023](https://doi.org/10.1001/jamanetworkopen.2023.33629)
  and [NCT02990299](https://clinicaltrials.gov/study/NCT02990299) describe
  the underlying trial. A qualifying HbA1c of at least 8% within the previous
  six months can differ from the enrollment measurement. Keep all 44
  enrolled people below 8% at study start. Measurements included lab draws
  and home testing during the pandemic. Time, measurement and care context
  may all shift between years.
- This is a retrospective, publicly accessible trial. While inspecting
  the release we read its metadata, selected R variable definitions, study
  methods, baseline values, visit structure and sequence codes. The repository's
  own prediction and scoring rules are being fixed before querying any
  follow-up HbA1c values. First verify this plan. In a second step read only
  through month 18, lock aggregate forecasts and put that lock on main
  before accessing the final visit. The trial investigators are independent
  of this audit. Prior publication precludes prospective blinding claims.

## Enrollment and masking

| Baseline | Program first (AB) | Usual care first (BA) |
|---|---:|---:|
| Total | 109 | 112 |
| Female | 77 | 77 |
| Latino/Hispanic | 37 | 36 |
| African American | 72 | 76 |
| Age ≥60 | 43 | 36 |
| Mean HbA1c % | 9.216 | 9.239 |
| Missing BMI | 3 | 5 |

Year one is months 0, 6 and 12. In year two the same 221 participants
switch programs and are observed at months 12, 18 and 24. Match on the
release key in memory, verifying one structural visit row per person and
month, the sequence and the current program. No reliance on file order.
Missing values remain missing. Only finite HbA1c levels of 3–20% are
scored. Report invalid, available and paired counts. No missing HbA1c
level is filled in. Complete periods are needed to compare all forecasts on
exactly the same individuals. Separately evaluate all start-end pairs
with the midpoint model falling back to the entry forecast when needed.

## Fixed models

The training sample is identical for all fits, using complete first-year
periods. Regress the **final level** on an intercept, a current program
indicator and the listed covariates. Use least squares plus 12 times the
sum of squared coefficients except for the intercept and program.
This fixed amount follows the earlier SAFE-PAK gradient experiment.
Do not tune with this trial. Inputs centered at constants make the
illustrations easy to reproduce.

| Forecast | Inputs |
|---|---|
| Start | Keep the period's starting HbA1c |
| Common change | Start plus mean training change for the current program |
| Start fit | Current program and starting HbA1c |
| Entry | Start fit plus age, female indicator, enrollment BMI, BMI missing flag and diabetes duration |
| Latest | Carry forward the midpoint HbA1c |
| Two labs | Start fit plus midpoint HbA1c |
| Update | Entry plus midpoint HbA1c |
| Context | Update plus enrollment self-reports for adherence, diet and exercise |

Center both labs at 9%. Advance age and duration by one year at the switch.
Use (age − 55)/10, (duration − 10)/5, (BMI − 33.8)/5. For the eight
missing BMI inputs, substitute the enrollment median 33.8 and keep the
flag. The survey inputs are (adherence % − 80)/20, (diet score − 3)/2 and
(exercise score − 3)/2. Their effect on error is exploratory. A survey
answer is not a biological mechanism. Ethnicity, site, language, income,
contact frequency, treatment intensification and participant key are never
used in these prediction equations.

## Participant separation and uncertainty

For each person i, remove i from every training matrix. Use the current
measurement H₁₂ as a second-period **input** for i even though H₁₂
was a first-period endpoint for other people. A rank-one deletion
computes the same fit as explicitly removing all copies of i. In each
bootstrap sample multiply each participant's cross-product by their
resampling count, and remove the whole weighted contribution for the test
person. Unit tests compare this to explicit replication and refitting.
The pooled first-year model coefficients are only for generating synthetic
examples. They never supply the reported accuracy.

1. Compute paired MAE(Update) − MAE(Entry). Require the 95% percentile
   interval entirely below zero for evidence of improvement. Resample
   participants within the two randomized sequences 5,000 times, keeping
   visits together, using NumPy PCG64 seed 2990299 and refitting each time.
   These intervals omit site clustering and any uncertainty in the
   pre-specified model class. No chronological or causal claim follows.
2. All other outcomes are exploratory. Compare Update with Latest and
   Two labs, Entry with Start fit, Context with Update and Two labs with
   Latest. Report bias (prediction minus measured), RMSE, MAE, and fraction
   within 0.5 pp. Compare program minus usual care changes on the same
   complete periods for descriptive calibration. Year-two carryover and
   post-randomization data preclude an effect estimate from this comparison.
3. Report Update minus Entry within the recorded self-identification
   categories, recorded sex, entry age ≥60 versus younger, randomized
   sequence, and all two-way and three-way combinations of sex, entry age
   band and recorded ethnicity. Require at least 15 eligible
   observations per reported cell. Compare incremental errors by differencing
   paired bootstrap gains in the two groups. These are within-study audits
   with many comparisons, not conclusions about biological differences or
   a guarantee of fairness. Report denominators and check attrition.
4. For each i, delete i and predict each remaining donor j from year-one
   records excluding **both** i and j. Use absolute residuals from those
   predictions with rank ceil(0.90 × (number of donors + 1)) to set a
   symmetric radius around the Update prediction. Report its mean and
   empirical coverage. Cross-fitted residuals under a program switch
   have no assured 90% coverage. Keep the original width even if it fails.

## Reproduce

Obtain `JNO_data1.csv` and `JNO_data2.csv` from the versioned dataset
above, outside the checkout. Python 3.11+, NumPy 2.2–2.x and the project
are sufficient. Neither original participant records nor an internet
connection are needed for the synthetic tests.

```bash
python -m tools.evidence.cohort_chicago /data/JNO_data1.csv
python -m pytest -q tests/test_cohort_chicago.py
```

For the second lock only, provide `--through18 /data/JNO_data2.csv`.
The reader selects measurements only through the requested month.
The month-24 evaluation runs in a separate command after both locks.

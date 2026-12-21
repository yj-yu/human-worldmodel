# One person, one glucose load, two simultaneous samples

[Plan fixed before scoring](https://github.com/yj-yu/human-worldmodel/blob/adf746cb0c62ffa6e1627065ffd267079beac92c/tools/evidence/CHALLENGE_SITES_PLAN.md) · [All estimates](challenge_sites_results.json) · [Development and first test](CHALLENGE.md) · [Exploratory feature](CHALLENGE_INSULIN.md)

We asked whether adding one insulin feature to a direct glucose forecast would help in an additional study. In ten men **mean absolute error fell by 0.49 mg/dL, with improvement in four and worsening in six**. The result was sensitive to omitting one man. A separate test of the frozen recurrent model found a large effect of how the inputs and targets were collected. It also found that a small mean error for a group contrast can conceal large errors for individuals.

## People and measurements

Edinburgh et al. studied ten healthy men at the University of Bath. The same men rested or cycled for an hour at a prescribed 50% of maximal power before ingesting the equivalent of 75 g anhydrous glucose. On each visit they contributed simultaneous pairs of plasma samples from the heated dorsal hand vein (A, arterialised) and a vein in the opposite elbow (V). Both samples are venous. These are different locations, temperature conditions and circulatory contexts. Site differences cannot be ascribed to a single mechanism.

- [Data and README](https://doi.org/10.15125/BATH-00352) · [Edinburgh et al., British Journal of Nutrition (2017)](https://doi.org/10.1017/S0007114517001362) · [Trial record](https://clinicaltrials.gov/study/NCT02852044)
- The published study already demonstrated differences by sampling site and prior exercise. Our earlier [transit study](TRANSIT.md#a-fourth-history-at-another-site) used the published group means. The individual workbook and these forecast errors had not been used for the earlier tests. The eight reported means for glucose at OGTT 0 and 120 agree with the workbook to rounding when all ten are included.
- OGTT 0 is after rest or cycling. Exclude the pre-intervention baseline. Supply plasma glucose and insulin at 0, 30 and 60 minutes only. Score absolute glucose at 120 minutes. Conversion uses 18.0156 mg/dL per mmol/L and [6 pmol/L per µIU/mL](https://doi.org/10.1177/1932296818805074).
- One exercise visit lacks 105- and 120-minute blood draws. The authors filled them from minute 90. Use all ten rest visits and nine observed exercise endpoints. For exercise minus rest use only the nine complete pairs. Report a separate sensitivity including the filled observations. No pooling across sites or visits.
- Use the fixed 57-person Norwegian fits. All units below are mg/dL. Bias means prediction minus observation. Each paired 95% percentile interval uses 10,000 person resamples with NumPy default_rng(122123). These small-sample summaries condition on training and are sensitive to individuals. No multiplicity adjustment.

## Primary test of the two-reading insulin feature

The direct glucose-only fit takes fasting, 30- and 60-minute glucose. A second fit also takes log((1 + insulin at 60)/(1 + insulin at 30)). Each has its own frozen weights and penalty. Compare absolute errors within a person. Negative changes favor the additional input.

| Sample | People | Glucose only | Add log change | Change [95% interval] | Improved |
|---|---:|---:|---:|---:|---:|
| **Rest V** | 10 | 18.75 | 18.26 | −0.49 [−2.86, +1.33] | 4 |
| Rest A | 10 | 24.66 | 23.88 | −0.79 [−3.24, +1.03] | 4 |
| Exercise V | 9 | 17.75 | 17.98 | +0.23 [−1.23, +1.43] | 3 |
| Exercise A | 9 | 22.70 | 23.15 | +0.46 [−1.14, +1.82] | 2 |

Rest V bias increased from +7.75 to +9.23. The mean change ranged from −1.01 to +0.49 when omitting one person. There were no ties. The descriptive two-sided exact sign p was 0.754. Dividing insulin by 6.945 instead of 6 gave −0.49 [−2.84, +1.32]. With the filled endpoint added, exercise changes were +0.32 (V) and +0.41 (A). The point estimate for rest V has the same sign as the exploratory SUGAR change of −0.40. This small second study does not establish a reproducible benefit.

## Where does the observation enter the prediction?

For the recurrent model, apply the same two learned half-hour steps to both histories. The model receives neither site nor visit type. The target for V is the V glucose at 120, and similarly for A. In a crossed test, only the input source changes. Each row compares errors against a **fixed target**.

| Visit | Target | Same-site MAE | Other-site MAE | Change [95% interval] | Same-site bias | Midpoint MAE |
|---|---|---:|---:|---:|---:|---:|
| Rest | V | 18.47 | 27.39 | +8.92 [+2.04, +15.30] | +15.17 | 16.43 |
| Rest | A | 20.36 | 14.01 | −6.35 [−11.80, −0.10] | +15.04 | 19.41 |
| Exercise | V | 15.20 | 19.19 | +3.99 [−0.64, +8.41] | +10.22 | 13.92 |
| Exercise | A | 18.44 | 17.11 | −1.33 [−5.50, +2.73] | +11.97 | 16.63 |

The midpoint of fasting and 60-minute glucose beat the two-channel recurrence in all four cells. The recurrent model overpredicted at both sites. Using the lower V inputs for A targets sometimes offset this bias. That cancellation cannot justify substituting sites. The original glucose bands covered 9/10 at each rest site and 9/9 at each exercise site. The mean width was about 78.5. See [the full table](challenge_sites_results.json) for all 13 forecasts by site, signed biases, bands and leave-one-out limits.

The change in predicted endpoint between V and A can be decomposed into the six assay differences using the [fixed affine map](CHALLENGE_INSULIN.md#reduce-the-two-step-equation). Mean signed contributions are shown below. No forecast activated a floor. The sums were checked for each person before averaging.

| Visit | Glucose 0 | 30 | 60 | Insulin 0 | 30 | 60 | Predicted A−V | Measured A−V |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Rest | +2.97 | −5.59 | +11.76 | +0.15 | +2.53 | +0.04 | +11.86 | +12.00 |
| Exercise | −0.35 | −2.97 | +8.87 | +0.03 | +1.89 | −0.30 | +7.16 | +5.40 |

Replacing only glucose in V inputs shifted predictions by +9.14 at rest and +5.54 after exercise. Replacing only insulin shifted them by +2.72 and +1.62. Hybrid profiles are computational perturbations. At rest the model matched the mean gap closely but missed a person's gap by 8.23 on average.

## Conditional contrasts within a person

Compare with predicting zero difference or retaining the corresponding minute-60 difference. Interaction is the exercise A−V gap minus the rest A−V gap in the same nine people. The all-ten rest gap above includes one additional person and cannot be used for this subtraction.

| Contrast | n | Mean observed | Mean predicted | MAE | Zero MAE | Carry MAE | Directions correct |
|---|---:|---:|---:|---:|---:|---:|---:|
| A−V at rest | 10 | +12.00 | +11.86 | 8.23 | 12.43 | 10.40 | 9 |
| A−V after cycling | 9 | +5.40 | +7.16 | 4.84 | 5.93 | 8.13 | 7 |
| Cycling minus rest, V | 9 | −0.52 | −5.37 | 20.78 | 17.09 | 25.10 | 5 |
| Cycling minus rest, A | 9 | −6.91 | −10.10 | 19.63 | 17.96 | 25.18 | 6 |
| Interaction | 9 | −6.39 | −4.73 | 8.31 | 7.31 | 12.37 | 5 |

The interaction error improved over carry for all nine participants, mean change −4.06 [−5.82, −2.40]. Against zero the change was +1.00 [−4.44, +6.42]. Including the filled endpoints gave an interaction MAE of 9.83 versus 7.12 for zero and 12.25 for carry. The measured interaction mean changed to −5.21. All are secondary diagnostics. Observations through the first post-load hour were supplied. Nothing here estimates the exercise response before acting.

## Reproduce

Download the [workbook](https://researchdata.bath.ac.uk/352/1/Final_Data.xlsx) and [README](https://researchdata.bath.ac.uk/352/2/README_FILE_FOR_ARCHIVE.docx) under their original filenames in a folder outside the repository. The item gives no explicit file licence. We do not redistribute either file. Hashes are in the [plan](CHALLENGE_SITES_PLAN.md). Use Python 3.12, NumPy and openpyxl. The second command uses only the standard library.

```sh
python tools/evidence/challenge_sites.py "$bath" --check
python tools/evidence/challenge_sites_check.py "$bath"
python -m pytest -q tests/test_challenge_sites.py
```

The independent reader parses the XML by cell address and evaluates the forecasts with scalar arithmetic. It checks the primary error change, sign test, conversion sensitivity, source means, direct models, recurrent and carry errors, crossed sites and paired contrasts. The synthetic tests verify that changing a later assay cannot enter a forecast and that altering the filled endpoint cannot change the complete-pair results.

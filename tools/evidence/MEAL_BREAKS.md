# What changes during six hours with short walking breaks?

[Plan committed before scoring](MEAL_BREAKS_PLAN.md) · [Aggregate results](meal_breaks_results.json) · [Browser inputs](../../src/human_worldmodel/studio3d/assets/hwm_meal_breaks.js) · [Source article](https://doi.org/10.1371/journal.pone.0244841)

In the 18 complete pairs, six-hour total insulin area was **26.66% lower** on the day with breaks. The fixed simulation gave a **6.24% decrease**. With an offset learned in the other 17 participants, adding the simulated individual difference changed mean absolute error by +0.0001 units (participant bootstrap interval −0.516 to +0.353). There is no clear advantage over using the average of those 17 people. Total glucose area changed less and the interval for the observed change includes zero.

## Comparison

Peddie et al. randomized the order of three six-hour conditions. We paired sitting with regular activity breaks. The simulated participant rests or takes eleven two-minute walks up a 10% incline at 5 km/h, starting 30 minutes after breakfast and repeating every 30 minutes. Both days include a brownie at minute 240. Age, height and mass match across periods. Other inputs are approximations in the [plan](MEAL_BREAKS_PLAN.md). A visual posture change adds no extra metabolic event.

For each person, use 100 times the natural logarithm of the ratio of total areas, breaks divided by sitting. Percent changes below exponentiate the mean log ratio. Errors and dispersions use the log scale. A negative error difference favours the model. Brackets show descriptive participant bootstrap percentiles (20,000 resamples). Each held-out prediction excludes all copies of that participant.

| Across 18 people | Total insulin | Total glucose |
| --- | ---: | ---: |
| Observed change, % | −26.66 [−37.75, −14.52] | −2.99 [−6.49, +1.02] |
| Simulated change, % | −6.24 [−6.59, −5.94] | −1.23 [−1.27, −1.21] |
| Observed / simulated SD, log scale | 35.17 / 0.77 | 8.56 / 0.07 |
| Model bias on log scale | +24.56 [+9.28, +40.86] | +1.79 [−2.25, +5.47] |
| No change / fixed model MAE | 35.96 / 32.75 | 7.45 / 6.74 |
| Model minus no change MAE | −3.21 [−5.52, −0.59] | −0.71 [−1.13, −0.17] |
| Training mean / calibrated model MAE | 28.6878 / 28.6879 | 6.3418 / 6.3242 |
| Calibrated minus training mean MAE | +0.0001 [−0.5163, +0.3533] | −0.0176 [−0.0491, +0.0429] |

**Group shift and individual variation answer different questions.** Without training, predicting some change beat zero change in both endpoints in this sample. After learning the average shift, adding the variation from three profile fields did little. Measurement noise, day-to-day changes and imperfect assumptions all contribute to the observed dispersion. The study has one day per condition. It cannot isolate stable personal responsiveness.

## Audit and sensitivity

- [S1 Data](https://pmc-oa-opendata.s3.amazonaws.com/PMC7781669.1/pone.0244841.s002.xls) reproduces the published prior-day activity count means to within one count. Table 4 glucose means round to the displayed tenth. Insulin geometric means differ by less than 0.2 pmol·min/L. Both endpoints have 18 complete pairs, zero exclusions. Eight people did the breaks condition before the sitting condition. The mean observed insulin contrasts for earlier and later breaks were −30.24 and −31.61 log units.
- The publication uses mixed models and integrated its available blood samples by spline. Our unadjusted comparison uses the supplied total areas and 11 planned draw times for the simulated curves. The released total areas cannot recover individual concentration traces or missing draws. Sampling every simulated minute gives −7.18% for insulin. Natural and not-a-knot cubic interpolation give −5.70% and −4.64%. On level ground the model gives −2.75%. All 11 sensitivity estimates are in the JSON, including their calibrated error differences. We retained the specified primary comparison.
- This is a retrospective analysis with published findings already known. Vascular function was the trial's primary outcome. The study does not validate diabetes care, food-specific glucose in urine, absolute insulin values, chronic effects or the animated postures. No individual records or calibrated corrections enter the live model.
- Before training a replacement, seek trials with independently repeated days, meal timing, separate macronutrients and sampling times. Separate training and evaluation by trial and person. Compare against the held-out training mean and a one-parameter slope before accepting a more complex model.

## Reproduce from the repository root

Use Python 3.12, Node 24 and a temporary environment. Only the download needs network access. The script verifies the workbook and frozen engine hashes. The JS process sees only the three profile columns. The [archived dynamics and study schedule](frozen/README.md) keep the original computation reproducible in a shallow checkout even when the interactive solver changes.

```sh
work=$(mktemp -d)
python -m venv "$work/env"
"$work/env/bin/python" -m pip install numpy==2.5.5 scipy==1.18.1 xlrd==2.0.2
curl -fsSL 'https://pmc-oa-opendata.s3.amazonaws.com/PMC7781669.1/pone.0244841.s002.xls' -o "$work/s1.xls"
"$work/env/bin/python" tools/evidence/meal_breaks.py --input "$work/s1.xls" --check
```

A compatibility check after the [atlas update](https://github.com/yj-yu/human-worldmodel/commit/93f180e1e3f69950fb6f5b731374cffb360e4db4) reproduced the aggregate JSON byte for byte with the original files. With the same three input columns the interactive version also returned identical forecast values, sampled trajectories and area contrasts on all 18 profiles under all nine simulation settings. The original version remains the reference. This checks implementation consistency only.

Omit `--check` to regenerate the checked-in aggregate result. No changes to the plan were needed. The reproduction also recomputes the simulated trapezoids in Python. A second calculation using explicit endpoint weights, direct leave-one-out loops and resampled row masks agreed on both primary error differences and interval limits within 1e−8.

Derived from Peddie MC, Kessell C, Bergen T, Gibbons TD, Campbell HA, Cotter JD, Rehrer NJ and Thomas KN (2021), PLOS ONE 16(1), e0244841, S1 Data, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Transformations include pairing, integration of model outputs, resampling and aggregate reporting. No endorsement is implied.

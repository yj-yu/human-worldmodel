# The meal clock does not transfer uniformly

[External plan](DAYTIME_EXTERNAL_PLAN.md) · [Development](DAYTIME.md) · [Every forecast and score](daytime_external_results.json)

**The improvement on the earlier studies did not hold on this set.** The locked joint fit has 60.76 percentage points of absolute error for the night/day contrast. The existing model has 55.54 and a zero difference has 50.13. The ordering depends on what was measured. Keep the parameters out of personal predictions.

## What was fixed

At [0fe70c2](https://github.com/yj-yu/human-worldmodel/tree/0fe70c259e9c534f552da0adb6c8a6973973810b/tools/evidence), the models, elapsed windows, four study choices, order of measurement, group weighting and numerical forecasts were committed before reading the designated pairs. The two-parameter fit on the previous nine families gives an insulin action amplitude of 0.33 and a release amplitude of 0.165. The glucose and insulin training constants are 46.75 and 16.51. This is a purposive retrospective transfer check on previously published data. It is neither preregistered nor a population sample.

Each contrast is `200 × (evening − morning) / (|evening| + |morning|)` for two integrated responses within one study. For positive responses it is a percent of the mean of those two areas. It is not the percentage of food converted into glucose. For each model take the mean within a study before averaging studies. Each of the seven scored pairs therefore contributes one eighth of the final score, except the single snack pair, which contributes one quarter.

| Study and primary endpoint | Morning | Evening | Observed contrast % | Existing % | Joint fit % |
| --- | ---: | ---: | ---: | ---: | ---: |
| Timmer, sensor glucose, 120 min | 24.6 | 10.5 | −80.34 | +14.96 | +34.00 |
| Stutz, early chronotype, sensor glucose, 120 min | 195 | 234 | +18.18 | +18.60 | +41.37 |
| Stutz, late chronotype, sensor glucose, 120 min | 211 | 207 | −1.91 | +18.60 | +41.37 |
| Fujimoto, plasma glucose, 120 min | 15.39 | 18.54 | +18.57 | +5.27 | +12.34 |
| Fujimoto, plasma insulin, 120 min | 429.8 | 411.4 | −4.37 | +18.27 | +13.76 |
| Khan Sullivan, day shift, plasma glucose, 30–210 min | ≈75.6 | ≈231.9 | +101.69 | +17.78 | +40.25 |
| Khan Sullivan, day shift, plasma insulin, 30–210 min | ≈7948 | ≈2805 | −95.65 | +17.24 | +9.48 |

Sensor glucose is measured in interstitial fluid. The first three rows report incremental area in mmol/L × min. Fujimoto reports total areas for the oral test in mmol h/L and pmol h/L according to the figure axes. The manuscript text gives insulin as pmol/L. This does not affect the within-analyte contrast. Khan Sullivan reports incremental areas in mmol/L × min and μU/mL × min. A single relative contrast cannot eliminate differences in baseline conventions, phase, meal composition or sensor lag. Small mean differences, such as the late chronotype glucose pair and oral insulin pair, should not be read as evidence of a reversal in individuals.

## Errors in percentage points

| Model | All four | Glucose, four | Insulin, two | Sensor studies, two | Plasma studies, two |
| --- | ---: | ---: | ---: | ---: | ---: |
| No difference | 50.13 | 52.66 | 50.01 | 45.19 | 55.07 |
| Existing | 55.54 | 50.75 | 67.77 | 52.89 | 58.19 |
| Learn action only | 60.78 | 52.15 | 77.07 | 61.74 | 59.82 |
| Learn both | 60.76 | 53.81 | 61.64 | 73.79 | 47.74 |
| Constant per analyte | 68.45 | 62.21 | 66.53 | 82.85 | 54.05 |

The joint fit improves the plasma study mean error by 10.45 points relative to the existing model. It worsens the two sensor studies by 20.90 points. The observation method is inseparable from study and challenge type here. These comparisons cannot identify a sensor effect. We observed two experiments per category. No confidence interval for transport to a new population is justified.

## Meal history

The nominal contrasts start each intervention with the same fasting state. A second calculation places the modelled snacks after each documented mean meal or includes the preceding scheduled meals in a shift. Earlier intake can change the local baseline from which the area is measured. No parameters are refitted.

| Group | Measured % | Existing, fresh % | Existing with meal history % | Joint fit with meal history % |
| --- | ---: | ---: | ---: | ---: |
| Snack | −80.34 | +14.96 | −8.81 | +21.27 |
| Day shift, plasma glucose | +101.69 | +17.78 | −50.86 | −26.32 |
| Day shift, plasma insulin | −95.65 | +17.24 | −53.58 | −55.52 |
| First night shift, plasma glucose | −14.81 | +17.78 | −2.59 | +25.12 |
| First night shift, plasma insulin | −7.49 | +17.24 | −3.87 | −4.78 |

The glucose contrast on the day shift moves in the wrong direction when previous meals are added. Insulin moves towards the observed value. This calls for independent constraints on both dynamics, with full pre-meal trajectories. The order of the clock labels stays fixed on a night shift even though dinner now precedes breakfast. The shift-study sensor contrasts were +80.46%, −21.49% and −5.71% across the day, first night and second night. We did not use them in the plasma score.

## Extraction and limitations

- [Timmer et al., Table 3](https://pmc.ncbi.nlm.nih.gov/articles/PMC11332402/) gives mean glucose iAUCs relative to the preceding 30 minutes. The 180-minute evening follow-up in Table 4 was excluded. Breakfast and dinner averages are from Table 2.
- [Stutz et al., Table 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC11329680/) gives the mean and SD by chronotype, with 22 early and 23 late. We use means and the common two-hour interval. A contrast of the printed means can differ from the multilevel regression coefficient.
- [Fujimoto et al., Fig. 1b,d and Results](https://pmc.ncbi.nlm.nih.gov/articles/PMC9434593/) supplies numeric area values in the text for the 14-person 75 g oral glucose test. Use the 120-minute insulin measurement, irrespective of the significance of the 60-minute result.
- [Khan Sullivan et al., Fig. 4](https://pmc.ncbi.nlm.nih.gov/articles/PMC13522867/) gives means and SEM. We read the bar tops in panels A–C of the original [1064 × 1209 figure](https://pmc-oa-opendata.s3.amazonaws.com/PMC13522867.1/NBU-51-353-g002.webp), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and converted pixel positions to heights by a linear axis. The bar readings are approximations. The adjusted coefficients of Table 5 are separate estimates. There is no second night 08:00 plasma response in A or B. Blood sampling stops at 08:30. That pair is unavailable and stays missing. Measurements in C are available.

### Reading sensitivity

Count pixels from zero at top left. For plasma glucose the zero and 800 ticks are at rows 376 and 69. For insulin use 739 and 431 for 0 and 16,000. For sensor glucose use 1094 and 791 for 0 and 450. For outlined bars take the midpoint of the dark upper stroke, rounding a half upward. Use the onset of solid colour for filled bars. The optional source check reads median gray intensity across seven columns about each chosen mark, outside the influence of the error stem. Every coordinate is in [the source check](daytime_external.py).

Moving the two day-shift plasma glucose marks by up to two pixels independently gives +94.92 to +108.47%. The insulin bounds are −99.52 to −91.79%. Joint mean absolute errors range from 54.21 to 56.87 for the current model and 59.43 to 62.09 for the joint fit. The paired change stays +5.22 throughout. Both models are on the same side of each response throughout these ranges. Pixel uncertainty does not include sampling error, uncertainty in axes, protocol reconstruction or other model assumptions.

```sh
python tools/evidence/daytime_external.py --check
python -m pytest -q tests/test_daytime.py tests/test_daytime_external.py
# Optional, using Pillow and the downloaded original WebP
python tools/evidence/daytime_external.py --check --verify-figure /path/to/NBU-51-353-g002.webp
```

These results concern glucose and insulin responses. None of these sources provides a paired urine assay for the apartment meal.

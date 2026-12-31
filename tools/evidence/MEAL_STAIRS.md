# Brief stair exercise after a mixed meal

[Forecast and decision rule frozen before reading response values](https://github.com/yj-yu/human-worldmodel/commit/4cd238ab59fadfcaf19b8280861fd69a80f5f2c8) · [Plan](MEAL_STAIRS_PLAN.md) · [Code](meal_stairs.py) · [Outputs](meal_stairs.json)

A decrease relative to sitting can coexist with a large error relative to fasting. Here the model got the sign of all three glucose contrasts with sitting right and missed the sign of the glucose change from fasting in **every exercise condition**.

## The question and the comparator

[Moore, Salmons, Vinoskey, Hooshmand and Kressler (2024)](https://doi.org/10.1016/j.jesf.2024.03.004) analysed 31 young adults in a crossover experiment. They measured venous plasma before breakfast and 30 minutes **after completion** of a 650 kcal meal. Each bout of alternating ascent and descent ended two minutes before the second measurement. The rise was 15 cm, with 21 steps in the stairwell. Participants selected 90–110 steps per minute. Ten of 124 glucose observations and seven of 124 insulin observations were missing. The authors used a mixed-effects analysis. A [2022 paper](https://doi.org/10.1016/j.metop.2022.100200) used the same parent intervention. We counted this experiment once.

We knew the title and the direction of the finding. We used the methods and baseline table to commit the [forecasts](meal_stairs_prior.json) before reading the numerical outcomes. The original model takes one group-average profile, a 15-minute even meal and the midpoint of the cadence range. We did not estimate parameters from these outcomes. Running one profile is only an approximation to averaging the responses of thirty-one people.

## First subtract the change during sitting

The change is the 30-minute value minus the pre-meal value. The contrast below is that change during an exercise visit minus the change during the sitting visit. We used the three printed differences in each results section.

| Minutes moving | Glucose, paper | Glucose, model | Insulin, paper | Insulin, model |
| ---: | ---: | ---: | ---: | ---: |
| 1 | −14.0 | −2.12 | −1.8 | −0.51 |
| 3 | −18.4 | −4.34 | −2.8 | −1.59 |
| 10 | −10.0 | −10.17 | −1.1 | −6.83 |

Glucose in mg/dL and insulin in μIU/mL. Each duration contributes equally.

- **Glucose** met the planned criterion. The model's absolute error averaged **8.70 mg/dL** versus **14.13** for zero change relative to sitting. All three contrasts were closer. The closest, at 10 minutes, hides errors of 11.88 and 14.06 mg/dL after 1 and 3 minutes. The study's largest effect was at three minutes. The model instead predicted a steadily increasing effect.
- **Insulin** failed the criterion. Two contrasts improved but the large error at 10 minutes raised mean absolute error to **2.74 μIU/mL** versus **1.90** for zero contrast. The model starts at 6.5 μIU/mL compared with the study's 14 μIU/mL.
- Allowing ±0.05 units for decimal rounding leaves each decision unchanged. The three contrasts share both a group and a control. They cannot estimate individual errors, uncertainty across people or an optimal exercise duration.

## Now compare with fasting

For an independent check on interpretation we read only the horizontal group mean bars in figures 1 and 2. The approximate means are in the same units as above. The article gives the contrasts in text. It does not print each of these mean changes to this precision.

| Condition | Glucose, figure | Glucose, model | Insulin, figure | Insulin, model |
| --- | ---: | ---: | ---: | ---: |
| Sitting | +5.1 | +47.0 | +6.3 | +47.3 |
| 1 minute | −9.0 | +44.9 | +4.5 | +46.8 |
| 3 minutes | −13.5 | +42.7 | +3.4 | +45.7 |
| 10 minutes | −5.0 | +36.9 | +5.2 | +40.5 |

At ten minutes of exercise, the contrast with sitting came within 0.2 mg/dL while the change relative to fasting was off by roughly **42 mg/dL**. Subtracting two large errors can make the difference look accurate. This exercise cannot validate the meal response, time of peak, insulin dynamics, values between draws, glycosuria or a person's response. Do not interpret a screen value as a clinical forecast.

## Sensitivity, extraction and next test

| Assumption varied alone | Glucose contrast MAE | Insulin contrast MAE |
| --- | ---: | ---: |
| Main run | 8.70 | 2.74 |
| 90 steps/min | 9.05 | 2.61 |
| 110 steps/min | 8.80 | 2.87 |
| Eat in 5 minutes | 8.69 | 2.70 |
| Glycemic index 0.50 | 8.77 | 2.68 |
| Glycemic index 0.80 | 8.73 | 2.80 |

We fitted a straight line through the labelled tick coordinates, then sampled the mean bar positions in the original 656-pixel-wide images. The 80-pixel mean bars are distinguishable from the 40-pixel deviation caps. We did not extract individual points. We moved every tick by −1, 0 or +1 pixel and each mean by ±1 pixel. In each combination the two compared means shared the same axis calibration. The envelope covers the printed differences allowing for their last decimal. The calculation quantifies chart-reading sensitivity only. The paper's negative parenthetical values were not interpreted as standard errors or used to infer paired intervals.

The next independent experiment needs seated and active visits with **serial** measurements, recorded meal timing, reference plasma glucose and insulin, and actual cadence. First evaluate the seated meal alone. Then test whether an exercise term fitted on other participants improves absolute changes as well as within-person differences. A three-point curve fitted to these contrasts could not distinguish delayed absorption from altered uptake, hepatic output or hormonal feedback.

## Reproduce

The numerical transformations are adapted from Moore et al., figures 1–2 and results sections 3.1–3.2, © 2024 The Society of Chinese Scholars on Exercise Physiology and Fitness, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The following commands use Node 24 and Python 3.12+ from the repository root. The first two checks run without source downloads. To verify the extraction, use Pillow 11.1.0 and set `work` to a private directory outside the repository. All three downloads must match the embedded digests.

```sh
node tools/evidence/meal_stairs_prior.cjs --check
python tools/evidence/meal_stairs.py --check
base=https://pmc-oa-opendata.s3.amazonaws.com/PMC10987319.1
for name in PMC10987319.1.xml gr1.jpg gr2.jpg
do
  curl -fLsS "$base/$name" -o "$work/$name"
done
python tools/evidence/meal_stairs.py --check --source "$work"
```

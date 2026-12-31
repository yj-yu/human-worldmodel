# Does yesterday's breakfast improve today's pulse forecast?

A previous breakfast reduced average error by **0.38 beats/min** for repeated shakes at one site. A correction using all past breakfasts also helped there. It failed our transfer criterion at two other sites. A second finding helps explain why results from standardized meals can be hard to interpret. **The position of a day within a five-day cycle identified the shake with 91% accuracy** when each person counted equally. Adding food information after accounting for this schedule had little effect on error.

This is a retrospective model comparison. Relevant prior studies in the repository used the same sources. The plans record what was known before each analysis. The models forecast wrist or ECG-derived rates when a meal starts. They cannot separate a causal meal effect from activity, circadian patterns or participant selection.

| Decision | Dated repository record | Analysis | Aggregates |
|---|---|---|---|
| Lab response and dose | [fc02ee7b](https://github.com/yj-yu/human-worldmodel/blob/fc02ee7b/tools/evidence/MEAL_FLOW_PLAN.md) | [Laboratory transfer](MEAL_FLOW.md) | [Flow](meal_flow_results.json) |
| First held-person study | [fc02ee7b](https://github.com/yj-yu/human-worldmodel/blob/fc02ee7b/tools/evidence/MEAL_HEART_PLAN.md) | [Screen](meal_heart_data.py), [estimators](meal_heart_model.py), [scores](meal_heart.py) | [Heart rate](meal_heart_results.json) |
| Recipe and person specificity | [f7f94576](https://github.com/yj-yu/human-worldmodel/blob/f7f94576/tools/evidence/MEAL_MEMORY_PLAN.md) | [History assignments](meal_heart_memory.py) | [Memory](meal_heart_memory_results.json) |
| External transfer and study order | [881a23da](https://github.com/yj-yu/human-worldmodel/blob/881a23da/tools/evidence/MEAL_HEART_TRANSFER_PLAN.md) | [Readers](meal_heart_transfer_data.py), [transfer](meal_heart_transfer.py) | [External and order results](meal_heart_transfer.json) |

[Follow-up with a pulse reading 30 minutes after the start](MEAL_INNOVATION.md)

## Forecast supplied at the recorded start

A complete plan specifies one of four [CGMacros](https://doi.org/10.13026/3z8q-x658) shakes (268, 448, 608 or 712 kcal). Use the median heart rate during the preceding 15 minutes and the local clock's sine and cosine. Predict changes to the median in each ten-minute window ending 30, 60, 90 and 120 minutes after the start. Use at least two thirds valid minutes per window. Exclude other food in [−180,+120] min. Confirmed intake and later data completeness are retrospective inclusion rules. Predictors never use future pulse, achieved activity, subsequent glucose or meal images.

There were 436 breakfasts in 45 minute tables. Exclude 82 outside the selected recipe set, 79 with missing or ambiguous intake, three with another food event, 23 lacking baseline and 21 lacking at least one target after a valid baseline. **228 meals in 34 people** remain. We require an explicit 100 in the consumption column. Some files use a different apparent scale. Missingness can select people and mornings. Counts by energy in increasing order are 53, 60, 55 and 60. The pre-meal mean with equal person weight was 85.64 bpm. Average changes were +1.05, +2.60, +2.69 and +2.32 bpm.

Hold out all meals of one person at a time. Average absolute error over horizons, then meals, then people. Calculate 95% percentile intervals on differences by resampling people 10,000 times with fixed predictions. Intervals condition on trained models and shared folds. No multiple-comparison adjustment or formal clinical threshold is implied. Negative differences favor the first method.

## Results for a new person

| Model | 30 min | 60 min | 90 min | 120 min | Overall MAE in bpm |
|---|---:|---:|---:|---:|---:|
| Carry the baseline | 7.05 | 9.19 | 10.14 | 10.43 | 9.20 |
| Laboratory curve, time only | 8.36 | 9.43 | 10.32 | 10.68 | 9.69 |
| Laboratory curve, energy and time | 8.94 | 9.78 | 10.48 | 10.81 | 10.00 |
| Training mean change | 7.22 | 9.15 | 10.24 | 10.63 | 9.31 |
| Ridge, baseline and clock | 6.93 | 8.25 | 9.36 | 9.77 | 8.57 |
| Ridge, also energy and macros | 6.82 | 8.10 | 8.92 | 9.53 | 8.34 |
| Gaussian kernel ridge, full | 6.88 | 8.55 | 9.31 | 9.87 | 8.65 |
| Neural ensemble, baseline and clock | 6.92 | 8.32 | 9.02 | 9.60 | 8.46 |
| Neural ensemble, full | 6.90 | 8.25 | 8.70 | 9.64 | 8.37 |

| Four planned comparisons | Difference in MAE | Interval | People helped |
|---|---:|---:|---:|
| Laboratory dose curve minus carry | +0.80 | +0.11 to +1.49 | 11/34 |
| Food ridge minus baseline and clock ridge | −0.23 | −0.46 to −0.02 | 20/34 |
| Full neural minus food ridge | +0.03 | −0.13 to +0.20 | 18/34 |
| Previous residual plus food ridge minus food ridge, repeated meals only | −0.38 | −0.61 to −0.15 | 23/31 |

The laboratory dose curve predicts a rise at every time. Across person-balanced targets only 51.1% rose. This yielded +3.60 bpm mean bias. Changing assumed eating duration from 10 minutes to 0, 5 or 20 gave 9.94–10.01 bpm MAE. The food ridge and neural ensemble got the sign of change right 64.9% and 66.0% of the time. The context-only ridge retained 62.1%. Mean changes after the 712 kcal shake minus those after 268 kcal were +3.54, +2.11, +3.19 and +4.25 bpm in 31 people with both. The corresponding laboratory predictions were +7.35, +7.99, +6.81 and +5.56 bpm. Fat and carbohydrate changed together.

**Neural training.** Each of five seeds per fold starts an 8-unit tanh model with four outputs. The full model receives baseline, clock and the recorded energy, carbohydrate, protein and fat. We use standardized inputs, training-only centered and scaled responses, equal participant weights, and analytical gradients. With the planned limit of 300 L-BFGS iterations, only 12 of 170 full models and one of 170 context models reported convergence. We retained these scores and [reran the same starts](meal_heart_long.py) at up to 3,000 iterations. All 340 converged. The [full MAE was 8.369 bpm](meal_heart_long.json), +0.026 versus ridge (−0.129 to +0.201). The slopes and hidden units of a four-recipe model have no independent nutrient interpretation.

## What persisted on another morning?

Repeat targets are later visits for the same person and recipe, separated from the initial visit by at least 12 hours. The initial error is the observed change minus the uncorrected prediction. Add a fraction of this error to the new prediction, separately per horizon. We estimated the scalar fraction on training participants only, using an inner set of held-person predictions. The outer training folds gave 0.174–0.233. The [pooled deployment coefficient](meal_heart_fit.json) is 0.1914.

| Method on 102 repeat targets in 31 people | MAE in bpm |
|---|---:|
| Reuse previous absolute pulse | 10.19 |
| Copy previous change | 12.64 |
| Fresh food ridge | 8.73 |
| Fresh food ridge plus learned fraction of previous error | 8.34 |

Using a 30-minute pre-meal median retained 100 pairs. The corresponding memory effect was −0.395 bpm (−0.652 to −0.135). The benefit of adding food descriptors on all 226 eligible mornings became −0.169 bpm (−0.378 to +0.035).

**Follow-up comparisons.** For the same targets, using the same coefficient for the most recent other recipe gave 8.53 bpm MAE. The same-recipe advantage of 0.193 bpm had an interval spanning both signs (−0.559 to +0.140 for same minus other). The same recipe was typically further in the past, 115 versus 33 hours on average. In 460 overlapping pairs of people with shared repeat recipes, holding both people out and correctly assigning the earlier errors beat swapping them in 329 pairs, with four ties. MAE averaged 8.40 versus 8.91. The pairs are dependent.

Using the mean residual over **all** eligible prior breakfasts extended coverage to 194 mornings in 32 people. The new coefficient, [0.2672 pooled](meal_heart_memory_fit.json), uses inner held-person errors on all such histories. The result was 8.23 versus 8.57 bpm (−0.34, −0.58 to −0.11). Among the 92 mornings with a recipe new to the person the difference was −0.23 (−0.58 to +0.13). Across 102 repeats it was −0.44 (−0.63 to −0.25). These subgroups are exploratory.

## Why shuffling was insufficient

We shuffled entire ingredient vectors within each person 999 times. None of the refitted models matched 8.342 bpm. The permutation mean was 8.620. Yet 31 of 34 first eligible breakfasts were the 448 kcal shake. Each participant's calendar position modulo five days, measured from their first eligible meal, gave 218 correct recipe assignments out of 228 using the other people's most frequent recipe at that position. With equal person weighting this is **91.3%**. A predictor using ordinal position alone reached 73.9%. These checks use order within the retrospectively selected data.

Adding food to a model with baseline, clock and a one-hot day indicator gave −0.034 bpm (−0.096 to +0.018) on 15-minute baselines and +0.059 (−0.051 to +0.230) with 30 minutes. Adding it after an ordinal-position adjustment gave −0.119 (−0.304 to +0.056). Shuffling destroys the schedule as well as the relationship to food. A counterbalanced experiment would be needed to separate the two.

## Does that correction work elsewhere?

We froze both coefficient files and their hashes at [881a23da](https://github.com/yj-yu/human-worldmodel/commit/881a23da). We used 05:00–10:59 local starts with 200–900 kcal estimated by 4, 4 and 9 kcal/g of carbohydrate, protein and fat, respectively. The reader groups items in the first five minutes, enforces the isolation rule and uses median minutes with at least 18 readings. At Brno we recomputed rates from consecutive same-day ECG detections at the later beat across 613 files. At Duke we used wrist rates. One of 16 Duke directories lacked a usable food schema. The two sites contributed 249 and 58 eligible morning groups before sensor coverage. We lost 32 and 17 to baseline coverage, then 12 and five to later gaps.

| Site | People / mornings | Carry MAE | Context MAE | Food MAE | Food minus context, 95% interval |
|---|---:|---:|---:|---:|---:|
| Brno | 50 / 205 | 18.05 | 15.67 | 15.84 | +0.17 [−0.20, +0.55] |
| Duke | 12 / 36 | 10.87 | 10.04 | 9.13 | −0.91 [−1.45, −0.32] |

Only 23 Brno and two Duke mornings were simultaneously within all four marginal ranges for the training recipes. Neither being inside those ranges nor being called a breakfast makes the interventions equivalent. In the all-day stress test the breakfast context model was **worse** than baseline persistence by 3.06 and 4.04 bpm. Using the breakfast equation at arbitrary times of day would be especially misleading.

| With prior mornings in session | People / mornings | No memory | Mean-history correction | Change in MAE | Interval |
|---|---:|---:|---:|---:|---:|
| Brno | 40 / 151 | 13.17 | 13.34 | +0.175 | −0.511 to +0.860 |
| Duke | 7 / 24 | 8.47 | 8.35 | −0.119 | −0.493 to +0.198 |

Removing one person at a time gave differences from +0.05 to +0.33 bpm and −0.22 to +0.05 respectively. The history effect retained opposite signs with the narrower energy range, 30-minute baseline and at least 30 readings per minute. The **primary transfer criterion failed**. Changes in sensor, setting, participant mix, activity and diet remain entangled. No claim that calorie input or memory alone causes greater accuracy across settings is warranted.

## Reproduce

Keep originals outside the checkout. Install Python 3.12, NumPy 2.5.5, SciPy 1.18.1 and pandas 3.1.2. Use the original CGMacros `CGMacros_dateshifted365.zip`, a folder containing `but-cgm/SHA256SUMS.txt` with meal and HR files in the release structure, and a BIG IDEAs directory containing `SHA256SUMS.txt` and the original HR and food CSVs. Readers verify SHA-256. Set `CGM` to the zip file, `BRNO` to the folder containing `but-cgm`, and `DUKE` to the BIG IDEAs directory.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
python -m tools.evidence.meal_flow --check
python -m tools.evidence.meal_heart "$CGM" --check
python -m tools.evidence.meal_heart_long "$CGM" --check
python -m tools.evidence.meal_heart_memory "$CGM" --check
python -m tools.evidence.meal_heart_verify "$CGM"
python -m tools.evidence.meal_heart_transfer "$CGM" "$BRNO" "$DUKE" --check
python -m pytest -q tests/test_meal_heart.py
```

Omit `--check` to regenerate the corresponding files. The transfer script only uses the specified frozen coefficients. Exact neural optimizer trajectories can change with numerical libraries and hardware. The [independent verification](meal_heart_verify.py) reads the zip using pandas, solves augmented least squares with an intercept, rebuilds inner and outer folds and reproduces the coefficients, repeated-meal comparisons, all-history gains and resampling intervals. The [tests](../../tests/test_meal_heart.py) use synthetic timelines and check derivatives, assignment, eligibility, sensor edges and temporal leakage.

## Sources and reuse

- Gutierrez-Osuna, Kerr, Mortazavi and Das, [CGMacros 1.0.0](https://doi.org/10.13026/3z8q-x658), 2025. [Study description](https://doi.org/10.1038/s41597-025-05851-7). CGMacros-derived analyses, model parameters and results here are for noncommercial research under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
- Saclova, Nemcova, Goldschmidt, Kralik, Chlibkova, Smital, Smisek and Hubalek, [BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Cho, Kim, Bent and Dunn, [BIG IDEAs 1.1.3](https://doi.org/10.13026/aw6y-fc44), [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/).
- [PhysioNet](https://doi.org/10.1161/01.CIR.101.23.e215). We screened episodes, converted pulse timing, grouped meals, trained predictors and calculated aggregate errors. We distribute no individual measurements or images here. No endorsement is implied.

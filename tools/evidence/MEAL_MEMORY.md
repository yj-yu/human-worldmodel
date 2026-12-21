# Does the model need the right person's earlier meals?

[Plan before fitting](https://github.com/yj-yu/human-worldmodel/blob/adfb5946fddcc5b4b69bba1b9ebd90151bfc15c6/tools/evidence/MEAL_MEMORY_PROTOCOL.md) · [Population filter](FOOD_TRANSFER.md) · [All aggregate results](meal_memory_results.json) · [Reproduction](#reproduce)

**A better match to a person's history did not establish accurate predictions of meal differences.** In Brno, learning from the first three eligible meals of the recipient instead of a different person reduced mean absolute error (MAE) by 1.82 mg/dL on the next two-meal difference. Relative to the unadapted model, the reduction was 5.74. Predicting **zero difference** still had slightly lower average error than the personal model. The comparison with other histories changed with the time window. We see no basis for clinical or dietary decisions.

![After three earlier meals personal history helped relative to other histories and the frozen model. Predicting no difference scored slightly better. Other windows and the smaller Duke sample had wide intervals.](meal_memory.svg)

## What the experiment tests

An update can help just by correcting a mismatch between datasets. For example, the frozen response is approximately proportional to available carbohydrate even though it was trained on seven foods near 50 g total carbohydrate. Does fitting on three meals from the **same** person help more than using an equally long history from another person at the same site?

We reanalyzed two public datasets already used here, with a [prespecified primary comparison](MEAL_MEMORY_PROTOCOL.md#primary-comparison). We used the [existing eligibility rules](SENSOR_PROTOCOL.md) at Brno and [the earlier extraction](MEAL_PROTOCOL.md) at Duke. There were 652 eligible meals in 63 recordings from 58 Brno participants, and 150 meals from 14 Duke participants. Each recording's ordered sequence starts with an empty learner. Fiber was unavailable at Brno and set to zero as before. Sensor records describe interstitial glucose. We compared changes at 60 and 120 min from the median in the 15 min before the meal.

We considered a meal complete once the second target would have been received. The eligible starts are more than three hours apart in these selected logs. Earlier labels can inform later predictions under immediate delivery. Eligibility itself conditions on future isolation from other logged intakes and target availability. Brno also requires early sensor coverage carried over from an earlier study. The predictor gets none of the current meal's measurements. Each nutrient vector is supplied as an input. These logs do not tell us whether people actually announced plans in advance.

## The update

Start with the twelve Macros coefficients in the [population study](FOOD_TRANSFER.md#model). Each earlier meal supplies two rows of delayed signals `X` and two measurements of change `y`. We assume the same normalized consumption pulse as before.

- **Scale** estimates one coefficient to adjust the magnitude of the population forecast `m = Xw`.
- **Adaptive** also allows the influence of the three delays and the composition fields to change. We use the [fixed feature scales and penalty](MEAL_MEMORY_PROTOCOL.md#personal-readout). Weighting the two samples equally, we minimize the sum of per-meal mean squared prediction errors divided by 400 plus the sum of squared adjustment coefficients. Scale appears as one of the adaptive features.
- **Population** always uses the original weights. **Local mean** predicts the average of the person's earlier responses at each time. **Zero** predicts no change. Both of the last two predict identical changes for both test meals.

The [browser update](../../src/human_worldmodel/studio3d/assets/hwm_meal_memory.js) changes a small vector of weights and its inverse information matrix. Each incoming label supplies a numerical residual. We can issue a fresh prediction at any point, without using an earlier meal name or searching a catalog. These coefficients change a sensor readout only.

## Primary test

Fit the update on meals 1–3. Give the two test inputs to **the same fitted model**. Compare the predicted difference between the two responses (meal 5 minus meal 4) to the observed difference. Repeat using the update inferred from a different participant's first three meals. For each recipient, evaluate every eligible recording from every other person. Exclude all of the recipient's own recordings. Average errors over recordings within donor, then over donors. Each assignment uses the same amount of training history. For reporting, average the errors over times and recording results within recipient and then recipients equally.

| Model | Difference MAE | 60 min | 120 min | Separate meal MAE | MAE of time-averaged difference |
|---|---:|---:|---:|---:|---:|
| Population | 25.84 | 33.90 | 17.77 | 29.15 | 22.78 |
| Other person's adaptive update | 21.92 | 26.45 | 17.39 | 20.15 | 18.00 |
| Own scale | 20.18 | 23.74 | 16.63 | 17.39 | 16.17 |
| Own adaptive update | 20.10 | 23.41 | 16.80 | 17.12 | 15.97 |
| Local mean | 19.73 | 20.64 | 18.83 | 18.57 | 16.46 |
| Zero | 19.73 | 20.64 | 18.83 | 18.11 | 16.46 |

Brno, 51 people, 56 recordings. All errors are in mg/dL. The per-time columns address the difference. The sign of the time-averaged difference was correct 56.1% of the time for both own update methods and Population. Ties earn half credit.

| Own adaptive minus comparator | Change in difference MAE | Descriptive 95% limits | Recipients improving |
|---|---:|---:|---:|
| Other person's adaptive update, primary | −1.82 | −3.12 to −0.69 | 33/51 |
| Population | −5.74 | −8.66 to −3.24 | 42/51 |
| Own scale | −0.08 | −0.25 to +0.09 | 30/51 |
| Zero | +0.37 | −2.02 to +2.55 | 18/51 |

Limits resample recipients 10,000 times with fitted parameters and the donor pool fixed. Donor sets overlap across recipients. These intervals describe variation under limited resampling. They omit uncertainty from selecting these sites, foods, analyses and training procedures.

**Post hoc diagnostic.** A random donor forecast can incur extra error through variability between donors. Averaging their predictions before calculating absolute error can only reduce this donor error by convexity. This alternative uses many more support meals. For the first Brno comparison its MAE was 21.56. The matched model scored 1.45 lower (−2.77 to −0.33). After six meals this difference was +0.36 (−1.15 to +2.02). A possible match can reflect regular dietary choices, logging habits or device effects. We cannot identify a personal physiological trait.

## Other windows and sites

| Earlier meals and cohort | People | Test pairs | Own adaptive | Other adaptive | Own minus other [limits] | Zero difference |
|---|---:|---:|---:|---:|---:|---:|
| 6 in Brno | 43 | 48 | 25.81 | 25.94 | −0.13 [−1.61, +1.49] | 25.17 |
| 3 at Duke | 9 | 9 | 24.29 | 26.26 | −1.97 [−7.03, +1.46] | 24.56 |
| 6 at Duke | 9 | 9 | 36.00 | 38.38 | −2.39 [−7.49, +3.74] | 30.44 |

These comparisons change the targets and sometimes the sample. They cannot show that longer histories help or hurt. The strength of the primary result was absent after six Brno meals. The Duke estimates are especially uncertain.

We also issued new predictions before **every** eligible meal with an available history. One task evaluates just the next meal. A second task predicts a pair at once, using the completed history strictly before both meals. Overlapping pairs can reuse a target. In the table each meal or pair contributes to the mean for that person, and each person contributes one mean. These comparisons omit donor predictions.

| Task | People | Forecasts | Population | Scale | Adaptive | Local mean | Zero |
|---|---:|---:|---:|---:|---:|---:|---:|
| Brno, single | 58 | 589 | 30.92 | 18.72 | 18.36 | 19.51 | 17.87 |
| Brno, difference | 56 | 526 | 29.74 | 25.25 | 25.12 | 23.72 | 23.72 |
| Duke, single | 13 | 136 | 25.90 | 23.00 | 22.75 | 29.18 | 30.56 |
| Duke, difference | 11 | 123 | 35.24 | 33.44 | 33.29 | 34.56 | 34.56 |

A prospective study would give each person randomized, repeated food pairs with plans recorded in advance and objective timing. It would evaluate the rule against the same-person history, a cohort update, a mismatched history and a zero difference before considering any use. Even an improvement in both errors would leave causal effects and internal transport unvalidated.

## Reproduce

Use Python 3.12, NumPy 2.5.5 and Node 24. The [reader](meal_memory.py) uses the existing release checks. Keep the working directory outside the repository. Omit `--download` for later offline checks. Omitting `--check` regenerates the aggregate report, figure and the small in-app evidence table.

```sh
work=$(mktemp -d)
python tools/evidence/meal_memory_study.py "$work/brno" "$work/duke" --download --check
python tools/evidence/meal_memory_verify.py "$work/brno" "$work/duke"
python -m pytest -q tests/test_meal_memory.py
```

The [numerical checks](meal_memory_verify.py) compare a fresh augmented least-squares fit with recursive updates across 589 Brno and 136 Duke nonempty training prefixes followed by a meal. We independently recalculate donor scores with a matrix of weights. Maximum discrepancies were below 6 × 10⁻¹¹, including rounded aggregates. Reversing the order of completed training rows gives the same fit within tolerance. Replacing unseen targets cannot change either issued forecast. [Synthetic tests](../../tests/test_meal_memory.py) also exercise delayed delivery out of order, equal-time availability, invalid fields and exclusion of other recordings of the same participant.

Šaclová et al., [Brno University of Technology Continuous Glycaemia, ECG, Activity and Food Intake Database (BUT CGM), v1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Cho, Kim, Bent and Dunn, [BIG IDEAs Lab Glycemic Variability and Wearable Device Data v1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). Population estimates derive from [Wu et al.](https://doi.org/10.1038/s41591-025-03719-2), Stanford. We selected recordings, aligned measurements, fitted updates and compiled aggregate errors. These are our analyses. No participant records or local fitted models are released.

# Predicting a difference between two unfamiliar foods

[Analysis plan fixed before fitting](https://github.com/yj-yu/human-worldmodel/blob/6319befb5dbff65dd2495b682d9b1a95be314a7a/tools/evidence/FOOD_TRANSFER_PROTOCOL.md) · [Aggregate results](food_transfer_results.json) · [Related repeat experiment](MEAL_REPEATS.md) · [Reproduce](#reproduce)

**The extra nutrition fields helped predict differences between familiar foods. We could not establish a benefit for unfamiliar foods.** In the primary test the mean absolute error (MAE) of the predicted difference increased by 0.41 mg/dL after adding more label information. The descriptive interval ranged from −0.24 to +1.10. Only 15 of 36 people had lower error. For exactly the same test pairs, allowing the training population to eat both foods changed the estimate to −1.43 (−2.34 to −0.53).

When modeling interventions we need to distinguish a new **person** from a new **action**. A training split by participant alone can leave every test recipe in the training data. Even with no explicit food ID, the numerical composition can distinguish all seven recipes in this study.

![Three comparisons with and without the target foods, plus a check with training size fixed and a sensitivity to deleting one food](food_transfer.svg)

## Inputs and evaluation

This is an exploratory follow-up. Outcomes had already been examined in earlier studies here. We [specified](FOOD_TRANSFER_PROTOCOL.md) one primary contrast, a set of sensitivity analyses and implementation checks. The analysis fixing training size at five foods across overlap conditions was added **after** seeing the primary result.

- From [Wu et al.](https://doi.org/10.1038/s41591-025-03719-2), we used the [Stanford CGM download](https://cgmdb.stanford.edu/data/) and Table S6. The CGM release includes 38 IDs and 588 smoothed curves. The subset with one of the seven plain foods and a label of 1 or 2 has 367 curves. We used exactly the [previous selection](meal_repeats_data.py). The 278 test pairs came from 36 people with two or more complete repeated foods. A curve can contribute to several pairs. The published study included more participants.
- For each test person and pair, **exclude all curves of that person and both foods** from training. Fit with the remaining five recipes. Use each of the two held-out nutrient vectors independently. No prior observation from the person enters either prediction. A second split omits only the test person, keeping up to seven recipes in training. Smoothing in a released target curve can include its later values. We exclude the entire curve and its baseline.
- Predict the change in interstitial glucose at 15, 30, …, 120 minutes relative to the median at −15, −10, −5 min. Score the difference between foods on label 2 in a fixed alphabetical order. The chronological order of all tests is unknown. Compute absolute error at each sample, average over time and pairs within person, then over people. For the separate meal errors average over both members of each pair with identical weighting. Direction agreement compares signs after averaging over time, awarding half credit for a tie.
- Descriptive intervals use 10,000 bootstrap samples of participants, with the models and the seven recipes fixed. This omits variability from fitting and new foods. It also omits model selection uncertainty. Results describe this small release and these recipes.

## Model

The [browser](../../src/human_worldmodel/studio3d/assets/hwm_food_filter.js) steps forward a minute at a time. The input is the fraction consumed during that minute times a nutrient vector. Several foods can contribute simultaneously. Past consumption persists in the current state. A change to a future decision has no effect on the previous outputs. No food name enters the numerical model. The [training implementation](food_transfer.py) uses the equivalent convolution for a preset intake rate shared across meals.

Each input drives three filters. A unit impulse at minute 0 has value `(t/τ)² exp(2 − 2t/τ)` for `t ≥ 0` with a peak at 20, 50 or 105 min. At every sample time we take a single linear combination of these delayed signals. The regularized fit gives equal weight to each training person and, within them, to each food with at least one complete repetition. It averages repetitions before minimizing squared error for individual responses. The [protocol](FOOD_TRANSFER_PROTOCOL.md#fitting) specifies penalties and the exact features.

| Input | What changes in the predictor |
|---|---|
| Total | Grams of total carbohydrate divided by 50 |
| Available | Subtract fiber before dividing by 50 |
| Macros | Add scaled fat, protein and fiber ratios to Available |
| Label | Add a sugar ratio to Macros |
| Index | Multiply Available by the glucose-reference glycemic index divided by 65 |

The first four methods require only nutrient fields. **Index uses additional response information** from Table S6. Index values are on a glucose = 100 scale. No index is derived from a held-out outcome here. The supplement reports 49.916–50.001 g total carbohydrate across recipes but 0.603–20.153 g fiber. The resulting fit has almost no information on how people respond to a change in the size of the meal. The linearity of the dose effect and the rate of eating are imposed by the model.

## Main results

| Predictor | Both foods excluded | Both foods available | Separate meal MAE¹ | Mean difference error¹ ² | Direction agreement¹ |
|---|---:|---:|---:|---:|---:|
| Zero change | 22.49 | 22.49 | 27.32 | 16.20 | 50.0% |
| Training average | 22.49 | 22.49 | 20.78 | 16.20 | 50.0% |
| Total | 22.50 | 22.50 | 20.91 | 16.21 | 36.3% |
| Available | 22.19 | 22.14 | 20.38 | 15.95 | 53.8% |
| Macros | 23.04 | 21.63 | 20.73 | 17.41 | 49.4% |
| Label | 22.60 | 20.71 | 20.27 | 16.85 | 50.3% |
| Index | 21.28 | 21.33 | 19.89 | 14.42 | 64.5% |
| World physiology | 22.26 | 22.26 | 20.35 | 16.01 | 49.4% |
| Paired GRU | 22.68 | 22.68 | 21.50 | 16.61 | 35.5% |
| Known-food mean | — | 20.52 | — | — | — |

All errors in mg/dL. The first two columns are MAE of the two-food difference. ¹ Uses the primary split. ² MAE of the signed difference averaged over time. Near-zero differences can produce unstable signs. Total predicted only 0.014 mg/dL absolute difference on average, compared to 22.49 observed. The observed difference includes daily and sensor variation.

The frozen comparators use a common hypothetical context. [World physiology](food_transfer_fixed.py) starts at 08:00 with a 72 kg body and 90 mg/dL circulating glucose. [The GRU](ROLLOUT.md) starts with 24 synthetic five-minute bins of 90 mg/dL and 60 bpm and sees one nutrient input in the first future bin. Neither recipe set triggered dose clipping. We compare only the response to nutrient fields. This evaluation cannot measure the GRU's ability to use individual history or validate the physiology solver against blood samples. The known-food mean uses independent per-recipe averages from other people and reproduces the [repeat study](MEAL_REPEATS.md#primary-result).

With both foods excluded, Label slightly reduced separate meal MAE relative to Available (−0.11) while increasing difference MAE (+0.41). Index reduced difference MAE by 0.91 (−2.24 to +0.45), with 23/36 participants improving. These data do not establish superiority of a method or clinical value.

## Robustness and transfer

Changing the target to label 1 gave a Label minus Available change of −0.30 (−0.86 to +0.27). Targeting the average of both labels gave +0.15 (−0.46 to +0.77). In seven reruns, removing a recipe from both training and testing before withholding two more foods gave changes from −0.73 (bread removed) to +1.50 (berries removed). These experiments also change the test pairs.

**Post hoc check.** The primary exclusion reduced training from seven to five foods. To keep this count fixed, we evaluated every five-food subset in other participants. For each test pair, one such subset contains neither test food, ten contain one and ten contain both. We averaged **losses** across subsets within each pair. We never averaged forecasts from different fits.

| Number of test foods in training | Available | Label | Label minus Available | Improved |
|---|---:|---:|---:|---:|
| 0 | 22.19 | 22.60 | +0.41 [−0.24, +1.10] | 15/36 |
| 1 | 22.16 | 21.69 | −0.46 [−1.12, +0.22] | 21/36 |
| 2 | 22.11 | 20.59 | −1.53 [−2.52, −0.55] | 26/36 |

The difference in the Label minus Available comparison between zero and two shared foods was **+1.94 mg/dL** (+1.06 to +2.90). This comparison keeps the same test pairs, people and number of training recipes. The training records and information about nutrient ratios still differ. Each interval conditions on this specific menu. A stronger design would sample many independently chosen recipes and randomize doses, preparation and repeat order.

**Hall breakfasts.** We transferred the full seven-food weights without refitting to 16 people with 24 pairs in [Hall S6](https://doi.org/10.1371/journal.pbio.2005143.s015) using [S5 nutrients](https://doi.org/10.1371/journal.pbio.2005143.s009). This is another Stanford study. We could not check whether participants overlap. Label reduced separate meal MAE from 18.29 to 17.03, but the difference MAE changed from 20.71 to 20.85 (+0.14, −0.78 to +1.04). Macros scored 20.50, world physiology 20.87, GRU 20.99, training average 21.31 and Total 21.35. All except Total and the constant comparators agreed on direction 64.6% of the time with the observed mean differences.

**Duke meal logs.** We used [150 isolated events in 14 people](MEAL_LEARNING.md#first-external-test-on-duke-meal-logs) with four nutrients and four target times (15, 30, 60, 120 min). Only separate responses can be scored. MAE was 17.57 for world physiology, 19.27 for Macros, 19.87 for the training average, 20.09 for Total, 20.40 for Available and 22.23 for zero change. Macros reduced MAE by 1.12 versus Available (−2.24 to −0.30). Conditioning on a gap between recorded meals and trusting self-logged nutrient quantities limit this comparison.

The filters have only predictive meaning. The states cannot be interpreted as absorbed mass, insulin, urine glucose, a personal safety limit or a causal effect. Doses outside the narrow support, splitting a meal over time, multiple meals, changes to physical activity and mixed conditions would all need new tests. The application keeps these research readouts separate from the organ model.

## Reproduce

Use Python 3.12, NumPy 2.5.5, SciPy 1.18.1, openpyxl 3.1.5 and Node 24. Raw files belong in a private directory outside the repository. See the [protocol](FOOD_TRANSFER_PROTOCOL.md#samples) for release versions and extraction. Drop `--check` from the study command to regenerate the [table](food_transfer_results.json), [figure](food_transfer.svg) and [population weights](../../src/human_worldmodel/studio3d/assets/hwm_food_filter_data.js). Use the [frozen comparator files](https://github.com/yj-yu/human-worldmodel/tree/56b4ec18225654fa737ed6fe469d477c20cf5296/src/human_worldmodel/studio3d/assets) for future reruns if the live models change.

```sh
work=$(mktemp -d)
curl -fsSL https://web.stanford.edu/group/genetics/cgmdb/data/data_cgm.csv -o "$work/wu.csv"
curl -fsSL https://pmc-oa-opendata.s3.amazonaws.com/PMC12283382.1/41591_2025_3719_MOESM3_ESM.xlsx -o "$work/wu.xlsx"
curl -fsSL https://ndownloader.figshare.com/files/12486680 -o "$work/hall.tsv"
python tools/evidence/meal_external.py "$work/duke" --download --check
python tools/evidence/food_transfer_study.py "$work/wu.csv" "$work/wu.xlsx" "$work/hall.tsv" "$work/duke" --check
python tools/evidence/food_transfer_verify.py "$work/wu.csv" "$work/wu.xlsx" "$work/hall.tsv" "$work/duke"
python -m pytest -q tests/test_food_transfer.py
```

The [independent numerical check](food_transfer_verify.py) used augmented least squares on person-level blocks for 1,947 training comparisons, including reused fits. We also recomputed the matched comparison by looping over eligible subsets. Replacing the held-out labels before fitting never changed the fitted parameters. The browser code checked 20,102 curves, plus 50 generated schedules at each minute. Maximum discrepancies versus the estimates and rounded aggregates were below 6 × 10⁻¹¹. The [tests](../../tests/test_food_transfer.py) cover shifting, splitting, superposition, resuming, partial intake, hidden labels, changing the order of foods and the response to no food. These are software checks.

Wu et al., Nature Medicine 2025 and Stanford Continuous Glucose Monitoring Database, CGM file and Table S6 accessed 21 December 2026. Hall et al., PLOS Biology 2018, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Cho, Kim, Bent and Dunn, [BIG IDEAs Lab Glycemic Variability and Wearable Device Data v1.1.3](https://doi.org/10.13026/aw6y-fc44), [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). We selected curves, calculated differences and fitted models. We publish aggregate scores and population coefficients. No participant records are included. The source authors have not evaluated these analyses.

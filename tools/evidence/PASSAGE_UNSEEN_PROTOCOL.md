# Can a sensor state help on both a new person and an unseen drink?

**Exploratory continuation after the previous checks.** The [recalibration study](PASSAGE_ADAPT_PROTOCOL.md) used the same four drinks in training and evaluation. We have seen that direct fitting can outperform those templates, and that an imported response can lose to them. We now ask whether the state helps when the test composition is absent. We fix comparisons before running this split. This is a stress test within a repeatedly used cohort, without independent registration. No model is chosen for deployment.

## Leave two things out together

Keep all 264 matched breakfasts in 34 participants from the [guarded CGMacros analysis](PASSAGE_DEVICES_PROTOCOL.md). For each test person i and test composition k, remove **every** row of person i and **every** row with composition k from training. One fit predicts every test encounter in cell (i,k). Hold out both in every comparison, even for models unaware of composition. A training person receives one total vote, divided over eligible training breakfasts. One device supplies both training examples and the test features. The other device is used for scoring only in the cross comparison. Repeat with devices swapped. Keep the same issue, 15-minute gap, origin, +15 reference and forecast horizons ending at +35 through +60.

Use a linear readout at each of the six time points, on change divided by 25, with penalty 0.01 on the sum of squared non-intercept coefficients, as in [the previous protocol](PASSAGE_ADAPT_PROTOCOL.md). Do not use recipe indicators, IDs, occasion number, later meals, or any held-out parameters. Use only these terms.

- **Average** has the intercept alone.
- **Meal** adds carbohydrate, fat and protein grams divided by 50, 20 and 25.
- **State** has the intercept, latest reading centered at 110 and divided by 25, the +15 change from the last premeal bin divided by 20 and the change between +10 and +15 divided by 10.
- **Level and meal** has the meal terms and the first two sensor terms.
- **Joint** includes all three meal and three sensor terms with an intercept.

All four drinks are variants around a single reference. When a held-out nutrient is constant among training drinks, the penalized slope should be zero. When the reference is held out, the three remaining compositions occupy an affine plane. Report this limitation explicitly. This split cannot demonstrate causal nutrient effects or identify arbitrary dose response surfaces.

## Test a within-person difference too

With two eligible encounters for the same held-out drink in one held-out person, pair the first and second in recorded order. Keep only cells with exactly two eligible starts. Both forecasts in the difference must come from the same fit. Predict second minus first for each device's change trajectory. This removes all constant person and drink terms, including any average response. The **primary contrast** is crossed mean squared error for the joint forecast minus that of meal alone on **individual starts**. The central secondary contrast is the same comparison on **paired differences**. A meal-only predictor must give exactly zero difference in a repeat pair.

Keep the [original weighting and error convention](PASSAGE_DEVICES_PROTOCOL.md), averaging over eligible pairs within each participant for the repeated outcome. Report RMSE, MAE, paired MSE differences versus the meal and state models, the incremental slope contrast and the average alone, participants improved, each sensor direction, pooled same and crossed summaries, and joint minus meal on starts by held-out composition. Use 10,000 paired resamples of fixed predictions by participant with NumPy default_rng seed 38151. The 2.5 and 97.5 percentiles omit dependence between training folds and uncertainty about the composition universe. Report the primary difference after omitting any one evaluation participant. All diagnostics are descriptive. Check chronological pairing, repeated observations, constant nutrient features and invariance to excluded labels.

Use only the licensed, externally held [CGMacros 1.0.0](https://doi.org/10.13026/3z8q-x658) release for noncommercial research. Adaptations retain [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Keep records, participant-level predictions, identifiers and coefficients private. Only methods and group statistics are released.

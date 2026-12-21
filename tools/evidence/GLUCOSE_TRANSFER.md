# A glucose reading can help a forecast without explaining a change of action

[Protocol before this analysis](https://github.com/yj-yu/human-worldmodel/blob/82b5c719dd1de5f3bf9f44c8420c294d11c9d3e8/tools/evidence/GLUCOSE_TRANSFER_PROTOCOL.md) · [First update experiment](GLUCOSE_UPDATE.md) · [Complete tables](glucose_transfer_results.json) · [Reproduce](#reproduction-and-credit)

**A smaller glucose error after an observation did not carry over to better predictions of how breakfast or exercise changed the response to a drink.** We tested two distinct uses of a glucose measurement in a small crossover.

* During a visit, updating only the concentration response left every gram of estimated glucose appearance unchanged. It reduced glucose mean absolute error (MAE) by 0.62 mg/dL versus updating both transit and response after one reading. After a second reading that comparison reversed.
* Across visits, we used two glucose readings from one condition to predict **two other conditions** in the same person. Predicting each condition from the other participants' mean, without using the reference visit, had smaller mean errors for both the glucose and appearance contrasts than the personalized updates. The linear update changed predicted glucose contrasts by 6.63 mg/dL on average and made the contrast error 2.11 mg/dL larger.

![Sensitivity of the two predictions to one reading, followed by observed and predicted effects of breakfast and exercise on two different visits](glucose_transfer.svg)

A shows slopes of model outputs with respect to one observation. B compares signed differences averaged over the full two hours. The figure uses **mg/min** for appearance to make small changes legible. The tables below use **g/min**. The reported action differences compare measurements under different conditions on different visits. They cannot establish individual causal effects.

Try the [paired 3D experiment](https://yj-yu.github.io/human-worldmodel/#world) with `glucose action comparison baseline 95, 30 min 155, 60 min 147`. It uses all 12 training participants to fit population parameters. The two targets share the same reference information even while you edit their food and cycling histories. Hollow circles show full training means when both histories match a study condition. The fixed evaluation table below the controls comes from the participant-held-out analysis. [Guide in Korean](../../docs/30-glucose-actions.md).

## What we held out

In [Bath 608](https://doi.org/10.15125/bath-00608), 12 active young men each had three visits. A fixed 75 g drink followed breakfast and rest (BR), fasting and cycling (FE), or breakfast and cycling (BE). We use glucose change from the start in mg/dL and tracer-derived appearance of drink glucose in g/min. The targets share measurements. Tracer estimates have their own error. We fitted each model from scratch 12 times, excluding all visits of the test participant. Times are measured from first sip. Every reference is a change from the same visit's baseline.

The separate [Stanford data](https://doi.org/10.1371/journal.pbio.2005143) provide one test of concentration after fasting with assumed rest. We used the 51 complete visits from [S5](https://doi.org/10.1371/journal.pbio.2005143.s014) and [S8](https://doi.org/10.1371/journal.pbio.2005143.s017). The model uses all 12 Bath participants and no fitting at Stanford. Both sources have been examined repeatedly in this project. We selected this question after the [earlier negative result](GLUCOSE_UPDATE.md). All results are exploratory.

## What can a reading change?

The [first model](glucose_update.py) summarized training variation with 12 parameter vectors. Each paired a particular transit model with a particular response model. A glucose observation could change the weight of an entire pair. If the preferred pair had a different appearing fraction, the inferred grams changed too.

Here we cross all 12 transit settings with all 12 response settings. Each row fixes the mixture of delays and the fraction appearing. Each column fixes effective volume and two response coefficients. All 144 pairs evolve separately. Concentration still depends on input from the transit model. Only one experimental quantity changes at a time when comparing updates under a common prior.

| Update rule | What a reading can change |
|---|---|
| Neither | All weights stay at their prior values |
| Both | Weights can move between any two pairs |
| Response only | Redistribute weight within each row, preserving every row sum |
| Transit only | Redistribute weight within each column, preserving every column sum |

For example, if row `i` predicts systemic arrival `Aᵢ(t)` grams and has total weight `rᵢ`, estimated arrival is `Σᵢ rᵢ Aᵢ(t)`. The response-only update preserves `rᵢ`. It therefore preserves arrival, transit, unassigned grams and appearance rate at **every** time for **any** reading sequence. This protects one estimate from revision without making it more accurate. Removing the original correlation also changes the concentration prior. We evaluate each update against its own prior.

The main prior uses equal weights across the grid. The sensitivity analysis puts half the weight back on the original 12 diagonal pairs. The original model uses only that diagonal. The [protocol](GLUCOSE_TRANSFER_PROTOCOL.md) gives the full likelihood, restrictions, measurements and comparisons. Independently combining settings is a modeling assumption. The data do not directly establish all these combinations.

## Within one visit

The first two columns score readings at 40, 50, …, 120 minutes using only minute 30. The next two score 70, 80, …, 120 using minutes 30 and 60. Stanford scores only minute 120 given minute 30. Each cell is MAE with equal weight per person. G denotes glucose change (mg/dL), R denotes rate (g/min).

| Forecast | G, 40–120 | R, 40–120 | G, 70–120 | R, 70–120 | Stanford G |
|---|---:|---:|---:|---:|---:|
| Training mean | 25.07 | 0.1528 | 25.71 | 0.1285 | 25.96 |
| Regularized linear | 22.38 | 0.1534 | 22.65 | 0.1265 | 25.89 |
| Original pairs, prior | 25.74 | 0.1538 | 26.56 | 0.1286 | 27.52 |
| Original pairs, updated | 24.93 | 0.1639 | 22.89 | 0.1325 | 28.00 |
| Original updated G with prior R | 24.93 | 0.1538 | 22.89 | 0.1286 | 28.00 |
| Crossed, prior | 26.23 | 0.1538 | 26.85 | 0.1286 | 27.42 |
| **Crossed, both** | **24.79** | **0.1531** | **21.23** | **0.1269** | **26.56** |
| **Crossed, response only** | **24.17** | **0.1538** | **21.79** | **0.1286** | **25.08** |
| Crossed, transit only | 24.78 | 0.1552 | 23.30 | 0.1245 | 29.11 |
| Half original, prior | 25.96 | 0.1538 | 26.69 | 0.1286 | 27.47 |
| Half original, both | 24.57 | 0.1583 | 21.56 | 0.1277 | 27.28 |
| Half original, response only | 23.69 | 0.1538 | 21.88 | 0.1286 | 25.40 |
| Half original, transit only | 24.80 | 0.1552 | 23.39 | 0.1244 | 29.00 |

Combining the original updated glucose and prior rate in a single row is an output comparison. Those values might have no common state weights. The other mechanistic rows use one weight vector for both targets.

| Crossed, response only minus both | MAE difference | Paired 95% interval | People improved |
|---|---:|---:|---:|
| One reading, G | −0.62 | [−1.05, −0.15] | 9/12 |
| One reading, R | +0.00067 | [−0.00712, +0.00892] | 7/12 |
| Two readings, G | +0.56 | [−0.31, +1.49] | 6/12 |
| Two readings, R | +0.00168 | [−0.01197, +0.01405] | 4/12 |
| Stanford, G | −1.48 | [−2.71, −0.25] | 32/51 |

The primary comparison with one reading looks favorable for glucose. The linear reference still had 1.79 mg/dL lower glucose error. A small mean difference and a majority of people improved can point in opposite directions for the rate. The second reading reduced the **same window's** glucose error by 5.42 mg/dL for both and 4.78 for response only. At Stanford the response-only rule improved glucose MAE relative to its own prior by 2.33 mg/dL (−3.98 to −0.68) and relative to the linear reference by 0.80 (−3.34 to +1.79). Neither rate nor action contrasts could be checked there.

### Which way did the observation move the prediction?

For the unrestricted update, the derivative of the expected output with respect to the reading is the weighted covariance of the output with predicted glucose at minute 30 divided by 15². It follows by differentiating the normalized likelihood. With a fixed row or column marginal, take the weighted mean of the conditional covariances. We evaluated these derivatives at each training condition mean and checked them by finite differences.

For rate, the original slope and the linear slope had opposite signs in 175/324 comparisons (12 folds × 3 conditions × 9 future times). The crossed unrestricted model reduced that count to 74. The response-only rate slope is exactly zero. For glucose the corresponding opposite-sign counts are 61, 12 and 12. These are correlated model comparisons, not 324 independent experiments. The linear direction is an empirical reference with substantial sampling noise.

A second check uses the actual changes to the forecasts. If the prior error was `e` and the revision was `d`, the mean squared error changes by `mean(d²) + 2 mean(e d)`. Only the second term can reduce the squared error. The sign reveals whether a change tended to go against the prior error. Unlike the local slopes, this check includes large observations.

| Update after 30 min | Mean squared revision | Twice mean error × revision | MSE change |
|---|---:|---:|---:|
| Glucose, original | 78.48 | −156.87 | −78.39 |
| Glucose, crossed both | 212.32 | −362.95 | −150.62 |
| Glucose, crossed response only | 224.25 | −379.86 | −155.60 |
| Rate, original | 0.001191 | **+0.004413** | +0.005604 |
| Rate, crossed both | 0.000950 | −0.001560 | −0.000610 |
| Rate, crossed response only | 0 | 0 | 0 |

Units are squared mg/dL or squared g/min. The original rate change tended to **reinforce** its error. A global explanation based only on the size of the update misses the positive cross term. Recombining the same fitted components reversed its sign in these data, which is consistent with sensitivity to the assumed association between the two components. This comparison also changes the glucose prior. It cannot determine the true association in people.

## Can one visit inform two other visits?

We now use the 30- and 60-minute glucose changes from **one reference visit only**. We reuse the resulting distribution over parameters for two other histories of the same held-out person. Both target outcomes and all their measurements stay hidden. Predict both target time series from 10 through 120 minutes. Subtract the predictions and compare to measured differences in the same person at the same times.

| Reference supplied | Target B minus A | Observed mean glucose difference | Observed mean rate difference |
|---|---|---:|---:|
| FE | BE − BR, changed cycling | +12.44 | +0.0604 |
| BR | BE − FE, changed breakfast | +9.32 | +0.0672 |
| BE | FE − BR, changed both | +3.12 | −0.0067 |

The first two rows isolate one change each. We average errors from the two comparisons within each person. The comparison including two changes is secondary. The reference rotates across trial labels and need not have occurred first. The transfer test assumes no calendar order and makes no claim of prospective deployment.

### Single-action comparisons

The first pair of columns scores levels in the two target visits. The second pair scores their within-person difference. All values are MAE. The shared increment adds an identical glucose offset to both predicted means. Its cancellation in the contrast is exact. Linear transfer uses covariance between the reference visit and each target across training people.

| Method | G level | R level | G contrast | R contrast |
|---|---:|---:|---:|---:|
| Zero difference | — | — | 24.32 | 0.0796 |
| **Training means by condition** | **22.21** | **0.1403** | **22.43** | **0.0756** |
| Shared increment | 28.51 | 0.1403 | 22.43 | 0.0756 |
| Linear transfer | 23.43 | 0.1439 | 24.54 | 0.0813 |
| Original pairs, prior | 24.76 | 0.1511 | 23.13 | 0.0764 |
| Original pairs, updated | 24.91 | 0.1624 | 24.02 | 0.0776 |
| Crossed, prior | 24.99 | 0.1511 | 23.10 | 0.0764 |
| Crossed, both | 26.25 | 0.1535 | 23.25 | 0.0775 |
| Crossed, response only | 24.99 | 0.1511 | 23.27 | 0.0764 |
| Crossed, transit only | 24.19 | 0.1451 | 23.32 | 0.0777 |
| Half original, both | 25.99 | 0.1547 | 23.39 | 0.0777 |

For crossed updating of both components the contrast error increases relative to its own prior by 0.15 mg/dL (−0.60 to +0.82, 5/12 improve) and 0.00109 g/min (+0.00041 to +0.00183, 2/12). Compared to the condition means, linear transfer increases contrast error by 2.11 mg/dL (+0.55 to +3.85, 3/12) and 0.00572 g/min (+0.00055 to +0.01148, 4/12). None of the tested personalized updates beats the condition means on the two combined contrasts.

### Where did the error come from?

For breakfast, linear transfer reduces **level** error for appearance from 0.1426 to 0.1288 g/min while increasing **contrast** error from 0.0758 to 0.0805. For cycling, it increases both. Even when differences of group means are about right, estimated differences for a person can get worse.

| Contrast task | Training means G / R | Linear G / R | Crossed both G / R | Crossed response G / R |
|---|---:|---:|---:|---:|
| Cycling | 22.34 / 0.0753 | 25.38 / 0.0821 | 23.34 / 0.0806 | 23.38 / 0.0792 |
| Breakfast | 22.52 / 0.0758 | 23.70 / 0.0805 | 23.15 / 0.0743 | 23.15 / 0.0735 |
| Both changes | 25.15 / 0.0493 | 26.73 / 0.0541 | 24.16 / 0.0512 | 24.09 / 0.0511 |

A mismatch check keeps both target visits and the training fold fixed. Replace each reference with each of the other 11 people's measurements in that condition. For crossed updating of both components this gives single-action contrast errors of 23.45 mg/dL and 0.0768 g/min, versus 23.25 and 0.0775 with correct pairing. For linear transfer the mismatched errors are 23.44 and 0.0765, versus 24.54 and 0.0813 when paired. Donors include training participants. This diagnostic cannot estimate the performance of borrowing a stranger's measurements in a new population.

The mechanism also underestimates the size of the typical action response. With a change of cycling the crossed update of both components predicts an average +0.00393 g/min against the observed +0.06044. With a change of breakfast the same comparison is +0.01246 against +0.06718. That is a reason to avoid treating the fitted weights as personal characteristics or using them as a replacement for the whole-body solver.

## Interpretation and next test

A reading can correct a model's output within a visit. Transferring that correction to a different action requires evidence of persistent, action-specific response. A useful next dataset would repeat **each** condition on new days and include a separately measured oral appearance rate. Within-condition repeats would give a scale for test–retest variability. A prospective analysis should freeze the rules before participant selection, hold out an entire site or dose and score contrasts independently of the absolute levels. One visit per condition cannot separate visit noise, measurement error and stable personal differences.

Intervals here resample the 12 or 51 people as intact units 10,000 times with predictions fixed. They are descriptive percentile intervals. They omit retraining, dependence through overlapping folds, method selection, uncertainty in tracer estimates and the number of comparisons. The Stanford endpoint has no independent tracer or action contrast. A small improvement relative to one model or clock is insufficient to justify clinical, diagnostic or personal use. The project makes no novelty claim.

## Reproduction and credit

Use the [four files and Python setup](TRANSIT.md#reproduction-and-credits) with Node 24. Keep downloads and participant-level intermediates out of version control.

```sh
python tools/evidence/glucose_transfer_study.py "$work" "$work" --check
python tools/evidence/glucose_transfer_verify.py "$work" "$work"
python -m pytest -q tests/test_glucose_transfer.py tests/test_glucose_update.py
```

[Model](glucose_transfer.py) · [Evaluation](glucose_transfer_study.py) · [Independent verification](glucose_transfer_verify.py) · [Browser recurrence](../../src/human_worldmodel/studio3d/assets/hwm_glucose_transfer.js). Remove `--check` to regenerate the [aggregate results](glucose_transfer_results.json), [figure](glucose_transfer.svg) and [browser error table](../../src/human_worldmodel/studio3d/assets/hwm_transfer_data.js). Exact rounding can vary with solver and platform.

The JavaScript check recomputed 9,870 mechanistic forecasts including the within-visit updates, both action targets and all mismatches. It recomputed glucose and appearance scores from future samples, excluding the unsupported Stanford rate. It checked a further 760 with rounded population parameters including an arbitrary history and observation times. Maximum differences across both checks were below 8 × 10⁻¹¹ in weight, 3 × 10⁻¹¹ g/min, 5 × 10⁻⁹ mg/dL and 2 × 10⁻⁹ g. Mass discrepancy and absolute change in preserved transit quantities were below 4 × 10⁻¹³ in the respective units. The test suite also checks ridge transfer with a separate dual solution, conditional derivatives, hidden-visit isolation and timing on synthetic data. These are numerical tests.

Edinburgh et al., University of Bath release 608, and Hall et al., PLOS Biology S5 and S8, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We used selected visits, converted units, computed changes, fitted models and created original aggregate plots. Source authors have not evaluated these findings.

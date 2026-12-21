# Can the model predict the difference between two foods it has never seen?

[Earlier repeat study](MEAL_REPEATS.md) · [Implementation frozen for comparison](https://github.com/yj-yu/human-worldmodel/tree/56b4ec18225654fa737ed6fe469d477c20cf5296)

## Status

Exploratory follow-up to the repeat experiment. All three outcome datasets have been used in this repository. We know that earlier lookup of individual meal responses can hurt the predicted difference. We have also read Table S6 for the composition of seven standardized meals, including its glycemic index column. This plan fixes the new exclusion scheme, state transition, estimators and reporting **before fitting or scoring those models**. No claim of a previously unseen outcome dataset or confirmatory clinical study.

We will predict two distinct responses in the same person. The test removes **both foods and the entire person** before fitting. At test time we give only numerical inputs. A learned model for a changing world must support new amounts, incomplete meals, time shifts and multiple inputs without depending on the list of food names. Our data support only a small test of single meals. Assess more complex schedules with software invariants.

## Samples

- Use the exact files, hashes and [extraction](meal_repeats_data.py) from the [previous plan](MEAL_REPEATS_PROTOCOL.md#files-and-selection). Primary data are [Wu et al.](https://doi.org/10.1038/s41591-025-03719-2), seven standardized foods, labels 1 and 2. All 367 records have eight postmeal glucose changes. The label-2 test uses the same 278 within-person pairs in 36 people as before. The source used smoothing. Withhold both complete labels of the test person from training, for all foods. No sensor history from the test person enters any primary prediction.
- Input composition comes from [Table S6](https://pmc-oa-opendata.s3.amazonaws.com/PMC12283382.1/41591_2025_3719_MOESM3_ESM.xlsx) in Wu et al., SHA-256 `b386e1920bacbe82aea5d3e89f98ea176da9d1063e123167620e46ebd50114b0`. Map the seven rows in order to Pasta, Rice, Potatoes, Grapes, Beans, Berries, Bread. Read total carbohydrate `C`, total fat `F`, total protein `P`, total dietary fiber `B` and total sugars `S` in grams. For one secondary model only, read the glucose-reference glycemic index `I` from this table. A glycemic index already encodes population response information. Treat it separately from label-only inference.
- Transfer to [Hall S6](https://doi.org/10.1371/journal.pbio.2005143.s015) using the 24 eligible pairs in 16 participants from the earlier direction, with [S5 Table](https://doi.org/10.1371/journal.pbio.2005143.s009) nutrients. Add sugar grams for CF, PB and Bar (35.2, 12, 19) to the four values already recorded in [transfer.py](transfer.py). Same institution, possible overlap of participants, no linking. All slopes and weights frozen after training in Wu.
- Also use the unmodified [BIG IDEAs Lab 1.1.3 cohort](MEAL_PROTOCOL.md) and [reader](meal_external.py) from the transfer study. Use only its four nutrient fields and four target times (15, 30, 60, 120 min). There are 150 isolated meals from 14 people. There is no controlled repeat here. Score individual event levels, mean within person then over people. No changes to exclusion rules or calibration. Omit models requiring sugar or GI. Sensor labels and logs are observational.

## A shared state driven by consumption

At an interval's left edge add `u`, a vector of current inputs. Calculate one time step for each of three independent linear filters with peak delays `τ = 20, 50, 105` min. For each input and filter use three coordinates initially zero. With `k=2/τ`, `q=exp(−k)`,

```text
v  = x₀ + u
x₀' = q v
x₁' = q (x₁ + k v)
x₂' = q (x₂ + k x₁ + k² v/2)
z'  = exp(2) x₂' / 2
```

This exact discrete step gives unit peak for a unit impulse. Read all updated `z` with one linear map to predict a **change in interstitial glucose** after that minute. The parallel filters are features with different delays. They have no physiological mass interpretation. Adding the states across filters would count the input multiple times.

Use the simulator's existing `intakeRate` for each meal, divided by its total carbohydrate to obtain the fraction eaten this minute. For studies use the default normalized 46 min pulse starting at time 0 (Gaussian bin weights with center 8, scale 6 min). For any explicit eating duration distribute evenly. The state sees only fractions already eaten with their compositions. Sum overlapping inputs. Identical foods split into proportional portions with the same intake profile must give identical predictions. No measurements or future meals enter the step.

For a complete meal let `D=(C−B)/50` and `r(x,h)=(x−hC)/(x+hC)`. Multiply the following vector by the fraction eaten at each step.

| Model | Vector |
|---|---|
| Total | `[C/50]` |
| Available | `[D]` |
| Macros | `D × [1, r(F,0.2), r(P,0.2), r(B,0.2)]` |
| Label | As Macros with one more coordinate `D r(S,0.5)` |
| Index | `[D I/65]` |

The ratios are bounded engineering features, with scales fixed before scoring. Sugars are part of total carbohydrate. Use total carbohydrate minus dietary fiber for consistency with the simulator. Do not infer the GI from the test outcomes.

### Fitting

In each training set average the two available observations per person and food (use one where only one is available). Minimize squared prediction error for meal **levels** in mg/dL of change, averaged equally over training people, within them over remaining foods, then over eight time points. Exclude people with no remaining foods. Add `0.01` times the sum of squared coefficients of the three first-coordinate filters and `0.05` times the sum over all others. This is linear ridge regression with no free intercept, so an empty history and no food give zero change. No tuning. Retain the fitted population weights for an optional research display only.

## Comparators

- **Training average** at each time over the same training people and available foods with identical weighting. This predicts a zero contrast. Separately, for levels, score zero change from baseline.
- **World physiology**, frozen `hwm_dynamics.js` at the linked revision. One solid meal, start 08:00, 72 kg, initial glucose 90 mg/dL, default GI 0.65, no other events. Use C, F, P, B and take changes at the eight times from the unmodified glucose trace. This is a model of circulating glucose evaluated against an imperfect interstitial proxy.
- **Paired GRU**, frozen `hwm_rollout.js` and `hwm_rollout_data.js`. Use the mean of the two shipped fits trained on the Brno data. Set each of 24 pre-meal sensor bins to 90 mg/dL and 60 bpm, with no logged events. At 08:00 provide one meal with C, F, P in the first future bin, no other events, full logs visible. Use the bin ending at each sample time, subtract 90. This tests only the fixed-context response to nutrient inputs. Report any dose clipping. Do not run this comparator on Duke.
- A **known-food reference** on Wu only. When the recipes have appeared in training, predict each from its own mean in other participants. This reproduces the earlier baseline and uses additional information. Do not use it as a label-only competitor.

At test time only the food composition can differ across the two conditions. Do not fit a gain or supply the test person's previous responses.

## Analysis and decision

**One primary contrast.** In Wu, compare Label minus Available in mean absolute error (MAE) of the difference Y(B) − Y(A), ordered by sorted food labels. Each of the 278 pairs has a separate training exclusion. Average over 15, 30, …, 120 min, then pairs within a person and finally the 36 test people. A negative result favors the additional composition features. Use the [previous contrast code](meal_repeats_study.py) for descriptive intervals over 10,000 resamples of people, NumPy default_rng seed 20261221. Report the number improving. This is conditional on the seven foods and trained fits. There are only seven distinct recipes, including some with very different fiber or fat. Holding out food pairs changes training support and the ability to estimate coefficients.

Also report level MAE for the same pairs, direction agreement for the signed average difference (half for ties), the error in that average, and error by sample time. Compare all models including those that do worse. Repeat the primary calculation with the following changes, one at a time.

1. Use label 1 as target. Neither label of the test person can influence its predictions.
2. Use the average of the two target labels. This describes lower-noise targets from exactly the same meal records.
3. Delete an entire food, then exclude pairs as above, refitting on at most four training foods. Report the range and per-food changes.
4. Hold out just the person, allowing the target foods in fitting. This probes the change when the tested composition vectors are known.
5. Test at Hall with all seven Wu foods in training, with the same metrics as the primary comparison except for methods requiring a GI or training examples of the specific test foods. On Duke compare Macros to Available for level MAE, with Total, mean, zero and physiology for context.

If adding features helps levels only, or works only when test foods are present during training, report the discrepancy. Even a favorable primary estimate does not establish accurate intervention effects. No clinical use, dose advice or inference about actual glucose in urine.

## Implementation checks

Independently evaluate the recurrence against convolution of the exact impulse response. Check the closed-form ridge solution against augmented least squares. Recompute outer predictions using the browser code. Replace all outcomes of the excluded foods and all outcomes of the test person with arbitrary finite values, preserving masks. The fold must be invariant. Verify time shifts, prefix invariance, checkpoint/resume, empty input, superposition and proportional splitting. Synthetic inputs test software behavior only. Keep personal files and held-person trajectories outside the repository. Publish aggregate scores, comparison figures, code and research weights.

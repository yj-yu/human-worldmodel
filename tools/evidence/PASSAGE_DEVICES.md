# Forecasting one breakfast and the difference between two

[Illustrated draft](https://yj-yu.github.io/human-worldmodel/research/passage.html) · [Another release and reference](REPEAT_CHANGE.md) · [First visits](PASSAGE.md) · [How much of the past to retain](PASSAGE_PREFIX.md) · [Training implications in Korean](../../docs/63-transfer.md)

A change in sensor glucose after a meal and a difference in that change between two meals are distinct targets. On an unseen person and an unseen drink, using sensor state alongside measured nutrients lowered single-occasion error. The same model had **higher** error for the difference between two responses of that person to the same drink. This reversal survived an exact match of observations. Fitting a contrast directly helped relative to subtracting two forecasts, but a zero-difference reference was competitive.

## Four linked analyses

We used successive versioned plans, each recorded before running that comparison. The study, sensor differences and repeat structure were already familiar. Seeing the previous result shaped each next question. These results are exploratory, without external registration, selection adjustment or an independent confirmation cohort.

| Question | Plan | Results | Comparison |
|---|---|---|---|
| Does one more early reading help across devices? | [3781a07](PASSAGE_DEVICES_PROTOCOL.md) | [Device results](prefix_devices.json) | Frozen Brno mean and covariance, one vs two readings |
| Where does the transfer error come from? | [0831653](PASSAGE_ADAPT_PROTOCOL.md) | [Recalibration](prefix_adapt.json) | Change the mean or learn on the other participants |
| Which features help on a person and recipe absent from training? | [5b10d9d](PASSAGE_UNSEEN_PROTOCOL.md) | [Double holdout](prefix_unseen.json) | Nutrients, sensor state or both |
| Can direct training track response differences? | [44b278d](PASSAGE_WITHIN_PROTOCOL.md) | [Paired analysis](prefix_within.json) | Match visits exactly and fit an antisymmetric predictor |

The [draft's code section](https://yj-yu.github.io/human-worldmodel/research/passage.html#methods) links immutable plan and result revisions. The first two experiments in that document use a different outcome and datasets.

## What was available to the model

Use CGMacros v1.0.0 with the [drink definitions](ARRIVAL_PAIR_PROTOCOL.md). Out of 45 files, two lacked the consumption column. Among 416 breakfasts we removed 78 other recipes, 63 without complete consumption, four with an interrupted input grid, one with another food entry, three with an interrupted outcome grid and three with insufficient history. This left 264 occasions in 34 people. The choices about complete consumption and outcome availability are retrospective.

Each occasion has two sensors, Dexcom D and Libre L, with nominal periods of five and fifteen minutes. Use left-closed five-minute bins of valid minute records. A reading at +15 means the median over [+10,+15). Retain premeal history and readings through +15, omit every reading on both devices in [+15,+30) and issue the forecast at +30. Target the **change on the scoring device from its own +15** to each bin ending at +35, +40, …, +60. Include early rises. In direction D→L the +15 value of L enters only the outcome. No information from L enters the predictor fit or its inputs. Repeat with devices reversed. Within-device errors also use each sensor’s own +15.

The gap between issue and the last input reduces the risk of overlapping interpolation windows. [Saha's audit, preprint](https://doi.org/10.5281/zenodo.23526695) motivates this precaution. The released streams have already been interpolated. Neither the gap nor using a second device can prove which native readings would have been available in real time.

## Adding +10 helps a transferred model with poor absolute accuracy

At the same +15 value, observing +10 as well reduced cross-device mean squared error by 149.73 [85.13, 228.97] (mg/dL)² and absolute error by 1.03 [0.66, 1.45] mg/dL. Squared error improved in 30 of 34 people. The direction held for each drink and over the last three horizons. The same-device reduction was 169.41 (mg/dL)². The difference between the two gains was 19.69 [7.16, 32.63]. The [algebraic check](PASSAGE_DEVICES_PROTOCOL.md#primary-comparison-and-checks) held within 10⁻¹⁰ at every endpoint. Adding +5 too changed cross-device MSE by +1.69 [−2.52, 7.04].

| Prediction of change | Cross-device RMSE, mg/dL | MAE, mg/dL |
|---|---:|---:|
| Zero change | 54.70 | 42.62 |
| Frozen Brno +15 | 62.06 | 46.37 |
| Frozen Brno +10 and +15 | 60.84 | 45.34 |
| Other participants' drink mean | 38.21 | 30.20 |
| Frozen two-reading forecast corrected to match those means | 47.10 | 37.87 |
| Refit with drink intercepts and state | 33.46 | 25.75 |

The frozen two-reading model predicted a mean of −2.8 mg/dL by +60, versus observed +43.8. Averaging the squared mean error separately by time and direction gave 1,703.57 (mg/dL)², leaving 1,997.70 after centering. Zero change had a lower total MSE of 2,992.38. Even after matching means within drink using the other participants, adding transferred variation hurt by 758.76 [486.99, 1,087.76] (mg/dL)² relative to using those means. The refitted model included a trend term. Its MSE difference from an otherwise identical fit without trend was −56.76 [−127.48, 11.07]. Drink intercepts require known recipes.

## Which accuracy improved?

For each person and composition, exclude **all** rows of that person and **all** rows of that composition, training and predicting with one device. For every model use the identical exclusions. Replace recipe indicators with carbohydrate, fat and protein grams. State includes +15, its change since the last premeal bin and its change since +10. Use the same scaling and ridge regularization as the [plan](PASSAGE_UNSEEN_PROTOCOL.md).

| Predictors | RMSE on 264 occasions, mg/dL | RMSE on 128 differences, mg/dL |
|---|---:|---:|
| Constant | 39.78 | 28.62 |
| Nutrients | 42.01 | 28.62 |
| State | 34.80 | 32.28 |
| Nutrients and state | 37.02 | 32.23 |

On individual changes, adding state to nutrients gave ΔMSE −394.18 [−563.37, −224.41] with 29/34 people improving. State alone did better on average. The four recipes are inadequate for learning a general dose response. When B, C or D is withheld, a nutrient is constant in training. Without A the three remaining points occupy an affine plane.

For exactly two qualifying occasions in a cell, form the later change minus the earlier change. There were 31, 30, 34 and 33 pairs in A through D. Both early histories are present at prediction. Neither future response enters. This comparison says nothing about anticipating the next breakfast from the first alone. For paired differences the same addition of state gave ΔMSE +219.16 [71.60, 400.88] with 11/34 people improving.

### Account for the reversal

Leave the trained models unchanged. Recompute the losses using just the 256 paired visits and equal weight per person. For paired prediction errors e₁ and e₂ the average squared error equals the sum of squared pair mean and a quarter of the squared difference. Joint minus nutrient-only MSE on this exact set splits into

```text
−393.56 = −448.35 + 54.79   (mg/dL)²
```

A smaller error in pair means more than offset the larger error in paired differences. The decomposition uses both outcomes retrospectively. It need not isolate stable physiology.

### Train the contrast itself

Fit a ridge map without an intercept on differences of the three state terms and corresponding changes. Swapping visits negates its output. Keep the doubly held-out training rule. RMSE was 27.89 mg/dL, compared with 32.23 for the difference of joint predictions and 32.41 when the latter model trained only on the paired sample. ΔMSE was −260.62 [−549.17, −36.97] and −272.29 [−560.37, −46.76] respectively. Yet compared with predicting zero, ΔMSE was **−41.46 [−171.19, 65.24]**, with only 16/34 people improving. Leaving out one test person gave a range of −60.89 to +2.34. The cross-device directions also differed in sign.

We average losses over endpoints and directions, then starts or pairs per person, then people. Intervals are percentiles over 10,000 paired resamples of participants with predictions held fixed. They omit refitting, dependence from overlapping training sets, the small number of compositions and analysis selection. The two repeat analyses used different seeds, so identical point estimates have slightly different interval endpoints. These are sensor outcomes. The data cannot verify a counterfactual, a diagnosis or an organ model.

## Reproduce

Use Python 3.12, NumPy 2.5.5 and SciPy 1.18.1. Set `CGMACROS` to the unopened `CGMacros_dateshifted365.zip` from [PhysioNet](https://physionet.org/content/cgmacros/1.0.0/) stored outside the checkout. The [reader](dual_cgm_data.py) verifies file integrity. The [original two studies](PASSAGE.md#reproduce) and [survival follow-up](PASSAGE_PREFIX.md#reproduce) document their own inputs.

```sh
export PYTHONPATH=src OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python tools/evidence/prefix_devices.py "$CGMACROS" --check
python tools/evidence/prefix_devices_check.py "$CGMACROS"
python tools/evidence/prefix_adapt.py "$CGMACROS" --check
python tools/evidence/prefix_unseen.py "$CGMACROS" --check
python tools/evidence/prefix_within.py "$CGMACROS" --check
python tools/evidence/passage_paper.py --check
python -m pytest -q tests/test_prefix_devices.py tests/test_passage_prefix.py tests/test_passage_paper.py
```

The second command reprocesses all 264 occasions with an alternate reader and the library's analytic feature implementation. Prefixes and targets matched exactly. The maximum absolute prediction difference was 7.28 × 10⁻¹⁴ mg/dL. The paper generator needs only the standard library and the pinned aggregates. It checks the data-derived tables, references and two sizes of every figure. Rebuilding without `--check` leaves the narrative intact.

Gutierrez-Osuna R, Kerr D, Mortazavi B, Das A. [CGMacros 1.0.0](https://doi.org/10.13026/3z8q-x658), PhysioNet, [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Noncommercial methods research. Adaptations of the data retain those terms. We report aggregate errors derived from filtered and paired observations. The application contains no CGMacros records, fitted parameters, identifiers or individual forecasts. For the imported Brno model see [data credit and transformations](PASSAGE.md#reproduce).

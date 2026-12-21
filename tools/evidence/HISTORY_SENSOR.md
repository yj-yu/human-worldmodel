# A forecast can rank differently when the outcome device changes

[Plan fixed at 9eed12c](https://github.com/yj-yu/human-worldmodel/blob/9eed12c70231fe93d01ef72b51ebf4525cbde725/tools/evidence/HISTORY_SENSOR_PROTOCOL.md) · [Aggregates](history_sensor_results.json) · [Fit hashes](cadence_fits.json) · [Earlier history test](HISTORY.md) · [Previous meal comparison](DUAL_CGM.md)

**Primary finding.** We scored the same two model forecasts on simultaneous glucose sensors. When evaluating **changes** at 60 minutes the advantage of a longer glucose history shrank by **0.154 mg/dL** [0.068, 0.243] if we switched the outcome device. This small difference is a property of these observations and models. The more striking result concerns absolute levels, a planned secondary check. The ordering of the two GRUs reversed.

At 60 minutes, predicting **zero change** beat both GRUs for changes on the same and opposite devices. A comparison of two complex models alone would have missed this. The public series are interpolated. This is a retrospective analysis of labels, with no claim of real-time performance or clinical accuracy.

![Forecast comparison on the same device, other device change and other device absolute level.](history_sensor.svg)

## Keep the person, time and predictions fixed

Both GRUs receive a two-hour clock, observed pulse, available meal diary and missingness indicators. All future logs are hidden (H). Both are trained exclusively in Brno. One uses 24 preceding glucose bins and the other is refitted with only the final reading. Their weights were fixed in the [preceding experiment](HISTORY.md). Use the same input device throughout each forecast. Neither model knows which outcome will be used.

Let `i` identify the input device, `j` the outcome device, `x` the last measurement, `p` the predicted level at +60 and `y` the observed level. Each quantity belongs to the indicated device.

```text
Absolute error at the level       | pᵢ − yⱼ |
Absolute error for the change     | (pᵢ − xᵢ) − (yⱼ − xⱼ) |
                                = | pᵢ − (yⱼ + xᵢ − xⱼ) |
```

The two errors agree when `i = j`. Otherwise, scoring a change amounts to shifting the outcome by the initial device difference. For instance, suppose two sensors start at 120 and 90, and the second finishes at 105. A first-sensor forecast of 135 is 30 away from 105 but gets the 15-unit change exactly right. A forecast of 110 has a level error of 5 and a change error of 25. The estimand can reverse the preferred forecast even when the physiology is the same.

Apply both rules to each window. Use D for Dexcom G6 Pro and L for FreeStyle Libre Pro. All scores are mean absolute errors (MAE) or paired differences in mg/dL.

| +60 minutes | D→D | D→L | L→D | L→L | Same | Switched |
|---|---:|---:|---:|---:|---:|---:|
| Long, change | 22.69 | 22.40 | 21.81 | 18.41 | 20.55 | 22.10 |
| Short, change | 24.57 | 24.30 | 22.05 | 18.97 | 21.77 | 23.17 |
| Zero change | 19.30 | 16.55 | 19.30 | 16.55 | 17.92 | 17.92 |
| Long, level | 22.69 | 30.12 | 38.74 | 18.41 | 20.55 | 34.43 |
| Short, level | 24.57 | 28.68 | 37.84 | 18.97 | 21.77 | 33.26 |
| Hold input level | 19.30 | 39.65 | 38.42 | 16.55 | 17.92 | 39.03 |

The same pair averages D→D and L→L. The switched pair averages D→L and L→D. For each strategy average over origins within a person, then equally over people. Take long minus short within each person. Negative favors the longer history. Compute differences before rounding.

| Scoring rule | Long − short, same | Long − short, switched | Switched minus same [95% limits] | Above zero |
|---|---:|---:|---:|---:|
| **Change, 60 min** | −1.224 | −1.070 | **+0.154 [+0.068, +0.243]** | 31/45 |
| Change, 120 min | −1.282 | −1.071 | +0.211 [+0.127, +0.298] | 33/45 |
| Level, 60 min | −1.224 | +1.171 | +2.395 [+1.853, +2.983] | 43/45 |
| Level, 120 min | −1.282 | +0.847 | +2.128 [+1.596, +2.717] | 44/45 |

The primary estimate ranged from +0.134 to +0.168 when omitting one person. With D as input it was −0.012 [−0.135, +0.118] and with L as input +0.320 [+0.186, +0.454]. The average absolute difference between forecasts was 5.31 with D and 5.09 with L. Long history did better on changes after switching for 33/45 people but did better on absolute levels after switching for only 11/45. These counts are marginal. They do not identify which people changed ranking.

The 60-minute same-device long-minus-short interval was [−1.620, −0.834]. The corresponding switched intervals were [−1.465, −0.683] for changes and [+0.562, +1.758] for levels. The scalar segment overlap formula from [the earlier analysis](DUAL_CGM.md) independently checks each switch cost. The code verifies that direction-specific differences average to the paired difference.

## Keep eight readings, change their spacing

We trained two further GRUs with the original initialization seeds, losses and participant folds. Retain the last of every three bins (spaced) or just the last eight bins (recent). Both end at the last observation and retain all pulse and past action inputs. These manipulations restrict a historical record, without reproducing a sensor's physical sampling process.

| Test | Minutes | Full | Last-only refit | Spaced | Recent | Spaced − recent [95% limits] | Spaced better |
|---|---:|---:|---:|---:|---:|---:|---:|
| Brno | 60 | 11.459 | 12.242 | 11.499 | 11.737 | −0.238 [−0.329, −0.153] | 44/56 |
| Brno | 120 | 12.421 | 13.178 | 12.431 | 12.730 | −0.299 [−0.393, −0.207] | 46/56 |
| Duke | 60 | 12.966 | 13.218 | 12.910 | 13.059 | −0.149 [−0.335, +0.027] | 11/15 |
| Duke | 120 | 14.626 | 14.909 | 14.615 | 14.689 | −0.074 [−0.310, +0.157] | 8/15 |

Brno had 22,006 origins, Duke 3,795. Requiring all glucose bins present to guarantee exactly eight retained observations left 19,665 and 3,756 respectively. The +60 spaced-minus-recent gaps were −0.253 [−0.346, −0.166] and −0.149 [−0.335, +0.028]. With the original long model given eight spaced bins **only at evaluation**, +60 MAE was 11.687 in Brno and 13.119 at Duke. Dense recent inputs and wider coverage jointly change the ages of available readings.

On CGMacros the **spaced minus recent** gap at +60 was −0.314 [−0.483, −0.144] on the same device. Against the other sensor the change gap was −0.238 [−0.404, −0.072] and the level gap +0.821 [+0.555, +1.087]. The corresponding costs of switching were +0.076 [0.028, 0.127] and +1.134 [0.801, 1.482]. This is a secondary comparison using the same participants and labels. It provides no independent replication.

## Data flow and limitations

- [CGMacros](https://doi.org/10.1038/s41597-025-05851-7) contains processed paired data. Of 23,183 potential half-hour origins in 45 participant files, irregular clocks excluded 942, glucose gaps or invalid values 2,090, missing final pulse 1,343 and insufficient pulse history 347. This yielded **18,461** retained origins from **45** people. Clock and glucose completeness requirements extend over two hours on both sides. All paired comparisons use these same origins, including people without an intake fraction column. Meals use logged estimates. Wrist pulse is the median of at least three valid one-minute summaries in each observed bin. There is no direct counterpart for the activity and sleep logs used at training.
- The authors interpolated measurements at different native rates into one-minute series. [Saha's audit abstract](https://doi.org/10.5281/zenodo.23526695) warns that such inputs can reveal later observations. In 17,943 origins from 45 people the two interpolated traces each showed a slope change during the first 30 future minutes. Restricting to this subset gave +0.149 [0.054, 0.247] for changes and +2.518 [1.953, 3.120] for levels at +60. The restriction itself uses later data. It cannot recover an online test. Removing all later samples and logs after computing the historical bins leaves model inputs unchanged.
- Differences across people and devices can reflect placement, processing, noise, initial offsets, missingness, pulse aggregation, behavior and the training population. No independent assay establishes the true trajectory. A within-device baseline difference can include measurement error. Switching an absolute level introduces cross-device offsets. Both scores answer legitimate but different questions.
- We resampled people 10,000 times with fixed models. Repeated observations overlap. Prior studies used all three sources and secondary tests have no multiplicity adjustment. This exploratory plan was committed in Git before these computations. These results cannot establish an optimal sensor, treatment, meal or personal health decision. Neither the simulated organ model nor urine glucose is an endpoint here.

## Reproduce

First [reproduce the history fits](HISTORY.md#reproduce). Use the same private scratch directory and thread settings. Set `CGMACROS` to the unopened `CGMacros_dateshifted365.zip` from [PhysioNet](https://physionet.org/content/cgmacros/1.0.0/). Its pinned SHA-256 is checked. Keep the archive and all training directories outside the checkout.

```sh
python tools/evidence/cadence_train.py "$work/brno" "$work/cadence" --jobs 1 --check
python tools/evidence/history_sensor_study.py "$work/brno" "$work/duke" "$CGMACROS" "$work/folds" "$work/history" "$work/cadence" --check
python -m pytest tests/test_history_model.py tests/test_history_sensor.py
```

[Data extraction](history_sensor_data.py) · [Cadence fits](cadence_train.py) · [Predictions](cadence_score.py) · [Pairing and tests](history_sensor_score.py) · [Figure](history_sensor.svg). `--write` reproduces the aggregate tables and figure. Independent single-process CPU runs took 819 and 757 seconds. All 16 new fit files matched byte for byte. The second set of weights reproduced the scores and figure. Computational reproduction does not establish generalization.

**Credit and terms.** Gutierrez-Osuna R, Kerr D, Mortazavi B, Das A. [CGMacros 1.0.0](https://doi.org/10.13026/3z8q-x658), 2025, [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Noncommercial research analysis. We selected paired windows, aggregated sensor readings and calculated cross-device summary statistics. Its terms apply to any adapted materials. No CGMacros data, fitted parameters or evaluation results enter the simulator. Brno training uses Šaclová et al., [BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The separate Duke test uses Cho, Kim, Bent and Dunn, [BIG IDEAs Lab 1.1.3](https://doi.org/10.13026/aw6y-fc44), [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). [PhysioNet](https://doi.org/10.1161/01.CIR.101.23.e215). Only Brno data are used in training.

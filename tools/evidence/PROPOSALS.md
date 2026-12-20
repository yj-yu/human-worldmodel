# Testing a proposed action path against sensor history

[Specification frozen before fitting](https://github.com/yj-yu/human-worldmodel/blob/4625ff654f8016dc1d03d793337be4cdeb24e216/tools/evidence/PROPOSAL_PROTOCOL.md) · [Aggregate results](proposal_results.json) · [NumPy](rollout_proposals.py) · [Streaming implementation](../../src/human_worldmodel/studio3d/assets/hwm_proposals.js)

**The previous day's schedule was a poor default.** At 60 minutes, taking that proposal literally increased the joint error for every participant in both sources. The fitted weight attenuated much of the increase. The history-only estimate still had the lowest mean error in each source. We therefore leave automatic repetition off.

## What the learner knows

We reused the [sensor replay](REPLAY.md) with no extra delays. Each branch started with the same 24-bin glucose and pulse history, time of day and fitted history correction. Brno predictions used the two neural networks from the fold excluding each evaluated participant. Duke used networks trained on all Brno participants. Past diary channels stayed masked. At every eligible half hour from the second day, we predicted both signals in five-minute steps for two hours. Each horizon had its own available endpoints.

* **History** uses only sensors and clock. It includes the chronological correction from prior errors.
* **Literal** adds the shift caused by giving the GRUs the proposed future actions. Only bins with meal onset, movement or sleep expose the corresponding inputs. A silent bin gives no information. Movement and sleep are unavailable for the Duke transfer.
* **Weighted** fits a separate slope in [0, 1] per horizon and sensor on earlier forecast shifts and received outcomes. Each slope starts at zero and resets per recording. The [equation](PROPOSAL_PROTOCOL.md#online-fitting) shrinks the proposed change toward history. The slope measures how much of the *model's shift* was useful for prediction. It does not identify whether an action took place.

Our main proposal is the log from the same time **24 hours earlier**, here called repeat. We assume that portion of yesterday's log was available in time. The source data do not include log delivery or plan declaration times. The following are engineering comparisons in previously analyzed data. They do not validate declared intentions.

## Primary result

At Brno, the prespecified weighted minus literal difference in 60-minute joint error was **−0.06128** (paired 95% percentile limits −0.07076 to −0.05244). All 56 people had lower error after weighting. Relative to history, weighting increased error by **0.00132** (0.00036 to 0.00221). Only 16 of 56 people improved on history. At Duke the corresponding differences were −0.01482 (−0.01940 to −0.01054) and +0.00103 (0.00056 to 0.00153), with 14 of 15 and 2 of 15 improvements respectively.

We computed mean absolute error (MAE) for each sensor within each person, pooling that person's sessions. Joint error averages glucose MAE divided by 20 mg/dL and pulse MAE divided by 15 bpm. People receive equal weight. The intervals resample whole participants 10,000 times with fixed forecasts and fits. The effect sizes are small relative to individual errors. No clinical threshold was tested.

| Repeat proposal | Forecasts issued | Targets scored, glucose / pulse | Method | Glucose MAE (mg/dL) | Pulse MAE (bpm) | Joint error |
|---|---:|---:|---|---:|---:|---:|
| Brno, 56 people, 60 recordings | 21,659 | 21,241 / 21,164 | History | 11.285 | 9.649 | 0.60375 |
| | | | Literal | 11.995 | 10.995 | 0.66636 |
| | | | Weighted | 11.312 | 9.669 | 0.60508 |
| Duke, 15 people, 15 recordings | 3,759 | 3,709 / 3,588 | History | 12.230 | 8.029 | 0.57338 |
| | | | Literal | 12.731 | 8.128 | 0.58922 |
| | | | Weighted | 12.264 | 8.034 | 0.57440 |

A proposal was present by minute 60 at 13,721 Brno forecasts and 822 Duke forecasts. Among those with a scored target, the average per-person weights on glucose and pulse shifts were 0.161 and 0.075 at Brno (56 people), 0.106 and 0.071 at Duke (14 people). In these subsets the joint errors for history, literal and weighted were 0.55563 / 0.65152 / 0.55769 at Brno and 0.66333 / 0.74502 / 0.66980 at Duke. The latter subset is meal-specific. Lowering the weight helped even at origins with proposed actions, but failed to improve on history on average.

| Other repeat comparisons | History | Literal | Weighted |
|---|---:|---:|---:|
| Brno, 30 min | 0.53170 | 0.58409 | 0.53219 |
| Brno, 120 min | 0.66084 | 0.72935 | 0.66294 |
| Duke, 30 min | 0.48978 | 0.49660 | 0.48994 |
| Duke, 120 min | 0.63199 | 0.65319 | 0.63280 |

## What if the model could see the future diary?

The following **retrospective** checks give the GRUs access to information unavailable at forecast time. Hindsight reveals the future sparse diary. Alternating gives that information and the repeated diary in successive 24-hour blocks with a continuing slope fit. History uses the same measurements in every condition. These secondary comparisons reuse the same endpoints.

| 60-minute joint error | History | Literal | Weighted |
|---|---:|---:|---:|
| Brno, hindsight | 0.60375 | 0.56259 | 0.56815 |
| Brno, alternating | 0.60375 | 0.61033 | 0.59530 |
| Duke, hindsight | 0.57338 | 0.57144 | 0.56920 |
| Duke, alternating | 0.57338 | 0.58083 | 0.57363 |

At Brno, weighting gave up some of the improvement seen when supplying the future diary. Under alternating information quality it improved on both point estimates. The latter comparison did not recur at Duke. The sources differ in populations, devices and available log types. A slope can absorb timing error, model error, sensor lag, distribution shift in mask patterns or unmeasured behavior. These results cannot isolate those mechanisms. Overlapping forecasts share observations. The repeated and hindsight inputs are artificial information policies. This analysis does not settle the value of real plans, the effect of diet or exercise, or how best to infer habitual activity from several days of history.

## Reproduction

Use the [original private workspace](ROLLOUT.md#reproduce-the-calculations) and [sensor replay](REPLAY.md#numerical-replication). Use a single thread per numerical library. The checks require no network after preparing the releases and checkpoints.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
python tools/evidence/rollout_proposals.py "$work/brno" "$work/folds" "$work/duke" --check
python tools/evidence/proposal_verify.py "$work/brno" "$work/folds" "$work/duke"
python -m pytest -q tests/test_rollout_proposals.py tests/test_rollout_replay.py
```

The numerical check compares independent sparse mask construction, first exposed bin, all three forecasts and each learned weight at all 24 horizons. NumPy uses prefix sums. JavaScript issues forecasts and processes matching results on arrival. For each method it covered 3,118,896 Brno and 541,296 Duke channel–horizon combinations across the three policies. Maximum absolute differences were below 0.000005. Many forecasts overlap or lack an observed target. These counts measure computational coverage. Synthetic tests separately cover truncation, missing and asynchronously delivered outcomes. Private histories passed between local processes through pipes. No personal fitted values are published.

## Attribution

[Source and processing notes](ROLLOUT.md#source-changes-and-reuse) apply. We aligned public recordings, transformed diaries into sparse proposals, learned forecast weights and reported new aggregate comparisons.

* Šaclová et al., [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
* Cho, Kim, Bent and Dunn, [BIG IDEAs Lab Glycemic Variability and Wearable Device Data v1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/).

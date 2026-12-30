# Holding out people, foods and pairs of actions

[3D comparison](https://yj-yu.github.io/human-worldmodel/?lang=auto#world/calibration/meals) · [Bilingual report](https://yj-yu.github.io/human-worldmodel/research/fruit.html) · [Plan before any scores](https://github.com/yj-yu/human-worldmodel/blob/ba3a2f5dc0010c325d88e320d11146d910d0defe/tools/evidence/FRUIT_TRANSFER_PLAN.md) · [Aggregate results](fruit_transfer.json) · [Frozen simulator](https://github.com/yj-yu/human-worldmodel/tree/95ad43391840d0e9df4fae437217e0521278941b/src/human_worldmodel/studio3d/assets) · [Device calibration](SENSOR_GAP.md)

We tested two different kinds of transfer. A discrepancy model developed on glucose checks in Shanghai encountered different participants, instruments and visit schedules in a controlled UK trial. A separate experiment learned a meal-response correction within the UK trial and evaluated it on unseen combinations of people and foods. Only the first experiment has an independent data source for evaluation.

The correction improved single-meal capillary response estimates over the current simulator by **24.9%**. It missed the prespecified standard for a general improvement because a mean profile was better on the continuous monitor. Comparisons of two foods were harder still. We keep the unmodified dynamics as the default. No correction enters the simulated blood mass, kidneys, bladder or any clinical decision.

## Records and measurement checks

[Javier Gonzalez, Mendeley Data v1](https://doi.org/10.17632/3m82byt9s3.1), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Visits took place in 2024. DataCite lists the release in March 2025. See [Hutchins, Betts, Thompson, Hengist and Gonzalez, AJCN (2025)](https://doi.org/10.1016/j.ajcnut.2025.02.024) and [the trial record](https://clinicaltrials.gov/study/NCT06333184). We selected common glucose measurements, converted units, formed baseline changes, compared models and fitted aggregate coefficients. The sensor agreement comparison uses the locked [Shanghai model](SENSOR_GAP.md) derived from [Jinhao Zhu, Figshare v3](https://doi.org/10.6084/m9.figshare.20444397.v3), CC BY 4.0.

All 15 healthy participants had one fasted visit in each of seven conditions. All 105 visits had a capillary mean and CGM at 0, 15, 30, 45, 60, 90 and 120 minutes, plus the preceding sensor values needed for the 630 post-dose pairs. No selected visit was lost. The paper's analysis does not use the additional 75 and 105 minute capillary columns. We ignored them. Sensor values at these times supply only the prior 15-minute rate for the checks at 90 and 120. A time point without an additional capillary sample cannot generate a new offset.

As a descriptive check after scoring, the 14 condition-by-instrument mean sampled peaks reproduced the rounded concentrations in Table 2 of the paper. Choosing the earliest maximum on this grid gives a mean peak time of 30 versus 29 published minutes for capillary FIBRE and 50 versus 47 for CGM SLOW. We did not attempt to reproduce those timing differences by moving any measurements. We score signed changes and retain negative excursions. Our time averages differ in definition from the source paper's glycemic index and incremental areas.

## A. External device comparison

The mean measured gap, meter minus sensor, changed sign. It was +16.51 mg/dL in the Shanghai type 2 development cohort, +23.89 in Shanghai type 1 and **−17.33** after dosing in Bath. This is a warning against carrying a device offset from one setting to another. Many factors changed at once, including who was studied and when they were checked. We cannot assign the difference to a single cause.

| Error in mg/dL | Zero | 9.7 × rate | Intercept | Level | Fixed | Simple local | Fixed + local |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Bath MAE | 20.39 | 23.89 | 31.89 | 32.60 | 31.83 | 17.70 | 25.71 |

**Primary external result.** The transferred model with an offset performed worse than the simple offset alone for all 15 people. The paired increase was +8.01 mg/dL [7.47, 8.55]. Updating the fixed model did reduce error by 6.12 [5.36, 6.90] against the same model without updates. Even with that reduction, it did worse than simply predicting no difference by +5.32 [4.66, 5.96].

| Subset | Checks | Simple MAE | Fixed + local MAE |
| --- | ---: | ---: | ---: |
| No check available yet | 210 | 15.51 | 16.77 |
| Prior check available | 420 | 18.80 | 30.18 |
| Rising at least 1 mg/dL/min | 162 | 21.91 | 20.22 |
| Between those thresholds | 348 | 14.45 | 21.82 |
| Falling at least 1 mg/dL/min | 120 | 20.88 | 44.04 |

The post-dose measurements at minutes 15 and 30 have no eligible prior check under the main 30-minute delay. Time zero lacks a preceding sensor reading. Each visit starts again from scratch. Changing the availability delay to 15 and 60 minutes gave simple errors 16.57 and 18.76 and updated errors 24.19 and 28.75, respectively. All food-specific results and signed errors are in `devices` in the [JSON](fruit_transfer.json).

### Reconstructing the monitor increment with the capillary curve known

The measured capillary increment by itself had MAE 14.12 mg/dL for the CGM increment. The first-order tissue response with τ = 9.7 minutes gave 12.16, a paired change of −1.96 [−3.15, −0.78], improving in 13 of 15 people. A simple 9.7-minute shift did better still at 11.38. The exponential response was worse than that shift by 0.78 [0.51, 1.06]. With τ of 7.1 and 20.5 minutes the errors were 11.83 and 15.11. We did not select a new time constant. This calculation interpolates between known capillary measurements. It is conditional reconstruction and cannot establish accuracy for a future observation, a physiological time constant or a device algorithm.

## B. An unseen meal response

For every test visit we held out all visits from that person and all examples of the test condition. The remaining 14 people × six conditions trained the correction. We repeated this for all 105 test cells. We used a synthetic reference person, fixed amounts and nominal ingestion times from the paper. In particular, the smoothie takes 2 or 30 minutes and the model uses 50 g of available carbohydrate and 5 g of fibre in both. Recipe and order were never provided as labels to the learner.

[The fixed specification](FRUIT_TRANSFER_PLAN.md) defines the causal basis functions. The nine features combine three response time scales with dose, fructose fraction and fibre. A ridge regression estimates the difference between measured and simulated changes at six post-meal times. A separate direct regression fits the response itself with the same inputs and penalty. The prior training profile is the time-specific mean across eligible training cells. The published exploration weights are a final refit to all 105 visits. They never score a test case.

Mean absolute error of change since the baseline of each channel, mg/dL. All six post-dose times are equally weighted.

| Target | Zero | Training mean | Simulator | Direct ridge | Corrected |
| --- | ---: | ---: | ---: | ---: | ---: |
| Single meal, capillary | 22.40 | 14.15 | 17.95 | 14.38 | 13.48 |
| Single meal, CGM | 25.52 | 15.73 | 21.08 | 18.10 | 17.06 |
| Two-meal difference, capillary | 13.71 | 13.71 | 13.16 | 14.42 | 13.23 |
| Two-meal difference, CGM | 15.76 | 15.76 | 15.46 | 16.75 | 15.86 |

**Primary meal result.** The paired error change for capillary response was −4.46 [−5.81, −3.06] against the simulator, with 14 of 15 people improving. The difference versus the training mean was −0.67 [−1.17, −0.19]. For CGM, the change was −4.02 [−5.43, −2.44] versus the simulator but **+1.33** [+0.86, +1.80] versus the training mean. The planned criterion required both channels to improve on both references and therefore failed. MAE for the signed two-hour average change in CGM was 8.91 for the simulator and 9.64 after correction.

### Predicting the effect of changing the meal

For each of the 90 test comparisons, the training data excluded the entire person and both conditions. Fitting on the other 14 × five visits gives a common model for the two arms. The training mean predicts zero difference. Corrected minus simulator MAE was +0.07 [−0.27, +0.40] on capillary and +0.40 [−0.09, +0.86] on CGM. Separately cross-validated predictions for two individual meals use different training data and must never be subtracted to stand in for these comparisons.

Signed 120-minute average changes from baseline, A minus B in mg/dL. We integrate the seven sampled ordinates with the trapezoid rule and divide by 120. Observed group means have descriptive 95% intervals. No negative changes were clipped.

| A minus B | Capillary measured | Simulator | Corrected | CGM measured | Simulator | Corrected |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| SLOW − PRODUCT | +5.69 [1.9, 9.4] | −1.39 | +0.58 | +1.75 | −1.73 | +0.34 |
| DOSE − PRODUCT | −1.61 [−5.6, 2.3] | −4.61 | −3.10 | −4.89 | −4.42 | −4.73 |
| FIBRE − PRODUCT | −0.05 [−3.7, 3.5] | −0.43 | −3.76 | −0.25 | −0.54 | −4.06 |
| CONTROL − PRODUCT | +14.63 [7.9, 21.4] | +5.83 | +5.43 | +8.87 | +5.95 | +1.87 |
| WHOLE − PRODUCT | +1.32 [−3.5, 7.9] | −0.20 | +0.46 | −3.58 | −0.27 | +0.30 |
| BLEND − WHOLE | +0.18 [−6.6, 6.3] | +0.13 | −0.14 | +2.34 | +0.16 | −0.12 |

For the same product consumed slowly, the measured group capillary change was 12.2 mg/dL lower at 15 minutes and 24.3 higher at 60 minutes. The correction recovered some of the reversal but underestimated its size. Neither a 15-minute reading nor a two-hour average tells the full story. One visit per food and person gives no estimate of whether a person's response would repeat on another day.

### Uncertainty and reproduction

All changes in error are paired and all people have equal weight. Descriptive intervals resample 15 people 10,000 times with the predictions fixed. They exclude training uncertainty and uncertainty from the small set of foods. The comparisons share people, visits and training folds. They are secondary analyses with no adjustment for the many outcomes. We do not infer individual effects, clinical efficacy, glucose excretion or dietary advice.

Use Python 3.12, NumPy 2.5.5, openpyxl 3.1.5, defusedxml 0.7.1 and Node 24.22.3. Review source terms before downloading. Use a private directory outside the checkout.

```sh
umask 077
work="$(mktemp -d)"
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python tools/evidence/fruit_study.py "$work" --download --check
python tools/evidence/fruit_assets.py --check
python tools/evidence/fruit_paper.py --check
python -m pytest tests/test_fruit_transfer.py
```

The reader checks the workbook bytes. The study checks the published simulator and Shanghai coefficient digests. Two runs here produced the same report SHA256 `16cca00633ebfd053a065b9796910e3c3e2af53daa5fb0326c566aaa07da44d4`. Only the seven synthetic menu specifications are passed to Node. The browser generator checks the complete aggregate report and needs no participant files.

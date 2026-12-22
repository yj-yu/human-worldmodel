# When a pulse forecast gets the timing right

[Follow-up with schedule errors](MOTION_ADAPTER.md) · [Question fixed before analysis](MOTION_ORDER_PROTOCOL.md) · [Aggregate results](motion_order.json) · [Original model](ARRIVAL.md) · [Interactive timeline](https://yj-yu.github.io/human-worldmodel/#world/timeline)

Knowing **when** movement was recorded improved the recurrent model's pulse forecasts over giving it the same activities in reverse order. The result held for each person's average error in the selected hours at both sites. **A simple linear response predicted the shape of the pulse curve better still.** The recurrent model with the recorded schedule had smaller absolute errors in pulse level than the linear comparator. The two models were trained for different objectives.

![Pulse shape and absolute error for six forecasts in Brno and HUPA-UCM](motion_order.svg)

## One primary comparison

In Brno the mean change in centered squared error with the recorded schedule instead of the reversed schedule was **−198.56 bpm²** (conditional 95% interval **−234.63 to −163.33**). All 56 participants had a smaller average error with the recorded schedule, with no ties. That observation concerns the person's mean. It does not imply an improvement in every hour. In HUPA-UCM, a separate transfer test using a binary step proxy, the corresponding change was **−93.10** [−115.12, −75.84] across 25 people, all with smaller mean errors.

- Take a whole hour, starting with only the previous two hours of readings and logs. Start from a blank recurrent state. Hold that history fixed. Keep clock and meals the same. Give the model a future activity schedule. Issue 12 predictions without seeing any of the next 12 pulse values.
- For scoring, subtract the mean of each 12-point curve from that curve. Compare the centered prediction with the centered observation. Average squared deviations over bins, then hours per person, then people equally. Root errors in the figure take the square root at the end. The mean pulse of the coming hour is unavailable to every model.
- Clock uses recorded activities. Reverse flips the next 12 rows. Spread uses their average every five minutes. Still zeros the activity schedule. The linear comparator is fitted on centered pulse with current activity and two lags by type and ridge penalty 0.001. It uses the last measured pulse as its level. Last simply holds that measurement. See the [fixed specifications](MOTION_ORDER_PROTOCOL.md).
- The following intervals condition on the fitted weights. We resampled whole people in pairs 10,000 times within each site. The intervals omit uncertainty from the fits, overlapping training groups, previous work on these cohorts, or multiple exploratory comparisons. There was no independent registration.

### Centered MSE difference in bpm²

Negative values favor the recorded schedule with the recurrent model. The second column for each site restricts the comparison to the hours preceded by 15 minutes without recorded motion or sleep. Spain lacks sleep labels.

| Clock minus | Brno, 526 h (56) | Brno quiet, 296 h (55) | HUPA, 1,273 h (25) | HUPA quiet, 884 h (25) |
|---|---:|---:|---:|---:|
| Reverse | −198.56 | −217.61 | −93.10 | −95.73 |
| Spread | −90.41 | −100.82 | −48.04 | −48.61 |
| Still | −122.14 | −169.33 | −56.54 | −59.34 |
| Linear | +92.12 | +143.45 | +9.75 | +11.83 |
| Last | −142.60 | −154.74 | −65.08 | −64.13 |

The linear model had smaller centered errors for 45/56 and 17/25 participants. The clock-minus-linear intervals were +54.99 to +132.27 and +1.12 to +20.47. One explanation worth testing is that training for open-loop sensor values across all types of hours understates the size of rapid pulse changes. We cannot infer that recurrence is inherently weaker from this comparison. The linear fit had a matching loss, a narrower population of training hours and explicit knowledge of within-hour activity averages.

### What changed in the original units?

| Forecast | Brno MAE | Brno RMSE | HUPA MAE | HUPA RMSE |
|---|---:|---:|---:|---:|
| Recorded | 19.85 | 26.91 | 10.39 | 15.01 |
| Reverse | 21.89 | 29.82 | 12.88 | 17.77 |
| Spread | 20.59 | 28.19 | 11.66 | 16.46 |
| Still | 23.75 | 32.87 | 13.00 | 18.30 |
| Linear | 23.12 | 29.63 | 13.19 | 18.64 |
| Last | 23.96 | 33.36 | 14.18 | 20.55 |

The forecasts moved by 9.76 and 6.64 bpm RMS between clock and reverse. The gain in timing came with a **worse estimate of the hour's mean**. In Brno, raw MSE changed by −164.97 bpm², the sum of −198.56 in shape error and +33.59 in squared mean error. In HUPA, −90.46 = −93.10 + 2.64. The [report](motion_order.json) has all intervals, paired counts and subset metrics.

## Sampling and limitations

- Brno began with 14,291 whole hours with enough bins. Requiring pulse history left 12,425. Complete pulse outcomes left 11,816. Excluding logged sleep left 7,513. Requiring 10 to 50 active minutes left 582. Sufficient displacement on reversal left 526. The 60 recordings are grouped by person in seven tests. The recurrent model and linear fit both excluded the test people and the next group.
- The external reader returned 41,461 half-hour starts with complete watch endpoints. Whole hours left 20,703. Complete pulse and step data left 19,539. Activity duration left 1,421. Displacement left 1,273. A five-minute bin at or above 300 steps counts as walking. We supplied no glucose, diet, treatment or sleep data. All learned coefficients came from Brno.
- The experiment selects for **changing** movement, complete pulse and well-recorded times. Both sites were used in earlier analyses. Wearable measurement errors may co-vary with movement. The schedule is retrospectively known. The result does not establish the effect of moving a walk, predict adherence, or identify cardiovascular mechanisms. A 19.85 bpm mean absolute error in these Brno hours is substantial.
- Neither proposed action is a recommendation. The model cannot establish exercise safety, treat a condition or estimate an individual's internal state from a pulse curve.

## Reproduce

Use the environment and source instructions in [ROLLOUT.md](ROLLOUT.md#reproduce-the-calculations). Use the Brno release and HUPA-UCM v1 zip, Python 3.12, NumPy 2.5.5, pandas 3.1.2, CPU PyTorch 2.12.1 and Node 24. Keep the trained fold weights and source data outside the checkout. Use a fresh private directory for the eight fits or use a verified earlier run.

```bash
python -m pip install -e .
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
python tools/evidence/arrival_train.py "$work/brno" "$work/timing-fits" --jobs 2 --check
python tools/evidence/motion_order_study.py "$work/brno" "$work/timing-fits" "$work/hupa.zip" --check
python tools/evidence/motion_order_plot.py --check
python -m pytest -q tests/test_motion_order.py
```

The [packaged trainer](../../src/human_worldmodel/learning/_dynamics_fit.py) reproduced all eight original two-member files byte for byte, including the learning traces (16 network fits, 16 epochs each). The receipt digest was `fb549dd87f369ee4506e3a284dbd1c254b4e589ff2510d2da9c9b562f90ca273`. This check applies to the pinned CPU environment. Identical bytes across versions or machines are not guaranteed.

The [Python study](motion_order_study.py) checks the original training receipts before scoring. It sends only predictors and parameters through a local pipe to [Node](motion_order_check.cjs). Across 7,196 recurrent forecasts (86,352 bins), the largest Python versus JavaScript discrepancy in either sensor location or nominal interval radius was below 6 × 10⁻¹⁴ on this run. The repeatable check requires ≤10⁻⁶. Forecasts coincide up to the first differing input. We verified the per-hour MSE identity to 10⁻⁶ bpm².

Derived from Šaclová et al., [BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60), and Hidalgo, Alvarado, Botella, Aramendi, Velasco and Garnica, [HUPA-UCM v1](https://doi.org/10.17632/3hbcscwz44.1), [data paper](https://doi.org/10.1016/j.dib.2024.110559). Both sources use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We aggregate, filter and analyze their measurements and logs. They do not endorse this work.

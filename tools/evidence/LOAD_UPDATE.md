# Updating the glucose curve one measurement at a time

[Plan](LOAD_UPDATE_PLAN.md) at `047353d3` · [Coefficients frozen](load_update_fit.json) at `a3125541` · [Results](load_update_results.json) · [Independent verification](load_update_verify.py) · [Exploratory timing results](load_update_diagnostics.json)

In 94 people, adding a study-specific fit and a one-hour draw to the earlier
[fasting survey model](LOAD_FORECAST.md) lowered the two-hour mean absolute
error from **35.22 to 23.68 mg/dL**. A simple average of fasting and one-hour
glucose achieved **23.54**. These results support showing the new observation,
the earlier forecast and the simple alternative side by side.

There was a second, exploratory finding. Keeping just the 90-minute draw
in addition to fasting was enough for a good forecast of the last blood
measurement relative to using all three intervening draws. The earlier
observations mattered much more for estimating the **cumulative glucose mass
in a simulated urine collection**. The reference for that calculation is a model
driven by five measured blood samples. The experiment has no urine labels.

## Study design

All panels come from previous project analyses. For the main comparison
we used 53 first visits from Isaksen et al., Norway, to train a joint
model of the four post-load values in a 75 g oral glucose tolerance test.
We then scored A. Ahmadi's SUGAR data (v1, CC BY 4.0, our transformations
and analysis). [Provenance and study references](CHALLENGE.md) describe
the original workbooks and the mg/dL assumption for SUGAR. See the
[forecast comparison](LOAD_FORECAST.md) for eligibility and assay
limitations. The reverse direction trains on SUGAR and scores Norway.
Use of both studies in related analyses limits independent evidence.

The initial model predicts 30, 60, 90 and 120 minutes together.
One version uses fasting glucose alone (G). The other adds a single
summary (GP), the frozen survey network's median from fasting glucose,
age and BMI. In the latter only the summary depends on the survey fit.
The Norwegian regression can shift the starting level considerably.
The optional HbA1c model from the survey analysis is separate.

We condition the four-dimensional regression residuals on whatever
subset of the three early glucose draws is shown, using the covariance
and shrinkage in the [plan](LOAD_UPDATE_PLAN.md). This can revise earlier
unmeasured points as well as future ones. A revealed value is always
kept. A measured endpoint can score a prediction but cannot enter it.
The direct comparator is ridge regression on the available glucose
readings refit separately for each set. The midpoint averages fasting
and the last available draw. Only training people calibrate the bands.

## Where did the improvement come from?

| Paired comparison in SUGAR | Change in MAE [95% interval], mg/dL | Improved out of 94 |
|---|---:|---:|
| GP with minute 60 vs survey | −11.55 [−18.33, −4.90] | 59 |
| GP before further draws vs survey | −8.42 [−11.73, −4.95] | 68 |
| GP with minute 60 vs GP before | −3.13 [−8.03, +1.70] | 42 |
| GP vs G at minute 60 | −0.38 [−0.84, +0.07] | 54 |
| GP vs midpoint at minute 60 | +0.13 [−2.30, +2.58] | 42 |
| GP vs direct at minute 60 | +0.02 [−0.56, +0.59] | 48 |

The primary criterion was met. The separate criterion for crediting the
neural feature was missed. Most of the primary difference was already
present after the change of training study, before the hour arrived.
In the reverse direction, survey, GP before, GP at one hour and midpoint
MAEs were 33.01, 30.59, 21.42 and 21.28. The GP improvement against the
survey was similar (−11.59), with more of it after observing the hour.

The table resamples destination people 10,000 times, keeping the fits
fixed. Resampling both groups and refitting gave [−17.83, −3.70] for
the primary comparison. Leaving out each training person in turn gave
a range of −12.11 to −11.10, and leaving out a test person gave −12.58
to −10.51. Resampling omits survey training and selection uncertainty
and may understate dependence from original recruitment matching.

Permuting only the hour by each of the 93 nonzero cyclic shifts raised
mean MAE to 37.71 (range 32.29 to 42.22). Shifting just the survey
forecast gave 24.47 (23.59 to 25.72). The perturbation can break
associations between inputs. These numbers are descriptive.

## All observation sets

All rows include fasting. Error and bias are relative to the held-out
120-minute glucose. Bias is prediction minus observation. Coverage and
width refer to GP's nominal central 80% interval at that time. The last
column is MAE in **modeled** glucose mass reaching the bladder in two hours.

| Additional minutes | GP MAE | G MAE | Direct | Midpoint | GP bias | Coverage | Width | Mass MAE, mg |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| None | 26.81 | 28.59 | 28.59 | 52.41 | −9.97 | 84.0% | 92.95 | 207.89 |
| 30 | 26.06 | 26.68 | 26.66 | 29.29 | −1.40 | 80.9% | 86.76 | 180.05 |
| 60 | 23.68 | 24.06 | 23.66 | 23.54 | +3.20 | 83.0% | 78.56 | 80.33 |
| 90 | 16.29 | 16.52 | 16.49 | 21.85 | +1.40 | 75.5% | 47.23 | 87.17 |
| 30 and 60 | 23.50 | 23.83 | 23.45 | 23.54 | +3.76 | 80.9% | 75.52 | 80.19 |
| 30 and 90 | 16.80 | 17.05 | 17.19 | 21.85 | +2.30 | 78.7% | 53.43 | 74.70 |
| 60 and 90 | 16.96 | 17.25 | 17.48 | 21.85 | +2.17 | 76.6% | 51.08 | 23.24 |
| All three | 16.97 | 17.27 | 17.62 | 21.85 | +2.53 | 78.7% | 54.94 | 18.55 |

Among 16 SUGAR outcomes at or above 180 mg/dL, 12 exceeded the initial
GP upper bound and seven exceeded it with the hour observed. This group
was identified using the answer. It is a failure check. Overall, the
one-hour band covered the final measurement in 78 of 94 people but
the three hidden measurements simultaneously in only 55 of 94.
Each time gets its own calibration factor. Width can increase after
an observation even when conditional variance decreases.

**Timing analysis, exploratory.** Compared with knowing only fasting and
minute 90, giving all three early observations changed endpoint MAE by
+0.67 [0.06, 1.26] mg/dL and modeled mass MAE by −68.62 [−113.46, −30.30] mg.
Modeled mass came closer for 80 of 94. Reverse transfer gave −0.11
[−0.32, +0.10] mg/dL and −74.47 [−187.13, −11.19] mg, with the latter
closer for 51 of 53. Both mass contrasts also persisted on the
log(1 + mg) scale. These paired destination resamples were chosen after
reviewing the main results. They have no multiplicity adjustment.

The [mass calculation](SPARSE_COLLECTION.md) integrates the conditional
mean curve with straight segments. Both it and the reference assume a
pretest void, fixed 120 mL/min filtration, 190 mg/dL onset, trace loss
0.03% and a five-minute delay. They share the same nonlinear equation.
Their difference measures sensitivity to missing blood measurements
alone. It cannot validate renal physiology, urine concentration or the
response to a mixed meal. Integrating the mean path can differ from
averaging mass across possible paths.

## Smaller glucose-only transfer checks

Using all 57 Norwegian development visits and no survey input, compare
models with fasting and minute 60 available. HuMet follows the
[existing schedule](HUMET_PROTOCOL.md). [Bath](CHALLENGE_SITES.md)
contributes two sampling sites in the same men at rest and after exercise.
V denotes the elbow and A the heated hand. The filled exercise endpoint
was excluded. These are overlapping checks.

| Destination | n | G MAE | Direct | Midpoint | Last reading |
|---|---:|---:|---:|---:|---:|
| SUGAR | 95 | 24.27 | 23.82 | 23.50 | 41.54 |
| HuMet | 15 | 16.37 | 15.38 | 12.32 | 25.49 |
| Bath rest V | 10 | 17.01 | 17.40 | 16.43 | 34.16 |
| Bath rest A | 10 | 24.26 | 23.52 | 19.41 | 41.49 |
| Bath exercise V | 9 | 16.76 | 16.46 | 13.92 | 29.03 |
| Bath exercise A | 9 | 21.21 | 20.63 | 16.63 | 35.71 |

The midpoint beat the glucose-only joint model on MAE in every row.
The joint model's utility here is in updating all hidden points,
intervals and the linked simulation on one common clock.

## Reproduction

Use the two original workbooks from [the fasting study](LOAD_FORECAST.md#reproduction)
plus the Bath workbook and guide in `$challenges` and the three pinned HuMet
RDS files in `$humet`. Keep both folders outside this checkout. Add
pyreadr 0.5.9 and Node.js to the earlier analysis environment. The verification
reads worksheet XML, fits with augmented least squares, assimilates draws
one by one in reverse order, recalculates calibration in every fold and
evaluates mass in the actual browser engine for both main directions.

```sh
python -m tools.evidence.load_update "$challenges" --check
python -m tools.evidence.load_update_study "$challenges" "$humet" --check
python -m tools.evidence.load_update_verify "$challenges" --check
python -m pytest -q tests/test_load_update.py tests/test_load_forecast.py
```

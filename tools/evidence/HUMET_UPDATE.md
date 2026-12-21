# Should the next state start from the observation?

[Analysis plan](https://github.com/yj-yu/human-worldmodel/blob/7f6ad178e2859bd658ecbe85d8b197a94d6fb92d/tools/evidence/HUMET_UPDATE_PROTOCOL.md) · [Prior result](HUMET_TRAJECTORY.md) · [Data and study citations](HUMET.md) · [Public aggregate report](humet_update_results.json) · [Nested calibration](humet_update.py)

**A gain chosen on the other 14 people did not improve the paired glucose prediction.** Mean absolute error (MAE) was 13.55 mg/dL compared with 12.81 for retaining the original trajectory. This experiment asks how to use a measurement inside a particular predictive model. It makes no recommendation about measuring glucose or using actual lab results in care.

## Which information was available?

In the HuMet study of 15 healthy men each lunch followed one of two mornings in a fixed order. For each visit the model issues forecasts at noon using the earlier measurements from that visit and its planned actions. At 13:00 we observe plasma glucose, insulin and lactate. Store both the prediction and measurement. For the internal numerical state only, move a fraction k of the way from the prediction to the observed values. Retain the onset memory and earlier action traces. Recompute hours 2 to 4. A gain of zero preserves the initial forecasts. A gain of one inserts all three measured values. We grade the same future targets either way.

Remove one person's entire record. Within the 14 remaining people, fit again on each subset of 13 to predict the left-out training member. Choose one common gain for this outer fold from those predictions. The paired criterion uses 42 errors in glucose differences between lunches B and A. The level criterion uses 84 errors in individual glucose levels. Use that gain with a new model fitted to all 14 training people, on both visits of the excluded person. Repeat for each person. The other visit is never an input to an individual forecast.

For a training prediction at each endpoint let x be the forecast at one minus the forecast at zero, and y the observed value minus the forecast at zero. Minimizing the sum of |y − kx| gives a weighted median of y/x with weights |x|, clipped to [0,1]. Ignore x = 0. This interpolates the endpoint forecasts in calibration. We evaluate the actual recurrence on held-out people. With a nonnegative floor, interpolation is only approximate. In the main comparison the largest discrepancy in glucose was 0.201 mg/dL.

## Results

The score is within-person MAE of the glucose **difference** averaged over 14:00, 15:00 and 16:00, then over people. All cells are in mg/dL.

| Training rule | Preserve | Half | Replace | Paired gain | Level gain |
|---|---:|---:|---:|---:|---:|
| Predicted feedback | 12.815 | 13.459 | 15.689 | 13.552 | 12.624 |
| Measured feedback | 13.399 | 13.547 | 13.785 | 13.555 | 13.756 |
| All measured restarts | 13.291 | 13.484 | 13.843 | 13.291 | 13.294 |

**Primary result.** With trajectory training, the paired gain ranged from 0.00092 to 0.31225 with median 0.27790. Seven improved and eight worsened. Mean paired gain error minus preserve error was **+0.737 mg/dL**. The 2.5 and 97.5 percentiles from 10,000 resamples of fixed held-person differences were +0.080 and +1.463. The resamples omit training uncertainty, the training sets overlap and we already knew the two endpoint results. This interval does not establish population harm. The level gain gave a change of −0.190 [−0.960, +0.324] in an exploratory comparison.

The first two rows reuse the prior fitting rules. For row three we started at every available measured hour in each training episode and used predicted feedback to its end. To prevent later targets from dominating, each error targeting hour h has weight 1/h. Both optimization procedures reached the tolerance on all 120 distinct subsets (15 outer and 105 inner). The restart state matrix spectral radius ranged from 0.379 to 0.737 on the outer folds, compared with 0.783 to 0.890 for uninterrupted training. Every restart learner chose zero with the paired criterion. This is a result about this sample and loss.

## Which input moved the glucose prediction?

Use the original trajectory model. At 13:00 replace only the designated inputs, independently for each lunch. The middle column is the **signed shift in the mean B − A prediction** at 14:00. The last two are individual absolute errors averaged over participants in mg/dL.

| Inputs inserted | Shift at 14:00 | MAE at 14:00 | MAE over 14–16 |
|---|---:|---:|---:|
| None | 0.000 | 12.965 | 12.815 |
| Glucose | +1.479 | 14.324 | 13.165 |
| Insulin | −20.122 | 27.251 | 17.800 |
| Lactate | +1.386 | 13.220 | 12.832 |
| Glucose and insulin | −18.643 | 23.063 | 15.897 |
| Glucose and lactate | +2.865 | 14.637 | 13.202 |
| Insulin and lactate | −18.736 | 26.896 | 17.592 |
| All | −17.257 | 22.708 | 15.689 |

The observed mean insulin difference at 13:00 was −26.85 µU/mL. The mean forecast was +0.56. In all 15 outer fits the coefficient mapping current insulin to next glucose was positive, averaging +0.709 (mg/dL)/(µU/mL). Multiplying the change for each person by that person's fitted coefficient, then averaging, gives −20.12 mg/dL. This association among model variables does not identify an effect of insulin on the body. The transition can encode a phase of the response in its predicted assay values.

We propagated the three signed changes separately through the state matrix in source units and added a fourth term for each correction from clipping, including its later consequences. Their sum recovered the full update at every hour to within 10⁻⁹ in assay units. Two negative insulin forecasts after full replacement were floored. At 16:00 the floor term contributed −0.245 mg/dL to the glucose difference. This is one reason to keep all numerical constraints visible when interpreting a model.

[Transfer to two studies with independent blood measurements](HUMET_TRANSFER.md) tests whether the finding persists in other settings.

## Reproduction

Use the [pinned files](HUMET.md#reproduce) and the same Python environment. The 15 men's visits and raw observations are absent from the public report. Only group summaries of forecasts, coefficients, errors and gains are included.

```sh
OPENBLAS_NUM_THREADS=1 python tools/evidence/humet_update_study.py "$folder" --check
python -m pytest -q tests/test_humet_update.py
```

Omit `--check` for a new report. The tests verify the weighted median, exact restart weights, nested exclusions, invariance to withheld future outcomes and consistency with earlier scores. This cohort cannot tell us if the result transfers to another study, another visit order or another challenge.

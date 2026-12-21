# Does the right change have to go with the right meal?

[First analysis](ARRIVAL.md) · [Follow-up plan, written after the first results](https://github.com/yj-yu/human-worldmodel/blob/9b9108bd2d127c6c164660bc9bd1ec5b59a0fa4a/tools/evidence/ARRIVAL_SHIFT_PROTOCOL.md) · [Calculation](arrival_shift.py) · [All estimates](arrival_shift_results.json)

At both sites the forecast was almost always higher if the delayed entry was presented as a new meal. This change in level can explain much of a striking difference between the two studies. Yet the forecast shift for one meal could also contain information that a shift from another meal in the same person would lose.

We use one observed target, the glucose sensor reading in the bin ending 60 minutes after the bin start of each food entry. At +30 minutes, the model learns of the meal. The unseen target is another 30 minutes away. We keep the frozen networks and original issue selection. Delays are simulated.

## How far was the original forecast from the sensor?

Let **R** refer to replaying the meal at its original time, **N** to adding the same meal now, and **O** to omitting it. In this follow-up the main comparison uses **N minus R**, the opposite sign from the earlier study's secondary analysis. All errors are in mg/dL. A negative MAE difference favors the first method named.

| Same people and starts as the earlier study | Brno, 56 people | Duke, 14 people |
|---|---:|---:|
| Scored starts | 2,590 | 293 |
| R signed error, forecast − observed | −1.040 | −10.568 |
| N signed error | +2.579 | −6.621 |
| N higher than R | 98.98% | 98.90% |
| Observation below both | 52.02% | 32.97% |
| Observation above both | 39.98% | 61.88% |
| Contribution to N − R MAE from below | +1.838 | +1.148 |
| Contribution from above | −1.381 | −2.515 |
| Contribution from between or ties | +0.039 | +0.014 |
| **N − R MAE** | **+0.497** | **−1.353** |

Each contribution retains the denominator for all starts in that person, assigning zero outside that part, then averages people equally. The three contributions add to the total before rounding. Most targets lay on the same side of both predictions. At Duke, the higher of two low estimates often won.

Adding a **fixed 4** to R, chosen after viewing the mean shifts, gave MAE 16.616 in Brno and 19.039 at Duke. For comparison N scored 16.534 and 18.805. The paired N minus fixed differences were −0.082 [−0.219, +0.056] and −0.234 [−0.684, +0.192]. A constant vertical movement was competitive at this one endpoint. That alone cannot distinguish the value of a shift tailored to a particular start.

## Exchange one start's shift with another

For each start i in the same person, set `dᵢ = Nᵢ − Rᵢ`. Compare N with adding `dⱼ` to `Rᵢ` for another start j. Keep the same actual outcome. This preserves the person's set of shifts in expectation. Compute the absolute error for **each** alternative j and then average them. Using just the average shift and computing one error would give a different result.

| Which change was exchanged? | Starts, people | Ordered pairs | Matched MAE | Exchange MAE | Matched − exchange, 95% interval |
|---|---:|---:|---:|---:|---:|
| N − R, Brno | 2,590 · 56 | 140,858 | 16.534 | 16.656 | −0.122 [−0.253, +0.002] |
| N − R, Duke | 292 · 13 | 7,352 | 19.123 | 19.459 | −0.336 [−0.550, −0.127] |
| R − O, Brno | 2,590 · 56 | 140,858 | 16.037 | 16.656 | −0.620 [−0.772, −0.469] |
| R − O, Duke | 292 · 13 | 7,352 | 20.096 | 20.781 | −0.685 [−1.271, −0.080] |

One Duke participant had only one scorable start. Removing that person changes the mean error of N and R. Rows one and two are the primary follow-up comparisons. Matching the change to the right start reduced MAE for 32/56 and 10/13 people, respectively. Brno's interval spanned zero. Even at Duke, where the matching result was clearer, the difference was small relative to total errors.

In the last two rows **O** is the anchor and **R** supplies the matched prediction. The benefit from matching R − O was larger than the benefit from matching N − R by 0.498 [0.361, 0.633] in Brno and 0.349 [−0.260, 0.941] at Duke. The paired shifts share an estimate and can encode meal size, activity, clock and sensor history. These comparisons do not isolate nutrient absorption.

We also tested adding each person's **mean shift** to their own R across all starts, including singletons. For N minus this alternative the estimates were +0.007 [−0.122, +0.130] in Brno and −0.207 [−0.405, −0.002] at Duke. Both the mean-shift and exchange analyses access the distribution of that person's changes in retrospect. They are not online policies.

## Recalibrate the level using the other people

In each study, for each person, take the median residual of the midpoint between R and N among **other** people, with equal weight per person. Add this value to both forecasts. Recompute offsets when resampling and leave out all copies of the recipient. The recalibrated predictions retain their original separation.

| Site | Offsets across held-out people | R MAE | N MAE | N − R after adjustment |
|---|---:|---:|---:|---:|
| Brno | −2.66 to −2.33 | 16.097 | 16.184 | +0.087 [−0.067, +0.220] |
| Duke | +6.34 to +8.00 | 18.662 | 18.366 | −0.296 [−0.704, +0.174] |

In both studies the contrast became smaller and its interval spanned zero. This calculation consults labels in the evaluation population and does not preserve untouched external validation. The Brno networks also share training subjects across folds. A future application would need a separate calibration sample or earlier resolved outcomes.

## Compare four points on a trajectory

Now retain the starts observed at all four leads, 2,503 from 56 people in Brno and 290 from 14 people at Duke. Average absolute error equally over +15, +30, +60 and +120 minutes **after** the message. For each start add its own +30 shift to R at all four leads. Also subtract the shift from N. These artificial paths have exactly the other's level at +30 and can differ everywhere else.

| Average over leads | R | N | R plus shift | N minus shift | N versus R plus shift |
|---|---:|---:|---:|---:|---:|
| Brno | 14.317 | 14.666 | 14.669 | 14.736 | −0.003 [−0.114, +0.105] |
| Duke | 17.704 | 17.208 | 17.184 | 18.265 | +0.024 [−0.483, +0.435] |

The averages are close, but the reverse operation of lowering N yielded larger average errors than R by 0.420 [0.309, 0.523] and 0.561 [0.260, 0.840]. Absolute error is nonlinear. Agreement at +30 forces one of the four terms in each level-matched comparison to zero. Neither hybrid is a proposed physical trajectory.

**Scope.** Unadjusted 95% percentile intervals use 10,000 paired draws of participants, keeping model weights fixed. No recalibration draws were lost. Ordered pairs count computations. They are dependent and were not resampled individually. We verified exchange expectations both by direct enumeration and by sorting the changes and using cumulative sums. [Reproduction, source versions and credits](ARRIVAL.md#reproduction-and-credits)

The experiment shows why choosing an ingestion timestamp solely by forecast error is risky. Independent intake times and reporting delays, a calibration sample and fixed sensor alignment are needed to separate logging from a time-varying physiological response.

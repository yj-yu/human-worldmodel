# What did a local update learn from the diary?

[Initial plan](https://github.com/yj-yu/human-worldmodel/blob/e82f5a51d6ed88a961484f761a4fe3d283f84980/tools/evidence/LOCAL_PROTOCOL.md) · [Chronological results](local_results.json) · [Follow-up after seeing these results](https://github.com/yj-yu/human-worldmodel/blob/e606faffd94e6840a59826adf28db88a1745899a/tools/evidence/LOCAL_MATCH_PROTOCOL.md) · [Exchanges](local_match_results.json) · [한국어](../../docs/56-local-fit.md) · [Offline-capable demo](https://yj-yu.github.io/human-worldmodel/#world/local-fit)

The [recurrent predictor](ARRIVAL.md) already takes the available meal and activity log into account. Does giving those inputs directly to a **second, local fit** improve the next forecast? In an exploratory replay of two public datasets we found a small gain at 30 minutes for glucose after a recent intake. We could not extend the finding to later glucose times, heart rate or the accuracy of a person's response to changing the meal.

## What the learner knew

At every eligible half hour we retained the earlier diary, withheld new future starts and predicted the sensor channels up to two hours ahead. At the next half hour, any 30-minute outcome already received could be used to update the learner. A 120-minute forecast had to wait four half hours for its own target. Each measurement entered a fit once per lead. A missing measurement skipped its update. No projected or simulated measurement was a target.

The readings are retrospective five-minute aggregates. Delivery at bin end and 15-minute consumption durations are assumptions. We used all 24,083 issues in 60 Brno recordings from 56 people and 4,256 in 15 Duke recordings. The observer uses the original held-out Brno folds and the full Brno fit at Duke. All local learning restarts with each recording. No Duke labels are used for shared weights. Unlike the frozen transfer test, this procedure learns from **earlier labels in the target recording**.

- **Fixed** uses the frozen neural prediction. **Hold** carries the most recent observation forward.
- **Offset** learns a shrunk intercept from prior observed-minus-predicted errors. **Context** adds recent sensor mean, last deviation, expected change and sine and cosine of time of day.
- **Action** adds carbohydrate, fat and protein delivered, and activity and sleep fractions in the preceding 30 minutes. The Duke reader has no movement or sleep logs. All methods learn from the same frozen errors with the same standardization, clipping and ridge penalty. We keep separate statistics per signal and lead. See the [full equations](LOCAL_PROTOCOL.md).
- We averaged losses within person across the relevant forecasts and then equally across people. We resampled participants in pairs of methods 10,000 times within each dataset and took the 2.5th and 97.5th percentiles. Negative changes favor the first method. Intervals hold fits fixed. They cannot account for data reuse, diary error or exploration.

## Rolling updates after recent intake

After at least 24 hours elapsed, we selected issues with ≥10 g carbohydrate delivered in the previous half hour. This restriction affects the score. We kept learning on all earlier resolved forecasts, including day one. The primary comparison was Action minus Context for glucose at a 30-minute lead in Brno, with Duke as a second test.

| Glucose, 30-minute lead | Brno | Duke |
|---|---:|---:|
| Issued / scored / people | 2,698 / 2,649 / 56 | 304 / 303 / 14 |
| Previous targets per scored issue, mean (range) | 211.0 (27–480) | 166.5 (10–358) |
| Hold MAE, mg/dL | 22.375 | 19.707 |
| Fixed | 16.787 | 17.709 |
| Offset | 16.796 | 17.662 |
| Context | 16.450 | 16.980 |
| Action | 16.280 | 16.186 |
| **Action − Context** | **−0.170 [−0.289, −0.058]** | **−0.794 [−1.293, −0.337]** |
| People improving over Context | 32 of 56 | 11 of 14 |
| Action − Fixed | −0.507 [−0.740, −0.285] | −1.523 [−2.026, −1.028] |
| Action − Hold | −6.094 [−6.858, −5.350] | −3.521 [−5.358, −1.518] |

Dropping one participant at a time gave primary estimates between −0.184 and −0.144 in Brno and between −0.892 and −0.652 at Duke. At Duke the additive intercept did little. Both Context and Action helped relative to Fixed. Adding action inputs to the correction also reduced 30-minute errors on other issues to a lesser extent. These comparisons do not isolate the biological effect of a nutrient.

| Action minus Context MAE, after day one | Brno | Duke |
|---|---:|---:|
| Glucose at +30, other issues | −0.026 [−0.039, −0.013] | −0.045 [−0.078, −0.015] |
| Glucose at +30 after ≥10 minutes active | −0.078 [−0.178, +0.013] | No activity log |
| Glucose at +60 after intake | −0.032 [−0.131, +0.061] | −0.343 [−0.863, +0.137] |
| Glucose at +120 after intake | +0.048 [−0.017, +0.110] | −0.083 [−0.362, +0.179] |
| Heart rate at +30 after intake, bpm | +0.018 [−0.078, +0.096] | +0.016 [−0.287, +0.270] |

All units except heart rate are mg/dL. In the 30-minute heart-rate comparison Action had higher MAE than Fixed in both places (10.11 vs 9.97 and 9.11 vs 8.78 bpm). The full results include earlier issues, denominators for each channel and all six signal and horizon combinations.

### Does learning a width help?

Each prediction has a nominal 90% interval. We also tracked previous absolute errors relative to the original half-width to adjust the next width. The weighted interval score (WIS) penalizes width and misses as well as the point error. Lower is better. These are the same post-intake subjects and glucose lead as the primary comparison.

| Estimated level and width | Brno coverage / width / WIS | Duke coverage / width / WIS |
|---|---:|---:|
| Fixed, original | 90.7% / 75.15 / 8.864 | 89.4% / 78.05 / 9.733 |
| Action, original | 91.7% / 75.15 / 8.560 | 90.6% / 78.05 / 8.908 |
| Action, updated | 93.4% / 81.67 / 8.618 | 88.6% / 76.01 / 9.045 |

At the same corrected point the WIS change for updated versus original widths was +0.058 [−0.013, +0.126] and +0.137 [−0.009, +0.293]. The change at the longer leads in Brno was also unfavorable. This rule cannot be assumed to repair coverage at a new site. We retain the original intervals and make the alternative available for research comparisons.

## Freeze after an equal number of updates and exchange coefficients

A local action feature could help by correcting a bias common to many people. In the follow-up we froze both readouts after each recording’s **first 96 observed target pairs**, scored later eligible 30-minute glucose targets and compared different assignments of the same coefficients. This changes both the learning rule and the test cases from the earlier experiment.

Let C be the six Context coefficients padded with zeros, A the eleven Action coefficients, and D = A − C. Predict with the recipient’s own features and neural forecast in every case. Compare Aᵢ with Cᵢ + Dⱼ for each other person j in the same held-out fold. The new correction still uses the recipient’s Context fit. D captures how adding action variables changed **all** coefficients. We use the same ±20 mg/dL cap after summing the terms.

| After recent carbohydrate, MAE in mg/dL | Brno | Duke |
|---|---:|---:|
| People / recordings / scored issues | 56 / 60 / 2,183 | 14 / 14 / 225 |
| Ordered person pairs | 392 | 182 |
| Fixed | 17.014 | 19.180 |
| Own C | 16.821 | 18.566 |
| Own A | 16.803 | 18.074 |
| Own C plus each other D, errors averaged | 17.031 | 18.505 |
| Own C plus the mean of the other D vectors | 16.889 | 18.351 |
| Mean distance moved by exchanging D | 2.845 | 3.176 |
| **Own A minus exchanging D** | **−0.228 [−0.441, −0.021]** | **−0.431 [−1.210, +0.162]** |
| People with a smaller error using own D | 40 of 56 | 9 of 14 |
| Own A minus own C | −0.017 [−0.162, +0.141] | −0.492 [−0.989, −0.085] |
| Own A minus exchanging all of A | −0.541 [−0.839, −0.249] | −0.587 [−1.359, +0.113] |
| Own A minus exchanging only the five action coefficients | −0.330 [−0.585, −0.088] | −0.574 [−1.465, +0.120] |

In Brno, matching the additional coefficients helped relative to an exchange, but adding them to the person's own context fit offered little benefit in this fixed-prefix test. At Duke, the change relative to the recipient’s own context fit was clearer than the exchange comparison. A borrowed correction can be harmful. Both comparisons matter.

| Earlier targets | Brno, people / issues | Own A minus exchanging D | Duke, people / issues | Own A minus exchanging D |
|---|---:|---:|---:|---:|
| 48 | 56 / 2,570 | −0.122 [−0.286, +0.034] | 14 / 283 | −0.414 [−0.913, +0.017] |
| 96 | 56 / 2,183 | −0.228 [−0.441, −0.021] | 14 / 225 | −0.431 [−1.210, +0.162] |
| 192 | 52 / 1,448 | −0.337 [−0.587, −0.102] | 13 / 105 | −0.587 [−2.387, +1.032] |

**These rows use different targets.** Larger prefixes leave fewer later issues and sometimes fewer people. The table cannot establish the benefit of collecting another 96 readings. Without the carbohydrate restriction the estimates for 96 prior targets were −0.046 [−0.078, −0.017] and −0.042 [−0.090, −0.004] on 17,964 and 2,809 issues.

We averaged over each donor’s recordings, other people, issues within the recipient and finally people. One bootstrap stratum per held-out fold in Brno and one stratum at Duke. Every resample excludes every copy of the recipient as donor. No singleton groups or discarded draws occurred. A donor's prefix may mature on another date. The comparison is diagnostic. No donor record is needed by the application.

## Does retaining earlier history help on the same targets?

[Plan after seeing the exchange scores](https://github.com/yj-yu/human-worldmodel/blob/9491e3d473f62b2e6eea88c21215737e2d1f887f/tools/evidence/LOCAL_LENGTH_PROTOCOL.md) · [All comparisons](local_length_results.json) · [Batch and direct verification](local_length.py)

We fixed the test times to those of the 192-pair analysis and varied which prior pairs the **same** learner used. The table compares 30-minute glucose MAE on the post-intake subset. Every row uses 52 people and 1,448 cases in Brno and 13 people and 105 cases at Duke. Numbers refer to resolved forecast errors, ordered within each recording. The calibration sets include times without food.

| Available prior pairs | Brno Context | Brno Action | Duke Context | Duke Action |
|---|---:|---:|---:|---:|
| Fixed network only | 16.761 | 16.761 | 19.990 | 19.990 |
| First 48 | 16.727 | 16.871 | 19.725 | 19.418 |
| First 96 | 16.662 | 16.740 | 19.439 | 18.500 |
| 145 to 192 | 16.581 | 16.458 | 19.557 | 18.790 |
| 97 to 192 | 16.538 | 16.339 | 19.452 | 18.661 |
| First 192 | 16.518 | 16.389 | 19.393 | 18.217 |
| Latest 96 at each issue | 16.462 | 16.355 | 19.420 | 18.560 |
| All resolved at each issue | 16.369 | 16.227 | 19.341 | 18.021 |

- **Primary comparison.** With Action the change from retaining the first 96 in addition to the next 96 was +0.050 [−0.148, +0.253] in Brno and −0.444 [−1.398, +0.378] at Duke. Neither established the value of the earlier history. Using only the second 96 rather than only the first gave changes of −0.401 [−0.772, −0.048] and +0.161 [−1.205, +1.531]. The first site’s apparent advantage at 192 over the initial 96 can reflect recency.
- Continuing to update with every resolved pair versus stopping at 192 gave −0.163 [−0.311, −0.021] and −0.195 [−0.631, +0.189] for Action. Continuing with all history versus using only the most recent 96 at each issue gave −0.128 [−0.321, +0.065] and −0.538 [−1.063, −0.111].
- Without restricting recent food, the same continuing versus frozen comparison gave −0.081 [−0.128, −0.040] on 12,278 issues in Brno and −0.090 [−0.156, −0.033] on 1,465 issues at Duke. These are small changes. There is no single established history length. The code recomputes all prefix and moving-window predictions from their individual design matrices and checks the earlier frozen and continuing estimates.

## Reproduction

Use the [CPU environment and source preparation](ARRIVAL.md#reproduction-and-credits) including `arrival_train.py`. Keep private inputs and fits outside the checkout. With the pinned fits, reproducing the statistics requires no new neural network training.

```bash
python tools/evidence/local_study.py "$work/brno" "$work/duke" "$work/first" --check
python tools/evidence/local_match.py "$work/brno" "$work/duke" "$work/first" --check
python tools/evidence/local_length.py "$work/brno" "$work/duke" "$work/first" --check
python tools/evidence/local_check.py "$work/brno" "$work/duke" "$work/first"
# For the V8 cross-check, use Node 24 on PATH
python tools/evidence/local_browser.py "$work/brno" "$work/duke" "$work/first"
python -m pytest -q tests/test_local_browser.py tests/test_local_study.py tests/test_local_match.py tests/test_local_length.py tests/test_timeline_personal.py tests/test_local_journal.py
python -m pytest -q tests/test_pages_demo.py -k local_learning_counts
```

Two separate training runs reproduced all three reports byte for byte. Frozen MAEs, counts and intervals were checked against the earlier publication files. The batch procedure uses prefix sums of the normal equations. The Python [measurement-by-measurement implementation](../../src/human_worldmodel/learning/personal.py) uses recursive inverse updates. They agreed within 10⁻¹² for 577,992 Brno and 102,144 Duke locations and as many adjusted half-widths given the same observer outputs. A [Node check](local_browser.cjs) fed the same frozen outputs to the browser readout, which uses a Cholesky factorization. The maximum difference from the batch study was below 0.00000000000005 over the same 680,136 estimates and radii. A separate two-language journal test checked out-of-order and same-minute observations. Separate pooling reproduced the two primary point estimates and intervals. The exchanges were checked with a second fit by augmented least squares and direct enumeration of ordered pairs. Agreement checks concern computation.

Šaclová et al. [BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Cho et al. [BIG IDEAs Lab 1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). We aligned the streams and calculated errors and calibration summaries. Only Brno was used for shared weights. No personal parameters or histories are included. The comparisons are exploratory, without multiplicity adjustment or independent registration. They concern sensor prediction and cannot establish clinical safety or an intervention effect.

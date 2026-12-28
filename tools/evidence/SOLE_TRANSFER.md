# Does the pressure path transfer to another laboratory?

## Takeaway

The comfortable walk helped predict a person's fast walk under the conditions of the second study. On the primary right side, a fixed coefficient trained in Luxembourg reduced average path error in Brazil by **28.8% relative to the Luxembourg fast mean**. A simple alternative, using the comfortable path unchanged, had **lower** mean error still (6.65 versus 6.89). With just one pass the fitted model lost most of its advantage over the population mean. The data support collecting a reliable comfortable path. They leave substantial uncertainty over how to turn it into a fast one.

This is a secondary analysis of public data. It addresses the net centre of pressure (CoP) at **known** fractions of foot contact. It cannot infer a skin pressure map, diagnose a gait disorder or predict future toe-off from partial measurements.

## Design

The [locked plan](SOLE_TRANSFER_PROTOCOL.md) and the [source model](sole_path_model.json) at [7729a51d](https://github.com/yj-yu/human-worldmodel/tree/7729a51d0b80cb4884b156fa1996f22f7b4a2ffb/tools/evidence) preceded computation of the second laboratory's pressure paths and losses. Primary training used [Schreiber and Moissenet 2019](SOLE_PATH.md). A feature of interest is the transfer of an individual's deviation from the comfortable mean, relative to a new condition's mean. The first-laboratory coefficient was 0.663473 on the right and 0.554320 on the left. No coefficient, mean, speed adjustment or phase shift was learned from Brazil in the main comparison.

Test data come from [Fukuchi, Fukuchi & Duarte 2018, PeerJ 6, e4640](https://doi.org/10.7717/peerj.4640), [Figshare 5722711 v6](https://doi.org/10.6084/m9.figshare.5722711.v6), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We transformed supplied force-plate positions into heel and metatarsal coordinates, sampled 10–90% of stance at 81 instants and aggregated by foot, pass, condition and participant. Both labs paired conditions within the visit. Footwear, equipment, marker placement and speed instructions should not be assumed equivalent. The second protocol targeted 30% above comfortable speed. This project's earlier treadmill work used the same release for a different outcome. No between-visit or new-population claim follows from those observations.

### Which records entered?

| Foot and pace | Passes | No single assigned plate | Split tokens ignored | Plates shared with other foot | Candidates | Accepted contacts | Passes kept | People |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| R comfortable | 534 | 91 | 42 | 16 | 639 | 615 | 429 | 42 |
| R fast | 572 | 125 | 91 | 3 | 572 | 562 | 442 | 42 |
| L comfortable | 534 | 106 | 38 | 11 | 666 | 635 | 417 | 42 |
| L fast | 572 | 136 | 86 | 4 | 618 | 592 | 423 | 42 |

The same pass can supply both feet and more than one eligible contact per foot. Annotations determine the side. Across the four rows 91 candidate contacts failed a prespecified check. Clock mismatch excluded 24, invalid axes 22, medial ordering 1, contact criteria 28 and inadequate load 16. See [all counts by condition](sole_transfer_results.json). The 42 paired people include 24 younger and 18 older participants. Mean observed comfortable and fast speeds were 4.51 and 5.68 km/h for the right analysis and 4.50 and 5.67 km/h for the left.

### Errors without calibration

For each person take the root mean squared Euclidean distance over stance, then average across people. One unit equals one percentage point of the heel-to-metatarsal span. The forward and medial columns separately use root mean squared component errors. They cannot be summed to recover the total.

| Predictor | R error | R forward | R medial | L error | L forward | L medial |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Frozen fast mean | 9.67 | 7.74 | 4.57 | 12.35 | 10.33 | 6.07 |
| **Fitted fraction** | **6.89** | 5.70 | 2.90 | **10.06** | 9.04 | 3.94 |
| Fixed half | 7.26 | 5.97 | 3.11 | 10.18 | 9.11 | 4.04 |
| Full fraction | 7.02 | 5.79 | 3.07 | 10.30 | 9.09 | 4.42 |
| Unchanged comfortable | 6.65 | 5.39 | 3.04 | 10.40 | 9.30 | 4.17 |
| Translation only | 8.45 | 7.12 | 3.36 | 11.09 | 9.97 | 4.27 |
| Shape only | 8.48 | 6.62 | 4.29 | 11.70 | 9.60 | 6.04 |
| Separate translation and shape fractions | 6.90 | 5.72 | 2.89 | 10.09 | 9.03 | 4.01 |

| Paired difference in error | R change [95% interval] | Improved / 42 | L change [95% interval] | Improved / 42 |
| --- | ---: | ---: | ---: | ---: |
| Fit minus mean | −2.79 [−3.60, −1.98] | 37 | −2.29 [−3.30, −1.07] | 38 |
| Fit minus half | −0.38 [−0.61, −0.13] | 26 | −0.12 [−0.24, +0.03] | 36 |

Intervals use 10,000 paired participant bootstraps, conditional on the frozen model. Each foot gave 0 of 10,000 shuffled pairings as favourable as the original for fit versus mean (add-one fraction 1/10,001). Exchangeability can be affected by age, geometry, pace or repeated marker placement. The sides are dependent and secondary intervals are unadjusted. Mean fit errors were biased forward by 2.54 and 1.08 points on R and L and lateral by 1.54 and 2.48. Target minus source average medial position differed by +3.35 and +3.76 on R and +5.61 and +5.59 on L for comfortable and fast walks respectively. The corresponding forward shifts were −0.76 and −3.04 on R and +0.33 and −0.90 on L.

The squared score splits into a temporal mean and a residual shape term. For the right fast mean these were 109.83 and 46.33, falling to 86.74 and 22.29 with the fitted fraction. On the left the corresponding components were 431.17 and 139.85, falling to 395.41 and 134.18. The squared losses are sensitive to extreme records. The left fitted root of the pooled squared score was 23.01, compared with the main mean of individual root scores of 10.06. This warrants a measurement audit.

### Locked checks

| Check | R n | R mean | R fitted | R half | R unchanged | L n | L mean | L fitted | L half | L unchanged |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Younger | 24 | 10.91 | 8.10 | 8.46 | 8.36 | 24 | 14.65 | 12.01 | 12.17 | 12.54 |
| Older | 18 | 8.02 | 5.27 | 5.67 | 4.37 | 18 | 9.29 | 7.46 | 7.52 | 7.55 |
| First eligible pass | 42 | 10.34 | 9.94 | 9.59 | 11.80 | 42 | 20.92 | 20.56 | 20.47 | 22.69 |
| In speed range | 40 | 9.96 | 7.17 | 7.56 | 6.73 | 39 | 12.21 | 9.89 | 10.00 | 10.52 |
| 5 N threshold | 42 | 9.65 | 6.80 | 7.20 | 6.56 | 42 | 11.00 | 8.34 | 8.49 | 8.68 |
| 15–85%, 100 N | 42 | 9.93 | 7.01 | 7.44 | 6.54 | 42 | 12.12 | 9.70 | 9.83 | 10.16 |
| **Other target people supply both means** | 42 | 8.54 | 6.31 | 6.63 | 6.65 | 42 | 11.48 | 10.06 | 10.14 | 10.40 |

Only the final row uses fast recordings from the second site to construct predictions. It replaces the two population means with leave-one-participant-out averages and reuses the original coefficients. It does not qualify as uncalibrated external prediction.

## Reproduce

Use Python 3.12 with NumPy 2.5.5 and SciPy 1.18.1. The [source reproduction](SOLE_PATH.md) is separate. The following check only needs its committed model.

```sh
mkdir -p /tmp/pressure-wbds
curl -fL https://ndownloader.figshare.com/files/68194516 -o /tmp/pressure-wbds/WBDSascii.zip
curl -fL https://ndownloader.figshare.com/files/68504641 -o /tmp/pressure-wbds/WBDSinfo.csv
python tools/evidence/sole_transfer.py /tmp/pressure-wbds --check
python -m pytest tests/test_sole_path.py tests/test_sole_transfer.py
```

Both raw file hashes and the training artifact are verified. The only change needed after the first scoring attempt was to serialize NumPy pass totals as JSON integers. An input-shape guard was also moved ahead of indexing. Neither change affected eligibility or scoring. The [result file](sole_transfer_results.json) contains aggregate paths, screens, loss components, sensitivities and counts. The default 3D force view draws first-site mean paths and pointwise quartiles. The separate [path prediction view](../../docs/98-pressure-prediction.md) uses an explicitly labelled example or a local CSV. It suppresses the force arrow because the fitted model predicts a path only.

## Follow-up prompted by the observed dispersion

After seeing the high squared errors and the first-pass results, investigate the assigned contacts. This is an exploratory, post hoc check, separate from the locked analysis. Flag a contact if the median forward position over 20–40% is outside −50 to 200% span, or the absolute median medial position exceeds 60% span. Inspect whether the opposite foot would pass the same check at the same force-clock interval. Do not reassign. Tabulate sensitivity to omitting flagged contacts before pass aggregation and to using a pointwise median over passes without position screening. Additionally compare inputs from 1, 2, 3, 5 and 8 comfortable passes using a common participant set, the original fast mean per person and fixed parameters. This is a repeatability diagnostic within the available passes. It cannot identify a minimum clinical sample size.

## Measurement and repeatability audit

This analysis followed inspection of the locked results. [Commit 3fc6674a](https://github.com/yj-yu/human-worldmodel/blob/3fc6674aee23178cc196c3f909e7da0494eb8ac3/tools/evidence/SOLE_TRANSFER.md) records the rationale and geometry check. The [audit script](sole_audit.py) verifies that the original contacts, pass totals and all eight primary scores reappear before writing [aggregate diagnostics](sole_audit_results.json).

**Five of 2,404** accepted contacts fell outside the broad window in the annotated foot (R fast 1, L comfortable 1, L fast 3). All five fell inside it using contralateral markers at exactly the same times. This discrepancy could reflect assignment, time alignment or marker problems. It is not proof of the source of error. No side was swapped. Omitting those contacts removes four complete pass-by-side averages. All 42 paired people remain. An alternative check uses pointwise medians across passes for both conditions with the original eligibility. Changing the aggregation changes the target as well as the input.

| Analysis | R mean | R fitted | R unchanged | Fit − unchanged [95%] | L mean | L fitted | L unchanged | Fit − unchanged [95%] |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Locked | 9.67 | 6.89 | 6.65 | +0.24 [−0.61, 1.04] | 12.35 | 10.06 | 10.40 | −0.34 [−1.60, 0.89] |
| Omit flagged contacts | 8.59 | 5.85 | 5.59 | +0.25 [−0.59, 1.06] | 9.13 | 6.52 | 6.52 | +0.01 [−1.19, 1.17] |
| Median over passes | 8.58 | 5.23 | 5.07 | +0.16 [−0.70, 1.00] | 10.72 | 7.85 | 8.27 | −0.42 [−1.54, 0.75] |

The fitted versus unchanged comparison, including its intervals on the locked sample, is an additional post hoc contrast. Percentiles use 10,000 paired resamples of people with the model held fixed (seeds 20270108 and 20270109). No interval excludes zero. Independently rounding two averages and their difference can give different last digits.

### How many comfortable passes are available?

Here the number of **comfortable** passes varies, while every eligible fast pass still contributes to the target. This differs from the first-pass check above, which uses one pass on each side of the prediction. Require at least eight comfortable passes per person and keep the same people for every column within a side and analysis. Randomly permute each person's comfortable passes 1,000 times, take nested prefixes without replacement and repeat scoring with the original coefficients. Each cell gives mean error over random draws of passes. The two differences are fit minus unchanged.

| Passes | R mean | R fitted | R half | R unchanged | Difference | L mean | L fitted | L half | L unchanged | Difference |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 8.51 | 7.07 | 6.92 | 7.96 | −0.89 | 9.38 | 7.58 | 7.62 | 8.35 | −0.76 |
| 2 | 8.51 | 6.53 | 6.58 | 6.90 | −0.37 | 9.38 | 7.21 | 7.31 | 7.33 | −0.12 |
| 3 | 8.51 | 6.28 | 6.43 | 6.44 | −0.16 | 9.38 | 7.05 | 7.17 | 6.88 | +0.17 |
| 5 | 8.51 | 6.05 | 6.28 | 6.00 | +0.05 | 9.38 | 6.90 | 7.05 | 6.49 | +0.41 |
| 8 | 8.51 | 5.89 | 6.19 | 5.68 | +0.21 | 9.38 | 6.80 | 6.96 | 6.23 | +0.57 |

The right subset has 37 people, the left 34. The unchanged path closes the gap as more comfortable passes enter the average. Omitting flagged contacts leaves these right results unchanged and moves the left fitted-minus-unchanged difference from −0.42 with one pass to +0.95 with eight. These are **descriptive** reversals. The subsets, known errors, shared fast targets and shared recording session limit interpretation. The 2.5th and 97.5th percentiles in the JSON describe repeat sampling from the same recorded passes, not population confidence intervals. No optimum or switch threshold is established.

```sh
python tools/evidence/sole_audit.py /tmp/pressure-wbds --check
```

# Which early postmeal readings improve a probability forecast?

[Research draft](https://yj-yu.github.io/human-worldmodel/research/passage.html) · [Sensor transfer and repeat visits](PASSAGE_DEVICES.md) · [Follow-up plan 67f92c7](https://github.com/yj-yu/human-worldmodel/blob/67f92c748bea4ca5d23d826b4cca6207814684bb/tools/evidence/PASSAGE_PREFIX_PROTOCOL.md) · [Hazard fit 184948d](https://github.com/yj-yu/human-worldmodel/blob/184948d6a20d0c371fd88395746ae236a223248c/tools/evidence/prefix_hazards.json) · [Full results](prefix_results.json) · [Original study](PASSAGE.md)

**Given a reading at +15 and knowledge that the level was never reached, seeing +10 also improved the estimate of when a rise would first occur.** When +10 and +15 were already visible, adding +5 had no consistent advantage. The same pattern appeared in a second model family. The transfer forecasts still overestimated early visits. The analysis is exploratory. The original comparison and both sites had been seen before this follow-up.

## Hold the event history fixed

Take a meal for which none of the first three five-minute CGM bins reached the last premeal median plus 20 mg/dL. At +15, predict the first visit by each of the next nine endpoints, +20 through +60. A visit remains counted if the reading later falls. We kept all qualifying meals with a complete first hour and the same total nutrient limits, 15-minute intake assumption and per-person weighting as in [the original plan](PASSAGE_PROTOCOL.md).

The earlier endpoint comparator knew the latest value but discarded even the fact that the first two values were below the threshold. We now condition the same multivariate Gaussian on the exposed values **and on that fact**. The model parameters, forecast clock, meal, history, outcomes and subjects are identical across rows within each column.

| Exact observations, all given no visit through +15 except the last row | Brno, 56 people, 670 starts | Duke, 14 people, 166 starts |
|---|---:|---:|
| None | 0.206540 | 0.216363 |
| +15 | 0.185573 | 0.185631 |
| +5 and +15 | 0.185034 | 0.181790 |
| +10 and +15 | 0.179341 | 0.175207 |
| All three | 0.179820 | 0.175677 |
| +15 only, ignoring earlier survival | 0.186189 | 0.185995 |

The score averages squared errors in cumulative visit probabilities over endpoints, then starts, then people. Smaller is better. The follow-up's main comparison of all three against +15 with survival gave **−0.00575** [−0.01132, −0.00018] in Brno and **−0.00995** [−0.01546, −0.00512] at Duke. Scores improved for 36/56 and 11/14 people. Leaving out any single test participant kept the mean difference negative, with ranges [−0.00691, −0.00495] and [−0.01087, −0.00800]. The benefit of including survival alone at a fixed +15 value was much smaller, −0.00062 and −0.00036 respectively. Both intervals for that contrast included zero.

| Change to the information available | Brno, paired difference [95% interval] | Duke, paired difference [95% interval] |
|---|---:|---:|
| Add +15 to survival | −0.02097 [−0.02743, −0.01458] | −0.03073 [−0.04127, −0.01909] |
| Add +10 to +15 | −0.00623 [−0.01192, −0.00054] | −0.01042 [−0.01603, −0.00566] |
| Add +5 to +10 and +15 | +0.00048 [−0.00013, +0.00111] | +0.00047 [+0.00004, +0.00089] |
| Add +5 to +15 | −0.00054 [−0.00487, +0.00371] | −0.00384 [−0.00798, +0.00007] |
| Add +10 to +5 and +15 | −0.00521 [−0.00913, −0.00119] | −0.00611 [−0.00868, −0.00384] |

In the locked all-Brno model, one mg/dL higher at +10 with +5 and +15 held fixed moved the expected +30 reading **down** by 1.030 mg/dL. Raising +15 alone moved it **up** by 1.387. Thus two histories arriving at the same +15 level can have quite different extrapolations. These coefficients are sensitivities of a predictor. They are neither physiological rates nor a license to change readings.

## Does a direct event model support the same interpretation?

At each later time we fitted a separate regularized logistic model for the conditional probability of a first visit among people still at risk. The cumulative probability is one minus the product of the probabilities of avoiding a visit. All estimates used only training participants. Time-zero terms included premeal readings, time of day, initial clock offset and three nutrients. The successive additional predictors were change from baseline, change over the most recent five minutes and the preceding five-minute change.

| Direct model among survivors | Brno | Duke |
|---|---:|---:|
| Cumulative frequency alone | 0.223105 | 0.212475 |
| Time-zero terms | 0.207679 | 0.207178 |
| Also +15 | 0.187118 | 0.180895 |
| Also +10 | 0.179035 | 0.170465 |
| Also +5 | 0.179589 | 0.170104 |

Adding +10 to +15 improved scores in 43/56 and 14/14 people, with means −0.00808 [−0.01203, −0.00402] and −0.01043 [−0.01514, −0.00654]. The additional change from revealing +5 was small, positive in Brno and negative at Duke. For the direct model with all three readings versus the Gaussian with all three, the paired intervals spanned zero at both sites. We did not test equivalence.

**Early probabilities remain unreliable.** Among Duke survivors, the cumulative fraction by +30 was 23.0%. The full Gaussian forecast 37.3% and the full hazard model 35.7%. At +60 the corresponding fractions were 63.6%, 65.7% and 64.9%. Brno observed 38.3% by +30 and 64.8% by +60. The Gaussian predicted 39.3% and 64.2% and the hazard model 38.9% and 65.9%. The score can improve while important timing errors remain. Differences in meal reporting, missing windows, delivery, sensor processing, participants and site cannot be separated by this comparison.

## Computation and prior work

For every exact subset E we used the conditional mean and Schur complement from the frozen joint normal. Write the remaining errors as Lz in chronological order. For an earlier hidden bin with standardized upper bound a given the current trajectory, draw z = Φ⁻¹(u Φ(a)) and multiply the path weight by Φ(a). Compute these products in log space. Use independent normal coordinates for all later bins. Normalize by the sum of weights and average the binary visit indicators. An unweighted average would give prior trajectories with little chance of survival too much influence. The implementation accepts only the revealed values. No hidden reading is substituted or reconstructed from the evaluation row.

We used 16,384 scrambled Sobol paths and repeated with 32,768 using another scramble. Across all six Gaussian variants the largest change in any one cumulative probability was 0.00657 or less and in an aggregate score 0.000162 or less. The two main contrasts under the second scramble were −0.00575 and −0.00985. The minimum effective sample fraction over all truncated cases was 0.484 in Brno and 0.610 at Duke. These are checks against numerical error. The intervals instead resample test people in pairs over 5,000 bootstrap draws with predictions fixed. They omit refitting and overlapping training-fold uncertainty. Secondary comparisons are descriptive and unadjusted.

- [Majithia et al.](https://pubmed.ncbi.nlm.nih.gov/28868899/) linked **premeal** trends to postmeal excursions. [Chou et al.](https://pubmed.ncbi.nlm.nih.gov/42019516/) already evaluated slope features for glucose and fixed-threshold predictions in **the BIG IDEAs source cohort**. Both were consulted at abstract level. We make no claim to discovering the predictive value of a glucose slope. Our narrower question concerns a first visit relative to a meal baseline, with past non-visit status preserved when hiding a number.
- [Putter and van Houwelingen](https://pubmed.ncbi.nlm.nih.gov/35098578/) discuss prediction at a landmark using a longitudinal biomarker model. Our discrete hazards and Gaussian threshold calculations address a sensor-defined event. [Russon et al.](https://pubmed.ncbi.nlm.nih.gov/41741810/) considered trends for a different outcome during exercise. [Thomsen et al.](https://pubmed.ncbi.nlm.nih.gov/40587474/) studied population composition in 60-minute prediction. This analysis cannot establish subgroup fairness, clinical safety or responses to intervention.

## Reproduce

Use the [two original study roots and software versions](PASSAGE.md#reproduce). Keep all raw files outside the checkout. The new routines use the [locked mean and covariance](passage_fit.json), one held-out person per Brno fold, and a single frozen Brno fit at Duke.

```bash
export OPENBLAS_NUM_THREADS=1 PYTHONPATH=src
python tools/evidence/prefix_hazard.py "$work/brno" --check
python tools/evidence/prefix_score.py "$work/brno" "$work/duke" --check
python -m pytest -q tests/test_passage_prefix.py
```

The [checks](../../tests/test_passage_prefix.py) include analytic normal quadrant probabilities, a first-order chain in which the last value suffices, extremely unlikely past survival, withholding hidden inputs and changing an omitted participant. [The result file](prefix_results.json) contains aggregate scores, estimated fractions, intervals, numerical diagnostics and conditional sensitivity coefficients. No participant trajectories or subject parameters are released.

Šaclová et al., [BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60), CC BY 4.0. Cho et al., [BIG IDEAs Lab 1.1.3](https://doi.org/10.13026/aw6y-fc44), ODC-By 1.0. We selected isolated meals and calculated new aggregate comparisons from the same source windows as the original study.

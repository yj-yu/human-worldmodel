# First visits to a postmeal sensor level

[Research draft](https://yj-yu.github.io/human-worldmodel/research/passage.html) · [Sensor transfer and repeat visits](PASSAGE_DEVICES.md) · [Analysis plan 653f1ac](https://github.com/yj-yu/human-worldmodel/blob/653f1ac349a6300bfbb1854b28af49dcdc98297e/tools/evidence/PASSAGE_PROTOCOL.md) · [Locked fit 7db6927](https://github.com/yj-yu/human-worldmodel/blob/7db69279b44a345bbcbfae722691bdfa0d7a4e6c/tools/evidence/passage_fit.json) · [All scores and intervals](passage_results.json) · [Local simulation](../../docs/61-passage.md)

**Knowing the distribution at each time left a large ambiguity about the first visit.** Across 783 complete starts in Brno, 70.2% visited a sensor glucose level 20 mg/dL above the last premeal reading by +60, weighting people equally. Independent draws from twelve fitted marginals forecast 95.9%. A Gaussian model with identical marginals and learned temporal covariance forecast 73.0%. Retaining only the adjacent pair relationships forecast 65.4%. The richer dependence moved the probabilities but did not establish an improvement over adjacent memory at issue. At Duke it increased error.

## Forecast first, then update

The [selection, models and paired analysis](PASSAGE_PROTOCOL.md) were recorded before fitting these error dynamics. Both sites have appeared in earlier analyses here. We used five-minute sensor medians, measured the first visit in the twelve bins after issue, and scored every horizon whether or not a visit occurred. A visit means ≥20 mg/dL above the last premeal bin, a test displacement without clinical significance. An observation after a decline does not erase a previous visit. No inference is made about a peak between measurements. A lack of future diary entries is a retrospective selection condition.

The origin model receives the preceding two hours of CGM, clock and first logged dose, with a nominal intake time of 15 minutes. Its [mean response](INTAKE.md) has nine nutrient delay features and twelve context features. We fit a second moment of the errors as a time-by-time matrix. Its lower triangular factor generates a forecast one innovation at a time. The adjacent model matches the mean, variance and every consecutive bivariate Gaussian distribution. That includes the distribution of one-bin changes. The independent model matches all twelve univariate distributions. Their *theoretical* one-time forecast distributions thus score identically under any univariate rule applied at each time separately.

Each cell below is the mean Brier score of the cumulative visit probabilities over the twelve horizons, then starts within each person, then people. Lower is better. For the scoring principle see [Gneiting and Raftery (2007)](https://doi.org/10.1198/016214506000001437).

| Issued at the origin | Brno, 56 people | Duke, 14 people |
|---|---:|---:|
| Crossing of the mean trajectory, probability 0 or 1 | 0.346175 | 0.337140 |
| Independent samples at each time | 0.255557 | 0.340970 |
| Adjacent memory | **0.185589** | 0.204357 |
| Full covariance | 0.186423 | 0.215395 |
| Full covariance, refit without nutrients | 0.208777 | 0.237808 |
| Training cumulative frequency alone | 0.190100 | **0.180914** |

Brno had 549 visits in 783 complete starts and Duke 114 in 171. Counts do not have the equal-person weighting of the rates. In Brno we excluded all sessions from the test participant at every fit. The Duke predictions used the full Brno model without adaptation. For each comparison we resampled test people 5,000 times with their predictions fixed. Percentile intervals omit fitting uncertainty and dependence through overlapping training folds.

- In the **primary** comparison full minus adjacent was +0.00083 [−0.00209, +0.00389] in Brno, with 25 of 56 people improved. In Duke it was +0.01104 [+0.00343, +0.01855], with 4 of 14 improved. Mean absolute changes in cumulative probability were 3.49 and 3.42 percentage points.
- Compared with the training frequency alone, full scored −0.00368 [−0.01231, +0.00550] in Brno and +0.03448 [+0.00192, +0.06828] in Duke. Compared with the model refit without nutrients, full scored −0.02235 and −0.02241. These contrasts ask different questions. A benefit relative to a weak model without dose does not guarantee useful predictions for an individual.
- Full minus independent was −0.06913 in Brno and −0.12557 at Duke. Throwing away all serial dependence inflated the estimated number of opportunities for a visit.

### Cumulative fractions through the named endpoint

| Source or model | +15 | +30 | +45 | +60 |
|---|---:|---:|---:|---:|
| Brno observed | 14.4% | 47.4% | 64.7% | 70.2% |
| Brno full | 27.2% | 55.7% | 67.4% | 73.0% |
| Brno adjacent | 27.2% | 53.1% | 61.3% | 65.4% |
| Duke observed | 2.3% | 24.9% | 46.9% | 64.7% |
| Duke full | 28.7% | 57.9% | 69.7% | 75.2% |
| Duke adjacent | 28.7% | 55.3% | 63.6% | 67.8% |

In particular **the Duke forecasts were early**. Even the transferred empirical frequency predicted 14.4% by +15. These observations alone do not identify the cause. Differences in reported onset, sensor timing, population or food could all contribute. An absolute medical cutoff, a latency correction and an alarm policy have not been validated.

### After seeing +5, +10 and +15

Keep just the 670 and 166 complete starts with no visit through +15. Score the remaining nine cumulative probabilities against the original target. The frozen forecast conditions on survival to that point. The last-only forecast sees the +15 value and ignores earlier survival. For adjacent memory, earlier values give no additional information after conditioning on +15. The updated group has different eligibility and a shorter horizon than at origin.

| Reissued after 15 min | Brno, 56 people | Duke, 14 people |
|---|---:|---:|
| Origin forecast conditioned only on no earlier visit | 0.206527 | 0.216437 |
| Full covariance with only +15 visible | 0.186295 | 0.185915 |
| Adjacent memory with new values | 0.192381 | **0.174175** |
| Full covariance with all three values | **0.179922** | 0.175604 |

Full with three observations minus frozen scored −0.02660 [−0.03583, −0.01755] in Brno and −0.04083 [−0.05146, −0.03026] in Duke. For full minus last only, the differences were −0.00637 [−0.01223, −0.00064] and −0.01031 [−0.01567, −0.00558]. This secondary comparison also changes how much is known about surviving through +10. Full minus adjacent at reissue was −0.01246 [−0.02180, −0.00354] in Brno and +0.00143 [−0.02133, +0.02392] in Duke. At Duke, full still forecast 37.2% by +30 among survivors, compared with 23.0% observed. These exploratory intervals are unadjusted for multiple analyses.

### Additional checks

- Over all 831 and 172 selected starts, 48 and 1 had missing first-hour bins. Of those, 15 and 1 had no observed visit. Counting all such unresolved cases first as non-visits and then as visits bounds the equal-person +60 visit frequency at 69.90–72.14% and 64.25–64.84%. These bounds apply to the selected records, with the original availability criteria still in force.
- For +10 and +30 mg/dL, full minus adjacent was +0.00205 and −0.00183 in Brno, +0.01389 and +0.00683 in Duke. Among complete multiple starts (549 Brno, 61 Duke), adding **future** diary entries as an assumed schedule changed the full score from 0.171973 to 0.171182 and 0.212125 to 0.212772. These schedules require knowledge unavailable at an unscripted first start.
- Switching the numerical design from 4,096 paired Halton paths to 32,768 scrambled Sobol points changed the primary contrasts to +0.00097 and +0.01130. Mean absolute changes in the four sets of cumulative probabilities ranged from 0.22 to 0.30 percentage points, and the largest was 1.62 points. [Independent verification](passage_check.py) uses convolution, augmented least squares, products of adjacent correlations, Gaussian conditioning by covariance blocks, and a histogram of visit times. It reproduced the origin and reissue comparisons for 5,252 forecast distributions, including the paired intervals within 6 × 10⁻¹⁰. This checks numerical implementation, not validity in other settings.

### Between runtimes

[Python and JavaScript](passage_parity.py) reproduced 9,384 issues across all 1,564 complete single and multiple starts, three memory modes, and two observation lengths. For this check both use the same public parameters on every row. It is a software comparison and does not enter the held-out scores. The maximum discrepancy over 234,600 probabilities was 1.23 × 10⁻¹⁵ or less, and over 450,432 generated or supplied path values it was below 1.43 × 10⁻¹³ mg/dL. No participant path or identifier is packaged with the [interactive view](https://yj-yu.github.io/human-worldmodel/#world/passage).

The [survival-matched follow-up](PASSAGE_PREFIX.md) keeps the earlier non-visit status even when hiding a reading. It finds that +10 adds information at a fixed +15, with little consistent benefit from adding +5.

The [simulated outage study](PASSAGE_GAPS.md) retains all early visits and hides readings without revealing survival. It compares integrating over the gap with interpolation and with a recovered measurement.

## Relation to previous work

[Li et al.](https://pubmed.ncbi.nlm.nih.gov/31369390/) and [Langarica et al.](https://pubmed.ncbi.nlm.nih.gov/37639417/) study probabilistic glucose prediction. [Matabuena et al.](https://pubmed.ncbi.nlm.nih.gov/41580604/) study the structure of entire postprandial curves, and [Harvey et al.](https://pubmed.ncbi.nlm.nih.gov/22690875/) evaluate event warnings and their timing. Here the comparison deliberately holds univariate forecast distributions fixed. [Bell et al.](https://pubmed.ncbi.nlm.nih.gov/34836409/) and [Giosuè et al.](https://pubmed.ncbi.nlm.nih.gov/42310311/) document within-person variability of peak times, an endpoint distinct from first visits. Independent meal timing such as the signal studied by [Lema-Perez et al.](https://pubmed.ncbi.nlm.nih.gov/42877797/) would help distinguish reporting error from physiological lag. No claim of novelty or efficacy follows from this literature sample.

## Reproduce

Use Python 3.12, NumPy 2.5.5, SciPy 1.18.1 and [the verified study roots](INTAKE.md#reproduction) outside the checkout. Brno comes from [Šaclová et al., BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60) (CC BY 4.0). Duke comes from [Cho et al., BIG IDEAs Lab 1.1.3](https://doi.org/10.13026/aw6y-fc44) (ODC-By 1.0). All parameter estimates, analyses and visualizations are ours. No original diary or sensor row is distributed.

```sh
export PYTHONPATH=src
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python tools/evidence/passage_fit.py "$work/brno" --check
python tools/evidence/passage_score.py "$work/brno" "$work/duke" --check
python tools/evidence/passage_check.py "$work/brno" "$work/duke"
python tools/evidence/passage_assets.py --check
python tools/evidence/passage_parity.py "$work/brno" "$work/duke"
python -m pytest -q tests/test_passage.py
```

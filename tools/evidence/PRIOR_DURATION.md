# When is a return to the previous activity predictable?

[Korean and English research draft](https://yj-yu.github.io/human-worldmodel/research/duration.html) · [Research index](https://yj-yu.github.io/human-worldmodel/research/). Use `python tools/evidence/prior_duration_paper.py` to check the report and tables. Print to PDF in the selected language for a five-page copy.

A person may get up from their desk to eat. Can time already spent at the desk help predict a return? On an earlier pair of survey years, knowing the previous spell length gave a small improvement over fitting the same type of correction without length. It barely affected overall accuracy. Both models underestimated how often the previous category occurred again.

## Separation of training and evaluation

- The [plan](PRIOR_DURATION_PROTOCOL.md) was committed at [562e6f6](https://github.com/yj-yu/human-worldmodel/tree/562e6f6/tools/evidence/PRIOR_DURATION_PROTOCOL.md). [d4617d6](https://github.com/yj-yu/human-worldmodel/tree/d4617d6/tools/evidence) froze the scoring code and both [sets of coefficients](prior_duration_fit.json) before evaluating 2016 and 2017. This is a public code history, without external registration.
- Training used 23,861 US adult diaries in 2022–24 with 182,561 eligible changes. Evaluation used 10,125 diaries in [2016](https://www.bls.gov/tus/data/datafiles_2016.htm) and 9,908 in [2017](https://www.bls.gov/tus/data/datafiles_2017.htm). Each release uses survey weights normalised to mean one. Data, classes and exclusions follow [the original design](TIME_USE_PROTOCOL.md). Sleep can occur anywhere. Other includes many activities away from home.
- Of 1,903,135 origins there were 1,405,127 with two boundaries observed since 04:00. Of 187,251 changes, 147,815 had that history. Weighted shares were 72.72% of origins and 78.34% of changes. This includes activities lasting less than a quarter of an hour.
- At each origin we retain the [History](DESTINATION.md) probability of a change. Given a change, **Calibration** refits the chance of the previous class with the same information. **Duration** adds previous spell length. The odds among the five remaining alternatives stay fixed. The same History forecast applies to all methods when the previous spell has an unknown start.

## Main comparison

The positive outcome is a match to the previous category 15 minutes later, given a change. The weighted observed rate was 30.82%. Scores are weighted averages. Lower loss in natural log units and lower Brier score are better.

| Measure | History | Calibration | Duration |
|---|---:|---:|---:|
| Predicted return rate | 28.83% | 28.90% | 28.88% |
| Binary log loss | 0.536062 | 0.533091 | 0.532608 |
| Brier score | 0.182081 | 0.181241 | 0.181072 |
| Six-way loss given a change | 1.196161 | 1.193190 | 1.192707 |
| Six-way accuracy given a change | 48.91% | 49.04% | 49.14% |
| Seven-way loss, all origins | 0.361919 | 0.361697 | 0.361661 |
| Seven-way accuracy, all origins | 90.48198% | 90.48363% | 90.48379% |

**Duration minus Calibration was −0.000483** per eligible change. The paired 95% interval was [−0.000914, −0.000055] with 10,000 whole-diary bootstrap replicates within years. It omits refitting and full survey-design uncertainty. The interval comes close to zero. The relative reduction in binary loss was about 0.09%. About 86% of the improvement from History to Duration was already obtained by Calibration. This share is a descriptive calculation after evaluation.

The weighted loss differences have identical sums for the two-, six- and seven-class factorizations. The last denominator is much larger. A correct prediction of staying put is common. Overall accuracy conveys little about choosing among alternatives.

## Consistency and exceptions

| Set | Eligible changes | History | Calibration | Duration | Duration − Calibration |
|---|---:|---:|---:|---:|---:|
| 2016 | 75,017 | 0.535044 | 0.531967 | 0.531928 | −0.000039 |
| 2017 | 72,798 | 0.537112 | 0.534249 | 0.533310 | −0.000940 |
| Shifted by seven minutes | 145,396 | 0.531859 | 0.528941 | 0.528248 | −0.000692 |
| Neither current nor previous is Other | 62,867 | 0.461783 | 0.458318 | 0.456615 | −0.001703 |
| 2025, descriptive | 47,585 | 0.518317 | 0.514283 | 0.513401 | −0.000882 |
| Returns | 46,024 | 1.052552 | 1.042550 | 1.042280 | −0.000270 |
| Third categories | 101,791 | 0.305954 | 0.306115 | 0.305537 | −0.000578 |

The gain in 2016 was especially small. The 2025 release was previously examined and has a fieldwork gap. The last two rows rely on outcomes unavailable at forecast time. Across 100 within-stratum permutations 69.28% of length assignments changed, with mean loss 0.534549 (SD 0.000180). Shuffling preserves broad context but can create implausible histories.

| Subgroup | Eligible changes | Observed return | Duration estimate | Duration − Calibration |
|---|---:|---:|---:|---:|
| 1–4 minutes | 2,371 | 32.50% | 28.33% | **+0.006563** |
| 5–14 | 13,674 | 28.69% | 26.83% | −0.001068 |
| 15–29 | 24,775 | 25.93% | 24.59% | −0.000432 |
| 30–59 | 37,192 | 28.17% | 25.81% | −0.000690 |
| 60–119 | 31,578 | 33.43% | 31.32% | −0.000769 |
| 120 or more | 38,225 | 35.13% | 33.42% | −0.000300 |
| Sleep | 4,731 | 27.01% | 28.40% | −0.000556 |
| Food or drink | 26,200 | 8.21% | 8.57% | −0.000483 |
| Household | 38,428 | 34.11% | 32.70% | −0.000477 |
| Work or study | 3,714 | 19.52% | 21.66% | −0.007596 |
| Leisure | 30,523 | 38.69% | 35.71% | −0.000307 |
| Exercise | 972 | 2.60% | 1.18% | −0.001364 |
| Other | 43,247 | 38.49% | 34.63% | **+0.000122** |

Both the shortest previous spells and Other deteriorated against Calibration. For work and exercise, Duration improved on Calibration while remaining worse than History. These subgroup estimates have no multiplicity adjustment and do not justify selecting a model per subgroup. Distributions of duration, reporting, time and activities may differ across years. A return to the same category can involve a different task or multiple unobserved switches. There is no evidence here about a particular person, health outcomes or an effect of making someone work longer.

All six release checks in the [aggregate results](prior_duration_results.json) passed. Previous duration qualifies for an optional game setting, with the default unchanged. A useful independent replication would keep these models frozen, document any differences in the activity and location coding, and compare calibration for short spells and Other in a separate survey.

## Reproduction

Use Python 3.12 and NumPy with a writable folder outside the checkout for the 18 public ZIPs. The reader checks archive digests before loading them. The held-out command loads the frozen coefficients and reconstructs the training-only History model, checking its browser table digest. The 2025 data are for a descriptive comparison only.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
data_dir=$(mktemp -d)
python tools/evidence/prior_duration.py "$data_dir" --download --output "$data_dir/fit.json"
python tools/evidence/prior_duration_study.py "$data_dir" --download --output "$data_dir/results.json"
python -m pytest -q tests/test_prior_duration.py tests/test_destination.py tests/test_time_use.py
```

The Python reference uses full precision. Compare floating-point results with numerical tolerance across platforms. Only fitted coefficients and aggregate results are distributed here.

## Offline model

`python tools/evidence/prior_duration_browser.py --check "$data_dir"` compares all 239,400 combinations of class, clock, known elapsed bucket, distinct previous class and previous length band against the full-precision fit. The maximum absolute probability errors were 0.00006143 for the alternatives, 0.00003471 for the seven-category forecast and 0.00006128 for the calibrated return probability. Use `--write` to regenerate the two sets of return coefficients. The default [apartment](https://yj-yu.github.io/human-worldmodel/#world/home) setting leaves the diary off. After three distinct visits, try `weekday remember previous activity duration autoplay for 30 minutes`. Expand the previous activity and switch the duration bars. These comparisons do not modify the player's record or chosen action.

# What happens after an activity changes?

[Eight-page manuscript](https://yj-yu.github.io/human-worldmodel/research/destination.html) · [Rebuild the figures and tables](destination_paper.py) · [Compare choices in the apartment](../atlas/HOME.md#remember-the-previous-activity)

[Protocol before evaluation](https://github.com/yj-yu/human-worldmodel/blob/a5b0c43/tools/evidence/DESTINATION_PROTOCOL.md) · [Estimator](destination_model.py) · [Scoring](destination_study.py) · [Results](destination_results.json) · [Exploratory analysis](destination_returns.py) · [Return results](destination_returns.json)

The [first study](TIME_USE.md) predicted **whether the activity 15 minutes later differs**. Here we hold that probability fixed. We ask **which of the six alternatives** is more likely, given that the activity changes. Previous activity means the last distinct class observed in the same survey day. A return means that the class at the forecast horizon matches that previous class. A return can span several unobserved changes within the 15-minute interval.

## What we found

We fitted the models on 23,861 adult US diaries in 2022–24. We tested retrospective transfer to 2018 and 2019, before the pandemic. These releases contain 18,511 eligible diaries and 1,758,545 origins. There were 172,499 observed changes. The final-weighted share of changes was 9.45%. Raw counts and weighted proportions answer different questions.

| Model for the destinations | Conditional log loss | Conditional accuracy | Overall log loss | Overall accuracy |
| --- | ---: | ---: | ---: | ---: |
| Clock and current class | 1.25198 | 47.11% | 0.36156 | 90.558% |
| Add elapsed time | 1.24731 | 47.60% | 0.36112 | 90.558% |
| Add the previous class and a return term | 1.22184 | 48.63% | 0.35871 | 90.567% |

All losses use natural logarithms. The primary difference was **−0.02547 nats per changed origin** for History minus Elapsed. The 95% percentile interval from 10,000 paired whole-diary bootstrap draws within year was [−0.02703, −0.02393]. The resampling holds the trained models fixed. It does not account for the full survey design. Accuracy on changed origins uses the best *alternative*. The much lower accuracy at changes in the first study evaluated the unconditional argmax, which could choose the current class.

The binary switch forecaster, identical across the three rows, predicted 9.35% in the aggregate. Its log loss was 0.24322 and its Brier score was 0.07100. The seven-class loss equals the binary loss plus the change share times conditional destination loss. Thus the gain per origin over elapsed time was only 0.00241 nats. Overall accuracy barely changed.

| Descriptive check | Changed origins | History minus Elapsed | History minus Clock |
| --- | ---: | ---: | ---: |
| 2018 | 86,783 | −0.02509 | −0.03009 |
| 2019 | 85,716 | −0.02585 | −0.03019 |
| Seven minutes later | 168,717 | −0.02499 | −0.02905 |
| Awake at home at origin | 103,234 | −0.03054 | −0.03457 |
| Previous and current both known and outside Other | 67,811 | −0.04464 | −0.04997 |
| 2025 forward check | 59,452 | −0.03246 | −0.03864 |

The criteria in the protocol all passed. No changes to the analysis plan were needed. The separate forward check reuses a release previously seen in the first study. The [fieldwork interruption](https://www.bls.gov/tus/notices/2026/october2025shutdown.htm) also limits its coverage. We make no estimate for the missing days.

## Returns and other changes

Among 154,018 changes with known history, the destination was the previous class in 43,131 cases (27.53% weighted). History gained 0.13926 nats on returns but **lost 0.01337 nats on changes to a third class**. The 18,481 changes without a known previous class use the original forecast in every row. The subsets defined by what actually happened cannot be selected before making the prediction.

After seeing this result, we performed a separate, exploratory decomposition on the subset with known history. Make a binary forecast of returning, then, given no return, a five-way forecast of what happens instead. The factorisation is exact.

| Measure on known history | Elapsed | History |
| --- | ---: | ---: |
| Predicted probability of return | 24.50% | 26.46% |
| Binary return Brier score | 0.17202 | 0.16409 |
| Binary return log loss | 0.51343 | 0.48871 |
| Conditional log loss among the five remaining classes | 1.01002 | 1.00460 |

The binary term accounts for 86.3% of the observed log loss reduction on known history. Assigning more probability to returning left less mass for other destinations. The distribution *within* those remaining choices improved slightly. This decomposition describes the two probability models. It cannot identify why an individual resumed an activity.

## Scope and reproduction

The maintained definitions, sampling grid and main estimand are in the [protocol](DESTINATION_PROTOCOL.md). See also the BLS [2018](https://www.bls.gov/tus/dictionaries/atusintcodebk18.pdf) and [2019](https://www.bls.gov/tus/dictionaries/atusintcodebk19.pdf) interview dictionaries and the [2018](https://www.bls.gov/tus/lexicons/lexiconnoex2018.pdf) and [2019](https://www.bls.gov/tus/lexicons/lexiconnoex2019.pdf) activity lexicons.

```sh
python tools/evidence/destination_study.py /tmp/atus --download > /tmp/transfer.json
python tools/evidence/destination_returns.py /tmp/atus > /tmp/returns.json
python tools/evidence/destination_paper.py --check
python -m pytest -q tests/test_time_use.py tests/test_destination.py tests/test_destination_paper.py
```

The program checks 18 release ZIP digests. The first run used the estimator and scoring code in `774eb9d` after the plan in `a5b0c43`. A second download and fit in the same environment reproduced the primary file byte for byte. Removing `--download` allows an offline rerun. Last digits can differ across numerical libraries.

Each diary covers one person for one day. Sleep location is unknown and Other includes many away-from-home activities and travel. The 04:00 boundary hides some preceding activities. The release years, reporting precision and home activity mix may differ from those of the player. Performance on reported US activities does not establish the safety, realism or health effects of an autonomous policy. Personal trait inference and clinical use are outside the study.

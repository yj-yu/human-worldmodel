# What travels between glucose challenge studies?

[Interactive comparison](https://yj-yu.github.io/human-worldmodel/#world/blood-transfer) · [Plan committed before recalibration](https://github.com/yj-yu/human-worldmodel/blob/a1d402f51b9c1fa2968aaacb755bf0efc0ac4f32/tools/evidence/BLOOD_TRANSFER_PLAN.md) · [Aggregate results](blood_transfer_results.json) · [Model](../../src/human_worldmodel/learning/blood_transfer.py) · [Evaluation](blood_transfer.py)

**On transfer from SUGAR to Norway, the model made a large systematic error in insulin.** For the 57 Norwegian participants, the geometric mean of predicted divided by observed two-hour levels was 1.625 for insulin and 1.124 for glucose. Calibrating against eight other Norwegian participants reduced the joint model's expected squared log error from 0.3517 to 0.2601. Even the **average alone** from the same eight people reached 0.2841. That comparison puts the smaller contribution of the early signals in perspective.

The direction mattered. The advantage over a local mean was negligible in reverse and disappeared in ten men in Bath. The most useful check on a new site is to give its local data to a simple comparator too.

## Participants and predictions

These are **three reused cohorts**, not six independent replications. We took the 93 complete [SUGAR](https://doi.org/10.6084/m9.figshare.24978102.v1) cases and 57 [Norwegian](https://doi.org/10.18710/KRYLXN) baseline cases from the [previous analysis](BLOOD_RESPONSE.md), with the same exclusions and eligibility requirements. Both settings provided only glucose and insulin to this test. In [Bath](https://doi.org/10.15125/BATH-00352) we used the same ten resting men at two sites, the elbow vein (V) and heated hand vein (A). No exercise or filled observations. See the [paired-draw study](CHALLENGE_SITES.md) and [article](https://doi.org/10.1017/S0007114517001362).

At a fixed 75 g oral glucose challenge we forecast ln(C120/C0) using ln(C30/C0). The scored person contributes only fasting and 30 min readings at forecast time. Fit standardized ridge regression once on the source with penalty 0.10. For each rule, estimate an offset equal to the average observed minus predicted log change from k **other** people in the target study. They have completed their two-hour tests. Apply the same offset to a new person's forecast, without changing the slopes. The [CellGemma report](https://storage.googleapis.com/deepmind-media/gemma/cellgemma-report.pdf) motivated separating the common shift from the residual. All inputs and outputs here are circulating measurements. No molecular model was run.

## Eight reference people

Each value averages squared errors on the natural log scale, equally weighted across the two markers, target people and every disjoint set of eight references. Lower is better. Frozen columns use no local outcomes. The next four columns use exactly the same references for each compared rule. The local mean predicts a geometric mean on the ratio scale. Local carry adds the mean 30-to-120 change. Own uses a separate regression for each marker. Joint uses both inputs for each output.

| Train → test | Frozen carry | Frozen joint | Local mean | Local carry | Local own | Local joint | Joint − mean, local | Range after omitting one person |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| SUGAR → Norway | 0.3001 | 0.3517 | 0.2841 | 0.3152 | 0.2631 | **0.2601** | −0.0241 | −0.0259 to −0.0176 |
| Norway → SUGAR | 0.3838 | 0.3162 | **0.2687** | 0.4229 | 0.2738 | 0.2690 | +0.0003 | −0.0048 to +0.0071 |
| SUGAR → Bath V | 1.0565 | 0.5547 | **0.2012** | 0.3629 | 0.2041 | 0.2174 | +0.0162 | +0.0081 to +0.0222 |
| SUGAR → Bath A | 1.3944 | 0.7219 | 0.2911 | 0.4396 | **0.2891** | 0.3003 | +0.0092 | −0.0076 to +0.0189 |
| Norway → Bath V | 1.0565 | 0.3331 | **0.2012** | 0.3629 | 0.2244 | 0.2305 | +0.0293 | +0.0015 to +0.0462 |
| Norway → Bath A | 1.3944 | 0.4681 | **0.2911** | 0.4396 | 0.3014 | 0.3044 | +0.0133 | −0.0316 to +0.0543 |

For the primary direction the reduction relative to the local mean was 8.47%. Relative to local own the absolute gain was 0.00303. The ranges hold the source fit fixed and drop one target person from both evaluation and calibration. They describe sensitivity to individuals and carry no confidence level. Rounding can change differences in the last digit.

| SUGAR → Norway | Frozen joint | Half correction | Full correction | Local mean | Local carry | Local own |
|---|---:|---:|---:|---:|---:|---:|
| Glucose | 0.0679 | 0.0601 | 0.0621 | 0.0854 | **0.0589** | 0.0681 |
| Insulin | 0.6355 | 0.4769 | 0.4580 | 0.4829 | 0.5716 | 0.4581 |

Full adjustment increased glucose error by 0.00327 relative to local carry. Nearly all the joint error reduction relative to frozen joint came from insulin. In the reverse direction glucose improved by 0.00864 versus the local mean and insulin worsened by 0.00932. Joint scores hide this cancellation.

## What the number of references changes

Let d = prediction − observation for a frozen rule on the log scale. Across n target people let m be the mean of d and s² its variance with denominator n−1. For an index i and k other people R, the adjusted error is dᵢ − a × mean(d in R). Uniform sampling without replacement gives variance (1 − 1/n)s² for each draw and covariance −s²/n for two different draws. Thus the exact expected squared error is

    (1 − a)² m² + [1 + a²/k − (1 − a)²/n] s².

The target moments evaluate this policy. No prediction needs all the target outcomes. With full adjustment (a = 1), error is (1 + 1/k)s². This yields two useful conclusions.

- More references reduce the noise of estimating an offset. They cannot repair an unhelpful relationship between early and late values. Relative rankings among equally fully adjusted rules stay fixed for every k.
- Calibrating can hurt. Versus no adjustment, full adjustment pays off in this sample only when m² exceeds (1/k + 1/n)s². The rule is descriptive and would require the held-out outcomes to evaluate. We did not use it to choose a model.

## Absolute errors with every other person as reference

The [previous transfer](BLOOD_RESPONSE.md) measured absolute log error. The new squared loss penalizes large misses more heavily. To connect the metrics, make actual predictions using **all n−1 other people** per subject. This table uses absolute log error throughout and a different reference count from the primary analysis.

| Train → test | k | Frozen joint | Local mean | Local joint | Refit locally | Local joint beats mean | Local joint beats refit |
|---|---:|---:|---:|---:|---:|---:|---:|
| SUGAR → Norway | 56 | 0.4249 | 0.3602 | 0.3374 | 0.3377 | 36/57 | 24/57 |
| Norway → SUGAR | 92 | 0.4061 | 0.3441 | 0.3341 | 0.3384 | 54/93 | 50/93 |
| SUGAR → Bath V | 9 | 0.5420 | 0.2982 | 0.3166 | 0.4140 | 4/10 | 8/10 |
| SUGAR → Bath A | 9 | 0.5876 | 0.3521 | 0.3611 | 0.5251 | 5/10 | 7/10 |
| Norway → Bath V | 9 | 0.3608 | 0.2982 | 0.3384 | 0.4140 | 4/10 | 7/10 |
| Norway → Bath A | 9 | 0.4277 | 0.3521 | 0.3694 | 0.5251 | 4/10 | 7/10 |

Refit estimates all coefficients and standardization from the other people in the target panel. Despite a slightly lower aggregate error in Norway, local joint beat refit for only 24 of 57 people. The full results include ties, per-marker scores and additional comparators. These estimates are sensitive to panel selection, collection and case mix. We cannot assign the shift to a specific cause. They do not estimate individual benefit, secretion or a response to a mixed meal.

## Reproduce

Use the [two original study downloads](BLOOD_RESPONSE.md#reproduction) and the [Bath workbook and README](CHALLENGE_SITES.md#reproduce), both outside the checkout. Use Python 3.12 with NumPy and openpyxl. Only aggregate statistics are published.

```sh
export OPENBLAS_NUM_THREADS=1
python tools/evidence/blood_transfer.py "$lab" "$bath" --check
python tools/evidence/blood_transfer_assets.py --check
python -m pytest -q tests/test_blood_transfer.py tests/test_blood_response_client.py
```

The script verifies original file digests, all frozen transfer absolute errors, all leave-one-out squared errors, and every possible reference size and disjoint set in the small Bath panels for zero, half and full correction. The synthetic tests compare the formula against explicit forecasts, including changed endpoints and independent unit conversions.

# Can early readings from other people correct an insulin-based glucose forecast?

[Plan frozen before this comparison](https://github.com/yj-yu/human-worldmodel/blob/8f9c6afa06c5fe43a66510d65f7b874ad6c9e46a/tools/evidence/BLOOD_SHIFT_PLAN.md) · [Estimates](blood_shift_results.json) · [Predictor](../../src/human_worldmodel/learning/blood_shift.py) · [Study](blood_shift.py) · [Independent calculation](blood_shift_check.py)

**Eight local prefixes removed much of the extra error in Norway. Glucose alone was still just as competitive.** The primary difference in squared log error was +0.00033 for the adjusted model versus glucose alone. The approximate two-sample jackknife interval was [−0.01366, +0.01433]. A larger gain appeared in the reverse direction. In Bath, both frozen models with insulin lost accuracy when we applied the adjustment.

## Why try this?

The [three-marker analysis](BLOOD_CURVE.md) included a smaller transfer experiment. In Norway adding an early insulin ratio to fasting and 30 min glucose raised absolute log error. In a post-hoc check on the training population the sign reversed. Could this be a shift in the mean insulin signal or did it also lose the ability to distinguish people?

This follow-up uses a different loss from that first comparison. Squared log error allows exact separation of overall bias, variation about it and noise from sampling local references. We knew the direction of the earlier result before specifying this analysis. All cohorts were reused. The [previous calibration study](BLOOD_TRANSFER.md) used target two-hour outcomes for reference people and predicted two response ratios. Here every prediction uses only the first two draws from the new study and targets three subsequent glucose concentrations.

## Fixed models and data

For each 75 g oral glucose test, the inputs are the minute-0 and minute-30 measurements. Predict log glucose separately at 60, 90 and 120 min. Equal weight per person and target time. Primary metric is mean squared natural-log error. Smaller is better. Glucose is in mg/dL, with 18.0156 mg/dL per mmol/L. The within-person ratio cancels a common multiplier on insulin measurements.

- **G** uses the two log glucose levels. **I** adds r = log(insulin at 30 / insulin at 0). Use the same training participants, intercepts without penalties, input standardization and ridge penalty 0.1 on mean squared loss.
- **Conditional** subtracts the mean of I − G over k other local prefixes from a person's forecast I. Equivalently, let b be the three slopes for r and let s be the difference between r and its ridge prediction from the two glucose levels. The [nested ridge identity](BLOOD_CURVE.md#why-a-new-observation-revises-a-forecast) gives I − G = s b. We subtract the average of that increment in the references. The slope for each time is frozen.
- **Ratio only** subtracts b times the difference between the reference mean r and its training mean. This omits the part explained by the early glucose measurements when estimating the group shift.
- **Carry** repeats the minute-30 glucose. **Median** uses the source time-specific log median. The target person's future and the future of every local reference person stay out of all inputs.

The [Ahmadi SUGAR data](https://doi.org/10.6084/m9.figshare.24978102.v1) contribute the same 91 people with complete three-marker histories as the previous study. Only glucose and insulin are used. The [Norway data](https://doi.org/10.18710/KRYLXN) contribute 57 first visits after the [original checks](CHALLENGE.md). Complete-case selection may matter. In [Edinburgh et al., Bath](https://doi.org/10.15125/BATH-00352), V and A are simultaneous venous and arterialised samples in the **same ten men**. Rest visits enter the main table. The exercise comparison below uses [the same nine men in both conditions](CHALLENGE_SITES.md) after excluding the carried-forward endpoint. We did not pool the samples or visits.

## The effect changes with direction and site

Each entry averages over all choices of k = 8 other people. Δ is conditional minus G.

| Train → test | N | G | I | Conditional | Ratio only | Carry | Median | Δ |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| SUGAR → Norway, primary | 57 | 0.046575 | 0.068968 | 0.046908 | 0.050763 | 0.050054 | 0.138915 | +0.000333 |
| Norway → SUGAR | 91 | 0.046023 | 0.044063 | 0.038360 | 0.038846 | 0.056852 | 0.107586 | −0.007663 |
| SUGAR → Bath V | 10 | 0.099630 | 0.081124 | 0.098925 | 0.103363 | 0.086905 | 0.217932 | −0.000705 |
| SUGAR → Bath A | 10 | 0.087363 | 0.060445 | 0.084309 | 0.089168 | 0.107505 | 0.104977 | −0.003055 |
| Norway → Bath V | 10 | 0.071312 | 0.049633 | 0.070096 | 0.068338 | 0.086905 | 0.080229 | −0.001216 |
| Norway → Bath A | 10 | 0.077184 | 0.044272 | 0.072067 | 0.070571 | 0.107505 | 0.030775 | −0.005117 |

The 31.99% improvement relative to I in Norway still left a 0.72% excess relative to G. In reverse the conditional adjustment lowered the error by 16.65% relative to G. On all four Bath transfers, I already performed better than either adjustment. The source time median was especially competitive in the Norway → Bath A comparison. No universal model ranking follows.

## Where the Norway error came from

For each time, squared error equals squared mean signed error plus variance of the signed errors (population divisor). Averaged over times, adding insulin increased squared bias by **0.023172** and decreased the centered component by **0.000779**. The net increase was 0.022393. In the reverse direction the corresponding terms were +0.005989 and −0.007949.

| Norway target | Bias of G | Bias of I | Mean I − G | Conditional minus G, MSE |
|---|---:|---:|---:|---:|
| 60 min | +0.05828 | +0.16020 | +0.10191 | +0.001391 |
| 90 min | +0.05807 | +0.17164 | +0.11357 | +0.001680 |
| 120 min | +0.04998 | +0.15382 | +0.10383 | −0.002071 |

Bias is predicted log concentration minus observed. **The conditional rule recovers the mean bias of G by construction** when averaged across all disjoint sets. It cannot correct bias already present in G. A mean difference can reflect assay methods, physiology, recruitment or other study differences. These records cannot identify a cause.

For a given query let e be the error of I, m and v the mean and population variance of a single adjustment among the other N − 1 people. The expected squared error over reference sets for that person and time is

```
(e − m)² + v (N − 1 − k) / (k (N − 2)).
```

In Norway at k = 8, the adjusted loss consists of 0.003089 squared bias, 0.042854 centered error and 0.000965 from reference sampling. With all 56 others the last term vanishes. The conditional loss at k = 1, 4, 8, 16 and 56 was 0.054790, 0.048034, 0.046908, 0.046345 and 0.045943. The decreasing curve is a property of averaging a fixed correction. We report k = 8 as planned. It would be misleading to select a new primary k from the curve.

## Sampling variation and paired visits

For the primary contrast we dropped each source participant and refit all slopes, then separately dropped each target participant and rebuilt the eligible pools. Each sample contributes (n − 1) times the population variance of its deletion estimates. The two contributions were 0.00002147 and 0.00002952, giving SE 0.00714. Deletion estimates ranged from −0.00277 to +0.00153 for source deletions and −0.00290 to +0.00223 for target deletions. The normal interval is an approximation for these two populations. It cannot address uncertainty across different laboratories or represent the overlapping subsets as independent data.

| Source → Bath site, nine paired participants | Rest Δ | Exercise Δ | Exercise minus rest |
|---|---:|---:|---:|
| SUGAR → V | +0.000055 | +0.005336 | +0.005281 |
| SUGAR → A | −0.003218 | +0.004182 | +0.007400 |
| Norway → V | +0.000017 | +0.004469 | +0.004452 |
| Norway → A | −0.004749 | +0.001854 | +0.006603 |

With nine people, k = 8 uses every other person. The exercise contrasts were less favorable for the correction in both sites under either source. These are descriptive comparisons within the same small group without adjustment for multiple testing. They do not estimate the effect of exercise on glucose.

## Reproduction and implications

The independent checker fits the two rules by augmented least squares, derives the shift from the direct model difference and scores disjoint sets by a separate covariance identity. It enumerated 38,800 Bath query/reference combinations per rule across sources, sites and visit subsets. It also checked all 148 source or target deletions with jackknife pseudovalues. The largest discrepancy in this run was below 3.1 × 10⁻¹⁶. These are numerical checks. They do not add independent observations.

Use the [two archive files](CHALLENGE.md) and [Bath files](CHALLENGE_SITES.md) in external folders. The commands require NumPy and openpyxl. Omit the first command's `--check` to regenerate the aggregate JSON.

```sh
OPENBLAS_NUM_THREADS=1 python tools/evidence/blood_shift.py "$folder" "$bath" --check
OPENBLAS_NUM_THREADS=1 python tools/evidence/blood_shift_check.py "$folder" "$bath"
python -m pytest -q tests/test_blood_shift.py
```

**Decision for the simulator**. Keep both baseline rules and leave the adjustment off by default. An analysis on a genuinely new site should fix the sampling protocol, hold out entire sites, choose k before seeing the outcomes, retain a glucose-only control and report each forecast horizon. It should count the cost of extra early assays. No personalized inference, diagnosis or treatment claim follows from these comparisons.

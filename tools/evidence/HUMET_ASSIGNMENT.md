# Does it matter which person gets the prediction?

[Plan before scoring](https://github.com/yj-yu/human-worldmodel/blob/9d15c401bdde3590c50a9d50b1b11d9050acfef5/tools/evidence/HUMET_ASSIGNMENT_PROTOCOL.md) · [Earlier test](HUMET_OBSERVER.md) · [Full results](humet_assignment_results.json)

**Yes, in a new repeated glucose challenge. A simpler forecast still had lower error.** For 23 adults with two complete tests, the two-hour change between visits had mean absolute error (MAE) **26.40 mg/dL** with the person's own model forecast. Assigning the same forecasts to all other participants gave **30.42**. The difference was **4.02** (95% jackknife interval 1.14 to 6.91). Simply carrying the measured one-hour glucose difference forward gave **25.22**.

## Design

[Isaksen et al.](https://doi.org/10.1016/j.endmts.2023.100134) report repeated assessments after a weight-loss program. Participants took 75 g of glucose after an overnight fast. See the [preprint methods](https://doi.org/10.21203/rs.3.rs-936579/v1). For each visit independently, the same [frozen HuMet model](https://github.com/yj-yu/human-worldmodel/blob/da2ff0fce3ad4cdcec4da4fdd80c079cc1b262ad/tools/evidence/humet_observer_fit.json) starts from the two fasting assays, a common initial lactate of 9.46 mg/dL and one glucose input. It receives the one-hour blood tests, then predicts the two-hour measurements. We subtract baseline visit from follow-up for both measured and predicted pairs. We do not provide weight, visit order, intervention or identity to the model. No comparison estimates what would have happened under a different intervention.

Let Cᵢⱼ denote absolute error when person i receives person j's forecast difference. The diagonal mean is the actual error. The mean over all i ≠ j is the error if nobody receives their own forecast. It preserves the marginal distributions of measured and forecast changes. We call the latter minus the former the **matching advantage**. Positive means the pairing matters. It depends on the spread of forecasts, so it is unsuitable for ranking methods by itself.

| Forecast of the glucose difference | Own | Other | Other − own |
|---|---:|---:|---:|
| Predict zero | 30.16 | 30.16 | 0.00 |
| Copy fasting difference | 26.63 | 32.68 | +6.05 |
| Copy 60-minute difference | 25.22 | 42.54 | +17.32 |
| Preserve initial trajectory | 30.06 | 30.08 | +0.02 |
| Replace predicted state with assays | 35.39 | 35.36 | −0.03 |
| Learned correction | 26.40 | 30.42 | +4.02 |
| Same-assay correction only | 26.32 | 30.68 | +4.36 |
| Hourly fit with learned correction | 26.67 | 30.34 | +3.68 |
| Restart fit with learned correction | 26.68 | 30.30 | +3.63 |

## How an update can improve error

The MAE drop from replacement to learned correction equals the drop under reassignment plus the change in matching advantage. The identity holds for any two loss matrices. This is an arithmetic decomposition. The two terms are dependent.

- For the new cohort, **8.991 = 4.936 + 4.055** mg/dL up to rounding. A large part of the error reduction would persist even with the wrong forecasts. Keeping each person's initial trajectory and shuffling only the pair of raw corrections before clipping gave an advantage of 3.95 mg/dL.
- In the eight earlier [meal comparisons](HUMET_OBSERVER.md), glucose error fell in all eight. In four, matching advantage also fell. For the high-fat lunch minus breakfast difference, for example, the reduction with incorrect assignments was 12.43. Matching advantage fell by 6.44. Together these gave 5.99 lower error. These contrasts share meals and people.
- For the two Bath comparisons we used the same two-assay protocol, including mean initial lactate in both. These diagnostics differ from the three-assay exercise test. We never pooled the different cohorts.

| Earlier comparison | Observed drop | Drop if reassigned | Change in matching advantage |
|---|---:|---:|---:|
| High protein, lunch − breakfast | 5.68 | 6.01 | −0.33 |
| High protein, dinner − lunch | 3.59 | 4.47 | −0.88 |
| Standard, lunch − breakfast | 11.71 | 14.81 | −3.10 |
| Standard, dinner − lunch | 13.52 | 7.36 | +6.15 |
| High carbohydrate, lunch − breakfast | 20.42 | 16.89 | +3.53 |
| High carbohydrate, dinner − lunch | 5.55 | 5.32 | +0.23 |
| High fat, lunch − breakfast | 5.99 | 12.43 | −6.44 |
| High fat, dinner − lunch | 6.99 | 3.99 | +3.00 |
| Bath, exercise − rest after breakfast | 0.22 | −1.33 | +1.55 |
| Bath, rehydration − restriction | 9.99 | 1.80 | +8.19 |

## Uncertainty and exclusions

The independent units are people. The 506 off-diagonal assignments reuse the same 23 records. Removing a person removes their row and column. The primary estimate ranged from 3.14 to 4.53 across those deletions. The 95% interval uses the jackknife standard error 1.391 and t with 22 degrees of freedom. It is approximate, conditional on the frozen model.

In the secondary randomization check, permutations can assign some people their own forecast. In 99,999 draws, 73 produced error at most the matched error. The plus-one tail probability was 0.00074 **under exchangeability of forecasts across people**. It concerns association, not treatment allocation. With n rows, the exact mean over such permutations is the mean of all n² entries. Subtracting both marginal means and adding the grand mean gives residual matrix R. The exact variance of a permutation mean is ‖R‖² / [n²(n − 1)]. Exact mean and SD were 30.24684 and 1.30728. Simulation gave 30.24597 and 1.30935. The permutation mean differs slightly from the primary off-diagonal mean because of fixed points.

## Data audit and interpretation

The source has 67 rows including controls. Twenty-eight have any follow-up measurement and 23 are complete for the twelve assays. All included rows have distinct identifiers. We used both visits from one row only. Dropping the one record with an identifier also seen in an incomplete row left 22 people and an estimate of 4.08 [1.06, 7.10]. We did not exclude large changes.

The dictionary's insulin unit label (µmol/L) conflicts with the fasting HOMA-IR calculation. Treating the numbers as µIU/mL equivalents reproduced the stored index, using fasting glucose in mmol/L times fasting insulin divided by 22.5, to within 0.28% in all 46 visits. This supports a working scale. It cannot verify the assay units. Multiplying insulin values by 0.85 or 1.15 gave estimates of 4.08 [1.11, 7.04] and 3.97 [1.16, 6.79]. The secondary insulin matching advantage was 3.53 on the assumed scale.

**An association between forecast and measured changes can coexist with poor level accuracy.** On the individual visits the learned update had glucose MAEs of 45.41 and 46.69 mg/dL. For direct replacement, 16 of 46 raw insulin outputs were negative. For the learned correction there were none. The sample is small, participation in follow-up was selective, and lab scale, timing and cohort differ from training. This analysis cannot support clinical predictions or a claim that an intrinsic trait was learned. One-hour measurements can be informative without any personalized parameter.

## Reproduction

Use the [HuMet environment](HUMET.md#reproduce) plus SciPy, openpyxl 3.1.5 and xlrd 2.0.2. Store [the repeated meals](HUMET_OBSERVER.md#reproduce) in `meals`. Use [these instructions](HUMET_TRANSFER.md#sources-and-reproduction) for `exercise` and `water`. All source directories must be outside Git.

```sh
python tools/evidence/humet_visits.py "$meals" --download
OPENBLAS_NUM_THREADS=1 python tools/evidence/humet_assignment_study.py "$meals" "$exercise" "$water/visits.xlsx" --check
python tools/evidence/humet_assignment_check.py "$meals"
python -m pytest -q tests/test_humet_assignment.py
```

The [second calculation](humet_assignment_check.py) uses the standard library, the rounded text export, a two-by-two inverse from training cross-products and explicit deletion of each participant. It yielded 4.02320, compared with 4.02323 from Excel. The [tests](../../tests/test_humet_assignment.py) check the assignment moments on every permutation through n = 7.

**Sources and changes.** [Isaksen et al., DataverseNO v1.3](https://doi.org/10.18710/KRYLXN), [CC0](https://creativecommons.org/publicdomain/zero/1.0/). We selected complete visit pairs, compared formats, harmonized units and performed a secondary analysis. The 75 g protocol used serum. Our model used HuMet plasma training values. See [HuMet](HUMET.md), [Warwick](HUMET_OBSERVER.md) and [Bath](HUMET_TRANSFER.md) for the original authors, citations and terms. These analyses are our own.

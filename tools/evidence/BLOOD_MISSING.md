# Can three early blood readings replace the fourth?

[Analysis plan committed before the comparison](https://github.com/yj-yu/human-worldmodel/blob/a8499de4527e2dbcba36cb9746442c57de0d7ee6/tools/evidence/BLOOD_MISSING_PLAN.md) · [Aggregate results](blood_missing_results.json) · [Reduced model](../../src/human_worldmodel/learning/blood_partial.py)

**We found no clear overall advantage over a constant median.** With a target marker's own 30 minute value hidden, the other three lowered mean absolute log error by 0.00032 across four targets. Of 93 people, 47 had lower error and 46 higher. The middle 95% of differences across 5,000 grouped resamples with full refitting ranged from −0.01860 to +0.02463. This small study leaves both improvement and degradation plausible.

## Design

The question follows our [earlier study](BLOOD_RESPONSE.md) of context-specific deviations from a common response, motivated by the [CellGemma report](https://storage.googleapis.com/deepmind-media/gemma/cellgemma-report.pdf). All calculations here use low-dimensional ridge regression. The image of the pancreas and the independent islet specimen carry no measurements from these participants.

We reused the 93 complete panels among 99 distinct people in [Ahmadi's SUGAR release](https://doi.org/10.6084/m9.figshare.24978102.v1). Every task predicts a ratio at 120 minutes relative to fasting after the same 75 g oral glucose challenge. Early predictors are log 30 min to fasting ratios of the named analytes. The model has no other inputs. For a hidden analyte, its own fasting and 30 min concentrations are both absent from the prediction. Its fasting value is used for scoring that person's observed ratio.

For each held-out person fit each subset separately on the other 92, including all standardization, log medians and regression coefficients. Set the penalty to 0.10 times the number of training people. Masking by simple deletion of coefficients from a joint model would retain effects of conditioning on the hidden predictors. A reduced refit changes the remaining coefficients. The median-fill control applies the full fit after substituting the training medians in log units.

## Primary comparison

Each outcome below comes from a **different** omitted marker. For example, the glucose entry in the first row uses only insulin, C-peptide and glucagon. Average absolute log errors across the four targets within each person before comparing people. Lower is better. These are log errors, not percentages of people or a concentration difference.

| Forecast | Four-marker mean | Glucose | Insulin | C-peptide | Glucagon |
| --- | ---: | ---: | ---: | ---: | ---: |
| Other three only | 0.39176 | 0.17449 | 0.51922 | 0.29069 | 0.58266 |
| Training median | 0.39209 | 0.18498 | 0.50329 | 0.30512 | 0.57496 |
| Training mean | 0.39566 | 0.18641 | 0.50179 | 0.30807 | 0.58636 |
| Median-filled full fit | 0.39496 | 0.17389 | 0.52069 | 0.29503 | 0.59021 |
| All four observed | 0.37594 | 0.16348 | 0.51048 | 0.29037 | 0.53943 |

The difference from the median favoured the reduced model for glucose (−0.01048) and C-peptide (−0.01443), with higher errors for insulin (+0.01592) and glucagon (+0.00770). Compared with filling the missing input with its median and using the full fit, refitting changed mean error by −0.00319 with 50 of 93 people improving. Having all four early measurements gave lower error than the cross-marker predictions in 61 of 93 people.

Resampling used participant multiplicities. For each person scored, **every copy** of that person was omitted from the resampled training data. Their weight was then applied to the four-target contrast. The bootstrap median difference was +0.00494. Samples with repeated people have fewer distinct training examples than the original folds. This interval describes resampling sensitivity. It cannot give a personal range.

## Fixed input sets

In each row below the **same** subset is used to forecast all four outcomes. G denotes glucose, I insulin, C C-peptide and A glucagon. The last column gives the four-outcome mean after filling unseen inputs with the respective training log medians and using the full regression. The other error columns use reduced fits. The empty fit returns the training log mean.

| Mask | Inputs | Mean | Glucose | Insulin | C-peptide | Glucagon | Filled mean |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | None | 0.39566 | 0.18641 | 0.50179 | 0.30807 | 0.58636 | 0.39653 |
| 1 | G | 0.39969 | 0.18217 | 0.50906 | 0.31272 | 0.59479 | 0.39772 |
| 2 | I | 0.39107 | 0.17649 | 0.50292 | 0.30450 | 0.58038 | 0.39507 |
| 3 | G + I | 0.39277 | 0.16684 | 0.50990 | 0.30734 | 0.58698 | 0.39621 |
| 4 | C | 0.38741 | 0.17146 | 0.50725 | 0.29738 | 0.57356 | 0.39271 |
| 5 | G + C | 0.38827 | 0.15950 | 0.51466 | 0.30007 | 0.57883 | 0.39361 |
| 6 | I + C | 0.38733 | 0.17333 | 0.50069 | 0.29816 | 0.57712 | 0.39042 |
| 7 | G + I + C | 0.38842 | 0.16242 | 0.50767 | 0.30092 | 0.58266 | 0.39071 |
| 8 | A | 0.37627 | 0.18344 | 0.50513 | 0.28729 | 0.52923 | 0.37875 |
| 9 | G + A | 0.37864 | 0.17809 | 0.51271 | 0.29033 | 0.53344 | 0.37992 |
| 10 | I + A | 0.37715 | 0.17677 | 0.50819 | 0.28828 | 0.53538 | 0.37885 |
| 11 | G + I + A | 0.37747 | 0.16649 | 0.51510 | 0.29069 | 0.53762 | 0.38009 |
| 12 | C + A | 0.37617 | 0.17280 | 0.51190 | 0.28664 | 0.53333 | 0.37667 |
| 13 | G + C + A | 0.37610 | 0.16057 | 0.51922 | 0.28896 | 0.53566 | 0.37746 |
| 14 | I + C + A | 0.37594 | 0.17449 | 0.50411 | 0.28799 | 0.53717 | 0.37568 |
| 15 | G + I + C + A | 0.37594 | 0.16348 | 0.51048 | 0.29037 | 0.53943 | 0.37594 |

**Why an aggregate can be misleading.** With only early glucagon, average error was 0.37627, close to 0.37594 using all inputs. Yet glucose error was higher by 0.01997 and glucagon error lower by 0.01020. In the glucose-only row even the overall error was above that of the empty fit. The glucose target's error did fall. These are post hoc comparisons on the same panel, with shared fasting denominators in the same-marker predictors. The data do not establish which measurements should be ordered, which marker causes a response, or that a subset selected after seeing this table would keep its rank.

## Transfer with just one other marker

Repeat the omission separately for glucose and insulin in two-marker panels. Train on every source participant, freeze the coefficients and evaluate on the other study. There is no local recalibration. [Norway](https://doi.org/10.18710/KRYLXN) provides 57 baseline visits. The ordinary (V) and heated (A) sampling sites from [Bath](https://doi.org/10.15125/BATH-00352) use the **same ten men** at rest. The six directions reuse participants.

| Direction | n | Other only | Median | Mean | Filled | Both | People beating median |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| SUGAR → Norway | 57 | 0.45726 | 0.47559 | 0.45499 | 0.46179 | 0.42488 | 41 |
| Norway → SUGAR | 93 | 0.44373 | 0.47583 | 0.45097 | 0.44398 | 0.40607 | 73 |
| SUGAR → Bath V | 10 | 0.53671 | 0.60749 | 0.56983 | 0.54552 | 0.54203 | 10 |
| SUGAR → Bath A | 10 | 0.58020 | 0.61853 | 0.58587 | 0.57736 | 0.58756 | 9 |
| Norway → Bath V | 10 | 0.30391 | 0.28611 | 0.31650 | 0.31200 | 0.36076 | 1 |
| Norway → Bath A | 10 | 0.33939 | 0.30968 | 0.33652 | 0.33824 | 0.42768 | 2 |

The sign of the gain depends on the source and comparator. Transferring SUGAR to Norway, the other marker improved over the median but had slightly higher error than the mean. Transferring to Bath, changing the source reversed the comparison against its median at both sites. The external studies cannot test the full four-marker question.

## Browser comparison

[Try the glucose-only fit](https://yj-yu.github.io/human-worldmodel/#world/blood-partial), choose an output, then expand **Error by input set**. Each mask selects a row of the exhaustive comparison above. The UI uses a single mask across every output. To reconstruct the primary cross-marker contrast, use masks 14, 13, 11 and 7 for the four respective targets. The empty mask uses the log mean. The constant log median and the median-fill controls are separate research comparisons. [Input order, file format and scoring](BLOOD_RESPONSE.md#using-a-saved-fit-on-new-rows).

`blood_browser.py` checks both paths against this analysis. It compares all 16 fits at a fixed query, the 80 mean errors and 128 residual quantiles, from the shipped moments and from browser-side retraining on the complete study. Anonymous records stay in a local pipe.

## Scope and reproduction

This is a deliberate masking experiment on complete cases, with previous analyses of these cohorts known in advance. Missing tests in practice may be associated with participant characteristics or clinical choices. The small cohort, shared denominators, fixed dose, sample handling and participant selection limit interpretation. Results do not validate a meal simulation, causal effect, diagnosis or treatment decision.

Use an editable installation with Python 3.12, NumPy and openpyxl. Keep the [two study downloads](BLOOD_RESPONSE.md#reproduction) and [Bath workbook and README](CHALLENGE_SITES.md#reproduce) outside this repository. Only aggregates are published. The SUGAR data are credited to A. Ahmadi under CC BY 4.0, with transformations as described above. See the [previous study](BLOOD_TRANSFER.md) for the other sources.

```sh
export OPENBLAS_NUM_THREADS=1
python tools/evidence/blood_missing.py "$lab" "$bath" --check
python tools/evidence/blood_browser.py "$lab"
python -m pytest -q tests/test_blood_missing.py tests/test_blood_response_client.py
```

Checks include the previous empty and full scores, independent augmented least squares, constant columns, the held-out endpoint, hidden-input invariance, exact weighted medians and comparison of weighted refits with literal duplicated training rows.

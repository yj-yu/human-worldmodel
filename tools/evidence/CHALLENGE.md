# Updating a two-hour glucose forecast after a fixed oral load

[Plan committed before fitting](https://github.com/yj-yu/human-worldmodel/blob/e8a8d6d50bcf2d953a34157b8b3d4d4e0609f605/tools/evidence/CHALLENGE_PROTOCOL.md) · [Frozen development results](https://github.com/yj-yu/human-worldmodel/blob/53abb117a8780cf242d7a2ae15d69388cf16c8d0/tools/evidence/challenge_fit.json) · [External results](challenge_results.json) · [Exploratory insulin analysis](CHALLENGE_INSULIN.md)

Using samples through minute 60, a learned transition predicted glucose at minute 120 with **21.40 mg/dL mean absolute error** in an external study of 95 people. Carrying the last value forward gave 41.54. A very simple alternative, averaging fasting and 60-minute glucose, already gave 23.50. The data leave considerable uncertainty about the small difference from this second comparator.

## Source and scope

- Development used first visits from [Isaksen and colleagues, DataverseNO v1.3](https://doi.org/10.18710/KRYLXN). Among 67 rows, 58 had all ten assays and 57 passed exclusion of any repeated ID. This is a new use of records seen in [earlier work on visit differences](HUMET_ASSIGNMENT.md). Glucose was converted with 18.0156 mg/dL per mmol/L. We treated the insulin numbers as µIU/mL equivalents despite conflicting documentation. Fasting values reproduced HOMA-IR within 1% in 52 records, missed in four and lacked the index in one. We froze a restricted fit for the 52 before testing.
- External testing used the oral glucose and insulin columns in [A. Ahmadi, SUGAR, v1](https://doi.org/10.6084/m9.figshare.24978102.v1). [DataCite](https://api.datacite.org/dois/10.6084/m9.figshare.24978102.v1) reports CC BY 4.0. See the study descriptions by [de Boer et al.](https://doi.org/10.1681/ASN.2015070756) and [Ahmadi et al.](https://doi.org/10.2215/CJN.0000000000000566). The papers describe 59 people with kidney disease and 39 controls. The sheet has 99 unique rows and 98 combined filtration estimates. We retained 95 rows with all ten assays. The combined filtration split is numerical only. No filtration estimate entered the model.
- Units are missing from the external column headers. The working scales are mg/dL and µIU/mL equivalents, based on published context and medians of 101.5 and 6.9 at fasting. This is a source limitation. Only aggregate summaries and fitted coefficients are distributed. We selected complete records, which may shift the sample.
- Both studies measured a 75 g oral glucose challenge at 0, 30, 60, 90 and 120 minutes. This application has a fixed clock and load. Nothing in these data establishes effects of changing a dose, eating a mixed meal, exercising, treating diabetes or changing renal clearance. Plasma observations cannot validate urine concentrations.

## Design

Let x be the pair ((glucose − 100) / 40, log((1 + insulin) / 11)). Starting with a fasting state b, predict the next half-hour state by adding to b a clock-specific vector and three shared linear terms for b, deviation from b and the last increment. The increment starts at zero. Train on four transitions per person. Undo the transform, floor at zero, and feed predictions back until a new observation arrives. Every forecast starts with a strict input cutoff. An earlier forecast never receives later data.

Select a common ridge penalty on non-clock terms, leaving out a whole person each time and minimizing 60→120 glucose MAE in development. The grid was 0.01, 0.1, 1, 10, 100. The full, no-increment and glucose-only models chose 10, with development MAEs 22.62, 21.85 and 22.46. A direct free-intercept regression from the first three draws to the last chose 1, MAE 20.30. Refit on all development participants. All comparisons below use fixed models.

## External comparisons

MAE in the stated assay units. Bias is predicted minus observed. The last column is the difference in glucose MAE, full minus comparator. The primary 95% interval comes from the plan. Other paired intervals are from the [later analysis](CHALLENGE_INSULIN_PLAN.md). No multiplicity adjustment.

| Minute 60 → 120 | Glucose MAE | Glucose bias | Insulin MAE | Insulin bias | Paired contrast, 95% interval |
|---|---:|---:|---:|---:|---:|
| Full | 21.40 | +3.24 | 31.89 | −24.69 | — |
| **Last measurement** | 41.54 | +36.23 | 37.80 | +8.24 | **−20.13 [−25.45, −14.52]** |
| Fasting | 52.43 | −51.13 | 63.16 | −63.15 | |
| Midpoint of fasting and minute 60 | 23.50 | −7.45 | 37.68 | −27.46 | −2.10 [−4.45, +0.21] |
| Mean at minute 120 in development | 32.56 | −20.23 | 37.35 | −11.18 | |
| [Earlier HuMet correction](HUMET_OBSERVER.md), fasting and hour only | 46.96 | −46.12 | 49.56 | −48.51 | |
| Refit without increment | 21.26 | +1.30 | 31.55 | −24.07 | +0.14 [−1.09, +1.40] |
| Refit without insulin | 23.59 | +1.99 | — | — | −2.19 [−3.29, −1.11] |
| Direct fit | 22.62 | +6.34 | 29.88 | −16.61 | −1.21 [−3.56, +1.13] |
| Full, withhold glucose at minute 60 | 25.35 | −7.47 | 34.04 | −28.00 | |
| Full, withhold insulin at minute 60 | 24.18 | +2.94 | 32.03 | −25.04 | |
| Full, withhold both at minute 60 | 25.43 | −7.76 | 34.16 | −28.17 | |

Missing minute-60 inputs use the minute-30 forecast. A glucose-only refit has never seen insulin. That is a different comparison from losing one measurement. The strong performance of the no-increment and direct fits leaves no clear advantage for a velocity term or recurrence at this horizon. The value of recurrence here is being able to take updates at several times with one model.

**Why carry-forward is weak here.** Average glucose declined from 187.35 at minute 60 to 151.12 at minute 120. Repeating the earlier result therefore overshot by 36.23 on average. The full forecast improved on it for 72 people and worsened for 23, with no ties. The paired mean difference ranged from −20.91 to −19.47 on omitting one person. Individual bootstrap resampling (10,000 draws, NumPy seed 122123) conditions on training and may understate dependence from study matching. Recruitment-pair keys were unavailable.

| Sensitivity | n | MAE | Change vs last [95% interval] |
|---|---:|---:|---:|
| Combined filtration value <60 | 56 | 21.37 | −19.15 [−26.25, −12.12] |
| Combined filtration value ≥60 | 39 | 21.46 | −21.54 [−29.41, −12.57] |
| Multiply external insulin by 0.85 | 95 | 21.47 | −20.07 [−25.33, −14.48] |
| Multiply external insulin by 1.15 | 95 | 21.35 | −20.18 [−25.53, −14.54] |
| Train on 52 consistent fasting pairs | 95 | 21.15 | −20.39 [−25.62, −14.86] |

## Each update and its limits

For each step we used the 47th smallest absolute error among the 57 held-out development predictions as an exploratory half-width. The same folds informed penalty selection. The nominal target was 80%, with no coverage guarantee on another study. In each pair below glucose comes first. The final columns give containment counts out of 95 and mean **full** widths after flooring. No raw full-model forecast in this grid required flooring.

| Issued → target min | MAE | Bias | Contained | Mean width |
|---|---:|---:|---:|---:|
| 0 → 30 | 19.10 / 36.90 | −12.97 / −30.31 | 75 / 67 | 57.86 / 70.41 |
| 0 → 60 | 33.86 / 31.23 | −22.33 / −23.03 | 68 / 71 | 97.45 / 74.69 |
| 0 → 90 | 32.86 / 37.52 | −18.69 / −31.34 | 75 / 74 | 98.16 / 88.80 |
| 0 → 120 | 28.17 / 35.64 | −10.47 / −30.78 | 80 / 71 | 88.86 / 77.55 |
| 30 → 60 | 26.38 / 26.70 | −15.47 / −6.75 | 63 / 75 | 64.50 / 76.79 |
| 30 → 90 | 26.75 / 34.92 | −14.82 / −24.93 | 76 / 78 | 86.89 / 85.89 |
| 30 → 120 | 25.43 / 34.16 | −7.76 / −28.17 | 80 / 73 | 84.25 / 84.38 |
| 60 → 90 | 15.44 / 26.76 | +0.92 / −19.42 | 84 / 74 | 61.73 / 64.90 |
| 60 → 120 | 21.40 / 31.89 | +3.24 / −24.69 | 77 / 79 | 78.50 / 86.53 |
| 90 → 120 | 15.47 / 25.33 | −0.02 / −19.31 | 73 / 75 | 45.87 / 62.79 |

The 60→120 glucose band spans about 78.5 mg/dL. The insulin trajectory is systematically too low. A small mean glucose bias is compatible with large individual errors. These are research observations in two selected samples, unsuitable for diagnosis, diet recommendations or treatment.

## Reproduce

Use Python 3.12, NumPy, SciPy and openpyxl. Keep the two pinned source workbooks outside the checkout. The first command downloads both and validates the development sample. The independent check reads the external workbook directly from XML and uses only the standard library.

```sh
export OPENBLAS_NUM_THREADS=1
lab=$(mktemp -d)
python tools/evidence/challenge_data.py "$lab" --download
python tools/evidence/challenge_fit.py "$lab" --check
python tools/evidence/challenge_study.py "$lab" --check
python tools/evidence/challenge_check.py "$lab"
python -m pytest -q tests/test_challenge_model.py
```

## Browser refit

The local learner solves the normal equations from the 228 pooled transitions in [the training sums](challenge_moments.json). Its available inputs are clock, baseline, current deviation and last change. Removing rows and columns before fitting allows two smaller models. The input form is an experiment and contributes nothing to the training totals. Display the empirical bands only for the complete, unmasked reference model with λ = 10. The attached SPARC microscopy viewer is [a separate human tissue field](../atlas/ISLET.md).

```sh
python tools/evidence/challenge_moments.py "$lab" --check
python tools/evidence/challenge_assets.py --check
python tools/evidence/challenge_browser_check.py "$lab"
python -m pytest -q tests/test_challenge_lab.py
```

A separate Node check runs the browser's local refits against the original external workbook, using the XML reader. It reproduces 202 aggregate statistics across 1,425 forecasts from 95 participants, covering all issues, both reduced models, interval containment and the three missing-observation patterns. This checks implementation parity. The study sample is unchanged.

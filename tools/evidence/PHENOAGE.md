# Clinical Phenotypic Age and US examination data

This is a research check of a pre-existing Python function. A one-minute
change in a simulated glucose value cannot be substituted for a laboratory
measurement. The time slider and the downloadable language model have no
access to this calculation. The clinical quantity is distinct from the DNA
methylation clock in the same paper.

## Formula audit and comparison plan

Written before retrieving either complete panel or the linked outcomes.
The 2021–23 demographics and glucose files were already used in the
separate population view. The older and newer codebooks, mortality
documentation and scoring papers were read to plan these checks.

1. Keep the version of `compute_phenoage_levine_2018` at `9c67671` fixed.
   Use the published order of albumin, creatinine, glucose, log CRP,
   lymphocyte percentage, mean cell volume, red cell distribution width,
   alkaline phosphatase (ALP), white cell count and age. Use the model's
   existing unit conversions and bounds. Record how often any bound
   affects a complete vector. The returned acceleration subtracts age
   directly. It is **not** a regression residual.
2. Recalculate the log hazard with [Levine et al., 2018](https://doi.org/10.18632/aging.101414)
   Table 1 and [Supplement 1](https://pmc.ncbi.nlm.nih.gov/articles/PMC5940111/),
   pp. 1–2 and Table S1. Use ALP coefficient 0.0019, constant −19.9067,
   gamma 0.0076927 from the methods, a 120-month horizon and conversion
   to years with 141.50225 and 0.090165. Use the same bounded inputs for
   coefficient comparisons.
3. Compare separately with the [2019 correction](https://doi.org/10.1371/journal.pmed.1002760)
   to [Liu et al.](https://doi.org/10.1371/journal.pmed.1002718).
   The correction restores the intermediate probability and fixes glucose
   and RDW. Its printed values include ALP 0.00188, constant −19.907,
   numerator 1.51714, gamma 0.0076927, intercept 141.50 and divisor
   **0.09165**. The implementation uses ALP 0.00188 and the remaining
   constants from Levine. Do not choose a variant based on outcome fit.
   For a given ALP activity in U/L, the difference between the Levine
   table and the implementation in years is ALP × 0.00002 / 0.090165.
   At 68 U/L this is about 0.015 years. This is a reproducibility
   question, with no implication of clinical precision.
4. The application clips extreme laboratory inputs. Also compute an
   unbounded version using the same unit conversions as the program.
   Restrict this sensitivity analysis to valid positive CRP. Report
   weighted mean absolute differences in years and the 95th percentile
   of absolute differences for all three alternatives.

## Data and weights

Use [CDC/NCHS NHANES](https://wwwn.cdc.gov/nchs/nhanes/) 2007–08
(`E`) and August 2021–August 2023 (`L`). Analyze each separately.
Use ages 20 to 79 to avoid top-coded ages. Do not select participants
by health status. Require complete measured panels and positive sample
weights. Join on SEQN only for the intended survey linkages in an
external directory. Never commit participant-level data.

- Use DEMO, BIOPRO, CBC and CRP (E) or HSCRP (L). For the primary panel
  add fasting plasma glucose LBXGLU from GLU and use WTSAF2YR.
- In a second panel substitute serum glucose LBXSGL from BIOPRO and use
  WTMEC2YR (E) or the blood collection weight WTPH2YR (L). This is the
  serum input in the published table. Collection conditions differ.
  Never interpret this panel as a fasting measurement.
- Use LBDSALSI g/L, LBXSCR mg/dL, LBXLYPCT percent, LBXMCVSI fL,
  LBXRDW percent, LBXSAPSI U/L, LBXWBCSI thousands/µL. LBXCRP in E
  is **mg/dL**, LBXHSCRP in L is **mg/L**. Respect released values
  below detection limits. Require plausible positive values. Convert
  tiny XPORT missing-value artifacts below 1e−65 to zero.
- Report unweighted counts, weighted 10th, 50th and 90th percentiles
  of score and score minus age for 20–39, 40–59 and 60–79 years. Invert
  the weighted empirical CDF. Report weighted means overall. Do not
  attribute between-cycle differences to aging. Assays, samples and
  fasting protocols may differ.

## Outcome check

Only 2007–08 is followed here. This cycle overlaps the validation
periods of the original literature. This is a secondary replication,
not independent validation. Do not project mortality onto the newer cycle.

- National Center for Health Statistics Division of Analysis and
  Epidemiology. Continuous NHANES Public-use Linked Mortality Files,
  2019. Hyattsville, Maryland. [Data and documentation](https://www.cdc.gov/nchs/data-linkage/mortality-public.htm).
  The [official file description](https://www.cdc.gov/nchs/data/datalinkage/public-use-linked-mortality-file-description.pdf)
  lists DOI `10.15620/cdc:117142`. It did not resolve on 2026-12-20.
  Use the NCHS [data files](https://ftp.cdc.gov/pub/Health_Statistics/NCHS/datalinkage/linked_mortality/)
  and [data dictionary](https://www.cdc.gov/nchs/data/datalinkage/public-use-linked-mortality-files-data-dictionary.pdf).
- Require linkage eligibility (`ELIGSTAT=1`), recorded vital status,
  and a known outcome at 120 months since examination. Use all-cause
  death by month 120 (`MORTSTAT=1` and `PERMTH_EXM≤120`). Repeat with
  a strict <120 boundary. Public follow-up times can be perturbed.
  All-cause death and the original variable-selection outcome differ.
- Compare the model's 10-year score with the age-only probability
  implicit in the same conversion to years. For age a the latter is
  1 − exp(−exp(0.090165 × (a − 141.50225)) / 0.00553). No refitting.
  Report weighted observed fraction, mean predicted fraction, Brier
  score (smaller is better) and weighted ROC area (larger is better,
  half credit for ties). Report **paired** differences in the latter
  two metrics, model minus age-only. Summarize outcomes over the
  combined age range only.
- Use original survey weights among complete linked cases. Missing
  measurements and ineligibility can bias these results. Give approximate
  design uncertainty for paired differences with a delete-one-PSU
  jackknife within masked strata, upweighting the retained PSUs in the
  stratum by m/(m−1). Sum the within-stratum squared deviations from
  each stratum's replicate mean times (m−1)/m. Use t quantiles with
  sum(m−1) degrees of freedom. These intervals omit uncertainty in
  assay methods, follow-up perturbation, missing records and coefficients.

This comparison cannot establish a person's biological age, lifespan,
risk, diagnosis or treatment response.

## Reproduction

The plan above was committed in `ebbae5c` before running either panel.
The analyses below were run without adjusting the source model. The
marker percentiles and the assay comparison are exploratory.

Read the [NCHS data user agreement](https://www.cdc.gov/nchs/policy/data-user-agreement.html)
and [linkage documentation](https://www.cdc.gov/nchs/data-linkage/mortality-public.htm)
before using the source files. Use a private directory outside the project.
With the package installed, NumPy, pandas and SciPy, run

```sh
python tools/evidence/phenoage.py /path/outside/project/nhanes --download --check
```

Omit `--download` when all eleven files are present. The script checks
their SHA-256 hashes. Without `--check` it writes the aggregate
[hwm_age_study.js](../../src/human_worldmodel/studio3d/assets/hwm_age_study.js).
The release includes no person-level measurements. NCHS supplied the
original data. All calculations and interpretations are the project's own.

## Results

The two glucose panels within a cycle overlap. Counts must not be added.
The columns before and after the arrow show the number with positive
weight, then the number with complete measured inputs. Years are in the
units of the derived score and have no interpretation as remaining years.

| Cycle | Glucose | n before → after | Mean age | Mean score | Mean gap | Any bound, n (weighted %) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 2007–08 | Fasting | 2,205 → 2,179 | 45.14 | 39.41 | −5.73 | 5 (0.26) |
| 2007–08 | Serum | 5,318 → 4,939 | 45.50 | 39.10 | −6.40 | 16 (0.29) |
| 2021–23 | Fasting | 2,796 → 2,640 | 47.19 | 46.21 | −0.98 | 6 (0.18) |
| 2021–23 | Serum | 5,471 → 5,109 | 47.31 | 45.92 | −1.39 | 15 (0.30) |

Absolute difference from the implementation in score years, weighted
mean / 95th percentile, using each panel as its own control

| Cycle and panel | Levine table | Liu correction | No bounds |
| --- | ---: | ---: | ---: |
| 2007–08 fasting | 0.0148 / 0.023 | 1.649 / 2.065 | 0.0042 / 0 |
| 2007–08 serum | 0.0149 / 0.023 | 1.654 / 2.077 | 0.0101 / 0 |
| 2021–23 fasting | 0.0183 / 0.028 | 1.538 / 1.998 | 0.0088 / 0 |
| 2021–23 serum | 0.0184 / 0.029 | 1.544 / 2.006 | 0.0155 / 0 |

The zero 95th percentile masks larger differences in the small tail.
The different scale printed in the Liu correction matters more than the
rounding of ALP. These results do not select a preferred equation.

### Ten-year outcomes, 2007–08 only

The 2,179 eligible fasting exams had 237 deaths through month 120. The
4,934 eligible serum exams had 527. Rows share the same endpoints within
each panel. Five complete serum records were ineligible. Brier score
averages squared probability error. AUC measures ranking.

| Panel | Estimate | Observed | Predicted | Brier ↓ | AUC ↑ |
| --- | --- | ---: | ---: | ---: | ---: |
| Fasting | Age | 7.184% | 6.862% | 0.05434 | 0.85714 |
| Fasting | Age and markers | 7.184% | 5.798% | 0.04834 | 0.89918 |
| Serum | Age | 7.415% | 6.991% | 0.05835 | 0.82127 |
| Serum | Age and markers | 7.415% | 5.672% | 0.05570 | 0.85531 |

Paired changes with approximate 95% design intervals (16 df)

| Panel and boundary | Events | Δ Brier | Δ AUC |
| --- | ---: | --- | --- |
| Fasting ≤120 | 237 | −0.00600 [−0.00895, −0.00305] | +0.04204 [+0.01999, +0.06410] |
| Fasting <120 | 235 | −0.00612 [−0.00910, −0.00314] | +0.04421 [+0.02233, +0.06609] |
| Serum ≤120 | 527 | −0.00265 [−0.00503, −0.00026] | +0.03404 [+0.02120, +0.04688] |
| Serum <120 | 523 | −0.00274 [−0.00510, −0.00037] | +0.03497 [+0.02204, +0.04791] |

The marker score ranked outcomes better and had lower squared error,
yet underestimated absolute mortality more than age alone on average.
This finding cannot validate an individual prediction. There was no
ten-year outcome comparison for 2021–23.

### Why a survey difference need not reflect biological change

The [2013–14 CBC analytic notes](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2013/DataFiles/CBC_H.htm)
flag instrument changes between 2011–12 and 2013–14. NCHS reports a
weighted mean RDW movement from 12.84% to 13.55% and a WBC movement from
7.03 to 7.41 thousand/µL. Retrospective comparisons on stored fresh blood
were impossible. In this score, adding 0.71 percentage points to RDW with
all other inputs fixed adds 0.71 × 0.3306 / 0.090165 ≈ 2.60 score years.
This is a sensitivity example, **not** an assay correction. It neither
quantifies nor rules out biological differences. Assays also differ for
[CRP](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2007/DataFiles/CRP_E.htm)
and [hs-CRP](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2021/DataFiles/HSCRP_L.htm).

Each of the 12 age-band panels stores P10, P25, P50, P75 and P90 of each
input separately. Combining marginal medians creates a synthetic vector.
Its score is generally different from the median of scores computed on
the actual complete vectors. No distribution here is a clinical target.

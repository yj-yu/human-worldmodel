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
  [DOI 10.15620/cdc:117142](https://doi.org/10.15620/cdc:117142).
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

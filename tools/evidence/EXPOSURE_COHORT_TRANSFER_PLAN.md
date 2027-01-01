# Can learning response spread improve target-rate forecasts in a new trial population?

[Baseline reader](cohort_transfer_source.py) · [Public summaries](cohort_transfer_baseline.json) · [Profile generator](cohort_transfer_people.py) · [Response distributions](../../src/human_worldmodel/trials/transfer.py) · [Analysis](cohort_transfer.py) · [Frozen forecasts](cohort_transfer_lock.json)

## What this exercise can test

The [SAFE-PAK residual analysis](EXPOSURE_COHORT_NOISE.md) led to a specific question.
Does using an externally estimated residual SD, holding the conditional mean
fixed, bring an arm-level target rate closer to the published one?
The rates in [PIONEER 2](EXPOSURE_COHORT_PIONEER.md) have already been seen.
We therefore chose two additional settings with different thresholds, visit
times, background treatments and reporting conventions.

All destination studies are public and retrospective **for this exercise**.
We used metadata, methods, baseline tables and figure labels to choose
comparisons. Entire XML files and selected attachments were downloaded.
The reader extracts only Table 1 in each paper. We fixed these predictions
and rules before examining the primary destination results. One EARLY
figure caption already exposed its empagliflozin mean HbA1c change of −1.5 pp.
EARLY is descriptive throughout. NCT01719003 is an intentionally unmasked
calibration study. This is a versioned retrospective check, without
third-party concealment, prospective registration or an exhaustive sample of studies.

## Outcomes and order

1. [Ke et al., China](https://doi.org/10.1111/1753-0407.70273),
   first use of the fixed combination in 50 centers. Take the full analysis
   set (FAS) fraction with **HbA1c <7% at six months** using the study's
   last-observation rule. Model at week 26. Secondary checks at three
   months (week 13) and six months include HbA1c and fasting plasma glucose
   (FPG) changes. Compare reported medians to model medians and means to
   means. Never treat a difference of marginal medians as median change.
   Also check age (<60, ≥60), starting HbA1c (<8.5, ≥8.5), BMI
   (<24, 24 to <28, ≥28) and recorded sex where published with compatible
   definitions. Figure 4's caption mentions >7%. Preserve any ambiguity,
   checking both directions separately. The complement of >7% includes
   exactly 7%.
2. [Fadini et al., Italy](https://doi.org/10.1111/dom.70151), matched
   empagliflozin arm in a PIONEER-2 emulation. Take **HbA1c <6.5% at nine
   months** under the treatment policy estimand (Figure 1C, week 39 in
   the simulation). Keep the on-treatment analysis separate. Report
   differences between ≤ and < in the source. Use ±0.05 pp around each
   target to show sensitivity to reporting in tenths. Check the mean
   HbA1c and FPG changes if available.
3. [Guo et al., China](https://doi.org/10.1001/jamanetworkopen.2024.16786),
   EARLY randomized empagliflozin arm at week 16. Show target fractions
   at 7% and 6.5% if available, as well as changes in HbA1c and FPG.
   Lifestyle support and early diagnosis complicate transfer.
4. [Terauchi et al., Japan](https://doi.org/10.1007/s13300-019-0604-8),
   randomized add-on to liraglutide at week 52. Compare modelled change
   at 25 minus change at 10 mg with the same subtraction of adjusted
   arm means (HbA1c in pp, FPG in mg/dL). Primary model for this secondary
   contrast averages each amount over the same 32/65 and 33/65 mixture
   of reconstructed arms. Show separate-arm results too. Check the
   [registry](https://clinicaltrials.gov/study/NCT02589626) independently.
   Efficacy was secondary. We cannot forecast the primary safety outcome.

Use the paper's displayed point estimates, record denominator and analysis
method where available and compare with counts when possible. Prefer
numerical text or table over a conflicting figure, and labels over an
unlabelled graphic. Flag discrepancies, keep conflicting numbers and
report an outcome unavailable when the required group, timing or value
cannot be identified. Do not swap in another primary endpoint. Use
follow-up minus baseline for change. Convert glucose with 18.0156 mg/dL
per mmol/L. A repeated-measures model, imputed endpoint or post-treatment
observation need not match the model's complete course. No single-arm
change identifies a treatment effect.

## Profiles and protocol assumptions

Generate 32,768 candidates per arm at seed 124528. Draw integer ages
and binary recorded sex independently initially. Use pooled US survey
trait ranks conditional on age and sex. No mapping from a country to a
US survey category is made. Neither country nor race modifies the
drug equations. Apply rank-preserving maps to maximum-entropy marginal
distributions on bounded grids, retaining survey scales for missing
moments. Assume BMI and height determine weight. Drop diagnoses before
age 20 and entropy-balance on the remaining support. Match female share,
available first and second moments (sample SD converted to population
variance), band proportions and quartile shares. Each available margin
uses the same reweighted people. These are synthetic candidates, never
an increase in trial sample size. The joint distribution remains unknown.

* In the combination study, put 25% of the mass in each interval formed
  by the three displayed quartiles (cutoff assigned to upper band).
  Within bins use a normal reference with the displayed median and
  SD = IQR / 1.34898, then check uniform mass. Duration uses ranks of
  whole survey years. Use BMI counts over 1,702, omitting 17 missing.
  Respect height and eGFR moments. The bounded generator can truncate
  tails, especially for HbA1c (6.5–10.5%) and FPG (75–260 mg/dL).
* Italy uses age 20–79 within the generator and HbA1c 6.51–10.5%.
  Preserve 38 of 207 with eGFR below 60. Approximate all 20 users of
  sulfonylureas as among the 196 metformin users. EARLY fixes duration
  to 0.5 years, restricts to age 20–65, BMI ≥24, HbA1c 7–9% and uses
  pooled eGFR. For Japan restrict BMI to ≤40, eGFR to ≥45 and HbA1c
  to 7–10%. Include the reported age, duration, BMI and HbA1c bands.
* Average discrete smoking and prior medication scenarios independently
  of each profile. Use never smoking where smoking was unavailable.
  Assume no coefficients for GLP-1 co-therapy, diet, adherence or
  other care. Set insulin and DPP-4 flags to zero, including where a
  minority used these drugs. Ignore discontinuation and rescue. Use
  a daily total of 10 mg except in the Japanese 25 mg arm, with a
  25 mg sensitivity check for Italy. These are historical study
  assumptions. No regimen is recommended.

### Metformin and background use

For the fixed combination, assume 50.0% prior metformin and 17.1% prior
SGLT2 inhibitor use from the reported percentages. The table counts for
those shares imply a smaller reporting base than the full cohort. Start
with independence and check both feasible overlap extremes. Assume no new
SGLT2 response in previous users of the class while retaining predicted
empagliflozin exposure. Use prior biguanide status and the new class
indicator in the external regression.

For new metformin use only, add the adjusted 24-week difference between
the initial combination (5/500 twice daily) and empagliflozin alone
(10 once daily) in [NCT01719003](https://clinicaltrials.gov/study/NCT01719003),
[Hadjadj et al.](https://doi.org/10.2337/dc16-0522). This is −0.63 pp
HbA1c and −12.6 mg/dL FPG. The contrast includes a schedule difference.
[Ross et al.](https://doi.org/10.1111/dom.12469) studied frequency
on metformin in another population. The transfer assumes additivity
and unobserved treatment histories. It does not resolve the source of
any error or implement metformin pharmacokinetics. Scale each shift
by min(1, weeks/24). Check no shift, either reported 95% endpoint,
all new, and all continuing metformin but new to SGLT2 inhibition.

## Five fixed forecasts

Use [Baron et al.](https://doi.org/10.1007/s13300-016-0174-y)
in the existing simplified implementation with fixed effects. A model
FPG baseline drives the increment. Sensitivities switch on observed
FPG or random effects separately. Model HbA1c at follow-up as starting
HbA1c plus change plus centered normal scatter. Evaluate each person's
CDF within each treatment branch, then average with branch and population
weights. Never apply the CDF to the cohort mean.

| ID | JSON key | Center of change | Conditional residual SD (pp) |
| --- | --- | --- | ---: |
| M | simulated | Turnover with protocol assumptions | 0.600 |
| C | adjusted | M plus SAFE-PAK offset | 0.600 |
| W | wide | Same as C | 1.047 |
| R | rescaled | Same as M | 1.314 |
| E | ensemble | Mixture of W (97.77%) and M | Component-specific |

Use the archived unrounded parameters. Scale the 24-week offset by
min(1, weeks/24). For any profile outside the [marginal
ranges](../../src/human_worldmodel/trials/followup.py) **all five
methods use M**, including its original SD. Report this share and
its contribution. Leverage inside the box remains a concern. Check
the reduced 116-row fit, another random seed and independent ranks.
An unmodified baseline and adding only 0.60 pp of noise provide
additional benchmarks. Learned scatter includes unmodelled variation,
measurement error and model errors. It is not a personal uncertainty
interval.

## Scoring rules

* The primary comparison is **W versus C** at each of the first two
  endpoints. For observed rate y and predicted fractions u and v report
  100 × (|u − y| − |v − y|) pp. Negative favors the first method.
  Also show W versus M and C versus M and the signed and absolute errors
  for all five models. List both settings separately. Give an unweighted
  mean of absolute errors only when both are available, for description.
  Avoid a winner declaration across pooled participants.
* Vary y by half its last printed unit. Use endpoints and interior
  kinks u and v for the exact range in the paired loss difference.
  This addresses display rounding alone. Retain exact counts as another
  calculation. Do not infer the sampling error of an adjusted proportion
  from the number originally assigned.
* Preserve the baseline equalities and vary each population within
  relative entropy D(q‖w) ≤0.05 nats of its balanced weights. Apply
  **one common distribution** to both models. The loss difference has
  the sign of (u − v) × ((u + v)/2 − y). Both factors depend linearly
  on the weights. The lock gives separate extrema and dual bounds on
  u − v and (u + v)/2 before y is read. Two definite signs certify a
  ranking. One definite sign and two attainable signs of the other
  show that the ranking can reverse. Otherwise flag unresolved cases.
  This is a sensitivity analysis on fixed support. The radius does not
  correspond to a sampling confidence level.

## Locked numerical predictions

| Setting | Target | M | C | W | R | E | In range |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Fixed combination, 6 months | <7% | 37.95% | 41.31% | 43.40% | 40.08% | 43.27% | 55.28% |
| Italy, 9 months | <6.5% | 27.09% | 20.00% | 26.41% | 34.43% | 26.43% | 64.77% |

In Japan C predicts +0.148 pp for the difference of the separate-arm
mean changes, but −0.095 pp after applying both amounts to the same
profiles. These differ because the starting populations differ.

Run the following offline from the checkout with NumPy installed.

```sh
OPENBLAS_NUM_THREADS=1 python -m tools.evidence.cohort_transfer
python -m pytest -q tests/test_cohort_transfer.py
```

The frozen JSON has SHA-256
`89f0bfbbe2d54c34aa86caa7e459e3c907a8c65fc0b6cc54b85dd55de810b120`.
The replay compares unrounded calculations after the standard archival
rounding with a numerical tolerance. The lock records input file hashes.
To audit extraction, put Europe PMC `fullTextXML` responses for the four
PMCs listed in the [baseline file](cohort_transfer_baseline.json) in
one directory as `<numeric PMCID>.xml` and the ClinicalTrials.gov API
v2 study response as `NCT01719003.json`. Run
`python -m tools.evidence.cohort_transfer_source DIRECTORY`. Any upstream
file digest change requires review. Aggregate data have been rearranged
and converted from the cited sources. No individual records, figure
artwork or clinical decision rules are supplied.

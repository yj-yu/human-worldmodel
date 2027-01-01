# Can a correction learned in SAFE-PAK transfer to PIONEER 2?

[Baseline inputs](cohort_pioneer_baselines.json) ·
[Forecasts](cohort_pioneer_lock.json) · [Program](cohort_pioneer.py) ·
[Physical model](../../src/human_worldmodel/trials/pioneer.py)

## Scope and timing

Fix this analysis before extracting the selected registry outcome
numbers and reading the plotted results of this study. The public
record contains the results. The source reader selects its protocol
identifiers and the baseline module only. For planning we checked
endpoint names, units, periods, arm titles, summaries of the methods
and the subgroup definitions. We have the paper and figures on disk.
Their hashes are fixed. This is a selected historical comparison with
no prospective registration or independent blinding. We know related
trial results and the source trial is already published.

The primary question concerns **one arm mean at week 26** in a study
outside the [training trial](EXPOSURE_COHORT_SAFEPAK.md). A mean alone
cannot test within-person predictions. There is no usual-care-only
group in PIONEER 2. We cannot measure an individual treatment effect,
a difference from usual care, a difference between ethnic groups'
causal effects or a benefit of one drug over another. No clinical
decisions, recommendations or claims about safety.

## Sources and assumptions

- [Rodbard et al. 2019](https://doi.org/10.2337/dc19-0883) report the
  multinational, randomized, open-label trial. Both arms received
  active therapy. Evaluate only the empagliflozin arm. Do not fit
  any coefficients to PIONEER 2.
- [NCT02863328](https://clinicaltrials.gov/study/NCT02863328?tab=results)
  lists 410 people in this arm. Participants were taking stable
  metformin. Their reported age is 58 ±10 years, HbA1c 8.1 ±0.9%
  and 201 of 410 were female. Use the reported SDs as sample SDs.
  Treat these rounded means and SDs as exact balancing targets.
- [Protocol, Table 5–1 and section 5.3](https://cdn.clinicaltrials.gov/large-docs/28/NCT02863328/Prot_000.pdf)
  specifies daily empagliflozin 10 mg initially. Escalation after
  8 weeks required tolerance and eGFR ≥60. Reduction and later
  re-escalation were possible. Use a fixed switch at week 8, and
  continuing at the initial amount as a sensitivity. We lack individual
  treatment, dose, rescue and withdrawal histories. A previous trial’s
  [four-week switch](EXPOSURE_COHORT_PLAN.md) does not apply here.
- [Aroda et al. 2022](https://doi.org/10.1111/dom.14710),
  [Table 1](https://pmc.ncbi.nlm.nih.gov/articles/PMC9321749/#dom14710-tbl-0001),
  gives pooled baseline characteristics across both arms. We transcribed
  numerical summaries programmatically. The 821 participants are
  partitioned several times. Race covers 816 and BMI covers 820.
  Use the age partition to estimate duration (7.414 years) and
  weight (91.632 kg) for the overall group. Randomization allows these
  as approximate targets. The actual active arm may differ.
  [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).
  Cite all sources. Source documents and figures stay outside git.

## Transport

Draw 250,000 synthetic adults from the US survey model with seed
124526. Require eGFR ≥60 mL/min/1.73 m², HbA1c 7–10%, age 21–75,
BMI 19–45 kg/m², fasting glucose 75–260 mg/dL, duration 1–33 years
and age ≥20 at diagnosis. This is the intersection with existing
regression display bounds. The actual trial allowed ages ≥18,
HbA1c up to 10.5% and duration from 90 days. Simulated duration
has integer year precision. Other screening criteria cannot be tested.
The retained pool has 119,992 people. They are Monte Carlo draws.
They contribute no new clinical observations.

Use minimum relative entropy weighting for the two means, two
variances, female proportion and two pooled means above. The effective
size 1/Σw² of the resulting simulation is 87,647. Report any stratum
with effective size below 500 or a single weight above 1%. The closest
training support check uses the same ridge leverage threshold as the
[replay](EXPOSURE_COHORT_SAFEPAK.md). Do not omit a difficult stratum
after scoring. In the overall comparison 17.6% of the synthetic weight
exceeds the baseline leverage threshold. Support in the synthetic pool
guarantees neither overlap with Pakistan nor adequate outcome data.

Use the fixed [Baron et al.](https://pubmed.ncbi.nlm.nih.gov/27312794/)
model with metformin, no smoking, estimated initial fasting glucose
and no individual random effects. The modeled change assumes zero
background drift. Propagate both fasting glucose and HbA1c differences
between consecutive phases. Use daily interval exposure in the
turnover equations. Calculate illustrative plasma curves separately by
summing the finite prior event history. The [independent check](cohort_pioneer_verify.py)
iterates matrix exponentials at event boundaries and integrates
absolute glucose and HbA1c by a separate ODE solver. Neither is a check
against observed concentrations.

Use the [unchanged regression coefficients](../../src/human_worldmodel/trials/followup.json)
from [c5b33aa3](https://github.com/yj-yu/human-worldmodel/commit/c5b33aa35b5ca59b4352f72f2e6e2f78e720c52e).
For the 149-person offset fit, subtract each baseline HbA1c from the
fitted component and add this residual change to the new scheduled
simulation. Set the add-on and biguanide flags, and clear sulfonylurea,
insulin and DPP-4 inhibitor flags. Never use follow-up measurements.
Holding the 24-week correction constant to week 26 is an assumption.
Keeping it to week 52 is a separate extrapolation.

| Frozen model | Week 26 change, pp | Below 7% | At or below 6.5% |
|---|---:|---:|---:|
| Scheduled simulation | −0.6715 | 37.91% | 19.43% |
| Simulation with SAFE-PAK correction | −0.6974 | 28.53% | 9.78% |
| Full baseline ridge | −0.6131 | 24.05% | 7.33% |
| HbA1c and assignment only | −0.7334 | 27.58% | 7.91% |
| Common SAFE-PAK change | −0.6099 | 36.92% | 18.69% |
| Initial amount throughout | −0.5864 | 34.76% | 16.84% |
| Corrected simulation, fit on 116 | −0.7204 | 31.93% | 12.99% |
| Baseline ridge, fit on 116 | −0.6447 | 27.89% | 10.22% |

## Primary comparison

Use registry outcome 0, empagliflozin 25 mg, in-trial week 26 mean
HbA1c change, including observations after rescue or discontinuation
when available. Check the exact label, time, unit, denominator and
dispersion. Compare the two first rows using

    D(y) = |corrected − y| − |scheduled − y|

in percentage points (pp) of HbA1c. Report signed and absolute errors.
Negative D favors transfer. Use full precision predictions. Include
the range of D as y varies over half a unit of the last printed digit
in either direction, including the kinks of D. Call the direction
rounding-stable only if this entire range lies on one side of zero.
If SD and measured n are present, also map the approximate mean
interval y ± 1.96 SD / √n through D. Treat forecasts as fixed.
These diagnostics cover neither selection bias nor refitting uncertainty.
One external arm cannot support a claim of general improvement.

## Secondary checks specified before extraction

1. Repeat for the week 26 on-treatment observation period without
   rescue, then registry outcome 2 (in-trial at 52 weeks). Check
   outcome 4 for mean change in fasting plasma glucose at both visits,
   converting by 18.0156 mg/dL per mmol/L. The correction concerns
   HbA1c only. Use registry counts for outcomes 23 and 24 by visit
   (below 7%, at or below 6.5%). Use yes / (yes + no), check denominators,
   report bounds with all missing outcomes failures or successes among
   410 assigned participants. Do not substitute the primary paper's
   adjusted estimates for these descriptive summaries. Target forecasts
   assume an independent Gaussian residual SD of 0.60 pp for all eight
   methods. This assumption is distinct from observed SD of change.
2. Compare the fixed alternative fits and initial amount scenario in
   the table. Also reweight with means only or registry information
   alone, directly use synthetic FPG, turn on random effects, rerun
   with seed 124527 and draw from the pooled survey fit. Keep the
   original comparison regardless of the resulting errors.
3. Use Aroda et al. figures 1–3 and S3, S4 and S11 for end-of-treatment
   change by age, duration, baseline HbA1c, recorded race, ethnicity and
   BMI. Extract only printed empagliflozin numbers for PIONEER 2.
   Where S2, S7, S8, S10, S13 and S16 report arm-specific percentages
   below 7%, transcribe these as a separate check. Never infer them from
   an odds ratio or bar height. Record unavailable or illegible results.
   A second reading and OCR or embedded text checks are desirable.
   These 52-week analyses are on treatment without rescue and may be
   model adjusted. Keep them separate from unadjusted registry values.
4. For each of the 18 Table 1 cells use the published means for
   age, duration, baseline HbA1c and weight pooled across arms.
   Restrict to the corresponding clinical band where defined.
   Use the same source pool for all race and ethnicity categories.
   **Do not map a trial label to a US survey stratum.** No label enters
   the response or regression. Actual joint distributions and sex mix
   within each cell are unknown. The six overlapping partitions are
   separately balanced scenarios. They need not reproduce a single
   joint sample. The additional model-only female and male summaries
   within the balanced arm cannot be scored from those figures.
5. For each complete family compare signed and absolute errors for
   each stratum, then unweighted mean absolute error (MAE) within
   family. For the shape alone subtract each profile's own unweighted
   family mean, including from the observed values. Compare centered
   MAE with the flat forecast (zero after centering). Report the equal
   family average of each MAE and the observed versus predicted
   first-minus-last contrast for ordered bands. Do not treat rows as
   independent or rank populations by treatment benefit.
6. Repeat change comparisons with a common female proportion of
   201/410. Separately, except for the baseline HbA1c split, approximate
   baseline adjustment using one within-cell synthetic slope on initial
   HbA1c per family and method. Pool centered cross-products and
   variances with Table 1 sample sizes. Standardize means to the
   corresponding overall HbA1c. Region, repeated-measure covariances,
   rescue and missing visits cannot be recovered from the tables.
   This approximation tests sensitivity to baseline imbalance.
   All subgroup comparisons are exploratory.

## Reproduction

With the forecast dependencies installed, run the following from
the repository root. Raw sources stay outside the checkout. No
participant identifiers are required.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python -m tools.evidence.cohort_pioneer
python -m pytest -q tests/test_cohort_pioneer.py
python -m tools.evidence.cohort_pioneer_verify   # additionally requires SciPy
```

For the source audit, obtain the
[registry JSON](https://clinicaltrials.gov/api/v2/studies/NCT02863328),
[Table 1 XML](https://www.ebi.ac.uk/europepmc/webservices/rest/PMC9321749/fullTextXML),
[protocol](https://cdn.clinicaltrials.gov/large-docs/28/NCT02863328/Prot_000.pdf),
[analysis plan](https://cdn.clinicaltrials.gov/large-docs/28/NCT02863328/SAP_001.pdf),
[PDF](https://pmc-oa-opendata.s3.amazonaws.com/PMC9321749.1/PMC9321749.1.pdf)
and [supplement](https://pmc-oa-opendata.s3.amazonaws.com/PMC9321749.1/DOM-24-1338-s001.docx).
Use filenames and SHA-256 values from the baseline file. Registry JSON
may change. Check versions before reuse.

```sh
python -m tools.evidence.cohort_pioneer_sources "$FOLDER"
python -m tools.evidence.cohort_pioneer --folder "$FOLDER"
```

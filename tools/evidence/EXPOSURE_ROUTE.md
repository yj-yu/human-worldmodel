# Two renal studies challenge the clearance split

[Protocol and estimator, `04332736`](EXPOSURE_PARTITION_PLAN.md) ·
[Inputs](exposure_route_inputs.py) · [Scoring](exposure_route_trial.py) ·
[Results](exposure_route_trial.json) · [Diagnostic](exposure_route_diagnosis.json)

**The varied split failed the primary endpoint**. At 96 h all six impaired
groups had less unchanged parent in urine than predicted. It was possible
to improve late plasma fit while moving a clinically distinct endpoint
further away. These are retrospective group summaries in small studies,
with overlapping data sources. No patient, dose, treatment or outcome
prediction is validated.

## What was kept fixed

The [earlier groups](EXPOSURE_PARTITION.md) informed the hypothesis.
The new aggregate urine files were retrieved after the protocol commit.
Plasma curves were already known. Estimate from the three group means
at 1, 2 and 6 h. Use the same event, clearance support and eGFR for all
comparisons. Extend the verified flow operator to 96 h for a single
event. No urine observations enter the primary calculation.

For unchanged, leave the reference model alone. Renal only scales
renal clearance by g = eGFR / 100. Linked also uses that renal rate
but imposes total clearance proportional to g^(1/3). At the same total
and prior availability, fixed and varied replace renal clearance with
34.5 g mL/min or a distribution centered there. See the [model and
units](EXPOSURE_PARTITION.md#a-less-restrictive-hypothesis).

## New endpoint

| Trial and group | Plasma / urine n | Observed % | Renal only | Linked | Fixed | Varied | Varied 5–95% |
|---|---:|---:|---:|---:|---:|---:|---:|
| Sarashina normal | 8 / 7 | 19.10 | 25.31 | 25.26 | 27.60 | 28.52 | 18.72–40.96 |
| Mild | 8 / 7 | 16.80 | 17.84 | 18.28 | 24.52 | 25.35 | 16.89–36.27 |
| Moderate | 8 / 8 | 14.60 | 12.91 | 14.47 | 16.13 | 16.65 | 11.01–23.92 |
| Severe | 8 / 6 | 5.41 | 6.26 | 7.53 | 8.53 | 8.81 | 5.68–12.71 |
| Macha normal | 8 / 8 | 16.10 | 23.32 | 23.23 | 20.87 | 21.57 | 14.37–30.35 |
| Mild | 9 / 9 | 11.70 | 16.71 | 16.93 | 17.07 | 17.61 | 11.80–24.73 |
| Moderate | 7 / 7 | 7.70 | 12.54 | 13.19 | 9.67 | 9.97 | 6.66–14.05 |
| Severe | 8 / 8 | 3.60 | 6.35 | 7.96 | 7.33 | 7.57 | 4.97–10.95 |

Give each study equal weight and its three impaired strata equal
weight. Exclude both normal groups and all kidney failure participants.
Absolute error, signed bias (model minus observed), and latent width
in percentage points of one event. Factor is exp(mean absolute log
ratio). Plasma MAE / peak uses 30 measurements after 6 through 24 h.

| Rule | MAE | Bias | Factor | Inside | Width | Plasma MAE / peak | Plasma MAE ng/mL |
|---|---:|---:|---:|---:|---:|---:|---:|
| Unchanged | 12.054 | +12.054 | 2.533 | 0/6 | 5.335 | 4.607% | 19.14 |
| Renal only | 2.697 | +2.134 | 1.337 | 2/6 | 2.657 | 2.752% | 11.15 |
| Linked | 3.136 | +3.092 | 1.425 | 2/6 | 3.431 | 1.813% | 8.22 |
| Fixed | 3.909 | +3.909 | 1.455 | 1/6 | 2.643 | 1.813% | 8.22 |
| Varied | 4.359 | +4.359 | 1.502 | 2/6 | 10.939 | 1.813% | 8.22 |

Linked → varied MAE rose from 1.243 to 4.665 in Sarashina, and fell
from 5.029 to 4.052 in Macha. No primary path was clipped. With 3, 5,
7 nodes for renal dispersion, varied MAE stays within 0.00002 points
but inclusion changes from 5 to 2 to 3 of 6. The central bounds depend
on quadrature and cannot support calibrated uncertainty statements.

## Why the failure matters

The [audit](exposure_route_diagnosis.py) compares reported renal clearance
R (mL/min) and AUC to infinity A (ng·h/mL) with their posterior means.
Set k = 0.006 / event mg. On each conservative path, eventual percent
is k R A. For group means, the product can miss the finite outcome.
For modeled subscript 1 and study subscript 0, decompose exactly

    model − observed = k (R1−R0) (A1+A0)/2
                     + k (A1−A0) (R1+R0)/2
                     + (model∞ − k R1 A1)
                     + (model96 − model∞)
                     + (k R0 A0 − observed96)

The symmetric split assigns the product interaction equally. This is
an accounting diagnostic. It cannot infer causality. The last term
includes aggregation, different analysis sets, rounding and timing.

| Impaired group | Study → varied R | Study → varied A | Rate term | Exposure term | Total error |
|---|---:|---:|---:|---:|---:|
| Sarashina mild | 16.4 → 26.85 | 4387 → 3950 | +10.46 | −2.27 | +8.55 |
| Moderate | 13.2 → 16.66 | 4870 → 4191 | +3.77 | −2.43 | +2.05 |
| Severe | 4.45 → 7.41 | 5501 → 5009 | +3.73 | −0.70 | +3.40 |
| Macha mild | 18.6 → 26.70 | 5727 → 5522 | +5.47 | −0.56 | +5.91 |
| Moderate | 11.8 → 16.36 | 5862 → 5112 | +3.00 | −1.27 | +2.27 |
| Severe | 3.95 → 8.19 | 7981 → 7814 | +4.02 | −0.12 | +3.97 |

The average terms were +5.073 (renal rate), −1.225 (systemic area),
+0.00013 (model covariance), −0.094 (finite collection) and +0.604
(reference gap). Late collection alone cannot repair this error. Even
the filtration proxy (1 − 90 min bound fraction) × eGFR at 1.73 m²
exceeds the reported clearance in Macha severe (4.37 vs 3.95). Indexed
eGFR, tracer binding, secretion, reabsorption, summaries and body area
can all affect this difference. Do not label the residual as measured
tubular transport.

## Audit of timings, means and sample counts

* [Sarashina et al.](https://pubmed.ncbi.nlm.nih.gov/25199997/) study
  1245.53, single 25 mg after ≥10 h fasting. [PMDA review P201400167,
  printed pp 41–42, table 15](https://www.pmda.go.jp/drugs/2014/P201400167/530353000_22600AMX01387000_A100_3.pdf#page=43)
  confirms fe0–96 and CLr0–96 and the four footnoted analysis counts
  **7, 7, 8 and 6**. The [curation](EXPOSURE_CURATED.md#attribution-and-files)
  has consistent endpoints in the derived urine series and Tab2A.
  Its intermediate `.Sarashina2014_Tab2.tsv` instead lists the same
  recovery values at 72 h with eight per group. The regulator resolves
  the discrepancy. Even moving this study's endpoint to 72 h gives
  pooled linked 3.118 vs varied 4.262. [NCT01581658](https://clinicaltrials.gov/study/NCT01581658)
  reports AUC, peak and glycosuria, without parent recovery. Its
  glycosuria sample sizes differ from the parent collection.
* [Macha et al.](https://pubmed.ncbi.nlm.nih.gov/23859488/) study
  1245.12, historical 50 mg. [FDA NDA 204629, printed p 100](https://www.accessdata.fda.gov/drugsatfda_docs/nda/2014/204629Orig1s000ClinPharmR.pdf#page=104)
  gives arithmetic recovery 16.1, 11.7, 7.69, 3.64%, within 0.04 points
  of the curated values. [NCT01907113](https://clinicaltrials.gov/study/NCT01907113)
  gives geometric means 15.6, 10.9, 6.16, 3.36%. Linked → varied MAE
  within this study is 5.019 → 4.042 on the FDA values and 5.889 →
  4.912 on the registry values. Small groups, mixed diabetes status.
  Each comparison reuses one trial.
* Across 37 source files check hashes, summary fields, group, count,
  units, event and clock. Duplicate amount and percentage conversions
  differ by less than 0.00005 points. Plasma records reproduce the
  earlier concentration files. Keep downloads outside the checkout.

## Secondary 24 h experiments

[Hepatic impairment](https://pubmed.ncbi.nlm.nih.gov/23859534/), study
1245.13, three groups, 8 per group. Primary renal groups have no
intermediate urine points. Only the hepatic groups allow these tests.

| Rule | Total MAE | 4–24 h MAE | 12–24 h MAE |
|---|---:|---:|---:|
| Linked | 5.368 | 1.942 | 0.867 |
| Fixed | 7.128 | 2.999 | 0.751 |
| Varied | 7.828 | 3.426 | 0.870 |
| Add urine at 4 h | 0.955 | 1.475 | — |
| Simple ratio at 4 h | 3.429 | 3.429 | — |
| Add urine at 12 h | 0.700 | — | 0.661 |
| Simple ratio at 12 h | 0.857 | — | 0.857 |

Only 12–24 h lies entirely after the inputs. This time the early urine
helps, unlike the [control audit](EXPOSURE_PARTITION.md). A single
study is insufficient for adoption. The severe curve dips from
20.400% at 72 h to 20.300% at 96 h. We preserve that flag outside the
score and do not interpret the drop as physiology. [NCT01111318](https://clinicaltrials.gov/study/NCT01111318)
agrees with the final mean. PMDA table 17 reports renal clearance
through 24 h and recovery through 96 h.

[Zhao et al.](https://pubmed.ncbi.nlm.nih.gov/26101175/) two single
events in type 2 diabetes, 9 per group, 10 and 25 mg. Reported 24 h
recovery is 18.50% and 18.40%. Varied gives 20.59% and 31.47%.
Linked → varied MAE is 2.516 → 7.581. No early urine. Both secondary
studies use assumed eGFR 100. Neither influenced the primary decision.

## Reproduction

```sh
python -m tools.evidence.exposure_route_inputs /tmp/route --fetch --registries
python -W error -m tools.evidence.exposure_route_trial /tmp/route --out /tmp/route.json
python -W error -m tools.evidence.exposure_route_diagnosis --out /tmp/diagnosis.json
python -m pytest -q tests/test_exposure_route_trial.py tests/test_exposure_partition.py
```

The diagnosis reads the committed result. A second download reproduced
the original primary and secondary scores. Pass `--nodes 3` or
`--nodes 7` to the trial command for the dispersion checks. See the
[next plan](EXPOSURE_RATE_PLAN.md) for the limits on model revision.

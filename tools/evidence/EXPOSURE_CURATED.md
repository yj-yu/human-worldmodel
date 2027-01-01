# Further plasma tests · better in healthy groups, worse in kidney disease

[Protocol and model lock `048e884b`](EXPOSURE_CIRCUITS_PLAN.md) ·
[All analyzed arms](exposure_replication.json) ·
[Regional estimator](EXPOSURE_REWEIGHT.md) · [Residuals and interaction ratios](exposure_replication.py)

**Primary criterion passed** for four publications. **Clinical transfer
failed** on the other two eligible reports. There are 55 and 52 late
mean markers respectively. They are correlated summaries, not 107
independent participants. This retrospective comparison tests cohort
means of an established compound. It cannot select an intervention or
predict outcomes for a person, combination or new chemical entity.

## What changed after two early observations?

Use 1 and 2 h group means to predict later samples through 24 h. Average
within each arm, then within each publication, then across publications.
For normalized error divide MAE by the highest eligible plotted mean
in that arm. Multiplicative score = exp(mean absolute log error).
Best value is 1. Study summaries and some abstracts were already known.
The next concentration files were opened after the lock.

| Healthy adult single-event study means | MAE (ng/mL) | Normalized | Multiplicative |
|---|---:|---:|---:|
| Regional prior | 30.90 | 12.61% | 1.294 |
| Geometric shift using both early means | 49.11 | 21.45% | 1.566 |
| Rescale prior to 2 h observation | 33.68 | 14.24% | 1.369 |
| Compact support, mainly exposure scale | 22.13 | 9.04% | 1.206 |
| Earlier empirical filter | 18.18 | 7.26% | 1.174 |
| Regional shape and exposure | 16.40 | **6.41%** | **1.159** |

The regional mean has a positive 12.46 ng/mL bias. Its small advantage
over the earlier filter should not be interpreted as a general ranking.
The two reformulation publications alone (32 later means) give 7.64%
prior, 4.44% empirical, 4.19% regional. The other two publications
supply reference curves of interaction trials with known summary
endpoints. No postdose treatment contrast was used to fit these curves.

| Reference arm | Prior | Regional after 2 h | Largest signed miss (ng/mL) |
|---|---:|---:|---:|
| Chen 10 mg fasted | 6.13% | 0.8% | +2.6 at 6 h |
| Chen 10 mg fed | 6.41% | 2.8% | −9.0 at 4 h |
| Li 25 mg nominal fast | 12.41% | 4.0% | +22.0 at 2.5 h |
| Li 25 mg fed | 5.62% | **9.1%** | +42.1 at 8 h |
| Verapamil study, 25 mg alone | 20.00% | 7.3% | +34.3 at 6 h |
| Rifampicin/probenecid study, 10 mg alone | 17.96% | 3.0% | +7.8 at 6 h |
| Gemfibrozil study, 25 mg alone after breakfast | 12.32% | **17.0%** | +70.9 at 6 h |

* The Li fasted arm included a glucose drink and later sugar. Keep
  its nominal class for the primary test. Treating it as fed changes
  pooled regional error to 6.73%. For the 10 mg shared arm, using fed
  instead changes the error to 6.43%. Treating breakfast as fasted
  for the gemfibrozil comparison gives 7.59%. The 25 mg time record
  ends at 23 h in the eligible window. Do not move it to 24 h.
* The 10 mg control arm in Macha 2014 appears twice in the source.
  Average the paired readings per time before forecasting. Using
  either copy alone yields 6.42% overall. The two readings differ
  by up to 2.62 ng/mL. Fasting not explicit in the curation of
  that comparison. The same paper reports the 25 mg breakfast study.
* Observing only 1 h gives 11.84% on 69 subsequent healthy means,
  worse than compact support (11.21%). With the 4 h mean as a third
  observation, the error on 34 later markers is 5.41%, worse than
  rescaling to the latest point (5.39%) and compact support (5.04%).
  Only 15/34 are in the nominal 5th–95th percentile band, vs 50/55
  at the 2 h origin. Avoid a calibrated coverage claim.

## Where the regional correction failed

| Clinical transfer | Prior | After 2 h | Observed vs predicted at 24 h, ng/mL |
|---|---:|---:|---:|
| Zhao 10 mg | 10.16% | 5.6% | 9.2 vs 9.0 |
| Zhao 25 mg | 6.30% | 4.6% | 45.9 vs 29.1 |
| Sarashina 25 mg, normal renal function | 6.29% | 7.1% | 26.6 vs 23.8 |
| Mild impairment | 4.21% | 12.3% | 44.2 vs 21.7 |
| Moderate impairment | 5.82% | 14.8% | 56.1 vs 20.6 |
| Severe impairment | 13.98% | **24.0%** | 74.7 vs 19.6 |

At 2 h, two publications have eligible arms. Normalized error increases
from 7.90 to 9.84%, absolute error from 26.05 to 34.13 ng/mL and
multiplicative error from 1.260 to 1.305. Only 28/52 subsequent means
fall inside the 5th–95th percentile range. In severe impairment, the
observed mean rises to 349.5 at 4 h but the early update gives 210.0.
A small early level can imply slower arrival as well as lower exposure.
A training distribution from healthy volunteers also fails to represent
delayed removal adequately. The 24 h residual grows monotonically in
magnitude across renal strata. Neither the tissue capacities nor the
elimination routes can be identified from these two measurements.
Giving 4 h too changes the regional score to 4.59% over a shorter
window, still worse than rescaling to the last observation (4.10%).
The next model should distinguish early arrival from late clearance
and test an externally supported renal dependence.

Heise 2013 has no reliable 1 or 2 h reading at 10 mg. At 25 mg the
marker at 1.02 h is eligible, the next near 2.08 h misses the
tolerance and 4.12 h misses too. Its one-point update gives 27.3%
and the fed alternative 5.3%. Keep it out of the two-point test.

**Other conditions.** Hailat 2022 is highly sensitive to the units
and internally inconsistent [per earlier review](EXPOSURE_TRANSFER.md).
Read the curated 10 mg trajectories as provided, retain the two meal
states separately, and do not select units from prediction quality.
Two-point errors are 18.9 and 132.4%. The fed posterior is effectively
one hypothesis. In the six-person triple-exposure study PMC12931065
Figure 5, read black squares in a 794 × 522 graphic. The 2 h symbol
is obscured, the 16 h point is absent, and the 24 h reading is below
the 50 ng/mL HPLC limit in Table 1. At 1 h the update gives 25.1%
error over the remaining legible values, including an underestimate
of 337 ng/mL at 1.5 h. No claim of a causal drug interaction from this
chart. No 2 h score.

## Time-resolved co-exposure diagnostics

Ratios of plotted plasma means in simultaneous samples. Group them
by time, then take the geometric mean within each window. Compare
observed ratios with a clearance-only **conditional** forecast using
the reported area ratio as an input. Preserve systemic availability,
change both effective clearance paths in proportion and recompute portal
entry consistently. All tissue capacities and input timing stay fixed.
For warfarin, carry day-five residues into day six and solve for the
new interval area using the transient flow integral. The older empirical
comparison approximates the shift throughout the paired history.

| Probe | AUC ratio supplied | Through 2 h observed / modeled | After 4 h observed / modeled |
|---|---:|---:|---:|
| Probenecid | 1.535 | 1.126 / 1.038 | 1.665 / 1.618 |
| Rifampicin once | 1.352 | **1.851 / 1.028** | 1.294 / 1.428 |
| Gemfibrozil | 1.585 | 0.933 / 1.042 | 1.680 / 1.532 |
| Verapamil | 1.030 | 0.952 / 1.003 | 1.050 / 1.038 |
| Warfarin, repeated background | 1.009 | 1.088 / 1.002 | 1.049 / 1.014 |

The probenecid ratio reaches 2.06 at 24 h. In contrast the rifampicin
ratio is 2.38 at 0.3 h and 0.99 at 24 h. A constant clearance change
would predict 1.87 at 24 h in the latter. Constant area scaling has
lower mean absolute log error than this regional calculation in the
rifampicin case (0.138 vs 0.325 from 0.34 h onward). The hard-delay
comparisons have no defined ratio before 0.34 h. All scores and early
regional predictions are saved. A ratio close to assay limits can be
unstable. These are ratios of digitized means. They need not equal
within-person adjusted ratios or the geometric means of individual
maxima. The studies do not identify a molecular mechanism.

## Attribution and files

Jennesse Alejandro, Michelle Elias, Mariia Babaeva and Matthias König
(2026), [independent public model and curation](https://doi.org/10.5281/zenodo.18480677),
[exact revision](https://github.com/matthiaskoenig/empagliflozin-model/tree/14369f425c66c87e1a65e0aca561edc35fb839ea).
Their documentation and models are [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
Use only numerical observations from the study datasets linked there.
The code, analytical model and evaluation here are independent. No source
figure, model implementation, subject record or original TSV is bundled.
[File selection and digests](exposure_curated.py) link the sources.
The publication metadata, including full author lists and links, appear
in the [project bibliography](../../docs/15-source-index.md).

* Chen 2020 PMID 32498113 and Li 2020 PMID 32799565. Curated mol/m³
  to ng/mL multiplier 450910. Use the declared **mean** unit. For
  Chen, the fasted count field is 30, but the abstract reports 29
  completers per condition. No weighting by sample count or inferred SD.
* Macha 2013d PMID 23497760 (verapamil), Macha 2013e PMID 23094794
  (warfarin, day 5 vs 6). Macha 2014 is PMID **24491572**, identified
  by its three comparisons, not the other identifier shared with
  Jiang in the curation inventory. Use the original dose and schedule.
* Heise PMID 23838841, Sarashina PMID 25199997, Zhao PMID 26101175.
  For nmol/L the multiplier is 0.45091. Use only the first event.
  Apply the locked times and positivity criteria. The first-event
  metric includes neither dialysis nor pediatric participants.
* Hailat PMID 35215305 and the three-analyte study PMID 41634845
  are outside the primary analysis.

Use Python, SciPy and NumPy. Run the optional fetch outside CI and
save sources in a new private directory outside this repository.

```sh
python -m tools.evidence.exposure_curated /tmp/curated
python -m tools.evidence.exposure_replication /tmp/curated --out /tmp/replay.json
python -m pytest -q tests/test_exposure*.py tests/test_kinetic_flow.py
```

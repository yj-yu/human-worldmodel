# Two models of empagliflozin on the same clinical curves

[Plan a70c352e](EXPOSURE_EXTERNAL_PLAN.md) · [Analysis](exposure_external.py) ·
[All results](exposure_external.json) · [Recomputed external profiles](exposure_external_profiles.json) ·
[Plot checks](exposure_external_svg.json) · [Regional equations](EXPOSURE_REGIONAL.md)

**The ranking depends on the quantity of interest.** For plasma after
the first day in six renal impairment groups, HWM had less absolute
error and the published PBPK model had less multiplicative error.
Neither predicted urinary recovery accurately across both studies.
Both missed the change of shape in severe impairment. These are
retrospective comparisons of already inspected group aggregates,
unsuitable for selecting a treatment, modeling an individual or
assessing the safety or efficacy of a new compound.

## What was compared

We recomputed the October 2026 [Alejandro et al. model](https://doi.org/10.5281/zenodo.18480677),
version 0.6.0, from its flat SBML equations with the pre-initialization
settings of each published scenario. It connects blood and tissues,
models glucuronide, uses filtration and a secretory term, and includes
renal and hepatic metabolism. In particular, the renal parent loss
depends on free drug in kidney plasma and the assigned OAT3 activity.
A normalized activity of one is the baseline. The hepatic uptake
and urinary terms can change independently under partner scenarios.
The [March preprint](https://doi.org/10.20944/preprints202603.1559.v1)
is background. The **27 scenarios** here are a selection from **eight
publications**. They are distinct from the 27 studies in that preprint.

Our no-draw comparator averages the unconditioned regional paths at
order 3 in four log coordinates, preserving probability and mass.
The simple rule varies total clearance as g^(1/3), where g is indexed
group eGFR divided by 100. The split changes the renal partition using
the opposite study as specified in the [rate analysis](EXPOSURE_RATE.md).
The HWM prior does not use body weight or a liver disease severity input
in this comparison, and has no compound-specific partner adjustments.
There is substantial calibration overlap. The
[reference mapping](https://github.com/matthiaskoenig/empagliflozin-model/blob/14369f425c66c87e1a65e0aca561edc35fb839ea/src/pkdb_models/models/empagliflozin/fitting/mapping_collections.py)
lists the six impaired arms in population validation, and some healthy
reference observations in training. The partner factors already
incorporate knowledge of the interactions. The regional family and
its comparisons have also been developed with knowledge of these
publications. This exercise tests consistency, without establishing
a winner in future trials.

## Six impaired groups, two different error scales

Use [Sarashina](https://pubmed.ncbi.nlm.nih.gov/25199997/) and
[Macha](https://pubmed.ncbi.nlm.nih.gov/23859488/), historical fasting
oral events of 25 and 50 mg. Score 23 positive late observations at
36, 48, 72 and 96 h, excluding the missing 96 h plasma observation
in the Japanese mild group. Use all six 96 h urinary parent amounts
as percentages of the oral event from [the source comparison](EXPOSURE_ROUTE.md).
Stopping a plasma series does not stop a urine collection.

Score each endpoint separately. Absolute errors have units ng/mL for
plasma and percentage points for urinary parent. Bias is prediction
minus observation. Factor = exp(mean of |log(predicted / observed)|).
A perfect factor is one. Low positive concentrations have greater
influence on the relative scale for a given absolute miss. Give equal
weights to times in a curve, groups within study and the two studies,
averaging logs before exponentiating.

| No blood measurements supplied | Plasma MAE | Bias | Factor | Urine MAE | Bias | Factor |
|---|---:|---:|---:|---:|---:|---:|
| Regional | 4.549 | +0.641 | 1.565 | 3.823 | +3.492 | 1.500 |
| Regional with split | 4.549 | +0.640 | 1.565 | 2.850 | +1.782 | 1.383 |
| Published SBML | 7.160 | +6.543 | 1.417 | 3.322 | +2.953 | 1.457 |

| Plasma MAE by group | Regional | SBML | Regional at 24 h | SBML at 24 h | HWM joint |
|---|---:|---:|---:|---:|---:|
| Japan mild | 3.86 | 1.17 | 1.79 | 2.91 | 1.33 |
| Japan moderate | 4.55 | 1.90 | 3.07 | 3.46 | 2.39 |
| Japan severe | 1.58 | 8.25 | 2.48 | 8.40 | 1.82 |
| Macha mild | 3.43 | 6.61 | 1.80 | 2.99 | 1.26 |
| Macha moderate | 4.69 | 9.13 | 3.31 | 1.90 | 3.11 |
| Macha severe | 9.18 | 15.90 | 3.16 | 5.17 | 2.99 |

“At 24 h” multiplies the remaining plasma path by the 24 h observation
divided by its estimate. This isolates shape and implies no new mass
trajectory. Regional and published MAE then fall to 2.603 and 4.139,
with factors of 1.515 and 1.287. The [HWM joint
calculation](EXPOSURE_RECONCILE.md) uses five draws, a wider prior
and the clearance split. It gives 2.150 and 1.134 on plasma and
urine, respectively. Its extra information includes the 24 h reading.
The HWM original through 6 h gives 2.779 and 3.636. Do not attribute
those differences to model structure alone.

### When scaling fails

In Japanese severe impairment, plasma was 74.67 at 24 h and 34.31 at
36 h. The released model gave 74.22 and 48.31. Multiplying by 74.67/74.22
cannot explain the second miss. In Macha severe impairment it gave 117.65
at 24 h versus 85.09. A scale adjustment helps more there. Even a
log-linear shape with a single fitted rate could miss changes in decline.

| Severe group | log decline per hour | Observed | Regional | SBML |
|---|---|---:|---:|---:|
| Japan | 24–36 | 0.0648 | 0.0541 | 0.0358 |
| Japan | 36–48 | 0.0468 | 0.0475 | 0.0349 |
| Macha | 24–36 | 0.0537 | 0.0553 | 0.0365 |
| Macha | 36–48 | 0.0411 | 0.0484 | 0.0356 |

Calculate ln(C₁/C₂) / (t₂−t₁) on consecutive group means. This
effective rate combines continuing distribution, return from storage
and elimination. It cannot identify a specific tissue or transporter.

### Urinary parent, percent of the original event

| Group | Observed | Regional | SBML | SBML sensitivity | HWM joint |
|---|---:|---:|---:|---:|---:|
| Japan mild | 16.80 | 18.72 | 17.24 | 18.39 | 17.93 |
| Japan moderate | 14.60 | 13.61 | 13.49 | 14.12 | 12.10 |
| Japan severe | 5.41 | 7.88 | 7.81 | 9.06 | 6.42 |
| Macha mild | 11.70 | 18.67 | 17.21 | 17.72 | 11.59 |
| Macha moderate | 7.70 | 13.45 | 13.36 | 12.99 | 6.84 |
| Macha severe | 3.60 | 8.43 | 8.42 | 8.41 | 4.78 |

**Post hoc sensitivity.** The release feeds in indexed group eGFR
divided by 101. Its reference GFR then varies with kidney flow, so
these arms have model GFR numerically equal to eGFR × weight/75.
For example 20.8 mL/min/1.73 m² and 61.35 kg yield 17.0144 mL/min
in Japanese severe impairment. Set the renal factor so the numerical
value equals 20.8 to examine the difference. This is a hypothetical
perturbation. Body surface area would be needed for a physiological
conversion. Overall, it reduces plasma MAE to 6.892 and **increases**
recovery MAE to 3.642. Filtration alone does not reconcile the results.

## The interaction changes over time

Use the [paired study clocks](EXPOSURE_PAIRED.md) and [registry and
urinary checks](EXPOSURE_BALANCE.md). Compare ratios of arithmetic
plasma means at identical times. The denominators are small late in
a profile and the two baseline reads for the same 10 mg control differ.
The supplementary HWM column uses observed concentrations through
23 or 24 h in **both** arms and the published wider HWM display
trajectories. It has no separate partner kinetics. Anchoring the
published ratio multiplies it by the observed / published ratio at
23 or 24 h. Its trajectory then retains the model's relative changes.

| Partner | Hours | Observed | Released | Anchored | HWM wide |
|---|---|---|---|---|---|
| Gemfibrozil | 36, 47 | 3.01, 3.00 | 2.25, 2.60 | 2.71, 3.12 | 2.42, 2.36 |
| Rifampicin once | 36, 48 | 1.00, 0.96 | 1.75, 1.94 | 1.09, 1.21 | 0.84, 0.73 |
| Probenecid | 36, 48 | 2.72, 2.18 | 2.37, 2.79 | 2.43, 2.86 | 2.12, 2.15 |
| Verapamil | 36, 48 | 0.85, 1.00 | 1.00, 1.00 | 1.00, 1.00 | 0.96, 0.97 |

The release assumes constant activity factors for transport. OATP
and OAT3 factors are respectively 0.6 and 0.5 with gemfibrozil,
0.35 and 1 with once-only rifampicin, 1 and 0.1 with probenecid.
The single event is identical with and without verapamil in the
released scenarios. Different assumptions could capture a transient
effect, but neither a clinical mechanism nor an unobserved partner's
blood concentration can be identified from a late ratio.

Across four equally weighted partners the factor is 1.688 for unity,
1.324 for the released model, 1.146 for carrying the last ratio,
1.136 for anchoring the model, and 1.180 for wide HWM. The small
anchor advantage is fragile. Switching from carry to anchor improves
gemfibrozil (1.317 → 1.076), worsens single rifampicin (1.020 →
1.174) and probenecid (1.182 → 1.211), and ties on verapamil.
No time dependence is assumed to be the same for chronic rifampicin.

A [time-dependent replay](EXPOSURE_TRANSIENT.md) now tests an external
rifampicin profile. Even the zero-loss limit misses the observed peak.

## Other evidence and known failures

* See the `context` field of [the result](exposure_external.json)
  for each profile, 352 first-day and 84 later comparisons in total.
  They include eight renal, four hepatic, three Seman fasting, four
  Chen and Li food profiles and eight paired profiles, with repeated
  use of a 10 mg reference. The nominal fast in Li includes glucose
  and is encoded as fed in both released conditions. We kept the
  existing HWM meal assignments. At 72 h the fed Chen value is
  recorded as zero. Preserve it for MAE and bias. Follow the
  [prior convention](EXPOSURE_TAIL_TEST.md) and exclude it only
  from the logarithmic calculation. No imputed lower limit.
* A large uncorrected error is visible at 4 h in moderate impairment
  in Macha (368.26 measured, 674.86 regional). In severe liver
  impairment at 2.5 h the released result is 614.87 and the reading
  is 783.10. The adverse 36 h misses in the Macha severe renal group
  are +23.11 and +31.27 ng/mL, respectively. These biases are large
  even when another endpoint looks accurate.
* We checked the 2026 [renal reserve paper](https://doi.org/10.1093/ndt/gfag025).
  The meal / eight-week correlation for empagliflozin in Figure 2
  uses 13 of a pooled 71, under preserved whole-kidney function.
  The two changes share a baseline. Neither this association nor
  the renal reserve of the group can supply acute clearance here.
* The [December 2026 PBPK abstract](https://doi.org/10.1007/s40262-026-01737-y)
  reports an adult UGT and OAT3 formulation with a probenecid check.
  Its twofold exposure criterion concerns AUC and peak and does not
  imply time-resolved accuracy. No pediatric extrapolation here.
  The [2026 telmisartan study](https://doi.org/10.1371/journal.pone.0350400)
  used rats. It was excluded from our human estimates.

## Reproduction and terms

Install project dependencies and NumPy. Use Python 3.12, NumPy 2.5.5
and (only to rerun SBML) libroadrunner 2.12.0. The offline score can
use the included numerical predictions. The opt-in `--fetch` reads
only the pinned published data, XML and plots into a separate directory,
validating SHA-256 before saving. It runs no remote source scripts.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python -m tools.evidence.exposure_external --out /tmp/score.json
python -m tools.evidence.exposure_external --model-dir /tmp/emp-ref --fetch \
  --save-profiles /tmp/emp-replay.json --out /tmp/score-replayed.json
python -m tools.evidence.exposure_external_svg /tmp/emp-ref --fetch --out /tmp/plot-check.json
python -m pytest -q tests/test_exposure_external.py
```

The [reference model](https://github.com/matthiaskoenig/empagliflozin-model/tree/14369f425c66c87e1a65e0aca561edc35fb839ea)
uses minutes and millimoles. Multiply `[Cve_emp]` by 450.909 × 1,000 for
ng/mL. Multiply `Aurine_emp` by 450.909 mg/mmol and divide by event mg
to obtain a fraction. We counted 30 dynamic parent and glucuronide
amounts once in molar equivalents plus the residual oral event, excluding
derived totals and glucose. The relative mass residual was below 5×10⁻¹⁵
in the tighter integrations. CVODE at relative / absolute tolerances
10⁻⁸ / 10⁻¹³ versus 10⁻¹⁰ / 10⁻¹⁵ gave maximum changes below
0.0000121 ng/mL and 4.81×10⁻⁸ percentage points for the released settings.
Regional quadrature order 3 versus 5 differed by up to 0.051641 ng/mL
over all plasma times, below 0.000211 after 24 h, and below 0.000096
percentage points for recovery. The regional mass discrepancy was below
2×10⁻¹⁰, with no capped paths. These are numerical checks. The aggregate
reports cannot determine the uncertainty in an individual's trajectory.

The [vector check](exposure_external_svg.py) compares 24 solid model
lines and 399 sample times in three released figures. The maximum
vertical difference from linear interpolation was 3.59 points on the
steep rise at 0.66 h, below 0.029 points after day one. The greatest
distance to a nearest line segment was below 0.147 points. This checks
reproduction of the source plots independently of clinical accuracy.

Adapted numerical output and published group observations from Jennesse
Alejandro, Michelle Elias, Mariia Babaeva and Matthias König (2026),
[Zenodo](https://doi.org/10.5281/zenodo.18480677). Recomputed trajectories,
derived scores and modified GFR sensitivity are available under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
The repository includes independently written comparison code and
numerical summaries. SBML, participant records and source images are
excluded.

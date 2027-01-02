# What improves when we simulate a population of concentration curves?

The [forecast commit](https://github.com/yj-yu/human-worldmodel/commit/d23712115165754e7df1d8c9186d1262ff89a218)
precedes retrieval of all 13 digitized series. See the
[comparison plan and arm inputs](EXPOSURE_COHORT_DISPOSITION_PLAN.md),
[anchors](cohort_disposition_lock.json), [scores](cohort_disposition_score.json)
and [later checks](cohort_disposition_cases.json).

The primary result concerns **four mean plasma profiles in healthy
volunteers**. It says little about the concentration in any one person.
In particular, three profiles came from men only, and nobody's measured
clearance entered the primary simulation. Healthy volunteers in China and
Korea do not define biological group coefficients.

## Primary result

The score is the area between the two linearly interpolated concentration
curves over 0–24 h, divided by the area under the observed curve. It
can exceed 100%. Each arm carries equal weight. The comparison used
the original model at 10 mg, outside the setting of its Japanese
5 mg trough data. See [Kobuchi, Table 2](https://doi.org/10.7150/ijms.111519)
for this limitation. The results do not retroactively change the
[12-week HbA1c check](EXPOSURE_COHORT_ADDENDA.md).

| Reference curve | PK sample | Existing equation | Two-compartment lag | Typical, profile inputs | Virtual mean |
|---|---:|---:|---:|---:|---:|
| Kim HC, 1 dose | 28 | 126.24% | 17.74% | 19.01% | 13.86% |
| Yang, day 1 | 14 | 104.55% | 25.73% | 13.15% | 7.32% |
| Jang, day 5 | 16 | 147.84% | 13.13% | 18.36% | 12.16% |
| Kim D, day 5 | 18 | 134.12% | 20.86% | 20.58% | 17.95% |
| Mean | | **128.19%** | 19.37% | 17.78% | **12.82%** |

The primary difference is −115.36 percentage points. Omitting any one
study gives −121.41 to −108.59 points. This is a sensitivity range.
There are too few studies for precise inference on transfer. Averaging
random effects at the same inputs contributes −4.95 points. Entering
arm descriptors and the assumed clearance instead of using the one
fixed 2013 reference contributes −12.39 points. These are model
comparisons with distinct pathways. Most of the gain over the old
equation comes from changing the exposure model. The 2026 proxy scores
25.68% with the stated choices and cannot rank the original publication.

### Did we just change the amount of exposure?

For each arm the magnitude of the signed area error is a lower bound
on integrated absolute error. In a post hoc check the old mean lower
bound was 121.51%. Its 10 mg single-compartment equation uses CL/F
of 229.3 L/day at 77 kg, about 9.55 L/h. At that clearance,
10 mg gives a complete AUC of about 1,047 ng·h/mL. The sampled
0–24 h areas in these studies were 457–542 ng·h/mL.
The following diagnostic rescales every prediction by the ratio of
observed to predicted area. This uses outcomes and cannot be used
as a forecast.

| Mean across studies | MAE at grid points, ng/mL | Net area error magnitude | Shape after area matching |
|---|---:|---:|---:|
| Existing equation | 30.10 | 121.51% | 48.47% |
| Lag | 11.83 | 14.57% | 14.61% |
| Fixed 2013 reference | 15.49 | 27.39% | **9.80%** |
| Typical, profile inputs | 11.27 | 5.76% | 16.94% |
| Virtual mean | **7.29** | **4.56%** | 12.46% |

The fixed reference has a good shape once given the correct area.
This is one reason to keep earlier comparators in the display. The
first two hours contribute 5.09 points of error for the virtual mean,
followed by 4.63 from 2 to 8 h and 3.10 from 8 to 24 h. The corresponding
old contributions are 7.79, 59.09 and 61.31 points.

## A population peak is a different quantity

For any set of individual curves on the same grid,

```text
maximum over time of mean(C) ≤ mean over people of maximum(C)
```

Everyone need not peak at the same time. A virtual trial can calculate
both quantities before averaging. In three studies with accessible
arithmetic means, we compared reported mean individual Cmax and the
peak of the digitized mean profile after scoring. All concentrations
below are in ng/mL. Rounding, digitization and missed samples also
affect the gaps. Simulated SD includes parameter variation and holds
age and mass fixed, without observation noise.

| Source | Reported mean ± SD | Peak of mean | Gap | Virtual mean ± SD | Virtual peak of mean | Virtual gap |
|---|---:|---:|---:|---:|---:|---:|
| [Kim HC, Table 1](https://doi.org/10.2147/DDDT.S404182) | 167.93 ± 54.24 | 141.62 | 26.31 | 152.40 ± 44.02 | 125.73 | 26.67 |
| [Kim D, Table 3](https://doi.org/10.1111/cts.13566) | 170.56 ± 37.54 | 141.35 | 29.21 | 156.94 ± 43.04 | 134.16 | 22.78 |
| [Cho, Table 5](https://doi.org/10.3390/pharmaceutics13010070) | 223.44 ± 54.75 | 195.92 | 27.52 | 149.39 ± 43.74 | 123.50 | 25.89 |

All three virtual mean individual peaks undershoot the table.
In Cho the gap is close even as the mean individual peak misses by
74 ng/mL. Accurately estimating one contrast can conceal a large error
in both components. Cho is descriptive because the reported AUC was
visible during source review. Its typical model also beats the
virtual population on the locked grid, 22.57% versus 25.65%.

## Failures and interactions

- In [Imamura](https://doi.org/10.1007/s13300-012-0016-5), 22 Japanese
  adults with type 2 diabetes, the virtual error is 36.62%. The lag
  comparator does better at 24.20%. The 30 min observed mean is about
  167 ng/mL compared with 97 predicted. By 2 h, observed is 64 and
  predicted is 106. Varying assumed absolute clearance across 60, 80,
  100 and 120 mL/min gives 49.38%, 42.67%, 36.62% and 31.21%. This
  cannot by itself establish an individual's true clearance or the cause.
- In [Yang](https://doi.org/10.1016/j.clinthera.2013.06.017), the
  day-10 parent error is 14.48%. The D3OG error changes from 19.88%
  on day 1 to 7.58% on day 10. The parent fit does not fix the
  metabolite peak or time course. Day 1 uses 14 participants, day 10
  uses 13.
- In [Sha](https://doi.org/10.1111/dom.12418) the area score is
  27.35% over the **shorter** interval 0–12.333 h. The last draw is
  24.333 h, beyond the fixed tolerance. The study used a meal 20 min
  after the dose. Do not pool it with the primary 0–24 h comparison.

The interaction prediction held exposure unchanged. Ratios below are
combination divided by monotherapy, using mean-curve integrals and maxima.
They differ from trial analyses of individual exposure or log Cmax.

| Co-treatment | 0–24 h area ratio | Peak ratio | Check against publication |
|---|---:|---:|---|
| [Lobeglitazone](https://doi.org/10.1016/j.clinthera.2020.01.003) | 0.969 | 0.935 | The abstract reports an approximately 8% lower peak. |
| [Evogliptin](https://doi.org/10.1111/cts.13566) | 1.002 | 1.193 | Table 3 gives geometric ratios of 1.02 [0.99, 1.05] and 1.09 [0.95, 1.25]. |
| [Voglibose](https://doi.org/10.1007/s13300-012-0016-5) | 1.005 | 1.035 | Table 2 gives 1.009 [0.954, 1.067] for AUC to infinity and 1.040 [0.899, 1.204] for Cmax. |

Brackets show the publications' 90% intervals. Our fixed-grid checks
cannot determine bioequivalence, clinical relevance or safety.
In the extracted Jang reference profile 30 min is missing. The area
ratio changes to 0.952 when both arms use just the common times.
For evogliptin a nearly identical area coexists with a 19% larger peak
on the mean curve. The virtual null misses the transient difference.
These summaries cannot identify a mechanism.

## Recompute

The pinned versions are part of the [plan](EXPOSURE_COHORT_DISPOSITION_PLAN.md).
The following commands download only the aggregate curves and their
source figure tables to a separate working directory. They check the
exact Git file IDs before parsing. No access to participant records is
required. The 165 digitized observations reproduce the source table
values using 408.873 g/mol for dapagliflozin and 585 g/mol for D3OG.
We insert a structural zero before the first Yang dose for both molecules.
The score excludes four late draws, including 48 h samples in Kim HC
and both Jang profiles. Only the main comparison is counted at the
study level. Peak, matched-area and clearance diagnostics are post hoc.

```sh
python -m pip install -e '.[dev,biomechanics]'
python -m tools.evidence.cohort_disposition_source ../hwm-oral --fetch
python -m tools.evidence.cohort_disposition_score ../hwm-oral --check
python -m tools.evidence.cohort_disposition_cases --check
python -m tools.evidence.cohort_disposition_verify
python -m pytest -q tests/test_cohort_disposition*.py
```

[Independent quadrature](cohort_disposition_verify.py) on all score
grids differs by less than 0.000000001 in the raw ratio. Four scrambled
Sobol integrations of 32,768 draws per sex give 12.8666–12.8678%
for the primary virtual score. The locked generator used 8,192 paired
draws per sex and gives 12.8231%. This difference measures numerical
integration sensitivity only.

Concentration data and derivative tables are adapted from
[Nemitz, Elias & König (2026)](https://doi.org/10.5281/zenodo.13987865),
[study](https://doi.org/10.3390/pharmaceutics18030287),
[fixed repository](https://github.com/matthiaskoenig/dapagliflozin-model/tree/3ecbb902b09fee2b3b0990d430bc82bd50d26b8a),
under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
We changed units, aligned times, added predictions and computed
discrepancies. Source studies are linked above. No endorsement is implied.

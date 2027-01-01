# Late plasma overprediction in three further publications

[Plan and weights fixed at e722073d](EXPOSURE_TAIL_TEST_PLAN.md) · [Estimator](exposure_tail_test.py) · [All points](exposure_tail_test.json) · [Numerical check](exposure_tail_test_refined.json) · [Development studies](EXPOSURE_GUARD.md)

**Transfer failed.** The joint trajectory fit increased both absolute
and multiplicative plasma errors after day one. It had underestimated
concentrations in the development studies. It overestimated them here.
Retain the original reference as a comparator. Neither fit has
demonstrated patient-level accuracy.

## Design

Four publications, seven reference groups, 18 digitized plasma means
after the first day. Use single-event adult empagliflozin, 1, 2 and
6 h concentrations, reported amount, prior meal assignment and
reference filtration. Use the [same extraction](EXPOSURE_CURATED.md)
with extended time range. The first-day series and some study summaries
were already familiar. This is a retrospective test on additional
times and publications from the same curation. Participants contribute
multiple measurements.

Chen and Li each supply fasted and fed references. Macha 2013d
supplies the reference for verapamil. Macha 2014 supplies the shared
10 mg reference (average the two readings at a common time) and
a separate 25 mg breakfast reference. For that panel keep **23 and
47 h**. The later 71 h gemfibrozil and 72 h probenecid groups have
no matching late control there. Heise, Hailat, repeated events and
clinical training groups remain excluded per plan.

A Chen fed mean recorded as zero at 72 h counts for absolute error.
Drop it only for log scores and show a sensitivity omitting it from
both. A digitized zero cannot establish absence of drug. Use unweighted
means over eligible times, groups in a publication, then publications.
First day = MAE after 6 h through 24 h divided by first-day observed
peak, as a percentage. Factor = exp(mean absolute log ratio). Bias
is signed prediction minus observation. No new urinary endpoint.

| Fixed method | Late MAE (ng/mL) | Factor | Bias (ng/mL) | First day |
|---|---:|---:|---:|---:|
| Reference | **1.439** | **1.454** | +1.084 | 1.665% |
| Twice slow capacity | 1.635 | 1.492 | +1.234 | 1.584% |
| Joint fit | 2.177 | 1.623 | +2.123 | 1.761% |
| Fixed clearance | 2.164 | 1.628 | +2.116 | 1.474% |

| Study | Reference → joint MAE | Factor |
|---|---:|---:|
| [Chen 2020](https://pubmed.ncbi.nlm.nih.gov/32498113/) | 0.735 → 0.712 | 1.374 → 1.246 |
| [Li 2020](https://pubmed.ncbi.nlm.nih.gov/32799565/) | 0.888 → 1.854 | 1.240 → 1.408 |
| [Macha 2013d](https://pubmed.ncbi.nlm.nih.gov/23497760/) | 2.073 → 3.164 | 1.729 → 2.119 |
| [Macha 2014](https://pubmed.ncbi.nlm.nih.gov/24491572/) | 2.060 → 2.978 | 1.518 → 1.866 |

One win vs three required. Removing any one paper leaves the joint
fit worse on both late scores. At 36 h MAE rises from 1.720 to 2.488.
Removing each last point gives 1.687 to 2.513. Keeping only positive
points gives 1.422 to 2.162. Five-node integration with identical
weights yields 1.528 to 2.269 and factors 1.470 to 1.643. First-day
error increases by 0.156 points with five nodes vs 0.096 at three.
Even passing this 0.10-point tolerance is numerically uncertain.

## Why a constant interaction multiplier misses the time course

Separately predict both the control and the coexposed series given
their **own observed** early concentrations. Divide their later
forecasts at matching times. The shared 10 mg arm is read from each
matching figure for this comparison. The area column uses the
[published adjusted exposure ratio](EXPOSURE_TRANSFER.md) as a
constant benchmark. It incorporates later information and cannot
serve as an early forecast.

| Partner | Observed 6 h → 23/24 h | Later h | Observed ratios | Joint estimates | Area |
|---|---:|---:|---:|---:|---:|
| Gemfibrozil | 1.44 → 2.28 | 36, 47 | 3.01, 3.00 | 0.99, 0.99 | 1.585 |
| Probenecid | 1.44 → 2.06 | 36, 48 | 2.72, 2.18 | 1.50, 1.49 | 1.535 |
| Rifampicin once | 1.38 → 0.99 | 36, 48 | 1.00, 0.96 | 1.43, 1.40 | 1.352 |
| Verapamil | 1.05 → 1.00 | 36, 48 | 0.85, 1.00 | 1.07, 1.08 | 1.030 |

At 36 h with gemfibrozil, observed control and coexposed means are
5.01 and 15.06 ng/mL. With rifampicin both are approximately 2.34.
The large relative changes occur on small concentrations. For
example, the probenecid control falls to 1.49 ng/mL at 48 h. The
two digitizations of the shared control at that time differ (1.17 vs
1.49). Treat ratios as low-resolution diagnostics. The four
contrasts share two publications and some participants. Mean log
error factors across partners are 1.619 for the reference, 1.702 for
the joint fit, 1.688 for assuming no shift and 1.468 for area scaling.

Increasing storage to correct low late estimates can exacerbate high
ones elsewhere. At 6 h the three largest shifts still look similar.
A later plasma sample could separate trajectories, at the cost of
additional data and a shorter forecast horizon. No contrast here
identifies a transporter, a tissue distribution, a clinical effect,
or an interaction for an unfamiliar molecule.

## Reproduction

```sh
python -m tools.evidence.exposure_curated /tmp/curated
python -W error -m tools.evidence.exposure_tail_test /tmp/curated --out /tmp/late.json
python -W error -m tools.evidence.exposure_tail_test /tmp/curated --order 5 --out /tmp/late5.json
python -m pytest -q tests/test_exposure_tail_test.py
```

Numerical observations adapted from Alejandro, Elias, Babaeva and
König (2026), [Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677).
[CC BY-SA 4.0, revision and attribution](EXPOSURE_CURATED.md#attribution-and-files).
Use the recorded denominators for provenance only. No subject files
or figure images are redistributed.

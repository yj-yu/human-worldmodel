# Achilles tendon during level walking

[Analysis plan](ACHILLES_PROTOCOL.md) · [Reader and evaluation](achilles.py) · [Viewer guide in Korean](../../docs/80-achilles.md) · [Walking poses](GAIT.md)

## Question and scope

How much does **one earlier peak force** help predict the *same participant's* stance curve twelve weeks later at the same treadmill speed? The primary rule reduced mean absolute error from **236.5 to 186.2 N** against a population template. Having the person's entire previous curve did better at 172.5 N. Peak timing did not improve with scalar calibration. These are internal results from a single small study. Applying these values to another population, inferring tendon strain from a step count or predicting injury would require different evidence.

[Waugh CM and Scott A (2021), PLOS ONE 16, e0255221](https://doi.org/10.1371/journal.pone.0255221) · [Open article and S1](https://pmc.ncbi.nlm.nih.gov/articles/PMC8320898/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The authors tested adaptation to training. We ask a separate prediction question on their data. Both limbs were trained under different assignments. No untreated group is available. The original paper reports no material change in walking function. The accuracy of a follow-up prediction cannot establish a treatment effect.

[Commit 52eb64a](https://github.com/yj-yu/human-worldmodel/blob/52eb64ae57bd27dc369c494423adedd77bf9694a/tools/evidence/ACHILLES_PROTOCOL.md) recorded the rule, comparisons and release thresholds before evaluating individual follow-up curves. We knew the published findings and had inspected the workbook layout and baseline statistics. This process has no external registration or untouched replication sample.

## What each curve represents

The researchers averaged eight successive stance phases. Participants wore their own athletic shoes and kept the same shoes and preferred speed at both visits. Mean speed was 1.1 ± 0.2 m/s. The viewer rounds 3.96 km/h to 4.0. A right-side rendering illustrates the mean across the two legs of each person. The reference anatomy and the gait poses were obtained separately.

| Channel | Source and transformations | Interpretation |
| --- | --- | --- |
| EMG, % MVC | S1 RMS EMG. Medial gastrocnemius signal, 34 ms RMS window normalized to peak RMS in isometric maximal voluntary contractions. | Electrical activity. Only the medial head changes colour with this signal. |
| Force, N | S1 AT Force. Plantarflexor moment from inverse dynamics divided by the instantaneous Achilles moment arm. Retain the original sign. | Model-derived estimate. Negative values near initial contact describe the signed estimate. They cannot establish compressive tendon loads. |
| Length change, mm | S1 Tendon Displacement. Subtract the first sample within each limb to set zero at contact. Ultrasound and motion tracking locate endpoints. | Difference from initial contact. Add the 191.3 mm pre-training mean heel-strike length in Table 1 to visualize a span. The separate resting mean was 206.1 mm. |

The extraction checks the workbook digest, five sheet titles, pre/post headers, ID and SRT/LRT assignment for every column. There are 14 people, two visits, two assignments and 100 points per stance. Rows 4–103 correspond to 0–100%, including the endpoints. Average the two limb curves at each time point, then compute the mean, 25th and 75th percentiles across people. The ribbon is the pointwise middle 50%. It has no confidence or prediction coverage guarantee. All three visible reference curves use **baseline only**. We linearly interpolate between adjacent samples. Playback stops at toe-off.

| Peak of group mean | % of stance | Value |
| --- | ---: | ---: |
| Medial gastrocnemius EMG | 62.63 | 57.01 % MVC |
| Achilles force estimate | 76.77 | 1,931.57 N |
| Tendon length change | 80.81 | +9.33 mm |

Peak order here describes sampled group means. Participant-level delays and causality cannot be inferred. The shortest group displacement is −16.09 mm at 14.14%. Averaging and finding a maximum are different operations. The visible group peak is lower than the 1,954.07 N mean of maxima of participants' bilateral curves.

## Test by held-out person

All 14 paired records were complete. In each fold exclude **both legs and both visits** for one person. Let `b(t)` be the baseline mean among the other 13 people, `m` their mean individual baseline peak and `x` the held-out person's baseline peak. The candidate predicts `b(t) × (1 + x/m)/2`. It shares timing with the template. The regression comparator uses a standardized baseline peak with ridge penalty 3 and an unpenalized intercept separately at each sample. See the [plan](ACHILLES_PROTOCOL.md) for the precise estimands.

| Follow-up estimator | Mean curve MAE, N | Peak MAE, N | Peak time MAE, stance percentage points | People with lower curve error than baseline |
| --- | ---: | ---: | ---: | ---: |
| Baseline mean | 236.51 | 571.93 | 1.88 | — |
| Half adjustment, primary | 186.23 | 369.03 | 1.88 | 13/14 |
| Full adjustment | 190.48 | 304.39 | 1.88 | 12/14 |
| Previous individual curve | 172.49 | 310.18 | 0.94 | 12/14 |
| Follow-up mean | 239.56 | 566.30 | 2.09 | 8/14 |
| Ridge | 198.71 | 358.03 | 2.02 | 11/14 |

The mean paired difference for the primary rule is **−50.29 N** (−21.26%). The 2.5th and 97.5th percentiles for the mean of 10,000 paired resamples of 14 people are **−75.07 and −22.76 N**. These resamples retain each cross-validated error and the overlapping training sets. They understate sources of uncertainty such as re-fitting and selecting another population. There are 14 independent participants at most, far fewer than the count of stance samples. The prespecified improvement, upper percentile and peak thresholds were met. The deployment template and peak denominator use all 14 baselines. Supplying a prior result in the observed integer range 1,235–2,767 N reveals a separate estimate. No input is preset as an individual's result, and no slider changes EMG, geometry, physiology or the simulation clock.

## Data quality and sensitivity

The means of S1 limb-specific force maxima are 1,958.06 N before training and 2,131.09 N after training. Table 1 lists 1,965.7 and 2,012.7 N. We have not reconciled that discrepancy. A sample-wise average can attenuate maxima, but that alone cannot explain a higher workbook mean at follow-up. We use the workbook as supplied and keep the article's values separate.

A post hoc audit of all 56 force curves identified two exactly matching pairs within participants. One pair crosses visits and the other repeats within baseline. A correlation threshold above 0.99999 identified three pairs in total. None crossed participant IDs. The causes of the repeats are unknown. The following sensitivity checks remove affected participants from training and testing, then rerun every fold.

| Omission | People | Baseline → primary MAE, N | Reduction | Mean paired difference, N (bootstrap limits) |
| --- | ---: | ---: | ---: | ---: |
| Exact repeats | 12 | 246.19 → 195.02 | 20.78% | −51.17 (−80.34, −18.56) |
| Correlation > 0.99999 | 11 | 239.28 → 182.97 | 23.53% | −56.31 (−86.74, −20.84) |

These checks do not rule out systematic errors. A next study should verify the workbook against unaveraged trials, separate test–retest variation from adaptation, then evaluate locked rules on a different lab, including the full previous curve as a comparator. Claims about speed dependence require measurements at multiple speeds in the same people.

## Rendering and geometry checks

The [right-leg study](../../src/human_worldmodel/studio3d/assets/hwm_achilles_mesh.js) uses 67 records from [BodyParts3D 4.0](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/), The Database Center for Life Science, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It copies 633,705 bytes of native records into the compressed first body pack for offline exploration. The native surfaces have 115,722 vertices and 230,784 triangles. Longest-edge subdivision with shared midpoints limits edges on the four registered surfaces to 5 mm before posing. The resulting meshes have 142,966 vertices and 285,272 triangles. Fibre patterns, colours and specular response are procedural. The geometry represents an atlas with independent movements applied.

- Map stance fraction to the stance portion of the right gait cycle of the nearest supported walking group. Preserve cadence and phase when returning to a walking scenario. In other conditions replay the 4.158 km/h pose group without adding events. The reference signals stay fixed across speeds.
- Use the atlas heel and proximal junction at FJ1405 vertices 44 and 1622. Each is within 0.8 mm of its neighbouring structure in the rest atlas. Their separation is 191.345 mm. The landmarks were selected for this atlas.
- Apply a shared smooth blend of posed foot, shank and thigh to FJ1405, both heads FJ1394 and FJ1397, and soleus FJ1437. Taper a correction along the current landmark axis to enforce the target span. Transform normals via the cofactor of the full derivative. The remaining records follow the gait rig.
- At 401 stance fractions per walking group across five groups, all 69,682 affected triangles had positive dot products between rest and posed area vectors. The determinant exceeded 0.33 at the sampled vertices and the largest span error was below 0.00003 mm. This tests numerical registration. It provides no accuracy bound on living tissue, collisions, strain distributions, loading or fascicle orientation.

## Reproduce

Use the project's Python environment with NumPy and Node. The workbook stays in a temporary directory. The shipped asset holds aggregated baseline summaries only.

```sh
work=$(mktemp -d)
curl -fsSL https://pmc-oa-opendata.s3.amazonaws.com/PMC8320898.1/pone.0255221.s001.xlsx -o "$work/S1.xlsx"
python tools/evidence/achilles.py "$work/S1.xlsx" --check --report "$work/results.json"
HWM_DENSE_STANCE=1 node tests/world_achilles.cjs
python -m pytest -q tests/test_world_dynamics.py tests/test_pages_demo.py -k achilles
```

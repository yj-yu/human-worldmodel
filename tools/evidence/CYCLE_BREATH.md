# Can a light cycling test calibrate breathing at higher power?

## What replicated

**The primary ventilation advantage did not replicate.** Learning a
correction from a light effort reduced ventilation error among held-out
Brno participants, but its advantage over the shared model was uncertain
in Knoxville and Toronto. The existing simulator with an additive
adjustment from that same light stage gave smaller errors at both sites.

**Breathing frequency behaved differently.** The Brno fit with a
same-person correction reduced frequency errors compared with the
shared fit and holding the earlier value in both external samples.
This was a secondary endpoint. We found no clear advantage in frequency
over the existing simulator adjusted with the same reading. The gain
against a shared fit cannot be attributed to the fitted shrinkage
alone. An unshrunk correction was competitive.

### Analysis history

1. [Plan](https://github.com/yj-yu/human-worldmodel/blob/681fd4e059c1a5dd3a69e0510fbad3e0bcd73d5b/tools/evidence/CYCLE_BREATH_PLAN.md)
   and [frozen code and model](https://github.com/yj-yu/human-worldmodel/tree/e8b061fbc6d6adf31b19861de060d285bd1f5e18/tools/evidence)
   preceded new external comparisons. This is a retrospective study
   with a repository record of analysis order. Earlier work in this
   project used both external cohorts.
2. [First external results](https://github.com/yj-yu/human-worldmodel/blob/51c4ee1bf06b09c25e7605fb6bc1b06f633c6729/tools/evidence/cycle_breath_transfer.json)
   and [boundary audit](CYCLE_BREATH_CLOCK.md). Independent checking
   exposed a floating point discrepancy exactly on the excluded edge
   of two windows. We retained the original analysis at that commit.
3. [Clock-corrected fit](https://github.com/yj-yu/human-worldmodel/tree/fbb3d60ef497274ab4d6c50e74542f32f761b924/tools/evidence)
   preceded the repeated external evaluation. All times now use integer
   centiseconds. This rerun is a correction using the same participants,
   with no retuning or additional replication. No decision versus the
   shared fit and hold changed. All results below use this correction.
4. [Coefficients](cycle_breath_fit.json) ·
   [Held-out scores](cycle_breath_internal.json) ·
   [External scores](cycle_breath_transfer.json) ·
   [Independent recalculation](cycle_breath_verify.py).

## Participants and alignment

| Study | Included | Anchor | Higher power | Higher stages |
| --- | ---: | ---: | --- | ---: |
| Brno, development | 44/54 unique tests | 75 W | 100, 130, 160, 190 W | 166 |
| Knoxville, transfer | 13/15 riders | 50 W | 100, 150, 200 W | 37 |
| Toronto, replication | 20/20 riders | 50 W | 100 W | 20 |

**Brno.** The source includes 60 people. Six lack an exercise test.
Each of two people has one test repeated across several monitoring
files. We kept only the first file per person. Exclude eight different
warm-up profiles and two interrupted progressions. We selected the
common stepped workload protocol. The source allows treadmill and
cycle ergometer tests. These files have power but no direct indicator
of modality. We cannot verify that every participant used a bicycle.

Forty-one included records had a brief transient work rate before
the first stable 100 W stage. We started the test at the first 100 W
observation within 20 seconds after warming up. Of 173 candidate higher
stages, seven ended too early. Use the final 45 seconds of each eligible
stage, requiring at least eight breaths and gaps of at most 10 seconds.
Requiring 30 seconds and at least five breaths gave similar conclusions.
The mean absolute ventilation errors in the shorter windows were 7.113
for the shared fit and 5.424 for the personal fit in L/min.

**Knoxville.** One rider lacked 50 W. Among the 14 remaining riders
five higher stages were missing, leaving one rider with no target.
All instruments were evaluated on the same people and loads. We used
Douglas bag volume per minute at body temperature and pressure,
saturated (BTPS), bag oxygen uptake, and K5 breath-by-breath
frequency and tidal volume for the main comparison. The two K5-only
analyses are sensitivity checks. Collection windows occurred separately
at each workload, after a stabilization period. The workbook mean for
bag ventilation at 50 W across all 14 records is 31.047 L/min, whereas
Table 2 reports 31.1. We retained the workbook. The means at 100–200 W
round to the published values. Matching participants changes the means.

**Toronto.** We used upright cycling. Recover the levels at 50 and 100 W
by adding each change to the seated baseline, following section 2.11.
The four respiratory baselines round to the paper's Table 2. We did not
use the inconsistent heart rate block. Intervening position changes
and the common seated baseline can influence these results.

## Inputs and estimators

For each stage, the three learned outputs are minute ventilation (V̇E,
L/min), frequency (breaths/min) and oxygen uptake (V̇O₂, L/min). Set
`x = (W − 100)/100`, `z = (kg − 70)/20` and `a = (age − 35)/20`.
Use the features `[1, x, x², z, a, xz, xa]`. Fit each outcome by ridge
regression, with penalty 0.01 on non-intercept coefficients, weighting
people equally and stages within each person equally.

`Personal = shared prediction + α × (earlier measurement − shared prediction at earlier load)`

Estimate α from out-of-person residuals on the training set only.
Regress the mean higher-stage residual on the anchor residual through
zero, constraining the slope to [0,1]. The final coefficients of this
correction are 0.941 for ventilation, 0.976 for frequency and 0.707
for oxygen. For Brno testing, remove the person before this entire fit,
including the inner leave-one-person-out estimation of α.

* **Full** uses α = 1. **Hold** repeats the anchor outcome unchanged.
* **World** uses the production simulator at a given power, age and
  mass for an isolated six-minute effort (five in Toronto), with other
  parameters at defaults. **World + reading** adds the entire difference
  between the measured and simulated lighter stage. Both use the
  [same simulator version](https://github.com/yj-yu/human-worldmodel/blob/bdaddd89f4acc21746f460fad9c9392ecf2435ab/src/human_worldmodel/studio3d/assets/hwm_dynamics.js).
* **Other** substitutes every other eligible participant's residual at
  their own anchor. Compute the errors first, then average donors. It
  checks whether the correction relies on matching a person. The
  inference is conditional on this donor set.

Tidal volume is V̇E divided by frequency for every arm. The ratio of
stage means need not equal the mean measured tidal volume. The mean
absolute discrepancy in liters was 0.005 in Brno, 0.001 and 0.003 in
the Knoxville K5 modes, and 0.035 in Toronto. The mixed-system analysis
uses measurements from different collections. No fitted outcome was
nonpositive and no ratio was dropped.

## Mean absolute error

Average errors across higher loads within a person, then across people.
Each row has its own units. Values do not compare across rows.

| Study and endpoint | Personal | Shared | Full | Hold | World | World + reading | Other |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Brno V̇E | 5.111 | 6.909 | 5.036 | 19.937 | 7.297 | 4.747 | 7.820 |
| Knoxville V̇E | 8.060 | 7.445 | 8.171 | 28.289 | 6.911 | 4.838 | 9.021 |
| Toronto V̇E | 4.934 | 5.290 | 5.006 | 14.960 | 7.344 | 3.937 | 6.833 |
| Brno frequency | 3.686 | 5.989 | 3.630 | 5.811 | 6.117 | 4.405 | 7.525 |
| Knoxville frequency | 3.757 | 5.414 | 3.757 | 7.260 | 4.323 | 4.289 | 5.534 |
| Toronto frequency | 2.770 | 5.975 | 2.732 | 5.675 | 6.450 | 2.821 | 7.378 |
| Knoxville V̇O₂ | 0.154 | 0.122 | 0.226 | 1.036 | 0.097 | 0.073 | 0.182 |
| Toronto V̇O₂ | 0.092 | 0.100 | 0.126 | 0.462 | 0.111 | 0.116 | 0.136 |
| Knoxville tidal volume | 0.263 | 0.293 | 0.268 | 0.649 | 0.230 | 0.299 | 0.272 |
| Toronto tidal volume | 0.133 | 0.223 | 0.138 | 0.299 | 0.205 | 0.110 | 0.312 |

### Paired changes in error

The following differences subtract the comparator's MAE from personal
MAE before rounding. Negative differences favor the personal fit.
Percentile intervals use 10,000 participant bootstrap draws with
seed 74319. Fits, instruments, stage selection and donor pool remain
fixed. Internal training samples overlap. These intervals do not
account for multiple comparisons.

| Endpoint and comparator | Knoxville Δ [95% interval] | Lower error | Toronto Δ [95% interval] | Lower error |
| --- | ---: | ---: | ---: | ---: |
| V̇E vs shared, primary | +0.615 [−2.013, +3.107] | 6/13 | −0.356 [−1.967, +1.195] | 10/20 |
| V̇E vs hold | −20.229 [−22.629, −17.483] | 13/13 | −10.026 [−10.764, −9.063] | 20/20 |
| V̇E vs world + reading | +3.222 [+0.970, +5.513] | 5/13 | +0.998 [+0.017, +1.924] | 6/20 |
| Frequency vs shared | −1.657 [−2.904, −0.500] | 11/13 | −3.205 [−5.817, −0.997] | 15/20 |
| Frequency vs hold | −3.503 [−4.642, −2.263] | 11/13 | −2.905 [−3.781, −1.911] | 17/20 |
| Frequency vs world + reading | −0.532 [−2.216, +1.374] | 8/13 | −0.051 [−0.498, +0.412] | 11/20 |
| Frequency vs other | −1.777 [−2.933, −0.731] | 11/13 | −4.608 [−6.303, −3.180] | 20/20 |

The prespecified rule required upper limits below zero against both
shared and hold at both external sites. Only breathing frequency met
that rule. Other-person controls suggest a role for matching the
person. The study cannot disentangle stable measurement effects,
timing, posture, temporary state or physiology.

At the common 100 W load in Knoxville the personal, shared and
anchored world errors were 5.132, 4.166 and 2.489 L/min. Frequency
errors were 2.164, 3.665 and 2.668 breaths/min. All Toronto targets
were 100 W. Using both anchor and target from K5 breath-by-breath
changed the Knoxville ventilation difference versus shared to
−0.086 [−2.291, +2.129]. The mixing chamber gave +0.359
[−1.976, +2.392] and a frequency difference of −1.202
[−2.324, −0.119]. These checks reuse the same riders.

## How large was the clock correction?

| Personal minus shared | First run | Integer clock |
| --- | ---: | ---: |
| Knoxville V̇E | +0.6168 | +0.6152 |
| Toronto V̇E | −0.3540 | −0.3557 |
| Knoxville frequency | −1.6568 | −1.6568 |
| Toronto frequency | −3.2044 | −3.2049 |

Among the external instrument panels, the largest change of any
overall method MAE was under 0.0031 L/min for V̇E and under 0.0004
breaths/min for frequency. The updated code reports a tie for
differences within 10⁻¹⁰ in the outcome units when counting people.
An internal ventilation comparison now has 30 improvements, one tie
and 13 increases versus shared. Only the counts use this tolerance.

## Reproduction

Keep all data in a private directory outside the repository. Use
Python 3.12, NumPy, pandas, openpyxl and Node. Review the source terms
before downloading. Set `WORK` to that directory. Remove `--download`
after obtaining the Brno files. Both scripts verify pinned digests.

```sh
curl -fL 'https://pmc-oa-opendata.s3.amazonaws.com/PMC6913985.1/pone.0226290.s001.xlsx' -o "$WORK/cosmed.xlsx"
curl -fL 'https://pmc-oa-opendata.s3.amazonaws.com/PMC11868019.1/EPH-110-391-s001.xlsx' -o "$WORK/toronto.xlsx"
python tools/evidence/cycle_breath_fit.py "$WORK/brno" --download --check
python tools/evidence/cycle_breath_transfer.py "$WORK/cosmed.xlsx" "$WORK/toronto.xlsx" --check
python tools/evidence/cycle_breath_verify.py "$WORK/brno" "$WORK/cosmed.xlsx" "$WORK/toronto.xlsx"
python -m pytest -q tests/test_cycle_breath.py
```

The independent check uses pandas time deltas on a millisecond grid,
least squares with appended ridge rows, residual calibration by regression,
and a separate implementation of errors, donor averaging, load matching,
participant resampling and ratio checks. Both implementations evaluate
the same production simulator. No individual readings are published.

## Sources and limits

All sources below use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

* Lucie Šaclová, Andrea Nemcova, Tobias Goldschmidt, Martin Kralik,
  Daniela Chlibkova, Lukas Smital, Radovan Smisek and Jaromir Hubalek.
  [BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet.
  We selected exercise stages, summarized breaths and fitted regressions.
* Scott E. Crouter, Samuel R. LaMunion, Paul R. Hibbing, Andrew S. Kaplan
  and David R. Bassett Jr. [Accuracy of the Cosmed K5 portable calorimeter](https://doi.org/10.1371/journal.pone.0226290),
  PLOS ONE (2019), S1. We matched loads by participant and summarized
  forecast errors for three instrument combinations.
* Robert F. Bentley et al. [The effect of body position on cardiovascular,
  skeletal muscle and ventilatory responses to submaximal cycling](https://doi.org/10.1113/EP092256),
  Experimental Physiology (2025), Supporting Information. We reconstructed
  upright levels and summarized errors.

The training and test protocols differ in duration, stage history,
population and instrumentation. The 50 W anchors and 200 W targets are
outside the Brno fitting range. Predictions describe stage endpoints.
They do not establish second-to-second response kinetics, safety of a
workload, meal effects or personal diagnostic accuracy.

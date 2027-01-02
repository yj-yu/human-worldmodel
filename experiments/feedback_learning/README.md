# Learning to forecast the next ICU examination

The question is whether editing prediction rules from aggregate feedback helps after fitting ordinary predictors, and whether a case selected from a stronger forecast communicates its uncertainty. This is a retrospective experiment about recorded tests. It has no clinical use, treatment recommendation or individual deployment component.

## Study boundary

The [study](plans/study.md) was committed at [7cd4ed01](https://github.com/yj-yu/human-worldmodel/tree/7cd4ed01/experiments/feedback_learning) before getting any archives. The [model plan](plans/models.md) and implementation of all learned predictors were committed at [18fab036](https://github.com/yj-yu/human-worldmodel/tree/18fab036/experiments/feedback_learning) before reading feedback measurements. Read the [five proposed edits](plans/edits.md), including the rejection, and the [scoring details](plans/evaluation.md). The [development report](report/development.json) contains only aggregate results.

A fits all point predictors and transformations. In B, disjoint halves provide feedback and calibration. The feedback loss directly informed edits and weights. Any performance claim must use C. The prescribed comparison is hybrid minus carry forward. Only if its two-sided 95% interval lies below zero can we test hybrid minus the learned mixture in the same manner. The matched mixture adds two extra forecasts without the edited rule. It is a check on extra flexibility.

## Reproduction

A complete checkout includes both experiment folders. The CPU reference uses CPython 3.12.14, Linux x86-64, the shared pinned requirements and Node.js 24.22.3. From the repository root, use a new environment outside the checkout.

```sh
study="$(mktemp -d)"
pkg=experiments/feedback_learning
other=experiments/scenario_selection
python3.12 -m venv "$study/env"
. "$study/env/bin/activate"
python -m pip install -r "$other/requirements.txt"
python "$pkg/replay.py" test
(cd "$pkg" && sha256sum -c plans/record.sha256)
node "$other/encode_notes.mjs" --changes verify
```

The checks on published tables verify their arithmetic and consistency with the prediction lock. The synthetic checks exercise first-day censoring, missing labels, gradient calculations, simplex weights, the edit criteria, paired resampling, interval ranks, ties, nearest neighbors and the barrier between prediction and scoring. No data, model download or network access is needed to run the tests in the prepared environment.

### Development and calibration

These commands download the first two public archives and compare aggregate results with the frozen reports. The third archive is not needed here.

```sh
data="$study/data"
python "$pkg/replay.py" fetch --data "$data" --split a b
python "$pkg/diagnostics.py" --data "$data"
python "$pkg/replay.py" calibration --data "$data"
```

The calibration command also reconstructs the [development report](report/development.json). Use `development` in place of `calibration` for a run that never opens measurements from the calibration subset. The [diagnostics](report/diagnostics.json) reconstruct the pooled errors in the edit log. Cells require at least 50 eligible stays. The [calibration report](report/calibration.json) records the ranks, interval radii and numerical digests for new predictions. No trained weights derived from individual records need to be shared.

### Fixed descriptions

The [renderer](changes.mjs) enumerates all 256 possible profiles in both languages in one fixed order and eight balanced sentence orders. Templates deliberately encode only a strict rise versus an equal or lower measured value. Each profile decodes to the original bits in every form. No participant data go to a language model. The encoder, token sequence digest and vector order are checked. The reference uses the same [quantized E5 encoder](../scenario_selection/README.md) as the stroke experiment.

```sh
notes="$study/changes"
python "$other/prepare_wording.py" "$notes" --download --only-e5
node "$other/encode_notes.mjs" --changes notes "$notes"
node "$other/encode_notes.mjs" --changes e5 "$notes"
```

For reuse of an existing checked E5 pack, provide the same folder, omit the download flag and supply `--only-e5`. Keep the generated text and vector files outside the checkout. The encoder runs offline after preparation. Exact array digests can be sensitive to hardware and runtime versions. A mismatch should be investigated before interpreting results.

### Final boundary

The scoring program first rebuilds all forecasts and checks the public lock before reading any second-day C values. It does not load any challenge outcomes. Prediction, scoring and report generation are separate commands. The prediction lock must be present in the checkout for scoring.

```sh
python "$pkg/replay.py" fetch --data "$data" --split c
python "$pkg/replay.py" forecast --data "$data" --notes "$notes"
python "$pkg/replay.py" score --data "$data" --notes "$notes"
```

To save fresh aggregate outputs, add `--write "$study/results"` to a stage. The directory must be outside the repository. Each output must have a new name. The score stage always compares the prediction lock before opening outcomes, even in write mode. Replay recomputes the fit on each call, so a score-only run still checks all previous stages. The raw archives contain both days. [records.py](records.py) streams each file and checks the timestamp before decoding a value. The boundary is an auditable workflow on public data.

Only the analysis code, pooled reports and fingerprints are part of this repository. See [evaluation details](plans/evaluation.md) for the mask, paired uncertainty estimates and exploratory display comparisons. Do not use the generated panels as physiological states or treatment simulations.

## What happened in C

We published the [prediction fingerprints](https://github.com/yj-yu/human-worldmodel/tree/af8aa385/experiments/feedback_learning/report) before decoding the second-day results in C. The score command verified the fingerprints. Of 4,000 stays, 3,865 contributed to at least one comparison. Counts varied from 3,573 for glucose to 3,815 for BUN. The [point report](report/points.json) gives errors, marginal intervals and subgroup results. Lower loss means smaller mean absolute errors after dividing by fixed training scales and averaging over tests.

| Predictor | Feedback B | Held-out C |
| --- | ---: | ---: |
| Last observation | 0.9879 | 1.0108 |
| Edited rule | 0.8754 | 0.8960 |
| Learned mixture | 0.8011 | 0.8308 |
| Matched control | 0.8007 | 0.8303 |
| Hybrid | 0.8004 | 0.8307 |

The hybrid reduced scaled loss by 17.8% relative to the last observation. The paired difference was -0.1800 with a 95% interval from -0.1886 to -0.1714. Of the 3,865 stays, 2,920 had a lower average scaled error across their available tests and 945 a higher one. The prespecified second contrast against the learned mixture was -0.000065 with an interval from -0.000537 to 0.000397. These results leave the added value of the rule unresolved. Four edits were retained on feedback data. In C, the fourth lowered loss from 0.89847 to 0.89601. The rejected fifth would have lowered it slightly further to 0.89513. Its feedback gain of about 0.00032 missed the fixed 0.0025 threshold. The final rule had almost no direct weight in the hybrid, though a predictor trained on its residuals contributed to three tests.

The [display report](report/displays.json) uses the same 3,457 complete stays for all comparisons. For the hybrid, choosing a Hamming medoid reduced the expected proportion of wrong directions in one displayed case from 38.85% to 31.12%. It also increased the Brier score of the displayed rise probabilities from 0.1996 to 0.3089. The two losses ask different questions. The frequency of a rise across repeated displays is a probability prediction. A single displayed rise is a binary prediction. English and Korean medoids, in both ordering conditions, gave the same direction of change. This is an exploratory measurement of the algorithm. We did not measure what readers infer.

For the hybrid, intervals calibrated for 90% marginal coverage covered between 88.9% and 91.6% per test. Among complete panels only 1,751 of 3,457 had all eight measurements covered simultaneously. The calibration procedure does not promise 90% joint coverage. Testing patterns, selection of complete panels and care may influence all these estimates.

## Testing transfer to the eICU demo

Read the [separate plan](plans/transfer.md), [unit map](plans/units.md) and [prediction checkpoint](plans/external.md). This check uses another public release. The forecast stage uses day-one measurements and audit metadata only from that release. Neither endpoint selection nor duration of stay is a feature. Models are fit on the 2012 source only. One keeps the original training and masks unavailable streams at prediction. The other uses only the same eight tests, age and recorded sex throughout. This comparison addresses a change in available information along with the change in source. The seven-test panel was specified before downloading eICU. The named bicarbonate assay enters an eight-test sensitivity.

```sh
demo="$study/eicu"
python "$pkg/transport.py" fetch --eicu "$demo"
python "$pkg/transport.py" forecast --data "$data" --eicu "$demo"
python "$pkg/transport.py" score --data "$data" --eicu "$demo"
```

The eICU transfer outputs contain information from [eICU Collaborative Research Database Demo 2.0.1](https://physionet.org/content/eicu-crd-demo/2.0.1/) by Alistair Johnson, Tom Pollard, Omar Badawi and Jesse Raffa (2021), made available by PhysioNet under the [Open Database License v1.0](https://opendatacommons.org/licenses/odbl/1-0/). The license of the software does not apply to this database. See Pollard et al., [The eICU Collaborative Research Database, a freely available multi-center database for critical care research](https://www.nature.com/articles/sdata2018178), Scientific Data 5, 180178 (2018). No row-level derivatives are distributed.

## Attribution

We use [PhysioNet/Computing in Cardiology Challenge 2012 v1.0.0](https://physionet.org/content/challenge-2012/1.0.0/) by Ikaro Silva, George Moody, Roger Mark and Leo Anthony Celi, made available by PhysioNet under the [Open Data Commons Attribution License 1.0](https://opendatacommons.org/licenses/by/1-0/). This new task does not use original challenge outcomes. See the [challenge paper](https://www.cinc.org/archives/2012/pdf/0245.pdf) by Silva, Moody, Scott, Celi and Mark, Computing in Cardiology 39, 245 to 248 (2012), and [Pollard et al., PhysioNet as a Global Platform for Biomedical Research](https://doi.org/10.1038/s44360-026-00096-z), Nature Health 1, 792 to 795 (2026).

The MIT license here covers the new experiment software only. It does not cover medical data, pretrained weights, other software or the manuscript. The study never redistributes the individual records, fitted models or per-stay outputs.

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

### Transfer results

The [forecast lock](https://github.com/yj-yu/human-worldmodel/tree/8861919b/experiments/feedback_learning/report) preceded both external scoring runs. The [transfer report](report/transfer.json) lists counts, units, signed and absolute errors, coverage, widths and paired intervals. Of 2,520 unit stays, 2,119 were first visits, 2,111 also met the adult criterion and 793 also lasted at least 48 hours. Choosing one per patient left 729 people. Among them 637 had a repeat of at least one of the eight assays. The seven-test comparison uses between 546 and 607 people per test. No eICU measurements are used to fit predictors or choose interval widths.

| Population | Assays | Last | Masked | Refit |
| --- | ---: | ---: | ---: | ---: |
| Adult C | 7 | 1.0146 | 0.8866 | 0.8505 |
| eICU | 7 | 1.1094 | 1.0000 | 0.9836 |
| Adult C | 8 | 1.0098 | 0.8898 | 0.8535 |
| eICU | 8 | 1.1030 | 1.0025 | 0.9854 |

On seven tests the original hybrid given just the shared inputs (Masked) reduced scaled loss by 9.9% relative to carrying measurements forward in eICU. The difference was -0.1094 with a paired 95% interval from -0.1344 to -0.0847. Restricting inputs throughout training on source data (Refit) reduced loss by 11.3% relative to carry forward, a change of -0.0165 against Masked, with interval from -0.0228 to -0.0100. In masked transfer glucose MAE fell from 36.23 to 28.99 mg/dL while mean signed error changed from +4.43 to -13.03 mg/dL. An improvement in absolute error need not improve the mean bias. These exploratory intervals condition on the two sources and do not account for variation across hospitals.

The [seven-test display results](report/pairs_transfer.json) use 3,457 complete stays in adult C and 512 people in eICU. The number 3,457 also occurs in the internal eight-test study but the masks differ. With Masked in eICU, the Hamming medoid reduced single-case mismatch from 42.20% to 35.05% and raised the frequency Brier score from 0.2216 to 0.3478. Pairing reduced the Brier score of the on-screen fractions from 0.3218 with two independent draws to 0.2642. The change was -0.0576 with a paired interval from -0.0589 to -0.0564. These are algorithmic comparisons, without user data on how people read a display.

For Masked, seven simultaneous intervals using the source maximum score covered 89.38% of complete panels in adult C and 84.38% in eICU. For Refit, the corresponding rates were 89.24% and 83.40%. The source calibration guarantee need not carry over when the distribution changes. The repeated-test requirement itself changes the selected population.

## Two examples and simultaneous coverage

We wrote the [follow-up plan](plans/pairs.md) after studying C and before seeing eICU scores. The [screen calculations](paired_display.py) require no weights, models or clinical files. They take a matrix of binary features with one row per possible case, including repeats. An example using two features is shown below. Run it in this folder.

```python
import numpy as np
from paired_display import partner

bank = np.array([[0, 0], [1, 0], [1, 1], [0, 1]])
order = partner(bank)
i = np.random.default_rng(124).integers(len(bank))
print(bank[[i, order[i]]])
```

The first and second slots each have the full original distribution. For the score of the fraction shown on a screen, the variance is the one-case variance minus a quarter of the expected squared distance between displayed cases. With binary features the distance is the number of differing fields. A maximum-distance permutation is optimal since any matrix with equal row and column sums is a mixture of scaled permutations. At equal distance minimize identical-profile matches. This also minimizes the sum of the category Brier scores for all possible joint profiles. Any avoidable match (h, h) can be exchanged with a match (u, v) excluding h. Replacing them by (h, v) and (u, h) cannot reduce total distance by the triangle inequality. The [exhaustive check](test_paired_display.py) tries every permutation on 121 small banks.

With the [original banks in C](report/pairs.json), optimizing the two slots reduced the hybrid's expected mean Brier score from 0.2940 for two independent draws to 0.2424. The change was -0.0517 with a paired 95% interval from -0.0522 to -0.0511. Two draws without replacement gave 0.2933. Reporting the marginal frequencies directly gave 0.1996. The optimal pair reached the rounding bound for all eight tests on 3,309 of 3,457 complete stays. The variance with two slots equaled that of 4.41 independent examples for individual frequencies, but only 2.08 for exact patterns. This is a ratio of variances averaged across stays. The fractions are a specified reading of two examples. No study of people seeing them was conducted. The slots differ in 58.4% of fields compared with 37.8% under independent sampling.

A separate experiment fits [simultaneous intervals](panel_coverage.py) on 1,743 complete calibration stays. Calibrating the maximum absolute error across tests after division by the A scales gave 3,111 complete hits out of 3,457 in C (90.0%). The mean full width in A units increased from 3.48 for the original marginal intervals to 7.20. Calibrating separate 90% intervals on the same complete calibration stays gave 51.3% simultaneous coverage with width 3.51. Bonferroni calibration gave 92.7% with width 8.73. No change to the clinical simulator or original prediction is involved.

```sh
python "$pkg/followup.py" --data "$data"
python "$pkg/followup.py" --data "$data" --eicu "$demo"
python "$pkg/forecast_plots.py" --out "$study/figures"
```

The first command verifies internal prediction, reference and candidate fingerprints. The second checks the original transfer forecasts and uses the seven specified tests. The figure command uses only the published aggregates and the plotting helpers in the accompanying experiment directory. It writes vector PDFs and checks text boundaries and collisions.

Figure generation reads [point transfer](report/transfer.json), [the same seven-test panels for the joint comparison](report/pairs_transfer.json) and [display losses](report/displays.json). It writes `hwm-direction.pdf` for the single-case decomposition and `hwm-transport.pdf` for error reduction and simultaneous coverage. The latter uses separate masks for the two panels. The error bars resample patients. The joint coverage comparison uses only complete repeats.

## What is one more block of measurements worth?

The [history comparison](plans/personal.md) reuses the earlier data and is exploratory. It is a new seven-test experiment with a six-hour landmark. Within each assay, hold fixed the adults with a draw before hour six and a repeat on day two. The models see only information available before their respective checkpoints, with an additional test of revision times in eICU. Counts are 3,019 stays in C and 313 people in eICU with at least one eligible test. The denominators by assay range from 2,165 to 2,733 and from 191 to 265. The scales here use changes from the **six-hour** reading and differ from the previous experiments.

| Source | Training median | Age and sex | 6 h | 12 h | 18 h | 24 h | 24 h without demographics |
|---|---:|---:|---:|---:|---:|---:|---:|
| C | 1.2847 | 1.2598 | 0.7585 | 0.7057 | 0.6374 | 0.5888 | 0.5901 |
| eICU | 1.4690 | 1.4320 | 0.9222 | 0.8469 | 0.7733 | 0.7066 | 0.7056 |

The [forecasts](report/personal_forecast.json) include every time, random subset and noise trial as whole-array digests. In the [scores](report/personal.json), extending history reduced scaled error by 22.4% in C and 23.4% in eICU. Paired differences were -0.1698 [-0.1801, -0.1595] and -0.2155 [-0.2603, -0.1749]. Age and recorded sex added little after the history was known. Information includes the timing of care and a shorter gap to the day-two window. The contrasts cannot isolate biological change. On the 24-hour task with 250, 500, 1,000, 2,000 and 3,994 training stays, mean errors were 0.7771, 0.6839, 0.6336, 0.6059 and 0.5888 in C and 0.8952, 0.8055, 0.7467, 0.7208 and 0.7066 in eICU. The first four points average 12 nested samples. The last point uses all of A's adults once. These are empirical trends within these datasets.

**Does the update belong to this person?** Pair stays separately for each test within age band and sex, sorting by initial prediction. Limit initial distance to 0.25 scales. Add either the actual forecast change or the partner's change to each initial prediction. The [control](personal_swap.py) checks that the pre-truncation reduction in mean squared error equals the product of the paired differences in initial residual and update. None of the exchanged forecasts required truncation. These artificial exchanges retain the multiset of changes. They do not represent medical interventions.

| Matched records only | Per-test pairs | 6 h | Own change | Other person's change |
|---|---:|---:|---:|---:|
| C | 1,080 to 1,364 | 0.7396 | 0.5751 | 0.8682 |
| eICU | 75 to 127 | 0.8309 | 0.6257 | 0.9303 |

On 120 eICU glucose pairs the initial, own and exchanged MAE values were 34.87, 31.78 and 36.74 mg/dL. The paired contrast of own minus exchanged was -4.96 [-7.03, -3.03]. People can contribute to more than one assay. Uncertainty for this control is reported per assay using pairs. The test can detect the value of patient-specific context even when age and recorded sex match.

**Learning to discount a reading.** At each update, [the fitted rule](personal_fit.py) minimizes feedback absolute error over the fraction of the gap closed towards a new value. It retained 81% to 88% of each glucose innovation. Compared with using the latest value, scaled error over seven tests changed by -0.0056 [-0.0077, -0.0035] in C and +0.0011 [-0.0044, 0.0070] in eICU. The boosted models were better in both sets. The rule does not justify a general claim that a feedback edit will transfer.

**Learning uncertainty.** Fit the size of prediction errors on the feedback stays and calibrate on the disjoint half. At hour 24 the nominal 90% adaptive intervals had mean marginal coverage 89.5% and 87.2%, with scaled interval score 3.593 and 4.476 versus 4.155 and 5.202 for a constant radius per assay. In eICU adding artificial noise to later readings raised 24-hour error to 0.7245. Dropping half raised it to 0.7936. Predictive errors include model misspecification, changes in care and unobserved patient differences. They do not estimate the noise of a specific assay.

**Scope of the subgroup analyses.** For each group we require at least 50 repeats per test and require all seven to report an average. See `groups` in each cohort of the [report](report/personal.json). Labels beginning with `source_` reproduce eICU's recorded ethnicity field. Only one category had sufficient observations. We cannot compare ethnicities from these ICU data. No ethnic group, ancestry or genetic variable entered training.

From the repository root, after acquiring the 2012 and eICU demo files above, run

```sh
python "$pkg/personal.py" forecast --data "$data" --eicu "$demo"
python "$pkg/personal.py" score --data "$data" --eicu "$demo"
```

The second command rechecks the first. The original 24-hour analyses predate this follow-up. No result from the separate held hospital is used here. See [that study's reconstruction guide](plans/hospital-replay.md).

## Is retesting alone enough?

The [follow-up](plans/timing.md) holds the prediction time fixed at hour 24. It uses [the original six-hour histories and exact forecast checksums](report/timing_forecast.json), then adds information in blocks. Every version keeps the original six-hour inputs. Consequently Both and the original 24-hour model use different summaries. Timing adds only the final test counts, spans and recencies. Own and Others also reveal the patient's measured values for the target assay and for the six other assays, respectively.

| History | Early | Timing | Own | Others | Both |
|---|---:|---:|---:|---:|---:|
| C | 0.7585 | 0.7535 | 0.5918 | 0.7184 | 0.5892 |
| eICU | 0.9222 | 0.9150 | 0.7118 | 0.8552 | 0.7079 |

For the [fixed models and test sets](report/timing.json), Timing accounts for 3.0% and 3.3% of the respective gains from Early to Both. The remaining reductions after adding values were 0.1643 [0.1542, 0.1744] and 0.2071 [0.1659, 0.2514]. Averaging over both addition orders assigns 88.5% and 84.6% of these last gains to measurements of the target assay. Adding the six other assays last reduced error by a further 0.0026 [0.0008, 0.0044] and 0.0039 [-0.0024, 0.0101]. These are prediction comparisons. The content of a test is affected by care and sampling.

**Preserve the retesting schedule.** Each member keeps their Timing prediction. Exchange only the change from Timing to Both. Match on the age band, sex, initial forecast and additional target-assay count (0, 1, at least 2). The average losses for Timing, own and exchanged updates were 0.7170, 0.5608 and 0.8327 in C and 0.7960, 0.6031 and 0.8700 in eICU. All 14 per-assay contrasts favored the correct update. For eICU glucose, own minus exchanged gave -3.93 mg/dL [-5.79, -2.22] over 117 pairs. The same person can contribute to several tests. Conditioning on a coarse count of later readings does not hold every treatment or measurement decision fixed.

```sh
python "$pkg/timing.py" forecast --data "$data" --eicu "$demo"
python "$pkg/timing.py" score --data "$data" --eicu "$demo"
```

## How many examples carry the gain from new measurements?

The [history and display comparison](plans/budget.md) uses the same people, outcomes and reference measurements at both checkpoints. Sodium remains an input. The six displayed events are increases above the last reading before hour six. For each recipient the same 128 of 1,013 complete calibration stays supply signed error vectors at both times. Reproduction checks the original point and radius hashes, then the [bank and display fingerprints](report/budget_forecast.json) before scoring. The earlier results on these sources were known.

| Mean Brier score for six events | C (1,897 stays) | eICU (142 people) |
|---|---:|---:|
| Early frequencies | 0.1847 | 0.2080 |
| Late frequencies | 0.1463 | 0.1680 |
| Late E5 medoid law | 0.2225 | 0.2553 |
| Two coupled examples | 0.1834 | 0.2061 |
| Three coupled examples | 0.1631 | 0.1846 |
| Three independent examples | 0.1931 | 0.2166 |
| Eight independent examples | 0.1639 | 0.1862 |

The first three rows score frequencies across repeated displays. E5 averages over sentence orders before selection and over the two languages after scoring. The other rows score the fractions on an individual screen, averaging its score over all possible displays. The [report](report/budget.json) includes sign mismatch and separate language and assay results. No one was asked to interpret a screen.

**An algorithm on any binary array.** Each column of the index array is a permutation. Pick a row uniformly to keep the entire distribution at each position, even if two possible cases share a profile. The first assignment maximizes Hamming distance. Recursively join two smaller screens, permuting rows to minimize the sum of cross products between their count vectors. The mean score cannot exceed that of independent draws, since random assignment would attain the sum of the two independent variance contributions. Exact optimality for two positions need not extend to three or more. Run this example from the experiment directory.

```python
import numpy as np
from small_display import screens

bank = np.array([[0, 0], [1, 0], [1, 1], [0, 1]])
design = screens(bank, sizes=3)[3]
row = np.random.default_rng(124).integers(len(bank))
print(bank[design.indices[row]])
```

For m positions and one fraction p, every unbiased display pays at least r(1-r)/(m*m) in extra expected Brier score, with r the fractional part of mp. Three positions came within 0.00007 of this bound on average in both cohorts. Relative to the early probabilities, the three-position score changed by -0.0217 [-0.0254, -0.0179] in C and -0.0234 [-0.0381, -0.0087] in eICU. Bands adjust across all four curves and eight sizes within a source and scheme. Two coupled positions first beat the early probabilities on point estimates, three on upper bounds. Independent draws first cleared these criteria at four and five in C and four and six in eICU. The sensitivity that scales errors by predicted radii again needed three coupled positions on upper bounds. Results depend on the banks and observation process. If space permits, showing the probabilities directly avoids this sampling cost.

From the root use the [six-field encoder commands](plans/hospital-replay.md) once with the same E5 files. The 2019 study and its records are separate. No additional patient data are needed here.

```sh
python "$pkg/budget.py" forecast --data "$data" --eicu "$demo" --notes "$notes"
python "$pkg/budget.py" score --data "$data" --eicu "$demo" --notes "$notes"
```

### Can sorting do as well?

The [additional check](plans/sorted.md) compares three coupled cases with three equally spaced ranks from a random starting position. Try each of the 720 ways to prioritize the six fields, sort lexicographically and keep the best order for each bank. The search uses the bank alone. All three pairs have the same expected Hamming distance after averaging over phase. We evaluate this expectation by interpolating the distances at the two integer lags next to K/3. A synthetic test explicitly visits all phase cells.

| Variance added to full Brier | C | eICU |
|---|---:|---:|
| Three ranks in donor order | 0.04603 | 0.04784 |
| Three ranks in supplied field order | 0.03400 | 0.03640 |
| Three ranks by number of rises | 0.03701 | 0.03872 |
| Three ranks in best field order | 0.02491 | 0.02588 |
| Three coupled | 0.01674 | 0.01669 |
| Lower bound for three | 0.01668 | 0.01663 |
| Eight independent | 0.01753 | 0.01824 |

The coupled triples improved over the best lexicographic order in 1,670 of 1,897 banks in C and 122 of 142 in eICU, tying in all remaining banks. This is an empirical comparison with that particular family of orders. The advantage over eight independent draws was smaller on average and reversed in 901 and 55 banks. The [variance report](report/systematic.json) gives all five simultaneous comparisons and the radius-scaled sensitivity. Once the evaluation mask is fixed none of the comparisons needs the measured signs.

```sh
python "$pkg/systematic.py" --data "$data" --eicu "$demo" --notes "$notes"
```

### How many cases does this forecast need?

A triple has a lower mean variance than eight independent draws in each of the two primary cohorts. Yet it does worse in 901 of 1,897 individual banks in C and 55 of 142 in eICU. The [individual size calculation](plans/screen_size.md) keeps the same 128 candidates, with the same probability at every position. It finds a sufficient number of cases for each bank, before observing the answer. Conditional on that bank, the expected Brier score is no higher than for the frequency in eight independent draws, for any outcome vector. This does not guarantee a small error on one screen.

| Requirement for the original residuals | C | eICU |
|---|---:|---:|
| Mean size for the average of six losses | 3.54 | 3.47 |
| Initial certificates for the average | 1,895 / 1,897 | 142 / 142 |
| Mean size if every test must pass | 6.54 | 6.40 |
| Proven minimum attained for every test | 1,897 / 1,897 | 142 / 142 |
| Banks where three cannot meet every limit | 1,850 | 141 |
| Banks where eight are necessary | 646 | 42 |

Here is an exact lower bound for the requirement on every test. Drop signs that are constant in the bank. Let *r* be the smallest proportion in the minority across the remaining signs. The display must have at least **ceil(8 / (1 + 7r))** positions. If no sign varies, one position suffices. A rare sign present just once or twice in 128 can thus require all eight. A prediction with no candidates showing a sign can never reveal it.

To see this, take any nonconstant field with minority fraction *p*. At size *m* the minority count is integral with mean *mp*. Write *s* for the fractional part. The variance of its visible proportion is at least *s(1 - s) / m²*. If *mp* is below one, comparing this with *p(1 - p) / 8* gives *m ≥ 8 / (1 + 7p)*. If *mp* is at least one and *m* is at least three, then *m² p(1 - p) ≥ m - 1 ≥ 2*, enough since *s(1 - s) ≤ 1/4*. At size two with *mp* at least one we have *p = 1/2* and the bound vanishes. This proves the formula for passing the separate necessary conditions.

Correlations may prevent joint attainment. With equal mass on 000, 011, 101 and 110 each sign has frequency one half. Every pair agrees on at least one sign. Its mean excess squared error is at least 1/12, above 1/32 for eight independent cases. Taking three distinct profiles uniformly gives 1/36 on each field. The actual minimum is three although the formula gives two.

For each feasible size we first check the original recursive screens with exact integer arithmetic. For the separate limits a second step can change the final matching of half screens with an integer transportation program. If needed the algorithm can revert to eight independent positions. Neither step was needed on these data. For averaged losses we use only the recursive designs. The [full results](report/screen_size.json) include both residual schemes, size histograms and conditional percentile intervals. The [additional checks](plans/screen_triples.md) specify how to examine the few gaps and test generalization of the formula.

```sh
python "$pkg/screen_report.py" --data "$data" --eicu "$demo" --notes "$notes"
```

The `choose` and `draw` functions in [screen_size.py](screen_size.py) take a binary bank and a local random generator. They need no patient outcomes or remote services. This is a guarantee about frequency estimates under a prescribed loss. It does not extend to the accuracy of the bank, joint pattern counts, human decisions or hand-selected examples.

#### Resolving the three gaps for average loss

For two C banks with ordinary residuals and one with adjusted residuals, the first construction used four cases despite a lower bound of three. We examined only those gaps after the [first comparison](report/screen_size.json). Over profiles present in the bank, list every unordered triple with replacement. Seek probabilities on triples such that the expected multiplicity of each profile equals three times its frequency. The sum of the six expected squared counts is a linear objective. Centering and dividing by nine converts it to a sum of marginal variances.

[All three gaps closed](report/screen_triples.json). For each successful construction we recovered the weights as exact fractions, verified every profile frequency and checked the bound without floating point comparisons. The resulting minima for mean loss average 3.54 [3.51, 3.57] in C and 3.47 [3.37, 3.59] in eICU. Every bank in both cohorts and under both residual schemes now has a matching lower bound and construction for each criterion. The original procedure remains fixed for the separate hospital check.

```sh
python "$pkg/screen_triples.py" --data "$data" --eicu "$demo" --notes "$notes"
```

The `solve` function in [screen_exact.py](screen_exact.py) returns a rational law and a dual lower bound for at most 64 supported profiles. Its `draw` method uses an ordinary `random.Random` instance to randomize positions and draw a candidate uniformly within each selected profile. The simpler [recursive procedure](screen_size.py) reached every per-test minimum by itself. Render the size figure offline with `python "$pkg/screen_plots.py" --out "$study/figures"`.

## Body measurements and errors across survey groups

We audited the repository's [glucose challenge model](../../tools/evidence/LOAD_FORECAST.md). The 1,585 adult examinations in the 2015 to 2016 US National Health and Nutrition Examination Survey were a held period in the original analysis. We knew those results before this [domain audit](plans/survey.md). The endpoint is a second plasma glucose draw 105 to 135 minutes after the oral challenge. The survey weights and design units refer to this selected population, which requires complete measurements. See the [full output](report/survey.json) for age, sex, their intersections, BMI, fasting glucose and all six recorded race and Hispanic origin categories.

| Neural median prediction | MAE | Signed error | 80% coverage | Width |
|---|---:|---:|---:|---:|
| Fasting glucose | 24.32 | -2.25 | 83.3% | 84.52 |
| Add age and BMI | 23.66 | -1.26 | 82.9% | 83.82 |
| Also add HbA1c | 22.87 | -1.33 | 82.7% | 79.24 |

Errors and widths are in mg/dL. Adding HbA1c reduced absolute error by 0.79 [0.47, 1.12]. The paired change from fasting alone to all four inputs was -1.45 [-2.34, -0.57]. This comparison was not the original study's primary test, which missed its criterion. The point estimates of MAE decreased from fasting to four inputs in all six categories. The direction was uncertain in four. In 191 examinations in the non-Hispanic Asian category, the four-input network's mean signed error was -15.71 [-20.15, -11.26]. Conditional medians can have nonzero mean error even with correct calibration.

### What else could we measure?

The [follow-up](plans/size.md) uses a **different estimand**. On 2,501 complete examinations in 2007 to 2010, we fit weighted regressions for the conditional mean. The base includes fasting glucose, age, BMI and HbA1c and their squares. Three extra predictors yield eight models. Neither the survey categories nor inferred ancestry enter any regression. The fixed glucose load motivates a check of measured dimensions. Prior discussions include [Sicree et al.](https://pubmed.ncbi.nlm.nih.gov/18307457/), [Faerch et al.](https://pubmed.ncbi.nlm.nih.gov/24062321/) and [Palmu et al.](https://pubmed.ncbi.nlm.nih.gov/31622641/). Prediction changes do not establish why group means differ.

| Later cycle | Eligible | Non-Hispanic Asian n | Base bias in this category | Add sex | Add height | Add waist | Add all three | Full bias minus population bias |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 2011 to 2012 | 1,721 | 264 | -12.51 | -12.36 | -8.72 | -12.00 | -8.59 | -9.55 |
| 2013 to 2014 | 1,742 | 209 | -12.76 | -12.48 | -8.64 | -12.39 | -8.19 | -10.39 |
| 2015 to 2016 | 1,561 | 190 | -10.72 | -10.47 | -6.73 | -10.43 | -6.19 | -9.42 |

The three additions reduced the signed gap from the overall mean by 3.90 [3.09, 4.71], 4.28 [3.02, 5.53] and 3.73 [2.87, 4.58]. A substantial gap remains. Population MAE fell by just 0.14, 0.12 and 0.22 mg/dL. MAE in women rose by 0.15, 0.31 and 0.41. All six of these latter intervals included zero. Increasing the available training sample to all earlier periods did not consistently help every category. The [results](report/dimensions.json) include every model, both training histories, all eligible groups and the common sample sizes. The 2015 to 2016 finding motivated this comparison. The other two cycles also have earlier project uses. This is exploratory error analysis.

Point estimates use the original survey weights. The linearization includes all primary sampling units from the demographic frame, including those absent in a domain. Gap intervals account for the shared observations. Coverage intervals are untruncated linear approximations. We omit a domain with fewer than 50 examinations or Kish effective size below 30. The last combined category did not clear these thresholds in 2011 to 2012 or 2013 to 2014 for the size analysis. Demographic categories are the survey's own descriptions and depend on place and period. They do not measure genetic differences. Intervals have no multiplicity adjustment.

Use a full checkout with the original [preprocessing and frozen estimates](../../tools/evidence/load_forecast_data.py). Use a private directory outside the checkout. The first command requires five public XPORT files, the second 25 including those five. Omit `--download` to work offline once they have been acquired. All file digests and the previous aggregate neural forecasts are checked.

```sh
python "$pkg/survey.py" --data "$study/nhanes" --download
python "$pkg/dimensions.py" --data "$study/nhanes" --download
```

The source is the US CDC National Center for Health Statistics [NHANES public-use release](https://wwwn.cdc.gov/nchs/nhanes/). We never attempt to identify anyone. No NCHS endorsement is implied. These analyses do not validate a medication response, a meal simulation or an individual's future health.

### Render the figures from these tables

```sh
python "$pkg/personal_plots.py" --out "$study/figures"
```

This offline command does not open clinical files. It uses the same rendering settings and collision checks as the other figures. The history panels show the seven-test errors, the matched subsets and the separate six-event comparison. The reliability panels show nested training sets and artificial changes to later observations. The survey figure shows all six reported categories in the median model, with intervals that reflect the survey design.

## What glucose alone cannot tell us

A simulated drink provides a way to change a hidden process while keeping every glucose value fixed. In the [transit model](../../tools/evidence/TRANSIT.md), the incoming rate depends on the fraction of the drink that reaches the circulation. The concentration response depends on that rate divided by the effective distribution volume. Scale the fraction and volume together and the entire glucose series stays the same. The earlier project demonstration used a volume outside the fitting box. Here we use the original bounds on **both** quantities, after fitting to plasma glucose on eleven people at a time. See the [analysis plan](plans/flow.md), recorded at [329c03c9](https://github.com/yj-yu/human-worldmodel/tree/329c03c9/experiments/feedback_learning/plans/flow.md) after seeing the original study, and the [full aggregate report](report/flow.json).

We used [Edinburgh et al. (2018)](https://doi.org/10.1152/ajpendo.00163.2018) and their [Bath 608 archive](https://doi.org/10.15125/bath-00608), University of Bath (2019), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The three paired visits of each of 12 men involved breakfast and rest, fasting and exercise, or breakfast and exercise, followed by a 75 g drink. We selected the published glucose and tracer columns, converted units, matched visits and calculated aggregate losses. The tracer estimates use fitted series. Revealing one of these estimates and masking the others tests retrospective reconstruction. The selected estimate could depend on later samples.

At minute 120 the amount that had reached circulation differed by 11.47 to 18.90 g between the two endpoints (mean 15.26 g over 36 visits). These are feasible alternatives in the model. A separate update of all 12 pools checked the conservation of the test drink minute by minute. A change of scale alone also had a clear limit. In **all 36 visits**, every allowed scale missed at least one of the 12 inferred rates by more than 0.20 g/min. This threshold is a sensitivity choice. Neither the gap in grams nor the missing fit is an estimate of assay error.

The ordinary training mean by history beat the glucose-only, rate-first and joint models on both endpoints across the full series. Its mean absolute errors were 0.1396 g/min and 22.73 mg/dL. Even choosing a scale with hindsight gives a full-series rate error of 0.1620 g/min in the glucose-only family.

We then asked which early observation helps recover rates at 70 to 120 minutes. The candidate time and change of scale were chosen on an inner loop excluding the evaluation participant. A penalty of one standard error on the paired gains favored stable rules. All twelve training sets chose the full bounded correction at minute 60. A rule restricted to the time of peak simulated rate always chose to skip the observation.

| Information available per visit | Late rate MAE (g/min) |
|---|---:|
| Shared scale learned on training visits | 0.1321 |
| Training mean for this history | 0.1285 |
| One reading at the simulated peak in the first hour | 0.1348 |
| One reading at random in the first hour | 0.1177 |
| All six early readings, fit one scale | 0.1164 |
| One reading at the learned time | 0.0909 |
| Best possible scale given the late targets | 0.0874 |

The chosen update improved on the shared scale in 10 of 12 people. The mean difference was -0.0411 g/min, with a conditional 95% interval of [-0.0609, -0.0219] resampling people with all visits intact. The interval omits refitting uncertainty. Adding independent Gaussian error with SD 0.20 g/min to the selected reading increased mean loss to 0.1031 in an analytic stress test. These observations cannot establish an optimal sampling policy, a patient's distribution volume or a treatment effect.

Use a checkout that includes the original files under `tools/evidence` and the CPU environment above. Download the study from its publisher into a separate directory. Both SHA-256 digests must match before the workbook is opened. No raw values or per-person predictions are published. Only the spreadsheet reader needs two extra packages.

```sh
python -m pip install openpyxl==3.1.5 et-xmlfile==2.0.0
bath="$study/bath"
mkdir -p "$bath"
base=https://researchdata.bath.ac.uk/608
curl -fL "$base/1/AJP_Final%20Data.xlsx" -o "$bath/bath.xlsx"
curl -fL "$base/2/README_FILE_FOR_ARCHIVE.docx" -o "$bath/readme.docx"
python "$pkg/flow.py" fit --bath "$bath"
python "$pkg/flow.py" score --bath "$bath"
```

The first command in the pair checks hashes of all fitted parameters, curves, shared scales and choices against [the fit record](report/flow_fit.json). The second repeats that check and verifies the aggregate report. `python "$pkg/replay.py" test` checks the split, algebra, linear programming solution, noise integral and aggregate curves without reading the study.

### Is the chosen reading enough without the simulator?

[Controls added after the first comparison](plans/flow_controls.md) keep the same reading and the same held participants. The direct model fits each future rate by linear regression with a separate intercept by history and a common slope on the minute 60 reading. The scale projection fits the six direct predictions by absolute error with glucose unchanged. See [all comparisons](report/flow_controls.json).

| Rule using minute 60 | 70 to 120 min | 90 to 120 min |
|---|---:|---:|
| Carry the observation forward | 0.1660 | 0.2214 |
| Add the mean change in training | 0.0860 | 0.1083 |
| Direct regression | 0.0483 | 0.0569 |
| Project the direct response onto the scale family | 0.0892 | 0.0828 |
| Bounded update from one reading | 0.0909 | 0.0848 |
| Best scale given all six late targets | 0.0874 | 0.0766 |

Errors are in g/min. A linear rule using the same information beat **every possible choice of scale in aggregate**, even allowing each visit its own best scale in hindsight for the six late targets. Projection increased the direct model's six-time error by 0.0409 [0.0083, 0.0745]. The bounded update hit its lower limit on 15 visits and upper limit on 19. Changing the scale alone cannot delay the simulated peak. None of these comparisons evaluates a time of collection in clinical practice.

When leaving out two participants at a time and matching histories, the mean errors with their own and exchanged measurements were 0.0919 and 0.1330. Of the 66 overlapping pairs, 45 favored the correct match, 21 tied and none favored exchange. Starting at minute 90 instead gave 43, 21 and 2. This checks the value of matching the observation to the person. It cannot validate the model's internal timing.

```sh
python "$pkg/flow_controls.py" --bath "$bath"
```

### Can a learned flow be realized without spoiling the concentration forecast?

The [last analysis](plans/flow_timing.md) uses the same data after the controls above. Extend the linear model with the same input to all twelve sample times for both the inferred rate and the glucose change. Match its **predictions** to a feasible simulated trajectory over the entire visit. This includes the input time. Evaluate the six later times separately. This differs from the absolute-error projection above, which used just the six late rate predictions.

Use three sets of feasible trajectories. First allow only the original change of scale with a fixed glucose curve. Next let shares of the dose travel through the three original routes, holding the fitted distribution volume and glucose response coefficients fixed. Finally offer seven additional routes. Each solution uses the same mixture of entire routes at every minute. The two outputs share the same forward state. For a joint fit, divide errors by 0.20 g/min and 25 mg/dL before projecting in squared distance. For a rate fit, do the same calculation using the rate alone and propagate the glucose state. The two projections coincide for a fixed glucose curve.

| Reconstruction | Rate MAE (g/min) | Glucose change MAE (mg/dL) |
|---|---:|---:|
| Training mean by history | 0.1285 | 25.71 |
| Original glucose fit | 0.1291 | 25.68 |
| Linear model | 0.0483 | 26.27 |
| Fixed curve | 0.1085 | 25.68 |
| Three routes, rate | 0.0518 | 31.57 |
| Three routes, joint | 0.0824 | 26.91 |
| Ten routes, rate | 0.0512 | 31.73 |
| Ten routes, joint | 0.0831 | 26.99 |

Fitting the rate alone with three routes brought its error close to the linear model's, at a cost in glucose error. Adding seven routes to the joint projection changed mean rate error by +0.0007 [-0.0002, 0.0016] and glucose error by +0.08 [-0.13, 0.32]. Even with both observed curves in hand, none of the 36 visits lay in the extended set at the stated numerical tolerance. This residual may reflect both noise and the restrictions on the model. Agreement with one output cannot establish how another changes. The added routes are mathematical transit channels and carry no anatomical interpretation.

The [timing report](report/flow_timing.json) includes all aggregate curves, errors and numerical residuals. Render both figures from the released reports without clinical files. As above, only the first command requires the Bath files.

```sh
python "$pkg/flow_timing.py" --bath "$bath"
python "$pkg/flow_plots.py" --out "$study/figures"
```

## Attribution

We use [PhysioNet/Computing in Cardiology Challenge 2012 v1.0.0](https://physionet.org/content/challenge-2012/1.0.0/) by Ikaro Silva, George Moody, Roger Mark and Leo Anthony Celi, made available by PhysioNet under the [Open Data Commons Attribution License 1.0](https://opendatacommons.org/licenses/by/1-0/). This new task does not use original challenge outcomes. See the [challenge paper](https://www.cinc.org/archives/2012/pdf/0245.pdf) by Silva, Moody, Scott, Celi and Mark, Computing in Cardiology 39, 245 to 248 (2012), and [Pollard et al., PhysioNet as a Global Platform for Biomedical Research](https://doi.org/10.1038/s44360-026-00096-z), Nature Health 1, 792 to 795 (2026).

The MIT license here covers the new experiment software only. It does not cover medical data, pretrained weights, other software or the manuscript. The study never redistributes the individual records, fitted models or per-stay outputs.

## Can one visit tell us something hidden about another?

In the [cross-visit plan](plans/flow_memory.md) the **entire** target visit is unavailable. This tests transfer of personal information within the same Bath crossover study. It is distinct from using an estimated tracer value from minute 60 of the target visit. The project has also [studied measured isotope enrichment](../../tools/evidence/ORAL_HISTORY.md). Here the target is the estimated **rate of systemic appearance** of the drink. Repeated differences could reflect body size, common processing or other shared sources of variation. The source paper describes same-plate processing for several plasma analyses. It describes enrichment measurement separately. We cannot separate a personal physiological effect from all measurement effects.

All population models leave out every visit of the person being evaluated. Multiplying the appearing fraction and effective volume by the same factor keeps all 121 concentration values fixed. We use the joint training fit throughout, including the flow and glucose observations from the other eleven people. At the extremes allowed by its bounds, the mean two-hour amounts are 47.89 and 57.77 g, a difference of 9.88 g. The earlier 15.26 g used a fit trained only on glucose. Neither range is an uncertainty interval for an individual's measured flow.

| Input to the rate estimate | MAE in g/min | MSE in squared g/min |
|---|---:|---:|
| Condition mean across training people | 0.1396 | 0.02781 |
| Population joint fit | 0.1528 | 0.03307 |
| Scale from other glucose curves | 0.1606 | 0.03637 |
| Scale from other rate curves | 0.1312 | 0.02528 |
| Best scale using the answer | 0.1287 | 0.02491 |
| Direct regression on other rate curves | 0.0663 | 0.00826 |

The rate update reduced absolute error by 0.0216 [0.0066, 0.0387] on average. Six people improved and six tied. In 29 of 36 visits the correction met a bound. Cumulative error fell from 14.65 to 12.05 g against column HV and from 15.54 to 12.01 g against the trapezoidal integral. Direct regression beat the **hindsight** scale on average by 0.0625 [0.0293, 0.0984]. This last diagnostic was added after seeing the two errors. No learning rule restricted to these scale factors can close that gap on this set.

Refitting on ten and exchanging the two other people's source records changed error from 0.1314 to 0.1594 across 66 dependent pairs. A control for the two exercise targets can use body mass from the rest visit. The other two rows lack that field. Mean errors were 0.1586 with mass and 0.1307 with both mass and rate. With only the third visit for estimating changes between two conditions, the correction changed mean error by +0.0005 for cycling and -0.0006 for breakfast. Both intervals crossed zero. These crossovers do not establish effects of an individual intervention.

The [report](report/flow_memory.json) contains aggregate comparisons only, including all six single-history transfers. Conditional intervals resample the twelve participants after fitting. Replicate after obtaining the same two Bath files as above.

```sh
python "$pkg/flow_memory.py" --bath "$bath"
```

## Can the same glucose curve accommodate a better rate?

We changed the response equation after seeing the errors above. The [response plan](plans/flow_response.md) fixes the new class and the two training sizes. Each person's target visit stays completely hidden. The personal rate estimate starts with the mean of their source curves. A correction estimates the effect of changing conditions. We downweight it when histories disagree between training participants. The single learned weight averaged 0.389 for three training people and 0.777 for eleven. The [history estimator](flow_history.py) also implements the raw mean, full correction and scalar and time-specific linear regressions with condition intercepts.

The population glucose change and its delayed average must survive the update at every minute. Therefore rate equals a linear combination of the glucose increment, current change and delayed state. The coefficients are effective volume in fixed units, and its products with the two gains. Let the gains interpolate between two endpoints within their previous intercept bounds. The [response model](flow_response_model.py) minimizes absolute distance to the personal estimate while respecting the dose available up to every minute. It then replays a 75 g input from the empty state. The forward computation receives a precomputed release fraction at each step, volume and gains. It has no access to either the desired rate or a glucose curve. The additional holding pool is a mathematical delay, without an anatomical interpretation.

| Training people | Source visits | Raw | Full correction | Shrunk | Scalar | Time-specific | Scale replay | Response replay |
|---|---|---|---|---|---|---|---|---|
| 3 | 1 | 0.0681 | 0.0751 | 0.0681 | 0.0959 | 0.0875 | 0.1384 | 0.0960 |
| 3 | 2 | 0.0612 | 0.0662 | 0.0606 | 0.0928 | 0.0823 | 0.1365 | 0.0900 |
| 11 | 1 | 0.0681 | 0.0668 | 0.0644 | 0.0711 | 0.0666 | 0.1336 | 0.0926 |
| 11 | 2 | 0.0612 | 0.0590 | 0.0569 | 0.0663 | 0.0591 | 0.1311 | 0.0859 |

Entries are mean absolute errors in g/min. The [evaluation](flow_response.py) averages the two single-source choices after scoring. Both replays fit the same shrunk predictions. This explains the small change in scale-only error relative to the earlier coefficient. The shrinkage forecast by itself does not reproduce the fixed concentration curve. With three training people and two source visits its paired differences against the regressions were -0.0323 [-0.0446, -0.0199] and -0.0217 [-0.0292, -0.0130]. The contrast with raw averaging was -0.0006 [-0.0056, 0.0047]. Each participant received 165 evaluations, one for every permitted training subset. The resampling unit is still the person.

With eleven training people and both source visits, the primary comparison of response versus scale was -0.0452 [-0.0774, -0.0164], ten people improving and two worsening. Static gains gave 0.0918. Response replay trailed both regressions. Projecting the scalar regression itself gave 0.0906. The optimistic rate error using the held answers to choose endpoint gains and volume was 0.0477. These levels cannot establish that any particular fitted parameter is the right one. The [report](report/flow_response.json) includes 18,180 replay checks across the two training sizes, including the oracle runs, with maximum absolute plasma difference below 1e-9 mg/dL.

```sh
python "$pkg/flow_response.py" --bath "$bath"
```

## When can the gains change?

In a [sensitivity specified after the linear fit](plans/flow_schedule.md) we allow the same two gains to vary linearly between the 13 times including minute zero. Keep the two source visits, the shrunken personal estimate, dose limits and glucose trajectory fixed. Choose the least total change in the normalized gain coordinates among schedules within 1e-8 of the minimum **sum** of absolute distances to the estimated rates. We check optimality at both stages and the forward replay. The gain schedule is a possible completion. We do not infer true physiological control laws.

| Training size | Scale | Linear gains | Flexible gains | Scalar regression | Timewise regression | Visit mean | Partial correction |
|---|---|---|---|---|---|---|---|
| 3 | 0.1365 | 0.0900 | 0.0748 | 0.0928 | 0.0823 | 0.0612 | 0.0606 |
| 11 | 0.1311 | 0.0859 | 0.0705 | 0.0663 | 0.0591 | 0.0612 | 0.0569 |

Mean absolute error is in g/min. The first three columns replay the same population glucose curve. Each uses the final column as the forecast to be fitted. With eleven training people, the flexible replay improved on linear gains by 0.0154 [0.0118, 0.0194] with a decrease in all twelve paired errors. Its absolute error against the HV total fell from 7.81 to 6.42 g. Against trapezoidal integration the change was 6.62 to 5.54 g. The new curves varied more between samples. The mean sum of absolute one-minute changes rose from 0.900 to 0.970 g/min, and mean absolute departure from straight lines between draws rose from 0.0084 to 0.0094 g/min.

With three training people, flexible replay minus the two regressions gave -0.0181 [-0.0313, -0.0056] and -0.0075 [-0.0154, 0.0012]. With eleven training people both regressions had lower mean error. The simpler visit average also had lower mean error than the flexible replay at both sizes. These models have different output requirements. Only the replays generate a dose ledger and reproduce the prescribed minute-wise glucose. The 0.0207 g/min error obtained with access to the held answer is a capacity check, not a forecast. [Full results](report/flow_schedule.json) and [the calculation](flow_schedule.py) include both definitions of cumulative error and all cross-checks.

```sh
python "$pkg/flow_schedule.py" --bath "$bath"
python "$pkg/response_plot.py" --out "$study/figures"
```

The plot reads aggregate reports only. All three cross-visit analyses are exploratory. Their plans were committed locally before their respective comparisons. GitHub returned intermittent 503 errors and publication followed analysis. The commits document the sequence without establishing independent registration.

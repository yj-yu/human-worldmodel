# Which virtual patient represents a risk score?

A predictor returns 256 possible examinations and a risk for each one. Which example could accompany their mean? This folder tests whether a display rule changes the mix of cases, even when its outcome score changes very little.

The tools work with uniform banks of probabilities from any source. They can be used without a simulator, a language model or clinical records. The study scripts reproduce separate retrospective analyses of IST and SUPPORT2. All clinical outputs here are aggregates. The complete example in `report/trace.json` is synthetic.

For transparent anatomical plates from the reference atlas, see [figure rendering](illustrations/README.md). The optional Blender step is independent of the statistical analysis.

The first plot, `hwm-selection.pdf`, compares recorded frequencies with all candidates and with the cases shown. It reads `pooled` in `report/heldout.json`. In IST, selection uses the nearest risk. In SUPPORT2, selection uses the most common diagnosis among matched cases. This second rule is independent of the mortality predictor. The other plots show the effect of candidate count, constraints on finding frequencies, exposure at different risk thresholds and the value of recorded inputs.

## Run the small example

From the root of the repository, run

```sh
python experiments/scenario_selection/example.py
```

This example uses only the Python standard library. The five fictional risks have mean 0.400. The outputs show the exact weights for two pairs, one with the finding in both cases and one with it in neither. Both pairs return that mean. Do not infer a treatment effect, diagnosis or individual prognosis from any of these examples.

## Check the mathematics and regenerate the plots

Use a new virtual environment. Exact reproduction was tested under CPython 3.12.14 on Linux x86-64. The following commands use a temporary directory outside the checkout.

```sh
study="$(mktemp -d)"
pkg=experiments/scenario_selection
python3.12 -m venv "$study/env"
. "$study/env/bin/activate"
python -m pip install -r "$pkg/requirements.txt"
python "$pkg/reproduce.py" --plots "$study/plots"
```

The quick run checks the stored analysis and source fingerprints, enumerates small banks, compares the categorical solution with 150 independent linear programs, tests 576 objectives for weighted pairs and 432 joint problems for shared choices, compares 480 exact pair problems, enumerates 192 feature ranges, verifies 288 objectives with bounded weights and renders ten vector figures from aggregate results. With the host repository present it also verifies masking, a finite-sample correction and a synthetic record's three forecasts (42.2%, 47.0%, 45.4%). The last check uses the structured edit, after parsing. No patient files are read in this mode.

The plot layout uses Liberation Sans. A different font or Matplotlib build can change the PDF bytes. The numerical comparisons are separate. The standalone archive retains the same directory structure and skips checks that need the host model.

## Refit and score the studies

Use the full [host repository](https://github.com/yj-yu/human-worldmodel) for this step. Retain the same shell and environment as above. The pre-existing stroke code and frozen prediction lock are in `src/human_worldmodel/trials` and `tools/evidence`. They first appear together with the held-out evaluation at revision `bc8ba57694c88e37cee1a635b2fcc18384508a3e`.

Read the dataset terms below before fetching. These are the source files used in the study. Keep both outside the repository, do not substitute private records and do not redistribute individual inputs or donor examples.

```sh
mkdir "$study/ist"
PYTHONPATH=src:. python -m tools.evidence.cohort_stroke_source "$study/ist" --download
curl --fail --location https://archive.ics.uci.edu/static/public/880/data.csv -o "$study/support.csv"
python "$pkg/reproduce.py" \
  --ist "$study/ist" --support "$study/support.csv" \
  --plots "$study/refit-plots"
```

A successful run ends with `Checks complete`. Both inputs trigger the joint budget, fidelity, exposure and withheld-finding checks. With just one input the script verifies its corresponding analysis. The program does not change report files. It refits the models, checks the masked forecast digests and compares regenerated summaries with the distributed JSON. The stroke analysis includes 18,153 linear programs. Expect several minutes on a CPU. No GPU is required. The script sets numerical thread counts before imports. Do not run it under Python optimization.

If a public download URL changes, obtain the same release via the study links. The IST file must be named `IST_corrected.csv`. A fingerprint or version mismatch stops the reproduction. Do not overwrite the reference files to make a new environment pass. The SUPPORT2 lock records the Python patch version, NumPy, scikit-learn and rounded prediction fingerprints. Floating-point differences across platforms may require separate investigation. The pinned scikit-learn release emits a deprecation warning for the original logistic regression parameter.

## Choosing by wording

Keep a partial record, all candidate profiles and the outcome forecast fixed. Now let a text encoder choose the profile whose description has the highest average cosine similarity to the bank. The eight recorded positives concern consciousness, CT, facial deficit, arm or hand, leg or foot, dysphasia, hemianopia and visuospatial deficit. An unrecorded positive may be unassessed. The selector sees no clinical prose and no outcome. For each language, form and order there are 256 possible strings. All 2,048 entries decode exactly to their original bits.

On the first stroke banks, multilingual E5 small (quantized) selected different profiles in 74.45% of records when switching between the complete English and Korean forms. Reversing the English statements alone changed 94.79%. The float E5 export from the same release gave 81.37% disagreement between languages, but its English choices differed from the quantized version in 96.99% of records. The change can depend on the implementation, order and syntax, even when all underlying codes are fixed. The mean gain in cosine from optimizing the quantized English score instead of drawing uniformly was just 0.00081.

The simplest diagnostic has no patients. Give each possible profile mass 1/256. Exactly half the entries of each field are positive. The English and Korean E5 choices differ on six of eight findings. The trigram comparator makes the same choice distribution in both languages in this example. It distinguishes only nine vectors when all statements are present, one per positive count. The 70 profiles with exactly four positive entries are tied.

### Reproduce the controls without any downloaded weights

From the root of the checkout with the Python environment above and Node.js 24.22.3 on PATH, use a new folder outside the repository. If you just want to check the templates, the first Node command runs by itself.

```sh
node "$pkg/encode_notes.mjs" verify
notes="$study/notes"
mkdir "$notes"
node "$pkg/encode_notes.mjs" notes "$notes"
python "$pkg/reproduce.py" --notes "$notes" --encoder ham --encoder char
```

The opening figure uses the two winning first sentences on the synthetic grid and the separate disagreement estimates from the 6,051 stroke banks. No clinical records or model downloads are needed to render it. Point `font` to [Nanum Gothic Regular](https://github.com/google/fonts/blob/main/ofl/nanumgothic/NanumGothic-Regular.ttf) version 3.020, SHA-256 `76f45ef4a6bcff344c837c95a7dcc26e017e38b5846d5ae0cdcb5b86be2e2d31`. Copyright 2011 NHN Corporation, design by Sandoll Communications Inc., [SIL Open Font License](https://github.com/google/fonts/blob/main/ofl/nanumgothic/OFL.txt). The script checks the font and synthetic note digests. The italic English line glosses the Korean sentence. The plotted points are exact minima for the displayed budgets, joined for readability.

```sh
PAPER_OUT="$study/figures" python "$pkg/opening_plot.py" "$notes/notes.json" --font "$font"
```

### Optional encoder verification

These commands require explicit downloads to a local research directory. Use the complete repository for the pinned E5 pack builder. The two encoders need about 630 MB in total, plus 470 MB for the separate float check. Omit `--full`, the `full` Node call and `--encoder full` to skip that check. To use an existing project pack, pass `--pack PATH` at preparation and the same path after the folder at each encoding command. Without `--download`, the preparation step only checks local files. Encoding refuses to replace existing files.

```sh
python "$pkg/prepare_wording.py" "$notes" --download --full
node "$pkg/encode_notes.mjs" e5 "$notes"
node "$pkg/encode_notes.mjs" mini "$notes"
node "$pkg/encode_notes.mjs" full "$notes"
python "$pkg/reproduce.py" --notes "$notes" \
  --encoder ham --encoder char --encoder e5 --encoder mini --encoder full
```

No clinical records are needed for the commands above. With the IST directory prepared as described earlier, supply the same encoders with `--ist "$study/ist"` to reconstruct every patient bank and check all report entries. This replays the original study first. Use only `--encoder e5` for the main template comparison. Each encoder adds 48,408 constrained programs on two sets of 6,051 banks. Running all checks and encoding all strings on one CPU can take tens of minutes. The reports and plots require no encoder downloads for inspection.

The E5 exports use [intfloat/multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small/tree/614241f622f53c4eeff9890bdc4f31cfecc418b3) with the query prefix. The second encoder is [sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2/tree/e8f8c211226b894fcb81acc59f3b34ba3efd5f42) without a prefix. All use mean pooling, unit length, no padding, the pinned Hugging Face tokenizer and ONNX Runtime Web 1.23.2 on single-threaded WASM. Input ID digests were cross-checked with the Rust tokenizer implementation from Python (tokenizers 0.22.2, no padding). Exact embedding bytes depend on the platform and backend. No model, runtime or embedding is redistributed. The model licenses are MIT for E5 and Apache 2.0 for MiniLM.

### Read the results

Each `report/wording-*.json` contains a balanced synthetic example and two clinical aggregate summaries. Key `731421` is the first candidate seed and `4753802` generates an independent second bank on the same recipients. Every contrast is computed per record before averaging. Bootstrap intervals resample the same 143 hospital identifiers in pairs, with fits and banks held fixed.

* `language.full_forward.tv` is the least probability of a change in profile given both selection distributions. A unique winner in each language reduces this to a 0/1 comparison. When tied, each original candidate gets equal probability. `fields` averages absolute changes in eight probabilities and need not equal the minimum Hamming distance under a single coupling.
* `common.mixture.cost` is the smallest possible worst expected regret for one shared draw. Normalize each language's loss from its own best score by the gain of that score over a uniform draw. A constant score imposes no constraint. `common.preserve.cost` adds eight equality constraints on positive frequencies. `extended.pairs` also preserves all 28 pairwise co-occurrences. A shared draw uses the same candidate in both languages. It need not be the same candidate every time.
* `common.disagreement.10` sets a separate 10% expected regret limit in each language within each bank. For common-case optimum C above zero, the least disagreement at budget b is max(0, 1 - b/C). A shared optimum with zero loss always permits agreement. `common.outside_pct.10` uses deterministic choices. `common.outside_micro.100` uses a fixed absolute tolerance of 0.0001 in score units. The percentages concern model similarity gains, with no clinical interpretation.
* `common.*.score` and the per-template scores use fixed-bank display probabilities. The independent-bank estimator in `heldout.json` targets a separate quantity on 14 findings. The two studies have different indicators and estimands. Neither scoring rule changes a person's outcome forecast.

The notes in `proofs/wording-*.md` document the exploratory sequence. The first two were written before comparing text selections on these records, after other experiments on the cohorts. The last two describe follow-up checks motivated by the results. The hashes check file identity. They do not certify chronology, independent replication or preregistration.

## Can a large agreement rate come from a single profile?

The additional [centering](score_geometry.py) and [reassignment](null_control.py) checks are exploratory. Subtract from each profile's utility its mean similarity to the entire equally weighted 256-profile grid. This makes every profile tie on that grid. It changes the objective. It does not guarantee either fidelity to a new bank or good agreement with a withheld examination.

On the original complete forward templates, floating-point E5 agreement rises from 18.63% to 99.12%. The expected rate after reassigning Korean outputs to records rises from 7.08% to 97.78%. The excess falls by 10.20 percentage points. In 5,972 of 6,051 banks, both centered selections give the profile with none of the eight positive codes. This says nothing about the absence of disease. The profile occupies only 2.94% of candidate positions but appears in 6,044 banks. Quantized E5 goes the other way on excess agreement (+12.45 points). Results are specific to the forms and exports tested.

```sh
# Use all three neural outputs from the optional encoder verification above.
python "$pkg/linked.py" --ist "$study/ist" --notes "$notes" --check geometry --check null
```

* [null.json](report/null.json) reports independent tie draws and the exact expectation under random assignment, allowing fixed points. The two winner distributions and their contrast are recomputed in each hospital bootstrap sample. Fields with suffix `zero` refer to a code, not a diagnosis.
* [geometry.json](report/geometry.json) separates constant-free score variation on the grid into first, second and higher orders. Its `bound` is a lower bound on the fraction of expected cosine distance lost when retaining 90% of the gain from selection, for each original scoring rule. All gains compare with a uniform candidate draw. No clinical outcomes are used to choose a scoring rule.
* `reproduce.py --plots` renders the contrast and checks all statistical figures for out-of-bounds or overlapping text at print scale. See [illustrations](illustrations) for the independent five-case example and two synthetic traces.

## What happens if the eight statements move?

A language change is not the only way to change a description. We used a balanced set of eight orders. Each finding occupies each position once, and each ordered pair of distinct findings occurs once in adjacent positions. The [design](proofs/design-positions.md) was fixed before encoding these strings, after inspecting the original results.

There are two languages and two forms. The full statements put the finding first. The short form puts its recorded status first. All 8,192 strings are distinct and decode back to their original eight entries. Run the following after the original encoder steps. The position files are additional local outputs in the same directory. As before, omit any model you do not need and use a fresh directory for a complete rebuild.

```sh
node "$pkg/encode_notes.mjs" --positions verify
node "$pkg/encode_notes.mjs" --positions notes "$notes"
for model in e5 mini full
do
  node "$pkg/encode_notes.mjs" --positions "$model" "$notes"
  python "$pkg/linked.py" --ist "$study/ist" --notes "$notes" \
    --check "positions-$model" --check "order-$model"
done
```

* [position_study.py](position_study.py) compares languages with order fixed, then orders with language fixed. The second comparison averages all 28 unordered pairs in each language. We also switch form, keeping language and order fixed. Each analysis averages within a recipient before resampling hospitals. The `tv` entries measure total variation between selected profile laws. The `bits` entries average absolute changes in each of the eight positive rates. With unique winners these are the fraction of profiles and the fraction of individual entries that change.
* In `report/positions-*.json`, `mean_kernel` averages the eight similarity matrices **before** selection. `mean_winners` chooses first and then averages the resulting profile distributions. The latter is a different operation. It cannot increase TV relative to the mean of paired orders. Neither comparison requires patient text.
* [order_control.py](order_control.py) calculates agreement under independent draws within ties. For each seed, `pairs` measures agreement in the same bank and the expected agreement after permuting the Korean outputs within the same order. `peaks` gives the largest pooled profile share, averaged over orders for the single-order policy. For the full statements, averaging similarities increased agreement by 55.94 points for quantized E5 and 56.66 points for floating-point E5 in the first banks. The change in excess over random reassignment was +17.72 and -1.81 points respectively. These estimates are plotted in `hwm-orders.pdf`.
* The `split` block in `report/order-*.json` reports the same-bank, independent-bank and reassigned independent-bank agreements, symmetrizing over seeds. Subtracting the second from the first measures the effect of sharing a bank. Subtracting the third from the second measures variation associated with recipients. This latter contrast uses the limited information supplied to the generator. It is not clinical validation. The [order control](proofs/design-order-control.md) and [split-bank](proofs/design-split-banks.md) comparisons followed the quantized E5 order results.
* To change the source of the bank in the original forward experiment, run `python "$pkg/linked.py" --ist "$study/ist" --notes "$notes" --check source-language` with all three original sets of vectors. [source-language.json](report/source-language.json) includes hospital intervals paired across candidate sources.

## Can opposite accounts explain the same forecast?

The five-case example works on real candidate banks, too. For each record we ask if the bank contains two different ways to reconstruct its mean risk. One uses two cases with a coded finding, the other uses two without it. In each pair, one risk must be strictly below the mean, the other strictly above. In IST, both displays exist for impaired consciousness in 5,100 of 6,051 banks, or 4,093 if both weights must be between 45% and 55%. Repeating the latter check on the same people with new candidates gives 4,051. This measures whether such a choice is possible. It does not measure how often any specific selection policy makes it.

[reversal.py](reversal.py) sorts each bank by absolute risk deviation. Among cases with the required flag, only adjacent deviations on opposite sides of the mean need checking. [exhaustive.py](exhaustive.py) independently visits all 218,079,589 strictly bracketing pairs across the two IST seeds and the two SUPPORT2 models. It checks four IST indicators and two SUPPORT2 diagnoses. The main [report](report/reversal.json) includes all the study indicators, with counts and bootstrap intervals.

A different question constrains a *single* shared case. How close can it stay to the forecast if the expected loss in each language is at most 10% of its gain over a uniform draw? [case_tolerance.py](case_tolerance.py) restricts realized cases to a band around each bank mean. The similarity budget holds in expectation per bank and language. [tolerance.json](report/tolerance.json) reports coverage at each band, including banks with no eligible cases in the denominator. At a one percentage point band the quantized E5 result is 55.20% for a random shared case and 46.62% for a fixed case. With no band the figures are 64.07% and 50.88%. These are percentages of banks admitting agreement on every draw. The optimized probability of a disagreement in a draw is a separate calculation.

Run these exploratory extensions after obtaining the original inputs above. The second command uses all three sets of encoded texts, including the floating-point E5 check.

```sh
python "$pkg/linked.py" --ist "$study/ist" --support "$study/support.csv" \
  --check reversal --check enumerate
python "$pkg/linked.py" --ist "$study/ist" --notes "$notes" --check tolerance
```

The tests in [test_visibility.py](test_visibility.py) also run without external inputs. The [design note](proofs/design-joint.md) records which analyses were added after inspecting the original results.

## What if a missing code cannot count as a negative?

In the raw trial coding an unassessed deficit is distinct from an explicit negative. The main bilingual templates refer to the presence of a positive code. The following sensitivity checks require both poles to be observed in the simulated examinations.

* [source_study.py](source_study.py) uses three ways to make 256 cases for the **same** people. The first conditions on age and recorded sex. The second additionally supplies delay, waking status, atrial fibrillation, prior aspirin and heparin, and systolic pressure. The third takes the remaining columns jointly from development records of the same recorded sex nearest in age, breaking ties using one seeded priority order. Each uses the recipient's randomized assignments for prognosis. These are sensitivity checks, with no new test population.
* [explicit_codes.py](explicit_codes.py) keeps the original mean over all 256 cases. For each sign it distinguishes an explicit positive from an explicit negative, omitting unassessed candidates from the explanation. The scan indicator requires an assessed CT. The two stricter versions also require all eight signs assessed and then the same seven other binary findings in all four cases. Other clinical variables can still differ. Every strict pair result is cross-checked by enumeration.
* [explicit.json](report/explicit.json) gives fractions of banks at each weight floor. In the first age and sex banks, every record admitted two opposite, explicit reports for dysphasia with weights between 45% and 55%. Requiring all eight assessed reduced the count to 6,049. Also matching the other seven reduced it to 507. With the extra history inputs the last count was zero. The separate five-probability calculation imposes neither a minimum weight nor matching on other signs.
* [sources.json](report/sources.json) scores the finite forecast and the eight code frequencies. The findings in this file differ from the 14-field comparison in `heldout.json`. Reconstructing development and test banks requires the original released data. No display or donor record from a participant is included.

```sh
python "$pkg/linked.py" --ist "$study/ist" --check sources --check explicit
```

## How different is a finite sample from the fitted distribution?

After observing the six history inputs as well as age and sex, ten ternary entries remain. [integrated.py](integrated.py) enumerates all 59,049 states per record. It computes their conditional probabilities from the enrollment stages and integrates the five outcomes. A direct check compares probabilities with the original fitted components. This requires the full host checkout and IST files but no sentence encoder.

```sh
python "$pkg/linked.py" --ist "$study/ist" --check integrated
```

We hold the resulting integrated risk fixed. Matching seven other findings and requiring 45% weight per case gave two opposite pairs for dysphasia in 5,710 of 6,051 records in the support. When restricted to the 256 cases actually drawn per record, the corresponding counts were one and zero in the two runs. With each bank's **own** mean as target the two counts were both zero. These targets are different.

[poisson_pairs.py](poisson_pairs.py) asks how often both pairs are available with a Poisson number of independent draws, keeping the exact target. [integrated.json](report/integrated.json) reports this probability on the 0 to 1 scale. The labels 64, 256, 1024 and 4096 in that file are the **expected** counts. The recursion uses the most recent occupied distance after sorting, with separate calculations for each of 128 possible ways of agreeing on seven entries. [test_probability.py](test_probability.py) compares it with every occupied subset in small examples. See the [analysis design](proofs/design-enumeration.md) for the distinctions between support, sampling and the original empirical-mean calculation.

How often does a bank of **exactly** 256 candidates admit both pairs? [count_pairs.py](count_pairs.py) conditions on the number of draws using a roots of unity filter. With the same 45% minimum weight, we expect 11.22 matches per million banks of 256. Here one bank is an independent draw for a uniformly selected test record. A match counts once even if several comparisons work. This frequency measures access to alternative displays, not dysphasia prevalence. [counts.json](report/counts.json) includes the estimates, the expected number across 6,051 records, the probability of no match under independent sampling, and checks against the Poisson calculation. See [design](proofs/design-count.md) and [predictions for an independent check](proofs/design-sampling-check.md).

```sh
python "$pkg/linked.py" --ist "$study/ist" --check counts
```

## Independent check with sampled banks

We committed [three predicted counts](proofs/design-sampling-check.md) before a direct simulation. Each of 6,051 records has 2,048 new banks of 256, giving 12,392,448 banks and 3,172,466,688 candidates. The independent sampler evaluates the original logits on all 59,049 states and draws from the cumulative law. It checks candidate pairs directly. It reads neither count results nor event probabilities. The simulations check a calculation within the fitted model. They provide no new clinical observations.

| Smaller weight in each pair | Predicted banks | Simulation SD | Observed | Deviation in SD | Own mean | Both targets |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| At least 45% | 139.10 | 11.74 | 127 | -1.03 | 287 | 1 |
| At least 25% | 4,695.06 | 67.30 | 4,716 | 0.31 | 5,137 | 575 |
| Positive | 68,806.47 | 243.20 | 68,933 | 0.52 | 69,866 | 14,844 |

The first four numerical columns hold each record's integrated risk fixed. The next changes the target to the mean of the same 256 risks used to find the pairs. The last counts banks that worked under both targets, possibly using different pairs. The three floors share the same draws. The prediction and SD do not apply to the own-mean comparison. The mean absolute difference between the two risk targets was 0.895 percentage points.

See [pooled results](report/sampling-check.json) and [independent checks against 3,456 artificial banks](test_sampling.py). Full replay takes about an hour on one CPU core in the reference environment.

```sh
python "$pkg/linked.py" --ist "$study/ist" --check sampling-check
```

### What changes when the target is estimated?

The [follow-up design](proofs/design-target-source.md) pairs independently drawn banks within each history. Each bank is evaluated against three risks. The first is the exact integrated risk. The second is the mean of its own 256 risks. The third is the mean of its partner's risks. The last two targets have exactly the same empirical distribution within each history. Switching them preserves all the sampled cases.

| Weight floor | Expected at exact risk (SD) | Exact | Own | Partner | Partner minus exact (MC SE) | Own minus partner (MC SE) |
|---|---:|---:|---:|---:|---:|---:|
| 45% | 139.1 (11.7) | 139 | 289 | 275 | 136 (20.3) | 14 (23.4) |
| 25% | 4,695.1 (67.3) | 4,599 | 4,994 | 5,056 | 457 (91.7) | -62 (94.3) |
| Positive | 68,806.5 (243.2) | 68,716 | 69,883 | 69,657 | 941 (319.8) | 226 (317.0) |

The [new run](report/target-source.json) uses another 12,392,448 banks. At the 45% floor a noisy target independent of the candidates nearly doubled the success count. The contrast due to reusing candidates was small relative to simulation uncertainty. Only 2 banks admitted the matched pairs both at their own risk and at their partner's risk. Six qualified at both the exact risk and their own risk. Risk estimates differed from the integrated risk by 0.895 percentage points on average in absolute value.

The table counts banks containing two matching pairs with opposite binary dysphasia findings. It gives no patient incidence estimate. Monte Carlo standard errors use disjoint two-bank blocks within each of 6,051 fixed histories. Histograms use bits 1, 2 and 4 in the order Exact, Own and Partner. The simulation changes only which target must be explained. Run it from the full repository with the original IST file.

```sh
python "$pkg/linked.py" --ist "$study/ist" --check target-source
```

## Was the combination ever observed?

An examination here means the **joint values of ten coded entries**, including the two deficits omitted from the eight-bit descriptions. A combination counts as observed if it occurred in at least one development record. It need not have occurred for someone of the same age or history. The original 6,051 cases, the fitted generator, integrated risk and all draws remain fixed. Only the examinations eligible for display change.

```sh
python "$pkg/linked.py" --ist "$study/ist" --check precedent
```

With the seven codes matched and a 45% weight floor, 5,710 records admitted opposing pairs in the fitted model. Requiring all four examinations to have a precedent left just 36. The expected count in a million banks of 256 fell from 11.22 to 10.68. Most mathematically possible comparisons involve a state that is extremely unlikely to be drawn. The two results use different denominators. A precedent cannot certify a particular clinical presentation.

[precedent.json](report/precedent.json) includes all combinations of the three assessment and development screens, including a stricter count of distinct hospital identifiers. The `at_256`, `at_4096` and `at_65536` entries require each of the four examinations to have at least the reciprocal probability. [The design](proofs/design-precedent.md) gives the denominators and timing.

## What do all five probabilities determine?

Risk is a single number. The model also predicts five mutually exclusive outcome probabilities. Could the *whole vector* pin down an individual finding? [forecast_bounds.py](forecast_bounds.py) keeps the average forecast fixed, reweights the same candidates, and finds the smallest and largest probability of each code. The two endpoints can use different candidates. Feasibility for each finding in turn need not imply joint feasibility.

For the original IST banks, both 0% and 100% were attainable for impaired consciousness in 84.28% of banks at fixed risk but in 10.81% with all five probabilities fixed. The corresponding result for dysphasia was 100% in both analyses. These are statements about a simulator and a coding rule. They measure neither diagnosis nor prognosis accuracy.

Repeat with `python "$pkg/linked.py" --ist "$study/ist" --check source-bounds` for all three candidate sources. [source-bounds.json](report/source-bounds.json) reports how often both endpoints are attainable and the mean width between them. For impaired consciousness, adding six history inputs changes that width from 86.14 to 77.78 percentage points in the first run. A width of 100 points means all mass can be assigned to either status. Smaller ranges can be far from unique.

[bounded_weights.py](bounded_weights.py) repeats the analysis with a weight between half and one and a half times the original mass for *every* candidate. In [balance.json](report/balance.json) the field entries are full interval widths at these limits. The language entries give the maximum simultaneous gain over uniform at unit radius. Multiply those entries by one half for the gain at the same weight limits. The figures in `hwm-identification.pdf` average endpoints over records. They are attainable ranges, distinct from sampling intervals.

Both calculations use a linear program and an independent bound on its objective. [test_identification.py](test_identification.py) enumerates vertices in small banks and checks the bounded solution in ordinary probability coordinates. The design notes cover [full forecasts](proofs/design-vector.md) and [bounded changes](proofs/design-balance.md).

## Can the two languages share an exact pair?

One draw gives both readers the same two cases. Each case occupies one position. Multiply their risks by the displayed numerical weights to recover the forecast on **every** draw. Separately, count the two positions equally for text utility and exposure to findings. Unlike the uniform-weight experiment below, there is no requirement that each candidate receive expected numerical weight `1/K`.

[shared_pairs.py](shared_pairs.py) optimizes the marginal law of a position. The masses on either side of the mean must match. For a weight floor, a set of cumulative probability inequalities checks whether the two risk distances can be paired within the required ratio. Quantile matching then recovers a distribution on pairs. The optimizer verifies it against an objective bound computed over every eligible pair. A repeated candidate at the mean is allowed in this experiment. The strict reversals above exclude it.

[joint_study.py](joint_study.py) compares this rule with a single shared case. `free`, `first` and `second` preserve no rates, eight rates, or those eight and all 28 co-occurrences. `strict` permits positive weights and `quarter` requires both weights to be at least 25%. For each feasible subset, `base` and `cost` use the **same** banks. `added` is their paired difference. A bank with no feasible law never counts as a zero cost. [pair_slack.py](pair_slack.py) minimizes the largest absolute frequency discrepancy for the infeasible banks and checks it with an independent variable for each eligible pair. Frequencies use a 0 to 1 scale.

```sh
python "$pkg/linked.py" --ist "$study/ist" --check vector --check slack
python "$pkg/linked.py" --ist "$study/ist" --notes "$notes" \
  --check balance --check joint-e5 --check joint-mini --check joint-full
```

These analyses can take hours on a single CPU. Repeat any one `--check` separately. The quick run exercises the mathematics and cross-checks the aggregates without these inputs.

## Can every profile frequency be preserved?

[profile_law.py](profile_law.py) finds an exact pair policy with the smallest total variation (TV) from the original group frequencies. Each draw gives the risk exactly. We count each of the two positions equally. Supplying eight-bit profile labels tests **all** properties of that profile at once, including higher-order interactions. You can instead keep unassessed values separate or give each candidate its own label.

```python
from profile_law import nearest

p = [0., 0., 0., 1.]
print(nearest(p).tv)                     # 0.25, tracking all four indices
law = nearest(p, ["A", "B", "C", "C"])
print(law.tv)                            # 0.0, tracking just the three labels
print(law.plan.positions())              # marginal of a uniformly chosen slot
print(nearest(p, floor=.45).plan)        # None, no eligible pair
```

Make two copies of the bank. Join a left copy to a right copy if an eligible pair exists with the two indicated labels. Let `d` be the fraction of left copies left unmatched by a maximum matching, and `i` the fraction with no neighbor. The optimum is `max(i, d/2)` whenever any edge exists. A matching and vertex cover certify the size, then the procedure constructs an actual distribution over eligible pairs. [test_profiles.py](test_profiles.py) compares this rule with 480 full linear programs on small examples.

Under a 25% floor in the original IST banks, 6,036 of 6,051 records admitted all eight original rates and 28 co-occurrences. Exactly preserving the entire profile law was possible in 5,584. Distinguishing an unassessed item from a negative reduced this to 3,371. Tracking all 256 individual candidate indices reduced it to 36. The [design](proofs/design-profiles.md) explains the three resolutions. Run `python "$pkg/linked.py" --ist "$study/ist" --check profiles` to verify [profiles.json](report/profiles.json).

## Reuse the display rules

From this folder, the following Python example compares two policies on one fictional bank.

```python
import numpy as np
from frontier import minimum, weights
from pairs import exact, two_points

p = np.array([[0.1, 0.5, 0.9]])
finding = np.array([[1, 0, 1]])
bank = exact(p)
assert np.isclose((bank["nearest_weight"] * finding).sum(), 0)
w = weights(p, finding, tolerance=0)
assert np.isclose((w * finding).sum(), 2 / 3)
print(minimum(p, finding, tolerances=[0, 1 / 3, 1]))
i, j, a = two_points(p, np.random.default_rng(42))
print(i, j, a)
```

- `pairs.py` computes exact expected losses, slot appearances and weights for random examples, nearest examples and pairs. For an equal-weight opposite-rank pair, sort by risk, draw a uniform rank and take its reverse. For an exact weighted pair, `two_points` returns two candidate indices per bank and the weight on the first. An equal index means a singleton.
- `frontier.py` gives the least possible mean squared discrepancy from the bank's risk under a per-bank total variation budget on a categorical finding. `weights` returns an attaining distribution. Zero preserves every category frequency.
- `moments.py` solves for separate mean constraints on several indicators, without imposing their full joint law. It reports a feasible objective, a dual lower bound and the numerical residual.
- All policies evaluate an existing bank. They do not reduce the number of calls to a predictor. The weighted guarantee applies to one specified probability. Individual examples need not summarize other endpoints. Visible frequencies and weighted frequencies differ.

## What gets counted in a two-case display?

Two case probabilities can average to the forecast with unequal weights. A case with weight 0.2 still takes up half of a two-case display. The following secondary analysis considers any policy with two guarantees for each input.

1. The weighted score equals the bank mean on every display.
2. Averaged over repeated displays, each candidate receives its original numerical weight.

Count each of the two positions equally. For **every** distance threshold from the mean, the fraction of such positions at or beyond the threshold is at least the original bank fraction. To see why, consider a low case at distance a and a high case at distance b. The more distant one has weight min(a,b)/(a+b), which cannot exceed one half. Within this pair, counting equally can only increase the share beyond a cutoff that separates the two distances. Then average over displays. A candidate at the mean may occupy both slots.

The lower envelope can be reached by one policy for all thresholds. Give each side mass proportional to its distance. Sort distances on both sides, then match these masses in the same order. For a matched pair the weighted shares of the low and high cases are b/(a+b) and a/(a+b). This is the finite centered matching in Pinelis (2009). See [weighted.py](weighted.py) for the sampler and [test_weighted.py](test_weighted.py) for a separate linear program over all possible pairs. Equal distances are ordered by bank index. Ordering ties may affect the counts of clinical findings, though it cannot change the distance curve.

```python
import numpy as np
from weighted import selected_plan

plan = selected_plan([0.1, 0.1, 0.7])
print(plan.mean)  # 0.3
print(plan.exposures())  # expected numerical shares, one third per case
print(plan.exposures(count_slots=True))  # 0.25, 0.25, 0.50
i, j, w = plan.sample(np.random.default_rng(42))
```

For IST, 29.79% of candidates are at least 20 percentage points away from their bank mean. Pairing by a uniform anchor makes this 43.11% of visible positions. The smallest possible share under both guarantees is 32.04%. These policies yield the same forecast on **every** input. Their apparent frequencies of impaired consciousness are 29.47% and 23.75% against a baseline of 23.86%. Minimizing distance distortion does not minimize clinical distortion. Absolute errors were larger for four indicators involving atrial fibrillation. The [report](report/exposure.json) includes all 32 rates, both IST seeds, both SUPPORT2 predictors, mean absolute distances, and thresholds on a one percentage point grid. The 20-point example is descriptive. The analysis makes no assumption about how a human reader actually attends to the cases.

## Compare with withheld findings

The exploratory analysis in [heldout.py](heldout.py) uses the same cohorts and fixed fits. It asks two separate questions about what appears on screen. How often would a single displayed case disagree with the recorded examination? If the procedure were repeated, how well would the frequency of a finding predict whether it was recorded? The original prognosis is evaluated separately against later outcomes.

The `primary` key in this exploratory file identifies the default set of fields. It has no connection to the planned SUPPORT2 primary comparison. The stroke analysis averages over the 14 individual indicator columns left after removing age and sex. It also reports the original 16 joint indicators and two examples separately. In SUPPORT2 the response is one of eight mutually exclusive diagnoses. The selectors receive candidate attributes and risks only.

- `bank` gives uniform frequency. Opposite ranks have the same marginal frequencies. `nearest` chooses the smallest risk discrepancy.
- `band_1` and `band_5` sample uniformly within 1 or 5 percentage points of each bank mean. If no case qualifies, use the nearest rule. The file records this rate under `empty`.
- `consensus` selects the candidate minimizing total Hamming distance from all candidates on the default fields. With one diagnosis this selects a modal class. These three single-case controls split ties uniformly across eligible candidates.
- `anchor` and `sorted` count each position equally in the two exact weighted displays. These frequencies do not enter their numerical forecasts.

In `measures`, for recorded binary finding y and slot frequency q, `mismatch` is q(1-y)+(1-q)y and `score` is (q-y) squared. The gap between them is q(1-q). For a diagnosis use half the sum across its one-hot columns. The first quantity is then the probability of a wrong diagnosis in one displayed position. The second is a normalized multiclass Brier score. Compare like quantities within a cohort. Lower values are better. Neither is the prognostic score for death or dependence.

`loss_change` is the score relative to the full bank. It equals the squared change in probabilities (`shift`) minus twice their inner product with the original residual (`alignment`). The `distances` block instead compares pooled frequencies, by mean absolute difference in stroke and total variation for diagnoses. No intervals are attached to these pooled distances.

For stroke, `independent_banks` also estimates the loss when a new set of candidates is generated every time. Multiply the errors q1-y and q2-y using two independent sets of 256, then average. Under this independence, the expected product equals the squared error of the frequency marginalized over bank generation. The average of the two fixed-bank losses exceeds this product by half the squared difference in frequencies. This is related to [Ferro's fair scores for ensemble forecasts](https://doi.org/10.1002/qj.2270). The two slots of one dependent pair cannot replace the two independent runs. Intervals resample participants or hospital numbers and keep the fitted models and realized banks fixed.

The synthetic checks include exhaustive Hamming comparisons in 406 small banks and a separate enumeration over independent calls. The original sources and forecast fingerprints do not change.

### How much agreement survives a change of recipient?

Use `python reassignment.py` in this directory to reconstruct the comparisons from the aggregate report. This diagnostic reassigns whole displays across the test cohort. The roster of cases stays the same. Every permutation, including those with fixed points, has equal probability. This would allow a display to reach someone with different known inputs, so the permutation is a statistical reference only.

For a diagnosis, the expected fraction correct after reassignment is the inner product of the pooled recorded and displayed frequencies. For each binary finding, add the analogous products for presence and absence, then average over findings. The difference between the original and reassigned agreement is the numerator of [Cohen's kappa](https://doi.org/10.1177/001316446002000104) for the corresponding comparison. We report it in percentage points, without dividing by the remaining headroom. It also equals the improvement in the Brier score over reassignment, since reassignment preserves the average within-display variance.

In `report/heldout.json`, `reassignment` gives assigned agreement, its permutation expectation, the excess over that expectation and the paired change in excess from the bank. Stored values are fractions. The 4,000 paired bootstrap replicates recalculate both margins. They resample hospital numbers in IST and records in SUPPORT2. The quick checks reconstruct point estimates from saved margins, compare with exhaustive permutations of small examples and check intervals by resampling individual rows or unequal-sized clusters. Rebuilding the intervals for the real cohorts needs the two original studies.

The constant comparator uses the most common diagnosis in the development split. That group was available in every test bank. No withheld patient field was used to pick it. This analysis followed inspection of the single-case match rates. The interval does not account for that exploratory choice, alternative generators or other study populations.

## Read the evidence

| Question | Recompute with | Compare with files under `report/` |
| --- | --- | --- |
| Which findings survive case selection? | `ist_pairs.py` | `ist-pairs-731421.json` and `ist-pairs-4753802.json` |
| What does a real examination add? | `cohort_stroke_completion.py`, `sensitivity.py` | `cohort_stroke_completion.json` and both `ist-sensitivity-*.json` |
| How does the bank size matter? | `budgets.py` | `budgets.json` |
| Does the comparison repeat in serious illness? | `support.py`, `score.py` | `support.json` |
| How close can one example get? | `fidelity.py`, `stroke_moments.py` | `fidelity.json`, `moments.json` |
| What changes under equal counting of exact pairs? | `weighted.py`, `exposure.py` | `exposure.json` |
| Which displays agree with the hidden fields? | `representation.py`, `heldout.py`, `reassignment.py` | `heldout.json` |
| Do direct draws agree with the predicted frequencies? | `sampling_check.py` | `sampling-check.json` |
| Does a noisy target explain the change? | `target_source.py` | `target-source.json` |
| How many comparisons survive a development screen? | `precedent.py` | `precedent.json` |
| Does the full forecast identify a finding? | `forecast_bounds.py`, `bounded_weights.py` | `vector.json`, `balance.json`, `source-bounds.json` |
| Can both languages receive the same exact pair? | `shared_pairs.py`, `joint_study.py`, `pair_slack.py` | `joint-*.json`, `slack.json` |
| Which findings can be reversed with explicit observations? | `source_study.py`, `explicit_codes.py` | `sources.json`, `explicit.json` |
| How does changing statement order affect selection? | `position_study.py`, `order_control.py` | `positions-*.json`, `order-*.json` |
| Does the result depend on the source of cases? | `source_language.py` | `source-language.json` |
| What is possible given all history completions? | `integrated.py`, `poisson_pairs.py` | `integrated.json` |
| How often do both pairs occur in exactly K draws? | `count_study.py`, `count_pairs.py` | `counts.json` |
| Can all profile frequencies stay fixed? | `profile_law.py`, `profile_study.py` | `profiles.json` |
| Can a synthetic edit be replayed? | `trace_example.py` | `trace.json` |

Use `reproduce.py` for the base studies and `linked.py` for the additional analyses listed above. The outputs called `integrated` in the finite pair reports refer to each bank's mean. The IST completion and sensitivity reports subtract the sample variance divided by the number of independent draws to estimate the loss of the ideal integrated forecast. The donor bank in SUPPORT2 is enumerated. No Monte Carlo correction applies there.

In IST a nearest example reduces the synthetic impaired-consciousness share from 23.86% to 5.52%. Requiring 16 finding rates and 16 joint rates to be preserved separately gives a minimum root mean squared risk gap of 8.41 percentage points for a single example. Two equally weighted opposite ranks give 3.36 points. These are discrepancies from a finite bank mean. They do not measure error against actual outcomes.

The original [IST plan](../../tools/evidence/EXPOSURE_COHORT_STROKE_PLAN.md), [training amendment](../../tools/evidence/EXPOSURE_COHORT_STROKE_LOCK.md) and [evaluation](../../tools/evidence/EXPOSURE_COHORT_STROKE.md) describe a hospital split. The later masking and selection analyses are exploratory. The [SUPPORT2 plan](proofs/support-plan.md) was written locally before downloading the cohort for this analysis. It is not a public preregistration. The SUPPORT2 primary endpoint comparison used the logistic model. The optimization analyses were added later. The second cohort tests a design with newly fitted models, with no claim of external validation of the stroke predictor.

## Data, attribution and scope

- Sandercock, Niewada and Czlonkowska, [International Stroke Trial database, version 2](https://doi.org/10.7488/ds/104), University of Edinburgh, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). We generated the analysis split, candidate profiles, forecasts and derived summaries.
- Frank Harrell, [SUPPORT2, UCI Machine Learning Repository, dataset 880](https://archive.ics.uci.edu/dataset/880/support2), based on the SUPPORT study. The broader [ICPSR archive](https://doi.org/10.3886/ICPSR02957.v2) is credited to William Knaus and Joanne Lynn. We used the UCI CSV, with no additional HELP records. Follow the original sources' terms and acknowledgment instructions.
- The display rules use classical antithetic variates ([Hammersley and Morton, 1956](https://doi.org/10.1017/S0305004100031455)) and a two-point decomposition of a centered probability law ([Pinelis, 2009](https://doi.org/10.1214/EJP.v14-633)). The clinical comparisons are retrospective. The toolkit has no approved use in clinical care or trial design.

The [MIT license](LICENSE) covers the new experiment software and accompanying code documentation in this directory only. It does not relicense the host project, data, results, model artifacts, third-party assets, screenshots or paper. Do not infer a data redistribution license from public access to an archive.

To cite this software, credit Human World Model experiment contributors, *Scenario selection for virtual patient forecasts*, 2027, and include the repository URL and the exact commit from `git rev-parse HEAD`. Cite the original study sources separately when using their results.

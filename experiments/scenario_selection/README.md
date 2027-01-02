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

This example uses only the Python standard library. The five fictional risks have mean 0.400. Every weighted pair returns that mean. Do not infer a treatment effect, diagnosis or individual prognosis from any of these examples.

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

The quick run checks the stored analysis and source fingerprints, enumerates small banks, compares the categorical solution with 150 independent linear programs, tests 576 objectives for weighted pairs and renders five vector figures from aggregate results. With the host repository present it also verifies masking, a finite-sample correction and a synthetic record's three forecasts (42.2%, 47.0%, 45.4%). The last check uses the structured edit, after parsing. No patient files are read in this mode.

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
| Can a synthetic edit be replayed? | `trace_example.py` | `trace.json` |

Use `reproduce.py` as the entry point. It runs the checked functions in sequence. The outputs called `integrated` in the finite pair reports refer to each bank's mean. The IST completion and sensitivity reports subtract the sample variance divided by the number of independent draws to estimate the loss of the ideal integrated forecast. The donor bank in SUPPORT2 is enumerated. No Monte Carlo correction applies there.

In IST a nearest example reduces the synthetic impaired-consciousness share from 23.86% to 5.52%. Requiring 16 finding rates and 16 joint rates to be preserved separately gives a minimum root mean squared risk gap of 8.41 percentage points for a single example. Two equally weighted opposite ranks give 3.36 points. These are discrepancies from a finite bank mean. They do not measure error against actual outcomes.

The original [IST plan](../../tools/evidence/EXPOSURE_COHORT_STROKE_PLAN.md), [training amendment](../../tools/evidence/EXPOSURE_COHORT_STROKE_LOCK.md) and [evaluation](../../tools/evidence/EXPOSURE_COHORT_STROKE.md) describe a hospital split. The later masking and selection analyses are exploratory. The [SUPPORT2 plan](proofs/support-plan.md) was written locally before downloading the cohort for this analysis. It is not a public preregistration. The SUPPORT2 primary endpoint comparison used the logistic model. The optimization analyses were added later. The second cohort tests a design with newly fitted models, with no claim of external validation of the stroke predictor.

## Data, attribution and scope

- Sandercock, Niewada and Czlonkowska, [International Stroke Trial database, version 2](https://doi.org/10.7488/ds/104), University of Edinburgh, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). We generated the analysis split, candidate profiles, forecasts and derived summaries.
- Frank Harrell, [SUPPORT2, UCI Machine Learning Repository, dataset 880](https://archive.ics.uci.edu/dataset/880/support2), based on the SUPPORT study. The broader [ICPSR archive](https://doi.org/10.3886/ICPSR02957.v2) is credited to William Knaus and Joanne Lynn. We used the UCI CSV, with no additional HELP records. Follow the original sources' terms and acknowledgment instructions.
- The display rules use classical antithetic variates ([Hammersley and Morton, 1956](https://doi.org/10.1017/S0305004100031455)) and a two-point decomposition of a centered probability law ([Pinelis, 2009](https://doi.org/10.1214/EJP.v14-633)). The clinical comparisons are retrospective. The toolkit has no approved use in clinical care or trial design.

The [MIT license](LICENSE) covers the new experiment software and accompanying code documentation in this directory only. It does not relicense the host project, data, results, model artifacts, third-party assets, screenshots or paper. Do not infer a data redistribution license from public access to an archive.

To cite this software, credit Human World Model experiment contributors, *Scenario selection for virtual patient forecasts*, 2027, and include the repository URL and the exact commit from `git rev-parse HEAD`. Cite the original study sources separately when using their results.

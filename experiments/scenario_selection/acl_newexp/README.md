# Virtual patient selection · CPU replication and extensions

Three exploratory studies on public historical cohorts. All results in this archive are aggregates. No source patient files, donor examples, fitted parameters or per-person outputs are distributed. Do not use these analyses for clinical decisions. The code is a standalone extension that reads an unmodified checkout of Human World Model.

## Start here

Open [the four-page report](selection_results.pdf). From the repository root, run `python3 experiments/scenario_selection/acl_newexp/verify.py` to check arithmetic and consistency using only the standard library and [committed aggregates](results/). This does not refit the models. Run without `-O`.

1. **Compare with records.** In IST, selecting the case nearest to mean risk raised the mean absolute prevalence error from 1.14 to 6.15 percentage points. The direction held for 12 of 14 findings. See [IST](results/error_ist_731421.csv) and [SUPPORT2](results/error_support_ridge.csv).
2. **Separate the outcomes.** Both weighted pairs reproduce the composite forecast exactly. Sorted had lower pooled prevalence error than Anchor in IST, yet a larger RMS deviation in predicted mortality from the full bank (7.59 vs 6.45 pp). See [exact comparisons](results/exact_731421.csv) and [risk windows](results/bands_731421.csv).
3. **Vary the observed fields.** [Progressive disclosure](results/stages_731421.csv) improved outcome prediction. When only CT was hidden, [exact enumeration](results/ct_mechanism.csv) gave 32.17% mean probability of a visible infarct and 99.49% selected. The recorded rate was 31.83% across the full cohort. This post hoc result depends on the three-state CT encoding.

These experiments use a structured stroke simulator and matched donors. They do not test LLM generations, clinician behavior or patient benefit. Some underlying rates reproduce the parent study. The additional analyses compare errors and outcome components, vary the known fields and isolate the CT selection mechanism.

## Reproduce

From the root of the branch checkout, run the following in a shell with Python 3.12. This copies the scripts into a fresh temporary working directory outside the checkout, so inputs and new results stay separate from tracked files. Keep this directory private. The numerical analyses use only CPU.

```bash
work=$(mktemp -d) || exit 1
cp experiments/scenario_selection/acl_newexp/*.py "$work/"
cd "$work" || exit 1
pwd
git clone https://github.com/yj-yu/human-worldmodel.git hwm
git -C hwm checkout --detach 9fdc885bfae3ac7c23227e28395c909dd0662255
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r hwm/experiments/scenario_selection/requirements.txt
mkdir -m 700 private
PYTHONPATH=hwm/src:hwm python -m tools.evidence.cohort_stroke_source private --download
curl --fail --location https://archive.ics.uci.edu/static/public/880/data.csv --output private/support.csv
python run.py support --repo hwm --data private
python run.py ct --repo hwm --data private
for s in 731421 4753802; do
  for analysis in stages bands exact; do
    python run.py "$analysis" --seed "$s" --repo hwm --data private
  done
done
python verify.py
python figures.py
```

Existing verified input files named IST_corrected.csv and support.csv can be reused. If a source URL changes use the same original release. Run the scripts without Python optimization. This run used Python 3.12.16, NumPy 2.5.5, SciPy 1.18.1 and scikit-learn 1.10.0. The SUPPORT2 reference uses Python 3.12.14. All ten numerical digests and every other SUPPORT2 lock field agreed. The script allows a Python version metadata difference only. IST is checked by upstream ist_pairs.prepared, including the masked forecast fingerprint, model, split, original data and plan. The pipeline uses the frozen IST fit and refits SUPPORT2. The second IST seed resamples candidates for the same people, not a new test cohort.

## 1 · Amplification or correction

Start with 6,051 evaluable IST records in 143 held hospital identifiers and 2,907 SUPPORT2 stays. For each person the IST simulator completes 256 records given age and recorded sex. Outcome scores also condition on assigned trial arms. SUPPORT2 uses a bank of the 128 nearest training donors in age with matching recorded sex. Each donor contributes the other fields jointly. The original study used a logistic model (ridge) and a boosted tree sensitivity model (tree).

Policies use the same candidate bank. Uniform (bank) averages all candidates. Nearest minimizes absolute deviation from the mean predicted risk. Consensus minimizes Hamming loss on the candidate indicators. Under SUPPORT2 this picks a modal diagnosis. Band rules distribute probability uniformly inside the stated radius, defaulting to nearest. Anchor and sorted preserve the mean forecast on every weighted draw. All frequencies count visible positions equally, integrating over randomization and ties rather than drawing once. Opposite ranks have the same expected slot frequencies as uniform.

For each feature, let r, g and s denote the pooled recorded, bank and displayed fractions. The error change in percentage points is 100 × (|s−r| − |g−r|). Positive means farther from recorded prevalence. For IST, average over the study's 14 single indicators excluding age and sex. For SUPPORT2 use half the sum across eight diagnoses (TV × 100). These are pooled frequencies. A smaller error at the cohort level does not establish correct conditional probabilities for each person.

- error_*.csv gives the bank and policy errors relative to records and the distance to the bank. estimate, lo, hi refer to the change in error relative to the bank. Counts of closer and farther features are descriptive.
- fields_*.csv gives signed errors and the change in absolute error on each individual finding, before any TV scaling.
- contrasts_*.csv gives direct paired differences in error between rules.

## 2 · Clinical information lost at a nearly fixed composite forecast

In bands_*.csv the radius is measured from each record's own mean risk of death or dependence at six months. Two candidates in a ±1 pp window may differ by up to 2 pp in the composite. Include a bank in dispersion analyses only if at least two candidates are eligible. Coverage and counts include every bank. Each eligible bank has equal weight regardless of how many pairs it contains. Within a bank the pair summaries enumerate distinct candidate indices uniformly without replacement. Identical profiles at different indices remain eligible.

- Mortality sums early and later death. The five mutually exclusive outcomes are early death, later death, dependence, incomplete recovery and full recovery. All are predictions.
- Range is maximum minus minimum within each bank. The threshold statistic bank_mortality_range_ge10_pct asks if any pair differs by at least 10 pp. pair_mortality_gap_ge10_pct measures how often a uniform pair does so. The 10 and 20 pp cutoffs are illustrative. Candidate counts change with radius, so changes in ranges across bands reflect both count and tolerance.
- TV uses half the L1 distance between five-state probability vectors, scaled by 100. Clinical disagreement is the percentage of 14 indicators that differ within a pair. The means and quartiles summarize per-bank statistics. A percentile of bank averages is not a percentile of pooled pairs.
- exact_*.csv separately tests anchor and sorted weighted pairs without any tolerance. It integrates over each rule's pair probabilities. For each endpoint it reports the square root of the mean squared difference between the weighted pair prediction and the full bank mean, in pp. The five-state TV is averaged across pairs and banks. Changes in RMS are computed after taking square roots. These are discrepancies from model averages, not observed prognostic errors. Composite exactness forces the death and dependence deviations to have equal magnitude and opposite sign.

## 3 · Information availability

The stages calculation pairs identical PCG64 random slots across six progressively longer prefixes. Recorded unknown codes stay observed. The original test population and outcome target stay fixed. Stage order follows the model factorization and is not a clinical timeline.

| stage | Known fields | Added information |
|---|---:|---|
| age_sex | 2 | Age and recorded sex |
| history | 8 | Waking, delay, atrial fibrillation, prior aspirin and heparin, systolic blood pressure |
| alertness | 9 | Consciousness |
| motor | 12 | Face, arm and leg |
| other_deficits | 17 | Language, visual field, spatial, posterior and other deficits |
| scan | 18 | CT code |

Use common4 (language, visual field, spatial, visible CT infarct) for stages 1–4 and CT for stages 1–5. The remaining set changes between stages and is descriptive only. Stage 6 has no unobserved fields. It has a Brier score but no meaningful hidden-feature comparison. The 14 evaluated indicators differ from 16 completed fields because some fields are omitted and facial assessment contributes two indicators.

- stages_*.csv reports estimates and pointwise 95% intervals. outcome_Brier uses the finite bank mean for bank and the exact weighted pairs. For a single selected case it integrates squared outcome error over the selection distribution. Outcome is actual death or dependence. mean_risk_SD_pp describes within-bank variability. bank_pair_disagreement_pct is the probability of opposite indicator values under two independent uniform draws with replacement, averaged over the subset.
- within_abs_shift_pp first computes per-person absolute differences in expected slot and bank frequencies, then averages over records and fields. pooled_abs_shift_pp takes absolute values after pooling over records. observed_MAE_pp compares pooled slot rates with recorded rates. The two aggregation orders can give different trends.
- stage_changes_*.csv gives within-policy change from the age/sex prefix (vs=age_sex), or a paired difference between policies at the same stage. stage_fields_*.csv reports each remaining feature. Its estimate is the signed pooled shift from bank to display.

## Statistical scope

All intervals are paired percentile bootstrap intervals with 4,000 replicates. Resample hospital identifiers in IST, participants in SUPPORT2. Recalculate pooled errors, contrasts, eligible denominators and RMS transformations in each replicate. The intervals are conditional on the split, fitted models and realized banks. They are pointwise and exploratory, with no correction for multiple comparisons. Nonlinear absolute errors can have bootstrap bias near zero. Neither model calibration for current patients nor human responses were tested. All analysis choices were made after inspecting the original findings.

## Attribution

- Human World Model experiment contributors (2027), [Scenario selection for virtual patient forecasts](https://github.com/yj-yu/human-worldmodel/tree/9fdc885bfae3ac7c23227e28395c909dd0662255/experiments/scenario_selection).
- Sandercock, Niewada and Czlonkowska, [International Stroke Trial database version 2](https://doi.org/10.7488/ds/104), University of Edinburgh, ODC-By 1.0. Human World Model created the split and fitted simulator. This extension computes new aggregate selection comparisons.
- Frank Harrell, [SUPPORT2](https://archive.ics.uci.edu/dataset/880/support2), UCI Machine Learning Repository. The underlying SUPPORT study is credited to William Knaus, Joanne Lynn and collaborators. The UCI CSV is used without additional HELP records.
- This is a working replication package with identifying project links. Prepare an anonymized version before submitting for double-blind review.

## CT mechanism check

The large shift with 17 observed fields motivated a post hoc analytic check. In ct_mechanism.csv, each final-stage conditional probability comes from the frozen sequential regression, with all three categories checked using the generator at the midpoint of each probability interval. The risk model is evaluated on all three and the selector chooses the category closest to the exact probability-weighted composite mean. There is no Monte Carlo approximation here. The encoded categories are no CT, CT with no visible infarct and CT with visible infarct. The 31.83% recorded figure uses all 6,051 people as denominator. The subgroup with CT performed has 4,010 people. Within exactly those people we compare hiding the entire CT code with disclosing scan acquisition alone and renormalizing the two scanned probabilities. For two distinct risks, nearest-to-mean selects the higher-probability code. The treatment arms and remaining findings stay fixed. change_in_nearest_pct and change_in_shift_pct are differences in percentage points. These comparisons describe model scores, not a medical effect of ordering imaging. Risk rankings are specific to this model and feature coding.

## Report and figures

figures.py regenerates the English report and four vector graphics from the CSVs. Its prose summarizes these specific runs. Recheck the text before using it for any other analysis. The report uses 731421 and the logistic SUPPORT2 fit unless stated otherwise. The second seed and tree model are sensitivity checks. No LLM, external inference service or GPU is used.

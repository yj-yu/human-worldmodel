# Two blood and recovery models on the same observations

This is a retrospective model comparison with **known human targets**.
The [reconciliation](EXPOSURE_RECONCILE.md), [food results](EXPOSURE_TAIL_TEST.md)
and [interaction curves](EXPOSURE_PAIRED.md) are already public. We use
the same group observations as before, some originally curated by the
authors of the comparison model. There is no new group here. This record
precedes running their model locally. It follows inspection of their
equations, calibration split, publication, software and simulation settings.
Do not change either model to win this comparison.

## Published comparison

Use J. Alejandro, M. Elias, M. Babaeva and M. König's [empagliflozin
model](https://doi.org/10.5281/zenodo.18480677), [release 0.6.0](https://github.com/matthiaskoenig/empagliflozin-model/tree/14369f425c66c87e1a65e0aca561edc35fb839ea)
from October 2026. Their model and documentation are under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), code
under MIT. Check the release manifest against a fixed digest and each
input against its entry. Use the flat SBML file, historical study
settings and units as released. No execution of downloaded scripts.
Leave model and source inputs outside our repository. Publish numerical
comparisons with attribution and the same data terms. The earlier
preprint is background, not a specification of this later version.

Use the venous plasma concentration in mmol/L times 1,000 times the
model molecular mass (450.909 g/mol) to obtain ng/mL. Use the urinary
amount of parent in mmol times 450.909 mg/mmol divided by the nominal
mg and times 100. Do not substitute total drug-related material,
glucose, or a spot concentration. Recompute at tighter solver tolerances
and flag discrepancies above 0.01 ng/mL or 0.001 percentage point.
Check the initial state, nonnegativity, monotonicity of cumulative
parent and conservation where a full set of drug species is available.
Check against the authors' own plots if their curves can be identified.

## Comparisons fixed before running

1. Primary group set is the same six impaired renal groups as
   [before](EXPOSURE_RECONCILE.md), 23 positive group plasma means after
   the first day and six 96 h percentages of unchanged parent. Define
   the **no-draw** HWM comparator as the narrow prior of the regional
   model before conditioning, using equal fasted profile weights and
   order 3 Gaussian quadrature in its four log variables, with the
   g^(1/3) power adjustment. Also report proportional partition, learned
   across these studies. Check quadrature at order 5. Neither published
   circulation model receives the test group's plasma or recovery result
   as an input here. Covariates, development sets and parameter freedom
   differ. Compare with both the original and combined *conditional*
   results from the [refined archive](exposure_reconcile_refined.json)
   separately. They see draws from the very group being scored.
2. For each no-draw comparator multiply the post-day-one plasma profile
   by observed / predicted plasma at 24 h. Score at the same targets.
   This isolates scale from shape in the tail. This descriptive
   normalization does not change recovery and is not a full mass path.
   Also report changes in observed and predicted decline over
   24–36 and 36–48 h in the severe groups. Do not select a correction
   by group after seeing the target.
3. Compare the **ratio of means** with and without each of gemfibrozil,
   single rifampicin, probenecid and verapamil on the two matching late
   draws per pair. Use the released partner factors and their verapamil
   no-effect scenario. Compare to a constant ratio of 1, to carrying
   the 23/24 h observed ratio and to the model ratio anchored there.
   Include the prior HWM estimates with observations in both arms as
   context. Use exp(mean absolute log ratio error) within a pair and
   equal partner weights for the pooled factor. Keep 47 h for the fed
   pair, and the two existing control reads for the 10 mg experiments.
4. As descriptive context include all matched adult single-event
   profiles in [the prior series](EXPOSURE_MONITOR.md) with directly
   encoded settings. Keep meal, hepatic, renal and interaction groups
   identifiable. Match the nominal fast in Li to the published model's
   fed interpretation and disclose that assumption. Omit the redundant
   shared average and Zhao, whose release settings encode repeated events.
   Include the earlier plasma times separately. Do not pool new endpoints
   with the primary comparison. Inspect the largest misses.

Plasma results are observation-weighted within a curve, group-weighted
within study, then equally study-weighted. Report MAE, bias (calculated
minus observed) and exp(mean absolute log error). Recovery is in
percentage points of dose. No standard errors treating points as
independent. Disclose calibration overlap and record each failure. No
change to clinical or simulation defaults follows from these rankings.

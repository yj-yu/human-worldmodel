# What does an oral exposure model predict outside its first trial?

A retrospective experiment with an approved, small-molecule reference
and adult trial summaries. This is a software development record. It
is public before fitting or evaluating the held-out arrays. I have read
the training paper's tables, source abstracts (including the direction
and size of the Egypt crossover differences), trial designs, headers
and some qualitative results. The direction of several well-known
interactions is public in labeling. No claim of prospective blinding.
Save all departures, exclusions and disappointing comparisons.

## Reference case and hypotheses

Follow **empagliflozin** from an oral input to plasma, reversible
distribution, removal of the parent and altered glucose recovery in the
proximal tubule. Total drug in plasma, active parent recovered in urine
and glucose mass in urine are three distinct quantities. Urinary glucose
is a short-term mechanistic endpoint. These sources cannot establish
long-term glucose lowering, organ protection, safety, interactions of
new molecules or the right treatment for any person.

1. Does reversible exchange improve the plasma *time course* over a
   one-compartment oral model trained on the same study? It could improve
   the tail and hurt the peak. Compare Cmax and AUC separately, also
   against straight dose proportionality.
2. Does integrating saturable loss of glucose recovery against plasma
   exposure improve **absolute** urinary glucose estimates beyond a
   function of oral dose alone? Can it recover timing and duration?
3. Which published perturbations of exposure can be reconciled with
   changes in parent renal removal alone? How well does a mechanism
   inferred from AUC recover a different endpoint, Cmax?
4. Given additional flow and binding assumptions, how different can
   local organ histories look even when plasma agrees? Conserve drug
   mass and blood flow. Never treat the additional curves as measurements.

## Train and lock

Use [Sarashina et al.](https://doi.org/10.2133/dmpk.dmpk-12-rg-082),
healthy Japanese adults, **1, 5, 10, 25 and 100 mg**, single fasted
administration, six per active group. Keep historical high-dose arms
in the retrospective research tests only. Exclude the separate glucose
challenge arm. Check sampling conditions and timing against Methods.
The placebo row supplies a background for the urine endpoint.
Use Figure 1 for plasma time if legible, Tables 3 and 4 for summaries.
Keep an independent record of how marker positions, units and means
are interpreted. Preserve stable source identifiers and checksums.
No source images or individual clinical records in the app or git.

* Fit nonnegative oral input with lag to one compartment and to two
  exchanging compartments. Use apparent volumes and clearances,
  shared across doses, linear parent loss. Estimate the identifiable
  fraction of oral input recovered unchanged from fe0–72. Concentrations
  in ng/mL use the molecular mass of the **parent**. Summaries of
  individuals' maxima and the maximum of a mean curve need not agree.
  Give the concentration trajectory, peak, AUC and terminal decline
  explicit weight, record the loss, compare residuals and repeat for
  extraction uncertainty. Check AUC against dose divided by apparent
  clearance. The dose-only PK rule uses the median per-mg Cmax and
  AUC in Table 3. Select the exchanging model as the primary forecast
  before testing.
* For a separate calibration, use **only NCT01451775**. Set a common
  exposure factor from the fasted 10 and 25 mg AUC geometric means.
  Use the 25 mg fed/fasted AUC and Cmax ratios to change relative
  absorption extent and rate. Report the original Japanese fit in
  parallel, even if the transfer calibration is worse. Do not tune
  prior physiology to test arms. An observed food effect is specific
  to the reference meal.
* Fit a saturable response to instantaneous circulating parent
  concentration, multiplied by available filtered glucose. Use 100 mL/min
  and the shared placebo AUEC0–24 divided by 24 as reference assumptions.
  Learn the ceiling, half-response concentration and Hill shape using
  only Ae0–24 and Ae0–72 (subtract respective placebo means). Compare
  with a two-parameter Emax fit on dose and Ae0–24 only. Test stability
  by leaving one dose out. Model glucose and parent losses separately.
  Do not infer transporter occupancy or insulin sensitivity from UGE.

## Checks in distinct trials

Record the trained parameters before running the held-out comparisons.
Use one vote per study by first averaging errors over its eligible arms.
For positive peaks and AUC use exp(mean absolute log ratio), so 1 is
perfect. Report signed ratios and percent errors as well. Compare
terminal half-life and Tmax where matched. The test for time-course
improvement is lower mean absolute log error on published positive
quantifiable samples at or after 0.5 h, equally weighted within arm,
and lower peak-normalized absolute error over all sample times.
An aggregate advantage does not guarantee accuracy in a new study.

* **Fasted single-dose monotherapy.** Primary registry set
  NCT01242176 (final formulation), NCT01301742, NCT01634100 and
  NCT01304329 (standalone arms). NCT01276301 labels Cmax in nmol,
  so retain its AUC and show its Cmax only as an explicit sensitivity
  if using nmol/L. Independent journal reports PMC10377562 (reference),
  PMC8879246 (fasted reference), PMC5451423, PMC8167502 (two periods,
  check fasting), PMC12988607 (fasted). Check for duplicate trials and
  distinguish food conditions. Use PMC12988607 Table 2 as the paired
  fasted/fed **time series** test. Additional fed reference arms,
  Egyptian timing differences and repeated administrations get separate
  rows. If an arm is unmatchable or has materially different conditions,
  give the reason before reporting sensitivity results.
* **Glucose.** Report observed minus predicted mass and absolute error
  in grams. Compare 24 h excretion in the two periods in PMC8167502 and
  dose means available from the separate healthy Seman trial
  (PMID 27121669, as summarized in PMC3927118). Restrict the latter
  comparison to 0.5–100 mg. Do not convert a spot urinary concentration
  to mass. Check time windows before using an interval or a cumulative
  measure. A positive transfer finding requires lower study-balanced
  error than the dose-only rule and improvement in more than one study.
  Report interval, delayed and high-dose checks separately. Keep
  NCT01111318 healthy subgroup (96 h), type 2 diabetes (NCT01316341),
  renal impairment (NCT01581658, NCT01907113) separate as stress tests.
  Do not pool changes from baseline with absolute mass. If missing
  glucose or filtration rates force an assumed range, show sensitivity,
  not an individual forecast. Exclude minors and dialysis projections.
* **Interactions.** Use within-trial paired arm-summary ratios for
  empagliflozin with verapamil, simvastatin, gemfibrozil, rifampicin
  (the trial's single-dose schedule), probenecid, ramipril and warfarin
  (NCT01276301, NCT01304329, NCT01301742, NCT01634100, NCT01284621,
  NCT01111331). Separate repeated from single administration. Preserve
  reported estimands and any uncertainty in the summaries. Check the
  renal-only upper bound on relative AUC under assumed absorption and
  loss fractions. Then reveal AUC ratios only. Predict Cmax ratios
  assuming a change in effective input alone or total clearance alone.
  Compare both with a no-effect ratio of 1. These are conditional
  diagnostic tests. Changes in absorption, first pass, binding, and
  clearance are partly confounded. Quantify infeasible parameter values,
  residuals and alternatives, including sensitivity to unknown absolute
  availability. Never multiply unrelated pair effects for a cocktail.

## Beyond the primary comparisons

A second, flow-based simulation can test pulmonary mixing, blood and
plasma partition, tissue uptake, transit times, portal input and renal
clearance. Specify the physiological constraints and training data
before testing its incremental predictive value. Plasma and pooled urine
alone cannot identify unique organ kinetics. Check mass and flow at every
step and compare numerical integration against an independent solution.
Explicitly label any added study or model after this lock as exploratory
or set aside a further untouched test set. Use trial-level dispersion
for scenario sensitivity only. Sampling synthetic subjects does not
increase the original effective sample size.

Expose the experiment in the browser with reproducible parameters and
ledger checks. A manually entered candidate requires quantitative PK
and response inputs with units. No implicit inference of potency, organ
distribution, contraindications or treatment effect from a formula,
ingredient list, brand name, similarity or text prompt. Separate
calibrated, transported, assumed and unsupported results. Keep amounts
as research conditions, with no individualized dose choice or advice.

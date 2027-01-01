# Forecast a paired oral profile from the first two hours

This is a retrospective, conditional prediction study of empagliflozin
**group means**. It is a test of a mechanistic model under sparse
sampling. It will not assign dosing rules, infer individual response,
identify a specific inhibited transporter from a curve, or predict a
new drug from a name or ingredient list.

## What is already known

* Development data include [Macha et al. 2014](https://pubmed.ncbi.nlm.nih.gov/24491572/)
  (gemfibrozil, single rifampicin, probenecid) and
  [Macha et al. 2013](https://pubmed.ncbi.nlm.nih.gov/23497760/)
  (verapamil). All later values have been seen. Rifampicin
  and probenecid in NCT01634100 share a control, read from two panels. Use the paired
  reads from [the original comparison](EXPOSURE_PAIRED.md) and report
  them separately. The four comparisons concern just three studies.
  Interaction coefficients in the published PBPK model are informed
  by those interactions.
* Additional challenge: [Sheng et al. 2026](https://doi.org/10.2147/dddt.s588573),
  NCT05681273, Group A, standard meal. The Day 1 empagliflozin control
  curve, Day 10 versus Day 1 **peak and area summaries** and the figure
  have been used or seen before ([forward checks](EXPOSURE_FORWARD.md)).
  We have not digitized or scored the later co-administration series.
  Freeze this plan before extracting its points. Use early pixels from
  Figure 2a only, through 2 hours, to build a locked file of forecasts
  for *all* positive scheduled hours. Commit code and numbers before
  reading the later marker centers. Verify the forecast hash at scoring.
  This numerical holdback does not make the original publication unseen.
* A change in exposure magnitude and a change in peak timing can be
  confounded with distribution. See [PMID 38740464](https://pubmed.ncbi.nlm.nih.gov/38740464/),
  [PMID 33880760](https://pubmed.ncbi.nlm.nih.gov/33880760/) and
  [PMID 23940010](https://pubmed.ncbi.nlm.nih.gov/23940010/). Different
  substrates, routes and populations prevent transferring quantitative
  effects. No PET-derived coefficient will be used.

## Measurements and barriers

Use each ratio of partner-arm to control-arm mean concentrations at
matched times. No registry summary, measured AUC, later sample, individual
record, later control or other trial's fit enters estimation. Do not
convert one-sided 71/72 h follow-up into an observed ratio. No interpolation
of missing observations. Avoid treating times as independent participants.

For Figure 2a use the existing registered raster (PDF SHA-256 recorded
in `exposure_profiles.py`, embedded object 74). Time = (x−410.5)/32.13
hours and log10 concentration = (1709−y)/513.9 in ng/mL. Confirm marker
identity and alignment against the caption, legend and Day 1 control.
Limit access during the first read to times through 2 h plus a marker
margin and non-data legend areas. Use the center of each mean marker.
If obscured, use symmetric ends of the corresponding SD bar **in linear
concentration units** only if both ends are distinct, and flag it.
Skip ambiguous or censored points and document them. Do not impute
missing means from the model. Require at least three early, three
intermediate and two terminal ratios to score the challenge. Otherwise
report extraction limits. Propagate ±6-pixel coherent shifts of each
arm's early and future readings separately in all 3⁴ combinations.

## Physics and alternatives

Use the [31-state network](EXPOSURE_CIRCULATION.md). Preserve inputs,
blood flows, binding, renal rates, metabolism and all mass sinks.
For rifampicin use [the external transient trajectory](EXPOSURE_TRANSIENT.md)
with K = 3.29 μM. The released constant 0.35 is a sensitivity comparison.
For the three other known pairs retain their released arm settings.
For Sheng use the same neutral fed control network in both arms
(`gem0` for the fed template, scaled to the paper's 10 mg input). This
approximates a standard meal with the available fed kinetics. It assumes
no prior chiglitazar adjustment. Compare only within-study ratios against
the new observations. Absolute concentrations are secondary diagnostics.

Fit on **all positive matched times at or before 2 h**. Only change the
partner arm. Use log parameters centered at zero. Each factor multiplies
a fixed transfer rate with a matching change on the outgoing diagonal.

1. Reference, unchanged from the specified mechanism. Also compare unit
   ratio and a constant ratio equal to the last observed early ratio.
2. Entry only. Scale the lumen-to-gut fraction by f, preserving the
   total lumen exit rate by sending the balance to intestinal transit.
   In this linear network the plasma effect is a magnitude change.
   f ∈ [2/3, 3/2]. It is an effective split and cannot establish absolute
   oral bioavailability.
3. Timing only. Multiply dissolution and both lumen exits by s,
   s ∈ [1/2, 2]. Move the arrival of drug without scaling the total
   entry fraction.
4. **Primary**: timing and distribution. Alongside s, vary the influx
   from rest plasma into the reversible faster extra-vascular remainder
   by q ∈ [1/2, 2]. Keep the return rate and the deep pool unchanged.
   This changes the equilibrium tissue-to-plasma amount ratio. It is
   a phenomenological sensitivity in a lumped pool. It cannot localize
   uptake in an organ or establish a binding mechanism.
5. Timing and entry, s and f. Use as a competing explanation. Do not
   fit all three factors together.

Minimize the sum of squared log ratio residuals divided by 0.15² plus
the sum of squared log parameters divided by the respective scale
squared (s 0.35, q 0.35, f 0.18). These are stabilizing penalties chosen
for this test, not trial-derived uncertainty or population priors.
Start at the unchanged model. Use bounded optimization and verify a second
start and independent forward solver. Report boundary hits. Compare
constant and dynamic reference calculations against archived results,
check mass, nonnegativity, convergence and the exact linear entry rule.
Use no target-informed selection of parameters, methods or windows.

## Endpoints and decision

Intermediate hours are strictly later than 2 through 12 h. Terminal
hours are all paired draws after 12 h, including 23/24 h. Report
exp(mean |ln(prediction / observation)|) per pair and window, plus
ratio MAE and signed log bias. Development summary first averages
log errors per window, then equally weights studies (average both
NCT01634100 comparisons before averaging the three studies). Keep
Sheng separate. The unit and last-ratio rules are deliberately simple.

The primary rule has to beat the mechanistic reference and entry-only
in **both windows** in the three-study summary and in the separate
challenge. Report failures vs all simpler rules, each pair and the
81 reading scenarios. Inspect the known rifampicin peak discrepancy
and late ratio error. The peak uses early draws and is descriptive.
Compare 0–240 h simulated AUC and peak ratios to available published
adjusted ratios as context. Omit verapamil's disputed peak. No use of
trial confidence limits as prediction intervals. No reuse of measured
samples in a claimed forecast. Report competing predictions even if
timing or distribution fails. No default treatment change.

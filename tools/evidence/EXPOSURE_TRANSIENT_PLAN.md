# Can transient hepatic inhibition explain the single-rifampicin profile?

Retrospective mechanism test. The [clinical curves](EXPOSURE_PAIRED.md),
[peak discrepancy](EXPOSURE_BALANCE.md), [fixed-factor simulation](EXPOSURE_EXTERNAL.md)
and outcomes are known. We inspected the concentration record of
rifampicin in other studies and the equations of the released model
before this record. This record precedes simulating the new time
dependence and the hepatic ceiling. No selection among the time
functions based on the response. These are adult group diagnostics,
unsuitable for estimating a dose or an individual's response.

## Hold fixed

Use [the same pinned whole-body model](EXPOSURE_EXTERNAL_PLAN.md),
10 mg oral parent and parameters of the single simultaneous treatment
in [Macha et al.](https://pubmed.ncbi.nlm.nih.gov/24491572/).
No chronic induction, covariate changes, change in other clearances,
urinary input or change in absorption. The clock starts at the joint
oral event. The model's `LI__f_oatp` scales one effective **loss of
liver plasma parent to glucuronide**. It does not resolve hepatocyte
influx and efflux. Test the following activities relative to control.

* Control 1, release 0.35, extreme 0. Zero sets an upper bound on the
  attainable parent at any time if all other routes are unchanged and
  the activity remains nonnegative. Confirm the order over time.
* **Primary change.** Replace 0.35 by K/(K+I(t)), using the apparent
  total-plasma K of 3.29 µM and the 600 mg oral total-plasma profile
  from [Mori et al.](https://doi.org/10.1002/cpt.1695), Figure 1
  (8 volunteers also receiving a probe cocktail). Use the main linear
  panel, baseline zero, linear interpolation at 0.5, 1, 2, 4, 8, 12
  and 24 h and exponential extrapolation at the 12–24 h log slope.
  Check with its log inset and 0–24 h area (reported 141 µM·h).
  The size and timing of the interaction in this model do not depend
  on the empagliflozin readings. This K is a probe assumption.
* **Sensitivity.** Use the same series with log-linear decline after
  its peak, with the inset values, and with an amplitude that would
  produce a minimum activity of 0.35. Replace K by 0.17/0.11 µM and
  the two analogous perturbed values using 0.12 or 0.22. This is
  deliberately a transfer test using [Kanacher et al.](https://doi.org/10.3389/fphar.2026.1828033)
  on coproporphyrin I with a different study's [free fraction](https://doi.org/10.1002/cpt.983).
  Include total-plasma 1.15 and 2.23 µM from that latter work. As a
  second time course, use the reference male, centered-covariate,
  lagged zero-order one-space parameters from
  [Table 1](https://pubmed.ncbi.nlm.nih.gov/35652251/) before random
  effects, first with 3.29 and then with that model's 0.345 µM.
  No choice of which estimate is correct for empagliflozin.
  No distribution of K or joint confidence interval implied.

## What would count

1. Compare the **ratio of arithmetic group means** at each observed
   time in the 10 mg pair (rif/rif0), first day and later separately,
   using the existing 0.3, 0.6 h clock. Score exp(mean absolute log
   error), with equal draws within each window. Report arm errors in
   ng/mL. Test late shape by multiplying model ratios by observed
   over modeled at 24 h. Compare with carrying the 24 h ratio. Repeat
   with the other digitization of the control, its average with the
   primary, and with 20 and 40 minutes as specified in the registry.
2. Include the [registry](https://clinicaltrials.gov/study/NCT01634100)
   geometric-mean ratios for measured maximum and AUC to infinity,
   their intervals and the timing in FDA NDA 204629 review, p 98.
   Use the registry sample times for the observed maximum proxy.
   Also show the continuous peak approximation and integrate to 240 h,
   checking residual area, step refinement and conservation. A single
   deterministic path and a geometric mean are different quantities.
   Do not score an estimated mean time course against an unreported
   urine collection.
3. Call the time change an improvement across endpoints only if it
   lowers error vs constant 0.35 on **both** ratio windows, and
   does not increase absolute log error on either registry point.
   Report tradeoffs even on failure, including departures from control
   and from last-value carry. The complete-inhibition bound concerns
   this model structure only. Exclude claims of mechanism, dose,
   individual accuracy or performance in future trials.

Release the independent implementation, reproducible calculations,
comparative numerical results and terms. Keep article files and
the referenced SBML outside the repository.

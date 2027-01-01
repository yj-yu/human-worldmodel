# How much can transient hepatic inhibition explain?

[Plan dde589e6](EXPOSURE_TRANSIENT_PLAN.md) · [Code](exposure_transient.py) ·
[Scores](exposure_transient.json) · [Parent paths and fluxes](exposure_transient_profiles.json) ·
[Fixed activity comparison](EXPOSURE_EXTERNAL.md)

**A single change failed our all-endpoint criterion.** With the shape of
a single rifampicin exposure measured in a different group, errors fell
on both early and late empagliflozin ratios in an existing whole-body
model. The error on total exposure grew. Even shutting off that hepatic
loss for the entire simulation produced a peak ratio of only **1.132**,
well below the trial summary **1.751**. This points to a structural limit
of this explanation in this model. It is not evidence of the effect of
changing a prescription. No clinical or world default has changed.

## Targets and outputs

This is one previously inspected, open-label crossover study of adults,
[1245.83](https://clinicaltrials.gov/study/NCT01634100), reported by
[Macha et al.](https://pubmed.ncbi.nlm.nih.gov/24491572/) and reviewed
in the FDA's NDA 204629 clinical pharmacology report, pp 98–99.
Historical conditions were a single 10 mg oral empagliflozin event,
alone or with one 600 mg oral rifampicin event. The FDA table counts
18 entered and 16 completed. The registry, article and the FDA report
are not independent replications. The probe population below is separate.
Do not extrapolate from this protocol to repeated rifampicin, chronic
induction, another compound, an individual or a clinical outcome.

A ratio at a time is the co-exposed mean divided by the control mean
there. Factor = exp(mean |ln(prediction / observation)|), best = 1,
with equal draws within 0.3–24 h (12 times) or 36–48 h (two times).
The two other columns are predictions of the ratio of sampled maxima
and the ratio of AUC approximations. Their trial comparators are adjusted
geometric mean ratios with marginal 90% intervals, which can differ from
ratios of summaries of mean curves. A single deterministic trajectory
does not reproduce individual variability or provide a confidence test.

| Hepatic activity | First-day factor | Later factor | Peak ratio | Area ratio |
|---|---:|---:|---:|---:|
| Registry | — | — | 1.7514 [1.6014, 1.9156] | 1.3520 [1.2958, 1.4106] |
| Unchanged | 1.5133 | 1.0198 | 1.0000 | 1.0000 |
| Released constant 0.35 | 1.3956 | 1.8799 | 1.0784 | 1.3454 |
| External time course | 1.3544 | 1.3961 | 1.1052 | 1.2832 |
| Zero activity | 1.3817 | 2.7555 | 1.1323 | 1.6528 |

* The **co-exposed arm** MAE fell from 45.54 to 43.42 ng/mL in the
  first day and from 5.06 to 3.39 later. The unchanged control arm's
  corresponding errors were 10.92 and 1.98. A good ratio need not imply
  good concentrations. The simple ratio 1 had smaller late errors.
* The primary change improved the first day, later and sampled peak
  errors, and **worsened** the area error. The release was close on area
  despite missing the peak and the tail in opposite directions. The 90%
  limits were not used to tune a parameter or to decide the comparison.
* The tabulated peak time in the FDA report shifted from 1.50 to 1.00 h.
  Our sampled peak shifted from 1.5 to 2.0 h. At a 30-second output
  interval the calculated peak shifted from 1.658 to 1.783 h, with a
  peak ratio of 1.106. All selected alternatives retain the same oral
  event, input rate and distribution. Unknown or changed oral input
  timing, partition, transport, and model misspecification remain
  plausible. No change of a particular process is identified.
* There are no matched rifampicin-phase urine measurements in that FDA
  summary. The adjacent probenecid results refer to a different treatment.

### Ratios and memory of prior exposure

| Hours | Observed | Constant | Transient | Maximum, hepatic loss only |
|---:|---:|---:|---:|---:|
| 0.3 | 2.380 | 1.029 | 1.025 | 1.046 |
| 1 | 1.818 | 1.059 | 1.074 | 1.093 |
| 4 | 1.305 | 1.154 | 1.199 | 1.252 |
| 8 | 1.451 | 1.288 | 1.354 | 1.490 |
| 12 | 1.411 | 1.396 | 1.436 | 1.697 |
| 24 | 0.989 | 1.583 | 1.418 | 2.094 |
| 36 | 1.000 | 1.752 | 1.371 | 2.482 |
| 48 | 0.962 | 1.940 | 1.367 | 2.942 |

By 24 h, the transient activity is back to 93.49% of control. By
48 h it is 99.97%. Earlier exposure has changed what remains in the
body. In the model's slowly exchanging pool, the control and transient
parent amounts at 24 h are 0.523 and 0.705 mg, respectively. At 48 h
they are 0.144 and 0.197 mg. Calculated venous plasma at 48 h remains
2.57 versus 3.52 ng/mL. Observed means are only 1.17 and 1.13.
Those storage amounts are internal states. No specific organ was
measured, and this pooled compartment cannot be localized anatomically.

One can multiply ratios from a path by the observed/predicted ratio
at 24 h. This descriptive adjustment **breaks the mechanistic link**
to other quantities. It lowers the two late factors to 1.1743 for
constant and 1.0274 for transient. Simply carrying the 24 h ratio gives
1.0198. Small changes to the denominator change that ranking. The same
10 mg control appears twice in the [source extraction](EXPOSURE_PAIRED.md).
Using the other trace (1.49 ng/mL at 48 h), transient with anchoring gives
1.1725 and carry 1.2148. Using the mean control gives 1.0794 and 1.1103.
The transient method's **unanchored** late factor ranges from 1.3961
to 1.5879 across these three controls. Its first-day factor changes
from 1.3544 to 1.3536 under the registry's 20 and 40 minutes in place
of the source's 0.3 and 0.6 h, using the original control. We preserved
both clocks and used the registry times to calculate the measured-peak
proxy. No 72 h empirical ratio was imputed.

## A bound that also allows nonstationary inhibition

Consider the parent amounts z in the
[pinned October 2026 model](EXPOSURE_EXTERNAL_PLAN.md), with all
parameters as set in the control. Its hepatic loss of parent is
`LI__f_oatp × f_ugt × EMP2EG_k × Vli_tissue × Cli_plasma_emp`.
It transfers material to a glucuronide. The activity multiplies an
effective loss. The equations do not separately represent entry into,
exit from and reaction within hepatocytes. All parent transfers are
linear here, with nonnegative off-diagonal terms, and there is no
feedback from conjugate or urinary glucose to parent.

Let A be the parent transfer matrix with that loss removed, e the
liver plasma coordinate and c its nonnegative rate coefficient.
Let zₐ satisfy zₐ′ = A zₐ + u − a(t) c e eᵀ zₐ, with the same
nonnegative input u and initial state. For a(t) ≥ 0,

    z₀(t) − zₐ(t) = ∫₀ᵗ exp(A(t−s)) e a(s) c eᵀ zₐ(s) ds ≥ 0.

This follows because a matrix with nonnegative off-diagonal terms
generates a nonnegative exponential, and the changing loss is diagonal.
For 0 ≤ a(t) ≤ 1 the analogous comparison with the control also
gives zₐ ≥ z₁. These inequalities extend to positive linear readouts
such as venous parent divided by its fixed compartment volume and to
their maxima on any common grid. They do **not** constrain arbitrary
alterations of tissue exchange, binding, input or another clearance.

Nine observed ratios through 6 h exceeded the zero-loss ceiling on
the original clock. Two near-unity readings fell below the control floor
at 24 and 48 h. On our fine grid the continuous peak ratio ceiling is
about 1.131. A more elaborate time course alone cannot bridge this
gap within the specified structure. Group summaries and their
measurement error preclude a patient-level conclusion.

## Why this particular time course?

1. Use [Mori et al.](https://doi.org/10.1002/cpt.1695), Figure 1 and
   supplemental methods, 8 participants, concomitant oral probes.
   In minutes since the common event SBML computes the corresponding
   hours by division by 60. Linearly interpolate the seven plotted
   total rifampicin plasma means plus a zero baseline. The protocol
   also lists 10 h, which is not a visible rifampicin point. Extend
   after 24 h using the 12–24 h exponential decline. Use
   a(t) = K / (K + I(t)), with I in µM and the article's **apparent**
   total-plasma reference K = 3.29 µM. This assumes rapid reversible
   inhibition and that the full lumped term is sensitive. At one hour
   I is about 19.875 and a is 0.142. The mean of individual maximum
   concentrations, 22.8 µM, should not replace the maximum of means.
2. The 0–24 h trapezoids from linear and logarithmic **plots** give
   141.049 and 140.738 µM·h, compared with 141 ± 9 in the article.
   They are two readings of the same study. Changing interpolation
   to a log-linear decline after the maximum gives a later error
   factor of 1.372 and an area ratio of 1.273. Matching the minimum
   activity to 0.35 gives 1.231 and 1.169. Neither is a general solution.
3. [Kanacher et al. (2026)](https://doi.org/10.3389/fphar.2026.1828033)
   report Kᵢ = 0.17 µM (0.12–0.22) for OATP1B inhibition inferred from
   coproporphyrin I. **If** Kᵢ is treated as an unbound concentration
   and a plasma free fraction 0.11 from [Barnett et al., Table 1](https://doi.org/10.1002/cpt.983)
   is used, the equivalent total concentration is 1.545 µM. Substitution
   gives area ratio 1.348, peak ratio 1.118 and later factor 1.506.
   The table also supplies distinct total values 1.15 and 2.23 for two
   probes. All are sensitivity tests across models and substrates.
   Some biomarker datasets overlap. The 2026 article describes differing
   sets of studies in its methods and result paragraphs. We took the
   reported estimate as given without re-estimating it.
4. With [Takita et al., Table 1](https://doi.org/10.1002/cpt.2672)
   reference covariates, lag 0.401 h, input duration 0.716 h, apparent
   volume 38.3 L and clearance 6.35 L/h, the second calculation has a
   zero-order input followed by exponential decay. Use the label
   [molecular mass](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=0391f1e1-70d4-4b15-8b58-055bb6a385b8)
   of 822.95 g/mol. This is a typical parameter exercise on published
   summaries, without matching covariates to the Macha study. At K 3.29
   the later factor and area ratio are 1.365 and 1.259. At 0.345 as
   given in that table, they are 1.743 and 1.430.
5. A blood signal may differ from unbound intrahepatic exposure
   ([Yoshikado et al., 2018](https://doi.org/10.1002/psp4.12348)).
   [Pretreatment](https://doi.org/10.1016/j.xphs.2017.03.022) and
   [intracellular inhibition](https://doi.org/10.1124/dmd.121.000783)
   matter in experimental systems. Their times are not clinical
   residence times. As in [parameter ensemble analyses](https://doi.org/10.1002/psp4.12849),
   a good fit to a biomarker does not single out a transport parameter.
   A better test would combine independent measurements of input and
   distribution with matched urine and plasma, and evaluate a new trial
   after locking the model.

## Reproduction

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python -m tools.evidence.exposure_transient --out /tmp/clinical.json
python -m pytest -q tests/test_exposure_transient.py
# Full replay as in EXPOSURE_EXTERNAL.md, with libroadrunner 2.12.0
python -m tools.evidence.exposure_transient --model-dir /tmp/emp-ref --fetch \
  --save-profiles /tmp/transient-profiles.json --out /tmp/replay.json
# Optional plot check with PyMuPDF 1.28.2 and the specified local article
python -m tools.evidence.exposure_transient --verify-pdf /tmp/PMC7158214.1.pdf \
  --out /tmp/recheck.json
```

The optional reader checks the digest of the
[NCBI article PDF](https://pmc-oa-opendata.s3.amazonaws.com/PMC7158214.1/PMC7158214.1.pdf),
decodes the blue marker centers against tick marks in both axes and
verifies the nominal clock within 0.016 h. No source image is stored.

The solver starts afresh for each simulated condition and changes
only the hepatic activity declaration and one in-memory assignment.
We independently checked that activity on both time grids. In all
14 conditions the full-grid hepatic bound violation was below 10⁻⁸
ng/mL. The 30 s grid with CVODE tolerances 10⁻¹⁰ / 10⁻¹⁵ compared to
60 s at 10⁻⁸ / 10⁻¹³ changed the area to 240 h by less than 0.000028
ng·h/mL and the dense peak by less than 0.001 ng/mL. The additional
area through 480 h was below 0.006% of the 240 h area. The residual
active and oral compartments contained less than 0.000012 mg at 480 h.
The nine stored mass categories sum to 10 mg in parent equivalents.
Conjugate in the body and conjugate excreted are exclusive. Urinary
parent, total conjugate formation and oral absorption integrals,
calculated independently from the fluxes, differed from state changes
by less than 0.000045 mg on the finer grid. The archive retains selected
times, endpoints and numerical checks, not all solver steps.

**Attribution.** Derived group comparisons, trajectory summaries and
modified-model outputs from Jennesse Alejandro, Michelle Elias, Mariia
Babaeva and Matthias König (2026), [Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677),
are provided under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
The underlying article by D. Mori and coauthors, *Clinical Pharmacology
& Therapeutics* (2020), is [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).
We report factual numerical measurements and their interpretation
with independent code. No figure or article is redistributed.

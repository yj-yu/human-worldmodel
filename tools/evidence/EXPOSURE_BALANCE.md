# When can altered clearance explain a peak?

[Case calculations](exposure_balance.json) ·
[First transfer](EXPOSURE_TRANSFER.md) ·
[Additional interaction results](EXPOSURE_FORWARD.md)

Exploratory **conditional analysis** using previously observed aggregate
trial endpoints. This is a check of assumptions. An inconsistency under
one set of assumptions does not imply a clinical risk, an erroneous
measurement or a particular transporter mechanism. The calculations do
not address treatment choice.

## A single-event peak envelope

Consider one oral input of a parent compound with fixed input **shape**,
linear positive distribution, all systemic loss from one well-mixed
compartment, and stable mass elimination. Keep actual distribution
volumes and exchange fixed. Allow only the total clearance and fraction
reaching the systemic circulation to change. Let R be the area ratio,
F the baseline absolute fraction, and r the ratio of absolute fractions.
Single-event AUC = dose × F / CL implies the clearance ratio is r/R.
A bound on extent alone is r ≤ 1/F. Since changing clearance also
alters the peak, simply applying that bound to the peak is incorrect.

Let C(c) be the concentration with **unit relative input** and total
clearance scaled by c. At fixed R the predicted peak ratio satisfies

    max(r C(r/R)) / max(C(1))
       ≤ max(C(1/(FR))) / (F max(C(1))).

To see this, use k = baseline CL / Vc. Let g_c be the nonnegative
central amount after one unit impulse into the central compartment at
clearance multiplier c. Conservation gives ∫g_c = 1/(kc).
For c₁ < c₂ and a common input, the variation of constants formula gives

    C(c₁) = C(c₂) + k(c₂ − c₁) (g_c₁ ∗ C(c₂)).

Multiply by c₁/c₂. The right side is an average of C(c₂) and a causal
smoothing with normalized kernel kc₁g_c₁, with respective weights
c₁/c₂ and 1−c₁/c₂. Thus max(c₁ C(c₁)) ≤ max(c₂ C(c₂)). At fixed R,
r = cR, proving the bound at maximal r. At fixed r increasing R
can only raise the ceiling because g and C are nonnegative. The
code inverts the bound for F in [0.1,1]. The endpoint ratios themselves
are adjusted geometric means. A ceiling calculated on a single typical
curve cannot be used as a formal test for heterogeneous people.

For the **single** rifampicin co-exposure in NCT01634100, R = 1.352,
peak ratio = 1.7514 (90% interval 1.6014–1.9156). Assume F = 0.75.

| Original realization | Peak cap | Cap at upper area ratio 1.4106 | Largest F for point pair | Largest F for favorable corner |
|---|---:|---:|---:|---:|
| Faster input | 1.336 | 1.344 | 0.543 | 0.610 |
| Slower input | 1.343 | 1.374 | 0.378 | 0.526 |
| Single space | 1.335 | 1.339 | 0.558 | 0.618 |

The last column uses the upper area limit and lower peak limit. It
is not a joint confidence interval. At F = 0.55 the favorable corner
is feasible for the first version while the slower one still misses.
EMA/CHMP/137741/2014 p 29 notes that no absolute bioavailability
study was submitted and estimates ≥60% **absorption of a solution**.
That is not an absolute systemic parent fraction for the tablet.
Relative input, input timing, distribution and loss remain confounded.
A change in early uptake or distribution could escape this bound.
The study evaluated a single rifampicin exposure as a probe of hepatic
uptake, which cannot be extrapolated to chronic enzyme induction.

## Three simultaneous probenecid checks

FDA NDA 204629, clinical pharmacology review pp 98–99, study
1245.83 (NCT01634100, PMID 24491572). Count this once. The review
reports no corresponding rifampicin urine endpoint.

| Measurement | Empagliflozin alone | With probenecid | Ratio |
|---|---:|---:|---:|
| Unchanged renal clearance, mL/min | 32.7 | 15.2 | 0.465 |
| Urinary parent as fraction of oral dose | 0.197 | 0.138 | 0.701 |
| 24 h glucose, g | 50.7 | 49.7 | 0.980 |
| Glucose coefficient of variation | 16.8% | 18.0% | — |

1. **Mass closure.** For matched time windows and the same analyte,
   amount in urine = renal clearance × plasma AUC. Use the published
   AUC ratio 1.5347 to obtain 0.465 × 1.5347 = 0.713. This gives
   14.05% of the input vs 13.8% reported, a 0.25 percentage-point
   difference. The check is approximate. Ratios of means can differ
   from the mean ratio, windows may differ, and renal clearance itself
   can be derived from the other quantities.
2. **Renal change alone.** Let s = 0.197/F, assuming observed recovery
   represents ultimate parent recovery. With unchanged F and unchanged
   nonrenal clearance, expected area ratio is 1/(1−s+0.465s). At
   F = 0.75 this is only 1.164 and even eliminating the renal path
   could reach only 1.356. At F = 0.55, the measured renal change
   gives 1.237. For F = 0.75, two algebraic alternatives that recover
   the area are a rise to F′ ≈ 0.989 at fixed other clearance or a
   nonrenal clearance ratio of 0.718 at fixed F. At F = 1 the first
   option is physically impossible. These alternatives describe what
   is missing in a model, not which molecular pathway was changed.
3. **Filtered glucose.** If absolute filtration G = 100 mL/min and
   plasma fraction unbound u = 0.138, passive free filtration of parent
   accounts for 13.8 mL/min. The net excess over filtration changes
   from 18.9 to 1.4. Net excess is the difference of secretion and
   recovery and is not a measurement of OAT3 transport.

For the third check, use the previous saturable response to the
reference plasma signal, with plasma glucose 103.33 mg/dL, previous
background and paired total clearance conditional on the AUC ratio.
If fraction η of the *net excess* reaches the relevant tubular site
before passing it, rescale the signal in the paired arm by

    (G u + η (15.2 − G u)) / (G u + η (32.7 − G u)).

This is a test of hypotheses, not a fit of η to the single difference.
It ignores reabsorption, recycling, spatial timing and glucose feedback.
Suppress η > 0 cases when either excess is negative, for example
u = 0.168 at G = 100. The animal study PMID 29412698 motivates a
possible role of tubular delivery. No animal coefficient enters the
human calculation. Compare assumptions in PMC10277867, PMC11994927
and PMC13270446. They handle binding, filtration and secretion
differently and their fitted values are not interchangeable.

| Assumed η | Change, fast realization (g) | Change, slow realization (g) |
|---|---:|---:|
| 0 | +7.80 | +7.11 |
| 0.25 | +3.90 | +3.22 |
| 0.50 | +0.78 | +0.14 |
| 0.75 | −1.78 | −2.39 |
| 1 | −3.94 | −4.52 |

The observed mean difference of −1 g lies between hypotheses. It is
small compared to arm variability. No paired variance, time-resolved
glomerular filtration or local free concentration is inferred. More
plasma exposure alone predicts the wrong direction in this example.

## Which blood concentration?

At hematocrit H, whole-blood concentration relative to plasma is
1−H + H K where K is the red cell/plasma **concentration** ratio. At
H = 0.45, 100 ng/mL in plasma and 13.8% free, the plasma contributes
55 ng per mL of whole blood. The free plasma concentration is 13.8 ng/mL
of plasma. Report these separately, never as additional compartments.

* Reading 36.8% as a red-cell **mass share** at H = 0.45 gives K =
  0.712 and whole blood 87.03 ng/mL. The US label describes red-cell
  partitioning. NDA 204629 p 14 discusses **total radioactivity**
  and a range of 28.6–36.8%, without resolving the parent assumption.
* Taking the EMA wording "37% of the plasma concentration" literally
  gives K = 0.37 and whole blood 71.65 ng/mL.
* Using the published model ratio 0.66 in PMC10277867 Table 1 gives
  K = 0.244 and 66 ng/mL. It is a model input. The three results
  are alternative conventions, not replicated observations or a
  confidence interval. Extrapolate to a new hematocrit at fixed K.

Reproduce without fetching clinical records.

```sh
python -m tools.evidence.exposure_balance --out /tmp/balance.json
python -m pytest -q tests/test_exposure_balance.py
```

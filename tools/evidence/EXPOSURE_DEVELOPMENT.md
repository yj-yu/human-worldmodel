# Oral exposure development lock

[Earlier plan](EXPOSURE_PLAN.md) · [Numerical fit](exposure_fit.json) ·
[Scalar solver](../../src/human_worldmodel/biology/exposure.py)

Reference compound **empagliflozin**. Two development studies,
one duplicated measurement convention check, **no individual records**.
All historical doses here describe experiments. No treatment decisions.

## Reconstruct the fit

Use Python with NumPy, SciPy and PyMuPDF. Store inputs outside git.
Download the journal [PDF](https://www.jstage.jst.go.jp/article/dmpk/28/3/28_DMPK-12-RG-082/_pdf)
of [Sarashina et al.](https://doi.org/10.2133/dmpk.dmpk-12-rg-082)
and the [registry JSON](https://clinicaltrials.gov/api/v2/studies/NCT01451775).
The article is copyright 2013 Japanese Society for the Study of Xenobiotics.
Source images and outcome tables remain in their original publications.

```sh
python -m tools.evidence.exposure_train "$PDF" "$REGISTRY" --out "$WORK/refit.json"
python -m pytest tests/test_exposure.py
```

The original Figure 1B logarithmic panel has five tenfold ticks. The
reader verifies PDF and embedded raster digests, fits the tick scale
and searches locally around manual seeds for open circles, filled
squares, open squares, filled triangles and open triangles in dose
order. Ignore the solid-circle OGTT series. Sixty-three visible
points remain across the five arms. The parser also reads Tables 3–4
from the document text and keeps the different column offsets for
placebo. Plasma limit of quantification was 1.11 nmol/L. Each active
group contained six healthy men, aged 20–35 by eligibility. The
article gives mean profiles, arithmetic mean summaries and median
Tmax. Individual maxima can occur at different times. The food trial
uses geometric means. These are related targets with different estimands.

Use the parent molecular mass 450.91 g/mol. 1 nmol/L corresponds to
0.45091 ng/mL. The official US
[product record](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=faf3dd6a-9cd0-39c2-0d2e-232cb3f67565)
(version 32, sections 11 and 12.3) also reports 86.2% plasma protein
binding and approximately 36.8% red cell partitioning for an oral
radiolabeled solution. A later blood-space illustration may interpret
the latter as a whole-blood mass share at 45% hematocrit. This
assumption does not add another central compartment.

## Equations

Start a delayed oral input depot D at the reported dose. Amounts below
are oral-equivalent until an absolute availability assumption is made.
C and P represent the central and exchanging pools in mg. Parameter
units are hours, litres and L/h. Q is the empirical exchange clearance.
It is different from organ perfusion.

    D' = −ka D
    C' = ka D − (CL + Q) C/Vc + Q P/Vp
    P' = Q C/Vc − Q P/Vp
    L' = CL C/Vc
    Cp = 1000 C/Vc   ng/mL

Vc, Vp, CL and Q are all apparent, divided by F. If Q is zero,
omit P. The closed form has a finite limit for coincident exponential
rates. Check against an independent fourth-order integral. Cumulative
loss L is recovered from conservation. For an absolute input fraction
F, the systemic pools have masses F·C, F·P and losses F·L. The
presystemic loss is (1−F) times the mass that left D. Summing all
five contributions gives the original input. Changes to an oral
input fraction never permit more than the administered dose.

Fit positive log parameters by bounded nonlinear least squares from
three starts. Minimize squared log residuals, first averaging each
curve over its legible times then equally over doses. Allocate 52%
to concentrations, 16% each to AUC∞ and Cmax, 10% to terminal
half-life and 6% to Tmax. Use CL to compute total AUC. Use mean
unchanged parent recovery through 72 h (22.56% of the original dose)
divided by the predicted fraction removed by that time to estimate
the oral fraction eventually excreted unchanged. Divide it by assumed
absolute F to get the **systemic** renal clearance share. This
distinguishes unchanged parent from all radiolabeled material.

Calibrate the reference exposure factor to the geometric average
of the 10 and 25 mg fasted per-mg AUC∞ in NCT01451775. Divide both
volumes and both clearances by the factor, maintaining all rate
constants. The factor for the exchanging model is 0.872. For food,
multiply relative input by the within-trial 25 mg AUC ratio (0.840)
and match the remaining peak ratio by changing ka alone. Using this
high-fat breakfast result for another meal is an extrapolation.
The empirical plasma curve is conditional on this formulation.

## A structural ambiguity

During fitting we found two distinct positive parameter sets yielding
the **same** fasted curve. For elimination poles α, β with α > β,
the Laplace transform per unit oral dose is proportional to

    exp(−s lag) ka (s + k21) / [Vc (s + ka)(s + α)(s + β)].

Set k21 = Q/Vp. Exchanging ka and α, and multiplying Vc by α/ka,
preserves this expression. Hold CL and k21 fixed, recompute k10 = CL/Vc
and k12 = (sum of new disposition rates) − k10 − k21. If positive,
Q = k12 Vc and Vp = Q/k21 provide another valid realization. This
classical input/disposition ambiguity survives linear superposition
and cumulative amount removed. It can change the *internal masses*
without changing any fasted plasma sample. It does not establish
which interpretation occurs in vivo.

**Before held-out scoring**, designate faster oral absorption
(ka > α) as primary and slower absorption as the paired sensitivity.
The faster realization's original apparent distribution volume
Vc + Vp is about 85 L, the slower one's about 53 L, compared with
73.8 L in a separate population analysis in the product record.
Comparisons across studies of this size cannot select a unique volume.
A 10 mg model pulse leaves 0.58 or 6.75 mg in the respective depots
at 2 h. Both fit the development food ratios. Their food Tmax values
are 3.31 and 1.98 h. Compare them on the separate fed time series
and interaction-induced peak changes. In particular, imposing the
same relative clearance change is a new input that can distinguish
them. A conditional fit of AUC to a known interaction is never an
unseen drug-interaction prediction.

## Glucose excretion

The response adds a fraction E Cp^h/(K^h + Cp^h) of currently
recoverable filtered glucose to the urine endpoint. Filtered g/h =
blood glucose (mg/dL) × absolute filtration (mL/min) × 0.0006.
Use 103.33 mg/dL from the placebo 24 h AUEC and 100 mL/min as an
assumption. Allocate observed placebo loss rates separately over
0–24 and 24–72 h. Fit log residuals on the incremental 24 and 72 h
masses over all five doses using midpoint samples every minute.
E ≈ 0.554, K ≈ 14.17 ng/mL, h ≈ 0.877 for the primary fit.
These are population-effective parameters, not binding constants.
High glucose or impaired kidney function may change both baseline
reabsorption and effective response. The fit does not measure
plasma glucose feedback, urine volume or individual UGE.

## Checks within development

Refit on four active doses and predict the fifth. Mean absolute
curve error is normalized to the largest visible point of each
held dose. Multiplicative scores are exp(mean |log ratio|), ideal 1.

| Test | One compartment | Exchange | Dose rule |
|---|---:|---:|---:|
| Peak-normalized plasma curve error | 9.64% | 5.95% | — |
| Cmax multiplicative score | 1.442 | 1.179 | 1.167 |
| AUC∞ multiplicative score | 1.123 | 1.088 | 1.098 |
| 24 h glucose MAE, g | 3.41 | 3.41 | 4.85 |
| 72 h glucose MAE, g | 10.70 | 8.77 | — |

Dose rules are median PK summary per mg or a two-parameter Emax on
dose for 24 h. The one-compartment method had slightly lower 24 h
glucose error before rounding. The simple rule was best for the peak.
Shifting all markers by ±3 pixels and repeating 12 independently
jittered fits gives 49.64–50.32 g extra glucose for 10 mg with the
fasted anchor and fixed filtered load. This is sensitivity to reading
the figure only. Between-person variation is much larger.

The original and anchored versions remain fixed for testing.
The primary transfer curve uses the NCT01451775 anchor and its food
adjustment where appropriate. Use the Japanese response parameters
without refitting. Compare NCT01316341 repeated dosing and the registry
interaction arms using the reported event counts and sampling window.
The US label describes higher mean AUC in renal impairment, so the
direction of that stress test is already known. Retain original
filtration strata and distinguish concentration, total mass, change
from baseline, and adjusted geometric ratios.

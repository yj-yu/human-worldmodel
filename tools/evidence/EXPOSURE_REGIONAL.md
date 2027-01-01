# Same blood, different sites of retention

[Model](../../src/human_worldmodel/biology/regional.py) ·
[Fit and stress tests](exposure_regional.json) ·
[Parent vs isotope](EXPOSURE_BALANCE.md) · [Forecasts](EXPOSURE_FORWARD.md)

A 24-state, positive linear circulation for experiments with the parent
compound empagliflozin. There are **no human muscle or fat concentrations**
in the loss. The two maps below are deliberately indistinguishable
hypotheses. Neither is a validated distribution map or treatment simulator.

## A transparent reference physiology

Adapted from Zake, Kurlovics, Zaharenko, Komasilovs, Klovins and Stalidzans,
PLoS ONE 16, e0249594 (2021), [S2 Table](https://doi.org/10.1371/journal.pone.0249594.s002),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Reference volume
and flow sheets for a 70 kg adult, converted to L and L/h. Workbook SHA-256
`9a33c3f3d53ae861e9688e50f6ea2d6a57a57d3a75ca63cfcdad450b5436a150`.
Only these physiology inputs transfer from the metformin study.

* Collapse intestinal wall and vascular pools into 0.714 L and three
  kidney pools into 0.306 L. Combine 2.198 L of red cells and 2.996 L
  of plasma in two reference blood pools with a 1:3 volume split. Treat
  the separate 0.198 L portal volume as whole blood with the same
  composition. This gives 70 L in total. Use H = 2.198/5.194 as a
  working hematocrit. Additional tracer states add **no volume**.
* Start with 312 L/h through the lung. Of 70.824 L/h leaving the
  liver, 14.352 come directly from the arterial tree. Portal flow
  is 33.072 from intestine, 3.432 from stomach and 19.968 from the
  remaining portal supply lumped into one direct branch. There is
  no second return of these flows to the vein. Kidneys get 54.6 L/h.
* One muscle branch has the same flow as fat, 16.224 L/h. The
  remaining muscle receives 43.368 L/h. Multiplying only muscle flow
  by w changes total output to 312 (1+0.191(w−1)). Only the flow
  algebra is modeled. This does not describe a person's exercise response.

## Transport and conservation

At equilibrium with plasma, effective capacity W = K V has units L.
The plasma-equivalent outlet concentration x = M/W is in mg/L. Use
B = 1−H+0.37H for blood/plasma, one of the
[ambiguity cases](EXPOSURE_BALANCE.md). Actual tissue means are M/V.
The free signal uses 13.8% of plasma, a sample decomposition that
does not automatically change elimination. Neither free nor bound
signals are additional amounts. An arterial or venous volume is
assigned W = B V. The model treats organs as mixed spaces without
separate capillary volumes or an explicit blood-brain barrier.

    advective flux = Q B x
    local sink     = L x
    slow exchange  = PS (x_fast − x_slow)

Each outgoing flux enters exactly one other state. The last flux is
implemented as two positive opposing transfers. For a local elimination
clearance L, the integrated fraction removed per visit is E = L/(QB+L).
Use CL/F = 10.01201695 L/h and eventual oral urinary parent fraction
u = 0.22680945 from the [earlier anchor](EXPOSURE_DEVELOPMENT.md).
At assumed systemic F = 0.75 the required plasma clearances are

    CLr = u CL/F                      = 2.271 L/h
    CLh = (F−u) CL/F                  = 5.238 L/h
    E_i = CL_i/(Q_i B)
    L_i = CL_i/(1−E_i)
    f_portal = F/(1−E_h)              = 0.8341

Assign all other elimination to a hepatic **surrogate**. Actual
biliary, intestinal and metabolic fractions remain unresolved. Reject
an impossible entry fraction or a visit expenditure at or above total
delivery. The local L values include binding implicitly. After conversion
hold local sink clearances fixed when changing flows.

Two transit stages precede the absorbing gut depot. Its split is
f_portal to the first portal pass and 1−f_portal to excluded mass.
First-pass labels travel through portal and liver with the same
hazards as recirculating drug there. A label leaves for the vein or
goes to first-pass loss. Collapse both labels in each affected organ
before dividing by its physical volume. Per 10 mg oral input, eventual
outputs are 1.659 mg excluded, 0.841 mg first-pass loss, 2.268 mg
urinary parent and 5.232 mg other systemic loss. Total plasma AUC∞ in
the mixed vein and artery is 998.80 ng h/mL. Verify this independently
by integrating all transient states via a linear solve.

## A structural counterexample

Use common K for the base tissue capacities. Give the two matched
branches equal fast capacity by sharing the sum of fat capacity and
the flow-proportional muscle segment capacity equally. Assign an
additional capacity S exchanging at PS to either the muscle segment
(A) or fat (B). Keep the **anatomical** volumes unchanged for both
hypotheses. At reference flow their generators satisfy

    G_B = Pᵀ G_A P

where P exchanges the two fast branches. Both the oral input and
every blood or elimination output are invariant under P. Consequently
exp(t G_B) = Pᵀ exp(t G_A) P gives identical blood and urine for
**every** time, dose and sequence in this model. At equal prior odds,
even noise-free plasma leaves the site odds 1:1. More time points alone
cannot resolve the assignment. This constructed symmetry is sufficient
to demonstrate ambiguity. It is not a physiological assertion that the
two branches have identical capacities.

Fit ka, common transit rate, K, S and PS to the 63 visible Japanese
means, normalized by dose and multiplied by the earlier fasted exposure
anchor 0.871681. Four bounded starts, log residuals, equal weights per
dose. Fitted rates are 1.780 and 2.997 per h, K = 0.787, S = 20.20 L,
PS = 1.397 L/h. Peak-normalized in-sample MAE across the five groups
is 4.19%. Scale portal entry by the earlier fed/fasted area ratio and
solve for fed ka from the peak ratio on a minute grid. Parameters and
organ maps are conditional on this scaffold.

| Time | Mixed venous plasma, both (ng/mL) | Muscle A / B (mg) | Fat A / B (mg) | Urinary parent, both (mg) |
|---|---:|---:|---:|---:|
| 2 h | 107.00 | 2.389 / 2.342 | 0.777 / 0.824 | 0.324 |
| 8 h | 45.26 | 1.746 / 1.235 | 0.453 / 0.963 | 1.314 |
| 12 h | 26.23 | 1.297 / 0.711 | 0.260 / 0.846 | 1.630 |
| 24 h | 7.08 | 0.629 / 0.187 | 0.068 / 0.510 | 2.013 |

The maximum muscle gap is 0.5873 mg at 12 h 43 min. Relative differences
can be much larger when very little parent remains. Doubling just muscle
flow breaks the symmetry. The simulated maximum venous difference is
only 1.22 ng/mL. Other assumptions could dominate a signal that small.
Varying kidney capacity from half to twice nominal multiplies its tissue
AUC∞ by four, while the venous peak changes from 107.97 to 107.47 ng/mL.
The corresponding liver experiment gives 108.72 to 105.96 ng/mL.
Neither manipulation changes systemic AUC∞.

## Errors outside development

Retrospective replay of [three already examined profiles](EXPOSURE_FORWARD.md).
Include residual drug from the four earlier events in both Korean trials.
Score the same 22 subsequent means after 2 h through 24 h, without giving
the simulation early levels. Each study is weighted equally.

| Study | MAE (ng/mL) | MAE / observed peak | Predicted vs observed at 2 h (ng/mL) |
|---|---:|---:|---:|
| PMC8089085 | 88.94 | 19.25% | 287.3 vs 462.1 |
| PMC13171293 | 22.07 | 18.27% | 58.0 vs 120.8 |
| PMC10432875 | 24.73 | 6.62% | 287.3 vs 344.2 |

All 22 residuals are negative. The regional mean error of **14.71%**
is higher than the earlier simple exchange model's 13.67% and the
learned prior's 7.61%. The two repeated protocols receive identical
predictions but have very different observed peaks. The fed prediction
also rises too late, peaking at 3.52 h against a sampled maximum at 2 h.
Better training fit and more physiological detail provide no evidence
for more accurate extrapolation. The separate filter remains the
forecast comparison. Identical-site symmetry would survive conditioning
either circulation on blood concentrations under the reference flows.

[Chen et al.](https://doi.org/10.3109/00498254.2014.999141) followed
eight healthy volunteers after a 50 mg radiolabeled oral study. The
urinary parent comparator is 23.7% of dose, a **−1.02 percentage point**
difference for our eventual recovery. Total label recovery of 54.4% in
urine and 41.1% in feces includes metabolites. Fecal parent was 34.1%
of dose. Even if all excluded mass in the example became fecal parent,
another 17.51% of dose would be needed from other routes. Its residence
time and route are unknown. A model with excluded mass alone would fail.

For sensitivity, assume identical absorption across studies. If all
excluded dose reaches feces as parent, portal entry must be at least
0.659. If the missing 4.5% can also be excluded, the limit becomes
0.614. If excluded late products may appear in feces, it becomes 0.544
under the additional assumption that urinary label requires portal entry
of parent. Solving for F gives 0.6103, 0.5730 and 0.5139 respectively.
These are **conditional** and depend on the anchor and hepatic model.
They do not constrain a different formulation or establish a sharp
interaction threshold. Source rounding alone exceeds the difference
between 0.6103 and the most favorable 0.6102 from the earlier fast
[peak envelope](EXPOSURE_BALANCE.md). The assumptions of the models
are different.

## Reproduce

Use [the pinned Japanese publication](EXPOSURE_DEVELOPMENT.md) and
the checked-in source and forecast locks. Fit with NumPy, SciPy and
PyMuPDF. The core circulation uses only the Python standard library.

```sh
python -m tools.evidence.exposure_regional "$PDF" --out /tmp/regional.json
python -m pytest -q tests/test_exposure_regional.py
```

Minute trajectories use a matrix exponential. Tests compare against
positive Poisson stepping, analytical clearance identities, a fundamental
matrix integral, and the state permutation itself. Use tolerances across
numerical libraries. Residuals around machine precision may differ.

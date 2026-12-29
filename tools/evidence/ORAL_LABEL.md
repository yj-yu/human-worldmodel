# A virtual mark on glucose from a meal

How much of one simulated urine sample came from one meal? A meal can raise urinary glucose by changing the fate of **other** glucose. Removing the meal answers a different question from marking it. Neither operation can identify a person's urinary food source from a reading.

[Model](../../src/human_worldmodel/studio3d/assets/hwm_oral_label.js) · [test cases](../../tests/world_oral_label.cjs) · [prespecified comparison](ORAL_LABEL_PROTOCOL.md) · [scores](oral_label_summary.json) · [additional diagnostics](oral_label_scale.json) · [minute-specific bounds](ORAL_REACH.md)

[Tracing a meal through bilateral pulses](JET_ORIGINS.md) extends the calculation to fractional minutes, partially received pulses and general retention weights.

## What stays fixed

Use the existing [coupled renal day](RENAL_GLUCOSE.md), including basal renal replacement. Legacy days with an uncoupled sink are ineligible. Select one meal. For a timed solid meal, a time interval within the meal can be marked under the original mixed-meal emptying history. This does not identify a physical bite in an untimed meal or a particular ingredient. Never add a second dose to the event log.

All masses are in mg. The effective space is a model pool, not anatomical blood volume. At each closing minute, let

- `B = 1.88 × kg × G` for simulated concentration `G` in mg/dL.
- `L` be 80% of the selected increase in absorbed carbohydrate converted to mg, under the simulator's common delivery rule. The remainder is outside this ledger. It is not allocated to an organ.
- `E` be the full integrated renal excretion. Positive inputs `I` include all food appearance, the balanced resting renal source and the positive signed changes in the model's nonrenal terms. Disappearance `O` includes `E` and the magnitudes of the negative nonrenal terms. Split the terms **after** the four-stage integration. The signed renal excess is already accounted for.
- Add `r × kg` to both `I` and `O`. This invisible, unmarked replacement and mixed removal cancel in `B₁ − B₀ = I − O`. The range 0–5 mg/kg/min is a sensitivity choice. Zero means the minimal split, not zero basal production. No value represents an estimate of a person's liver output.

## One mixing hypothesis

Under constant rates within each minute, linear `B` and perfectly mixed losses, the fraction `f` follows `df/dt = (L − I f) / B`. Its initial value is zero. Define `k = log(B₁/B₀)/(B₁ − B₀)`, with limit `1/B₀`, and `p(x) = (1 − exp(−x))/x` with `p(0) = 1`. For nonzero supply the exact closing fraction is

`f₁ = exp(−I k) f₀ + (1 − exp(−I k)) L/I`.

The mean fraction **during** the minute is

`f̄ = B₀ k p(O k) f₀ + (1 − B₀ k p(O k)) L/I`.

This follows by integrating the initial-fraction response, or by subtracting the marked amount left in the pool from the amount supplied. With zero input both fractions equal the opening fraction. Near zero combined flux, the new-input weight uses `I k [1/2 − (I + O) k/12]` to avoid cancellation.

Mark `E f̄`, transport it through the same fixed delay, mix before voiding and remove the same fraction as for total glucose. Opening bladder and transit amounts have zero mark. At each minute the code independently checks total supply against marked glucose circulating, removed outside urine, in transit, stored and already voided. The nonrenal sink has no tissue assignment or recycling model. The target is a scheduled void or, at other times, current bladder contents without any new event. A concentration divides by sample volume. A source share divides by glucose mass, and is undefined when that mass is zero.

## What the totals alone allow

Drop the well-mixed assumption **only** in the circulating pool. Keep minute totals, a conserved mark, nonnegative storage, the delay and the same well-mixed bladder. Ignore order within a minute. A [specimen coefficient](SPECIMEN.md) `wᵢ` measures how much of excretion at minute `i` remains in this target. Up to the last arrival it is nondecreasing, because earlier material is exposed to at least as many partial withdrawals. Later arrivals have zero weight.

The upper bound maximizes `Σ wᵢ zᵢ` over feasible marked renal outflows. Let `Aᵢ` be the marked supply. First compute `Uᵢ = min(Bᵢ, Uᵢ₋₁ + Aᵢ)` with `U₀ = 0`, the largest opening stock for the next step. Working backward from the final contributing minute, `R` is the minimum stock needed to support already chosen later flows. Choose

`zᵢ = min(Eᵢ, Uᵢ₋₁ + Aᵢ − R)`, then `R ← max(0, R + zᵢ − Aᵢ)`.

Why is this sharp? Let `S` be the total credited in the suffix. After adding this minute, any feasible solution satisfies `S' ≤ min(S + Eᵢ, S − R + Uᵢ₋₁ + Aᵢ)` and `S' − R' ≤ min(S', S − R + Aᵢ)`. The greedy step reaches both bounds. These expressions increase with `S` and `S − R`, so induction gives simultaneous maxima for every suffix. A nondecreasing weighted sum is a nonnegative combination of suffix sums. The carried requirement never exceeds `U`. In forward order, reserve the required renal and carry amounts, then fill unreserved capacities with excess marked stock and finally unmarked material. The capacities sum to the available mass at each node, so a completion always exists. Any extra marked renal amount with positive weight would contradict maximality.

For the lower bound maximize the **unmarked** part with `Aᵢ = Iᵢ − Lᵢ` and `U₀ = B₀`. Subtract it from target glucose formed after time zero. Exclude the unmarked opening inventory before subtraction. The bound covers this precise allocation problem, not all physiology, and is not a statistical interval. Tests enumerate every integer allocation for 700 small networks, 40 with strictly positive minima. For integer inputs the network flow polytope has integral vertices. Other tests integrate marked mass numerically, partition fractional meal intervals and check timing, zero volumes, mixed meals, exercise and repeated withdrawals.

## A fixed synthetic day

For the 71.92 kg demonstration profile in the tests, take 300 g carbohydrate with 24 g protein and 84 g fat over 20 minutes, then void 60 minutes later. This is **outside** the meal size used in the supporting checks. The 164 mL sample contains 9.800 mg glucose (5.975 mg/dL or 0.005975% w/v). Opening inventory accounts for 4.161 mg. The marked amount ranges from 0 to 5.639 mg in the allocation problem above. With uniform mixing it is 3.920, 3.637 or 3.277 mg at `r` of 0, 2 or 5. All three give the same total glucose and urine volumes. Removing the **whole meal** and resimulating with all other inputs unchanged reduces the sample by 3.239 mg. Such a difference can be signed and has no interpretation as a fraction of molecules.

## Oral plasma enrichment check

Only a blood-side comparison was possible. [Edinburgh et al., 2018](https://doi.org/10.1152/ajpendo.00163.2018) studied 12 active young men with three visits each. [Edinburgh et al., University of Bath, 2019, release 608](https://doi.org/10.15125/bath-00608), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), supplies the data. We selected Sheet1 HH through HT, aligned paired visits and summarized prediction errors. The oral drink follows breakfast and rest (BR), fasting and exercise (FE) or breakfast and exercise (BE). See the [prior appearance-rate analysis](GLUCOSE_FLUX.md) for reuse of this cohort. This is not an independent new cohort.

The [protocol at fc477ebc](https://github.com/yj-yu/human-worldmodel/blob/fc477ebc9574cd5b1d7e8b1cb39a7ab5b15c0f09/tools/evidence/ORAL_LABEL_PROTOCOL.md) preceded scoring. We retained all 432 post-dose values, held out all three histories of each participant together and fitted only on the remaining 11. The nominal scale is 2.58356 percentage points for a pure oral source, based on molar quantities from the 73 g plus 2 g drink. The following errors are mean absolute differences in reported plasma mole percent excess (MPE) **percentage points**.

| Without personal readings, 10–120 min | All | BR | FE | BE |
| --- | ---: | ---: | ---: | ---: |
| Pooled fit, separate fits and fixed 0 | 1.799 | 1.710 | 1.626 | 2.061 |
| Fixed 2 | 2.063 | 1.966 | 1.907 | 2.316 |
| Same-history training mean | 1.052 | 0.980 | 1.060 | 1.115 |

All fits chose the lower boundary in all four dose conversions. The fitted comparison minus the same-history mean was +0.747 [0.066, 1.369]. Only 5 of 12 people improved. The bracket gives 2.5th and 97.5th percentiles of 10,000 participant resamples with fixed cross-fitted predictions. Shared training folds limit the interpretation.

| One visit-specific reading at 30 min, targets 40–120 min | All | BR | FE | BE |
| --- | ---: | ---: | ---: | ---: |
| Transport the residual | 1.439 | 1.293 | 1.360 | 1.664 |
| Same-history training mean | 1.152 | 1.070 | 1.159 | 1.228 |
| Constant residual | 1.423 | 1.277 | 1.341 | 1.650 |
| Carry the reading | 0.989 | 1.004 | 1.051 | 0.913 |
| Trained deviation slope | 1.403 | 1.259 | 1.321 | 1.630 |

For 324 later targets the transported residual minus carry was +0.450 [0.041, 0.862]. Both prespecified decisions failed at every scale. The declared cap applied to corrected forecasts only. It disadvantaged those methods when readings exceeded the nominal dose scale. The committed [scores](oral_label_summary.json) include signed bias, paired errors, fit counts and aggregate curves.

## Checks prompted by the discrepancy

The published [figure 2F](https://pmc.ncbi.nlm.nih.gov/articles/PMC6293167/#F0002) also reaches about 4% at two hours. The workbook gives group means of 3.905, 4.054 and 4.245% at that time. The archive guide describes a standard curve, a baseline correction and enrichment relative to ordinary glucose. We lack a matched measured drink calibration in the scoped data. A direct dose-times-fraction map is not established. We cannot infer the reason for the discrepancy, or attribute an error to the archive.

- **Ceiling.** 281 of 432 values across 30 visits and 11 participants exceed the nominal ceiling. For any prediction bounded by `C` the absolute error is at least `max(0, observed − C)`. Its mean is 1.0875 points, already above the history-mean error. Even using a nominal tracer/tracee percentage of 2.6521 leaves 275 above. This is a limitation of the chosen observation map.
- **Matched treatment.** Capping every forecast raises the carry error to 1.611. Relaxing the upper bound for all lowers the transported, constant-offset and deviation-regression errors to 0.870, 0.350 and 0.318. The transported method still trails the two simple corrections. These alternatives were examined after scoring.
- **Timing independent of a constant multiplier.** For each visit compute `Σ t y(t) / Σ y(t)` over the 12 post-dose points. This discrete center is not time to peak. In 34 of 36 visits it is earlier than every corresponding simulated center on the 101-point exchange grid. This retrospective timing discrepancy does not by itself identify absorption or clearance.

No assignment of a food fraction in urine was tested. We did not update the default day, claim individual calibration or recommend any medical action.

## Reproduction

Use NumPy, Node.js and, for the public files, openpyxl 3.1.5. In a private temporary directory save [the workbook](https://researchdata.bath.ac.uk/608/1/AJP_Final%20Data.xlsx) as `bath.xlsx` and [the archive guide](https://researchdata.bath.ac.uk/608/2/README_FILE_FOR_ARCHIVE.docx) as `readme.docx`. Both SHA-256 digests are checked by [the original loader](glucose_flux.py). No participant-level results are written.

```sh
python tools/evidence/oral_label.py /path/to/files --check
python tools/evidence/oral_label_scale.py /path/to/files --check
pytest -q tests/test_oral_label.py
```

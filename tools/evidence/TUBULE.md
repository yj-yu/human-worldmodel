# Where did the glucose in this sample come from?

[Whole-kidney assumptions and primary papers](RENAL_GLUCOSE.md) · [Tissue and molecular geometry](TUBULE_GEOMETRY.md) · [Mixture accounting](SPECIMEN.md) · [Check against later clamp steps](CLAMP_MEMORY.md)

At 09:20, a virtual adult has just finished an hour of rest after a 20-minute meal. In this example **none of the last minute's filtered glucose has reached the sample**. Glucose is still being filtered and nearly all of it is being returned. Both statements are compatible with a measurable amount in the bladder.

## The split

Let G be model plasma glucose in mg/dL, F the absolute flow of both kidneys in dL/min, a the first saturation point and b = 2 × 33700/139 − a. The saturation concentration is uniform on [a,b] **by assumption**. Compare adjacent equal shares of filtration, without claiming that these are anatomical regions. Each interval [l,h] gets flow f = F(h−l)/(b−a). Define its average overflow concentration U as follows.

| Condition | U (mg/dL) |
| --- | --- |
| G ≤ l | 0 |
| l < G < h | (G−l)² / (2(h−l)) |
| G ≥ h | G − (l+h)/2 |

This integrates the positive part of G−c over c in [l,h]. The saturated share is the fraction of the interval below G. Before updating the circulation, the original solver applies the trace parameter q as a fraction of **what remains after overflow**. For a 0.03% setting, q = 0.0003. At each stage the amounts per minute in mg/min are

* Filtered, fG
* Overflow, fU
* Trace loss, fq(G−U)
* Returned, f(1−q)(G−U)

The last three add to fG. This is a partition of the app's existing law. Filtering a glucose molecule and returning it to the circulation does not create a new source term in blood. The endogenous fasting equilibrium already balances the resting loss. When a renal profile is present only the change from that loss acts as a sink in the glucose equation. Legacy runs that omit the profile retain their original glucose sink and are marked uncoupled.

## Two clocks and a mixture

The central replay retains the four glucose evaluations in each one-minute Runge–Kutta step. Integrate each quantity with weights 1, 2, 2, 1 divided by six. Minute t closes the interval (t−1, t]. Using its last observed value or a minute mean can miss the onset of overflow. There is no preceding interval at t = 0. Only the instantaneous rate can be shown there. The 12 equal bands are for display. Their sum recovers the existing full law, including when G crosses more than one band. No extra histories are allocated during the normal schedule or its sensitivity ensemble.

The sample calculation uses the fixed transport delay and perfect mixing, via the existing specimen ledger. A minute contributes nothing until it arrives. At each partial void it loses the same fraction as the rest of the mixture. An arrival at the time of a void joins before withdrawal. At a scheduled void, the target is only the volume removed. Otherwise the target is the current bladder contents. The opening bladder and the pre-existing fluid in transit are separate and unclassified. Their earlier filtration histories are unknown. Only newly formed glucose can be split into trace and overflow here.

The sample CSV has one row per formation minute, plus two opening rows. Sum target_water_ml and target_total_mg across all rows. The latter is also the sum of target_opening_mg, target_overflow_mg and target_trace_mg. Concentration in mg/dL is 100 times total mg divided by total mL, undefined at zero volume. The numerical comparison replays the whole schedule with the edited kidney profile, including any changes to the initial stock and plasma time course, before forming another sample.

## A deliberately large meal

The test uses the synthetic demo adult (fasting 88.9 mg/dL), 12 × 39 g of the [food database](FOODS.md) pie, and one full void at minute 80. The timeline starts at 08:00. The recipe contains 300 g carbohydrate and is **outside** the app's meal study range. It is an extrapolation used to exercise the coupling, not a prediction of anyone's glucose tolerance or a recommendation.

| Quantity | Model result |
| --- | ---: |
| First minute with overflow | 39 |
| Highest one-minute filtered amount | minute 46 |
| Initial bladder contribution | 4.00050 mg |
| Opening transit contribution | 0.16002 mg |
| New trace contribution | 4.10242 mg |
| New overflow contribution | 1.53661 mg |
| Total in 164 mL | 9.79954 mg |
| Concentration | 5.97533 mg/dL |
| Most recent contributing formation minute | 75 |
| Filtered during minute 80 | 167.03756 mg |
| Lost to the delay line during minute 80 | 0.05011 mg |

With all other settings held fixed, moving the threshold from 190 to 171 mg/dL gives 28.85664 mg/dL in the sample. This demonstrates sensitivity to the model assumption. It does not identify a person's threshold from one test. The trace term is a bookkeeping assumption, not a separate measured pathway. No molecule can be assigned to a specific food from these concentrations. The model does not resolve endocrine or osmotic feedback, transporter kinetics, changing GFR or an individual's collection history. The [previous stress test](RENAL_GLUCOSE.md#a-failed-stress-test) missed a high clamp measurement by roughly a factor of two.

Reproduce with `node tests/world_tubule.cjs`. The checks include independent numerical integration across the saturation distribution, a crossing inside a minute, delayed and immediate cases, staged withdrawals, opening concentrations, source-by-source comparison against forward tracking, and conservation after CSV serialization.

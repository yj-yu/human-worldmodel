# What ends up in one urine sample?

[모델 설계](../../docs/17-action-world-model.md) · [Trace and overflow in one sample](TUBULE.md) · [Plain water](WATER.md) · [Glucose appearance](GLUCOSE_FLUX.md) · [Timed urine comparisons and an upper bound](COLLECTION.md) · [Renal delay on five held-out curves](RENAL_TIME.md)

A sample is a mixture of glucose and water delivered over time, including
any contents already in the bladder. The glucose concentration in a void
cannot be inferred from the last blood glucose reading or the percentage
of sugar on a food label. The implementation below is an experiment with
unidentified parameters. No individual validation or clinical use.

## Measurements behind the assumptions

Only pretreatment or control observations were used. These are very small,
heterogeneous groups studied under different conditions.

* [Al-Jobori et al., Diabetes, Figs. 3–4 and Results](https://doi.org/10.2337/db17-0100).
  In participants without diabetes the baseline estimates of maximum
  glucose reabsorption and the threshold for spillage were 337 ± 25 mg/min
  and 190 ± 2 mg/dL. Increasing excretion was observed on the 220 mg/dL
  step. The filtration estimate was creatinine clearance, 139 ± 7 mL/min,
  averaged over four 24-hour collections. The abstract and first line of
  Subjects report 15 without diabetes. A later sentence uses 16 as the
  denominator and notes eight had fasting glucose at or above 100 mg/dL.
  We use their reported means without reconstructing participants or
  treating them as a normal range.
* [DeFronzo et al., Diabetes Care, baseline titration](https://doi.org/10.2337/dc13-0387).
  The 12 controls had an estimated threshold of 9.5 mmol/L (171 mg/dL).
  The text gives inconsistent spreads around this point estimate. Use it
  as a second sensitivity setting only.
* [Ferrannini et al., Table 2](https://doi.org/10.1136/bmjdrc-2020-001178).
  Seven healthy volunteers had a median fractional excretion of 0.03%
  before the intervention (IQR width 0.04 percentage points). The medians
  were 0.2 µmol/min excreted and 0.69 mmol/min filtered. Using 180.156
  mg/mmol and the fractional median gives 0.0373 mg/min, close to
  0.0360 mg/min for the absolute median. The medians need not describe
  the same person. Low-level excretion, including the ability to set it
  to zero, is an explicit assumption.
* [Setsunan University, Table 2 and limitations](https://doi.org/10.1186/s40780-026-00562-6).
  Visit 1, before testing the supplement, used a 75 g glucose challenge.
  There were **70 specimens in 39 participants**. Glucose in mg/dL,
  median [25th–75th percentile], is transcribed below. Sampling was
  opportunistic. Urine volumes and controlled timed collections were
  unavailable. Do not integrate this table, assume an empty bladder at
  each boundary, or treat the bins as repeated measures in all 39 people.

| Sample time, min | n | Glucose, mg/dL |
|---|---:|---:|
| −15 to 0 | 15 | 6.7 [4.0–7.9] |
| 0 to 30 | 3 | 2.1 [1.9–4.6] |
| 30 to 60 | 7 | 1.4 [1.1–37.1] |
| 60 to 90 | 19 | 4.2 [1.9–8.5] |
| 90 to 120 | 17 | 6.2 [2.6–12.0] |
| After 120 | 9 | 2.1 [0.9–9.1] |

## Mass flow

Let G be **plasma** glucose in mg/dL and F an assumed absolute filtration
rate in mL/min. Do not enter a body-surface-area indexed eGFR. Around
threshold a smoothed transition represents heterogeneity in saturation
across filtering units. Its shape is a hypothesis. Assume a uniform
distribution of effective limits between a and 2μ−a, with μ = 33700/139
mg/dL, a scale from the ratio of the two group means above. Scaling the
maximum proportionally to F is another assumption.

```text
w = 2(μ−a)
s(G) = 0                            if G ≤ a
       (G−a)² / (2w)               if a < G < a+w
       G−μ                          otherwise
filtered = G F / 100
excreted = [s(G) + ε(G−s(G))] F / 100
returned = filtered − excreted
```

All rates are mg/min. ε defaults to 0.0003. The two boundaries are
continuous in both value and slope. At high G the maximum returned is
(1−ε) μ F / 100. Within each minute the same four Runge–Kutta stages
used by the circulating model integrate filtered and excreted mass.
Only **net excretion relative to fasting** changes circulating glucose,
divided by its distribution space of 1.88 dL/kg. Fasting loss is
implicitly balanced in the resting state. Filtered mass can count
recirculating molecules many times. It must never be added to oral intake.

A newly opened viewer sets `person.renal` explicitly. For older files
and published protocol comparisons without the field the historical
high-glucose sink stays in place. `metabolism(run).renal.coupled` reports
whether the new equation replaces that sink. A detached reconstruction
has no effect on circulating glucose. A future void never selects the
renal equation or changes a preceding value.

The baseline volume rate defaults to 0.8 mL/min, the rounded
[weighted spot median](WATER.md) from NHANES. The water study's optional
collection tool uses a different convention, the rounded mean of 1 mL/min.
Use the minute increments of modelled surplus diuresis once. Add the
background, then delay water and glucose together for an assumed five
minutes. Fill that line with resting production at time zero. The initial
100 mL in the bladder is separate. Its initial concentration defaults to
fasting excretion divided by background flow. One can instead enter
volume and concentration, including zero.

At t, first admit the delivery over (t−1,t], then sample and remove the
selected fraction of the well mixed contents. If M mg are dissolved in V
mL, the concentration is 100 M/V mg/dL or 0.1 M/V percent weight/volume.
A void removes the same fraction of both quantities. An empty bladder
has no concentration. The clock does not automatically infer urgency,
capacity or a void. Long timelines without voids can have implausible
accumulations. Water and glucose bookkeeping cover these compartments
only. The code does not model osmotic diuresis, vasopressin, changing
filtration, medication, kidney disease, pregnancy or feedback from
bladder stretch. Background flow and transit can vary substantially.

## A failed stress test

In Table 1 of Ferrannini et al., 12 controls at a target of 22 mmol/L
had median clearance 163 mL/min and excretion 0.69 mmol/min
(124.3 mg/min) during the saline period. Entering the target 396.34 mg/dL
and 163 mL/min gives **251.0 mg/min**, approximately twice the
observed median. The protocol included volume expansion and controlled
hormone levels. This comparison combines separate medians and a glucose
target. The equation cannot support quantitative inference at high
glucose. The fixed threshold and capacity, absent insulin effect on renal
transport and missing osmotic water loss are candidates for revision.

A second sensitivity check uses deliberately extreme input. In a
synthetic 72 kg profile at 08:00 with fasting glucose 90, enter 300 g
carbohydrate, 84 g fat, 24 g protein, GI 65, 20 minutes eating, no
extra drink and one void at minute 80. Changing only a from 190 to
171 mg/dL gives blood glucose near 135 mg/dL in both runs, but the
simulated sample changes from about 5.3 to 23.4 mg/dL. This is far
outside the mixed-meal comparisons. No one consumed this meal for this
project. Unknown prior volume, unmeasured fibre, an incorrect glucose
peak or a different parameterization could dominate the result.

## Replicate

```sh
node tests/world_dynamics.cjs
node - <<'JS'
require('./src/human_worldmodel/studio3d/assets/hwm_dynamics.js')
const D = globalThis.HWMStudio.Dynamics
console.log(D.filtrationAt(22 * 18.0156, {filtration:163}))
for (const threshold of [190,171]) {
  const r = D.plan({renal:{threshold}}, [
    D.makeEvent('meal',0,{amount:300,duration:20,fat:84,protein:24}),
    D.makeEvent('void',80)
  ])
  const {renal} = D.metabolism(r)
  console.log(threshold, r.data.glucose[80], renal.samples)
}
JS
```

The numerical tests verify continuous knees, steady fasting, nonnegative
fluxes, recovery of the transport maximum, exact RK stage accounting,
initial and delayed inventory, empty and partial collections, no
double-counting, unchanged prior states and unit conversion. Measuring
individual performance will require joint timed glucose, urine volume
and urine glucose, with prior voids and actual collection times, plus a
participant-disjoint evaluation.

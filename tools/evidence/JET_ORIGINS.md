# Can one meal’s glucose be distinguished in one urine sample?

[Meal label](ORAL_LABEL.md) · [Bilateral transport](JETS.md) · [Independent checks](jet_origins.py)

**Only with additional assumptions.** A model can give the same blood glucose,
urine volume and total urinary glucose, yet different fractions of that glucose
can originate from the marked meal. We give explicit assignments attaining
both endpoints of a conditional interval. This is a model study of a fictional
adult. It measures neither personal health nor a food’s causal effect.

## What is observed

The [forward calculation](../../src/human_worldmodel/studio3d/assets/hwm_jet_trace.js)
takes a meal or a timed portion and follows its digestible carbohydrate in mg
of glucose equivalents. The day’s stomach, intestine, circulating pool, renal
excretion, remaining losses and fluid production are fixed. A constant fraction
of absorbed material reaches the circulating pool. The rest is accounted for
before systemic appearance. Unmarked material is present in the opening pool,
bladder and both lines. Neither the mark nor the alternative clock feeds back
to the day.

The target is the **withdrawn sample** at a scheduled void, the **remaining
bladder contents** just after one or the **current contents** between voids.
Two denominators matter. The marked fraction in a sample divides its marked
mg by all glucose mg in that sample. Recovery divides the same marked mg by
the digestible carbohydrate equivalents consumed from the marked portion by
that time. A ratio with zero denominator is undefined. Neither is the
concentration of glucose in the fluid. Removing a meal and rerunning a day
would change other flows as well.

For the mixing example, total input I, loss O, marked input L and renal
loss E are constant *rates* within a minute. Within that minute the pool B
is linear with slope I − O. The marked fraction f satisfies

```text
B df/dt = L − I f
marked renal loss rate = E f
```

Use the [analytic mean](../../src/human_worldmodel/studio3d/assets/hwm_oral_label.js)
over each fractional minute. Interpolating marked excretion linearly between
minute ends can put part of a dose into a packet too early. We evaluate its
integral at both boundaries of each packet. The pulse train and water are
unchanged. The illustrative exchange adds the same unmarked input and mixed
output per minute. It cancels in the total equation while altering f.

## Reconstruct the contribution of each pulse

Let G be the cumulative delivered fraction of a pulse as specified in
[JETS.md](JETS.md). Between two consecutive voids a and b, a pulse
contributes G(b) − G(a) of its contents. Multiply by the fractions surviving
each intervening void and, at the target, by the selected fraction. Sum
these contributions over the windows. Subtract the pre-day part G(0)
on the first window. This procedure includes a pulse on both sides of
a void boundary. The same calculation on the opening bladder stock uses
only the survival and target factors.

The resulting coefficient for an entire mixed pulse applies to all its
source times. Add the two sides’ coefficients multiplied by their respective
production shares. This gives a retention weight w(t) from zero to one.
It may fall near an ongoing final arrival even as formation time increases.
A priority based only on recency would then be unreliable. Split the day
at each minute boundary and each change of weight. Additional splits inside
these intervals leave the feasible totals unchanged under constant rates.

## What conservation alone permits

On interval j, let I, O, L and E now be **amounts** for that interval,
and B the closing pool. Keep total inputs, outputs, marked inputs, water,
all clocks, proportional splitting, mixing within each packet and bladder
mixing fixed. Relax only the assignment of marks to outgoing circulating
glucose. Marked excretion x, other marked loss y and closing marked stock s
obey

```text
s[0] = 0
s[j] = s[j−1] + L[j] − x[j] − y[j]
0 ≤ s[j] ≤ B[j]    0 ≤ x[j] ≤ E[j]    0 ≤ y[j] ≤ O[j] − E[j]
target marked mass = sum over j of w[j] x[j]
```

Each interval assignment can use constant rates, since linear interpolation
between feasible inventories stays between zero and the linear total pool.
The model permits immediate pass-through, omits history-dependent removal
rules and gives no physiological plausibility to the most extreme paths.

### Backward solution with a witness

The [browser solver](../../src/human_worldmodel/studio3d/assets/hwm_jet_allocation.js)
works with the marginal value of a unit of marked inventory. After the final
interval, the remaining pool has value zero at every mass up to its capacity.
Represent this function by slots with value zero. Work backwards.

1. Combine the future slots with E slots of value w and O − E slots of value
   zero for the two present exits. These are divisible amounts. Their combined
   capacity is B[j] + O[j], which equals B[j−1] + I[j].
2. Given a marked incoming stock s, the best value fills the highest-valued
   s + L slots. Exchanging any lower-valued occupied slot for a higher vacant
   one proves this step. The best future slots for any chosen carry can be
   used by induction. In case of ties select a consistent order.
3. As s ranges from zero to B[j−1], the top L slots are always marked. The
   bottom I − L slots are always unmarked. Remove these two amounts, record
   marked assignments at their destinations, and pass the ordered remaining
   slots to the preceding interval. The additive value of slots already
   filled is independent of s.
4. At the beginning the opening inventory is unmarked. Reversing the order
   of preference gives the minimum. Replay both assignments forward to check
   every capacity, balance and objective.

The two endpoints are attainable in this accounting model. Convex combinations
give every intermediate value. The endpoints are **not** a population interval,
a confidence limit or a limit on human physiology. They condition on a
particular full glucose trajectory. Even this degree of information exceeds
what a single timed specimen can provide.

[Time of systemic entry and an exploratory counterexample](MEAL_TIME.md) connects individual minutes to these jets and tests when an earlier withdrawal reverses the direction of the timing difference.

## Designed comparisons

The [generator](jet_origins.cjs) uses the same 71.92 kg demonstration
profile as the browser regression tests. All intake lasts 20 minutes. For
30, 75 or 120 g the command specifies a glycaemic index of 0.65. The 300 g
case uses the food table’s full box and its other nutrients. That case is
beyond the 160 g comparison range. The four cases do not form a controlled
dose-response experiment.

Cross each input with waits of 30, 60 or 120 minutes after finishing, two
histories (alone or adding 500 mL of water at minute 24 and a 60% void at
minute 42), two delivery settings (default or a fill trigger with 37/63 s
periods, 20/80% phases, 42% left share and 3.8 s width), and exchanges of
0 or 5 mg/kg/min. In 48 pairs, changing the exchange preserved total volume,
mass and concentration exactly. The drop in the marked share across the
design had minimum, median and maximum **0.714, 6.174 and 20.553 percentage
points**. The scenarios are equally enumerated and show no population
frequencies. Add two single-portion cases for 98 calculations.

For the 60-minute wait, single intake, default regular pulses, no extra
exchange and a full withdrawal at minute 80, all cups contain 164 mL.

| Mark | Glucose in cup (mg) | Mixed marked mass (mg) | Marked share | Recovered from marked intake | Feasible marked mg |
| --- | ---: | ---: | ---: | ---: | ---: |
| 30 g | 6.89655 | 0.65921 | 9.56% | 0.002197% | 0–2.73603 |
| 75 g | 7.24711 | 1.32325 | 18.26% | 0.001764% | 0–3.08659 |
| 120 g | 7.57280 | 1.82244 | 24.07% | 0.001519% | 0–3.41228 |
| Box, all | 9.79949 | 3.91951 | 40.00% | 0.001307% | 0–5.63897 |
| Box, first twelfth | 9.79949 | 0.45800 | 4.67% | 0.001832% | 0–5.63897 |
| Box, last twelfth | 9.79949 | 0.21941 | 2.24% | 0.000878% | 0–5.01004 |

The last two marks cover equal **times** during uniform eating. A mark
does not change total intake. All twelve *mixed* contributions add to the
whole-meal contribution. Separately maximized contributions cannot be
added because their extremal assignments may conflict. The mass attributed
to the entire box under mixing fell to 3.27737 mg with the higher exchange.

## Reproduction and limitations

```sh
node tests/world_jet_trace.cjs
python -m tools.evidence.jet_origins
python -m tools.evidence.jet_origins --verify
python -m pytest -q tests/test_jet_origins.py
```

The optional verification uses NumPy and SciPy. The Python calculation
takes the browser’s total minute fluxes and packet timetable as inputs.
It recomputes each packet's arrival and survival **forward** through all
withdrawals. It partitions on every packet boundary and integrates the
marked inventory with RK4 in steps of at most 2.5 seconds. Two separate
HiGHS linear programs solve the extrema using an explicit state per
interval. With SciPy 1.18.1 the largest absolute difference over all four
mass checks and 98 simulated cases was below 3 × 10⁻¹³ mg. The numerical
acceptance threshold is 2 × 10⁻⁷ mg. The Node tests also compare 512 small
integer allocation problems against full enumeration, including zero
capacities, non-monotone weights and competing destinations.

These tests share the same modeled inputs. Agreement does not validate
them against people. [Edinburgh et al.](https://doi.org/10.1152/ajpendo.00163.2018)
provided a blood-side check in which the existing model missed important
features of plasma enrichment, as detailed in [the earlier analysis](ORAL_LABEL.md).
[Polidori et al.](https://doi.org/10.2337/dc12-2391) measured plasma
tracers and collected urine at 0–2 and 2–6 hours to determine glucose and
creatinine concentrations. Those total glucose measurements cannot test
the food-specific marked fraction in a timed cup. [Other public comparisons](COLLECTION.md)
have different collection times and endpoints. None supports a claim of
validated individual meal attribution. No default parameter was fit here.

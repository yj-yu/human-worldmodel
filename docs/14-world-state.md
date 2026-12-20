# Intraday whole-body scenarios

The studio computes paired trajectories for one simulated adult. Both runs share the same starting parameters, clock and duration. The default reference excludes all scenario events. Pinning a different schedule changes the reference. The vertical cursor samples **elapsed whole minutes**, including minute zero before intake. A day boundary wraps the clock without resetting physiology. The default horizon includes three hours after the last event, with a minimum of six hours and a maximum of 24. Events cannot extend past minute 1440.

This model explores hypotheses. It has no clinical or individual predictive validation. Do not use it for diagnosis, triage, treatment, food or medication dosing, exercise clearance or decisions about a real person's safety. It does not simulate medications, illness, pregnancy, children or specific chronic disorders. A simulated high or low value is not a laboratory result.

## Working with the simulator

Open the [whole-body workspace](https://yj-yu.github.io/human-worldmodel/#world) for a synthetic walking example. Use `/` to write a Korean or English scenario, then press Enter. For example, try “60g carbs, 30 min later walk at 5.5 km/h for 30 min”. Edit each event to check times, amounts and inferred defaults. The [optional multilingual model](../tools/pages/LANGUAGE.md) only proposes event labels. Its suggestions require confirmation. Dictation requires locally available browser speech recognition for the active language.

Pin a scenario, change a single event and drag the time cursor to compare. Choose a metric to see the trajectory, sensitivity band and change at that minute. The expanded chart allows switching to individual contributions. In Layers, isolate a group, combine opacities, or move the reveal boundary. A color on a layer shows the direction and scaled magnitude of a related whole-body variable. The shading does not represent local tissue concentration, anatomical injury or blood supply. The heart and lungs animate at simulated rates while the timeline controls the scenario clock independently. [Mesh provenance and simplification](../tools/atlas/README.md) document the reference geometry.

Drag the body to rotate. Hold Shift with arrow keys to pan, use + and − to zoom and 0 to fit. Select a structure to see its name or open the detailed 3D atlas. The gallery is also available with G. The hash `#overview` opens the five-scale Studio directly. Use the body button to return.

Edits last for this tab session. Public HTML downloads contain the initial synthetic payload and reference anatomy. Private Studio exports may include the original local payload and must be handled accordingly. Both exclude scenario text, comparisons, local reading files and optional model weights. A separately downloaded simulation CSV reflects edited parameters and can be sensitive.

## What the numbers mean

- Public data describe a synthetic adult. The solver reads resting heart rate, fasting glucose, peak oxygen uptake, resting cardiac output and mass from the studio world state where available. Age and breathing rate have separate defaults. Unsupported or missing values fall back to the declared defaults. Reference bounds are software input limits.
- A supplied profile changes initial conditions. It cannot establish the accuracy of the resulting dynamics. Geometry is a reference anatomy, independent of these parameters.
- Optional observed samples use the header `minute,hr,glucose`. Minutes are elapsed minutes from the selected start. Heart rate in bpm or glucose in mg/dL may be omitted. Use only numerical samples without identifying columns. Samples are compared at their exact elapsed minutes, with no interpolation, smoothing, fitting or adjustment for sensor lag. MAE measures mean absolute error. Bias is the mean of simulation minus observation. These summaries cannot validate a model from a few samples.
- The envelope shows the min–max across the nominal run and 24 fixed Halton perturbations. It covers chosen parameter variations only. It has no probability coverage or diagnostic interpretation. Missing mechanisms and measurement error can dominate this band.
- An event contribution at a time point equals the current value minus the value from a new run without that event. These differences need not add up. The pinned comparison uses a complete alternative schedule and can differ from the individual contributions.

## Equations, units and modifications

The browser implementation is in [hwm_dynamics.js](../src/human_worldmodel/studio3d/assets/hwm_dynamics.js). It is local, deterministic and has no runtime dependencies.

### Carbohydrate appearance, glucose and insulin

The [Python source](../src/human_worldmodel/simulation/physiology_ode.py) is a reduced model inspired by Dalla Man, Rizza and Cobelli, *Meal Simulation Model of the Glucose-Insulin System*, IEEE TBME (2007). It is not the complete UVA/Padova simulator. The JavaScript reference pathway reproduces that repository implementation with a fixed one-minute fourth-order Runge–Kutta step. Exercise and its two-hour decaying tail are sampled at interval midpoints. Activity uses the highest current load. Meals enter through solid stomach, liquid stomach and gut compartments. Plasma glucose, remote insulin action and plasma insulin feed back on each other. Clock time sets the insulin sensitivity rhythm.

The interactive pathway deliberately differs in the following ways.

1. A separate tract retains each meal's glycemic index during emptying. A normalised distribution of 46 one-minute bins starting at the meal time conserves input carbohydrate mass and prevents an effect before entry. Food names approximate grams of carbohydrate. Fat, protein and fiber are omitted. Mixed-meal kinetics use a rapid fraction 0.20 × GI / 0.65 entering the liquid compartment, with the balance undergoing slow transfer from the solid pool. Transfer rates are 0.01, 0.06 × (0.7 + 0.6 × GI) and 0.06 per minute. Net systemic availability is 0.8.
2. Insulin secretion above baseline starts at fasting glucose to give a stationary resting state. Interactive glucose effectiveness is 0.03 per minute. Remote disposal is multiplied by 1.5 × clamp((G − basal) / 25, 0, 1) to attenuate it near baseline. An empirical buffer attenuates exercise uptake below baseline and adds restorative flux more than 4 mg/dL below baseline. There is no mechanistic glucagon or hepatic glycogen model.
3. Sleep shortfall reduces the insulin sensitivity coefficient by 3.5% per hour below the eight-hour reference. A stress response adds at most 0.32 mg/dL per minute to the nominal input. Both terms are exploratory couplings.
4. Values outside the model's working range are marked. Neither excursions nor their timing are calibrated to an individual's glucose response.

### Circulation, respiration and work

- For walking and running the ACSM equations use speed S in metres per minute and grade G as a fraction. Gross oxygen cost in mL/kg/min is 3.5 + S × (0.1 + 1.8G) for [walking](https://doi.org/10.2486/indhealth.2024-0015), or 3.5 + S × (0.2 + 0.9G) for [running](https://doi.org/10.3390/sports11120235). The controls accept 0–15 percent uphill. This does not model downhill movement. The assumptions are approximate, especially when extrapolating to fast walking, slow running or high intensity. Cycling interpolates approximate speed-to-MET anchors. Resistance exercise uses a session-average MET. Carried load, wind, technique and anaerobic work are omitted.
- The normalized oxygen reserve is capped at 95% and a flag identifies greater demand. Except for walking, heart rate uses the same fraction of heart-rate reserve and the population relation 208 − 0.7 × age from Tanaka et al., *Age-predicted maximal heart rate revisited*, JACC (2001). It cannot establish a person's maximum. Heart rate and oxygen uptake approach targets exponentially, with slower recovery. Heart rate uses 0.65 and 2.1 minute rise and recovery time constants. The motion offset in bpm is 10 for walking, 6 for cycling and 12 for running and resistance exercise, scaled by remaining fractional reserve. Walking pulse uses an empirical demand fraction of (gross oxygen cost − 3.5) / (0.60 × fitness + 0.40 × 48 − 3.5), limited to 0.95. This shrinks the influence of an uncertain fitness proxy and does not change metabolic demand. The 48 is a tuning constant in mL/kg/min. Activity energy integrates excess oxygen use at 4.9 kcal per litre, excluding resting expenditure.
- The optional **prior walking observation** uses a separately entered heart rate at minute two of a constant walk with known speed and grade. Take the difference between recorded pulse and simulated unadjusted pulse at minute two, multiply by 0.70, limit to ±20 bpm and add to the walking pulse target. The activity component cannot lower the target below the resting pulse. Both schedules share the same offset. It has no effect on other signals. Walking can influence subsequent recovery. No automatic fitting to the comparison CSV occurs. An observation used for adjustment cannot also count as an independent check.
- Cardiac output starts at the reference value and rises about 5 L/min per L/min of additional oxygen uptake. Breathing frequency follows a quadratic reserve relation. Mental stress, heat, caffeine and previous sleep add heuristic autonomic responses. These surrogates do not solve pulmonary gas exchange, arterial pressure or beat-to-beat hemodynamics. Exercise shifts multiple outputs through common input demand.
- Sweat follows the exercise approximation in [respiratory_renal.py](../src/human_worldmodel/plugins/respiratory_renal.py) plus a temperature term with lag. The displayed water change is recorded water absorbed with an 18-minute time constant minus extra sweat. It excludes unlogged fluid, basal losses, urine, water in food and coffee, humidity, electrolytes and acclimation. It is **not** total hydration status.
- Caffeine uses linear superposition of the oral Bateman function in [pkpd.py](../src/human_worldmodel/biology/pkpd.py) with reference clearance, absorption rate 2.2/h, bioavailability 0.99, volume 0.65 L/kg and half-life five hours. No genotype, organ impairment or drug interactions are inferred.
- Sleep pressure uses an illustrative exponential homeostatic process S, with time constants 4.2 hours asleep and 18.2 hours awake. The previous night starts at a fixed relative drive of 0.71. The schedule assumes wakefulness throughout. This is an abstract drive, independent of caffeine, not a fatigue, sleep quality or performance measurement.

The sensitivity calculation varies insulin sensitivity (±27%), gastric emptying (±22%), estimated maximal heart rate (±10 bpm), movement cost (±12%), heart-rate and uptake time constants (±25%), sympathetic response (±35%), caffeine half-life (3–7 h) and sweating (±35%). Intervals are design choices, not empirically estimated distributions.

## Source review and limits

The interactive absorption, feedback, posture and heart rate onset assumptions were informed by descriptive public-data comparisons. [Reproduction protocol and results](../tools/evidence/README.md) include the remaining errors and a zero-change benchmark. In particular, the model overpredicts early mixed-meal responses and underpredicts running and cycling pulse in the small study samples.

| Question | Source checked | Limited inference used here |
|---|---|---|
| Is glucose handling affected by clock time? | [Morris et al. 2015](https://doi.org/10.1073/pnas.1418955112) | Direction of the diurnal effect. The 22% amplitude comes from the project. |
| Does sleep restriction affect insulin sensitivity? | [Rao et al. 2015](https://doi.org/10.1210/jc.2014-3911) | Multi-night experimental restriction. No validation of a linear single-night correction. |
| Does walking after meals matter? | [DiPietro et al. 2013](https://doi.org/10.2337/dc13-0084) | Small study of older adults. The exercise tail is a model assumption. |
| Can a sensor be equated with plasma? | [Basu et al. 2013](https://doi.org/10.2337/db13-1132) | Interstitial and blood glucose can differ in timing. |
| How is pulse related to work? | [Tanaka et al. 2001](https://pubmed.ncbi.nlm.nih.gov/11153730/), [Swain et al. 1998](https://pubmed.ncbi.nlm.nih.gov/9502363/) | Population maximum and oxygen reserve are approximate. |
| How accurate is activity cost? | [2024 Adult Compendium](https://doi.org/10.1016/j.jshs.2023.10.010), [walking equation accuracy](https://pubmed.ncbi.nlm.nih.gov/32150498/) | Approximate metabolic equivalents. Actual energy expenditure varies. |
| Can cardiac output scale linearly? | [High-intensity exercise comparison](https://pubmed.ncbi.nlm.nih.gov/21791015/) | Linear scaling is limited at high intensity. |
| Can sweat loss or stimulant response be individualized? | [Baker 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5371639/), [Grzegorzewski et al. 2021](https://doi.org/10.3389/fphar.2021.752826) | Large intra- and interindividual variability. |
| Does sleep pressure equal alertness? | [Borbély 2022](https://doi.org/10.1111/jsr.13598) | Process S alone omits circadian drive and behavior. |

The review checked bibliographic records, abstracts and available open texts. It was targeted to the model and not a systematic literature review. No reference establishes patient-specific accuracy.

## Verification

Run `pytest -q tests/test_world_dynamics.py` with Node installed. The numerical reference tests compare 1,441 minute samples with the repository's Python RK45 model for three meals with and without exercise. Their maximum error bounds are 0.10 and 0.05 respectively in mg/dL for glucose and µU/mL for insulin, with mean absolute error below 0.01. Hourly caffeine concentrations are checked against Python to 0.00001 mg/L. The scenario tests independently exercise equilibrium, causality, response direction, energy and water accounting, clock dependence, parameter sensitivity, counterfactuals, input rejection and measurement residuals. Passing these checks demonstrates software behaviour only. Real-world validity and quantitative forecast accuracy remain unestablished.

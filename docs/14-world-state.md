# Intraday whole-body scenarios

The studio computes paired trajectories for one simulated adult. Both runs share the same starting parameters, clock and duration. The default reference excludes all scenario events. Pinning a different schedule changes the reference. The vertical cursor samples **elapsed whole minutes**, including minute zero before intake. A day boundary wraps the clock without resetting physiology. The default horizon includes three hours after the last event, with a minimum of six hours and a maximum of 24. Events cannot extend past minute 1440.

This model explores hypotheses. It has no clinical or individual predictive validation. Do not use it for diagnosis, triage, treatment, food or medication dosing, exercise clearance or decisions about a real person's safety. It does not simulate medications, illness, pregnancy, children or specific chronic disorders. A simulated high or low value is not a laboratory result.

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

1. A separate tract retains each meal's glycemic index during emptying. A normalised distribution of 46 one-minute bins starting at the meal time conserves input carbohydrate mass and prevents an effect before entry. Food names are approximations to grams of available carbohydrate. Fat, protein and gastric slowing by mixed meals are omitted.
2. Insulin secretion above baseline starts at fasting glucose to give a stationary resting state. An empirical buffer attenuates exercise uptake below baseline and adds restorative flux more than 4 mg/dL below baseline. There is no mechanistic glucagon or hepatic glycogen model.
3. Sleep shortfall reduces the insulin sensitivity coefficient by 3.5% per hour below the eight-hour reference. A stress response adds at most 0.32 mg/dL per minute to the nominal input. Both terms are exploratory couplings.
4. Values outside the model's working range are marked. Neither excursions nor their timing are calibrated to an individual's glucose response.

### Circulation, respiration and work

- For level walking and running, gross oxygen cost in mL/kg/min is 3.5 plus speed in m/min times 0.1 or 0.2 respectively, following the ACSM metabolic equations. Very slow running and fast walking extrapolate those equations. Cycling interpolates approximate speed-to-MET anchors. Resistance exercise uses a session-average MET. Slope, load, wind, technique and anaerobic work are omitted.
- The normalized oxygen reserve is capped at 95% and a flag identifies greater demand. Heart rate uses the same fraction of heart-rate reserve and the population relation 208 − 0.7 × age from Tanaka et al., *Age-predicted maximal heart rate revisited*, JACC (2001). It cannot establish a person's maximum. Heart rate and oxygen uptake approach targets exponentially, with slower recovery. Activity energy integrates excess oxygen use at 4.9 kcal per litre, excluding resting expenditure.
- Cardiac output starts at the reference value and rises about 5 L/min per L/min of additional oxygen uptake. Breathing frequency follows a quadratic reserve relation. Mental stress, heat, caffeine and previous sleep add heuristic autonomic responses. These surrogates do not solve pulmonary gas exchange, arterial pressure or beat-to-beat hemodynamics. Exercise shifts multiple outputs through common input demand.
- Sweat follows the exercise approximation in [respiratory_renal.py](../src/human_worldmodel/plugins/respiratory_renal.py) plus a temperature term with lag. The displayed water change is recorded water absorbed with an 18-minute time constant minus extra sweat. It excludes unlogged fluid, basal losses, urine, water in food and coffee, humidity, electrolytes and acclimation. It is **not** total hydration status.
- Caffeine uses linear superposition of the oral Bateman function in [pkpd.py](../src/human_worldmodel/biology/pkpd.py) with reference clearance, absorption rate 2.2/h, bioavailability 0.99, volume 0.65 L/kg and half-life five hours. No genotype, organ impairment or drug interactions are inferred.
- Sleep pressure uses an illustrative exponential homeostatic process S, with time constants 4.2 hours asleep and 18.2 hours awake. The previous night starts at a fixed relative drive of 0.71. The schedule assumes wakefulness throughout. This is an abstract drive, independent of caffeine, not a fatigue, sleep quality or performance measurement.

The sensitivity calculation varies insulin sensitivity (±27%), gastric emptying (±22%), estimated maximal heart rate (±10 bpm), movement cost (±12%), heart-rate and uptake time constants (±25%), sympathetic response (±35%), caffeine half-life (3–7 h) and sweating (±35%). Intervals are design choices, not empirically estimated distributions.

## Verification

Run `pytest -q tests/test_world_dynamics.py` with Node installed. The numerical reference tests compare 1,441 minute samples with the repository's Python RK45 model for three meals with and without exercise. Their maximum error bounds are 0.10 and 0.05 respectively in mg/dL for glucose and µU/mL for insulin, with mean absolute error below 0.01. Hourly caffeine concentrations are checked against Python to 0.00001 mg/L. The scenario tests independently exercise equilibrium, causality, response direction, energy and water accounting, clock dependence, parameter sensitivity, counterfactuals, input rejection and measurement residuals. Passing these checks demonstrates software behaviour only. Real-world validity and quantitative forecast accuracy remain unestablished.

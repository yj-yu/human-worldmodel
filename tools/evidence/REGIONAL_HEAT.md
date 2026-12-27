# How far does a room-temperature fit travel?

[Before scoring](https://github.com/yj-yu/human-worldmodel/blob/8518956/tools/evidence/REGIONAL_HEAT_PROTOCOL.md) · [Code](regional_heat.py) · [Results and session errors](regional_heat.json)

## Cyclic room conditions

The physical model tracked some of the change at all three sites. The simplest fitted comparator was competitive within these room cycles, then failed under targeted airflow. That distinction matters when choosing what to show on a body as someone moves through different conditions.

La Rochelle contributes 72 exposures in 18 concurrent groups. For each sensor and method we subtracted its own mean at minutes 26–30. The endpoint is mean absolute error (MAE) of changes in °C over 30 subsequent non-overlapping five-minute blocks, averaged over the three channels and exposures. Positive bias means the prediction ran warmer than the measurement. Only the two slope models learn from this dataset. Each holds out all four records from a start, restricting training to its season.

| Predictor | Chest | Upper arm | Forearm | Overall | Bias | Improved over hold |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Hold at baseline | 0.715 | 1.128 | 1.052 | 0.965 | +0.295 | – |
| JOS-3 | 0.471 | 0.756 | 0.682 | 0.636 | +0.086 | 71/72 |
| JOS-3 × slope | 0.434 | 0.512 | 0.483 | 0.476 | +0.057 | 69/72 |
| Filtered room × slope | 0.402 | 0.461 | 0.487 | 0.450 | +0.057 | 67/72 |

Primary comparison, JOS-3 minus hold, **−0.329°C**. The separate 95% descriptive session bootstrap intervals were −0.486 to −0.390 in the cool season (10 starts) and −0.208 to −0.176 in the warm season (8). There is no pooled interval, as some people may have participated in both seasons. Without baseline subtraction the physical model had 1.880°C MAE and +1.699°C bias. Absolute error reached 2.689°C over the upper arm. The records include different sensor methods. Upper arm and forearm are mapped to pairs of segments. A point reading and a modeled surface mean need not coincide.

## Applying the room fits in Perugia

The fan experiment contributes 14 adults and 20 subsequent five-minute blocks. The clock starts with the first recorded skin sample, 30 minutes after scheduled arrival. The fan was aimed at the back of the neck. Its anemometer was 90 cm from the neck. We tested two assumptions about where to apply the recorded air speed. Both are approximations.

| Predictor | Three-site MAE | Neck MAE |
| --- | ---: | ---: |
| Hold at baseline | 0.402 | 0.798 |
| Uniform speed | 0.358 | 0.760 |
| Speed at neck only | 0.446 | 0.701 |
| Uniform speed × room slopes | 0.348 | – |
| Speed at neck only × room slopes | 0.512 | – |
| Filtered room × room slopes | 0.549 | – |

The slope models were trained on all 72 room exposures. No Perugia outcome was used to estimate the slopes. The filtered room model lost to holding the baseline for all 14 participants. It has no air-speed input. Applying the speed everywhere decreased three-site error but increased neck error relative to applying speed only at the neck. Neither ranking identifies the actual air flow.

## Exploratory change after scoring

The uniform 0.6 clo estimate includes the chair. The protocol describes a short-sleeve shirt. After seeing the small predicted neck response we kept the local air-speed assumption and changed only the neck insulation to 0 clo. **This was an additional run on the same data.** It changes the overall insulation too. The original predictions and scores are retained.

* Mean measured change in the four blocks with mean air speed above 1 m/s (ending at 45, 60, 95, 110 minutes) was −1.636°C. Predictions averaged −0.265°C with uniform clothing and −1.806°C with the neck uncovered.
* Across all 20 blocks, neck MAE fell from 0.701 to 0.420°C. Twelve of fourteen improved. Sensor exposure, timing, local wind speed, chair effects and insulation at other sites remain unresolved. A smaller error here cannot establish actual insulation or causality.
* A useful independent test would randomize real collars and airflow, measure speed and temperature at each skin site, and hold out participants before varying local heat-transfer assumptions. None of these comparisons validates core temperature, sweat loss, exercise, heat safety or treatment.

## Reproduction

Use Python 3.12 with NumPy 2.4.3, openpyxl and pythermalcomfort 4.9.1. Keep original files outside the repository. Under a common directory, place **ANTHROPOMETRIC.xlsx**, **ENVIRONMENTAL.xlsx**, **SCHEDULE.xlsx** and **SKIN TEMP.xlsx** in each numbered folder below. The script checks eight SHA-256 hashes. Run `python -m tools.evidence.regional_heat /path/to/parent` to check the report and the app aggregates. Add `--write` to regenerate. Numerical tests and fold checks run without a simulator or source data via `pytest tests/test_regional_heat.py`.

* 21543279 — [Vellei et al. (2022), cyclic conditions, v3](https://doi.org/10.6084/m9.figshare.21543279.v3), [article](https://doi.org/10.1016/j.buildenv.2022.109677).
* 21878520 — [Vellei et al. (2023), time-of-day experiment, v1](https://doi.org/10.6084/m9.figshare.21878520.v1), [article](https://doi.org/10.1038/s41598-023-29615-8).
* Both sources use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The app stores grouped averages, quartiles and modeled responses only. It references the five-minute baseline separately per exposure before aggregating. Environmental means cover the five forcing minutes immediately preceding each endpoint.
* [Takahashi et al. (2021)](https://doi.org/10.1016/j.enbuild.2020.110575) describe JOS-3. [Tartarini and Schiavon (2020)](https://doi.org/10.1016/j.softx.2020.100578) describe the Python package. The exact implementation used here is [pythermalcomfort 4.9.1](https://pypi.org/project/pythermalcomfort/4.9.1/).

## Browser implementation

[JavaScript](../../src/human_worldmodel/studio3d/assets/hwm_thermal_network.js) implements the default JOS-3 options in pythermalcomfort 4.9.1. The head and pelvis have separate muscle and fat nodes. Other segments include these tissues in the deep compartment. The 12 limb segments also have superficial veins. These 84 compartments share a central blood pool. Each implicit step accounts for thermal storage, generation, conduction, directional perfusion, evaporation, respiration and sensible exchange with the environment. The fixed cardiac index and default cold-response options follow the reference. The browser solves the linear system with distal segments first. Its reported energy balance uses end-of-step surface temperatures for the implicit dry flux.

* Run `python -m tools.evidence.thermal_reference` to verify the [synthetic reference](../../tests/thermal_reference.json). The [numerical tests](../../tests/world_thermal_network.cjs) check 4,080 compartment values over six profiles, including local forcing, exercise, recovery and three postures. Fluxes and flows use the reference package's reporting precision. A closed energy budget checks internal consistency.
* Run `python -m tools.evidence.regional_heat_verify /path/to/parent` with NumPy, openpyxl and Node.js. This [cross-check](regional_heat_verify.py) reads and aligns the source sheets separately and drives the browser implementation with 72 room and 42 fan replays, 18,420 one-minute steps in total. All reported site errors of changes and all browser temperature-response means agree to publication precision. The cross-check is limited to unscaled responses.
* Numerical agreement is separate from agreement with people. Rates of skin blood flow, evaporation and shivering in this implementation have **no human validation here**. Saturated air and a reversed vapor gradient can take the reference wetness equation outside its physical range. Avoid interpreting these states.

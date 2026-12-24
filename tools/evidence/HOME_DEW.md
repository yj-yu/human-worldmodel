# Four rooms, three glazed surfaces and a water balance

실내 22°C, 시작 습도 70%, 유리 13°C, 실내 온도에서 유입 공기 습도 40%로 설정한다. 기본 냄비로 8분간 조리한 뒤 100 W로 자전거를 12분 타고, 소파에서 20분 쉰다. 8분부터 거실 창을 활짝 열었을 때 **20분에 유리가 이슬점보다 따뜻해도 표면의 물은 바로 사라지지 않는다.** 40분이 되면 거실 유리는 마르지만 주방 유리에는 물이 남아 있다. 아래 계산은 가상 인물과 방에 설정한 가정을 점검한다. 실측 결로 시각이나 피부 상태를 예측하는 용도로 검증하지 않았다.

[Simulation](../../src/human_worldmodel/studio3d/assets/hwm_home_moisture.js) · [Checks](../../tests/home_moisture.cjs) · [Spectral calculation](home_dew.py) · [Separate UK sensor experiment](ROOM_MOISTURE.md)

## Replaying both branches

[Open the interactive comparison](https://yj-yu.github.io/human-worldmodel/#world/dew) · [Pair construction and export](../../src/human_worldmodel/studio3d/assets/hwm_home_dew.js) · [Interface](../../src/human_worldmodel/studio3d/assets/hwm_home_dew_view.js)

The history lens reuses the logged room and exposure for each visit. A plan ending in `, window condensation` first goes through the regular household parser and route builder. Its source zone for each planned minute comes from the air replay's sampled path. Earlier logged minutes initialise air, glass and clothing before that path. The independent trial keeps the current person's metabolic history but starts a new moisture ledger at the current minute. It omits travel and food intake, and models only preparation, effort and recovery. All three modes share the existing four-zone solver.

The A and B branches have separate air, glass and evaporative stores. By default B overrides the living-room sash after the switch. It can also match A's opening throughout and isolate water lifted by a cloth. Each wipe affects B at the selected minute. Changing supply RH, the assumed common glass temperature or the inter-room mixing rate affects **both** runs. Changing the opening affects exchange during the next minute. Wiping transfers water immediately at the displayed time. Both follow the same underlying activity, cardiac, ventilation, glucose and sweat-production series. The local vapour pressure affects evaporative fluxes. There is no feedback to core physiology, illness, meal uptake or urinary glucose.

Each CSV row describes an endpoint. The pair of rows at elapsed zero includes any prior history, with no preceding visit or source zone in the selected interval. To recover a flow during the selected plan, subtract that branch's starting cumulative reading. `body_vapour_g` equals `respiratory_g + shirt_evaporated_g + forehead_evaporated_g`. It excludes the pot, liquid stores, sweat on other skin, drips and other moisture sources. Relative humidity differences use percentage points. The two traces and time jumps are recomputed for the selected observable. The dry jump finds the first wet-to-dry transition in B after switching, at minute resolution. A later event can wet that window again.

With indoor and supply temperatures both 22°C, 70% starting RH and 13°C glass, the 40-minute experiment changes sign when the incoming RH changes. At 40% supply the final B−A depth is −8.89 µm. At 94% it is +9.86 µm. The positive contrast follows directly from the assumed outside moisture source. This is a sensitivity check. The UK event study did not measure window film, identify ventilation changes or estimate this contrast.

## Where each gram goes

The [floor plan](../../src/human_worldmodel/studio3d/assets/hwm_home_map.js) defines the rooms and pane rectangles for the solver and renderer. The kitchen and living room share an open floor. We partition it at x = −1.50 m, the same line used to name the room during a walk. Closed partitions use their centrelines. The horizontal bath wall meets the vertical bedroom wall at x = 1.90 m, z = 0.77 m. Each air volume is well mixed and 2.72 m high. No furniture volume is subtracted. Sliding the sash changes outdoor flow. Glass area stays constant even during overlap. Frames are included in the rectangular area approximation.

| Zone | Air (m³) | Modelled glazing (m²) | Connection to living room (m³/s each way at 1×) |
| --- | ---: | ---: | ---: |
| Living | 69.36000 | 7.22240 | — |
| Kitchen | 67.32000 | 8.31448 | 0.2448000 |
| Bedroom | 38.11264 | 2.93370 | 0.0268056 |
| Bathroom | 25.12736 | 0 | 0.0268056 |

Air in each zone exchanges 0.5 room volumes per hour with the supply. The additional flow through the open sash is the extra whole-home exchange rate multiplied by 199.92 m³ and applied to the living zone. The incoming humidity setting describes the air **at indoor temperature**. At high supply humidity opening the window can add water. The outdoor sky has no numerical effect. The circulating fan and particulate filter do not exchange air with outdoors.

For air mass of water M, volume V and concentration c = M/V in g/m³, the flux into room i is the sum of these terms in g/s.

- Qᵢⱼ (cⱼ − cᵢ) for each opening, paired with the opposite transfer in the neighbour. Q is 0.012 m²/s times the open area divided by an assumed exchange length of 1 m, multiplied by the selected mixing factor.
- Vented flow times (supply concentration − cᵢ).
- Water released at the hob while boiling and from a single occupant. A timed visit places the person in its recorded room. While no location is recorded for a wait or walk, the last known station is used, starting at spawn.
- The negative of the glass flux. Bulk excess above saturation goes to an unresolved liquid counter. It never silently disappears.

The air starts at the first visit's prescribed indoor temperature and humidity. The next explicit change in humidity sets all four air concentrations and appears as a signed control adjustment. A temperature change alone conserves water, allowing bulk saturation. Uncommitted edits do not change earlier minutes. The lens can test either an opening through the whole history or a change at a selected minute. At the exact change boundary only previously elapsed time has affected the water.

## Body and kitchen

[Partitional calorimetry](https://doi.org/10.1152/japplphysiol.00191.2018) motivates the respiratory latent term already implemented in the [heat equations](../../src/human_worldmodel/studio3d/assets/hwm_dynamics.js). We use the two endpoint oxygen uptakes for a minute, their mean in mL/kg/min times body mass times 20.5 J/mL divided by 60 to obtain watts. Multiply by 0.00127 (59.34 + 0.53 T − 11.63 p) and by 60/2426 to get g/min, bounded below by zero. T is indoor °C and p the local vapour pressure in kPa. This approximation extends the heat equation to minute-by-minute recovery. The normal net water comparison in the body omits background losses. Respiratory evaporation enters the air ledger once. It is not an extra debit on that comparison.

The daily model fixes extra sweat output. At the start of each minute local humidity drives evaporation from the [forehead](FOREHEAD.md) and [shirt](../../src/human_worldmodel/studio3d/assets/hwm_home_garment.js) and respiratory evaporation. The shirt and forehead receive disjoint amounts. Water retained, dripping, evaporated or outside the two patches sums to the secreted quantity. Only evaporation enters air. We assume 1 mL of sweat weighs 1 g. The rest of the skin, passive diffusion, other occupants and plumbing are unresolved. The dedicated comparison keeps its own drying state. The main diary and its prescribed-climate body and clothing comparisons remain unchanged.

The pan releases steam only from the computed boiling time until shutoff. We split on both fractional second boundaries and use the [same rate](../../src/human_worldmodel/studio3d/assets/hwm_home_hob.js) as the energy balance. The hob panel's independent single-volume tracer reports stove-origin water. It is not added again.

## Dew and liquid

Using the same saturation curve as the heat module, water vapour pressure p in kPa corresponds to c = p × 10⁶ / (461.52 × (T + 273.15)). Dew point is the inverse saturation curve at p. At zero vapour pressure there is no finite reported dew point. Negative readouts extrapolate the liquid-water curve. No ice nucleation or frost model is used.

At a pane, the equilibrium density uses the saturation pressure at the **pane** temperature and the gas conversion at **air** temperature. The mass transfer speed is 3.1/(1.2 × 1006) m/s from an illustrative heat/mass transfer analogy with unit Lewis number. Multiply it by area and the concentration difference to get the signed air-to-glass flux. Each local exchange is solved exponentially. Evaporation is limited by liquid already present. Above 80 g/m² the excess runs off. The retained mass per unit area has the same numerical value as a uniform liquid depth in µm. Individual droplet shapes are illustrations. The heat needed to maintain glass and air temperatures comes from an implicit thermostat. No glass heat capacity, frame thermal bridges, plume, wall sorption, latent warming, wind pressure or condensation elsewhere is inferred.

At every minute we check the following identity in grams.

```text
initial air + humidity adjustment + outdoor input
+ pot + breath + evaporated shirt sweat + evaporated forehead sweat
= air now + retained glass water + water on the cloth
+ outdoor output + runoff from glass + bulk excess
```

Surface evaporation and condensation are internal transfers. Their cumulative difference equals retained film plus drained liquid and water transferred to the cloth.

## What the cloth removes

[Open the experiment](https://yj-yu.github.io/human-worldmodel/#world/wipe) or use the wipe tool in B. Matching A's window isolates wiping from ventilation. Uncheck the match to vary both. A and B traverse the same route, including any explicit visits to the living window in a plan. The intervention takes place at the computed arrival minute. It has zero duration and carries no additional energy expenditure. A bare `wipe the window` enters the manual trial. Closing the experiment leaves the underlying diary unchanged.

[The brush](../../src/human_worldmodel/studio3d/assets/hwm_home_wipe.js) sweeps a disk of radius 72 mm in local glass coordinates. It rasterises the union of the resulting capsules at 416 × 384 cell centres per window. Each cell has the gross rectangular area divided by 159,744. Frame and trim cannot be marked. For a manual 3D stroke the depth-tested window mask also clips the footprint to exposed glass. The schematic fallback uses its own pane bounds. The keyboard pass and text command use a fixed path in physical coordinates independent of the camera. A mark on the sliding sash moves with the sash. This model retains the original gross-area convention for the total condensation flux, including the full pane when open.

The newest pass on a cell names its patch. At each pass a perfect cloth lifts the **current** local depth times newly touched area from every intersected patch, including rewet parts of earlier marks. Emptying the same place twice in the same minute adds no water the second time. The cumulative store is isolated, with no capacity limit, dripping, re-evaporation or redistribution. Up to 48 passes can be replayed in minute order, including a pass added during rewind. Each comparison mode owns its own interventions.

During condensation each patch grows by the same depth increment with separate runoff at 80 µm. During evaporation only wet area participates. For a vapour mass deficit D, rate k equal to transfer speed divided by room volume and remaining wet area A, possible loss per unit wet area in time t is D(1 − exp(−kAt))/A. If the shallowest film h empties first, the solver advances by −log(1 − Ah/D)/(kA), returns Ah to air and repeats with the smaller wet area. The droplets shown in the renderer do not drive this solve.

In the default closed-window comparison, one keyboard pass at minute 20 covers about 0.20634 m² and lifts 1.243 g. Free drawing changes the area. The export records the total on the cloth and the area and **present** water mass on the union of each window's marks. A second measurement of the same water on the glass would double-count it. No real wiping efficiency has been measured here.

## Numerical checks

A one-second step brackets a two-stage Heun update for air exchange with two analytic half-steps on the glazing. The clocks are split again at boiler transitions. Local drying and breathing sample humidity once per minute. No data read from the rendered image enters the update.

The independent Python calculation diagonalizes the symmetric system after scaling masses by the square roots of the room volumes. It uses the same accumulated body release per minute and the same fractional boiler times. It integrates exposure to both the glass and exhaust over each interval. Two surface temperatures (6 and 35 °C), three opening/mixing pairs (0% / 0.25×, 45% / 1×, 100% / 3×) and 40 minutes give **240 minute endpoints per step size**, four zones at each. The cold cases stay wet below the drainage cap and the warm ones stay dry.

| Step | Maximum error in one air volume (g) | One pane (g) | Cumulative exhaust (g) |
| --- | ---: | ---: | ---: |
| 6 s | 0.0242822 | 0.00159114 | 0.00265125 |
| 3 s | 0.00572724 | 0.00038630 | 0.00063675 |
| 1 s | 0.00061372 | 0.00004206 | 0.00006861 |

The separate single-pane tests solve two transitions with no inter-room exchange. One starts dry and reaches dew point. The other finds the time of complete evaporation by solving for zero integrated film. The tests check states a second before and after each transition. Twenty changing-room histories, 5,092 minute samples including their start times, closed the water ledger to within 0.00000005 g on the development machine. These tests check arithmetic and time integration. The [seven-home pressure study](ROOM_MOISTURE.md) did not establish transfer rates, glass temperature, droplet geometry or drying times in a real home.

```sh
node tests/home_moisture.cjs
python tools/evidence/home_dew.py
python -m pytest -q tests/test_home_moisture.py
```

## Rendering check

[Run the offline Chromium probe](../atlas/check_home_dew.py) with an installed Chromium and Playwright. It reads four actual RGBA frame sets with a completely open sash at an oblique angle. The probe checks a measured-in-model water film, a dry reference, a single wet zone and another dry frame. It tests a still and moving clear day, moving rain and still snow. Both the north and west windows use the scene depth mask. A liquid bead moves with its sheet of glass. The mask also excludes the opening when the outside weather has its own visible rain or snow.

```sh
python tools/atlas/check_home_dew.py
```

On the development adapter, the four frames included 313,260 pixels safely inside the opening. None changed by more than one colour code when applying the internal film. Changing only the living room water left the kitchen region unchanged within the same tolerance. Rewinding matched every original byte. Bead size, scattering, trails and specular reflections illustrate liquid coverage. They have no role in the calculation.

The probe also compares dry, wet, wiped and restored frames at six combinations of room, sky and opening. A ray test projects the ideal path independently of the liquid texture. With the living sash fully open, 1,420 of 3,349 interior test pixels were behind an obstruction on this adapter. Of the remaining 1,929, 1,857 changed by over four colour codes. All six scenes matched dry glass to one code inside the path and showed no spill beyond a 14 mm boundary margin. Undo restored the original bytes. The [numerical tests](../../tests/home_wipe.cjs) also checked 1,128 sample times under overlapping passes. The largest absolute balance residual was below 1.5 × 10⁻⁹ g. This tests conservation under the stated assumptions.

# Building the apartment

The Studio ships a small, original room generator and a baked three-channel texture. It loads no environment assets at runtime. The generated asset is checked in, so building the demo or playing a day does not require the baker.

## Reproduce

From the repository root, install Node.js 22 and use a separate Python 3.12 environment.

```sh
python -m venv .home-bake
source .home-bake/bin/activate
python -m pip install -r tools/atlas/requirements.txt
python tools/atlas/build_home.py --check
python tools/atlas/build_home.py
python tools/atlas/build_home.py --check
python -m pytest -q tests/test_home.py
```

Run the test with the project's development dependencies. The check compares the lamp parameters, probe coordinates, geometry (positions, normals, colour, material, layer and topology), texel packing, image dimensions and sample count. It decodes the file. It does not assume bit-identical ray intersections across CPUs. Regenerate after editing static geometry or light sources. Use `--dest /tmp/trial-light.js --samples 16` for a draft without modifying the checked-in asset.

## Visible and simulated state

- `hwm_home_map.js` defines metres, obstacles, interaction and walking targets. `hwm_home_room.js` and `hwm_home_mesh.js` build the apartment on both Node and the browser. The visible internal footprint is 9.8 × 7.5 m including partitions. The outer city and sky are scenery.
- Chart packing at 54 samples per metre uses a 2,048 × 2,048 texture, padded by a texel on each side. Embree intersects rays against the same triangles as the player sees. The channels encode hemispherical diffuse visibility, one soft sun direction and the contribution of practical lights. The camera shader mixes intensity with time and the light switch. At runtime the [moving sun](#moving-sunlight) replaces the reference direct beam when the shadow target is available.
- The same bake samples 15,210 interior points for the moving surfaces. The six ambient cube faces are stored as RGB8 slabs in +X, −X, +Y, −Y, +Z, −Z order along texture depth. Each sample holds indirect daylight, solar visibility and one quarter of the fixture irradiance. WebGL interpolates between probes and combines signed directions with squared normal weights. The fallback visibility mask modulates the cosine at the actual surface. A pair of depth passes handles direct shadows on supported devices. A coarse lattice can blur sharp lighting changes next to a wall.
- Twelve tapered capsules attached to the moving body approximate indirect contact shadows. For example, the forearms shade the lap in a seated pose. These follow the same pose in both mirrors. Software rendering during motion uses fewer vertices for the moving figure and skips the capsule shading. Pausing restores full detail.
- The fixed scene has 115,202 triangles. The avatar, props and pedals move independently. Two planar mirror passes are selected by eye position and visibility, one at a time. A reflected view-projection and a clipping plane at the glass keep the real wall out of the virtual camera. Reflections are single bounce.
- `hwm_home_screen.js` paints the desk and bike from at most 60 elapsed minutes and the current sample. The visible time can temporarily advance during an action. Cancelling returns to the last committed reading. Clothing, contact poses, decorative food and mirrors do not drive any biological output.
- `hwm_home_avatar.js` constructs the face, eyelids and hands in local millimetres and instances their cached surfaces in the moving skeleton. A contact point on each serving, rim or utensil is rotated into the inclined head frame to solve the wrist target. For the exercise bike, both views use the same inclined grip axis. The finger pads conform to its 28 mm radius before computing normals. Shape, gaze and poses are illustrative and do not measure ingestion, joint loads or sleep stages.
- `hwm_home_kitchen.js` builds 14 meal props plus water and coffee. The third-person figure bends its arm using a two-link reach. The direct view shares the grip, utensil, cup and dish geometry. A bowl lines up with the south place setting, and a horizontal plane intersects the tilted cup. A mixed meal cycles through its ingredients for illustration. The renderer receives item IDs and animation time only. All amounts and nutrients still come from the input schedule.
- `hwm_home_pantry.js` places 14 food choices and water on four shelves. The doors pivot around their outside edges. The interior uses two vertical light strips, an overhead light and soft contact shadows on each shelf. Its 73,040 triangles and the 12,216 triangles in the doors upload on first use. The closed appliance remains part of the room light bake. The 3D lens projects touch and keyboard targets. The same plate editor works on the overhead fallback.
- Choosing **Eat at table** adds a pickup at the fridge. The route uses the normal collision map and a clear approach to the south chair. `hwm_home_tray.js` lays out up to eight dishes, two grips and their contact shadows in one moving frame. Both cameras use the same layout. The board and seated props are decorative. The player can pause and inspect an automatic walk with Space and Z. Cancelling before sitting preserves only the distance already travelled. Once seated the ordinary table action handles the meal, partial intake and replay.
- Repeated selections edit a single portion. The editor passes up to eight weighed items through `Foods.total` and `Foods.meal`. The physiology input is one mixed meal whose delivery rates are constant over its duration. The animation rotates through the foods for illustration. Halfway through an 18-minute meal the model has received half of each nutrient, irrespective of which food is visible. A water-only action uses its own volume. An uncommitted plate never enters a day file.
- The bed supports seated awake rest and recumbent sleep. The blanket is a displaced surface with a folded hem, small breathing motion and separate neck and shoulder geometry. The eyes close in the external view. Both cameras share the same pillow coordinates. The displayed motion has no effect on the pressure calculation. The solver accepts explicit timed sleep, including intervals that cross midnight. See [the timing assumptions](../../docs/14-world-state.md).
- Press C for the follow camera. `hwm_home_follow.js` sweeps a segment from shoulder level through padded bounds of the generated furniture and walls, including overhead fixtures. The lens moves in immediately and eases back out. At very short distances the direct camera passes inside the visible character. Movement, object picking and the two-room doorways still share the same floor coordinates.
- The legs and floor contacts use one 1.32 m stride. During stance each shoe travels backwards in the pelvis frame as the body advances. The actor shadow map shares the room's solar direction. A separate approximation of floor occlusion follows the two feet. Full figure geometry is shared between the direct view, the selected mirror and the shadow pass. The clothed avatar and joint geometry are illustrative.
- A stationary camera redraws on changes. Hardware WebGL keeps an immutable room mesh. Software WebGL computes visible index lists from patch bounds and the camera frustum. The mirror pass uses a scissor rectangle with a two-pixel margin. During movement only, software WebGL omits patches behind a solid partition and simplifies rounded corners and profiles. It renders a single-sample frame into a texture and restores the multisampled full-detail view after settling. Canvas 2D preserves walking and the same body calculations when WebGL 2 is unavailable. The keyboard route, touch input and automatic travel all consume the same collision map.

## Reflections on fittings and wet surfaces

The baker traces from the vanity, sink, hob, table, bedroom and living room. Rays interpolate the baked light at the actual triangle hit, with one extra bounce at a mirror. The probes omit polished fittings themselves. The result is an 864 × 432 WebP atlas. Each column describes one position, with separate rows for diffuse daylight, direct sun and electric lights. Octahedral maps have a folded eight-pixel border to accommodate filtering. Each colour channel stores the square root of L / (1 + L) for linear radiance L.

The shader corrects the reflected direction against the room bounds and chooses a mip level by roughness. It recombines the three fields with the current sky, clock and switch. This approximates static reflections. The tap additionally tests the live hand capsules. Only the planar mirrors and windows render the moving room directly. The glossy atlas has its own texture unit 12, separate from window targets 8–11. On software WebGL, movement uses a simple highlight until the camera settles.

## Filling and drinking

`hwm_home_cup.js` intersects the inner cylinder (43 mm radius, 114 mm deep) with a horizontal free surface. The volume integral uses a circular segment when part of the base is dry. During a sip the angle is solved from the remaining volume at rim contact. The arm draws the cup clear of the outlet before lifting. The hand, wrist and cup rotate together. A tapered stream meets the rising surface, with radius and sound following the same normalized flow. This is a quasi-static approximation. It omits sloshing and swallowing physiology.

For plain water the input is split into equal fills of at most 445 mL for headroom. The fridge starts with a filled cup. Arm motion and simulation time use a monotonic map with knots at every refill and completed minute, so the displayed sip and the model agree at every available cut. A partial replay uses the original offer and ends at the recorded fraction. One water event still drives the body. A pulse without a duration retains its instantaneous model timing. Other beverages use a representative prop volume that never feeds the solver.

## A breath at one minute

**Inside → Lungs** can hold a single body minute and move through a breath in real seconds. Try `Cycle on a stationary bike at 100 W for 10 minutes`, pause at 5 minutes, then use Z for the torso and O for the organs. Select **Airways** for a transparent surface or pick a structure for its name. At rest and during a paused visit or replay, the smaller slider explores one cycle. The larger slider still selects minutes. Neither the breath control nor the camera adds an event.

- `hwm_home_breath.js` reads the same rate, tidal volume and minute ventilation as the CSV. `Lung.breath` sets the period to 60 / rate in seconds. The [same curve and lungs as the body viewer](../../docs/14-world-state.md#one-breath) rise from end expiration to peak inspiration at 41% of the cycle. The HUD uses the base BodyParts3D surfaces with no extra network requests. This is the free deformation mode. The [MR study](../evidence/README.md#regional-mr-spirometry) compared resting postures, and has no measurements for this rider.
- A clip samples a few seconds of motion over multiple simulated minutes. The fractional cycle is the integral of each displayed minute's rate over **clip seconds**. Cumulative knots use the cup's inverse time map when appropriate. Seeking backward, including a cut visit, needs no past animation frames. Walking uses path length / speed. The optional foreground clock supplies adjacent real seconds at rest irrespective of the chosen time multiplier. It skips long gaps and deactivates when the user is away. A reduced-motion preference suppresses automatic motion at rest. Software rendering keeps the apartment still between idle minute updates.
- In `hwm_home_avatar.js` the garment's neck and hem are fixed. A smooth anterior and lateral displacement changes the enclosed volume above the neutral shape. With vertical coordinates fixed, volume is at most quadratic in displacement. We integrate the mesh at three offsets, solve the quadratic for each requested mL, and recompute normals. The motion mesh has its own coefficients. The visible increment of each proxy is bounded at 3 L. Numerical values are unchanged. The separate blanket follows a scaled displacement. No air exchange with the room or person-specific chest mechanics are inferred.
- A deterministic eyelid curve animates a short blink during movement. Each sleeve follows one elbow with a 280 mm upper arm and a 261 mm forearm. First-person and external bicycle shots share the wrist targets. The shoulder and arm dimensions belong to the avatar. They have no effect on the exercise model.
- `tests/test_home.py` compares independently integrated signed tetrahedral volume differences for both meshes under a rigid transform, checks both arms, and tests timing across drink and review boundaries. `tests/test_pages_demo.py` compares the inspired volume with the exported minute and reopens the same frame. [Comparisons with public exercise measurements](../evidence/README.md#ventilation-and-tidal-volume-protocol) show why matching the renderer to the solver does not establish individual accuracy.

## From swallowed water to the void sample

`HomeFluid.trace` derives one record per elapsed minute from `Dynamics.drinking` and the central audit. Plain water and reported food moisture share the original intake rules, including truncated offers. A coffee entry has no water quantity. The state satisfies these identities within 1e−6 mL before display rounding.

- Intake equals pending water plus net change, additional sweat and additional urine formed. Net change can fall below zero. Background exchange cancels.
- Extra urine formed equals extra urine still in transit plus extra arrivals since the beginning of the schedule. The line already carries `delay × background` at minute zero.
- Each bladder compartment equals its input to date less its share of all voids so far. Inputs are the initial bladder, continuous background arrivals and additional arrivals. Each void removes the same fraction from each component of the well-mixed pre-void volume. The solver separately supplies glucose mass and concentration. The split cannot identify the molecules from a particular drink.

In `home-simulation.csv` the additions follow the existing columns. `plain_intake_ml`, `food_moisture_ml` and `absorbed_water_ml` are cumulative. `unabsorbed_water_ml` and `extra_urine_in_transit_ml` are current stocks. `bladder_{initial,background,extra}_ml` measures residual volume by source. `void_{initial,background,extra}_ml` records the components voided at that minute, blank between samples. `void_glucose_percent_w_v` is mg/dL divided by 1,000, blank when concentration is undefined. The HUD takes the sample clock directly from the void visit. Its diagram uses the pre-void volume only for the sample. Review recomputes the prefix so a later visit cannot add a sample to the end of a wait.

The overlay draws direction cues from the minute's recorded intake, absorption, urine formation and arrival. Speeds are illustrative. The extra-urine response uses [group evidence](../evidence/WATER.md). The 1 mL/min background in those study comparisons is distinct from the editable household default of 0.8 mL/min. Neither study evidence nor conservation establishes personal accuracy.

## Washing at the basin

The bathroom basin is a separate station from the kitchen sink and the toilet. `hwm_home_wash.js` computes a pose from the fraction through a 4.8 second visual sequence. Both lenses place the palms from the same wrists. A two-link inverse kinematics solve keeps the shoulders and elbows connected. The running water narrows as speed increases with gravity. A common opening curve drives the stream and sound. Contact, lather and droplet trajectories are visual approximations, with no infection or cleaning model.

The action includes setup and finishing, in 1–5 whole simulated minutes. [Adult Compendium 13040](https://pacompendium.com/self-care/) groups washing hands with other grooming activities in adults aged 19–59. We use the [2024 edition](https://doi.org/10.1016/j.jshs.2023.10.010) value of 2.0 MET as a steady demand of 7 mL O₂/kg/min before the existing fitness cap and response lag. The action adds neither steps nor intake. The default model omits the sport-specific sweat floor for grooming and retains the temperature response. Optional heat balance uses standing posture. This is an extrapolation to a short task. In the generic activity schema a wash maps to `other`. The home comparison omits the sensor projection when a wash is the intervention.

## Playback and partial actions

A live preview has its own cursor. Dragging, pausing or changing cameras never appends a visit. Finishing commits one visit. Keeping an earlier minute calls `HomeDay.until`, which checks time and temperature against the starting state. The accepted prefix is solved with the original delivery rates via `Dynamics.serve`. Time-based efforts and rest keep their intensity and stop early. The unused route is cancelled.

A replay from the journal has no commit callback. It uses the stored station coordinate, time and temperature and the current lights. It restores the camera on exit. Neither viewing an old action nor switching to Canvas2D changes the saved day. The timeline displays whole-minute readings. Evaporation demand and capacity describe the next interval, so at the cut they change as soon as the scheduled exposure ends.

Press O to open the organ view during a visit, on pause or in replay. `HomeInside` shares the current run with `Pathway.ledger` and the interactive 3D `PathwayStage`. The digestive bars sum available carbohydrate across the schedule. A void has three views. Before and After hold the sampling minute and display its timestamp, while Now keeps the home cursor. An empty reservoir has an undefined concentration. Only geometry uses the 40–550 mL limits. When replaying a previous visit, `HomeDay.through` recomputes the schedule through that visit. An instantaneous event at the next boundary cannot change its last frame.

## Optional time at rest

The home starts paused between actions. Press P or the small play button next to the clock to run the clock at 10×. The clock panel also offers real time, 30× and 60×. `HomeClock.counter` accumulates only adjacent foreground intervals, rejecting gaps over a second and excluding movement, action previews, menus, command input and loss of focus. Each whole minute reuses `HomeDay.wait`. Consecutive minutes at rest extend one wait up to 240 minutes, with a single undo snapshot. Even a short walked distance changes the day object and starts a new wait. Speed and fractional idle time are transient. A saved day can never start running by itself.

## Moving sunlight

**Home settings → Sun and windows** changes two scene parameters. The initial date is a KST calendar date from 2000 through 2099. The outward normal of the living room windows has an azimuth from 0 to 359° clockwise from geographic north. Defaults are 2026-05-05 and 123°. This virtual apartment uses a fixed point in Seoul (37.5665° N, 126.978° E). The viewer never requests the device location. Moving the preview slider leaves the visit, physiological clock and monitor readings alone. Apply returns to the current minute. The same date and orientation parameterize the whole day including replay. Minute 1,440 is the next midnight.

- `hwm_home_sun.js` follows the [NOAA GML daily spreadsheet](https://gml.noaa.gov/grad/solcalc/calcdetails.html), based on Jean Meeus, *Astronomical Algorithms*. We compute the Julian date, equation of time, declination and a **geometric** direction. Atmospheric refraction is omitted. If azimuth equals the window bearing, the horizontal component points along −Z.
- Direct light uses two orthographic depth maps. One fits the room and balcony, with a 1,280, 1,536 or 2,048 pixel edge. It updates when direction changes. The second follows the actor and moving objects. Its shorter span preserves finger and limb shadows. Mirrors reuse both maps. The room pass restores all static indices before drawing on software, even those behind the viewer. A normal offset and slope-corrected depth comparisons soften silhouettes. The soft reference beam in the baked atlas remains available as a fallback.
- The daylight curve, distant ridge, disk size, tone mapping, window reflections and indirect light are approximations. The distant city does not cast individual shadows. Glossy probes retain the bake direction. Rain, snow and cloud suppress the direct beam. The rendering supplies no measured illuminance, solar heat input or physiological light exposure.

### Independent checks

With the optional [bake dependencies](requirements.txt), run the following from the repository root. Omit `--angles` and the additional install for the shadow check alone. Supply `--chromium /path/to/chromium` to use an existing Chromium executable.

```sh
python -m playwright install chromium
python -m pip install astronomy-engine==2.1.19
python tools/atlas/check_home_sun.py --angles
```

1. [Astronomy Engine](https://github.com/cosinekitty/astronomy) 2.1.19, equator of date with aberration, geometric horizon at sea level. One-minute sampling on eight dates including both solstices, two equinoxes, a leap day and both calendar boundaries gave 11,520 angular separations. Mean error was 0.00447°, maximum 0.01078°.
2. `sun_probe.js` reads the renderer's actual building shadow texture with the full surface shader's comparison function. [Embree](https://www.embree.org/) independently intersects the same 115,202 static triangles with a single ray per point in that direction. The tests use 20 settings, a 294 × 225 grid and horizontal probes at 0, 0.812 and 1.425 m, including points inside objects. The moving body is excluded. On Chromium SwiftShader at 1,280², a visibility threshold of 0.5 gave 99.712% agreement over 3,969,000 comparisons. Direct-light precision was 98.628%, recall 98.518% and mean absolute visibility error 0.00452 on [0, 1]. Filtering near edges and finite texel size affect this comparison. This is a rendering regression check against a virtual scene.

## Windows, weather and room light

The living room, bedroom and kitchen windows use separate reflection cameras. `hwm_home_windows.js` clips each opening against the homogeneous view volume, even if the near plane cuts through a sash. Each reflection reuses the room and actor geometry and clips away the exterior. A grazing angle or a bright room at night increases the apparent reflection. Software rendering skips the extra reflections during movement.

The clock offers clear, cloudy, rain and snow. Overcast skies suppress direct light. In rain or snow a second pass resolves the lit room and marks the panes against its depth attachment. The weather shader intersects the view ray with the glass and five planes farther outside. Surface drops bend the view only within the visible pane. Wind, cloud cover, snow on the balcony and glass reflections are visual approximations. None of these effects change the temperature, relative humidity, air speed or indoor body model.

On a stationary frame, only the precipitation pass updates. A visibility query stops it when walls or furniture cover the glass. A GPU fence limits queued work. Pausing an action, hiding the tab or enabling reduced motion at entry suspends the effect. A clear or cloudy frame draws on demand.

## Sound at home

Room sound is initially muted. The first positive volume submitted from the clock creates an AudioContext. No audio input, downloads or device permissions are used. A 24 kHz generator makes short impacts, filtered air noise and a pair of independent rain loops. The rain mix weights the two nearest window banks by distance and pans according to the current view. Each heel strike follows a quarter or three-quarter phase crossing on the 1.32 m stride. The contact point determines the floor material. Blocked travel, seeking and replays do not retrigger the effects.

Losing focus suspends the context. Muting or leaving closes it. Volume stays outside the home file and undo history. Effects cannot change a physiological step.

## Compare a plan with awake rest

`HomeCompare` forks the current immutable day at the minute shown in the room. Each branch runs the same `HomeDay.use` and `HomeDay.wait` transactions as the controls. B replaces one selected action with awake rest for its duration. The clock, prior exposure and all other scheduled inputs stay fixed. We omit navigation in both projections. A later interactive run can earn additional walking minutes. The comparison stops after 120 minutes or the end of the day. The minute at which a void starts includes its effect. A skipped void has no sample, so the export leaves those cells empty.

For meal, cycle and sleep contrasts, the separate [population observer](../evidence/ARRIVAL.md) receives a common simulated sensor history. Synthetic medians use half-open, five-minute wall-clock bins ending at or before the start of the comparison. The first two hours before virtual minute zero use profile baseline values. The observer runs each plan from the last complete boundary with no later observations. Inputs retain fractional overlap with each bin. The prior sleep interval ends at the stated wake time. A new sleep action has its own onset and duration.

The learned outputs carry the identifier of the packaged model and a nominal 90% model radius. The export leaves unobserved minutes blank between sensor estimates. Dose checks apply to the complete intake and to totals starting in a shared bin. A violation suppresses both sensor paths. Neither the predicted values nor the alternative schedule enter the saved home file. These are synthetic sensitivity checks. The Brno and Duke diary evaluations do not validate effects of decisions, urinary outcomes or individual prognosis.

## Body-dependent routes

`hwm_home_response.js` sends a gate through the same minute observer as the whole-body panel. Among other inputs, the home route can use sleep pressure (% Process S model scale) and caffeine concentration (mg/L). Neither is a measurement of sleepiness. The observer starts after all prefix jobs and accepts only one metric at each integer minute. Hold `h` requires `h + 1` consecutive observations. Only the first qualifying time counts. There is one gate per route.

The preview simulates at most 240 minutes of awake rest in place, with the current room exposure. It stops by minute 1439. When possible it replaces the last non-rest prefix activity by the same duration of awake rest to construct B. The two traces in `simulation.hwm-condition.csv` stop independently. The first row of a trace has `watch_min=0`. Only the qualifying row has `first_match=1`, so a censored trace is distinguishable from a match at its limit. Use the unrounded values for comparisons. Source text is excluded.

The queue holds the predicate. At dispatch it resolves the wait again from the committed day including actual walking and validates the suffix. Further travel to the next station can take additional time. A failed condition leaves already completed actions in place and discards the suffix. Cutting or cancelling a wait never dispatches the next destination. The existing checkpoint format stores only elapsed visits. A void at the trigger minute is a useful boundary test. Compare the last pre-action bladder volume in A to the `void_ml` sample in the executed day for a full void with no extra minute of walking.

## Starting a route with a room change

`HomeCommand` recognizes an optional block of settings before the ordinary home instruction. The preview holds a proposed day, lighting and sky. Drawing it changes the room view while the current clock, player, undo stack and log remain untouched. Closing the sheet discards it. Applying it makes the entire settings change undoable as one transaction. A following walk or visit still has its own normal commit point.

An unused clock with no previous events can be set directly. The player retains any fractional walking distance. With earlier activity or an explicit Korean “까지” (“until”), the solver advances awake rest in the original conditions in intervals of at most 240 minutes. It then changes the room and interprets any actions. Duplicate settings, unsupported precision or a plan beyond the day fail before any new exposure. Standalone weather shortcuts remain immediate and undoable.

## Room air

Two controls on the west wall share the room parameters. The wall unit has a temperature inset and the thermostat shows temperature, humidity, air speed and the light switch setting. `HomeScreen.wall` draws both on a separate 512 × 512 texture, keyed to settings even when the clock is still. The two emissive patches are part of the wall layer. Pointers use their mounted height and respect the interior partitions. The overhead cutaway hides the controls and ignores hits. Furniture hover previews a collision-aware route without starting it.

The clock sets dry-bulb temperature, relative humidity and air speed. A preview calls `Dynamics.thermalAt` for rest or a selected power at 75 rpm without committing time. The bike interaction uses the exact power, cadence, person and duration selected. In Circulation the two indicators use a common watt scale. At the endpoint they refer to the last completed minute of that visit, with its own timestamp. The CSV exposes the start of each interval. A final row with no next home interval leaves the room columns blank.

`HomeDay.climate` sets subsequent conditions. `HomeDay.sweatModel` recalculates the complete day only when the user switches the sweat rule. Humidity and air speed affect heat balance under both choices. Only the optional heat-based secretion model carries them into cumulative sweat. Clipping secretion, cooling demand exceeding capacity, and estimated core temperature are distinct. We do not estimate core temperature. See [the chamber and walking comparisons](../evidence/README.md#sweat-comparison-results).

## Private checkpoints

The clock and journal both export `day.hwm-home.json`. A checkpoint contains the entry schedule and numeric profile, completed visits with room conditions and station coordinates, total and pending travel, lighting, outside weather and a stationary pose. The save excludes typed commands, undo history, pending actions, future paths, frame buffers and computed samples. The CSV is a separate snapshot of the results.

`hwm_home_archive.js` accepts compact files up to 256 KiB. In clear weather with default humidity and air speed throughout, the writer preserves byte-compatible `hwm.home/1` checkpoints. With other indoor conditions `hwm.home/2` includes current humidity and air speed and appends both numbers to every visit tuple. Cloudy, rainy and snowy views use `hwm.home/3`, which adds one weather choice to version 2. Versions 1 and 2 open under a clear sky. The writer chooses `hwm.home/4` when the first date or the window orientation differs from the defaults. It adds `sun.date` and `sun.facing` to version 3 and includes `sky` even for clear days. Versions 1 through 3 retain their exact representation when reopened. The lighting preview time is never recorded. It checks the pose and replays each visit through the same station, time, temperature and movement rules. It compares the canonical representation before showing the preview. This validates the format and constraints only. There is no authentication of the history or path between stations. The solver in the currently loaded build recalculates all readings. Discarding the preview leaves the active session intact. Resuming replaces the home in memory with one undo step. Applying to the body is a separate operation.

See [the Korean walkthrough](../../docs/68-home.md) for the clock, outputs and limitations.

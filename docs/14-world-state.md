# Intraday whole-body scenarios

The studio computes paired trajectories for simulated adults. Both runs share the same clock and duration. By default they also share the initial profile. The default reference excludes all scenario events. Pinning a different schedule changes the reference. The vertical cursor samples **elapsed whole minutes**, including minute zero before intake. A day boundary wraps the clock without resetting physiology. The default horizon includes three hours after the last event, with a minimum of six hours and a maximum of 24. Events cannot extend past minute 1440.

This model explores hypotheses. It has no clinical or individual predictive validation. Do not use it for diagnosis, triage, treatment, food or medication dosing, exercise clearance or decisions about a real person's safety. It does not simulate medications, illness, pregnancy, children or specific chronic disorders. A simulated high or low value is not a laboratory result.

## From two kidneys to a timed specimen

[Ureter jets](126-ureter-jets.md) replay the day’s renal flux at two outlets. Try `Drink 500 ml of water, wait one hour, set left ureter jets every 37 s and right every 63 s`. Follow one bolus, change the two initial phases and compare pre-void concentration, volume and mass. [Transport and geometry](../tools/evidence/JETS.md) are illustrative. The [second collection study](../tools/evidence/SECOND_COLLECTION.md) tests conditional volume estimates separately and leaves the day’s parameters intact.

## One heartbeat at a time

[Breath and beat](125-breath-and-beat.md) compares two clocks on the same simulated minute. Try `Walk 10 minutes, vary heart rate by 3% with each breath`. The day keeps its original mean rate. The user sets an illustrative modulation. A separate local model can fit annotated intervals and respiration on the device. [The external test](../tools/evidence/BEAT_TIMING.md) failed its transfer criterion, so it has no control over the default clock.

## Branch at the playhead

Choose **Branch here** (`Y`) or start a prompt with “from now” or “지금부터”. Time offsets run from the selected minute. A draft may add events, end specific current exposures or exercise, or replace the remaining plan while preserving meals and drinks already in progress. For example, try “From now stop walking and drink 250 mL of water” during a walk. Check the times, interpreted amounts and optional model suggestions before applying.

The preview plots A (previous schedule) and B (edited schedule) on common axes. Use the scrubber, pick a different metric or jump to its largest absolute gap. Only **Compare bodies** replaces the current comparison. Undo restores it. The [session guide](18-interventions.md) includes a runnable example, timing semantics and tests of all 27 channels. The optional CGM update is a research API for sensor forecasts only. It is separate from the comparison UI.

## Short weather changes

Use **Climate** (`V`) to change wind, temperature or humidity only for the selected interval. Try “run at 9 km/h for 20 minutes in a 6 m/s headwind”. A positive signed flow comes from the front, a negative flow from behind. Keep the fields you want to inherit unchecked. The shaded preview compares the original and edited trajectory before you activate the 3D comparison. The airflow control in the 3D view pauses the illustrative tracers independently of the clock and the gait.

The [paired experiment](20-wind.md) explains `WorldSession.expose`, the timing of the intervention and [external results](../tools/evidence/WIND.md). Signed axial speed (−12.5 to 12.5 m/s) enters the walking and running workload. It supersedes the thermal event’s air speed only during its interval. Heat exchange uses its magnitude clipped to 0.1–4 m/s. An explicit zero selects 0.1 m/s for heat exchange and zero extra work. Without a wind event, pre-existing schedules retain their prior thermal and activity equations. Directional transfer has only been assessed for the headwind–tailwind oxygen contrast at steady speeds.

## Following a claim to its sources

Choose **Public data → Source finder** or type “문헌 검색 수면 혈당”,
“find papers on gait”, or “문헌 검색 PMID 30802240”. These commands leave
the body and its clock unchanged. Study panels also link to related
topics. Filter by subject, how the work was used, and record type.
The correction view distinguishes notice text from metadata-only checks.
An identifier query includes linked corrections or the parent paper.
The [source audit](../tools/evidence/SOURCES.md) describes coverage.

Open **Authors and IDs** to copy a citation locally. Select records with
**+** across multiple searches, or export all matches with no selection.
RIS downloads contain public citations and project notes. Searches and
selections are limited to the open dialog. The viewer does not send
queries, fetch reference sites or embed article PDFs. The
[repository index](15-source-index.md) provides source links.

## Exam data outside the scenario clock

“건강검진 통계” or “show me PhenoAge” opens **Public data → Exam data** without changing the scenario. The [survey analysis](../tools/evidence/PHENOAGE.md) checks the existing Python implementation. Choose US NHANES 2007–08 or 2021–23, glucose specimen and age band. The sliders cover the weighted 10th to 90th percentiles. Bars mark the middle half, with a tick at each median. Synthetic values start at these separate medians. The displayed score change holds age fixed and sums the differences in predictor terms divided by 0.090165. CRP uses the log ratio. The absolute score distribution in the Population tab uses the joint measurements before aggregation. The CSV contains weighted marginal percentiles and counts only.

The assay example sets RDW 0.71 percentage points above its median while resetting the other inputs. It illustrates instrument sensitivity. The ten-year study tab always uses aggregate outcomes from the older survey. No clock values, imported observations, user profiles or language-model output enter either calculation. Neither tab estimates an individual's biological age, life expectancy or risk.

## Working with the simulator

Ask “실내 자전거 100W로 20분 타고 5분 뒤 1회 박출량” to see stroke volume at minute 25. “식후 2시간 혈당” gives the glucose trace at minute 120 with the assumed meal. “Oxygen pulse after 20 min of cycling at 100 W” targets the end of the ride. A trailing offset in a question about a recognized metric moves the cursor. A delay introducing a later action still schedules that action. Check the displayed assumptions, especially when referring to a meal without a carbohydrate amount.

Open the [whole-body workspace](https://yj-yu.github.io/human-worldmodel/#world) for a synthetic walking example. Use `/` to write a Korean or English scenario, then press Enter. For example, try “60g carbs, 30 min later walk at 5.5 km/h for 30 min”. Edit each event to check times, amounts and inferred defaults. The [optional multilingual model](../tools/pages/LANGUAGE.md) only proposes event labels. Its suggestions require confirmation. Dictation requires locally available browser speech recognition for the active language.

Open **Summary** to see signed differences in time order. The summary chooses the earliest minute of maximum absolute difference for each metric, using full precision and suppressing differences that round to zero. The individual axes use different scales. Click a row to see its time and associated layer. **Compare without this event** replaces the reference with a fresh run under the same profile and schedule, excluding only the selected event. The change includes interactions with remaining events. These changes need not sum to the total effect. Undo restores the previous reference.

Pin a scenario, change a single event and drag the time cursor to compare. Choose a metric to see the trajectory, sensitivity band and change at that minute. The expanded chart allows switching to individual contributions. In Layers, isolate a group, combine opacities, or move the reveal boundary. A color on a layer shows the direction and scaled magnitude of a related whole-body variable. The shading does not represent local tissue concentration, anatomical injury or blood supply. The heart and lungs animate at simulated rates while the timeline controls the scenario clock independently. [Mesh provenance and simplification](../tools/atlas/README.md) document the reference geometry.

In **Layers → 3D section** (`S`), move an axial, sagittal or coronal plane in 1 mm steps in the fixed reference model. The coordinates increase toward the head, the subject's left and the front, respectively. **Flip side** swaps which half is removed. **Align** returns the camera to the section after panning. The plane clips the deformed heart and lungs, including the picking buffer, in the lens and both comparison panes. The bright edge marks cut surfaces. Cavities are open and no interior tissue is inferred. Mesh registration, simplification and stylized motion limit these views. The coordinates do not measure personal anatomy. `S` restores the previous camera and `0` fits the full body.

**Aortic arch** (`A`, or **Public data → Aorta**) opens a separate measurement comparison. Press play, drag the millisecond slider or select a group's calculated arrival time. Change the length in mm or the velocity method. A moving band shows pulse propagation on a common model path. The MRI tab instead follows two signed flow curves from one published example. Scrub the plot or select a peak to read both sites at the same time. The three-sample setting uses a second set of digitized curves. The study changes neither your scenario nor your profile. See [source and limits](../tools/evidence/README.md#aortic-pulse-transit-and-flow-on-phase-contrast-mri).

**Section contours** shows the current scenario at full mesh resolution. It intersects the posed triangle edges with the same plane as the camera. Only cycles connected by shared mesh edges are shaded. Open or branching outlines are drawn as lines. A cut through a cavity can be empty. This is surface topology, without imaging values or tissue density. The orientation labels indicate anterior/posterior, left/right and superior/inferior relative to the body and flip with the section. The plot can be dragged, magnified or reset independently of the 3D camera. Select an outline or choose a part in the grouped list to highlight it in 3D. The list only includes visible layers and updates with depth and motion.

Drag the body to rotate. Hold Shift with arrow keys to pan, use + and − to zoom and 0 to fit. Select a structure to see its name or open the detailed 3D atlas. The gallery is also available with G. The hash `#overview` opens the five-scale Studio directly. Use the body button to return.

**Portable scenarios.** Open **Files → Save** for an editable local JSON schedule. Select **Open** to preview the events, times, selected metric, pinned reference and profile changes. Confirm **Apply and run** to recompute in this version. Undo restores the previous simulation. Text in the prompt box is never executed during import. Readings in the recipient's tab stay at the same elapsed minutes. No data leaves the browser for these operations.

- The default file omits profile data. On opening it the current profile is used, including its calibration and experimental options. Profile comparisons require opting in to store both profiles. Schedules can still reveal personal habits. Inspect before sharing.
- **Include baseline profile** or **Include both profiles** saves age, mass, height, resting values, fitness, model options and prior walk and cycle calibration inputs. Uncheck the profile option when opening a file to keep the current profile. Measurements entered in **Compare readings**, prompt text, anatomical selections, app history, language model and generated trajectories are always excluded.
- The file type is `human-worldmodel/scenario` version 1. A strict reader accepts a maximum of 32,000 bytes of JSON with at most 16 events per schedule, checks solver constraints and rejects unrecognized fields. A recorded minute is relative to the start clock. Exercise replays can use an 18-minute window. Other runs retain the requested minimum horizon. The file can restore paired and change views. It carries no camera or measurement data. Solver upgrades can change results. Keep a CSV for the original numeric output.
- **Simulation CSV** still exports one-minute estimates, reference and sensitivity limits. **Add differences** adds a `delta_…` column per metric computed from unrounded scenario values minus reference and rounded to four decimal places. Differences recalculated from the independently rounded columns can differ by 0.0001.

Without saving, edits last for this tab session. Public HTML downloads contain the initial synthetic payload and reference anatomy. Private Studio exports may include the original local payload and must be handled accordingly. Both exclude scenario text, comparisons, local reading files and optional model weights. A separately downloaded simulation CSV reflects edited parameters and can be sensitive.

**Profile comparison.** In **Baseline**, edit one or more values, then choose **Compare profiles**. The previous inputs become A, and the edited inputs B. The scenario replaces any pinned schedule and both profiles run the same events. Changing a prompt or a number now updates both schedules. The two profiles use their own oxygen reserve and walking correction. The sensitivity band and event contributions describe B. Alerts distinguish the profiles if their flags differ. The summary and expanded chart show the inputs that differ. A synthetic profile changes the calculations only. The fixed reference anatomy does not scale with the profile.

Swap interchanges A and B. **Keep A/B** retains A while editing B again. **Apply B** or **End comparison** keeps B with a resting reference. A public-study replay or an event exclusion installs its own schedule reference and uses B for both runs. Undo restores the previous comparison. The CSV exports the trajectories for both profiles, excluding the calibration record itself. Model outputs may indirectly reveal inputs such as initial heart rate. Treat exports as private.

**Linked views.** Select **Compare** or press C for a paired view at the same minute. The left model shows the reference (rest, a pinned schedule or profile A). The right model shows the current scenario (B during profile comparison). Both share geometry, camera, layers and selection. Choose a metric in the middle to compare values. The header subtracts its displayed values and keeps at least one decimal place. Cards round full-precision changes independently. Changes mode assigns the reference neutral shading and colors the right model relative to that baseline. Red and blue denote direction on separate scales. They do not indicate harm or benefit. Anatomy mode restores the original material colors. Both hearts and lungs animate at their respective rates when motion is enabled. Animation phase is illustrative and independent of the timeline. A vessel highlight is a stylized pulse. It does not measure transit time or flow velocity. The lens uses a single-body view. Switching between Compare and Lens keeps the time and schedule.

**Lens controls.** Press L or select the lens icon. Choose one of the eight tissues. Use the target button to center on a representative landmark. Drag within the rim or use the arrow keys to move it, drag outside to orbit and tap to select a structure. The magnification button cycles from 1× to 4×. The adjacent controls adjust the diameter. An independent orthographic camera follows the same pose and simulated state. At the viewport edge it keeps the full rim visible while sampling the intended ray. Sparse tissues retain faint anatomical landmarks. Color coding continues to use the whole-body signal for each layer. Press Escape to close the lens.

### Switching experiments

Use **3D labs** (`K`) to scrub the shared body clock. Stroke volume, tidal volume, residual gut carbohydrate, sleep pressure, net water change and glucose update with the current run. The difference below each estimate uses the same event or profile comparison as the body. The heart, lungs, stomach, glucose pathways and urinary tract use the selected minute, as does the Scenario tab for sleep. In the bottom row the wrist, gait, running, pedaling, arch, cycling and skin experiments retain their study clocks and groups. Select the grid icon in a lab to reopen this selector. The shortcuts H, B, D, N, R, F, J, G, Q, E, A, T and M also work from the selector.

The thumbnails use the same local meshes and shading code as the experiments. They are static reference renders, laid out separately from the active values. To update all 13, run `python tools/pages/render_labs.py --chromium /usr/bin/chromium` with Playwright and WebGL 2. The authoring script builds a synthetic, network-isolated page. No website, model download or personal record is needed.

### Pedaling at different loads

Open **Pedaling** with **E** or ask “ergometer knee moment at 261 W and 100 rpm”. With no duration or other activities the schedule stays intact. Try “10 min walk then 15 min indoor cycling at 180 W and 80 rpm, left knee angle” to set up the body first. **W** plays a scheduled ride with explicit cadence at the selected minute. The highlighted activity follows the displayed motion through the end of its last minute. Closing motion restores the highlight for the next interval. Move the crank slider or transfer its phase to the lab. The top of the left stroke is 0°. The right leg follows half a turn later. The upper body and grip are geometric approximations.

Use **Learn** with the synthetic curves or a local CSV. Supply 360 or 720 rows with header `rpm,watts,degree,moment_Nm` and one row per integer degree from 0 through 359 at each setting. Use one or two distinct measurements from a single rider with the source's phase and sign conventions. The population curve updates after each selected reference. [The evaluation](../tools/evidence/PEDAL_TRANSFER.md) used another setting from the same experiment. The study did not test later visits. Learned curves stay in the open panel. The forecast CSV reflects any active corrections.

**Pin current** holds a power and cadence pair for comparison with the same references. The moment panel covers 157–261 W and 60–100 rpm. Other settings show the knee angle only. **Compare bodies** accepts 50–200 W and 50–110 rpm. It changes the scheduled bout and keeps earlier history, unrelated events and the remaining activity. Neither the angle prior from a [separate group](../tools/evidence/PEDAL.md) nor the knee correction feeds back into the oxygen or pulse model. The shared phase origin between those studies is an assumption.

### Running through a change of pace

Press **Q** to open **Running** or try “10 min walk then run at 12.6 km/h for 15 min in a 6 m/s headwind, left ankle angle”. With a duration, the scenario updates first. A view request like “running motion at 14 km/h” leaves the schedule intact. For a level run, press **W** to animate the body and **Run lab** to transfer the phase. At a minute boundary the pose represents the preceding interval.

Use the ankle trace, contact force, angle chart and layers together. **Observations** accepts six triples of sagittal angles from 0 to 25% of a mean stride. The same-side clock shifts by half a cycle on the left. A template contains the speed prior or the most recent inputs. Unedited values are defaults. Closing the panel discards those entries. **Forecast CSV** exports 100 bins at the selected speed. The estimated angles use a [conditional fit](../tools/evidence/RUNNING.md). The force shape, surface markers and angle targets have separate fits. Body proportions, foot contact and procedural arm swing affect the displayed pose.

Choose a duration and **Compare bodies** to change only the selected activity interval. B resumes any interrupted exercise with time left. A and B keep the original weather, including changes partway through. The comparison uses the specified activity, speed and duration. No local joint angle or contact force enters the metabolic equations. See the [walkthrough](21-running.md) for input conventions and limits.

### One walking stride

In **Body state**, select the end of a minute spent walking on level
ground, e.g. 08:45 in the initial scenario. **Play walk** (**W**) holds
the scenario clock and animates the closest measured pose at the
simulated step rate. A right stride takes 120 divided by steps/min in
seconds. The percentage slider pauses both bodies at the same phase.
**Compare** (**C**) can animate one or both conditions at their own
cadences. **Layer lens** (**L**) follows the posed geometry. Selecting
a structure pauses the stride. Section views use the standing mesh.
Heart and respiratory motions, if enabled, run in the moving frame
of the torso. Layer colours still reflect the chosen body metric.

Press **W** to pause or resume. The speed beside the slider identifies
the study group. Select it or press **G** to inspect that same phase
in the lab. The loop illustrates a group pattern retimed to the model.
It cannot infer an individual's stride length, gait impairment, joint
load or local muscle activity. Running uses a separate motion model. Uphill walking and cycling
do not use these templates. Closing the control or leaving eligible
minutes ends the loop without adding steps to the timeline.

Press **G**, choose **Gait cycle**, or type “show the left knee angle
at 1.8 km/h”. A viewing request keeps the current schedule. Include a
duration in a walking prompt to apply it to the simulation first.
The lab uses three measured belt speeds (1.8, 2.7 and 3.6 km/h) and
two groups that walked at their own pace on a 10 m walkway (mean 4.16
and 5.60 km/h). Other input speeds open the closest compatible group
with a notice. **Walk 5 min** replaces the plan with a level walk at
the speed indicated in the footer, rounded to 0.1 km/h. **Undo**
restores the plan. Changing height changes the profile's estimated
cadence. The study curves and geometry keep their own reference scales.

The loop runs from one right foot contact to the next. Play, scrub
the plot, advance one percentage point or step through the range with
the arrow keys. Select an instrumented muscle, switch sides or switch
between five surface views. The joint view shows an ankle trail and
the positions of the displayed joints. Drag to orbit, pinch or scroll
to zoom, shift-drag to pan, and press 0 over the stage to reset the
camera. On software rendering systems, pausing restores full detail.

Each participant contributes one profile per speed. The shaded band
covers the middle 50% of participants. The EMG colour uses each
channel's own 95th percentile mean absolute voltage. A reading above
100% is possible. It does not quantify muscle force. Every group CSV
has 2,000 data rows with units, sample counts and credit.

- **Treadmill** compares sides across 12 EMG, six joint and two
  vertical force curves. The belts started separately. Comparing
  phase percentages cannot resolve delays between force, motion and
  electrical signals. See [recordings and timing tests](../tools/evidence/GAIT.md).
- **Walkway** uses the original event clock. Try “fast gait with
  fore-aft ground reaction force”. Select an axis and jump to a minimum
  or maximum. Arrows show the combined force components for each foot.
  Their origins approximate ground contact. Only passes with two
  complete contacts on different plates contribute. The six joint
  angles use marker projections relative to standing. The eight EMG
  channels are right-sided. The dashed EMG curve compares the other
  pace. Try “soleus EMG” or “gluteus medius EMG”. See
  [source, signal processing and limits](../tools/evidence/OVERGROUND.md).

### Sleep and EEG

Press **N** with focus on the body, choose **Sleep and EEG** in **3D labs**,
or type **show sleep stages**. The two time axes are independent.

- **Night EEG** uses 108 fully scored home recordings from 68 participants in
  [Sleep-EDF Expanded](https://physionet.org/content/sleep-edfx/1.0.0/).
  Switch between Fpz–Cz and Pz–Oz by touching a contact or the pair's name.
  Drag to rotate, pinch or use +/− to zoom and press 0 to reset. Switch
  between brain, scalp and skull. Ten-minute windows start at the first
  stage 2 epoch after lights off. Select a time and frequency in the
  plot, or focus it and use the arrow keys. The top strip is the group
  mean share of time by stage. The lower image shows band power in dB
  relative to 1 µV², including wake. The readout above the head shows
  0.75–4.5 Hz power for the selected pair in µV². Ring size follows its
  logarithm, bounded for visibility. Neither a pair of electrodes nor
  this display localizes cortical sources.
- **Model check** uses only non-REM power from a held-out group of 32 people,
  50 nights. The first two-hour bin is 100%. Scored stages drive the
  same exponential process as in the body. A common observation floor
  of 0.30479484, fixed on 36 different participants, reduced mean
  absolute error from 22.76 to 17.60 percentage points on Fpz–Cz and
  from 27.77 to 21.03 on Pz–Oz. Average bias is still negative on both
  leads. The comparison requires observed stages and a same-night
  measurement. It does not establish prospective personal accuracy.
- **Scenario** links to the body time. The outer ring and dashed line
  represent the current schedule. The inner ring and solid line use the
  entered prior sleep duration. Preview 0–12 hours and scrub time before
  applying. **Apply and compare** pins the original schedule, replacing
  any previous comparison. **Undo** restores it. Typing **I slept 5h, show
  sleep stages** opens this tab. Scenario edits never change the EEG data.
  The pressure index omits circadian phase. Pulse and insulin sensitivity
  responses are illustrative and are not validated by the EEG comparison.
- **Scenario** also accepts up to 14 nights. Click a bar to change that
  night. Plus adds one earlier night of 8 hours and minus removes the oldest.
  **Reset** restores the open scenario. The five-night shortcuts load 6 h
  each night or 8, 4, 8, 4, 6 h. Type **I slept 6 hours a night for 5 nights,
  then drank 120 mg caffeine** or **sleep log 8/4/8/4/6h, 15 min walk**.
  Scenario files store the earlier durations in order in `sleep.earlier`
  when specified. The most recent night remains `sleep.amount`. Only the
  sleep pressure process carries across nights.
- In [the apartment](68-home.md), set a start and optionally a previous
  wake time. A later wake clock means the day before. The resulting
  `sleep.awake` field gives whole minutes awake before the start
  (0–1439, omitted at zero). This offsets the previous night in the
  sensor diary without inventing meals, fluids or activity in that gap.
  During the day, `asleep` records an explicit sleep interval of 1–720
  minutes. Sleep cannot overlap intake, exercise, stress, a void or other
  sleep. Heat and wind can continue. A branch can end the interval early.
  By default only sleep pressure responds directly to these intervals.
  An optional `person.sleepPulse` flag applies to the full schedule.
  While asleep, the heart rate target drops by 3.475235407 bpm. The
  existing response time constants remain 2.1 minutes on a fall and
  0.65 on a rise. At fixed flow and oxygen uptake, stroke volume and
  oxygen pulse vary as their respective ratios to heart rate. A change
  can persist briefly after waking. The [bed review](../tools/atlas/HOME.md#bedside-pulse)
  can compare both runs without applying either one. The estimate comes
  from a [within-night contrast](../tools/evidence/NIGHT_PULSE.md)
  with observed wake periods. A resting clinic pulse may differ from
  that reference. The learned diary input separately uses the
  fraction of each five-minute interval spent asleep.
- **Glucose**, also opened with **sleep and glucose**, compares the simulator
  with glucose and insulin concentrations in 48 participants randomized to
  three sleep schedules. Select either five-night block, switch groups and
  pick a blood sample. Error bars are standard errors, confidence intervals
  refer to the published total areas. The study found no significant
  group-by-day interaction for either area. In a separate study in 11 men the
  model substantially underestimated the glucose area change (+15 vs +88
  mmol·min/L). The two checks use different designs. **Compare with 8 h in 3D**
  transfers only the selected protocol and sample time, keeping your body
  profile. Both bodies receive the same glucose drink at 09:00. The control
  sleeps 8 h each night. The model treats time in bed as hours asleep.
  **Undo** restores the prior event schedule and reference.

See [data, exclusions, electrode placement and the scoring protocol](../tools/evidence/SLEEP.md).
Derived from Sleep-EDF Expanded v1.0.0, PhysioNet, DOI 10.13026/C2X676
(ODC-By 1.0). Original study by Kemp et al. (2000).

### Digestion and gastric motion

Press `D` or choose **Layers → Digestion**. “50 g glucose drink over 5 min, 30 min later show digestion” opens minute 35. “Show my stomach in 3D” keeps the current schedule. Switch between meals and drag the time slider. The stacked bands and grams describe one meal. The glucose and insulin readouts include all events. Select a point on the stomach or duodenum for the residual fraction of available carbohydrate. The duodenum represents the entire intestinal compartment here. **Jump to this minute** uses the same clock on the paired body. Replaying a study changes the schedule and retains the user's simulated profile. Undo restores the previous experiment.

Three separate views use [MRI and drink studies](../tools/evidence/README.md#gastric-volume-and-motion-on-mri). Their participants, meals and endpoints differ.

* **MRI volume** displays reported mean volumes for three meals in 15 adults. Baseline is the end of eating. Later values are estimates read from Fig. 2 at 120, 240 and 360 min with linear interpolation between scans. The half-time averaged across individuals can differ from the half-time of that curve. The reference is a 900 mL virtual cavity. The renderer solves for the plane enclosing the required volume by integrating positive heights on oriented projected triangles and using the section area as the derivative. It clips shared edges and covers disjoint regions of the cut with triangle strips. Colors on the wall indicate the region below the same plane. The upright switch rotates the gauge. Scans were supine. This geometry does not reconstruct food distribution, gas, posture effects, wall expansion or viscosity. Replaying uses 20 minutes of intake, an added 200 mL of water, the displayed composition and assumed GI 65. The MRI volumes include secretions and water. They never set the carbohydrate kinetics.
* **Contractions** uses separate cine MRI summaries from 12 adults. The wave moves toward the pylorus along the reference x axis, with period 60 / cpm seconds and the reported propagation speed. A smooth periodic reduction in transverse area is calibrated against the mean occlusion of the first imaging slice. A disjoint dilation of the fundus preserves total volume. With the longitudinal coordinates fixed, volume is quadratic in the transverse scale increment, so the renderer solves a quadratic each frame. The green profile and current area come from triangle intersections in an illustrative plane. Its relaxed outline differs from the study's empirical reference, the median of the largest 10% of areas. The four group means constrain the wave. Its shape, phase, tissue texture and 2.2 mm wall offset are illustrative. The animation clock is independent of the schedule.
* **Drink trials** plots paired changes from the start of intake, including results where errors grow. Intragastric glucose and orally ingested carbohydrate have separate routes and outcomes. The oral gastric tracer reports the percentage emptied. Systemic glucose, cumulative intestinal uptake and MRI volume are different endpoints.

The geometry starts with BodyParts3D 4.0 surfaces FJ2564, FJ2563 and FJ2573. The two optional gastric artery segments are FJ3499 and FJ3594. Loop subdivision provides continuity at the original edges. The trajectory is a constrained illustration and cannot be used to measure an individual's motility or gastric emptying time.

### One breath

Press **B**, choose **Layers → Lung movement** or select the lung button under a respiratory plot. “Show my lungs” keeps the active scenario and minute. “Walk 12 min and show lungs in 3D 3 min later” opens minute 15. The clock below the lungs covers seconds within a single breath. Move the minute slider to update the scenario without leaving this window. **View on body** jumps to this minute and selects tidal volume.

- Choose tissue, color by lobe or map calculated expansion. Drag or use arrow keys to rotate. Select a lobe on the model or in the list. Turn down the tissue opacity to see the trachea, bronchi, pulmonary arteries (blue) and veins (red). **Spread** moves lobes apart and hides the branches.
- **Custom** compares a chosen volume, rate and inspiratory fraction with the scenario. Both panels show the same fraction of their cycle. The right cycle sets the clock. A change in inspiratory fraction moves the peaks relative to one another. Only this window changes.
- **Lung MRI** shows published means for supine and prone breathing, oriented in the same anatomical frame for comparison. The display assumes 14 breaths/min. **Treadmill** uses measured group-mean depth and rate at five speeds alongside the model. These views combine [study summaries](../tools/evidence/README.md#regional-mr-spirometry) with reference surfaces. They cannot reproduce a participant’s scan.
- On Pages the base surfaces render offline once the app has opened. With WebGL, opening this lab downloads about 1.3 MB of extra subdivisions once per page when online, or on **HD** with data saving enabled. Pause and release the controls to see the fine detail. The 2D canvas backend uses the base surfaces. Standalone exports include the full anatomy.

### Left ventricle

Press **H** outside text fields, select **Ventricular beat** below heart rate, stroke volume or cardiac output, or open **Layers → Ventricle**. “심장이 어떻게 뛰는지 보여줘” inspects the existing minute without scheduling a run. “실내 자전거 100W로 10분 타고 5분 후 좌심실 단면” opens the chamber at minute 15. The scenario clock pauses while the beat is open.

Drag to orbit and pinch or use +/− to zoom. Switch between the cutaway, outer wall and a solid cast of the blood pool. The turquoise line and the short-axis inset use the same plane. Its position runs from the base towards the apex, relative to the current long-axis length. The area in cm² is the inner contour of the complete chamber even when the rendering hides a sector of wall. The scale bar is in the projection plane. Choose **Compare** to inspect corresponding phases of two beats at the same scenario minute. The two periods can differ. The current beat controls playback, with both curves normalized to one cycle.

- **Scenario** reads heart rate and derived stroke volume at the selected minute. **View on body** moves the full-body cursor there and selects stroke volume. Closing the dialog discards local changes.
- **Custom** adjusts rate and stroke volume in a separate sandbox. The assumed ejection fraction (EF) defaults to 66%, rounded from the digitized example. Changing it changes the inferred full and residual volumes for the same stroke volume. The reference side stays at 66%. The system cannot infer EF from the scenario.
- **MRI trace** shows [Yan et al. Fig. 3](https://pmc.ncbi.nlm.nih.gov/articles/PMC7993470/). Dots mark approximate graphical readings. An 800 ms loop closes the trace at the sampled maximum, implying a nominal rate of 75 bpm. The example is distinct from the authors’ summary of 52 controls.
- **Exercise** compares [supine cycling MRI group means](../tools/evidence/README.md#exercise-mri-results). Choose one of four cohorts, then a workload. The right side always uses the exercise volumes. The left shows rest, a fixed resting EF or the exploratory HR response at the same exercise stroke volume and HR. Read signed errors and study limits in the expandable table. The endpoints come from summary tables, and the motion between them borrows the separate MRI trace. These comparisons do not change the active profile or its 66% starting assumption.
- **Mean shape** selects between [registered UKBB and YHC surfaces](../tools/evidence/README.md#left-ventricular-geometry-and-cyclic-volume). The shape is resized to the target volume. It is not the person in the illustration or the viewer’s heart.

The full-body exterior uses the same normalized time course as a visual cue. Only the isolated chamber enforces cavity volume and global wall-volume constraints. This kinematic illustration does not estimate wall stress, filling pressure or pathology.

## What the numbers mean

- Public data describe a synthetic adult. The solver reads resting heart rate, fasting glucose, peak oxygen uptake, resting cardiac output, height and mass from the studio world state where available. Age and breathing rate have separate defaults. Unsupported or missing values fall back to the declared defaults. Reference bounds are software input limits.
- A supplied profile changes initial conditions. It cannot establish the accuracy of the resulting dynamics. Geometry is a reference anatomy, independent of these parameters.
- **Baseline settings** includes an optional [Korean fitness comparison](../tools/evidence/README.md#aerobic-capacity-reference-in-korea). The table shows mean ± SD for each study stratum and highlights ages 19–79. **Use** copies the group mean to the draft VO₂max input. No value is assigned automatically. **US · Health** switches to NHANES quartiles.
- Optional observed samples use the first column `minute` and one or more of `hr` (bpm), `sbp` (systolic pressure in mmHg), `glucose` (mg/dL), `breaths` (breaths/min), `ventilation` (L/min), `tidal` (mL/breath), `oxygen` (oxygen uptake in mL/kg/min), `caffeine` (plasma mg/L), `flow` (cardiac output in L/min), `stroke` (blood mL/beat) and `o2Pulse` (oxygen mL/beat). Minutes are elapsed whole minutes from the selected start. A saturation percentage (SpO₂) is incompatible with this model. Empty cells are skipped. Repeated minutes may supply different signals. Each signal must be unique at a given minute. The graph shows the current reading, the signed difference, jumps to adjacent readings or the largest absolute error, and MAE on the same minutes for the active comparison. Use only numerical samples without identifying columns. Samples are compared at their exact elapsed minutes, with no interpolation, smoothing, fitting or adjustment for sensor lag. MAE measures mean absolute error. Bias is the mean of simulation minus observation. These summaries cannot validate a model from a few samples.
- **Chart window** fits the selected signal in both runs, any in-range readings for that signal and the clock cursor. It uses changes from each run’s initial value of at least 3% of its maximum excursion or half a displayed unit, whichever is larger. Choose 30 minutes, two hours or the full timeline for a fixed view. The arrows move the cursor and pan the view. The main timeline, error summaries, comparisons and exports keep the entire run. A short 18-minute protocol always fits in full.
- The envelope shows the min–max across the nominal run and 24 fixed Halton perturbations. It covers chosen parameter variations only. It has no probability coverage or diagnostic interpretation. Missing mechanisms and measurement error can dominate this band.
- An event contribution at a time point equals the current value minus the value from a new run without that event. These differences need not add up. The pinned comparison uses a complete alternative schedule and can differ from the individual contributions.

## Equations, units and modifications

The browser implementation is in [hwm_dynamics.js](../src/human_worldmodel/studio3d/assets/hwm_dynamics.js). It is local, deterministic and has no runtime dependencies.

### Carbohydrate appearance, glucose and insulin

The [Python source](../src/human_worldmodel/simulation/physiology_ode.py) is a reduced model inspired by Dalla Man, Rizza and Cobelli, *Meal Simulation Model of the Glucose-Insulin System*, IEEE TBME (2007). It is not the complete UVA/Padova simulator. The JavaScript reference pathway reproduces that repository implementation with a fixed one-minute fourth-order Runge–Kutta step. Exercise and its two-hour decaying tail are sampled at interval midpoints. Activity uses the highest current load. Meals enter through solid stomach, liquid stomach and gut compartments. Plasma glucose, remote insulin action and plasma insulin feed back on each other. Clock time sets the insulin sensitivity rhythm.

The interactive pathway deliberately differs in the following ways.

1. A separate tract retains each meal's glycemic index during emptying. By default, 46 one-minute bins starting at meal time conserve input carbohydrate mass and prevent an effect before entry. Specifying an eating time of 1–120 whole minutes replaces that input distribution with equal amounts per minute. Setting it to 0 restores the default. Food names approximate total grams of carbohydrate. If supplied, fiber is included in this total. The available input is total carbohydrate minus declared fiber. Mixed-meal kinetics use a rapid fraction 0.20 × GI / 0.65 entering the liquid compartment, with the balance undergoing slow transfer from the solid pool. Transfer rates are 0.01, 0.06 × (0.7 + 0.6 × GI) / D and 0.06 per minute. Net systemic availability is 0.8. For a default pulse the modifier D is 1 + min(2, (9 × fat + 4 × protein) / 600 + fiber / 12), measured in grams for the three ingredients. With an explicit duration, timed mixed meals share a memory B initially zero, where dB/dt = (9 × fat rate + 4 × protein rate) / 600 + fiber rate / 12 − 0.01 B with rates in g/min. Here D = 1 + min(2, B). Exact half-minute updates use only ingredients delivered up to each Runge–Kutta stage. A [stop](59-portion.md) leaves past values and residual memory intact. The decay rate is a modeling convention. Unreported nutrients contribute zero. The 600 kcal and 12 g scales describe meal timing in a small development sample. GI refers to the carbohydrate source. Supplying a measured GI for a complete dish may double-count composition. The calculation omits protein-induced insulin secretion, endogenous production from amino acids and fat, and the different fermentability and viscosity of fibers. Neither D nor the gut pool provides a clinical gastric emptying time.
2. Insulin secretion above baseline starts at fasting glucose to give a stationary resting state. Interactive glucose effectiveness is 0.03 per minute. Remote disposal is multiplied by 1.5 × clamp((G − basal) / 25, 0, 1) to attenuate it near baseline. An empirical buffer attenuates exercise uptake below baseline and adds restorative flux more than 4 mg/dL below baseline. There is no mechanistic glucagon or hepatic glycogen model.
3. Sleep shortfall reduces the insulin sensitivity coefficient by 3.5% per hour below the eight-hour reference. A stress response adds at most 0.32 mg/dL per minute to the nominal input. Both terms are exploratory couplings.
4. Values outside the model's working range are marked. Neither excursions nor their timing are calibrated to an individual's glucose response.

#### Ingredients and water in food

The [nutrition table and portion rules](../tools/evidence/FOODS.md)
supply numeric meal parameters. The solver uses the same equations for
hand-entered compositions. Sugar is within total carbohydrate. Source
energy and sodium are labels only. Reported moisture enters at the same
times as the meal, with a first-order water uptake time of 18 minutes
multiplied by the mixed-meal delay factor at each minute's midpoint. This extrapolates beyond the
plain-water studies. Water readings below include this extra, explicit input.

#### Liquid carbohydrates and mass conservation

The optional carbohydrate drink takes 1–120 minutes. It uses GI 100 and routes all carbohydrate through the rapid compartment. It excludes fat, fiber and protein. At the nominal sensitivity setting the unconstrained stomach outflow of drink j is uⱼ = 0.078 × liquid grams per minute. For the chosen energy limit Rⱼ (1–4 kcal/min, default 2.5), outflow is uⱼ divided by max(1, Σ 4 uᵢ / Rᵢ). This shares one capacity among drinks. Mixed meals retain their own kinetics. Water volume, concentration, gastric hormones and disease effects are outside this model.

At each minute, available grams consumed equal solid + liquid + intestinal + cumulative intestinal uptake. Absorbed mass is computed from this balance. The whole-body gut metric sums the first three terms across meals. Only the 80% appearance fraction enters the plasma equation. [The locked comparison](../tools/evidence/README.md#liquid-carbohydrate-results) found lower mean glucose error overall in two intragastric groups, larger glucose error at 75 g in both, and poorer insulin performance. The optional setting remains experimental.

#### Walking after breakfast

Enter **eat 75g carbs over 10 min then 5 min later walk for 30 min**. Entering both durations schedules the walk at minute 15. Changing the eating time in the editor preserves the scheduled walk time. **After breakfast** under the glucose graph opens six capillary glucose comparisons at 15-minute intervals. Choose the meal, the modeled response and a time on the plot. **Compare on body** runs the meal twice with your profile at 09:00, with and without the 15–45 minute walk. It adopts the selected early response setting. Undo restores the previous comparison. The study plot uses one representative adult per group. The two whole-body simulations can differ from the study plot.

The early walking option increases modeled glucose disposal near the onset of walking after a meal. We tuned the coefficient on six published contrasts. The [equation, arm means and sensitivity analyses](../tools/evidence/README.md#walking-after-breakfast-protocol) separate the effect of spreading intake from that of changing disposal. For [two other trials](../tools/evidence/README.md#walking-transfer-results), the early response still underestimated the fingertip change and failed to improve aggregate sensor error. It is disabled by default. No meal, exercise or treatment recommendation follows from these comparisons.

### Circulation, respiration and work

- For walking and running the ACSM equations use speed S in metres per minute and grade G as a fraction. Gross oxygen cost in mL/kg/min is 3.5 + S × (0.1 + 1.8G) for [walking](https://doi.org/10.2486/indhealth.2024-0015), or 3.5 + S × (0.2 + 0.9G) for [running](https://doi.org/10.3390/sports11120235). The controls accept 0–15 percent uphill. This does not model downhill movement. The assumptions are approximate, especially when extrapolating to fast walking, slow running or high intensity. Cycling interpolates approximate speed-to-MET anchors. Resistance exercise uses a session-average MET. A [wind exposure](20-wind.md) can change walking or running cost. Carried load, technique and anaerobic work are omitted.
- **Level steps** and **Step rate** estimate steps on both feet. Walking uses speed (1.6–6.5 km/h) and height. Level running uses a [fit to 27 runners](../tools/evidence/RUNNING.md) at 9–16.2 km/h. Running speed outside this range uses the nearer boundary for cadence, with workload still evaluated at the entered speed. The rate at minute *m* covers the minute ending at *m*. Time zero is zero. Hills and other activities contribute zero. Walking on a grade requires at least 2 km/h. Enter “시속 4km로 5000보 걷기”, “만 보 걷기”, “시속 12km로 5000보 뛰기” or “walk 5k steps at 4 km/h”. The target sets the nearest supported whole number of minutes once in still air. Wind during either gait can change the resulting count. At 170 cm the first example takes 47 min and yields 4,958 estimated steps. Editing height changes walking counts at the same duration. The solver accumulates unrounded expectations. Export includes both signals. The sensitivity calculation holds height and speed fixed, so it omits real cadence variability.
- In a flat walk, enable **Level VO₂** to try a [second demand curve](../tools/evidence/WALKING.md) fitted to late-bout oxygen intake in 76 adults. **ACSM ↔ Level VO₂** compares the two on all flat walks in the schedule. Pulse, breathing, heat and other dependent signals can differ. Steps and the separately calibrated systolic pressure equation stay fixed. Pulse errors decreased for several CADENCE age groups but increased for free breathing in Kraków. ACSM remains the default.
- For a cycle ergometer, enter **50–200 W** of external power P and optionally **50–110 rpm** crank cadence R. For example, “cycle at 100 watts, 90 rpm for 20 minutes”. With mass M in kg, gross oxygen demand in mL/kg/min is 7 + 10.8 × P/M without cadence. Supplying cadence replaces the assumed cost of turning the cranks with a cubic term, giving 3.5 + 10.8 × P/M + 0.0000076 × R³. Both expressions follow [Formenti et al. 2015, Eqs. 1 and 4](https://doi.org/10.14814/phy2.12500). They estimate steady demand. The time response, saturation and pulse assumptions are separate. The study had ten male participants at external powers up to 150 W, and also compared literature data. Higher workloads and different populations deserve particular caution. The UI cannot infer power from a speed or cadence alone. The effect of a given power on cycling efficiency varies by person and equipment.
- The normalized oxygen reserve is capped at 95% and a flag identifies greater demand. Except for walking, heart rate uses the same fraction of heart-rate reserve and the population relation 208 − 0.7 × age from Tanaka et al., *Age-predicted maximal heart rate revisited*, JACC (2001). It cannot establish a person's maximum. Heart rate and oxygen uptake approach targets exponentially, with slower recovery. Heart rate uses 0.65 and 2.1 minute rise and recovery time constants. The motion offset in bpm is 10 for walking, 6 for cycling and 12 for running and resistance exercise, scaled by remaining fractional reserve. Walking pulse uses an empirical demand fraction of (gross oxygen cost − 3.5) / (0.60 × fitness + 0.40 × 48 − 3.5), limited to 0.95. This shrinks the influence of an uncertain fitness proxy and does not change metabolic demand. The 48 is a tuning constant in mL/kg/min. Activity energy integrates excess oxygen use at 4.9 kcal per litre, excluding resting expenditure.
- The optional **prior walking observation** uses a separately entered heart rate at minute two of a constant walk with known speed and grade. Take the difference between recorded pulse and simulated unadjusted pulse at minute two, multiply by 0.70, limit to ±20 bpm and add to the walking pulse target. The activity component cannot lower the target below the resting pulse. Both schedules share the same offset. It has no effect on other signals. Walking can influence subsequent recovery. No automatic fitting to the comparison CSV occurs. An observation used for adjustment cannot also count as an independent check.
- **Walking SBP** is a walking-only estimate starting from seated systolic pressure. For example, “경사 4%로 8분 걷고 2분 후 혈압” selects minute 10. You can edit the pressure in **Baseline**. The initial 113.3 mmHg is the survey-weighted median for US adults aged 30–39 in August 2021–August 2023. Changing age does not set a new pressure. The exercise term uses prescribed walking workload, with no terms for running, cycling, meals, caffeine, heat or stress. A constant result during other activities says nothing about their real blood pressure effects. The selected marker identifies an upper arm artery and the difference view limits the pressure signal to arterial structures. This display does not predict pressure gradients or diagnose hypertension.
- In **Public data → Walking BP**, the model uses the recorded baseline of each participant. The chart compares average simulated traces with measured means and standard deviations in six matched workload groups. The table includes per-reading errors because a close mean can coexist with large individual differences. The 3D action instead takes the selected workload and your current baseline. Compare inclines with level walking or an active recovery walk with a hypothetical stop. Scored data cover only minutes 2, 5 and 8 in adults aged 18–49 and the first two minutes of active recovery. Rest after exercise, longer bouts and other ages are extrapolations. Read the [fit, testing protocol, omitted variables and errors](../tools/evidence/README.md#systolic-response-to-staged-walking).
- Cardiac output Q starts at the reference value. It increases by the configured slope times the additional oxygen uptake in L/min, plus heuristic stress, heat and caffeine terms. The default slope is 5. [Bentley et al. (2018)](https://doi.org/10.14814/phy2.13570) reported individual slopes of 3.3–7.0 in submaximal cycling from 40 to 160 W. We use these endpoints as an exploratory adjustment across activities. Exercise modality, measurement method and the participating population limit transfer.
- Stroke volume in mL of blood per beat is 1,000 Q / HR. Oxygen pulse in mL of O₂ per beat is mass in kg × relative oxygen uptake in mL/kg/min / HR. By the Fick relationship, oxygen pulse depends on both stroke volume and the arteriovenous oxygen content difference. See [the CPET definition](https://doi.org/10.1016/j.ijcchd.2024.100539) and [discussion of extraction](https://doi.org/10.1136/openhrt-2023-002324). Neither ratio supplies an independent measurement. Implausible combinations of resting HR, Q and fitness can produce implausible ratios. A heart-rate adjustment can alter both ratios even when oxygen use is unchanged.
- Breathing frequency adds u × (17 + 13u) to rest, using the current fraction u of oxygen reserve. A walking-specific increment tracks 4 × min(1, speed in km/h / 4) breaths/min with an exponential time constant of 0.5 min while walking and 1.2 min toward zero afterwards. The increment is an empirical response term. Its shape and kinetics are design assumptions. Mental stress, heat, caffeine and previous sleep add heuristic autonomic responses. These surrogates do not solve pulmonary gas exchange, arterial pressure or beat-to-beat hemodynamics. Exercise shifts multiple outputs through common input demand.
- **Ventilation** is the resting breathing rate times resting tidal volume (adjustable from 250 to 1,100 mL, default 500 mL), plus a demand term and the extra stress and heat breaths at resting depth. The incremental air to oxygen ratio is 25 L/L through 65% oxygen reserve, rising by up to 8 L/L more at maximum. **Tidal volume** is the minute total in mL divided by modeled breaths/min. A prior cycling frequency adjustment therefore changes the implied depth, keeping the same minute total. The display flags volumes above 3 L/breath or 150 L/min as outside the illustrative range. These are display thresholds. No personal lung capacity limit or gas diffusion is modeled. See [study checks](../tools/evidence/README.md#ventilation-and-tidal-volume-protocol), including bias in each direction.
- **Whole-body motion** uses frequency for timing. The extent of the fitted thoracic deformation scales as the square root of tidal volume divided by 2,500 mL, capped at one. This keeps the lungs inside the tested anatomical envelope. Shoulder, rib and diaphragm motion are omitted in this view. Motion amplitude is a visual encoding without physical volume calibration.
- **Prior cycle breaths** in Baseline takes two existing breathing frequencies, one at seated rest and one five minutes into a 50 W stationary bout. Compute ε as the measured rise minus the rise in a separate, unadjusted 50 W run with the same profile. Add clamp(0.5ε, −6, 6) × clamp((W − 50)/50, 0, 1) breaths/min to the response through a 0.75 min time constant. The term decays after exercise with a 1.2 min time constant and clears for other activities and the 50 W input workload. The total exercise increment cannot become negative. Only the 100–200 W range has paired checks. See the [participant-level results and limitations](../tools/evidence/README.md#prior-breathing-reading-protocol). Imported CSV points never switch this option on.
- With default settings, sweat follows the exercise approximation in [respiratory_renal.py](../src/human_worldmodel/plugins/respiratory_renal.py) plus a temperature term with lag. The displayed water change is recorded water absorbed with an 18-minute time constant minus extra sweat. It excludes unlogged fluid, basal losses, urine, water in food and coffee, electrolytes and acclimation. It cannot measure total hydration.
- Caffeine uses linear superposition of the oral Bateman function in [pkpd.py](../src/human_worldmodel/biology/pkpd.py) with default absorption rate 2.2/h, bioavailability 0.99, volume 0.65 L/kg and half-life five hours. The profile allows varying absorption from 1.5 to 10/h and half-life from 3 to 8 h. These are scenario parameters. The 6/h shortcut is based on the [Chiang Mai group curve](../tools/evidence/README.md#oral-coffee-and-time-to-peak). No genotype, organ impairment, drug interactions or tolerance are inferred.
- A coffee event defaults to a bolus. A duration of 1–120 min distributes the same amount uniformly. For a drink lasting *d* hours, replace each exp(−kt) term in the Bateman formula with exp(−k × max(0, t−d)) × (1 − exp(−k × min(t, d))) / (kd). The response during consumption includes only the fraction consumed. All overlapping concentration tails add. The bolus peak is at ln(ka/ke)/(ka−ke) hours with ke = ln(2)/half-life. The prompt `100 mg coffee over 20 min, then walk 30 min` starts the walk at minute 20. The automatic window extends to 12 hours after the last coffee starts, within the 24-hour limit.
- Sleep pressure uses an illustrative exponential homeostatic process S, with time constants 4.2 hours asleep and 18.2 hours awake. The first recorded bedtime starts at a fixed relative drive of 0.71. The wake interval before each subsequent night is 24 h minus that night's duration, giving a constant wake time. Starting from the final wake value, the index rises during any specified pre-start awake time and during awake intervals of the simulated day. It falls during each scheduled sleep interval. The value at the boundary precedes time in the new state. This abstract drive omits caffeine and circadian phase. It cannot establish fatigue, sleep quality or performance.

The sensitivity calculation varies insulin sensitivity (±27%), gastric emptying (±22%), estimated maximal heart rate (±10 bpm), movement cost (±12%), heart-rate and uptake time constants (±25%), sympathetic response (±35%), cardiac output slope (±1.5 within 3.3–7 L/L), caffeine half-life (±2 h around the selected value), sweating (±35%), experimental surplus water clearance time (±26 min) and the walking increment to breathing frequency (±4 breaths/min). Intervals are design choices, not empirically estimated distributions.

### Plain water

“Drink 500 mL water over 20 minutes, urine after 1 hour” selects minute
80. Set drinking time to zero for an instantaneous input or enter a
duration of 1–240 whole minutes for a constant rate. Integrating the
18 min first-order process with linearly increasing cumulative intake
ensures that splitting a continuous drink into adjacent events of equal
rate leaves the result unchanged.

**Absorbed − sweat** is the existing `water` value. **Extra urine**
(`diuresis`) estimates cumulative production above background. **Net
water change** (`retained`) subtracts that production from `water`.
The signed result can be negative. Release stops at zero surplus.
The 113 min clearance estimate comes from one group of 12 seated adults.
The [water study checks](../tools/evidence/WATER.md) include large
errors in other groups. These experimental values do not change the
heart rate calculation. The separately modelled background below does
not change extra urine or net water change. The extra outputs are included in summaries,
sensitivity bands and CSV comparisons. They cannot establish total
hydration, a safe drinking rate or the need for treatment.

### Timed urine samples

The [renal glucose balance](../tools/evidence/RENAL_GLUCOSE.md) tracks
urine in transit, existing bladder contents and the fraction emptied at
each scheduled void. The three new time series are `bladder` (mL left
after any void at t), `voided` (cumulative mL since the start including any
retained initial urine voided since then) and `glucoseLoss` (cumulative mg
excreted by the kidneys since the start, before transit). They follow the
previous columns in CSV downloads. The sample card instead shows glucose
mass and concentration in a particular void. Its clock identifies which
sample is shown. Bladder capacity and the timing of voids are unspecified.
The scenario defaults to an experimental glucose balance. Archived
research comparisons without renal settings preserve prior glucose
dynamics and compute the urinary output separately. The model overestimated
median excretion in a high-glucose clamp by about twofold.

### Glucose pathways

Press **F** on the 3D stage, choose **Glucose pathways** in the lab
selector or add “포도당 경로” or “glucose pathways” to an action prompt.
“초코파이 한 상자 먹고 1시간 뒤에 쉬를 할 때 내부 시뮬” opens the
sample at +80 min under the editable 20-minute eating assumption.
A view request without an action preserves the existing schedule.

- **Fluxes** uses the current person and every event. The eight callouts
  have different units. Select one to inspect the series and compare it
  against the same minute of the reference body. The change plot uses
  blue for decreases and orange for increases on separate scales for
  each signal. Markers at the portal vessels, pancreas and heart identify
  the associated pathway. They do not estimate concentration at those
  precise locations. Animated dots follow vessel or duct sections to
  illustrate direction. Dot speed has no quantitative interpretation.
- Stomach and intestinal quantities are carbohydrate grams. The model
  assigns 80% of the absorbed mass to systemic appearance. It makes no
  prediction of how much of the remainder is in the liver. Minute
  increments in glucose and insulin come from the four integration
  stages, with signs preserved. A mass check can reveal an accounting
  error. It cannot validate an unmeasured flux.
- Move the clock, choose a percentage and press **Void here**. Playback
  pauses briefly at each sample. Toggle the bladder before or after
  emptying. The specimen concentration remains that of the pre-void
  mixture. A zero-volume sample has no concentration. The geometry uses
  the same volume-constrained bladder and distal ureters as the water
  lab. Only the rendered shape is limited to 40–550 mL. Check the numeric
  value when the limit is shown.
- **Kidney** changes the [renal assumptions](../tools/evidence/RENAL_GLUCOSE.md).
  Filtration uses absolute mL/min. Basal flow, glucose threshold, trace
  fraction, delay, initial volume and initial concentration can be
  varied separately. The preview compares the edited body against its
  original schedule. Applying transfers these inputs including any
  added voids. Comparing profiles uses the edited schedule on both sides
  and keeps an existing A profile, if present. Undo restores the earlier
  settings and clock. Closing the lab discards unapplied edits.
- **Learning** replays a selected meal under the [fixed research
  protocol](../tools/evidence/MEAL_LEARNING.md#reproduce-the-browser-model).
  A synthetic sensor change at +30 min updates only the future sensor
  forecast. A separate switch previews the fitted multipliers on the
  current 3D body. Turn the switch off before applying settings. No
  fitted parameter or synthetic observation is saved to the profile.
- **Tracers** compares independent, group-level data from a [three-visit
  crossover](../tools/evidence/GLUCOSE_FLUX.md) with a standardized
  glucose-drink model. Its clock starts with the drink, independent of
  body time. Earlier exercise and breakfast altered observed appearance.
  The current drink equation misses this effect.

### Kidneys and bladder

Press `R` or enter “drink 500 mL water over 20 minutes and show my
bladder 1 hour later”. The lab starts at the selected minute. Drag to
rotate, Shift-drag to pan, pinch or scroll to zoom, and press 0 to
reset the camera. In the vascular view a transparent surface allows
selection of renal artery branches and the collecting space. The
separate [kidney specimen](https://yj-yu.github.io/human-worldmodel/#kidney-pyramids)
uses a different donor and scale.

- **Water balance** shows a scenario, the comparison run or a fresh
  plain-water example. The collection equals a background rate times
  minutes since emptying, plus the change in extra urine over that
  interval. The background defaults to 1 mL/min. It can be set from the
  weighted median of a US NHANES group or edited directly. Only **Use
  example** replaces the main schedule. **Set body time** just seeks the
  existing schedule and selects net change. Undo restores a replaced run.
- **Volume** opens a geometric experiment. Try “sagittal bladder 140 mL”.
  Fill changes the BodyParts3D bladder envelope and the attached ureters.
  The cavity uses the volume of the closed triangle mesh. Only the 3D
  display is limited to 40–550 mL. This range has no clinical meaning.
  The longest chord is measured through the midsagittal section of the
  lumen, with local thickness taken at its anterior endpoint. Measurements
  of the same mesh use the same model-space coordinates at all zoom
  levels. The jet animation follows one reported mean duration. Its
  position, colour and appearance are illustrative.
- **Studies** has an independent clock relative to the first test drink.
  The orange dots are cumulative group means, the cyan curve is calculated
  from the protocol and the purple dots, when present, reuse measurements
  from the fitting group. Click a row to see that collection. For the
  interval view only, the bladder empties immediately after each
  collection. The CSV includes 28 cumulative observations, model and
  reference values, alternate starting times where available and DOIs.
  Repeating the arithmetic with another starting time can reverse the
  apparent ranking between groups.

See the [data, studies, measurement methods and limitations](../tools/evidence/WATER.md).
This simulation cannot infer renal function, electrolyte concentrations,
bladder pressure, urgency or individual void timing.

### Heat exchange and cooling

Enter “cycle at 100 watts for 20 minutes in 33°C, 60% RH with 1 m/s air speed” or “기온 35도 습도 75% 풍속 1.5m/s에서 실내 자전거 100W로 30분”. Temperature supports 20–42°C, RH 0–100% and air speed 0.1–4 m/s. Unspecified conditions use 22°C, 50% RH, 1 m/s. Air speed, humidity and height influence heat balance. With **Heat-based sweat** enabled, they can also influence sweating and hence the logged water balance and modeled pulse response.

- **Cooling demand** (Ereq) and **Cooling limit** (Emax) in watts are estimates for the sustained workload at the time cursor. The step changes describe imposed conditions over each interval [start, end). They do not describe how fast the body equilibrates. The expanded graph shows heat production, dry and respiratory losses and the amount of water that would have to evaporate. In the paired view both sides use the same bar scale. The skin tint indicates the selected whole-body signal.
- Based on [Cramer & Jay (2019), Eqs. 2, 4, 6–9, 11–19, 21](https://pmc.ncbi.nlm.nih.gov/articles/PMC6397408/). Convert steady gross oxygen demand to metabolic power with 20.5 kJ/L. Subtract external mechanical power where specified, or mass × 9.81 × speed (m/s) × grade fraction on an incline. When oxygen reserve is capped, scale external power by the achieved fraction of net demand. Unmetered cycling uses a heuristic 20% of net metabolic power. Assume negligible net mechanical output for lifting or flat walking and running.
- Assume 34°C skin and air temperature equal to mean radiant temperature. Du Bois area uses cm and kg. Skin emissivity 0.95, radiation area ratios 0.70 seated and 0.73 standing, clothing resistances 0.03 m² K/W and 0.010 m² kPa/W, area factor 1.06, sea-level pressure. Use h<sub>c</sub> = 3.1 at air speeds up to 0.2 m/s, otherwise 8.3 × speed^0.6. This fixed air model omits changes in airflow from pedaling or limb movement. Vapor pressures use the saturation formula from [Peel et al., S1 File](https://doi.org/10.1371/journal.pone.0278652.s001).
- Ereq is nonnegative metabolic heat minus dry and respiratory losses, floored at zero. Emax is the nonnegative evaporative capacity assuming fully wet skin. A reversed vapor gradient sets Emax to zero. Convert Ereq to water evaporated with 2,426 J/g. The conditional steady sweat-efficiency equation is undefined when the required fraction of wet skin exceeds one. Only the optional dynamic approximation below extends efficiency to those workloads. Real limit values can be lower even before reaching fully wet skin. The sensitivity range varies exercise cost but holds environment, clothing and skin temperature fixed.
- In the paper's 1.94 m², 580 W, 90 W external power, 32°C, 30% RH, 1 m/s example, the implementation gives 407.94 W required, 447.32 W potential and 1,036 g/h conditional sweat versus approximately 405, 445 and 1,030 in the paper. This checks the equations. The [chamber comparison](../tools/evidence/README.md#results-in-the-9-person-chamber-subset) reports errors on experimental data, including a large positive bias for extra sweat. Neither calculation estimates exercise safety or fluid replacement needs.

### Sweat rate, accumulation and recovery

Use **Profile → Heat-based sweat** to enable the alternative or open a sweat or heat graph to compare both formulas. “Sweat rate 5 minutes after cycling at 100 W for 30 minutes” selects minute 35. The rate at t > 0 is 60 × the mL change from minute t−1 to minute t. It starts at zero. It can remain elevated when the activity ends, even when thermal conditions at the cursor already show a return to rest.

- The [secretion calculation](../tools/evidence/README.md#candidate-sweat-loss-models) uses our steady cooling demand, a bounded efficiency model and a 10 min time constant. For each minute with target F in mL/h and incoming rate r, the next rate is s = F + (r − F) exp(−1/10). The exact interval integral is (F + 10 × (r − s)) / 60 mL. Rates carry over between stages. We treat one gram as one mL. In sensitivity runs the sweat multiplier scales the accumulated amount to represent uncertainty.
- An alert identifies a secretion target capped at the sweat equivalent of 400 W/m². When no net evaporation is possible the body can still secrete sweat. A shared cap can erase differences in modeled secretion between climates. The 400 W/m² assumption does not imply heat can dissipate that fast.
- In **Public data → Heat**, compare the original activity rule with the alternative on one schedule, or compare hot-dry and warm-humid walking with the alternative enabled for both. Undo restores the previous setup. These simulations retain the viewer's profile and import no personal study measurements. [Reproduction and errors](../tools/evidence/README.md#sweat-comparison-results) include the weaker linear comparator. All approaches are exploratory.

### Skin map from a public study

Open **Layers → Skin map** or press `M`. Select a site on either body, from the menu or from the list ranked by absolute difference. Orbit and zoom are linked. The age and time selectors are independent. **By age** holds A's time point fixed, and **Rest → walk** holds A's age group fixed. For temperature the latter compares pre-pad measurements. **B − A** changes the right color scale and keeps A on its absolute scale. The detail panel retains both measurements. Choose the site again to face it. Gray surfaces have no mapped measurement.

These maps show [Coull et al. (2021)](https://doi.org/10.1007/s00421-020-04503-5) group medians for local sweat rate (28 sites) and means for infrared skin temperature (16 sites). These are static, approximate, mirrored projections on the reference anatomy, separate from the user's settings. The study recruited 28 men in two age bands. Differences between groups do not isolate an aging effect. See [study protocol, duplicate cells and source files](../tools/evidence/README.md#regional-sweat-and-infrared-skin-measurements). No measured site values enter the heat equations or change the current session.

### Heart, lung and muscle measurements during cycling

Open **Layers → Exercise lab** or press `T`. Shared cameras show the same anatomy on both sides. Click either side to identify a part. The disc on the right vastus lateralis is a sensor locator on a reference mesh. The color encodes only the observed mean change at that site. The dot and whiskers in each chart show the study mean and one standard deviation. Diamonds show the model calculation where available. The scale is shared by the two conditions in each chart.

- [Toronto](../tools/evidence/README.md#toronto) compares changes from sitting during 5 minutes of upright cycling at 50 and 100 W. Absolute errors use all 20 individuals. Animating the lungs adds the recorded mean seated rate (15.625/min) to the respective mean changes. No HR data from this workbook or individual breathing traces are displayed. The two views use the same stylized breath shape.
- [Ljubljana](../tools/evidence/README.md#ljubljana) compares absolute values at 23.2 and 34.1 °C within each group of ten. Use the power selector to switch groups. Heart motion illustrates each reported group mean ECG rate. Stroke volume does not determine the size of the illustrated wall motion. The displayed gaps compare group means only.
- Replay uses the current profile for both schedules and does not transfer measurements, model calibration or participant characteristics. Toronto loads minute 5. The muscle view switches to the model's whole-body mass-specific oxygen uptake because the simulator has no local saturation model. Ljubljana loads minute 32, the middle of the averaging window. Live values reflect one minute, with oxygen uptake in mL/kg/min. The study view reports L/min. Use Undo to restore the previous scenario.

## Sources for the optional meal modifier

[Marathe et al.](https://doi.org/10.2337/dc12-1609) describe the non-linear association between nutrient delivery, postprandial glycemia and incretin responses. The direction and magnitude of mixed-meal effects vary. [Hätönen et al.](https://doi.org/10.1017/S0007114511000080) found important differences in potato meals. [Wolever and Bolognesi](https://doi.org/10.1093/jn/126.11.2807) found little effect of fat and protein across their tested range. [Lan-Pidhainy and Wolever](https://doi.org/10.3945/ajcn.2009.28125) found a protein effect on glucose and insulin. No study here establishes our coefficients. The [comparison protocol](../tools/evidence/README.md#meal-composition-and-transfer) distinguishes exploratory calibration from an independent data source. Plasma and interstitial sensor trajectories can differ. The [fasting transport study](https://doi.org/10.2337/db13-1132) does not justify moving every post-meal reading by a fixed delay.

## Source review and limits

The interactive absorption, feedback, posture and heart rate onset assumptions were informed by descriptive public-data comparisons. [Reproduction protocol and results](../tools/evidence/README.md) include the remaining errors and a zero-change benchmark. In particular, the model overpredicts early mixed-meal responses and underpredicts running and cycling pulse in the small study samples. The NHANES treadmill comparison reserves the 2003–04 cycle for evaluation. The AGH breathing comparison informed development and therefore cannot establish out-of-sample accuracy.

| Question | Source checked | Limited inference used here |
|---|---|---|
| Is glucose handling affected by clock time? | [Morris et al. 2015](https://doi.org/10.1073/pnas.1418955112) | Direction of the diurnal effect. The 22% amplitude comes from the project. |
| Does sleep restriction affect insulin sensitivity? | [Rao et al. 2015](https://doi.org/10.1210/jc.2014-3911) | Multi-night experimental restriction. No validation of a linear single-night correction. |
| Does walking after meals matter? | [DiPietro et al. 2013](https://doi.org/10.2337/dc13-0084) | Small study of older adults. The exercise tail is a model assumption. |
| Can a sensor be equated with plasma? | [Basu et al. 2013](https://doi.org/10.2337/db13-1132) | Interstitial and blood glucose can differ in timing. |
| How is pulse related to work? | [Tanaka et al. 2001](https://pubmed.ncbi.nlm.nih.gov/11153730/), [Swain et al. 1998](https://pubmed.ncbi.nlm.nih.gov/9502363/) | Population maximum and oxygen reserve are approximate. |
| How accurate is activity cost? | [2024 Adult Compendium](https://doi.org/10.1016/j.jshs.2023.10.010), [walking equation accuracy](https://pubmed.ncbi.nlm.nih.gov/32150498/) | Approximate metabolic equivalents. Actual energy expenditure varies. |
| Does walking raise respiratory frequency? | [Philip et al. 2021](https://doi.org/10.1136/bmjresp-2021-000959), [Chiba et al. 2025](https://doi.org/10.7759/cureus.93367), [Engeroff et al. 2024](https://doi.org/10.1186/s12995-024-00428-3), [Molina Arias et al. 2026 dataset](https://doi.org/10.58032/AGH/D5WLM0) | Small cohorts support an early increase. Magnitude and timing are uncertain. |
| Can cardiac output scale linearly? | [High-intensity exercise comparison](https://pubmed.ncbi.nlm.nih.gov/21791015/) | Linear scaling is limited at high intensity. |
| Can sweat loss or stimulant response be individualized? | [Baker 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5371639/), [Grzegorzewski et al. 2021](https://doi.org/10.3389/fphar.2021.752826) | Large intra- and interindividual variability. |
| Does sleep pressure equal alertness? | [Borbély 2022](https://doi.org/10.1111/jsr.13598) | Process S alone omits circadian drive and behavior. |

The review checked bibliographic records, abstracts and available open texts. It was targeted to the model and not a systematic literature review. No reference establishes patient-specific accuracy.

## Verification

Run `pytest -q tests/test_world_dynamics.py` with Node installed. The numerical reference tests compare 1,441 minute samples with the repository's Python RK45 model for three meals with and without exercise. Their maximum error bounds are 0.10 and 0.05 respectively in mg/dL for glucose and µU/mL for insulin, with mean absolute error below 0.01. Hourly caffeine concentrations are checked against Python to 0.00001 mg/L. The scenario tests independently exercise equilibrium, causality, response direction, energy and water accounting, clock dependence, parameter sensitivity, counterfactuals, input rejection and measurement residuals. Passing these checks demonstrates software behaviour only. Real-world validity and quantitative forecast accuracy remain unestablished.

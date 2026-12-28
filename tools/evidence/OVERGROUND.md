# Overground walking

## Transfer protocol

[Schreiber & Moissenet, Scientific Data 2019](https://doi.org/10.1038/s41597-019-0124-4)
measured 50 healthy adults on a **10 m level walkway**. We use their
[Figshare version 8](https://doi.org/10.6084/m9.figshare.7734767.v8),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Each recorded
pass contains two right and two left initial contacts and one or two
toe-offs on each side. A 5 N threshold or visual review of markers was
used to annotate events. Measurements have already been smoothed by
the source team. The paper and release describe 100 Hz optical markers,
two force plates and eight right-leg EMG channels at 1,500 Hz.
C1, C2 and C3 used a metronome. C4 and C5 used comfortable and fast
self-selected speeds. This is an exploratory reanalysis.

Before looking at aggregate outcomes we examined labels, units, coordinate
signs, trial duration and event structure in a few files. The distributed
data dictionary prints mm for height. The C3D subject metadata specify
metres and example magnitudes support metres. Body mass uses kg.

1. Include all dynamic recordings C1–5 with a complete right cycle on
   the supplied event clock. Reject incomplete or non-finite markers
   used in an analysis, a direction opposite the left/right axis, and
   implausible activity (cycle outside 0.6–4.5 s or stance outside
   45–90%). The primary out-of-cohort test uses only natural walking
   C4–5. Report C4, C5 and the externally paced C1–3 separately.
2. Speed in km/h is the absolute forward travel of the midpoint
   of the greater trochanters between successive **right** contacts divided
   by elapsed time, converted from mm/s. Cadence is 120 divided by that
   duration in seconds. The quantities share a time denominator, which
   can favour agreement. Repeat with the left contact clock for speed
   and retain the right clock for cadence. Restrict both comparisons to
   the domain of [the fixed CADENCE equations](WALKING.md), 1.6–6.5 km/h.
   Evaluate the height-aware and speed-only estimates, with fixed
   step-to-height ratio as an additional comparison. No refitting.
3. Separately check whether the [optical timing offsets](GAIT.md) travel
   across settings. The short recordings end close to the first or last
   contact. Locate the **one** right initial contact with more surrounding
   footage. Require both margins to be at least 18% of a cycle. Look for
   the anterior peak of the lateral ankle marker relative to the midpoint
   of the trochanters in a ±18% window. Locate the most posterior
   forefoot (mean of first and fifth metatarsal head positions) in
   a ±18% window around the intervening right toe-off. Exclude extrema
   on the search boundary and calculate errors in ms against the released
   annotations. Use the supplied stride duration for both frozen offsets.
   This measures local timing differences conditional on a known cycle.
   It cannot test detection from a continuous stream. For a second,
   instrumented comparison use only a **unique** plate edge within 30 ms
   of the labelled event and count omitted events.
4. Compare unadjusted and adjusted mean absolute errors and report signed
   bias. Average trial errors within participants then average participants
   equally. Use 10,000 paired participant resamples of MAE differences with
   seed 20261220. Show negative, mixed and null results. There is no test
   of disease detection, mobility impairment or individual prognosis.

## Results with fixed models

The release contains 1,143 walking files (241, 228, 222, 231 and 221
in C1–5). All passed the basic clock and pelvis checks. The speed bounds
exclude 41 fast trials from the primary cadence check. Error is predicted
minus observed. The two numbers in each comparison are the baseline and
the candidate MAEs, averaged first within person.

| Cadence, steps/min | People | Passes | Speed only | With height | Signed error with height |
| --- | ---: | ---: | ---: | ---: | ---: |
| C4 and C5, natural | 50 | 411 | 6.30 | 5.25 | −3.99 |
| C4, comfortable | 50 | 231 | 5.12 | 3.99 | −2.69 |
| C5, fast | 45 | 180 | 8.25 | 7.41 | −5.98 |
| C1–3, paced | 50 | 449 | 6.33 | 5.46 | +2.52 |
| C2, paced | 50 | 225 | 7.85 | 6.88 | +6.66 |
| C3, paced | 50 | 222 | 4.86 | 4.04 | −1.72 |

The primary mean change in MAE was −1.05 steps/min (95% interval
−1.77 to −0.33), with 34 of 50 improving. The fixed ratio comparator
had MAE 13.25. With left-cycle speed the two MAEs were 6.29 and
5.28 (50 people, 414 passes). All C1 recordings fall below the planned
pace limit except two. We omit any score based on fewer than five people.
The tendency to underestimate at fast speeds remains.

| C4 and C5 timing, ms | People | Passes | Raw MAE | Adjusted MAE | Adjusted bias | 95% interval on MAE change |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Initial contact, annotations | 50 | 452 | 32.31 | 10.25 | −4.93 | −23.60 to −20.33 |
| Toe-off, annotations | 50 | 452 | 12.26 | 48.02 | −48.02 | +34.54 to +36.93 |
| Initial contact, plate subset | 49 | 263 | 35.77 | 13.20 | −8.62 | −24.69 to −20.04 |
| Toe-off, plate subset | 49 | 302 | 12.68 | 27.52 | −26.48 | +9.73 to +19.52 |

The transfer helped at initial contact but moved toe-off too early.
The plate check omitted 189 initial contacts and 150 toe-offs under
the 30 ms matching rule. It checks only the subset in close agreement
with the annotations. The two parts of the comparison have different
sample compositions and may be sensitive to marker placement, threshold,
terrain and clipping. In C1–3, initial-contact MAE against annotations
went from 71.32 to 29.21 ms and toe-off MAE rose from 35.88 to 106.74 ms
(691 and 688 evaluable passes). We keep the recorded overground event
times for display and leave both treadmill equations unchanged.

### Reproduction

In a separate working directory install the dependencies from
[WALKING.md](WALKING.md) and `ezc3d==1.7.3` (CPython 3.12).
Set `tools` to the absolute path of this repository's `tools/evidence`.
The script checks the digest and reads one recording at a time.

```sh
mkdir -p overground
curl -fL https://ndownloader.figshare.com/files/22295019 -o overground/sch-v8.zip
python "$tools/overground.py" overground --check
```

For the separate matched-contact analysis of paths under each foot, see [pressure centre transfer](SOLE_PATH.md). That analysis uses a different inclusion rule, follows each plate on its own stance clock and keeps one reference per side.

## What the 3D walkway displays

An additional, **descriptive** analysis of the same files supplies the
motion, electromyography and force panels. Rebuild from the same archive
with `python "$tools/walkway_motion.py" overground --check`. This step
also uses SciPy. The published JavaScript contains phase summaries only.

| Walkway condition | km/h | steps/min | R stance | L onset | L stance | Motion & right EMG | Both plates |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| C3 metronome | 3.529 | 99.947 | 64.89% | 49.99% | 64.93% | 46 people, 205 cycles | 21 people, 53 cycles |
| C4 comfortable | 4.158 | 108.205 | 64.02% | 49.73% | 63.84% | 46 people, 215 cycles | 31 people, 82 cycles |
| C5 fast | 5.602 | 125.665 | 61.78% | 50.13% | 61.53% | 40 people, 163 cycles | 22 people, 45 cycles |

The groups overlap and the displayed differences are unpaired.
Participants chose their own speeds in C4 and C5. Of those 452 passes,
41 fell outside the step model's speed domain. Another 18 lacked medial
joint markers and 15 had no usable standing reference. In C3 participants
followed a metronome (target 0.8–1.2 m/s). Of 222 passes, eight lacked
joint markers and nine had no usable standing reference. The additional
C3 condition does not change either self-selected profile or the natural
timing analysis. We did not publish C2 as a 3D group because paired plate
coverage fell below the ten-person threshold.

Under [the single-foot rule](SOLE_PATH.md), C3 retained 106 right contacts
(36 people) and 86 left contacts (33 people). Across 210,388 loaded
samples the position calculation matched ezc3d within 10⁻⁶ mm. Recompute
the separate [C3 references](sole_paced_results.json) with
`python "$tools/sole_assets.py" --paced overground --check`.
The 3D foot view uses the same condition as the pose, while its support
interval and force sample have their own subjects and clocks.

Each retained pass contributes 100 points from the right contact up to
but excluding the next one. Use the study event clock, including any
manual labels. Left onset is on that right cycle. Left stance uses the
duration of the measured left cycle. Average passes within person first,
then average people. The shaded range is the pointwise interquartile
range across people. EMG uses medians at both steps. Display segment
directions use medians after within-person means.

### Markers and joint definitions

The source reports 100 Hz markers after a 6 Hz low-pass filter. Establish
the forward axis of the standing trial from the anterior and posterior
iliac spines. Some participants stood across the walkway. Require both
heels below the medial malleoli and both foot axes within 15° of level.
Two static poses failed and were excluded without relabelling. Align
walking trials by direction of travel. Compute sagittal projections
relative to each participant's standing trial.

- Use the greater trochanter, midpoint of the femoral epicondyles,
  midpoint of the malleoli, calcaneus and midpoint of metatarsal heads
  1 and 5. Positive thigh and shank pitch rotates the distal point
  forward from vertical. Positive foot pitch rotates the forefoot up.
- Hip flexion equals thigh pitch minus pelvic inclination. Knee flexion
  equals thigh pitch minus shank pitch. Ankle dorsiflexion equals foot
  pitch minus shank pitch. These are projected marker angles. Skin
  motion, anatomical landmarks, neutral pose and out-of-plane rotation
  can shift them relative to clinical joint coordinate systems.
- Remove the linear trochanter-midpoint travel between right contacts
  to loop the motion. Express ankle rise above the cycle's 10th percentile
  as a fraction of median trochanter–knee plus knee–ankle distance. This
  supports adapting the motion to the reference anatomy. Distal toe
  motion is inferred. Chart values precede all 3D pose adjustments.

### Electromyography

Use the eight **right** channels by label. The source reports 30–300 Hz
band-pass filtering at 1,500 Hz. Compute the centred moving mean absolute
voltage (75 samples, reflected recording edges), then interpolate at the
same phase times as the markers. Export the median in µV separately.
For colour, normalise each muscle to its own 95th percentile in the full
right cycle, before phase sampling and pooling. Values can exceed 100%.
This measures timing within a channel. It cannot compare absolute muscle
strength, energy use or maximum voluntary contraction. Trying 39 and
151 samples (approximately 25 and 100 ms) instead shifts the largest
median peak by up to 10 percentage points in C4 (semitendinosus) and
2 points in C3 and C5, on a circular phase axis.

### Plate forces

The source low-pass filtered forces at 15 Hz and zeroed readings below
5 N vertical load. For **both** feet require a unique rise and fall at
5 N within 30 ms of the corresponding labels, continuous load between
20 ms inside each edge and two different type 2 plates. Of the retained motion cycles, 127 of
378 in C4/C5 and 53 of 205 in C3 meet this condition. In each file derive the local axes from
the four plate corners, verify the vertical sign and rotate into forward,
leftward and upward ground reaction components. Divide by recorded mass
times 9.80665 m/s² and multiply by 100. Wrap the adjacent measured
contact into the right cycle without assuming an exact half-cycle shift.
Values outside the measured contacts are zero. Reject a cycle with mean
combined vertical load outside 80–120% body weight or any component
above 200% in magnitude. None failed those last two checks.

| Participant-weighted mean curves | C3 | C4 | C5 |
| --- | ---: | ---: | ---: |
| Combined mean vertical, % body weight | 99.29 | 98.74 | 97.32 |
| Combined mean forward, % body weight | −0.09 | −0.11 | −0.19 |
| Right peak braking, % body weight | −12.06 | −14.83 | −19.56 |
| Right peak propulsion, % body weight | +15.13 | +18.14 | +23.20 |

Values above use the rounded display curves. The resultant arrow starts
near the animated supporting foot. Its anchor is illustrative, without a
centre-of-pressure estimate. The three panels share the event convention
but pool different participants. They cannot support individual inverse
dynamics or a clinical gait assessment.

### Animation fit

The 3D figure uses one scan with fixed segment lengths and must balance
a smooth pelvis, knee motion and contact of the skin with the ground.
The optical rig uses a 0.74 m effective scale for travel per cycle and
ankle rise. It maps measured coronal changes at the outer trochanters
to the narrower hip sockets with a 0.55 multiplier and rotates thigh and
shank together by −3°. These display settings were chosen on the two
groups above. They do not change reported speed, step timing, the step
model, plotted signals or the CSV. Do not measure stride length or
absolute joint orientation from the illustration.

The renderer constructs a heel-to-toe arc from the sole's lower convex
hull at each blend weight. Heel rise guides pitch and inferred toe
extension. The solver tracks the stance contact, favours the more
extended knee when both feet are down and joins swing with a velocity
constraint at toe-off. Left contact rounds to phase 50 on the 100-frame
grid in all three conditions. Phase indicators retain fractional timing.
The stride loops in place with fixed segment lengths, plus a subframe
clearance correction applied to the whole body.

| In-sample rendering check | C3 | C4 | C5 |
| --- | ---: | ---: | ---: |
| Knee angle MAE across two sides vs input mean, degrees | 0.77 | 0.69 | 0.80 |
| Largest knee mismatch, degrees | 3.18 | 3.17 | 5.13 |
| Thigh pitch RMSE vs input median, degrees | 4.87 | 5.23 | 5.09 |
| Centred pelvis fore-aft trajectory RMSE, mm | 1.71 | 1.94 | 4.02 |
| Centred pelvis vertical trajectory RMSE, mm | 1.58 | 2.42 | 3.49 |

Run `node tests/world_gait.cjs` for regression checks on the geometry,
phase and signals, including the full-resolution skin at 400 instants
per condition. Agreement with input curves checks retargeting only.
EMG colour marks a muscle region. It does not locate an electrode precisely.

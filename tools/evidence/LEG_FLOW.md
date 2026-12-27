# Mean leg flow during cycling

[Whole-body view](../../docs/79-body-flow.md) · [Digitization and comparison](leg_flow.py) · [Arterial reference](README.md#arterial-pulse-transmission)

We estimate one quantity from literature, the fraction of cardiac output going to the two legs at sustained cycling loads. The viewer uses that fraction to set a boundary condition in a linear arterial tree. The other regional flows follow from that tree. They have no independent organ-specific calibration. No participant records, figures or article files are bundled.

## Which observations enter the estimate?

The three open-access reports below provide group means for systemic output and exercising leg flow at the same stages of bilateral cycling. We use unperturbed conditions. Different postures, workloads, measurement methods, populations and stage durations make pooling approximate. This is a convenience sample. Multiple stages in one study do not count as independent cohorts.

- [González-Alonso et al., 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC5049637/), *Experimental Physiology*, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Study 2, 12 trained male cyclists. Figure 6B shows Fick cardiac output and bilateral leg flow from thermodilution. Read the filled and open points separately. They have **different horizontal axes in physiological terms** (whole-body and leg changes in oxygen uptake). Pair by increasing stage, excluding the unloaded point, at 25, 40, 55, 70, 85 and 100% of maximum power, two minutes per stage. The closely spaced last points are uncertain. Convert vertical pixel coordinate `y` to L/min by `30 (445.4 − y) / (445.4 − 254.6)` in the 270 × 493 raster. Use the filled-marker horizontal coordinate `(x − 73) / (224 − 73)` as an approximate exercise reserve for the *alternative* curve.
- [Pedrinolla et al., 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12174300/), *European Journal of Applied Physiology*, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Seven controls only, reclined cycling, five minutes per stage. Use Table 3 cardiac output (PhysioFlow) and oxygen uptake. The middle row label says 10 W. We use 100 W following the protocol and plot. Add left and right control bars in the upper right **FBF** panel of Figure 2 (different panel lettering in image and caption). Convert each bar to L/min by `10 (231 − y) / (231 − 21.5)` in the 750 × 1173 raster. Estimate reserve from Table 1 mean mass 82.6 kg and peak uptake 3.3 L/min with resting uptake assumed to be 3.5 mL/kg/min. Exclude the amputation group.
- [Iannetta et al., 2026](https://pmc.ncbi.nlm.nih.gov/articles/PMC13532924/), *Journal of Physiology*, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Table 1, control condition only. Use 5 and 20 min of moderate and heavy cycling. Double common femoral Doppler flow under a symmetry assumption. Figure captions report **13 participants for central measures and 11 for leg flow**. The pulse-contour cardiac output and leg-flow means therefore need not cover the same people. Approximate reserve with maximum uptake 46 mL/kg/min and the reported intensity fractions.

The script records pixel coordinates, units and manual changes to these sources. The plotted values below show the arithmetic to ease reproduction. The precision of the measurements is much lower.

| Study year | Work or time | Approx. reserve | Output L/min | Legs L/min | Legs % |
| --- | --- | ---: | ---: | ---: | ---: |
| 2015 | 25% | 0.377 | 17.752 | 8.947 | 50.4 |
| 2015 | 40% | 0.536 | 21.840 | 12.877 | 59.0 |
| 2015 | 55% | 0.695 | 23.569 | 15.472 | 65.6 |
| 2015 | 70% | 0.828 | 25.377 | 17.594 | 69.3 |
| 2015 | 85% | 0.967 | 27.028 | 19.167 | 70.9 |
| 2015 | 100% | 1.000 | 25.928 | 19.088 | 73.6 |
| 2025 | 60 W | 0.311 | 10.300 | 6.706 | 65.1 |
| 2025 | 100 W | 0.448 | 13.700 | 9.069 | 66.2 |
| 2025 | 80% PPO | 0.771 | 18.500 | 11.146 | 60.2 |
| 2026 | Moderate, 5 min | 0.459 | 9.400 | 6.978 | 74.2 |
| 2026 | Moderate, 20 min | 0.480 | 10.900 | 7.094 | 65.1 |
| 2026 | Heavy, 5 min | 0.719 | 13.900 | 8.900 | 64.0 |
| 2026 | Heavy, 20 min | 0.740 | 14.200 | 9.052 | 63.7 |

## Exploratory comparison

Divide bilateral leg flow by cardiac output at each stage. Mean fractions over stages are 0.64812, 0.63852 and 0.66773. Giving each study the same weight yields 0.651456. Moving the readouts by one vertical pixel in opposing directions for legs and output gives 0.64539 to 0.65757. This only measures sensitivity to one reading error. It excludes biological variation, methodological differences, bilateral asymmetry and study selection.

For each row below, hold out one entire report, fit the other two, **supply the held-out study's reported cardiac output** and compute mean absolute error in bilateral leg flow in L/min. The fixed split uses the rounded reference fraction 0.0942. The increasing alternative fits weighted isotonic regression of fraction on reserve with equal total weight per study, a resting anchor and linear interpolation. The constant model fits one fraction for all loaded stages. The last line averages studies equally.

| Omitted report | Fixed | Increasing | Constant during exercise |
| --- | ---: | ---: | ---: |
| 2015 | 13.303 | 1.459 | 1.467 |
| 2025 | 7.639 | 1.281 | 0.384 |
| 2026 | 6.866 | 0.393 | 0.284 |
| Equal-study MAE | 9.269 | 1.044 | 0.712 |

We used these comparisons for selection. They do **not** evaluate predicted cardiac output, the full simulator, blood pressure, organ perfusion, individual response or time courses. All observations exceed 30% reserve. The fixed comparator assumes rest-like resistance during exercise and is deliberately simple. Even the selected estimate misses the substantial increase across stages within the 2015 study. Independent data, especially at low loads, are needed.

## How the simulator uses the estimate

1. Integrate two components of the same oxygen-demand state used in the day model. Walking and running drive one, cycling and ergometer work drive the other. Both decay toward zero when inactive. The update uses the same on/off time constant as total demand (0.75 and 1.2 min at default settings). This is an extrapolation to recovery and to other exercise modes.
2. Let `r` be the sum of these two reserve fractions. The estimated extra output from this activity is `D = min(max(0, Q − Q₀), gain × r × (VO₂max − 3.5) × mass / 1000)`. Here `Q` and `Q₀` are simulated total and resting flow in L/min. The target split is `f = f₀ + (0.651456 − f₀) min(1, r/0.30) min(1, (Q₀ + D)/Q)`. The reference tree gives `f₀ ≈ 0.094172`. The low-load ramp and attenuation for other sources of output are choices. Reserve below 1e−7 is ignored. With fixed loads or no leg demand the reference network is used.
3. At the distal ends of the two external iliac segments (44 and 50), put a passive resistance in parallel with each bifurcation. Solve a unit steady inflow twice with extra conductance 0 and 4 mL/s/mmHg per side. Symmetry leaves a single additional runoff. For fixed-flow injection the remainder of the circuit is linear in that runoff. Interpolate the **runoff and junction pressure** between solutions at the target split and divide the former by the latter to obtain the required conductance. Recompute every harmonic with this boundary. This represents the combined demand of unmodelled muscle beds, without forcing the whole increase through the tibial arteries.
4. If the new unit-flow inlet gradient is lower than its reference value times `1 − D/Q`, impose that floor as a sensitivity assumption. Add the missing gradient `h` divided by local steady flow to each non-leg terminal resistance. At each leg junction preserve total flow `q` by updating the conductance to `G + q/(p+h) − q/p`. This adds the same pressure offset upstream of all these loads and preserves regional flows. At pulsatile frequencies it changes reflections. This is a heuristic for compensation, without a fitted pressure target or clinical interpretation.
5. Intercept every root-to-terminal path once. Check continuity of pressure and conservation of flow including the extra runoff for **every** harmonic. The six mean flows sum to `stroke × heart rate / 1000` L/min. Mean flow is re-evaluated at the selected minute. Intra-beat animation changes instantaneous flow at individual probes. There is no feedback to filtration, glucose, systemic pressure or heart rate.

## Reproduce

From the repository root, with Python 3.12 and Node.js, the default checks need no network.

```sh
python tools/evidence/leg_flow.py --check
node tests/world_perfusion.cjs
python -m pytest -q tests/test_pages_demo.py -k whole_body_perfusion
```

To check published file versions separately, download the four inputs into a scratch directory. The SHA-256 check protects against a changed figure or table version. The coordinates still require visual checking.

```sh
dir=$(mktemp -d)
oa=https://pmc-oa-opendata.s3.amazonaws.com
for item in PMC5049637.1/EPH-100-1118-g006.jpg \
  PMC12174300.1/421_2025_5715_Fig2_HTML.jpg \
  PMC12174300.1/PMC12174300.1.xml PMC13532924.1/PMC13532924.1.xml
do
  curl -fsSL "$oa/$item" -o "$dir/${item##*/}"
done
python tools/evidence/leg_flow.py --sources "$dir" --check
```

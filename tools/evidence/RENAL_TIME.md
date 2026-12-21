# When a shared renal response fails on a new person

[Analysis plan before digitization](https://github.com/yj-yu/human-worldmodel/blob/edaaddc64eb322e994fca3bd5c485f9409126dbf/tools/evidence/RENAL_TIME_PROTOCOL.md) · [All reconstructions](renal_time_results.json) · [Marker coordinates](renal_time_pixels.json) · [How far can a shared history fit?](RENAL_HISTORY.md) · [Meal and collection limits](COLLECTION.md)

**The learned response missed the rate of urinary glucose loss in five held-out graphs.** Fitting a transport time on four people and applying it to the fifth gave a mean absolute error of 8.44 mg/min. Ignoring transport time in the fit gave 8.35 mg/min. Predicting zero everywhere gave 5.90 mg/min. The whole-body demo retains its original parameters.

![Graph-based rates and two reconstructions with one person held out in each row](renal_time.svg)

## Data and scope

We used open circles from Figures 2–4 and estimated filtration in Table 1 of [De Gaetano, Panunzi, Eliopoulos, Hardy & Mingrone (2014), PLOS ONE](https://doi.org/10.1371/journal.pone.0086963), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We digitized, matched, rescaled and replotted published markers. Our code and curves are independent of the authors. Table 1 reports Cockcroft–Gault estimates. They may differ from true absolute filtration. The sample comprises five older inpatients with an indwelling catheter. Glucose entered intravenously and the investigators provided substantial fluid. The authors sampled near the proximal catheter and described a 1 mL aliquot. Its volume cannot stand in for urine output.

Our input is each panel's **entire plasma trajectory**, interpolated between markers. This is a conditional reconstruction of another signal. A live model would have to predict plasma before using it. A measurement made later can affect the reconstructed input between samples. We do not know the individual's instantaneous filtration, tubular capacity, downstream mixing volume or urine flow. The paper's claim concerns the fit of progressively reabsorbing tubules in individual people. Our question concerns transfer of a much simpler rule to another person. The results answer different questions.

## Results

Each entry averages the errors within each person, then gives the five people equal weight. Rate errors use 12, 11, 12, 10 and 5 usable points respectively. We compared curve areas on a shorter common window by connecting the same points in order from +5 through +25 min. The area statistic is the mean absolute difference between two trapezoidal integrals. It cannot establish a measured specimen mass.

| Method | Rate MAE, mg/min | Area MAE, mg |
|---|---:|---:|
| Zero loss | 5.90 | 235.96 |
| App saturation, immediate | 5.94 | 238.66 |
| App saturation, 5 min shift | 6.19 | 228.14 |
| App saturation, two pools with 5 min mean | 5.61 | 219.08 |
| Fitted saturation, immediate | 8.35 | 329.21 |
| Fitted saturation and shift | 8.26 | 328.92 |
| Fitted saturation and two pools | 8.44 | 337.80 |

The primary contrast was **+0.096 mg/min** for the fitted two pools minus fitted immediate passage. Of the four decreases, three were below 0.003 mg/min, well below graph resolution. The first panel improved by 1.85 mg/min and the fourth deteriorated by 2.34 mg/min. Against the fitted time shift, two pools increased error by 0.184 mg/min and improved only the first panel. The fixed two-pool result is descriptive. Comparing these seven alternatives on five people cannot establish a population winner.

### One influential panel

The two-pool fit chose a mean saturation of 17.5–17.75 mmol/L and 3.5 minutes of delay in four training folds. Leaving out the fourth person instead gave **11.75 mmol/L and 4 minutes**. That fit put about 808 mg under the fourth panel's curve between minutes 5 and 25. The digitized curve gave about 109 mg. Leaving out the first person gave about 80 mg against 699 mg. Both are badly wrong in opposite directions, despite similar estimated filtration (67.5 and 67.9 mL/min).

The pooled fit to all five chose 17.5 mmol/L and 3.5 minutes. This description of the training set supplies no independent estimate for the next person. Neither the time parameter nor the two abstract pools identify a particular anatomical site.

## Reading the graphs

- We used 64 plasma markers in Figure 2 at or after minute zero. The last panel ends at minute 25. The marker positions include times like 21 minutes. We calibrated horizontal position using the labeled ticks and rounded to the nearest minute. The largest deviation before rounding was below 0.31 minutes. We fit vertical scales per panel, anchoring each urinary scale at its own zero.
- Figures 3 and 4 plot the same observations twice with different fitted lines. We read only circles in the **left** columns. Among points from +5 onward, 48 were readable in both. Their mean absolute difference was 0.144 mg/min and maximum was 0.776. We truncated readings below zero before averaging. A marker close to zero may be smaller than graph resolution. The paper reports measurable losses at low plasma concentrations.
- Only Figure 4 gave a full readable rim for minute 35 in panel 2 and minute 20 in panel 5. These readings have lower confidence. We found no clear circles at minute 55 in panel 2, or 45 and 55 in panel 4. We left these times out and did not manufacture a complete five-minute grid. The [reader](renal_time_source.py) checks all twelve rim positions for every selected marker against publisher TIFFs. This guards against misplaced points. An overlapping line can still obscure a marker. The publication's prose describes a regular schedule and observations to 60 minutes. Only plotted support enters this comparison.
- Keeping only markers readable twice increased the primary difference to +0.363 mg/min. Reading Figures 3 and 4 separately gave +0.363 and +0.096. A rapid jump to the first post-input plasma level gave +0.190. Halving the time step gave +0.096. Across 256 refits with vertical perturbations of ±2 pixels the difference ranged from +0.008 to +0.698. This stress test leaves timing, axes and filtration unchanged. It measures sensitivity to pixel placement alone.

## Model and reproduction

The [spill calculation](RENAL_GLUCOSE.md) applies an assumed uniform distribution of saturation concentrations and trace fraction 0.0003. We multiply by each reported filtration rate in L/min and 180.156 mg/mmol. We used these values even where the demo's profile controls would preclude them. A fixed delay returns a previous inlet value. For two pools, a mass entering the first at time zero has fraction `(1 + t/τ) exp(−t/τ)` still in transit at time `t`, where `τ` is half the mean delay. We evaluated the step response on a quarter-minute grid and tested it against independent sequential mass updates. The largest rate discrepancy in the audit was below 10⁻⁹ mg/min and the largest mass discrepancy below 10⁻⁸ mg. [The protocol](RENAL_TIME_PROTOCOL.md) gives the grids and sensitivity checks.

From the repository root in a Python environment with NumPy, Pillow and pytest (calculated with NumPy 2.5.5 and Pillow 12.3.0), use the following commands. Only the optional TIFF check needs Pillow and network access.

```sh
mkdir -p /tmp/hwm-renal-figures
article=10.1371/journal.pone.0086963
for i in 2 3 4
do
  name="pone.0086963.g00$i"
  curl -fLsS "https://journals.plos.org/plosone/article/figure/image?download&size=original&id=${article}.g00$i" -o "/tmp/hwm-renal-figures/$name.tif"
done
python tools/evidence/renal_time_source.py /tmp/hwm-renal-figures
python tools/evidence/renal_time_study.py --check
python -m pytest -q tests/test_renal_time.py
```

Do not use this reconstruction to estimate a person's urine glucose after eating. The [oral collection comparison](COLLECTION.md) and [state equations](RENAL_GLUCOSE.md) describe what additional measurements would be required.

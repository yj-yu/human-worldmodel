# Independent group means for the oral appearance test

The [prediction lock and analysis plan](APPEARANCE_PLAN.md) were pushed at [8191060e](https://github.com/yj-yu/human-worldmodel/tree/8191060e3f1dd61b7a7bd653a5076505fa2fce2f) before reading the plots. This [transcription](appearance_points.json) (SHA-256 `e506b8748e55d8d3c041f4da4f1ed99096f7686db8840678657f45aa7955b33a`) was frozen before scoring. These are 72 plotted means or time-zero conventions across eight traces. They describe four conditions in two studies. A decimal in the file records the conversion, not clinical precision. No individual data or figure images are distributed.

## Correction to the source panel

In [Nichol et al., Nutrients 12, 29](https://doi.org/10.3390/nu12010029), main Figure 3 collapses the three exposures. The water controls required by the plan are the **open circles in the top panels of Appendix Figure A5**, with the matching open circles in the top panels of Figure 2. This replaces the Figure 3 reference in the plan. The same two groups (10 normal weight, 11 with obesity), conditions, time window, outcome definitions, competitors and scoring rule are retained. The n = 9 note concerns sham exposure only. No total appearance, endogenous production, sweetener or sham series were substituted. Water was given ten minutes before the test. The methods describe a 75 g load mixed with 1.5 g labelled glucose.

In [Eelderink et al., Am J Clin Nutr 109, 1555](https://doi.org/10.1093/ajcn/nqz017), the high-dairy visit uses filled circles and the low-dairy visit open triangles. Figure 3A (n = 45) is plasma glucose and Figure 4B (n = 43) is exogenous appearance. Each participant served as their own control. The two samples need not have identical composition across endpoints. Use the published leftmost concentration as the baseline plotted at zero. The blood draws establishing the basal state were before dosing. The two-hour window includes every 15-minute sample through 90, then 120. Supplemental Figure 1 is a flow chart and Supplemental Table 1 describes food intake. No matching numerical time series were found in the supplied tables.

The small data table adapts these published means under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes include digitisation, time subsetting, conversion of axes to numerical units, uncertainty annotation and an oral source set to zero at time zero. All positive post-dose rates are retained. There are no missing or interpolated endpoints.

## Coordinates

The [extractor](appearance_extract.py) checks both PDFs. Coordinates start at the upper left, increasing right and down. Minutes come from each study's sampling schedule and x positions provide a cross-check. The vertical scale is an affine map between the two labelled ticks saved under `y_axis`. All indices in the vector panels count only direct path children, starting at zero. The column `y_top` is the smallest plausible **centre** y and `y_bottom` the largest, never the tips of standard errors. The nominal value is the midpoint on that scale.

- In Nichol p. 7, use the axes' bottom and top (3 to 11 mmol/L). Keep the first unfilled marker outlines in each panel after the eight pre-dose samples. Later filled series are drawn over these. The vector paths preserve the original positions.
- In Nichol p. 16, use unscaled pixels of embedded JPEG object 397 (1592 × 1034). The top and bottom ticks span 4000 to 0 µmol/min. Inspect exposed arcs of the hollow markers, the adjacent line segments and the horizontal sample spacing. The manual table in `A5` records ranges even when only a few pixels are in doubt. Filled dots cover the left 120-minute and right 100-minute markers. The **right 10-minute** trace overlaps both other series so the interval covers both plausible centres and their edges, y = 285 to 332 px. The midpoint is a convention. Use the wider of these limits and the planned perturbations. Keep the possibility that the primary result is inconclusive.
- In Eelderink p. 11, use the endpoint ticks (4 to 11 mmol/L and 0 to 7 mg/kg/min), and the centre of the bounding box of each plotted symbol. The fill path is followed by its outline. Use each symbol once. Ignore the error bars. The slight displacement of the zero rate above the axis is smaller than the plotting precision. The planned zero applies.

## Reproduce from the open versions

With Poppler 25.03.0 and Python from the repository root, keep the PDFs outside the checkout. The command compares every coordinate and the complete derived table. It also checks the embedded JPEG but cannot independently repeat the manual reading. Review the listed pixels on the extracted original. Another converter version can reorder paths even with the correct PDFs.

```sh
work=$(mktemp -d)
curl -fsSL 'https://europepmc.org/articles/PMC7019725?pdf=render' -o "$work/10.pdf"
curl -fsSL 'https://europepmc.org/articles/PMC6537937?pdf=render' -o "$work/26.pdf"
python tools/evidence/appearance_extract.py "$work" --check
pdfimages -j -f 16 -l 16 "$work/10.pdf" "$work/a5"
```

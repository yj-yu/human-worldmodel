# Does a simple shift explain the local liver position result?

[Primary test](LIVER_POSITION.md) · [Follow-up plan frozen before these comparisons](https://github.com/yj-yu/human-worldmodel/blob/a4b9bd37706e79d783b51dcbed59bbfb820dd7a2/tools/evidence/LIVER_CONTEXT_PLAN.md) · [Results](liver_context_results.json) · [Analysis](liver_context.py)

**A shift accounted for part of the improvement. Where the reference cells came from mattered more than the choice between the two corrections.** This follow-up uses the same [Weiss et al. dataset](https://doi.org/10.1038/s42255-026-01459-2) as the primary analysis. We knew the primary results when designing it.

## Output shift

For each cell we used the shared model’s raw score, subtracted the mean raw score of the other cells from that same person, then added the person-weighted training mean. After this shift, predictions were clipped to [0, 1]. In comparison, the local fit subtracts an individual reference separately for each input protein, then learns its own weights.

| Tissue and scoring set | People | Shapes | Shared MAE | Shift MAE | Local MAE |
| --- | ---: | ---: | ---: | ---: | ---: |
| Control, one person excluded per fold | 14 | 509 | 0.13179 | 0.12385 | 0.11329 |
| Disrupted, all controls for training | 4 | 140 | 0.19292 | 0.15982 | 0.14600 |
| Control sensitivity excluding alternate spelling | 13 | 468 | 0.13046 | 0.12441 | 0.11503 |

In controls, the output shift lowered error for 10/14 people and reduced mean error by 0.00793. Against this shifted score, the local fit lowered error for 11/14. The local minus shifted error had mean −0.01057 and median −0.01233. A percentile range of −0.01595 to −0.00532 covers 95% of 10,000 paired resamples of the fixed participant errors. This range conditions on the original folds and retains their dependence. The three methods still missed the ends of the trajectory. Mean errors near the central vein were 0.218, 0.214 and 0.183, respectively. Near the portal vein they were 0.252, 0.253 and 0.233.

A reduced-panel sensitivity check used each cell’s eight-marker median for normalization. In controls the shared and local MAEs were 0.12830 and 0.11210. In the four disrupted tissues they were 0.18916 and 0.14642. All measurements come from the broader assay. A different laboratory panel could behave differently.

## Reference size and position

The fitted models were held fixed. We varied only the unlabelled reference cells available at prediction time. Random rows average over 256 samples per query. The same samples were used for the two methods. Smaller counts use prefixes of larger samples. Every reference excludes its query. The same two-measurement rule applies to the local estimate for each protein.

| Other cells per query | Local MAE | Output shift MAE | Local signed error | Shift signed error |
| --- | ---: | ---: | ---: | ---: |
| 2 random | 0.14354 | 0.14528 | +0.00004 | +0.00002 |
| 4 random | 0.12995 | 0.13456 | −0.00004 | −0.00006 |
| 8 random | 0.12107 | 0.12848 | ≈0 | +0.00004 |
| 16 random | 0.11613 | 0.12546 | +0.00006 | +0.00003 |
| Up to 32 random | 0.11355 | 0.12403 | +0.00003 | +0.00003 |
| 8 closest to the central vein along S | 0.18060 | 0.17581 | +0.14078 | +0.13012 |
| 8 closest to a portal vein along S | 0.19492 | 0.17111 | −0.16249 | −0.11228 |

Positive errors point toward the portal end. The 32-cell budget used 21 to 32 cells, mean 30.79 across people. At two cells, both adjustments did worse than the original shared estimate. Four cells nearly matched it for the local model. Eight random cells gave lower MAE for the local model than for the original shared model. Selecting eight references exclusively from one end gave substantially higher errors than the shared model for both methods. At the portal end the local error even exceeded the fixed 0.5 reference’s 0.18521.

We used measured S to construct the two intentionally biased sampling scenarios, keeping S out of the predictor input. This checks dependence on spatial sampling. It does not estimate the prevalence of bias or define a clinical sample size. A new experiment would need an independently processed series of livers, prespecified spatial sampling and confirmation of the distance coordinate from imaging.

## Reproduction

Follow the [same data and attribution notes](LIVER_SOURCES.md) as the primary analysis, then run the following from the repository root.

~~~sh
python tools/evidence/liver_context.py /path/to/data/human --check
python tools/evidence/liver_paper.py --check
python -m pytest -q tests/test_liver_position.py tests/test_liver_paper.py
~~~

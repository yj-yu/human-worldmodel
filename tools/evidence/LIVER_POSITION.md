# Recovering a liver cell’s position without its image coordinates

[Analysis plan fixed before fitting](https://github.com/yj-yu/human-worldmodel/blob/f48249d03f38ff47a3039e9f810f17cd6e559458/tools/evidence/LIVER_POSITION_PLAN.md) · [Aggregate results](liver_position_results.json) · [Effect of reference selection](LIVER_CONTEXT.md) · [Reproduction code](liver_position.py) · [Checks](../../tests/test_liver_position.py)

**On the control tissue, using other cells from the same person lowered error for 12 of 14 people.** In this dataset, proximity to a portal vein also mattered. Both models pulled estimates at the ends of the sampled region toward the middle.

## Target and context

[Weiss et al.](https://doi.org/10.1038/s42255-026-01459-2) showed protein gradients along vessels in human liver sections. We ask how well those signals locate cells in someone left out of model fitting. S is an image distance ratio on a trajectory from the central vein (0) to a portal vein (1). It is dimensionless. A 0.1 error cannot be converted into a fixed number of micrometres.

**Axis check.** The printed inline equation (Methods, [PMC13031132](https://pmc.ncbi.nlm.nih.gov/articles/PMC13031132/)) puts portal distance in the numerator. The endpoint definitions in the same paragraph and the figure legend give the opposite orientation. The authors’ [cell-selection code, lines 238–286](https://github.com/BorgwardtLab/Human_scDVP_CellSelection/blob/454c0bc2a9954d9c382147863c16cf6850b9b435/vein_selection/detect_veins.py#L238-L286) computes the distance to the **central** mask divided by the sum of both distances. Their [analysis, lines 101–134](https://github.com/BorgwardtLab/Human_scDVP_Analysis/blob/dc411ed87b53b54d0556d03a70eb4b5bd99a6cec/analysis/LMM_analysis.py#L101-L134) reads the scores directly. Our analyses use the supplied scores unchanged. Only the 3D teaching geometry approximates the masks with vessel axes.

We used the release's 649 filtered hepatocyte shapes with matching scores out of 792 candidate locations. They include 509 from 14 controls and 140 from four tissue samples with disrupted architecture. Column keys link measurements to spatial scores. The two forms of the upstream individual prefix differ by an underscore before the group number for 41 columns. We accept both and require 18 distinct groups. Two protein names were repeated twice each. Dropping both occurrences leaves 5,171 unambiguous channels. There are no substitutions in the predefined panel.

| Marker | Measured control shapes of 509 |
| --- | ---: |
| GLUL | 246 |
| CYP2E1 | 471 |
| CYP1A2 | 450 |
| CYP3A4 | 470 |
| CPS1 | 509 |
| ASS1 | 508 |
| ASL | 507 |
| HAL | 388 |

For each measured intensity we subtract the cell median on the log₂ scale across all available unambiguous proteins. The shared model takes this value as input. The local model subtracts an additional reference, the mean from other measured cells of the same person for the same protein. It needs at least two such cells. No other location labels from the held person are used. Both normalize and impute from training observations only. The local method requires a collection of unlabelled measurements at inference. The eight input channels still use whole-assay normalization.

A weighted ridge model fits each position with equal total weight per person. We excluded all cells from one control at a time, including from feature scaling. We applied the final control model to the second tissue group without refitting. Upstream assay processing is shared across people. The positions selected by the original imaging procedure represent one trajectory per person.

## Scores

Errors are in units of S. Each person contributes equally. The rank correlation is the mean of within-person Spearman coefficients. The last two columns summarize transfer within this study. Constant predictions have undefined rank correlation.

| Input | Control MAE | Control RMSE | Control rank | Disrupted MAE | Disrupted rank |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0.5 | 0.185 | 0.221 | — | 0.167 | — |
| Training mean | 0.185 | 0.222 | — | 0.167 | — |
| Detection alone, 8 indicators | 0.149 | 0.183 | 0.604 | 0.207 | 0.401 |
| GLUL and CPS1 | 0.169 | 0.203 | 0.312 | 0.155 | 0.437 |
| Same pair, local | 0.168 | 0.202 | 0.336 | 0.144 | 0.430 |
| **Eight, shared** | **0.132** | **0.166** | **0.697** | **0.193** | **0.359** |
| **Eight, local** | **0.113** | **0.149** | **0.756** | **0.146** | **0.429** |
| Broad panel, shared | 0.141 | 0.174 | 0.771 | 0.153 | 0.581 |
| Broad panel, local | 0.132 | 0.166 | 0.795 | 0.137 | 0.634 |
| Eight, local, permuted training positions | 0.185 | 0.221 | 0.001 | — | — |

For eight proteins, local minus shared MAE was **−0.01850**, with median difference −0.01665 and a 95% paired percentile range of −0.02828 to −0.00870 from 10,000 resamples of the 14 fixed held-person scores. Overlapping training folds and common assay processing limit the interpretation. An independent dataset is needed for generalization claims.

The broad panel retained 1,686–1,799 proteins in the held-person runs and 1,733 in the full fit. It ordered control cells more successfully than the smaller local model but had larger absolute errors. The training penalty changes with panel width as planned. These results cannot determine an optimal panel size. Detection indicators alone already tracked location. Missingness carries information in this assay. Real feature abundance and assay-specific detection can both contribute to a good score.

## Where the predictor missed

| S range | Shapes | People | Observed | Shared prediction | Local prediction |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0–0.2 | 54 | 14 | 0.12 | 0.342 | 0.307 |
| 0.2–0.4 | 115 | 14 | 0.31 | 0.414 | 0.386 |
| 0.4–0.6 | 154 | 14 | 0.50 | 0.515 | 0.514 |
| 0.6–0.8 | 137 | 14 | 0.70 | 0.602 | 0.628 |
| 0.8–1 | 49 | 13 | 0.87 | 0.614 | 0.636 |

Binning uses measured S. The table gives equal-person averages of held-out predictions within each bin. Even the local model has a large error near both vessels. It should not be used to place an individual cell in a patient's tissue. The smaller second group shows a different ranking across panel sizes. It has four people, all from the same study, and does not support diagnostic use. Neither these scores nor spatial protein intensity estimate glycogen storage after eating.

## Reproduction and provenance

Start from the [authors' public repository at the pinned revision](https://github.com/BorgwardtLab/Human_scDVP_Analysis/tree/dc411ed87b53b54d0556d03a70eb4b5bd99a6cec). Download the two files in the plan to a folder outside this project. Only Python and NumPy are needed to fit the positions.

~~~sh
python tools/evidence/liver_position.py /path/to/data/human --check
python -m pytest tests/test_liver_position.py
~~~

The first command checks the file digests, recomputes the entire analysis and compares the rounded outputs with the frozen results. The tests include an independent augmented least-squares solution, non-overlap checks, rank ties, missingness and privacy thresholds. We retain shared coefficients, group-level statistics and spatial-bin summaries only. All code here was written for this analysis. [Attribution and upstream BSD terms](LIVER_SOURCES.md) cover the source material. Neither the authors nor their institutions endorse this model.

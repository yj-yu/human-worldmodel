# Learning to forecast the next ICU examination

The question is whether editing prediction rules from aggregate feedback helps after fitting ordinary predictors, and whether a case selected from a stronger forecast communicates its uncertainty. This is a retrospective experiment about recorded tests. It has no clinical use, treatment recommendation or individual deployment component.

## Study boundary

The [study](plans/study.md) was committed at [7cd4ed01](https://github.com/yj-yu/human-worldmodel/tree/7cd4ed01/experiments/feedback_learning) before getting any archives. The [model plan](plans/models.md) and implementation of all learned predictors were committed at [18fab036](https://github.com/yj-yu/human-worldmodel/tree/18fab036/experiments/feedback_learning) before reading feedback measurements. Read the [five proposed edits](plans/edits.md), including the rejection, and the [scoring details](plans/evaluation.md). The [development report](report/development.json) contains only aggregate results.

A fits all point predictors and transformations. In B, disjoint halves provide feedback and calibration. The feedback loss directly informed edits and weights. Any performance claim must use C. The prescribed comparison is hybrid minus carry forward. Only if its two-sided 95% interval lies below zero can we test hybrid minus the learned mixture in the same manner. The matched mixture adds two extra forecasts without the edited rule. It is a check on extra flexibility.

## Attribution

We use [PhysioNet/Computing in Cardiology Challenge 2012 v1.0.0](https://physionet.org/content/challenge-2012/1.0.0/) by Ikaro Silva, George Moody, Roger Mark and Leo Anthony Celi, made available by PhysioNet under the [Open Data Commons Attribution License 1.0](https://opendatacommons.org/licenses/by/1-0/). This new task does not use original challenge outcomes. See the [challenge paper](https://www.cinc.org/archives/2012/pdf/0245.pdf) by Silva, Moody, Scott, Celi and Mark, Computing in Cardiology 39, 245 to 248 (2012), and [Pollard et al., PhysioNet as a Global Platform for Biomedical Research](https://doi.org/10.1038/s44360-026-00096-z), Nature Health 1, 792 to 795 (2026).

The MIT license here covers the new experiment software only. It does not cover medical data, pretrained weights, other software or the manuscript. The study never redistributes the individual records, fitted models or per-stay outputs.

# How much of a motor contrast map transfers across people?

## What is known before testing

We inspected [Pinho and colleagues' IBC release](https://neurovault.org/collections/2138/), the contrast definitions, image headers, full-sample masks, pooled voxel counts, ranges and peak locations. We have already seen left–right separation in the hand and foot peaks. This makes the following an exploratory internal test. This file fixes the comparison before computing any held-out predictions. It is not a preregistration or external validation.

Each input is a published, processed **Z map** from one person. Each contrast compares a movement condition against the average of all five conditions for that person. A map therefore already uses other conditions. The question is whether a simple spatial summary of other participants' maps identifies the label of a held-out contrast. This cannot establish prediction of movement from rest, spontaneous intention, timing, glucose uptake or a single trial.

## Samples and coordinate system

Use the first release, with all 12 participants and all five `-avg` contrasts per participant. Use only the released fixed effects maps across the two acquisition directions. Work on their 105 × 126 × 91 grid at 1.5 mm. Reverse storage X once so that increasing X points right in millimetres. Use the supplied sform. Do not rescale or align peaks to a different structural template. Treat exact zero as unavailable, consistent with the background in this release. Check that each person's nonzero support is identical across conditions. Stop if that check or the expected image dimensions, affines, identities, hashes or finite values fail.

## Fixed evaluation

Hold out one participant at a time, with all five of their maps. Rebuild the support and every summary from the eleven remaining people for each of the twelve folds. Use only voxels with nonzero values in **all training maps**. Use the voxelwise median of the eleven Z values for each condition as its template. Embed a missing query value as zero with no imputation from other queries. Record coverage of training selections on the held-out data.

For each query, apply these scores independently to each of the five templates.

1. **Peak** uses the query Z value at the largest training median. Break spatial ties by the first flat index in increasing X then Y then Z order.
2. **Region** uses the mean query Z across positions where the training median reaches 2.00. The threshold is descriptive. Retain every component. An empty region contributes zero.
3. **Full** uses Pearson correlation between the query and the training median vector across the full training support. A constant vector scores zero.

The largest score selects the predicted label. Report ties, counting ties at the top as misses. Do not require a one-to-one assignment across a person's five maps. Repeat the same scoring after reflecting each test map about X = 0 mm. This tests dependence on side and cannot establish a random-guess baseline. Use the unreflected inputs for all main estimates.

The primary comparison is region versus peak. Also report full versus region, five-way confusion counts, totals per label, participant counts better / tied / worse for each comparison, and selected voxel counts. Report sizes of selections across eleven-person fits separately from the twelve-person display. Chance for an independent uniform label is 1/5 by construction. The five queries share a participant and condition average, and the training folds overlap. Do not attach independent-trial confidence intervals, population claims, or a claim of novelty.

## Release

Publish a script, source identifiers and hashes, **aggregate** results and a compact display based on all twelve participants. No individual maps, per-participant scores or participant metadata belong in the demo. Keep the full-sample map out of the test code path. A later change to these choices or a second comparison after seeing the scores must be documented separately.

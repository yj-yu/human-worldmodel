# Reading-resolution test of day-one conditioning in FDA summaries

[Earlier work with these figures](EXPOSURE_FORMULATIONS.md) stopped
at 24 h. Here we have seen the same plots and primary registries,
including the *location* of the later symbols. The marker coordinates
after 24 h have yet to be digitized for this comparison. There are
no new participants, blinded readers or prospective evaluation.
The trial groups differ from the [nine publications](EXPOSURE_MONITOR.md).
No learning on the later symbols. These are approximate group curves.

1. Evaluate the same adult fed reference curves in [NDA 208658](https://www.accessdata.fda.gov/drugsatfda_docs/nda/2016/208658Orig1s000ClinPharmR.pdf),
   1276.15 and 1276.28, filled black symbols only. Include three
   additional fed reports separately. Use red squares in 1275.3
   (linagliptin) and filled fixed-combination symbols in 1361.3 and
   1361.11 (geometric means). The open symbols become indistinguishable
   late. Do not reconstruct them. Preserve the original early readings,
   clock registrations and scale in [the extraction](exposure_formulation_inputs.py).
2. Primary times are **34 and 48 hours** in all five trials, as
   specified by the registries. The two metformin XR reference
   experiments are primary, the other three are transfer checks.
   Also score the combined five with equal weight per trial. Keep
   visible 72 h readings separately as a low-resolution sensitivity.
   The 10 mg plots end at 48 h. Report zero as plotted, excluding
   nonpositive values from log metrics only. Verify the registry
   clocks and the original PDF digests, sizes and symbol locations.
3. Freeze all monitor methods with reference filtration and the fed
   prior. Report the wide posterior with 12 h and 24 h added vs the
   narrow 1, 2, 6 h forecast and that forecast rescaled to 24 h.
   For both primary trials combined, require a smaller MAE and
   multiplicative error than **both** benchmarks and an absolute
   error improvement over the early forecast in each trial. Also show
   addition of 24 h only, addition of 12 h only, simpler models, zero
   handling, bias and numerical refinement. No adjustment for formula,
   meal mismatch, dose, terminal values or the absence of 72 h data.
4. Check reading sensitivity at the original raster scale. Vary the
   five input marker heights and two outcome heights independently
   by −1, 0, +1 pixels. Report the range of method differences and
   the number of scenarios preserving the direction, plus a two-pixel
   stress test. Keep reference axes fixed and examine the effect of
   moving the zero line separately. Bounds on graph readings cannot
   replace sampling uncertainty or a more precise assay. No inference
   of clinical benefit, harm, equivalence or dose.

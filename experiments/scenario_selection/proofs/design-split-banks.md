# Two independent banks per patient

Exploratory extension of design-order-control.md. We saw the original
centering controls, the order and syntax sensitivity for quantized E5
and the original controls with different candidate sources. We have
not seen the following cross-seed agreement measurements.

A shared bank can couple two outputs even if no recipient information
distinguishes them. For each patient, we already have two independently
generated banks with age and sex observed. Pair English and Korean outputs
using the same bank or different banks. Then randomly reassign recipients
across the two different banks. Symmetrize each estimate over the two
directions. Keep independent draws within ties, include fixed points,
and rerun all averaging steps within each paired hospital bootstrap.

Use original complete forward statements with and without centering. Also
use eight complete orders and eight status-first orders, pairing by order
or averaging similarities before selection in each language. Keep both
E5 exports and MiniLM. Report both components of the difference between
same-bank agreement and shuffled cross-bank agreement, including signs.
Include the two single-language cross-bank agreements to bound the
between-recipient term in expectation. Compare uniform draws as a control.
Check the decomposition and the fixed-bank conditional covariance identity
on small exact distributions. No outcome or free clinical text enters
these tests. Dependence on the same generated candidates can be useful
for consistency, but cannot by itself demonstrate clinical relevance.

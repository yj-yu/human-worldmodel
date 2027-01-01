"""In-memory screens for the masked eGFR experiment. Never persist participants."""

from __future__ import annotations

import numpy as np
import pandas as pd

from . import cohort_sources as source
from . import cohort_survey as survey


def period(folder, cycles, *, harmonize=True, keep_fasting=False):
    if cycles not in (source.TRAIN, source.EARLIER, ("L",)):
        raise ValueError("Unsupported renal period")
    study, units = zip(
        *(
            survey.cycle_block(
                folder,
                k,
                design=True,
                harmonize=harmonize,
                mask_egfr=True,
                keep_fasting=keep_fasting,
            )
            for k in cycles
        ),
        strict=True,
    )
    frame = pd.concat(study, ignore_index=True)
    take = np.isfinite(frame.bun) & (frame.bun > 0)
    return (
        frame.loc[take].copy(),
        pd.concat(units, ignore_index=True),
        int((~take).sum()),
    )

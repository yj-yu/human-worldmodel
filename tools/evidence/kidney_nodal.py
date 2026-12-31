"""Independent sparse check of the unabridged network, in original node order."""

from pathlib import Path

import numpy as np

from .kidney_flow import load_table


def nodal(folder: Path):
    """Solve conservation equations in Pa relative to outlet, without tree sweeps.

    Unknowns are branch junctions after removing the prescribed inlet. The
    glomerular resistor is a separate conductance to ground at each leaf.
    Requires SciPy for this independent check only.
    """
    from scipy.sparse import coo_matrix
    from scipy.sparse.linalg import spsolve

    a = load_table(folder, "Elements.txt")
    n = len(a)
    start, stop = a[:, :2].astype(np.int32).T - 1
    microns = a[:, 2]
    d = microns + microns
    eta45 = 6 / np.exp(0.085 * d) + 3.2 - 2.44 / np.exp(0.06 * np.power(d, 0.645))
    wall = np.square(1 / (1 - 1.1 / d))
    mu = 1e-3 * wall * (1 + wall * (eta45 - 1))
    conductance = np.pi * (microns / 1e6) ** 4 / (mu * 8 * (a[:, 3] / 1e6))
    incident = np.bincount(start, conductance, n + 1) + np.bincount(
        stop, conductance, n + 1
    )
    tips = np.bincount(start, minlength=n + 1) == 0
    glomerular = 1 / 4e13
    incident[tips] += glomerular
    internal = start != 0
    dst = stop[internal] - 1
    src = start[internal] - 1
    off = -conductance[internal]
    diagonal = np.arange(n, dtype=np.int32)
    matrix = coo_matrix(
        (
            np.r_[incident[1:], off, off],
            (np.r_[diagonal, src, dst], np.r_[diagonal, dst, src]),
        ),
        shape=(n, n),
    ).tocsc()
    upstream = (115 - 50) * 133.322
    rhs = np.zeros(n)
    rhs[stop[~internal] - 1] = upstream * conductance[~internal]
    pressure = np.r_[upstream, spsolve(matrix, rhs, use_umfpack=False)]
    q_in = (upstream - pressure[stop[~internal]]) @ conductance[~internal] * 6e7
    q_end = pressure[tips] * glomerular * 6e7
    q_end.sort()
    excess = 27.5e-6 * (2500 * q_end + 0.25)
    return {
        "inflow": float(q_in),
        "endSum": float(q_end.sum()),
        "pressureByVessel": pressure[stop] / 133.322 + 50,
        "sortedFlow": q_end,
        "bloodCount": int((excess > q_end).sum()),
        "plasmaCount": int((excess > 0.55 * q_end).sum()),
    }

"""Time-integration check for CO₂ and breathed PM₂.₅ on the public apartment grid.

Run with Python, Node and the biomechanics extra. The JS side supplies
geometry, steady face fluxes and minute respiration. Reassemble a sparse
finite-volume generator in Python. Compare an augmented exponential
against the browser snapshots and independently time-refined Heun runs.
No station data or saved player files are fetched.
"""

import json
import subprocess
from pathlib import Path

import numpy as np
from scipy import sparse
from scipy.sparse.linalg import expm_multiply


def generator(mesh, row, *, gas=False):
    """dC/dt = B C + b, t in minutes. Face flow is positive from i to j."""
    i, j = map(np.asarray, (mesh["from"], mesh["to"]))
    volume = np.array(mesh["volume"])
    n = len(volume)
    flow = np.array(row["F"])
    mixing = row["d"] * np.asarray(mesh["g"])
    a, b = mixing + flow.clip(min=0), mixing - flow.clip(max=0)
    flux = sparse.coo_matrix(
        (np.r_[a, b, -a, -b], (np.r_[j, i, i, j], np.r_[i, j, i, j])),
        shape=(n, n),
    ).tocsr()
    # Each internal flux cancels in the volume integral before sinks.
    np.testing.assert_allclose(np.asarray(flux.sum(axis=0)), 0, atol=1e-12)
    inlet, outlet = map(np.asarray, (row["inlet"], row["outlet"]))
    leak = volume * mesh["background"] / 3600
    loss = leak + outlet
    if gas:
        gain = (leak + inlet) * mesh["outside"]
    else:
        loss += mesh["surface"] * volume / 3600
        gain = (mesh["penetration"] * leak + inlet) * row["rows"][0][2]
    rates = sparse.diags(60 / volume)
    return rates @ (flux - sparse.diags(loss)), rates @ gain


def ramp_end(matrix, initial, intercept, slope):
    """Reset local time to zero. Advance [C, t, 1] by exactly one minute."""
    n = len(initial)
    op = sparse.bmat(
        [
            [matrix, sparse.csr_matrix(np.column_stack((slope, intercept)))],
            [sparse.csr_matrix((2, n)), sparse.csr_matrix([[0.0, 1.0], [0.0, 0.0]])],
        ],
        format="csr",
    )
    return expm_multiply(op, np.r_[initial, 0.0, 1.0])[:n]


def compare_gas(mesh, row):
    """Allow the emitting cell and both ends of its rate ramp to move."""
    matrix, supply = generator(mesh, row, gas=True)
    c = np.full(matrix.shape[0], mesh["ppm"], dtype=float)
    error = 0.0
    for (_, _, _, cell), (a, b), gas in zip(
        row["rows"], row["sources"], row["gas"], strict=True
    ):
        intercept = supply.copy()
        slope = np.zeros_like(c)
        # L/min times 1000 gives ppm m³ per minute.
        v = mesh["volume"][cell]
        intercept[cell] += 1000 * a / v
        slope[cell] = 1000 * (b - a) / v
        c = ramp_end(matrix, c, intercept, slope)
        error = max(error, np.max(np.abs(c - gas)))
    return error


def integrate(matrix, forcing, initial, minutes):
    """Return minute-end C and its two within-minute triangular moments."""
    n = len(initial)
    # State [C, 1, I, J] with I'=C and J'=I. Over a unit interval,
    # ΔJ-I(left) equals the integral of (1-u) C(left+u).
    identity = sparse.eye(n, format="csr")
    augmented = sparse.bmat(
        [
            [matrix, sparse.csr_matrix(forcing[:, None]), None, None],
            [None, sparse.csr_matrix((1, 1)), None, None],
            [identity, None, None, None],
            [None, None, identity, sparse.csr_matrix((n, n))],
        ],
        format="csr",
    )
    samples = expm_multiply(
        augmented,
        np.r_[initial, 1.0, np.zeros(2 * n)],
        start=0,
        stop=minutes,
        num=minutes + 1,
        traceA=matrix.diagonal().sum(),
    )
    c = samples[:, :n]
    integral = samples[:, n + 1 : 2 * n + 1]
    second = samples[:, 2 * n + 1 :]
    left = np.diff(second, axis=0) - integral[:-1]
    right = np.diff(integral, axis=0) - left
    return c, left, right


def manufactured():
    """Linear ramp and exponential decay, both with known moments."""
    # Integral of dC/dt = 2 + 8t over one minute.
    ramp = ramp_end(
        sparse.csr_matrix((1, 1)), np.array([4.0]), np.array([2.0]), np.array([8.0])
    )
    np.testing.assert_allclose(ramp, [10.0], atol=1e-12, rtol=0)
    k = 0.7
    c, left, right = integrate(
        sparse.diags([0.0, -k]), np.array([2.0, 0.0]), np.array([4.0, 3.0]), 5
    )
    t = np.arange(5)
    base = 4 + 2 * t
    decay = 3 * np.exp(-k * t)
    np.testing.assert_allclose(
        c[:-1], np.column_stack((base, decay)), atol=1e-12, rtol=1e-12
    )
    mean = -np.expm1(-k) / k
    moment = (mean - np.exp(-k)) / k
    np.testing.assert_allclose(left[:, 0], base / 2 + 1 / 3, rtol=1e-12)
    np.testing.assert_allclose(right[:, 0], base / 2 + 2 / 3, rtol=1e-12)
    np.testing.assert_allclose(left[:, 1], decay * (mean - moment), rtol=1e-12)
    np.testing.assert_allclose(right[:, 1], decay * moment, rtol=1e-12)


def refine(matrix, forcing, initial, rows, steps, *, euler=False):
    """Independent stage solve and three-point quadrature on each time step."""
    c = initial.copy()
    mass = np.zeros_like(c)
    path = []
    for v0, v1, _, pos in rows:
        before = mass[pos]
        for j in range(steps):
            a = v0 + j * (v1 - v0) / steps
            b = v0 + (j + 1) * (v1 - v0) / steps
            predictor = c + (matrix @ c + forcing) / steps
            if euler:
                after = predictor
                midpoint = (c + after) / 2
            else:
                after = (c + predictor + (matrix @ predictor + forcing) / steps) / 2
                # Quadratic through both endpoints with left slope from
                # the predictor. Simpson's rule integrates the resulting
                # cubic (concentration × ventilation) exactly.
                midpoint = (2 * c + predictor + after) / 4
            mass += (a * c + 2 * (a + b) * midpoint + b * after) / (6000 * steps)
            c = after
        path.append(mass[pos] - before)
    return np.cumsum(path)


def compare(mesh, row):
    matrix, forcing = generator(mesh, row)
    rows = row["rows"]
    initial = np.full(matrix.shape[0], mesh["initial"])
    c, left, right = integrate(matrix, forcing, initial, len(rows))
    q0, q1, _, pos = np.array(rows).T
    dm = (q0[:, None] * left + q1[:, None] * right) / 1000
    assert left.min() > 0 and right.min() > 0
    increments = dm[np.arange(len(rows)), pos.astype(int)]
    fixed = dm.cumsum(axis=0)
    path = increments.cumsum()
    pm, mass, route, step = (np.asarray(v) for v in zip(*row["trace"][1:], strict=True))
    # Reuse the avatar geometry, but apply its stencil independently to
    # each exact minute increment before accumulation.
    probes = row["probes"]
    face = np.array([[p["cell"], p["blend"]] for p in probes])
    reference = []
    for inc, probe in zip(dm, probes, strict=True):
        weights = probe["weights"]
        np.testing.assert_allclose(sum(w for _, w in weights), 1, atol=1e-12, rtol=0)
        reference.append([inc[probe["anchor"]], sum(inc[i] * w for i, w in weights)])
    pose_error = np.max(np.abs(face - np.cumsum(reference, axis=0)), axis=0)
    n = row["steps"]
    # Recreate the time discretisation independently, then halve and
    # quarter the step while retaining the same geometric grid.
    paths = [refine(matrix, forcing, initial, rows, f * n) for f in (1, 2, 4)]
    baseline = refine(matrix, forcing, initial, rows, n, euler=True)
    np.testing.assert_allclose(paths[0], route, atol=1e-10, rtol=0)
    return {
        "diffusion": row["d"],
        "inlet": "upper" if row["reverse"] else "lower",
        "substeps": n,
        "route_ref_ug": path[-1],
        "route_js_ug": route[-1],
        "window_ref_ug": fixed[-1, mesh["station"]],
        "max_abs_co2_ppm": compare_gas(mesh, row),
        "max_abs_pm_ug_m3": np.max(np.abs(pm - c[1:])),
        "max_abs_fixed_ug": np.max(np.abs(mass - fixed)),
        "max_abs_step_ug": np.max(np.abs(step - increments)),
        "face_ug": face[-1].tolist(),
        "max_abs_face_ug": pose_error.tolist(),
        "max_abs_euler_ug": np.max(np.abs(baseline - path)),
        "max_abs_route_ug": [np.max(np.abs(q - path)) for q in paths],
    }


def audit():
    manufactured()
    command = ["node", str(Path(__file__).with_suffix(".cjs")), "--fields"]
    lines = subprocess.check_output(command, text=True, timeout=120).splitlines()
    assert len(lines) == 7
    mesh = json.loads(lines[0])
    return [compare(mesh, json.loads(line)) for line in lines[1:]]


if __name__ == "__main__":
    print(json.dumps(audit(), indent=2, allow_nan=False))

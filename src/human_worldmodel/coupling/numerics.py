"""Pure-Python numerical core: RK4 ODE integration, small-matrix linear algebra, and UQ quantiles.

Zero mandatory external dependencies (Python 3.12 stdlib only), with optional detection
helpers for NumPy/SciPy acceleration when installed.
"""

from __future__ import annotations

import importlib.util
import math
from typing import Callable, Sequence

# Standard normal two-sided quantiles for 50%, 90%, and 95% credible intervals
Z_50: float = 0.6744897501960817
Z_90: float = 1.6448536269514722
Z_95: float = 1.959963984540054

# Concise aliases
Z50: float = Z_50
Z90: float = Z_90
Z95: float = Z_95

Matrix = list[list[float]]


def has_numpy() -> bool:
    """Return True if optional NumPy acceleration is importable."""
    return importlib.util.find_spec("numpy") is not None


def has_scipy() -> bool:
    """Return True if optional SciPy acceleration is importable."""
    return importlib.util.find_spec("scipy") is not None


def _is_finite_real(value: float) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def ensure_finite(value: float, fallback: float = 0.0) -> float:
    """Return float(value) if it is a finite non-bool number, else finite float(fallback) or 0.0."""
    if _is_finite_real(value):
        return float(value)
    if _is_finite_real(fallback):
        return float(fallback)
    return 0.0


def clamp(value: float, lo: float, hi: float) -> float:
    """Clamp a value to [lo, hi], returning a finite fallback if value is non-finite."""
    if isinstance(lo, bool) or isinstance(hi, bool) or math.isnan(float(lo)) or math.isnan(float(hi)):
        raise ValueError(f"clamp bounds must be non-NaN numbers, got lo={lo!r}, hi={hi!r}")
    lo_f = float(lo)
    hi_f = float(hi)
    if lo_f > hi_f:
        raise ValueError(f"clamp lower bound ({lo}) must be <= upper bound ({hi})")
    if not _is_finite_real(value):
        lo_fin = math.isfinite(lo_f)
        hi_fin = math.isfinite(hi_f)
        if lo_fin and hi_fin:
            return 0.5 * lo_f + 0.5 * hi_f
        if lo_fin:
            return lo_f
        if hi_fin:
            return hi_f
        return 0.0
    val = float(value)
    if val < lo_f:
        return lo_f
    if val > hi_f:
        return hi_f
    return val


def normal_ci_bounds(
    mean: float,
    std: float,
    *,
    min_val: float | None = None,
    max_val: float | None = None,
) -> dict[str, tuple[float, float]]:
    """Compute symmetric 50%, 90%, and 95% normal credible intervals with optional clamping."""
    mu = ensure_finite(mean, 0.0)
    sigma = max(0.0, ensure_finite(std, 0.0))

    def _clip(x: float) -> float:
        if min_val is not None and x < min_val:
            x = float(min_val)
        if max_val is not None and x > max_val:
            x = float(max_val)
        return float(x)

    out: dict[str, tuple[float, float]] = {}
    for label, z in (("ci50", Z_50), ("ci90", Z_90), ("ci95", Z_95)):
        lo = _clip(mu - z * sigma)
        hi = _clip(mu + z * sigma)
        if lo > hi:
            lo, hi = hi, lo
        out[label] = (lo, hi)
    return out


# ---------------------------------------------------------------------------
# 4th-Order Runge-Kutta (RK4) ODE Integrator
# ---------------------------------------------------------------------------


def rk4_step(
    f: Callable[[float, list[float]], Sequence[float]],
    t: float,
    y: Sequence[float],
    dt: float,
) -> list[float]:
    """Perform a single classic 4th-order Runge-Kutta step for dy/dt = f(t, y)."""
    if not _is_finite_real(t):
        raise ValueError(f"rk4_step time t must be finite, got {t!r}")
    if not _is_finite_real(dt):
        raise ValueError(f"rk4_step step size dt must be finite, got {dt!r}")
    y0: list[float] = []
    for idx, v in enumerate(y):
        if not _is_finite_real(v):
            raise ValueError(f"rk4_step state entry y[{idx}] must be finite, got {v!r}")
        y0.append(float(v))
    tf = float(t)
    dtf = float(dt)
    n = len(y0)
    k1 = list(f(tf, y0))
    if len(k1) != n:
        raise ValueError(f"ODE RHS returned length {len(k1)}, expected {n}")

    y2 = [y0[i] + 0.5 * dtf * float(k1[i]) for i in range(n)]
    k2 = list(f(tf + 0.5 * dtf, y2))

    y3 = [y0[i] + 0.5 * dtf * float(k2[i]) for i in range(n)]
    k3 = list(f(tf + 0.5 * dtf, y3))

    y4 = [y0[i] + dtf * float(k3[i]) for i in range(n)]
    k4 = list(f(tf + dtf, y4))

    return [
        ensure_finite(
            y0[i] + (dtf / 6.0) * (float(k1[i]) + 2.0 * float(k2[i]) + 2.0 * float(k3[i]) + float(k4[i])),
            y0[i],
        )
        for i in range(n)
    ]


def rk4_integrate(
    f: Callable[[float, list[float]], Sequence[float]],
    t0: float,
    y0: Sequence[float],
    dt: float,
    n_steps: int,
    *,
    bounds: Sequence[tuple[float | None, float | None]] | None = None,
) -> tuple[list[float], list[list[float]]]:
    """Integrate dy/dt = f(t, y) for n_steps with fixed step size dt using RK4."""
    if isinstance(n_steps, bool) or not isinstance(n_steps, int) or n_steps < 0:
        raise ValueError(f"n_steps must be a non-negative int, got {n_steps!r}")
    if not _is_finite_real(t0):
        raise ValueError(f"rk4_integrate initial time t0 must be finite, got {t0!r}")
    if not _is_finite_real(dt):
        raise ValueError(f"rk4_integrate step size dt must be finite, got {dt!r}")
    cur: list[float] = []
    for idx, v in enumerate(y0):
        if not _is_finite_real(v):
            raise ValueError(f"rk4_integrate initial state y0[{idx}] must be finite, got {v!r}")
        cur.append(float(v))
    n = len(cur)
    if bounds is not None:
        if len(bounds) != n:
            raise ValueError(f"bounds length ({len(bounds)}) must match state dimension ({n})")
        for idx, (lo, hi) in enumerate(bounds):
            if lo is not None and not _is_finite_real(lo):
                raise ValueError(f"bounds[{idx}] lower bound must be finite or None, got {lo!r}")
            if hi is not None and not _is_finite_real(hi):
                raise ValueError(f"bounds[{idx}] upper bound must be finite or None, got {hi!r}")
            if lo is not None and hi is not None and float(lo) > float(hi):
                raise ValueError(f"bounds[{idx}] lower ({lo}) must be <= upper ({hi})")

    dtf = float(dt)
    t = float(t0)
    ts: list[float] = [t]
    ys: list[list[float]] = [list(cur)]

    for _ in range(n_steps):
        cur = rk4_step(f, t, cur, dtf)
        if bounds is not None:
            for i, (lo, hi) in enumerate(bounds):
                lo_eff = float(lo) if lo is not None else float("-inf")
                hi_eff = float(hi) if hi is not None else float("inf")
                cur[i] = clamp(cur[i], lo_eff, hi_eff)
        t += dtf
        ts.append(t)
        ys.append(list(cur))

    return ts, ys


# ---------------------------------------------------------------------------
# Small-Matrix Linear Algebra (exact pure-Python for n <= 25)
# ---------------------------------------------------------------------------


def _matrix_shape(a: Sequence[Sequence[float]], name: str = "matrix") -> tuple[int, int]:
    rows = len(a)
    if rows == 0:
        return 0, 0
    cols = len(a[0])
    for r in range(1, rows):
        if len(a[r]) != cols:
            raise ValueError(f"{name} is ragged at row {r}: expected {cols} cols, got {len(a[r])}")
    return rows, cols


def mat_eye(n: int) -> Matrix:
    """Return an n x n identity matrix."""
    if n < 0:
        raise ValueError(f"Matrix dimension n must be >= 0, got {n}")
    return [[1.0 if i == j else 0.0 for j in range(n)] for i in range(n)]


mat_identity = mat_eye


def mat_transpose(a: Sequence[Sequence[float]]) -> Matrix:
    """Return the transpose A^T of an m x n matrix."""
    rows, cols = _matrix_shape(a, "a")
    if rows == 0 or cols == 0:
        return []
    return [[float(a[r][c]) for r in range(rows)] for c in range(cols)]


def mat_add(a: Sequence[Sequence[float]], b: Sequence[Sequence[float]]) -> Matrix:
    """Element-wise matrix addition A + B."""
    ra, ca = _matrix_shape(a, "a")
    rb, cb = _matrix_shape(b, "b")
    if (ra, ca) != (rb, cb):
        raise ValueError(f"mat_add shape mismatch: ({ra}, {ca}) vs ({rb}, {cb})")
    return [[float(a[i][j]) + float(b[i][j]) for j in range(ca)] for i in range(ra)]


def mat_sub(a: Sequence[Sequence[float]], b: Sequence[Sequence[float]]) -> Matrix:
    """Element-wise matrix subtraction A - B."""
    ra, ca = _matrix_shape(a, "a")
    rb, cb = _matrix_shape(b, "b")
    if (ra, ca) != (rb, cb):
        raise ValueError(f"mat_sub shape mismatch: ({ra}, {ca}) vs ({rb}, {cb})")
    return [[float(a[i][j]) - float(b[i][j]) for j in range(ca)] for i in range(ra)]


def mat_mul(a: Sequence[Sequence[float]], b: Sequence[Sequence[float]]) -> Matrix:
    """Matrix multiplication A @ B."""
    ra, ca = _matrix_shape(a, "a")
    rb, cb = _matrix_shape(b, "b")
    if ca != rb:
        raise ValueError(f"mat_mul dimension mismatch: ({ra}, {ca}) @ ({rb}, {cb})")
    if ra == 0 or cb == 0:
        return []
    bt = [[float(b[k][j]) for k in range(rb)] for j in range(cb)]
    out: Matrix = []
    for i in range(ra):
        row_a = [float(x) for x in a[i]]
        out.append([sum(row_a[k] * bt[j][k] for k in range(ca)) for j in range(cb)])
    return out


def mat_vec_mul(a: Sequence[Sequence[float]], v: Sequence[float]) -> list[float]:
    """Matrix-vector product A @ v."""
    ra, ca = _matrix_shape(a, "a")
    if ca != len(v):
        raise ValueError(f"mat_vec_mul dimension mismatch: ({ra}, {ca}) @ ({len(v)},)")
    vf = [float(x) for x in v]
    return [sum(float(a[i][j]) * vf[j] for j in range(ca)) for i in range(ra)]


def mat_symmetrize(a: Sequence[Sequence[float]]) -> Matrix:
    """Return 0.5 * (A + A^T) for a square matrix A."""
    r, c = _matrix_shape(a, "a")
    if r != c:
        raise ValueError(f"mat_symmetrize requires a square matrix, got ({r}, {c})")
    return [[0.5 * float(a[i][j]) + 0.5 * float(a[j][i]) for j in range(r)] for i in range(r)]


def mat_trace(a: Sequence[Sequence[float]]) -> float:
    """Return the trace sum_i A[i][i] of a square matrix A."""
    r, c = _matrix_shape(a, "a")
    if r != c:
        raise ValueError(f"mat_trace requires a square matrix, got ({r}, {c})")
    return sum(float(a[i][i]) for i in range(r))


def cholesky(a: Sequence[Sequence[float]]) -> Matrix:
    """Strict lower-triangular Cholesky decomposition L such that L @ L^T = A.

    Raises ValueError if A is not square or not strictly positive definite.
    """
    n, c = _matrix_shape(a, "a")
    if n != c:
        raise ValueError(f"cholesky requires a square matrix, got ({n}, {c})")
    sym = mat_symmetrize(a)
    lower: Matrix = [[0.0] * n for _ in range(n)]
    for i in range(n):
        for j in range(i + 1):
            s = sum(lower[i][k] * lower[j][k] for k in range(j))
            if i == j:
                diag = sym[i][i] - s
                if not math.isfinite(diag) or diag <= 1e-15:
                    raise ValueError(f"Matrix is not positive definite (pivot {i} = {diag})")
                lower[i][j] = math.sqrt(diag)
            else:
                lower[i][j] = (sym[i][j] - s) / lower[j][j]
    return lower


def cholesky_decompose(
    a: Sequence[Sequence[float]],
    *,
    jitter: float = 1e-10,
    max_attempts: int = 6,
) -> Matrix:
    """Lower-triangular Cholesky L such that L @ L^T = A + eps * I with adaptive jitter."""
    n, c = _matrix_shape(a, "a")
    if n != c:
        raise ValueError(f"cholesky_decompose requires a square matrix, got ({n}, {c})")
    sym = mat_symmetrize(a)
    for attempt in range(max_attempts + 1):
        eps = 0.0 if attempt == 0 else jitter * (10.0 ** (attempt - 1))
        cand = [
            [sym[i][j] + (eps if i == j else 0.0) for j in range(n)]
            for i in range(n)
        ]
        try:
            return cholesky(cand)
        except ValueError:
            continue
    raise ValueError("Matrix is not positive definite even after diagonal regularization")


def is_psd(a: Sequence[Sequence[float]], tol: float = 1e-9) -> bool:
    """Return True if A is symmetric (within tol) and positive semi-definite."""
    n, c = _matrix_shape(a, "a")
    if n != c:
        return False
    if n == 0:
        return True
    for i in range(n):
        for j in range(n):
            v = a[i][j]
            if not isinstance(v, (int, float)) or isinstance(v, bool) or not math.isfinite(v):
                return False
            if abs(float(a[i][j]) - float(a[j][i])) > max(tol, 1e-12):
                return False
    sym = mat_symmetrize(a)
    shifted = [
        [sym[i][j] + (tol if i == j else 0.0) for j in range(n)]
        for i in range(n)
    ]
    try:
        cholesky(shifted)
        return True
    except ValueError:
        return False


def ensure_spd(a: Sequence[Sequence[float]], min_diag: float = 1e-9) -> Matrix:
    """Symmetrize A, floor diagonal entries to min_diag, and add minimal jitter until SPD."""
    n, c = _matrix_shape(a, "a")
    if n != c:
        raise ValueError(f"ensure_spd requires a square matrix, got ({n}, {c})")
    if n == 0:
        return []
    sym = mat_symmetrize(a)
    for i in range(n):
        if not math.isfinite(sym[i][i]) or sym[i][i] < min_diag:
            sym[i][i] = float(min_diag)
        for j in range(n):
            if not math.isfinite(sym[i][j]):
                sym[i][j] = 0.0
    sym = mat_symmetrize(sym)
    try:
        cholesky(sym)
        return sym
    except ValueError:
        pass

    jitter = max(min_diag, 1e-9)
    for _ in range(12):
        cand = [
            [sym[i][j] + (jitter if i == j else 0.0) for j in range(n)]
            for i in range(n)
        ]
        try:
            cholesky(cand)
            return cand
        except ValueError:
            jitter *= 10.0

    # Last-resort diagonal fallback preserving positive variances
    return [[max(sym[i][i], min_diag) if i == j else 0.0 for j in range(n)] for i in range(n)]


def _gauss_jordan_inverse(a: Sequence[Sequence[float]], pivot_tol: float = 1e-12) -> Matrix:
    n, c = _matrix_shape(a, "a")
    if n != c:
        raise ValueError(f"Matrix inverse requires a square matrix, got ({n}, {c})")
    if n == 0:
        return []
    aug: Matrix = []
    for i in range(n):
        row_vals: list[float] = []
        for j in range(n):
            v = a[i][j]
            if not _is_finite_real(v):
                raise ValueError(f"Matrix contains non-finite entries at ({i}, {j}): {v!r}")
            row_vals.append(float(v))
        aug.append(row_vals + [1.0 if i == j else 0.0 for j in range(n)])
    for col in range(n):
        pivot_row = max(range(col, n), key=lambda r: abs(aug[r][col]))
        pivot_val = aug[pivot_row][col]
        if not math.isfinite(pivot_val) or abs(pivot_val) < pivot_tol:
            raise ValueError(f"Matrix is singular or ill-conditioned at column {col}")
        if pivot_row != col:
            aug[col], aug[pivot_row] = aug[pivot_row], aug[col]
        inv_pivot = 1.0 / aug[col][col]
        row_c = aug[col]
        for j in range(2 * n):
            row_c[j] *= inv_pivot
        for r in range(n):
            if r == col:
                continue
            factor = aug[r][col]
            if factor != 0.0:
                row_r = aug[r]
                for j in range(2 * n):
                    row_r[j] -= factor * row_c[j]
    inv = [row[n:] for row in aug]
    for i in range(n):
        for j in range(n):
            if not math.isfinite(inv[i][j]):
                raise ValueError(f"Computed matrix inverse contains non-finite entry at ({i}, {j})")
    return inv


def mat_inv(a: Sequence[Sequence[float]]) -> Matrix:
    """Invert a square matrix via Gauss-Jordan elimination with partial pivoting."""
    return _gauss_jordan_inverse(a, pivot_tol=1e-12)


def mat_inv_gauss_jordan(
    a: Sequence[Sequence[float]],
    *,
    ridge: float = 1e-9,
    max_ridge_attempts: int = 5,
) -> Matrix:
    """Invert a square matrix with automatic diagonal ridge escalation if near-singular."""
    n, c = _matrix_shape(a, "a")
    if n != c:
        raise ValueError(f"mat_inv_gauss_jordan requires a square matrix, got ({n}, {c})")
    for i in range(n):
        for j in range(n):
            if not _is_finite_real(a[i][j]):
                raise ValueError(f"Matrix contains non-finite entries at ({i}, {j}): {a[i][j]!r}")
    for attempt in range(max_ridge_attempts + 1):
        eps = 0.0 if attempt == 0 else ridge * (10.0 ** (attempt - 1))
        cand = [
            [float(a[i][j]) + (eps if i == j else 0.0) for j in range(n)]
            for i in range(n)
        ]
        try:
            return _gauss_jordan_inverse(cand, pivot_tol=1e-12)
        except ValueError:
            continue
    raise ValueError("Matrix remained singular after ridge regularization")


def mat_inv_spd(a: Sequence[Sequence[float]], *, jitter: float = 1e-10) -> Matrix:
    """Invert a symmetric positive-definite matrix via Cholesky forward/back substitution."""
    n, c = _matrix_shape(a, "a")
    if n != c:
        raise ValueError(f"mat_inv_spd requires a square matrix, got ({n}, {c})")
    if n == 0:
        return []
    try:
        lower = cholesky_decompose(a, jitter=jitter)
    except ValueError:
        return mat_inv_gauss_jordan(mat_symmetrize(a), ridge=max(jitter, 1e-9))

    # Forward substitution: L @ Y = I
    y: Matrix = [[0.0] * n for _ in range(n)]
    for col in range(n):
        for i in range(n):
            rhs = 1.0 if i == col else 0.0
            s = sum(lower[i][k] * y[k][col] for k in range(i))
            y[i][col] = (rhs - s) / lower[i][i]

    # Backward substitution: L^T @ X = Y
    x: Matrix = [[0.0] * n for _ in range(n)]
    for col in range(n):
        for i in range(n - 1, -1, -1):
            s = sum(lower[k][i] * x[k][col] for k in range(i + 1, n))
            x[i][col] = (y[i][col] - s) / lower[i][i]

    return mat_symmetrize(x)

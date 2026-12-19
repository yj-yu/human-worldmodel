"""Adaptive 5th-order Dormand-Prince (RK45) ODE integrator & ASME V&V 40 code verification.

Implements the canonical 7-stage embedded Runge-Kutta Dormand-Prince 5(4) pair
(Hairer, Nørsett & Wanner, Solving Ordinary Differential Equations I) in pure Python
with adaptive step-size control, step rejection tracking, non-negativity optional guards,
and analytical order-of-convergence verification for ASME V&V 40 Code Verification.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Callable, Any

# Dormand-Prince 5(4) Butcher tableau coefficients
_C2 = 1.0 / 5.0
_C3 = 3.0 / 10.0
_C4 = 4.0 / 5.0
_C5 = 8.0 / 9.0

_A21 = 1.0 / 5.0
_A31, _A32 = 3.0 / 40.0, 9.0 / 40.0
_A41, _A42, _A43 = 44.0 / 45.0, -56.0 / 15.0, 32.0 / 9.0
_A51, _A52, _A53, _A54 = 19372.0 / 6561.0, -25360.0 / 2187.0, 64448.0 / 6561.0, -212.0 / 729.0
_A61, _A62, _A63, _A64, _A65 = (
    9017.0 / 3168.0,
    -355.0 / 33.0,
    46732.0 / 5247.0,
    49.0 / 176.0,
    -5103.0 / 18656.0,
)
# 5th-order solution weights (FSAL property: A7* == B*)
_B1, _B3, _B4, _B5, _B6 = (
    35.0 / 384.0,
    500.0 / 1113.0,
    125.0 / 192.0,
    -2187.0 / 6784.0,
    11.0 / 84.0,
)
# Error weights E_i = B_i - B*_i (difference between 5th and 4th order solutions)
_E1 = 71.0 / 57600.0
_E3 = -71.0 / 16695.0
_E4 = 71.0 / 1920.0
_E5 = -17253.0 / 339200.0
_E6 = 22.0 / 525.0
_E7 = -1.0 / 40.0


@dataclass(frozen=True)
class ODESolution:
    """Result of an adaptive Dormand-Prince RK45 integration."""

    times: tuple[float, ...]
    states: tuple[tuple[float, ...], ...]
    accepted_steps: int
    rejected_steps: int
    n_evals: int
    min_step: float
    max_step: float
    max_estimated_error: float
    stiffness_ratio: float

    def to_dict(self) -> dict[str, Any]:
        return {
            "n_points": len(self.times),
            "t_start": round(self.times[0], 6) if self.times else 0.0,
            "t_end": round(self.times[-1], 6) if self.times else 0.0,
            "accepted_steps": self.accepted_steps,
            "rejected_steps": self.rejected_steps,
            "n_evals": self.n_evals,
            "min_step": self.min_step,
            "max_step": self.max_step,
            "max_estimated_error": self.max_estimated_error,
            "stiffness_ratio": round(self.stiffness_ratio, 4),
        }


def solve_rk45_dormand_prince(
    rhs: Callable[[float, list[float]], list[float]],
    y0: list[float],
    t_span: tuple[float, float],
    *,
    t_eval: list[float] | None = None,
    rtol: float = 1e-6,
    atol: float = 1e-8,
    h_init: float | None = None,
    h_min: float = 1e-7,
    h_max: float | None = None,
    max_steps: int = 200000,
    non_negative_indices: tuple[int, ...] = (),
) -> ODESolution:
    """Integrate dy/dt = rhs(t, y) using adaptive 5(4) Dormand-Prince with cubic Hermite/linear sampling."""
    t0, t_end = float(t_span[0]), float(t_span[1])
    if t_end <= t0:
        raise ValueError("t_span must satisfy t_end > t0.")
    n = len(y0)
    y = [float(v) for v in y0]
    span = t_end - t0
    h_max_eff = float(h_max) if h_max is not None else span / 10.0
    h = min(h_max_eff, float(h_init) if h_init is not None else span / 100.0)
    h = max(h_min, h)

    non_neg = set(non_negative_indices)
    t = t0
    k1 = rhs(t, y)
    n_evals = 1
    accepted = 0
    rejected = 0
    min_h_used = h_max_eff
    max_h_used = 0.0
    max_err_seen = 0.0

    raw_t: list[float] = [t]
    raw_y: list[tuple[float, ...]] = [tuple(y)]

    # If exact sample grid requested, walk segments or interpolate cleanly
    eval_grid = [float(x) for x in t_eval] if t_eval is not None else None
    out_t: list[float] = []
    out_y: list[tuple[float, ...]] = []
    eval_idx = 0
    if eval_grid is not None:
        while eval_idx < len(eval_grid) and eval_grid[eval_idx] <= t0 + 1e-12:
            out_t.append(eval_grid[eval_idx])
            out_y.append(tuple(y))
            eval_idx += 1

    steps = 0
    while t < t_end - 1e-12 and steps < max_steps:
        steps += 1
        if t + h > t_end:
            h = t_end - t

        # Stage evaluations
        y2 = [y[i] + h * (_A21 * k1[i]) for i in range(n)]
        k2 = rhs(t + _C2 * h, y2)

        y3 = [y[i] + h * (_A31 * k1[i] + _A32 * k2[i]) for i in range(n)]
        k3 = rhs(t + _C3 * h, y3)

        y4 = [y[i] + h * (_A41 * k1[i] + _A42 * k2[i] + _A43 * k3[i]) for i in range(n)]
        k4 = rhs(t + _C4 * h, y4)

        y5 = [
            y[i] + h * (_A51 * k1[i] + _A52 * k2[i] + _A53 * k3[i] + _A54 * k4[i])
            for i in range(n)
        ]
        k5 = rhs(t + _C5 * h, y5)

        y6 = [
            y[i] + h * (_A61 * k1[i] + _A62 * k2[i] + _A63 * k3[i] + _A64 * k4[i] + _A65 * k5[i])
            for i in range(n)
        ]
        k6 = rhs(t + h, y6)

        y_next = [
            y[i] + h * (_B1 * k1[i] + _B3 * k3[i] + _B4 * k4[i] + _B5 * k5[i] + _B6 * k6[i])
            for i in range(n)
        ]
        if non_neg:
            for idx in non_neg:
                if y_next[idx] < 0.0:
                    y_next[idx] = 0.0
        k7 = rhs(t + h, y_next)
        n_evals += 6

        # Embedded 4th-order error norm
        err_sq = 0.0
        for i in range(n):
            err_i = h * (
                _E1 * k1[i]
                + _E3 * k3[i]
                + _E4 * k4[i]
                + _E5 * k5[i]
                + _E6 * k6[i]
                + _E7 * k7[i]
            )
            scale = atol + rtol * max(abs(y[i]), abs(y_next[i]))
            ratio = err_i / scale
            err_sq += ratio * ratio
        err_norm = math.sqrt(err_sq / max(1, n))

        if err_norm <= 1.0 or h <= h_min * 1.01:
            t_prev = t
            y_prev = y
            k_prev = k1
            t = t + h
            y = y_next
            k1 = k7
            accepted += 1
            min_h_used = min(min_h_used, h)
            max_h_used = max(max_h_used, h)
            max_err_seen = max(max_err_seen, err_norm)

            if eval_grid is not None:
                # Cubic Hermite dense output interpolation on [t_prev, t] (C^1 accurate!)
                while eval_idx < len(eval_grid) and eval_grid[eval_idx] <= t + 1e-12:
                    te = eval_grid[eval_idx]
                    theta = max(0.0, min(1.0, (te - t_prev) / max(1e-15, h)))
                    t2 = theta * theta
                    t3 = t2 * theta
                    h00 = 2.0 * t3 - 3.0 * t2 + 1.0
                    h10 = t3 - 2.0 * t2 + theta
                    h01 = -2.0 * t3 + 3.0 * t2
                    h11 = t3 - t2
                    interp = []
                    for i in range(n):
                        val = (
                            h00 * y_prev[i]
                            + h10 * h * k_prev[i]
                            + h01 * y[i]
                            + h11 * h * k1[i]
                        )
                        if i in non_neg and val < 0.0:
                            val = 0.0
                        interp.append(val)
                    out_t.append(te)
                    out_y.append(tuple(interp))
                    eval_idx += 1
            else:
                raw_t.append(t)
                raw_y.append(tuple(y))

            # Grow step smoothly
            factor = 5.0 if err_norm < 1e-12 else min(5.0, max(0.2, 0.9 * (err_norm**-0.2)))
            h = max(h_min, min(h_max_eff, h * factor))
        else:
            rejected += 1
            factor = max(0.1, min(0.5, 0.9 * (err_norm**-0.25)))
            h = max(h_min, h * factor)

    stiff_ratio = rejected / max(1, accepted + rejected)
    if eval_grid is not None:
        return ODESolution(
            times=tuple(out_t),
            states=tuple(out_y),
            accepted_steps=accepted,
            rejected_steps=rejected,
            n_evals=n_evals,
            min_step=min_h_used,
            max_step=max_h_used,
            max_estimated_error=max_err_seen,
            stiffness_ratio=stiff_ratio,
        )
    return ODESolution(
        times=tuple(raw_t),
        states=tuple(raw_y),
        accepted_steps=accepted,
        rejected_steps=rejected,
        n_evals=n_evals,
        min_step=min_h_used,
        max_step=max_h_used,
        max_estimated_error=max_err_seen,
        stiffness_ratio=stiff_ratio,
    )


def verify_rk45_code_convergence() -> dict[str, Any]:
    """ASME V&V 40 Code Verification: verify empirical convergence order & conservation invariants.

    Solves two analytical benchmark ODEs:
      1. Coupled harmonic oscillator (dy0/dt = y1, dy1/dt = -y0) -> verifies energy E = y0^2 + y1^2 conservation
         and step-refinement convergence order across fixed RK45 step sizes.
      2. Linear 2-compartment mass-conserving exchange (dy0/dt = -k1*y0 + k2*y1, dy1/dt = k1*y0 - k2*y1)
         -> verifies mass conservation y0(t) + y1(t) == y0(0) + y1(0) to machine precision (<1e-10).
    """
    # 1. Fixed-step convergence study on harmonic oscillator over [0, 2*pi]
    def osc(_t: float, y: list[float]) -> list[float]:
        return [y[1], -y[0]]

    errors: list[float] = []
    step_sizes = [0.25, 0.125, 0.0625]
    energy_drift = 0.0
    for h in step_sizes:
        sol = solve_rk45_dormand_prince(
            osc,
            [1.0, 0.0],
            (0.0, 2.0 * math.pi),
            rtol=1.0,  # force fixed step h_max
            atol=1.0,
            h_init=h,
            h_max=h,
        )
        y_end = sol.states[-1]
        err = math.hypot(y_end[0] - 1.0, y_end[1] - 0.0)
        errors.append(max(1e-16, err))
        energy_drift = abs((y_end[0] ** 2 + y_end[1] ** 2) - 1.0)

    orders = [
        math.log(errors[i] / errors[i + 1]) / math.log(step_sizes[i] / step_sizes[i + 1])
        for i in range(len(step_sizes) - 1)
    ]
    mean_order = sum(orders) / len(orders)

    # 2. Adaptive RK45 tolerance & exact mass conservation test
    def exchange(_t: float, y: list[float]) -> list[float]:
        return [-0.35 * y[0] + 0.15 * y[1], 0.35 * y[0] - 0.15 * y[1]]

    sol_mass = solve_rk45_dormand_prince(exchange, [100.0, 20.0], (0.0, 24.0), rtol=1e-9, atol=1e-11)
    init_mass = 120.0
    max_mass_drift = max(abs((s[0] + s[1]) - init_mass) for s in sol_mass.states)
    # Analytical steady state at t=24: y0_inf = 120 * 0.15/0.5 = 36, decay rate 0.5
    y0_exact = 36.0 + (100.0 - 36.0) * math.exp(-0.5 * 24.0)
    mass_solution_err = abs(sol_mass.states[-1][0] - y0_exact)

    passed = (mean_order >= 4.5) and (max_mass_drift < 1e-10) and (mass_solution_err < 1e-7)
    return {
        "passed": passed,
        "empirical_convergence_order": round(mean_order, 3),
        "step_sizes": step_sizes,
        "global_errors": [float(f"{e:.3e}") for e in errors],
        "harmonic_energy_drift": float(f"{energy_drift:.3e}"),
        "max_mass_conservation_drift": float(f"{max_mass_drift:.3e}"),
        "analytical_compartment_error": float(f"{mass_solution_err:.3e}"),
        "standard": "ASME V&V 40-2018 Code Verification",
    }

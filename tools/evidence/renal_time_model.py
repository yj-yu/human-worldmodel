"""A filtered glucose rate with a nonnegative transport delay.

Loss means excreted glucose per minute, not a training objective. Units are
mmol/L, L/min and mg/min. See RENAL_TIME_PROTOCOL.md for the experiment.
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np

if __package__:
    from .renal_time_source import MOLAR, Trace
else:
    from renal_time_source import MOLAR, Trace

LOWER_RATIO = 190.0 / (33700 / 139)
TRACE = 0.0003
ORIGINAL = (33700 / 139) * 10 / MOLAR
SAT = np.r_[ORIGINAL, np.arange(7.5, 20.01, 0.25)]
DELAY = np.arange(0.0, 15.01, 0.5)


def spilled(g, filtration, saturation):
    """Flux escaping reabsorption, via a uniform spread in saturation."""
    width = 2 * (1 - LOWER_RATIO) * saturation
    rise = np.maximum(g - LOWER_RATIO * saturation, 0.0)
    spill = np.where(rise < width, rise**2 / (2 * width), g - saturation)
    return (spill + (g - spill) * TRACE) * filtration * MOLAR


def plasma(trace: Trace, at, jump=False):
    """This interpolation can use a later point. No prediction of plasma."""
    g = trace.plasma.copy()
    if jump:
        g[0] = g[1]
    return np.interp(at, trace.at, g, left=trace.plasma[0])


@lru_cache(32)
def kernels(times: tuple, step: float):
    """Erlang-2 survival differences for each positive mean on the grid.

    Each column is one output time for one delay. The first row assigns
    any remaining weight to the steady-state input before minute zero.
    """
    edges = np.arange(0, times[-1] + step / 2, step)
    age = np.maximum(np.array(times)[None, :] - edges[:, None], 0)
    x = age[:, None, :] * (2 / DELAY[1:])[None, :, None]
    survival = (1 + x) * np.exp(-x)
    k = np.concatenate((survival[:1], np.diff(survival, axis=0)), axis=0)
    if k.min() < -1e-14 or not np.allclose(k.sum(0), 1, rtol=0, atol=1e-13):
        raise ArithmeticError("Kernel")
    return edges[1:] - step / 2, k.reshape(len(edges), -1)


def responses(trace: Trace, jump=False, step=0.25):
    """Rate at every marker by PURE shift, saturation and time.
    The two-pool result has the same shape and same zero-delay slice.
    """
    if step not in (0.125, 0.25):
        raise ValueError(step)
    t = trace.times[None, :] - DELAY[:, None]
    shifted = spilled(
        plasma(trace, t, jump)[:, None, :], trace.filtration, SAT[None, :, None]
    )
    mid, k = kernels(tuple(trace.times), step)
    forcing = np.r_[trace.plasma[0], plasma(trace, mid, jump)]
    flow = spilled(forcing[None, :], trace.filtration, SAT[:, None])
    y = (flow @ k).reshape(len(SAT), len(DELAY) - 1, len(trace.times))
    mixed = np.concatenate((shifted[:1], np.swapaxes(y, 0, 1)), axis=0)
    return shifted, mixed


def advance(stores, rate, delay, step):
    """Exact conservative update of the equal serial pools for constant inlet.
    Amounts held in the two pools are in mg. Output is a rate at the end.
    """
    if delay <= 0 or step <= 0 or rate < 0 or min(stores) < 0:
        raise ValueError("Transport")
    a, b = stores
    tau = delay / 2
    x = step / tau
    fade = np.exp(-x)
    fill = rate * tau
    p = a * fade + fill * (-np.expm1(-x))
    q = b * fade + x * a * fade + fill * (1 - (1 + x) * fade)
    # integrated mass leaving from both new inlet and prior contents
    out = b * (1 - fade) + a * (1 - (1 + x) * fade) + fill * (x - 2 + (2 + x) * fade)
    return (p, q), q / tau, out


def rollout(trace: Trace, delay, saturation, jump=False, step=0.25):
    """Independent sequential solution. Check the mass ledger at every step."""
    if delay <= 0:
        raise ValueError("Use direct spill law for zero delay")
    start = spilled(trace.plasma[0], trace.filtration, saturation)
    state = (start * delay / 2,) * 2
    rates = [start]
    mid = np.arange(step / 2, trace.times[-1], step)
    incoming = spilled(plasma(trace, mid, jump), trace.filtration, saturation)
    total = start * delay
    discharged = err = 0.0
    for flow in incoming:
        state, end, out = advance(state, flow, delay, step)
        total += step * flow
        discharged += out
        err = max(err, abs(total - discharged - sum(state)))
        if min(*state, out) < -1e-10 or err > 1e-8:
            raise ArithmeticError("Mass balance")
        rates.append(end)
    return np.array(rates)[np.rint(trace.times / step).astype(int)], err

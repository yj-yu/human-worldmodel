# SPDX-License-Identifier: MIT
"""Build vector research illustrations from a fixed atlas and public outputs."""

import argparse
import json
import math
import sys
from fractions import Fraction
from pathlib import Path

from canvas import BLUE, FINE, INK, MUTED, PAPER, QUIET, RUST, TEAL, Plate

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from example import examinations


def concept(images, output, dpi):
    """Recover the same risk from two incompatible sets of findings."""
    cases = examinations()
    risk = [Fraction(str(v)) for v, _ in cases]
    mean = sum(risk) / len(risk)
    closest = min(range(len(cases)), key=lambda j: abs(risk[j] - mean))
    p = Plate(images, 480, 147)
    for x, end, title in (
        (1, 105, "Partial record"),
        (121, 284, "Possible examinations"),
        (302, 479, "What each display shows"),
    ):
        p.text(x, 8, title, 10.4, INK, True)
        p.rule(x, 17, end, 17, QUIET, 0.62)
    p.asset("body", 1, 22, height=124)
    for y, label, value in (
        (51, "Observed", "Age and sex"),
        (94, "Unknown", "Examination"),
    ):
        p.text(50, y, label, 9.0, INK, True)
        p.text(50, y + 14, value, 8.9, MUTED)

    # Identical risk axes. The diamond marks the examination nearest the mean.
    start, step = 47, 19
    x0, x1 = 194, 258
    end = start + step * (len(cases) - 1)
    p.text(121, 31, "Case", 8.8, MUTED)
    p.text(150, 31, "Finding", 8.8, MUTED)
    p.text(194, 31, "Outcome risk", 8.8, MUTED)

    def scale(q):
        return x0 + (x1 - x0) * float(q)

    p.rule(
        scale(mean), start - 7, scale(mean), end + 7, QUIET, 0.75, ls=(0, (2.1, 1.9))
    )
    p.text(
        scale(mean), end + 16, f"Mean {float(mean):.0%}", 8.6, MUTED, False, "center"
    )
    for i, (value, flag) in enumerate(cases):
        nearest = i == closest
        y = start + step * i
        col = RUST if nearest else BLUE
        ink = RUST if nearest else INK
        p.text(131, y, str(i + 1), 8.9, ink, False, "center")
        p.text(150, y, "Present" if flag else "Absent", 8.9, ink)
        p.rule(x0, y, x1, y, FINE, 0.45)
        p.rule(x0, y, scale(value), y, col, 1.05)
        p.point(scale(value), y, 2.4, col, hollow=nearest, kind="D" if nearest else "o")
        p.text(284, y, f"{value:.0%}", 8.9, col, False, "right")

    p.text(302, 31, "Cases", 8.8, MUTED)
    p.text(343, 31, "Weights", 8.8, MUTED)
    p.text(430, 31, "Risk", 8.8, MUTED, False, "right")
    p.text(479, 31, "Positive", 8.8, MUTED, False, "right")

    def row(y, label, weights, value, rate, ink=INK):
        p.text(302, y, label, 8.9, ink)
        p.text(343, y, weights, 8.9, ink)
        p.text(430, y, f"{float(value):.0%}", 8.9, ink, False, "right")
        p.text(479, y, f"{rate:.0%}", 8.9, ink, False, "right")

    row(49, "All five", "1/5 each", mean, sum(f for _, f in cases) / len(cases))
    row(70, str(closest + 1), "1", risk[closest], cases[closest][1], RUST)
    p.rule(302, 83, 479, 83, FINE, 0.58)
    for y, (i, j) in zip((99, 122), ((0, 4), (2, 3)), strict=True):
        w = (risk[j] - mean) / (risk[j] - risk[i])
        pair = w * risk[i] + (1 - w) * risk[j]
        assert 0 < w < 1 and pair == mean and cases[i][1] == cases[j][1]
        row(y, f"{i + 1} and {j + 1}", f"{w}, {1 - w}", pair, cases[i][1])
    p.rule(302, 136, 479, 136, FINE, 0.58)
    p.write(output, "hwm-observe", "Equal forecasts from opposite examinations", dpi)


def trace_data():
    trace = json.loads((ROOT / "report/trace.json").read_text())
    if not trace["synthetic"] or trace["outcome_order"] != [
        "dead14",
        "later_death",
        "dependent",
        "incomplete",
        "recovered",
    ]:
        raise ValueError("Expected the synthetic five-outcome replay")
    for probs, risk in zip(trace["states"], trace["risk"], strict=True):
        if not (
            len(probs) == 5
            and min(probs) >= 0
            and math.isclose(sum(probs), 1, abs_tol=1e-8)
            and math.isclose(sum(probs[:3]), risk, abs_tol=1e-8)
        ):
            raise ValueError("Broken probability partition")
    changed = [k for k, v in trace["set"].items() if trace["original"][k] != v]
    if (
        set(changed) != set(trace["changed"])
        or len(changed) != 4
        or len(trace["states"]) != 3
    ):
        raise ValueError("The synthetic edit has changed")
    full = trace["original"] | trace["set"]
    if tuple(full[k] for k in ("alert", "af", "arm", "leg", "female")) != (
        0,
        1,
        1,
        1,
        1,
    ):
        raise ValueError("Expected an alert woman with AF and two motor deficits")
    if trace["states"][2][0] != 0:
        raise ValueError("Conditioning on survival must remove early deaths")
    return full, trace["states"], trace["risk"]


def pointer(p, point, path, c=QUIET):
    p.trace([point, *path], c, 0.72)
    p.point(*point, r=2.25, c=c, edge=PAPER)


def replay(images, output, dpi):
    edited, states, risks = trace_data()
    p = Plate(images, 480, 207)
    p.title(1, 190, "A", "Edited synthetic record")
    p.title(206, 479, "B", "Six-month outcome probabilities")
    pts = p.asset("body", 60, 22, height=183)
    p.asset("brain", 4, 25, height=54)
    p.asset("heart", 145, 26, height=55)
    pointer(p, pts["head"], [(68, pts["head"][1]), (55, 46), (45, 46)])
    pointer(p, pts["chest"], [(130, pts["chest"][1]), (142, 55), (148, 55)], RUST)
    pointer(p, pts["arm"], [(63, pts["arm"][1]), (45, 106), (2, 106)])
    pointer(p, pts["leg"], [(125, pts["leg"][1]), (141, 108), (188, 108)])
    p.text(25, 84, "Alert", 8.8, INK, True, "center")
    p.text(161, 89, "Atrial fibrillation", 8.2, RUST, True, "center")
    p.text(2, 116, "Arm", 8.7, INK, True)
    p.text(2, 127, "weakness", 8.7, MUTED)
    p.text(141, 118, "Leg", 8.7, INK, True)
    p.text(141, 129, "weakness", 8.7, MUTED)
    p.rule(2, 161, 53, 161)
    p.text(2, 172, "Woman", 8.8, INK, True)
    p.text(2, 185, f"{edited['age']} years", 8.6, MUTED)
    p.rule(135, 161, 189, 161)
    p.text(135, 172, "Systolic BP", 8.6, INK, True)
    p.text(135, 185, f"{edited['sbp']} mmHg", 8.6, MUTED)

    colors = ("#873523", "#C25938", "#EDAC82", "#86B8B5", "#235C7A")
    x0 = 207
    width = 271
    for i, (name, ps, risk) in enumerate(
        zip(
            ("Starting record", "Edit four fields", "Observe survival to day 14"),
            states,
            risks,
            strict=True,
        )
    ):
        y = 34 + 42 * i
        p.text(x0, y, name, 9.3, INK, True)
        if i:
            delta = (risk - risks[i - 1]) * 100
            p.text(
                422,
                y,
                f"{delta:+.2f} pp".replace("-", "−"),
                8.5,
                RUST if delta > 0 else TEAL,
                False,
                "right",
            )
        p.text(478, y, f"{risk:.2%}", 12.3, RUST, True, "right")
        left = x0
        for color, prob in zip(colors, ps, strict=True):
            if prob > 0:
                p.block(left, y + 10, prob * width, 12, color)
                if left != x0:
                    p.rule(left, y + 10, left, y + 22, PAPER, 0.56)
                left += prob * width
        boundary = x0 + risk * width
        p.rule(boundary, y + 8, boundary, y + 24, INK, 1.1)
        p.point(boundary, y + 8, 1.55, INK, edge=PAPER)
    p.rule(207, 151, 478, 151)
    p.text(207, 161, "Death or dependence", 8.9, RUST, True)
    p.text(357, 161, "Independence", 8.9, BLUE, True)
    for x, y, index, label in (
        (207, 174, 0, "Death by day 14"),
        (207, 186, 1, "Later death"),
        (207, 198, 2, "Dependence"),
        (357, 174, 3, "Incomplete recovery"),
        (357, 186, 4, "Full recovery"),
    ):
        p.block(x, y - 3, 7, 6, colors[index])
        p.text(x + 11, y, label, 8.5, MUTED)
    p.write(
        output,
        "hwm-replay",
        "An edit and an observation in one synthetic stroke example",
        dpi,
    )


def combined(images, output, dpi):
    """Two independent examples. The five-case bank has no anatomical rendering."""
    p = Plate(images, 480, 259)
    cases = examinations()
    risk = [Fraction(str(v)) for v, _ in cases]
    mean = sum(risk) / len(risk)
    closest = min(range(len(cases)), key=lambda j: abs(risk[j] - mean))
    p.title(1, 191, "A", "Five fictional examinations")
    p.text(205, 8, "How often is the finding shown?", 10.4, INK, True)
    p.rule(205, 17, 479, 17, QUIET, 0.62)
    x0, x1 = 87, 157

    def scale(q):
        return x0 + (x1 - x0) * float(q)

    for x, col in (
        (2, "Case"),
        (36, "Finding"),
        (205, "Display"),
        (290, "Cases"),
        (340, "Weights"),
    ):
        p.text(x, 27, col, 8.9, MUTED)
    p.text(scale(mean), 27, f"Mean {float(mean):.0%}", 8.9, MUTED, False, "center")
    p.text(191, 27, "Risk", 8.9, MUTED, False, "right")
    p.text(424, 27, "Risk", 8.9, MUTED, False, "right")
    p.text(478, 27, "Positive", 8.9, MUTED, False, "right")
    p.rule(scale(mean), 34, scale(mean), 94, QUIET, 0.68, ls=(0, (2.1, 1.8)))
    for i, (value, flag) in enumerate(cases):
        nearest = i == closest
        y = 40 + 12.3 * i
        col = RUST if nearest else BLUE
        ink = RUST if nearest else INK
        p.text(12, y, str(i + 1), 9.05, ink, False, "center")
        p.text(36, y, "Present" if flag else "Absent", 9.05, ink)
        p.rule(x0, y, x1, y, FINE, 0.48)
        p.rule(x0, y, scale(value), y, col, 1.05)
        p.point(
            scale(value), y, 2.35, col, hollow=nearest, kind="D" if nearest else "o"
        )
        p.text(191, y, f"{value:.0%}", 9.05, col, False, "right")

    def row(y, label, names, weights, val, rate, ink=INK):
        p.text(205, y, label, 9.05, ink)
        p.text(290, y, names, 9.05, ink)
        p.text(340, y, weights, 9.05, ink)
        p.text(424, y, f"{float(val):.0%}", 9.05, ink, False, "right")
        p.text(478, y, f"{rate:.0%}", 9.05, ink, False, "right")

    row(
        41,
        "All cases",
        "1 to 5",
        "1/5 each",
        mean,
        sum(f for _, f in cases) / len(cases),
    )
    row(
        55,
        "Nearest risk",
        str(closest + 1),
        "1",
        risk[closest],
        cases[closest][1],
        RUST,
    )
    p.rule(205, 64, 479, 64, FINE, 0.58)
    for y, (i, j) in zip((74, 88), ((0, 4), (2, 3)), strict=True):
        w = (risk[j] - mean) / (risk[j] - risk[i])
        pair = w * risk[i] + (1 - w) * risk[j]
        assert 0 < w < 1 and pair == mean and cases[i][1] == cases[j][1]
        row(
            y,
            "Both positive" if cases[i][1] else "Both negative",
            f"{i + 1} and {j + 1}",
            f"{w}, {1 - w}",
            pair,
            cases[i][1],
        )
    edited, states, risks = trace_data()
    p.title(1, 191, "B", "Edited stroke record", 109)
    p.text(205, 109, "Six-month outcome probabilities", 10.4, INK, True)
    p.rule(205, 118, 479, 118, QUIET, 0.62)
    pts = p.asset("body", 69, 122, height=136)
    p.asset("brain", 2, 126, height=43)
    p.asset("heart", 153, 125, height=46)
    pointer(p, pts["head"], [(67, pts["head"][1]), (51, 144), (36, 144)])
    pointer(p, pts["chest"], [(133, pts["chest"][1]), (149, 148), (155, 148)], RUST)
    pointer(p, pts["arm"], [(64, pts["arm"][1]), (52, 189), (2, 189)])
    pointer(p, pts["leg"], [(114, pts["leg"][1]), (126, 189), (189, 189)])
    p.text(20, 176, "Alert", 8.85, INK, True, "center")
    p.text(190, 177, "Atrial fibrillation", 8.6, RUST, True, "right")
    p.text(2, 199, "Arm weakness", 8.8, INK, True)
    p.text(190, 199, "Leg weakness", 8.8, INK, True, "right")
    p.rule(2, 216, 58, 216)
    p.rule(134, 216, 190, 216)
    p.text(2, 228, "Woman", 8.85, INK, True)
    p.text(2, 241, f"{edited['age']} years", 8.8, MUTED)
    p.text(190, 228, "Systolic BP", 8.85, INK, True, "right")
    p.text(190, 241, f"{edited['sbp']} mmHg", 8.8, MUTED, False, "right")
    colors = ("#873523", "#C25938", "#EDAC82", "#86B8B5", "#235C7A")
    for i, (label, ps, risk) in enumerate(
        zip(
            ("Starting record", "Edit four fields", "Observe survival to day 14"),
            states,
            risks,
            strict=True,
        )
    ):
        y = 130 + 27 * i
        p.text(205, y, label, 9.15, INK, True)
        if i:
            delta = (risk - risks[i - 1]) * 100
            p.text(
                423,
                y,
                f"{delta:+.2f} pp".replace("-", "−"),
                8.6,
                RUST if delta > 0 else TEAL,
                False,
                "right",
            )
        p.text(478, y, f"{risk:.2%}", 11.5, RUST, True, "right")
        left = 205
        for color, prob in zip(colors, ps, strict=True):
            if prob > 0:
                p.block(left, y + 7, prob * 273, 8.3, color)
                if left != 205:
                    p.rule(left, y + 7, left, y + 15.3, PAPER, 0.56)
                left += prob * 273
        boundary = 205 + risk * 273
        p.rule(boundary, y + 5, boundary, y + 17, INK, 1.05)
        p.point(boundary, y + 5, 1.53, INK, edge=PAPER)
    p.rule(205, 207, 478, 207)
    p.text(205, 216, "Death or dependence", 8.95, RUST, True)
    p.text(349, 216, "Independence", 8.95, BLUE, True)
    for x, y, j, name in (
        (205, 229, 0, "Death by day 14"),
        (205, 241, 1, "Later death"),
        (205, 253, 2, "Dependence"),
        (349, 229, 3, "Incomplete recovery"),
        (349, 241, 4, "Full recovery"),
    ):
        p.block(x, y - 3, 7, 6, colors[j])
        p.text(x + 11, y, name, 8.55, MUTED)
    p.write(
        output,
        "hwm-examination",
        "Case selection at fixed risk and changes in a stroke forecast",
        dpi,
    )


def model_trace(path):
    data = json.loads(path.read_text())
    if not data["synthetic"] or (
        data["minutes"],
        data["meal"]["at"],
        data["ride"]["at"],
        data["ride"]["duration"],
    ) != (120, 0, 30, 30):
        raise ValueError("Expected the synthetic two-hour example")
    for name in ("blood", "fluid", "bpm"):
        left, right = (data[arm][name] for arm in ("rest", "cycling"))
        if (
            len(left) != 121
            or len(right) != 121
            or left[:30] != right[:30]
            or not all(math.isfinite(x) for x in left + right)
        ):
            raise ValueError("Check the shared history and time base")
    if data["ride"]["kind"] != "ergometer":
        raise ValueError("Expected a stationary bicycle")
    return data


def series(p, origin, size, low, high, ticks, curves, show_time=True):
    x0, y0 = origin
    w, h = size

    def pos(i, v):
        return x0 + w * i / 120, y0 + h * (high - v) / (high - low)

    p.block(x0 + w / 4, y0, w / 4, h, "#EEF2F4")
    for tick in ticks:
        x, y = pos(0, tick)
        p.rule(x, y, x + w, y, "#D3E0E5", 0.52)
        p.text(x - 4, y, str(tick), 7.9, MUTED, False, "right")
    for minute in (0, 30, 60, 90, 120):
        x, y = pos(minute, low)
        p.rule(x, y, x, y + 2, QUIET, 0.52)
        if show_time:
            p.text(x, y + 9, minute, 7.9, MUTED, False, "center")
    for data, color, ls in curves:
        if any(v < low or v > high for v in data):
            raise ValueError("Vertical range clips a curve")
        p.trace([pos(i, v) for i, v in enumerate(data)], color, 1.34, ls=ls)
    return pos


def clock(images, output, dpi, trajectory):
    trial = model_trace(trajectory)
    rest, ride = trial["rest"], trial["cycling"]
    p = Plate(images, 480, 214)
    p.title(1, 151, "A", "A shared history")
    p.title(170, 320, "B", "Activity and response")
    p.title(340, 479, "C", "Observation timing")
    pts = p.asset("room", 0, 28, width=152)
    pointer(p, pts["table"], [(30, 48), (2, 48)], BLUE)
    p.text(2, 39, "Meal", 8.9, BLUE, True)
    pointer(p, pts["bike"], [(115, 131), (151, 131)], RUST)
    p.text(135, 140, "Bike", 8.9, RUST, True, "center")
    p.rule(3, 155, 151, 155)
    p.text(2, 167, "Meal at time zero", 8.8, INK, True)
    p.text(2, 179, f"{trial['meal']['amount']} g carbohydrate", 8.4, MUTED)
    p.text(2, 195, "Minutes 30 to 60", 8.8, INK, True)
    p.text(2, 207, f"Rest or cycle at {trial['ride']['amount']} W", 8.4, MUTED)

    dash = (0, (3.4, 1.9))
    for x, c, ls, name in (
        (171, BLUE, dash, "Rest"),
        (235, RUST, "-", "Cycling"),
        (340, RUST, "-", "Blood"),
        (402, TEAL, dash, "Tissue fluid"),
    ):
        p.rule(x, 30, x + 12, 30, c, 1.4, ls=ls)
        p.text(x + 16, 30, name, 8.5, c, True)

    for name, label, lower, upper, ticks, y, h in (
        ("bpm", "Heart rate (bpm)", 50, 130, (60, 90, 120), 58, 45),
        ("blood", "Blood glucose (mg/dL)", 85, 135, (90, 110, 130), 133, 45),
    ):
        p.text(171, y - 11, label, 8.6, INK, True)
        series(
            p,
            (191, y),
            (121, h),
            lower,
            upper,
            ticks,
            [(rest[name], BLUE, dash), (ride[name], RUST, "-")],
            name == "blood",
        )
    p.text(251, 203, "Minutes since meal", 8.4, MUTED, False, "center")

    p.text(340, 47, "Cycling scenario", 8.6, INK, True)
    p.text(340, 58, "Glucose (mg/dL)", 8.5, MUTED)
    loc = series(
        p,
        (360, 72),
        (110, 65),
        85,
        125,
        (90, 105, 120),
        [(ride["blood"], RUST, "-"), (ride["fluid"], TEAL, dash)],
    )
    p.text(413, 161, "Minutes since meal", 8.4, MUTED, False, "center")
    p.rule(340, 173, 479, 173)
    for i, (name, label, col) in enumerate(
        (("blood", "Blood peak", RUST), ("fluid", "Fluid peak", TEAL))
    ):
        values = ride[name]
        peak = values.index(max(values))
        x, y = loc(peak, values[peak])
        p.point(x, y, 2.45, col, edge=PAPER)
        p.text(340, 186 + i * 18, label, 8.6, col, True)
        p.text(478, 186 + i * 18, f"{peak} min", 10, col, True, "right")
    p.write(
        output,
        "hwm-clock",
        "A common clock for events, trajectories and sampling sites",
        dpi,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("images", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument(
        "--trajectory", type=Path, help="trajectory.json from context.cjs"
    )
    parser.add_argument("--dpi", type=int, default=360)
    opts = parser.parse_args()
    combined(opts.images, opts.output, opts.dpi)
    concept(opts.images, opts.output, opts.dpi)
    replay(opts.images, opts.output, opts.dpi)
    if opts.trajectory:
        clock(opts.images, opts.output, opts.dpi, opts.trajectory)


if __name__ == "__main__":
    main()

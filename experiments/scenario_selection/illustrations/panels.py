# SPDX-License-Identifier: MIT
"""Build vector research illustrations from a fixed atlas and public outputs."""

import argparse
import json
import math
import sys
from pathlib import Path

from canvas import BLUE, FINE, INK, MUTED, PAPER, QUIET, RUST, TEAL, Plate

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from example import examinations


def concept(images, output, dpi):
    cases = examinations()
    mean = math.fsum(v for v, _ in cases) / len(cases)
    closest = min(range(len(cases)), key=lambda j: abs(cases[j][0] - mean))
    n = sum(flag for _, flag in cases)
    p = Plate(images, 480, 160)
    p.title(1, 120, "A", "Partial record")
    p.title(137, 316, "B", "Five possible examinations")
    p.title(337, 479, "C", "What the reader sees")
    p.asset("body", 1, 21, height=136)
    p.text(61, 43, "Observed", 9.0, INK, True)
    p.text(61, 56, "Age and sex", 8.7, MUTED)
    p.text(61, 84, "Missing", 9.0, INK, True)
    p.text(61, 97, "Exam results", 8.7, MUTED)
    p.text(163, 31, "One finding", 8.1, QUIET, True)
    p.text(213, 31, "Risk of the outcome", 8.1, QUIET, True)
    start, dy = 47, 18.2
    end = start + dy * (len(cases) - 1)
    mid = (start + end) / 2
    x0, x1 = 209, 289

    def scale(q):
        return x0 + (x1 - x0) * q / 0.8

    p.rule(scale(mean), start - 8, scale(mean), end + 8, BLUE, 0.85, ls=(0, (2.7, 2)))
    p.text(scale(mean), end + 16, f"Mean {mean:.0%}", 8.3, BLUE, True, "center")
    for i, (risk, flag) in enumerate(cases):
        selected = i == closest
        y = start + dy * i
        x = scale(risk)
        col = RUST if selected else BLUE
        p.curve((120, mid), (137, mid), (133, y), (153, y), c="#99B0BE", lw=0.8)
        p.point(154, y, 2.35, c=col, hollow=not flag)
        if selected:
            p.block(160, y - 6.8, 155, 13.6, "#FAEDE6", 0)
        p.text(
            163,
            y,
            "Present" if flag else "Absent",
            8.7,
            RUST if selected else INK,
            selected,
        )
        p.rule(x0, y, x1, y, FINE, 0.5)
        p.rule(x0, y, x, y, col, 1.4 if selected else 1.05)
        p.point(x, y, 2.2, c=col, kind="D" if selected else "o")
        p.text(312, y, f"{risk:.0%}", 8.8, col, True, "right")
    p.point(120, mid, 1.75, QUIET)
    p.trace([(318, start), (322, start), (322, end), (318, end)], BLUE, 0.8)
    p.arrow(322, 50, 333, 50, BLUE, 0.85)
    p.trace([(316, mid), (326, mid), (331, mid + 12)], RUST, 1.0)
    p.arrow(331, mid + 12, 336, mid + 12, RUST, 0.95)

    p.text(341, 36, "Average risk", 9.5, BLUE, True)
    p.text(478, 42, f"{mean:.0%}", 20, BLUE, True, "right")
    p.text(341, 53, "All five cases", 8.7, INK)
    p.text(341, 67, f"Finding present in {n} of {len(cases)}", 8.7, MUTED)
    p.rule(340, 78, 479, 78)
    p.text(341, 96, "Closest case", 9.5, RUST, True)
    p.text(478, 102, f"{cases[closest][0]:.0%}", 20, RUST, True, "right")
    p.text(341, 113, "One example", 8.7, INK)
    p.text(
        341,
        127,
        "Finding " + ("present" if cases[closest][1] else "absent"),
        8.7,
        MUTED,
    )
    p.trace([(471, 151), (364, 151)], TEAL, 0.75)
    p.point(471, 151, r=1.85, c=TEAL, hollow=True)
    p.text(
        267, 151, "Observe a finding and update the cases", 8.3, TEAL, True, "center"
    )
    p.trace([(170, 151), (81, 151), (81, 119)], TEAL, 0.75)
    p.arrow(81, 119, 81, 108, TEAL, 0.75)
    p.write(
        output,
        "hwm-observe",
        "From a partial record to a risk and an illustration",
        dpi,
    )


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
    concept(opts.images, opts.output, opts.dpi)
    replay(opts.images, opts.output, opts.dpi)
    if opts.trajectory:
        clock(opts.images, opts.output, opts.dpi, opts.trajectory)


if __name__ == "__main__":
    main()

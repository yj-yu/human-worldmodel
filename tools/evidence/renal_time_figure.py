"""Original overview of renal rate reconstructions on separate held-out panels."""

import json
from pathlib import Path
from xml.sax.saxutils import escape

HERE = Path(__file__).parent
FILE = HERE / "renal_time.svg"


def render():
    r = json.loads((HERE / "renal_time_results.json").read_text())["main"]
    a = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="774" viewBox="0 0 1080 774" role="img" aria-labelledby="ttl expl">',
        '<title id="ttl">Urinary glucose loss reconstructed for five held-out traces</title>',
        '<desc id="expl">The fitted two-pool model underestimates the first three traces, overestimates the fourth and largely misses the fifth. Rate axes vary by row. Traces end at the last usable observation.</desc>',
        '<rect width="1080" height="774" fill="#f8fbfd"/>',
        '<g font-family="Arial, Helvetica, sans-serif" fill="#162e43">',
    ]

    def label(x, y, s, size=16, anchor="start", bold=400, color="#162e43"):
        a.append(
            f'<text x="{x}" y="{y}" font-size="{size}" text-anchor="{anchor}" font-weight="{bold}" fill="{color}">{escape(str(s))}</text>'
        )

    def line(x, y, w, c="#d8e2ea", thick=1, dashed=False):
        more = ' stroke-dasharray="7 4"' if dashed else ""
        a.append(f'<path d="M{x} {y}h{w}" stroke="{c}" stroke-width="{thick}"{more}/>')

    def marker(x, y):
        a.append(
            f'<circle cx="{x:.2f}" cy="{y:.2f}" r="5.4" stroke="#162e43" stroke-width="2.4" fill="#fff"/>'
        )

    label(31, 42, "How much glucose reaches the collection point?", 28, bold=700)
    label(
        31,
        71,
        "Rate in mg/min · scales vary by row · each fit excludes the person shown",
        17,
        color="#465f77",
    )
    marker(37, 103)
    label(57, 109, "Graph reading")
    red, teal = "#ba4c19", "#007a79"
    line(219, 103, 45, red, 3, True)
    label(275, 109, "Immediate")
    line(410, 103, 45, teal, 4)
    label(467, 109, "Two pools")
    label(1045, 104, "Rate MAE · mg/min", 16, "end", 600)
    label(917, 128, "Immediate", 14, "middle", 600, red)
    label(1008, 128, "Two pools", 14, "middle", 600, teal)
    left = 184
    width = 653
    for j, (v, top) in enumerate(
        zip(r["reconstruction"], (65, 13, 18, 95, 3), strict=True)
    ):
        base = 225 + j * 110
        label(31, base - 49, "Panel " + str(j + 1), 19, bold=700)
        label(31, base - 23, str(len(v["minute"])) + " points", 15, color="#5a7184")
        for g in (0, 0.5, 1):
            y = base - g * 79
            line(left, y, width)
            if g != 0.5:
                label(166, y + 5, int(top * g), 14, "end", 500, "#486278")

        def px(t):
            return left + (t - 5) * width / 55

        def py(q, base=base, top=top):
            return base - q * 79 / top

        for t in (5, 15, 25, 35, 45, 55, 60):
            x = px(t)
            a.append(f'<path d="M{x:.1f} {base}v-79" stroke="#dce5ec"/>')
            if j == 4:
                label(round(x), base + 23, t, 14, "middle", 500, "#486278")
        times = v["minute"]
        for k, c, x, dash in [
            ("instant", red, 917, ' stroke-dasharray="7 4"'),
            ("pools", teal, 1008, ""),
        ]:
            label(x, base - 30, f"{r['abs_by_panel'][k][j]:.2f}", 19, "middle", 700, c)
            points = " ".join(
                f"{px(t):.2f},{py(z):.2f}" for t, z in zip(times, v[k], strict=True)
            )
            a.append(
                f'<polyline points="{points}" stroke="{c}" stroke-width="3.2" fill="none"{dash}/>'
            )
        for t, z in zip(times, v["loss"], strict=True):
            marker(px(t), py(z))
    label(511, 714, "Minutes from the intravenous input", 16, "middle", 600)
    label(
        31,
        752,
        "Graph points adapted from De Gaetano et al. (2014), Figs. 3–4, CC BY 4.0. Lines join reconstructions at those times.",
        15,
        color="#465f77",
    )
    return "\n".join(a + ["</g></svg>", ""])


if __name__ == "__main__":
    FILE.write_text(render())

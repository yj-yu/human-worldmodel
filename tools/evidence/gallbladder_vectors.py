"""Read only the eligible reference groups from four pinned vector graphics.

Opt-in offline research dependency on PyMuPDF. See GALLBLADDER_TRANSFER.md
for the corresponding articles, versions and interpretation.
"""

from __future__ import annotations

import numpy as np

from .gallbladder_digitize import verify

PAPERS = {
    "soup": (
        "3228982",
        "30479d70079f8d57f4ec7366708313cd877813506537aa72933f00a013621c90",
        2,
    ),
    "drink300": (
        "2276219",
        "6eec569bfa00eb4bd77a342fbe89b2923cb056b3df049069d50a02b8e5a8a156",
        7,
    ),
    "solid": (
        "2723919",
        "84f9f8a36ef7f50439598bab0b897bcf27673d3b79f24364a3216a954c252829",
        3,
    ),
    "drink600": (
        "6220792",
        "cbbbad80748ba8f8684654bf19cc48d31e2be2b01276a2440a6d8151756ba748",
        5,
    ),
}
FAT = {"soup": 2.6, "drink300": 13.0, "solid": 21.6, "drink600": 23.7}


def markers(paths, start, stride, n, kind, segments, clock):
    """Select markers by vector object and check shape and time location."""
    coords = []
    for j in range(n):
        v = paths[start + stride * j]
        rect = v["rect"]
        if (
            len(v["items"]) != segments
            or v["items"][0][0] != kind
            or not 1.8 < rect.width < 4.1
            or not 1.8 < rect.height < 4.1
            or v["fill"] is None
        ):
            raise ValueError("Check shape of the baseline markers")
        coords.append([(rect.x0 + rect.x1) / 2, (rect.y0 + rect.y1) / 2])
    x, y = np.array(coords).T
    if not np.allclose(
        clock, np.polyval(np.polyfit(x, clock, 1), x), atol=0.65, rtol=0
    ):
        raise ValueError("Recheck the planned times")
    return y


def load(folder):
    import pymupdf

    data = {}
    for trial, (key, sha, page) in PAPERS.items():
        path = folder / (key + ".pdf")
        verify(path, sha)
        with pymupdf.open(path) as doc:
            a = doc[page - 1].get_drawings()
        if trial == "soup":
            # Chuah Figure 1, placebo squares. Figure 2 stops at 60 min.
            clock = np.arange(-10, 91, 10)
            y = markers(a, 114, 4, 11, "re", 1, clock)
            frame = a[23]["items"][0]
            top, zero = frame[1].y, frame[2].y
            v = (zero - y) / (zero - top) * 20.0
            data[trial] = (clock[1:], 100 * (1 - v[1:] / v[0])[None, :])
        elif trial == "drink300":
            # Di Ciaula Figure 2, lower panel, solid circles. Nonzero y origin.
            clock = np.array([*range(0, 46, 5), 60, 75, 90, 105, 120])
            y = markers(a, 571, 6, 15, "c", 4, clock)
            ticks = [r["rect"].y0 for r in a[559:565]]
            v = np.polyval(np.polyfit(ticks, np.arange(5, 31, 5), 1), y)
            if abs(v[0] - 22) > 0.08:
                raise ValueError("Check mL units")
            v[0] = 22.0
            data[trial] = (clock, 100 * (1 - v / v[0])[None, :])
        elif trial == "solid":
            # Loreno Figure 1 triangles. Table 3 supplies fasting volume.
            clock = np.arange(0, 181, 15)
            y = markers(a, 19, 1, 13, "l", 3, clock)
            ticks = [v[1].y for v in a[0]["items"][:9]]
            v = np.polyval(np.polyfit(ticks, np.arange(0, 41, 5), 1), y)
            if abs(v[0] - 21.9) > 1.2:
                raise ValueError("Check fasting discrepancy")
            # The graphic and the text disagree. Retain the alternate scale.
            data["solidGraphic"] = (clock, 100 * (1 - v / v[0])[None, :])
            v[0] = 21.9
            data[trial] = (clock, 100 * (1 - v / v[0])[None, :])
        else:
            # Nexøe-Larsen Figure 2B, first subpanel only.
            clock = np.array(
                [0, 10, 20, 30, 40, 50, 60, 75, 90, 120, 150, 180, 210, 240]
            )
            y = np.array(
                [
                    markers(a, 339, 2, 14, "c", 4, clock),
                    markers(a, 368, 2, 14, "l", 3, clock),
                ]
            )
            ticks = [(r[1].y0 + r[1].y1) / 2 for r in a[309]["items"]]
            data[trial] = (
                clock,
                np.polyval(np.polyfit(ticks, [80, 60, 40, 20, 0], 1), y),
            )
    return data

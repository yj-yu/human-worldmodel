"""Read the five late-window groups named in EXPOSURE_RELEASE_PLAN.md.

The original regulatory PDFs and independent aggregate curation are
optional downloads kept outside the source tree. No subject files. FDA
coordinates use image indices with origin at the upper left. They were
specified before applying either model to these curves.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

from . import exposure_curated as c

FILES = {
    "seman": (
        "Seman2013_fed_EMP50",
        "4c04e095246a3f3d45bbb9163aa7a2cbd9f0ca415b2729649e2f3e296ac9750c",
    ),
    "macha": (
        "Macha2015a_empagliflozin_EMP10",
        "887267c9323aa9be548edf696680484beb386944689a8348984ac9f298870683",
    ),
    "chen": (
        "Chen2020_Fed_T_EMP10",
        "4eec26bd129de34885f6c008639e4f00cff0418f6046c4cf2ddf76d28f254a99",
    ),
}
NDA = {
    "204629": (
        2014,
        46,
        154,
        1196,
        707,
        "bd76285728edfc1a96e2f9dcbf29d8f0f7b1bb5fb05f5939ea1f70232d9df47d",
    ),
    "206111": (
        2015,
        63,
        214,
        1224,
        1584,
        "762947c0952b15bc0fc980d67d4f5e4c0c5d17f655177976ff45af4647d787a0",
    ),
}
T = (0.33, 0.67, 1.0, 1.5, 2.0, 2.5, 3.0, 4.0, 6.0, 8.0, 10.0, 12.0, 24.0)
# 1245.79 Figure 23, open circles. Registered trial clock with fixed
# horizontal offset. Fit the outline in the immediate area of each center.
F23_X = (
    158.3,
    163.0,
    168.0,
    174.8,
    181.8,
    189.1,
    196.0,
    210.4,
    238.7,
    267.1,
    295.4,
    323.9,
    494.2,
)
F23_Y = (
    314.9,
    257.8,
    229.35,
    219.75,
    214.55,
    215.75,
    216.8,
    222.55,
    243.15,
    259.95,
    275.95,
    292.2,
    356.5,
)
# 1276.5 Figure 4. Green FDC fed triangles, manual vertical readings
# rounded to the nearest pixel. Earliest 20 and 40 minute markers crowded.
F4_X = (327, 332, 337, 343, 348, 358, 378, 398, 419, 439, 561)
F4_Y = (1040, 1006, 973, 962, 948, 937, 974, 1005, 1028, 1046, 1093)


def resources():
    for name, sha in FILES.values():
        k = name + ".tsv"
        yield k, c.BASE + name.split("_")[0] + "/datasets/" + k, sha
    for nda, (year, _, _, _, _, sha) in NDA.items():
        filename = nda + "Orig1s000ClinPharmR.pdf"
        yield (
            filename,
            "https://www.accessdata.fda.gov/drugsatfda_docs/nda/"
            + str(year)
            + "/"
            + filename,
            sha,
        )


def fetch(folder):
    c.fetch(folder, (r for r in resources() if r[0].endswith(".tsv")))
    fetch_pdfs(folder, (r for r in resources() if r[0].endswith(".pdf")))


def fetch_pdfs(folder, inventory):
    from urllib.request import Request, urlopen

    folder = folder.resolve()
    if folder.is_relative_to(c.ROOT):
        raise ValueError("External folder only")
    folder.mkdir(exist_ok=True, parents=True, mode=0o700)
    for f, url, sha in inventory:
        if (
            not f.endswith(".pdf")
            or Path(f).name != f
            or not url.startswith("https://www.accessdata.fda.gov/")
        ):
            raise ValueError("Require FDA review")
        path = folder / f
        if path.is_symlink():
            raise ValueError("Refusing symbolic link")
        if path.exists():
            c.check(path.read_bytes(), sha)
            continue
        req = Request(
            url, headers={"User-Agent": "human-worldmodel/1.0 academic comparison"}
        )
        with urlopen(req, timeout=90) as s:
            if not s.url.startswith("https://"):
                raise ValueError("Expected HTTPS")
            b = s.read(55000000)
        c.check(b, sha)
        with path.open("xb") as h:
            h.write(b)


def graphic(folder, nda):
    _, page, obj, width, height, digest = NDA[nda]
    return figure(
        folder / (nda + "Orig1s000ClinPharmR.pdf"), digest, page, obj, width, height
    )


def figure(path, digest, page, obj, width, height):
    import pymupdf

    b = path.read_bytes()
    c.check(b, digest)
    with pymupdf.open(stream=b, filetype="pdf") as document:
        if obj not in [v[0] for v in document[page - 1].get_images()]:
            raise ValueError("Unknown FDA figure")
        image = pymupdf.Pixmap(document, obj)
        if (image.width, image.height) != (width, height):
            raise ValueError("Registration error")
        return (
            np.frombuffer(image.samples, dtype=np.uint8)
            .reshape(height, width, image.n)
            .astype(float)
        )


def ring(lum, cx, cy):
    """Contrast of a hollow circle over inner and outer annuli."""
    i, j = int(cy), int(cx)
    window = lum[i - 11 : i + 12, j - 11 : j + 12]
    yy, xx = np.indices(window.shape)
    radius = np.hypot(xx + j - 11 - cx, yy + i - 11 - cy)

    def level(r):
        w = np.exp(-0.5 * ((radius - r) / 0.73) ** 2)
        return np.sum(w * window) / w.sum()

    return (level(4.4) + level(8.1)) / 2 - level(6.3)


def verify(folder):
    a = graphic(folder, "204629").mean(axis=2)
    t = np.array(T)
    if np.max(abs((np.array(F23_X) - 153.6) * 72 / 1021.5 - t)) > 0.06:
        raise ValueError("Check timing offset")
    for x, y in zip(F23_X, F23_Y, strict=True):
        if (
            ring(a, x, y) < 28
            or max(ring(a, x, y + i) for i in np.arange(-3, 3.1, 0.1))
            > ring(a, x, y) + 1
        ):
            raise ValueError("Open marker registration")
    a = graphic(folder, "206111")
    if np.max(abs((np.array(F4_X) - 317.2) / 10.14 - t[2:])) > 0.06:
        raise ValueError("Check combination clock")
    g = a[:, :, 1] - a[:, :, 2]
    if any(
        (g[y - 4 : y + 5, x - 4 : x + 5] > 46).sum() < 24
        for x, y in zip(F4_X, F4_Y, strict=True)
    ):
        raise ValueError("Green marker registration")


def read_figure(nda, shift=None):
    if nda == "204629":
        y = np.array(F23_Y, dtype=float)
        t = T
    elif nda == "206111":
        y = np.array(F4_Y, dtype=float)
        t = T[2:]
    else:
        raise ValueError("Unknown study")
    if shift is not None:
        if len(shift) != 4 or not np.isfinite(shift).all() or max(map(abs, shift)) > 5:
            raise ValueError("Reading sensitivity")
        y += np.array(
            [
                shift[(1, 2, 4).index(h)]
                if h in (1, 2, 4)
                else shift[3]
                if h > 4
                else 0
                for h in t
            ]
        )
    nm = 10 ** ((566.5 - y) / 132.36) if nda == "204629" else (1112.0 - y) / 0.81
    return dict(zip(t, (float(x * c.m.NM) for x in nm), strict=True))


def study(folder):
    verify(folder)

    def profile(k):
        return c.read_profile(folder, *FILES[k])

    return {
        "tablet": (read_figure("204629"), 25, 1),
        "seman": (profile("seman"), 50, 1),
        "macha": (profile("macha"), 10, 5),
        "fixed": (read_figure("206111"), 12.5, 1),
        "chen": (profile("chen"), 10, 1),
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--fetch", action="store_true")
    a = p.parse_args()
    if a.fetch:
        fetch(a.folder)
    for group, (values, mg, n) in study(a.folder).items():
        print(
            group,
            mg,
            n,
            len(values),
            [round(values[k], 1) for k in (1, 2, 4)],
            round(max(values.values()), 1),
        )

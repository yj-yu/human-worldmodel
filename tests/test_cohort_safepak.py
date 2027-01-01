"""Synthetic tests. No study data or workbook library required."""

from __future__ import annotations

import copy
import hashlib
import json
from zipfile import ZipFile

import numpy as np
import pytest

from human_worldmodel.trials import response
from tools.evidence import cohort_safepak as sp


class Synthetic:
    def __init__(self):
        self.opened = set()
        self.cols = {
            0: ["Female", "Male"],
            2: [42, 60],
            6: [25, 30],
            20: [8, 8.5],
            31: [67, 100],
            35: ["Yes", "Yes"],
            36: ["Yes", "Yes"],
            37: list(sp.ARMS),
            43: ["Ex-Smoker", "Smoker"],
            44: [2, 15],
            69: [138, 171],
            83: ["Yes", "No"],
            84: ["Yes", "Yes"],
            85: ["No", "Yes"],
            86: ["No", "No"],
        }

    def cell_value(self, row, i):
        assert row == 0
        return sp.BASELINE[i]

    def col_values(self, k, start):
        assert start == 1
        self.opened.add(k)
        return self.cols[k] * 60


def test_baseline_is_a_whitelist():
    t = Synthetic()
    q = sp.baseline(t)
    assert t.opened == set(t.cols)
    assert q["female"][0] and not q["active"][0]
    assert q["active"][1] and q["age"][1] == 60
    assert q["smoking"][:2].tolist() == [1, 2]
    assert sp.supported(q).all()
    assert sp.lock(q)["supported"] == 120
    t.cols[37][0] = "?"
    with pytest.raises(ValueError, match="Unknown code"):
        sp.baseline(t)
    t.cols[37] = list(sp.ARMS)
    t.cols[44][0] = np.nan
    with pytest.raises(ValueError, match="Non-numeric"):
        sp.baseline(t)


def test_domain_exclusion_never_clips():
    x = sp.baseline(Synthetic())
    x["egfr"][:2] = [135, 136]
    x["fpg"][2:6] = [75, 260, 74.9, 261]
    x["duration"][6:8] = [22, 40.5]
    mask = sp.supported(x)
    assert np.where(~mask)[0].tolist() == [1, 4, 5, 7]
    with pytest.raises(ValueError, match="Unsupported"):
        sp.variants(x)
    assert sp.lock(x)["supported"] == 116


def test_mixture_is_average_of_responses_and_has_no_assignment_input():
    x = sp.baseline(Synthetic())
    y = sp.variants(x)
    for i, bg in enumerate(["metformin+su", "none"]):
        row = response.profile(
            age=int(x["age"][i]),
            female=x["female"][i],
            **{k: x[k][i] for k in response.LIMITS if k != "age"},
        )
        p = response.parameters(row, smoking=["former", "current"][i], background=bg)
        for w in [12, 24]:
            summed = np.zeros(2)
            for k, mg in (("ten", 10), ("twenty_five", 25)):
                v = response.response(p, mg, w)
                z = [v["delta_a1c"][0], v["delta_fpg"][0]]
                np.testing.assert_allclose(y[k][w][i], z)
                summed += z
            np.testing.assert_allclose(y["equal"][w][i], summed / 2)
    reduced = copy.copy(x)
    for k in ("active", "dpp4", "insulin"):
        del reduced[k]
    for name, value in sp.variants(reduced).items():
        for w in sp.WEEKS:
            np.testing.assert_array_equal(value[w], y[name][w])


def test_archive_digest_and_aggregate_only_output(tmp_path, monkeypatch):
    f = tmp_path / "source.xls"
    f.write_bytes(b"synthetic")
    monkeypatch.setattr(sp, "SIZE", f.stat().st_size)
    with pytest.raises(ValueError, match="pinned"):
        sp.verified(f)
    monkeypatch.setattr(sp, "SHA", hashlib.sha256(f.read_bytes()).hexdigest())
    z = tmp_path / "archive.zip"
    with ZipFile(z, "w") as a:
        a.write(f, "nested/source.xls")
    assert sp.verified(z) == f.read_bytes()
    with ZipFile(z, "a") as a:
        a.write(f, "also.xls")
    with pytest.raises(ValueError, match="one SAFE"):
        sp.verified(z)
    monkeypatch.setattr(sp, "ROOT", tmp_path)
    with pytest.raises(ValueError, match="outside"):
        sp.verified(f)
    doc = json.loads(sp.LOCK.read_bytes())
    assert doc["n"] == 244 and doc["supported"] == 214
    assert doc["predictions"]["equal"]["24"]["a1c"] == pytest.approx(-0.609921)
    for s in doc["splits"].values():
        assert 30 <= s["n"] <= 184
        assert s["gradient"] == pytest.approx(s["yes"] - s["no"], abs=2e-7)
        assert (s["n"] * s["yes"] + (214 - s["n"]) * s["no"]) / 214 == pytest.approx(
            -0.609921, abs=2e-7
        )
    assert "[" not in sp.LOCK.read_text()

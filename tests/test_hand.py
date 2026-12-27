"""Cross-check the offline hand rig, manuscript and public motion curves."""

import base64
import re
import subprocess
from pathlib import Path

import numpy as np

from tools.evidence import hand_paper as draft


def test_rigid_chains_and_deformed_tissues_share_glove_time():
    subprocess.run(
        ["node", str(Path(__file__).with_name("world_hand.cjs"))],
        check=True,
        timeout=75,
    )


def test_hand_draft_matches_both_releases_and_keeps_predictions_disabled():
    body = draft.PAPER.read_text(encoding="utf-8")
    assert draft.render() == body
    assert "default-src 'none'" in body and "noindex" in body
    assert not re.search(
        r"""<(script|object|embed|form|base|iframe|link)\b|\s(?:on\w+|src|srcset)=""",
        body,
        re.IGNORECASE,
    )
    docs = re.findall(r'<article lang="(?:ko|en)">(.*?)</article>', body, re.DOTALL)
    assert len(docs) == 2
    audit, study, src = draft.load()
    assert not src["accepted"]
    for edition in docs:
        assert edition.count("<section>") == 4
        assert edition.count("<table>") == 4
        assert "../#world/hand/b14" in edition
        assert "10.6084/m9.figshare.23502060.v1" in edition
        assert f"{audit['counts']['test_frames']:,}" in edition
        assert f"{audit['channels'][20]['negative_offset']:,}" in edition
        assert draft.num(study["horizons"]["20"]["mae"]["one_more"], 3) in edition
        lines = re.findall(
            r'<polyline data-code="(B1[34])" data-channel="(2[13])"[^>]*points="([^"]+)"',
            edition,
        )
        assert len(lines) == 4
        for key, channel, points in lines:
            g = src["gestures"][key]
            mean = np.frombuffer(base64.b64decode(g["curve"]), dtype="<i2").reshape(
                -1, 3, 24
            )[:, 0, int(channel) - 1]
            coords = np.array(
                [[float(v) for v in item.split(",")] for item in points.split()]
            )
            np.testing.assert_allclose(
                coords[:, 1], 66 - 1.19 * mean / 100, atol=0.0051
            )
            t = np.minimum(np.arange(len(mean)) * 3, 197) / 39.6
            np.testing.assert_allclose(coords[:, 0], 38 + 56 * t, atol=0.0051)

"""The optional browser student must match the frozen scores without PyTorch."""

import json
from pathlib import Path

import pytest

from tools.evidence import export_home_forecast as F


def test_home_forecast_matches_scored_weights_and_release_gates():
    assert F.ASSET.read_text(encoding="utf-8") == F.build()
    assert F.passed(97, 100, 0.01, 4, 8)
    assert not F.passed(96, 100, 0.01, 4, 8)
    assert not F.passed(97, 100, 0.011, 4, 8)
    assert not F.passed(97, 100, 0.01, 4, 7)


@pytest.mark.parametrize("which", ["fit", "ordinary", "public"])
def test_home_forecast_rejects_obsolete_release_flags(monkeypatch, tmp_path, which):
    original: Path = F.HERE
    for name in ("fit", "results", "release"):
        file = f"home_forecast_{name}.json"
        (tmp_path / file).write_bytes((original / file).read_bytes())
    monkeypatch.setattr(F, "HERE", tmp_path)
    if which == "fit":
        with (tmp_path / "home_forecast_fit.json").open("ab") as output:
            output.write(b" ")
    else:
        report = "release" if which == "public" else "results"
        path = tmp_path / f"home_forecast_{report}.json"
        data = json.loads(path.read_bytes())
        if which == "public":
            data["public"]["same"] = 0
        else:
            data["ordinary"]["summary"]["gru_rest"]["mean_regret"] = 0.02
        path.write_text(json.dumps(data), encoding="utf-8")
    with pytest.raises(ValueError, match="different fit|decision"):
        F.build()

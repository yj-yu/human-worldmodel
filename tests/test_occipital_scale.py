"""Geometry of the post hoc discrepancy under input-axis stress."""

from fractions import Fraction as Q
import json

import numpy as np
import pytest

from tools.evidence import occipital_scale as opt
from tools.evidence import occipital_score as score


def test_absolute_error_vertices_capture_every_change_of_slope():
    y = [Q(7), Q(9), Q(6)]
    r = [Q(1), Q(2), Q(0)]
    i = [Q(2), Q(1), Q(-2)]
    vertices, roots = opt.exact_curve(y, r, i)
    xs = [x for x, v in vertices]
    assert xs == [Q(1), Q(7, 2), Q(9, 2), Q(7), Q(9), Q(10)]

    def error(x):
        return sum(abs(x * a - c) - abs(x * b - c) for a, b, c in zip(r, i, y)) / 3

    for (x, b), (z, d) in zip(vertices, vertices[1:]):
        assert b == error(x)
        assert error((2 * x + z) / 3) == (2 * b + d) / 3
        assert (b * d < 0) == any(x < a < z for a in roots)
    assert all(error(a) == 0 for a in roots)
    matrices = [np.asarray([t], dtype=float) for t in (y, r, i)]
    assert opt.draw_min(*matrices)[0] == pytest.approx(float(min(v for x, v in vertices)))
    assert opt.exact_curve([Q(8)], [Q(1)], [Q(3)])[1] == [Q(4)]
    with pytest.raises(ValueError):
        opt.exact_curve(y, r, [])


def test_exact_post_hoc_envelope_has_no_interior_win_on_matched_mean_windows():
    doc = opt.calculate()
    assert json.loads(opt.OUT.read_text(encoding="utf8")) == doc
    frozen = json.loads(score.RESULTS.read_text(encoding="utf8"))
    for clock, cases in doc["clock"].items():
        for scheme, entry in cases["paired"].items():
            vertices = np.array(entry["vertices"])
            assert np.all(np.diff(vertices[:, 0]) > 0)
            assert entry["minimum"][1] == min(vertices[:, 1])
            assert entry["maximum"][1] == max(vertices[:, 1])
            for scale, point in (("printed", vertices[0]), ("times10", vertices[-1])):
                assert point[0] == (1 if scale == "printed" else 10)
                assert point[1] == pytest.approx(
                    frozen["clock"][clock]["paired"][scheme][scale]["contrast"], abs=6e-9
                )
    for k in (*score.VISITS, "paired"):
        windows = doc["clock"]["windows"][k]
        for scheme in ("ticks", "first", "split"):
            assert windows[scheme]["strictly_positive"] and not windows[scheme]["zeros"]
            assert windows[scheme]["minimum"][0] == 1
        assert not windows["ordinal"]["strictly_positive"]
    paired = doc["clock"]["windows"]["paired"]
    assert paired["ordinal"]["zeros"] == pytest.approx([5.7086169, 9.2669102])
    assert doc["clock"]["endpoints"]["paired"]["ticks"]["zeros"] == pytest.approx([6.2141183, 8.4184171])
    sensitivity = doc["sensitivity"]
    assert sensitivity["minimumContrast"]["windows"]["independent_visit_minima"]["negative"] == 0
    assert sensitivity["minimumContrast"]["windows"]["independent_visit_minima"]["min"] > 0
    assert sensitivity["minimumContrast"]["endpoints"]["ticks"]["negative"] == sensitivity["draws"]

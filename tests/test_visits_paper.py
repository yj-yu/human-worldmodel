"""The same 21 case/method combinations work offline in either language."""

from html.parser import HTMLParser

import numpy as np
import pytest

from tools.evidence import visits_paper as p


class Labels(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.labels = []
        self.forms = set()
        self.checked = set()
        self.models = []

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if "id" in attributes:
            assert attributes["id"] not in self.ids
            self.ids.add(attributes["id"])
        if tag == "input":
            self.forms.add(attributes["name"])
            if "checked" in attributes:
                assert attributes["name"] not in self.checked
                self.checked.add(attributes["name"])
        if tag == "label":
            self.labels.append(attributes["for"])
        if "data-model" in attributes:
            self.models.append(attributes["data-model"])


def test_paper_contains_both_labelled_explorers_and_no_script():
    html = p.PAGE.read_text(encoding="utf-8")
    assert html == p.render()
    assert "<script" not in html and "default-src 'none'" in html
    labels = Labels()
    labels.feed(html)
    assert set(labels.labels) <= labels.ids
    assert labels.checked == labels.forms and len(labels.forms) == 13
    assert len(labels.models) == 42
    assert 'href="visits.html"' in p.PAGE.with_name("index.html").read_text(encoding="utf8")
    for language in ("en", "ko"):
        article = html.split(f'<article lang="{language}">', 1)[1].split("</article>", 1)[0]
        assert article.count("<section id=") == 9
        assert "09 / 09" in article and "10.15125/bath-00608" in article
        assert "10.1152/ajpendo.00163.2018" in article
        assert p.PLAN in article and p.SCORE in article
        assert article.count('class="case"') == 5 and article.count("data-model=") == 21
        assert article.count('role="img"') == 46
        assert all(
            f'href="{url}"' in article
            for url in ("../#world/label", "../#world/jets/body", "./residence.html")
        )
        for task in p.TASKS:
            models = p.LEVELS if task in ("BR", "BE", "FE") else p.DIFFERENCES
            for m in models:
                assert f'id="{language}-{task}-{m}"' in article
    for k in (*p.TASKS, *p.LEVELS, "zero"):
        assert f'.switch[value="{k}"]:checked~' in html


def test_balanced_folds_force_the_same_mean_but_not_the_same_errors():
    r = p.load()
    for row in r["histories"].values():
        for key in ("mean", "transfer"):
            assert p.gap(row, key) == pytest.approx(0, abs=1e-9)
        assert row["mae"]["mean"] > row["mae"]["transfer"]
        assert p.gap(row, "copy") > p.gap(row, "learned")
        assert row["mae"]["copy"] < row["mae"]["learned"]
    assert p.gap(r["histories"]["BE"], "copy") == pytest.approx(0.3322, abs=5e-5)
    assert p.gap(r["histories"]["BE"], "learned") == pytest.approx(0.0064, abs=5e-5)
    for row in r["contrasts"].values():
        assert p.gap(row, "mean") == pytest.approx(0, abs=1e-9)
        assert row["mae"]["zero"] < row["mae"]["mean"]


@pytest.mark.parametrize("n", [3, 5, 12, 57])
def test_identity_holds_for_any_fixed_coefficient_on_balanced_panels(n):
    rng = np.random.default_rng(213)
    x, y = rng.normal(size=(2, n, 12))

    def leave_mean(z):
        return np.stack([np.delete(z, k, axis=0).mean(axis=0) for k in range(n)])

    mu = leave_mean(y)
    dx = x - leave_mean(x)
    for w in (0, 0.32, 1, 3, -1):
        pred = mu + w * dx
        np.testing.assert_allclose(pred.mean(axis=0), y.mean(axis=0), atol=1e-12)
        difference = y - w * x
        deviations = difference - difference.mean(axis=0)
        np.testing.assert_allclose(y - pred, n * deviations / (n - 1), atol=1e-12)
    # Each fold choosing its own slope need not preserve the mean.
    assert np.max(abs((mu + dx * rng.random((n, 1))).mean(axis=0) - y.mean(axis=0))) > 1e-5

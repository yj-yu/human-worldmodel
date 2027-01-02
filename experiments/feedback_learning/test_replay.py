# SPDX-License-Identifier: MIT
"""No scorer access when the public pre-outcome prediction report is absent or differs."""

from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import numpy as np

import aggregate
import replay


def test_closed():
    with TemporaryDirectory() as folder:
        root = Path(folder)
        frozen = root / "forecast.json"
        with (
            patch("aggregate.reference", return_value=frozen),
            patch("replay.locked_forecast") as fn,
            patch("records.outcomes") as outcome,
        ):
            with np.testing.assert_raises_regex(ValueError, "lock missing"):
                replay.score(root, root, root)
            fn.assert_not_called()
            frozen.write_text("different")
            fn.side_effect = lambda *args: aggregate.emit("forecast", {}, args[2])
            with np.testing.assert_raises_regex(ValueError, "Different forecast"):
                replay.score(root, root, root)
            fn.assert_called_once_with(root, root, None)
            outcome.assert_not_called()
            assert frozen.read_text() == "different"


def test_numeric_lock():
    with TemporaryDirectory() as folder:
        root = Path(folder)
        aggregate.emit("artifact", {"n": 123}, root)
        with patch("aggregate.reference", return_value=root / "artifact.json"):
            aggregate.emit("artifact", {"n": 123})
            with np.testing.assert_raises(ValueError):
                aggregate.emit("artifact", {"n": 124})
            with np.testing.assert_raises(FileExistsError):
                aggregate.emit("artifact", {"n": 123}, root)

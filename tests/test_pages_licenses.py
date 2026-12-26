"""Pages may recover a missing upstream notice only with identical content."""

import hashlib
import subprocess

import pytest

from tools.pages import language


@pytest.mark.parametrize(
    "responses,valid",
    [
        ([b"notice"], True),
        ([None, b"notice"], True),
        ([b"changed"], False),
        ([None, b"changed"], False),
    ],
)
def test_language_license_transport_and_integrity(monkeypatch, responses, valid):
    attempted = []

    def retrieve(command, *, check, stdout):
        assert check and stdout == subprocess.PIPE
        attempted.append(command[-1])
        result = responses[len(attempted) - 1]
        if result is None:
            raise subprocess.CalledProcessError(22, command)
        return subprocess.CompletedProcess(command, 0, result)

    monkeypatch.setattr(subprocess, "run", retrieve)
    args = ("org/pkg", "v1", "LICENSE", hashlib.sha256(b"notice").hexdigest())
    if valid:
        assert language.notice(*args) == b"notice"
    else:
        with pytest.raises(ValueError, match="digest mismatch"):
            language.notice(*args)
    assert attempted == [
        "https://raw.githubusercontent.com/org/pkg/v1/LICENSE",
        "https://cdn.jsdelivr.net/gh/org/pkg@v1/LICENSE",
    ][: len(responses)]

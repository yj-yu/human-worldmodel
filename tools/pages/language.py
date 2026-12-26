"""Prepare the optional E5 download. No installers or third-party build scripts.

Inputs are public MIT/Apache model and runtime distributions. Only allowlisted,
digest-verified files are included. This is run for Pages, never on app launch.
"""

from __future__ import annotations

import hashlib
import io
import subprocess
import tarfile
from base64 import b64decode
from pathlib import Path

MODEL = "https://huggingface.co/intfloat/multilingual-e5-small/resolve/614241f622f53c4eeff9890bdc4f31cfecc418b3/"
ORT = "microsoft/onnxruntime", "v1.23.2"
PACK_SHA256 = "50c169988826e03c68c3310e4ea8bb5a4bef72803484926a80678393cef43029"
PART = 32 * 1024 * 1024


def download(url: str, sha256: str = "") -> bytes:
    payload = subprocess.run(
        ["curl", "--fail", "--silent", "--show-error", "--location", "--proto", "=https",
         "--proto-redir", "=https", "--retry", "3", "--max-time", "240", url],
        check=True, stdout=subprocess.PIPE,
    ).stdout
    if sha256 and hashlib.sha256(payload).hexdigest() != sha256:
        raise ValueError(f"Source digest mismatch for {url}")
    return payload


def notice(repo: str, ref: str, name: str, sha256: str) -> bytes:
    """Only public license files have a second source, with the same digest."""
    try:
        return download(f"https://raw.githubusercontent.com/{repo}/{ref}/{name}", sha256)
    except subprocess.CalledProcessError:
        # Transient transport failures may outlast curl's retries. A digest
        # mismatch on either host is fatal and never selects a different file.
        return download(f"https://cdn.jsdelivr.net/gh/{repo}@{ref}/{name}", sha256)


def library(archive: str, integrity: str, *members: str) -> list[bytes]:
    data = download(f"https://registry.npmjs.org/{archive}.tgz")
    if hashlib.sha512(data).digest() != b64decode(integrity):
        raise ValueError(f"NPM integrity mismatch for {archive}")
    results = []
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as package:
        for member in members:
            info = package.getmember("package/" + member)
            if not info.isfile():
                raise ValueError(f"Expected regular file for {member}")
            results.append(package.extractfile(info).read())
    return results


def assemble() -> bytes:
    runtime, wasm = library(
        "onnxruntime-web/-/onnxruntime-web-1.23.2",
        "T09JUtMn+CZLk3mFwqiH0lgQf+4S7+oYHHtk6uhaYAAJI95bTcKi5bOOZYwORXfS/RLZCjDDEXGWIuOCAFlEjg==",
        "dist/ort.wasm.bundle.min.mjs", "dist/ort-wasm-simd-threaded.wasm",
    )
    tokenizer, apache = library(
        "@huggingface/tokenizers/-/tokenizers-0.2.0",
        "LidMHe1FpcSYH4vcSjXooda34pC0M8m1gmDOv7SQi6Iv+ib1zX7J3sHBCC9/3FPCkn2k1b55FneVqMRxrr99pg==",
        "dist/tokenizers.min.mjs", "LICENSE",
    )
    notices = b"\n\n".join([
        b"Human Worldmodel | Optional local language pack 1",
        b"Multilingual E5 Small (MIT). Liang Wang et al. (2024). https://huggingface.co/intfloat/multilingual-e5-small",
        notice("microsoft/unilm", "0e31c7c09737df491e7ff74ded19614b884c52b4", "LICENSE",
               "904dc4d8749877f1dba1cda48200d2462dccbeb7c134d5e4ef6fa75e0198c8fe"),
        b"Hugging Face tokenizers.js 0.2.0. https://github.com/huggingface/tokenizers.js", apache,
        b"ONNX Runtime Web 1.23.2. https://github.com/microsoft/onnxruntime",
        notice(*ORT, "LICENSE", "2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c"),
        notice(*ORT, "ThirdPartyNotices.txt", "e9e90971a8e75a9a8ac0c6412e29c1202d079998389915aa485f46c816c3b4cc"),
    ])
    vocabulary = download(MODEL + "tokenizer.json", "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39")
    weights = download(MODEL + "onnx/model_qint8_avx512_vnni.onnx",
                       "dd476dd0c2514e9b9be83aeb3853fac0763e0bdf4a71645407587d77c48a2d88")
    # Layout and byte sizes are pinned a second time by hwm_language.js.
    return b"".join([runtime, tokenizer, wasm, vocabulary, weights, notices])


def publish(assets: Path, cached: Path | None = None) -> None:
    pack = cached.read_bytes() if cached else assemble()
    if hashlib.sha256(pack).hexdigest() != PACK_SHA256:
        raise ValueError("Language pack digest mismatch")
    folder = assets / f"e5-{PACK_SHA256[:16]}"
    folder.mkdir()
    for i in range(0, len(pack), PART):
        (folder / f"{i // PART}.bin").write_bytes(pack[i:i + PART])
    print(f"Prepared optional E5 pack ({len(pack)} bytes)")

# SPDX-License-Identifier: MIT
"""Acquire the pinned public model files for an optional, offline experiment.

This command takes no clinical inputs. It reuses the project's pack builder
and verifies all model and runtime bytes before allowing offline inference.
"""

from __future__ import annotations

import argparse
import hashlib
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
MINI = (
    "https://huggingface.co/sentence-transformers/"
    "paraphrase-multilingual-MiniLM-L12-v2/resolve/"
    "e8f8c211226b894fcb81acc59f3b34ba3efd5f42/"
)
PACK = "50c169988826e03c68c3310e4ea8bb5a4bef72803484926a80678393cef43029"
GLUE = "90a557d15c02bac4504d95b67f431d8594635ed2a0a62a7f2cd83d090ff91d3e"
MODELS = {
    "mini-model.onnx": (
        "onnx/model.onnx",
        "10f7a088420252b26caf819236ca2c9d2987afd0fc06fec7553b542a5655a05a",
    ),
    "mini-tokenizer.json": (
        "tokenizer.json",
        "2c3387be76557bd40970cec13153b3bbf80407865484b209e655e5e4729076b8",
    ),
}


def verify(path, expected):
    if not path.is_file():
        raise FileNotFoundError(
            f"Missing {path}. Use --download to fetch missing inputs."
        )
    with path.open("rb") as stream:
        actual = hashlib.file_digest(stream, "sha256").hexdigest()
    if actual != expected:
        raise ValueError(f"Refusing unrecognized file {path}")
    print("Verified", path.name, actual, flush=True)


def prepare(directory, pack=None, *, download=False, full=False, only_e5=False):
    folder = directory.resolve()
    if folder == ROOT or ROOT in folder.parents:
        raise ValueError("Keep models and intermediates outside the repository")
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    if download:
        sys.path.insert(0, str(ROOT))
        from tools.pages import language

        if language.PACK_SHA256 != PACK:
            raise ValueError("Use the pinned checkout for this pack")

    def get(name, expected, source):
        path = folder / name
        if not path.exists() and download:
            print("Fetching", name, flush=True)
            raw = source()
            if hashlib.sha256(raw).hexdigest() != expected:
                raise ValueError(f"Digest mismatch in {name}")
            with path.open("xb") as stream:
                stream.write(raw)
        verify(path, expected)

    if pack is None:
        get("e5.hwml", PACK, lambda: language.assemble())
    else:
        verify(pack, PACK)
    get(
        "ort-wasm-simd-threaded.mjs",
        GLUE,
        lambda: language.library(
            "onnxruntime-web/-/onnxruntime-web-1.23.2",
            "T09JUtMn+CZLk3mFwqiH0lgQf+4S7+oYHHtk6uhaYAAJI95bTcKi5bOOZYwORXfS/RLZCjDDEXGWIuOCAFlEjg==",
            "dist/ort-wasm-simd-threaded.mjs",
        )[0],
    )
    if full:
        url = "https://huggingface.co/intfloat/multilingual-e5-small/resolve/614241f622f53c4eeff9890bdc4f31cfecc418b3/onnx/model.onnx"
        digest = "ca456c06b3a9505ddfd9131408916dd79290368331e7d76bb621f1cba6bc8665"
        get("e5-float.onnx", digest, lambda: language.download(url, digest))
    if only_e5:
        return
    for name, (public, expected) in MODELS.items():
        get(
            name,
            expected,
            lambda url=MINI + public, h=expected: language.download(url, h),
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--pack", type=Path, help="existing project E5 pack")
    parser.add_argument(
        "--download", action="store_true", help="fetch missing public files"
    )
    parser.add_argument(
        "--full", action="store_true", help="include the separate float E5 export"
    )
    parser.add_argument(
        "--only-e5", action="store_true", help="skip the MiniLM model and tokenizer"
    )
    args = parser.parse_args()
    prepare(
        args.folder,
        args.pack,
        download=args.download,
        full=args.full,
        only_e5=args.only_e5,
    )

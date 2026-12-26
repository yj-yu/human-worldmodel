# Optional on-device scenario matching

The Korean and English scenario grammar works without downloads. An optional multilingual language encoder can suggest missing activities for expressions such as “페달을 40분 밟았어”. It is an embedding model, not a chat assistant. It never generates physiological measurements or clinical advice. Inputs remain local.

## Model and redistribution

- [Multilingual E5 Small](https://huggingface.co/intfloat/multilingual-e5-small) from Wang et al., [Multilingual E5 Text Embeddings](https://arxiv.org/abs/2402.05672), MIT. We use the original repository's quantized ONNX and tokenizer JSON at revision `614241f622f53c4eeff9890bdc4f31cfecc418b3`.
- [ONNX Runtime Web](https://github.com/microsoft/onnxruntime/tree/v1.23.2) 1.23.2, MIT. The WebAssembly backend runs in a dedicated worker.
- [Hugging Face tokenizers.js](https://github.com/huggingface/tokenizers.js) 0.2.0, Apache-2.0.
- All applicable notices including the runtime's dependency notices are appended to the portable pack. The model panel makes them available after load.

## Reproduction and trust boundary

Building the Pages artifact with `python tools/pages/build.py OUTPUT --with-language` fetches pinned files and verifies the source digests, NPM integrity hashes and the final package digest. A pre-built pack can be supplied with `--pack PATH`. The plain offline build and tests do not fetch model assets. If GitHub cannot serve a license or notice after retries, the Pages builder tries the same revision on jsDelivr. Any digest mismatch fails the build. This fallback only applies to the three notices at build time.

The pack consists of the two unmodified JS modules, WebAssembly, vocabulary, model and notices, concatenated in that order. Total 147,781,038 bytes. SHA-256 `50c169988826e03c68c3310e4ea8bb5a4bef72803484926a80678393cef43029`. The Pages site splits the pack into 32 MiB or smaller files. No request for it happens before the user chooses to download. The site uses its own origin only. A user may also load the exact portable file in a standalone studio. Other files are rejected before any import, including a cached pack that fails verification.

The worker mean-pools and normalizes sentence vectors with the E5 query prefix. It retrieves the closest of a small set of Korean and English examples. A minimum cosine similarity and margin over other labels, including a catch-all category, can veto a match. They are heuristic filters, not probability estimates. The original parser still validates units, quantities, clocks, overlap and limits. The UI asks the user to review semantic suggestions before applying them.

Only the verified pack can be saved to IndexedDB. If browser storage is unavailable the model can be used in memory for the current session. Unload to release the worker or delete the saved copy. HTTPS or another secure context, browser support for WebAssembly SIMD and sufficient free memory are required. The model is optional on devices without these capabilities.

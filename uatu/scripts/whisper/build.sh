#!/bin/bash
# Reconstruit extension/lib/whisper/worker.js et y copie le moteur ONNX. Inutile pour installer Uatu : à relancer
# seulement après un changement de worker.src.js ou de version. Demande Node et npm.
set -euo pipefail
cd "$(dirname "$0")"
OUT="${1:-../../extension/lib/whisper}"
npm ci --no-audit --no-fund --ignore-scripts
node_modules/.bin/esbuild worker.src.js --bundle --minify --format=esm --target=safari17 --legal-comments=none \
  --alias:@huggingface/transformers=./node_modules/@huggingface/transformers/dist/transformers.web.js \
  --alias:onnxruntime-web/webgpu=./node_modules/onnxruntime-web/dist/ort.webgpu.bundle.min.mjs \
  --define:process.env.NODE_ENV='"production"' --outfile="$OUT/worker.js"
cp node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm "$OUT/"
ls -la "$OUT"

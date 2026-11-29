# model-tools (빌드 타임 전용)

운영 환경에 두지 않는다. 결과물은 `artifacts/`(git 제외)에 생긴다.

```bash
cd model-tools
uv venv --python 3.11 .venv && uv pip install --python .venv/bin/python -r requirements.txt
.venv/bin/python -c "from huggingface_hub import snapshot_download; snapshot_download('skt/kogpt2-base-v2', local_dir='.cache/kogpt2-base-v2', allow_patterns=['config.json','pytorch_model.bin','tokenizer.json','*.md'])"
.venv/bin/python export_onnx.py          # FP32 ONNX + tokenizer_config.json
.venv/bin/python verify_onnx.py          # FP32 vs PyTorch < 1e-3 → artifacts/VERIFY.md
.venv/bin/python quantize.py             # 후보 A, A2, B, C, D
(cd bench-wasm && npm ci && node run.mjs && THROTTLE=4 node run.mjs)   # 브라우저 WASM 측정(Playwright 필요)
.venv/bin/python compare_quant.py        # → artifacts/QUANT_REPORT.md
.venv/bin/python chunk.py D 1.1.0        # 선정 모델 청크 + manifest.json
.venv/bin/python make_golden.py D        # → artifacts/golden.json
.venv/bin/python verify_onnx.py .cache/build/kogpt2-explainer.w8.onnx   # + 이어서 계산(KV 캐시) 검증
.venv/bin/python precompute_presets.py D 4 5   # 사전 계산 + 생성 트리 + 추천 헤드 (약 25분) → artifacts/data/presets/
.venv/bin/python embedding_map.py              # → artifacts/data/embedding-map.json, quant/embedding_A·B.png
curl -o .cache/corpus/kowiki-p1.xml.bz2 https://dumps.wikimedia.org/kowiki/latest/kowiki-latest-pages-articles1.xml-p1p82407.bz2
.venv/bin/python build_ngram.py 60000          # 규칙 기반 빈도표 → artifacts/data/ngram.json (약 4분)
```

브라우저가 쓰는 정적 데이터: `artifacts/model/<버전>/`(모델·토크나이저) → `/models/<버전>/`, `artifacts/data/` → `/data/`

주의(실측으로 확인한 함정)
- HF `Conv1D`는 Gemm으로 내보내져 동적 양자화에서 빠진다 → `export_onnx.py`가 MatMul+Add로 내보낸다.
- 점수 계산(lm_head)은 임베딩(wte)과 가중치를 공유한다. ONNX 상수 접기가 전치 사본을 만들므로 Gemm(transB=1)로 되돌린다.
- ORT `quantize_dynamic`은 공유된 wte를 제자리에서 전치해 임베딩을 깨뜨린다 → wte를 먼저 INT8로 바꾼 뒤 양자화한다.

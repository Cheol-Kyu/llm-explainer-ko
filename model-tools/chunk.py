"""선정 모델을 10MB 청크로 나누고 manifest.json 생성.

사용: python chunk.py <후보키> <모델버전>   예) python chunk.py D 1.0.0
결과: artifacts/model/<버전>/kogpt2-explainer.<quant>.onnx.partNN, manifest.json, tokenizer/
"""
import hashlib
import shutil
import sys
from datetime import datetime, timezone

from common import ALL_OUTPUT_NAMES, ARTIFACTS, BUILD, HEAD_DIM, MODEL_ID, N_HEAD, PAST_NAMES, save_json

CHUNK = 10 * 1024 * 1024
QUANT = {
    "A": ("int8", "INT8 동적 양자화(MatMul, 텐서별) + 임베딩 INT8(행별)"),
    "A2": ("int8pc", "INT8 동적 양자화(MatMul, 채널별) + 임베딩 INT8(행별)"),
    "B": ("q4", "4비트 가중치(MatMulNBits, block 32) + 임베딩 INT8(행별)"),
    "C": ("fp16", "FP16"),
    "D": ("w8", "가중치만 INT8(출력 채널별 대칭, 계산은 FP32) + 임베딩 INT8(행별)"),
}


def main(key, version):
    tag, desc = QUANT[key]
    src = BUILD / f"kogpt2-explainer.{tag}.onnx"
    out = ARTIFACTS / "model" / version
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    data = src.read_bytes()
    chunks = []
    for i in range(0, len(data), CHUNK):
        part = data[i:i + CHUNK]
        name = f"{src.name}.part{len(chunks):02d}"
        (out / name).write_bytes(part)
        chunks.append({"file": name, "size": len(part), "sha256": hashlib.sha256(part).hexdigest()})
    shutil.copytree(BUILD / "tokenizer", out / "tokenizer")
    manifest = {
        "modelVersion": version,
        "source": MODEL_ID,
        "license": "CC-BY-NC-SA-4.0",
        "quantization": {"key": key, "tag": tag, "description": desc},
        "file": src.name,
        "totalSize": len(data),
        "sha256": hashlib.sha256(data).hexdigest(),
        "chunkSize": CHUNK,
        "chunks": chunks,
        "inputs": ["input_ids", *PAST_NAMES],
        "outputs": ALL_OUTPUT_NAMES,
        "kvCache": {"heads": N_HEAD, "headDim": HEAD_DIM, "note": "past_* 를 [1,H,0,64] 로 주면 처음부터 계산"},
        "maxTokens": 48,
        "sessionOptions": {"foldWhenDeviceMemoryAtLeastGB": 8,
                           "fold": {"extra": {"session": {"disable_quant_qdq": "1"}}}} if key == "D" else {},
        "tokenizer": {"dir": "tokenizer", "files": ["tokenizer.json", "tokenizer_config.json"]},
        "createdAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    save_json(out / "manifest.json", manifest, indent=2)
    shutil.copy(ARTIFACTS.parent / "LICENSE-MODEL.md", out / "LICENSE-MODEL.md")
    print(f"{len(chunks)} chunks, {len(data)/2**20:.1f} MB → {out}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "1.0.0")

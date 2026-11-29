"""골든 데이터 생성 → artifacts/golden.json (브라우저 테스트 정답지)

사용: python make_golden.py <후보키>   (양자화 모델 기준. FP32 값은 참고로 함께 저장)
"""
import sys

import numpy as np

from chunk import QUANT
from common import ARTIFACTS, BUILD, GOLDEN_PROMPTS, MODEL_ID, load_tokenizer, save_json
from evalutil import onnx_run, onnx_session, softmax


def word_index(prompt, offsets):
    """토큰이 원문의 몇 번째 어절(공백 기준)에 속하는지. 공백만 있는 토큰은 다음 어절에 붙인다."""
    starts, idx = [], -1
    prev_space = True
    for ch in prompt:
        if ch.isspace():
            prev_space = True
            starts.append(None)
        else:
            if prev_space:
                idx += 1
            prev_space = False
            starts.append(idx)
    res = []
    for s, e in offsets:
        w = next((starts[i] for i in range(s, e) if starts[i] is not None), None)
        if w is None:  # 공백뿐인 토큰
            w = next((starts[i] for i in range(e, len(prompt)) if starts[i] is not None), idx)
        res.append(w)
    return res


def top10(logits, tok):
    p = softmax(logits)
    t = np.argsort(-p)[:10]
    return [{"id": int(i), "token": tok.convert_ids_to_tokens(int(i)), "text": tok.decode([int(i)]),
             "prob": round(float(p[i]), 6), "score": round(float(logits[i]), 4)} for i in t]


def main(key):
    tag, desc = QUANT[key]
    tok = load_tokenizer()
    enc = [tok(p, return_offsets_mapping=True) for p in GOLDEN_PROMPTS]
    ids = [e["input_ids"] for e in enc]
    q = onnx_run(onnx_session(BUILD / f"kogpt2-explainer.{tag}.onnx"), ids)
    f = onnx_run(onnx_session(BUILD / "kogpt2-explainer.fp32.onnx"), ids)
    items = []
    for i, p in enumerate(GOLDEN_PROMPTS):
        toks = tok.convert_ids_to_tokens(ids[i])
        items.append({
            "prompt": p,
            "tokenIds": ids[i],
            "tokens": toks,
            "display": [t.replace("▁", "␣") for t in toks],
            "wordIndex": word_index(p, enc[i]["offset_mapping"]),
            "words": p.split(),
            "top10": top10(q[i]["logits_last"][0], tok),
            "top10_fp32": top10(f[i]["logits_last"][0], tok),
        })
    golden = {"model": MODEL_ID, "quantization": {"key": key, "tag": tag, "description": desc},
              "temperature": 1.0, "items": items}
    save_json(ARTIFACTS / "golden.json", golden, indent=1)
    save_json(ARTIFACTS / "data" / "golden.json", golden)  # 브라우저 자가 시험용(/data/golden.json)
    for it in items:
        print(len(it["tokenIds"]), " ".join(it["display"]), "| top:",
              ", ".join(f"{c['text']!r} {c['prob']:.3f}" for c in it["top10"][:3]))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "D")

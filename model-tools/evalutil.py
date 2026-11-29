"""ONNX 모델 실행·비교 공통 함수 (빌드 타임 전용)."""
from __future__ import annotations

import time

import numpy as np
import onnxruntime as ort
import torch

from common import (ALL_OUTPUT_NAMES, HEAD_DIM, N_HEAD, N_LAYER, PAST_NAMES, ExplainerWrapper, load_model,
                    load_tokenizer)


def encode_all(prompts):
    tok = load_tokenizer()
    return tok, [tok.encode(p) for p in prompts]


def torch_reference(ids_list):
    """원본 PyTorch(HF Conv1D 그대로) 기준 출력."""
    w = ExplainerWrapper(load_model()).eval()
    res = []
    with torch.no_grad():
        for ids in ids_list:
            outs = w(torch.tensor([ids]))
            res.append({n: o.numpy() for n, o in zip(ALL_OUTPUT_NAMES, outs)})
    return res


def onnx_session(path, threads=1):
    so = ort.SessionOptions()
    so.intra_op_num_threads = threads
    so.log_severity_level = 3
    return ort.InferenceSession(str(path), so, providers=["CPUExecutionProvider"])


def empty_past():
    return {n: np.zeros((1, N_HEAD, 0, HEAD_DIM), np.float32) for n in PAST_NAMES}


def feeds(ids, past=None):
    f = {"input_ids": np.array([ids], dtype=np.int64)}
    f.update(past if past is not None else empty_past())
    return f


def present_to_past(outs: dict):
    return {n.replace("present_", "past_"): v for n, v in outs.items() if n.startswith("present_")}


def onnx_run(sess, ids_list):
    res = []
    for ids in ids_list:
        outs = sess.run(None, feeds(ids))
        res.append(dict(zip([o.name for o in sess.get_outputs()], outs)))
    return res


def softmax(x):
    x = x.astype(np.float64)
    e = np.exp(x - x.max())
    return e / e.sum()


def compare(ref, got):
    """ref/got: onnx_run 형식 리스트. 프롬프트별·전체 통계."""
    rows = []
    for r, g in zip(ref, got):
        pr, pg = softmax(r["logits_last"][0]), softmax(g["logits_last"][0])
        t10r, t10g = np.argsort(-pr)[:10], np.argsort(-pg)[:10]
        attn_mae = float(np.mean([np.abs(r[f"attn_{i}"] - g[f"attn_{i}"]).mean()
                                  for i in range(N_LAYER)]))
        attn_max = float(max(np.abs(r[f"attn_{i}"] - g[f"attn_{i}"]).max()
                             for i in range(N_LAYER)))
        fin = np.isfinite(r["l0_masked"])
        # 상위 5개: 집합이 같고, 순서가 다른 쌍은 기준 확률 차이가 TIE 미만(사실상 동점)인 경우만 허용
        TIE = 0.005
        set5 = set(t10r[:5]) == set(t10g[:5])
        tie_ok = set5 and all(
            abs(pr[a] - pr[b]) < TIE
            for i, a in enumerate(t10g[:5]) for b in t10g[i + 1:5]
            if list(t10r[:5]).index(a) > list(t10r[:5]).index(b))
        rows.append(dict(
            top5_set_same=bool(set5), top5_order_tie_ok=bool(tie_ok),
            top10_same_order=bool((t10r == t10g).all()),
            top5_same_order=bool((t10r[:5] == t10g[:5]).all()),
            top10_overlap=len(set(t10r) & set(t10g)) / 10,
            prob_max_abs_err_top10=float(np.abs(pr[t10r] - pg[t10r]).max()),
            logit_max_abs=float(np.abs(r["logits_last"] - g["logits_last"]).max()),
            attn_mae=attn_mae, attn_max=attn_max,
            tok_emb_max=float(np.abs(r["tok_emb"] - g["tok_emb"]).max()),
            hidden_max=float(np.abs(r["hidden_last"] - g["hidden_last"]).max()),
            l0_scores_max=float(np.abs(r["l0_scores"] - g["l0_scores"]).max()),
            l0_mask_same=bool((np.isfinite(g["l0_masked"]) == fin).all()),
        ))
    return rows


def time_run(sess, T=32, n=5):
    ids = np.arange(100, 100 + T, dtype=np.int64)[None]
    sess.run(None, feeds(ids[0].tolist()))
    t = []
    for _ in range(n):
        s = time.perf_counter()
        sess.run(None, feeds(ids[0].tolist()))
        t.append(time.perf_counter() - s)
    return float(np.median(t))

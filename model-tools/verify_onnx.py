"""FP32 ONNX ↔ PyTorch 검증(오차 1e-3 미만), 선정 양자화 모델 오차 통계 → artifacts/VERIFY.md

사용: python verify_onnx.py [선정모델경로]
"""
import sys
from pathlib import Path

import numpy as np

from common import ARTIFACTS, BUILD, GOLDEN_PROMPTS
from common import N_LAYER
from evalutil import compare, encode_all, feeds, onnx_run, onnx_session, present_to_past, torch_reference

TOL = 1e-3
EXTRA = ["가", "가 " * 47]  # T=1, T=48 경계 확인


def main():
    selected = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    tok, ids = encode_all(GOLDEN_PROMPTS + EXTRA)
    ids[-1] = ids[-1][:48]
    ref = torch_reference(ids)
    fp32 = onnx_run(onnx_session(BUILD / "kogpt2-explainer.fp32.onnx"), ids)
    rows = compare(ref, fp32)

    keys = ["logit_max_abs", "attn_max", "tok_emb_max", "hidden_max", "l0_scores_max",
            "prob_max_abs_err_top10"]
    worst = {k: max(r[k] for r in rows) for k in keys}
    ok = all(v < TOL for v in worst.values()) and all(r["top10_same_order"] and r["l0_mask_same"] for r in rows)

    lines = ["# VERIFY", "", "## FP32 ONNX vs PyTorch (원본 HF GPT2LMHeadModel, eager)", "",
             f"프롬프트 {len(ids)}개 (교재 예문 8 + T=1 + T=48). 허용 오차 {TOL}", "",
             "| 항목 | 최대 절대오차 |", "|---|---|"]
    lines += [f"| {k} | {v:.2e} |" for k, v in worst.items()]
    lines += ["", f"상위 10개 순서 일치: {sum(r['top10_same_order'] for r in rows)}/{len(rows)}",
              f"마스킹 위치 일치: {sum(r['l0_mask_same'] for r in rows)}/{len(rows)}",
              "", f"**판정: {'통과' if ok else '실패'}**"]

    # 이어서 계산(KV 캐시) == 처음부터 계산: 마지막 1~2개 토큰을 나중에 넣어 비교 (ADR-011)
    def incremental_check(sess, label):
        names = [o.name for o in sess.get_outputs()]
        worst_l, worst_a = 0.0, 0.0
        for x in ids[:8]:
            for k in (1, 2):
                if len(x) <= k:
                    continue
                full = dict(zip(names, sess.run(None, feeds(x))))
                a = dict(zip(names, sess.run(None, feeds(x[:-k]))))
                b = dict(zip(names, sess.run(None, feeds(x[-k:], present_to_past(a)))))
                worst_l = max(worst_l, float(np.abs(full["logits_last"] - b["logits_last"]).max()))
                for i in range(N_LAYER):
                    worst_a = max(worst_a, float(np.abs(full[f"attn_{i}"][:, :, -k:, :] - b[f"attn_{i}"]).max()))
        return [f"| {label} | {worst_l:.2e} | {worst_a:.2e} |"], max(worst_l, worst_a)

    lines += ["", "## 이어서 계산(KV 캐시) vs 처음부터 계산", "",
              "| 모델 | 점수 최대오차 | 어텐션 최대오차 |", "|---|---|---|"]
    l, w = incremental_check(onnx_session(BUILD / "kogpt2-explainer.fp32.onnx"), "FP32")
    lines += l
    ok = ok and w < TOL
    if selected:
        l, w = incremental_check(onnx_session(selected), selected.name)
        lines += l
        ok = ok and w < TOL
    lines += ["", f"**최종 판정: {'통과' if ok else '실패'}**"]

    if selected:
        q = onnx_run(onnx_session(selected), ids)
        qr = compare(ref, q)
        lines += ["", f"## 선정 모델 `{selected.name}` vs PyTorch FP32", "",
                  "| # | 토큰 수 | 상위10 순서 | 상위5 순서 | 상위10 겹침 | 확률 최대오차(상위10) | 어텐션 MAE | 어텐션 최대오차 |",
                  "|---|---|---|---|---|---|---|---|"]
        for i, (r, x) in enumerate(zip(qr, ids)):
            lines.append(f"| {i+1} | {len(x)} | {'✓' if r['top10_same_order'] else '✗'} | "
                         f"{'✓' if r['top5_same_order'] else '✗'} | {r['top10_overlap']:.1f} | "
                         f"{r['prob_max_abs_err_top10']:.4f} | {r['attn_mae']:.5f} | {r['attn_max']:.4f} |")
    out = ARTIFACTS / "VERIFY.md"
    ARTIFACTS.mkdir(exist_ok=True)
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()

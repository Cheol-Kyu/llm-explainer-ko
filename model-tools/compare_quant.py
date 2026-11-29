"""양자화 후보 비교 → artifacts/QUANT_REPORT.md (+ 어텐션 비교 그림)

브라우저(WASM) 시간·메모리는 frontend 측 측정 스크립트(bench-wasm)가 artifacts/quant/wasm_bench.json 에 쓰면 표에 합친다.
"""
import json

import matplotlib
import numpy as np

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from common import ARTIFACTS, BUILD, GOLDEN_PROMPTS  # noqa: E402
from evalutil import compare, encode_all, onnx_run, onnx_session, softmax, time_run  # noqa: E402

CANDS = [
    ("FP32", "kogpt2-explainer.fp32.onnx", "기준"),
    ("FP32+wteINT8", "kogpt2-explainer.fp32-wteq.onnx", "참고: 임베딩 표만 INT8"),
    ("A", "kogpt2-explainer.int8.onnx", "INT8 동적(MatMul, 텐서별) + wte INT8(행별)"),
    ("A2", "kogpt2-explainer.int8pc.onnx", "INT8 동적(MatMul, 채널별) + wte INT8(행별)"),
    ("B", "kogpt2-explainer.q4.onnx", "4비트 MatMulNBits(block 32) + wte INT8(행별)"),
    ("C", "kogpt2-explainer.fp16.onnx", "FP16"),
    ("D", "kogpt2-explainer.w8.onnx", "가중치만 INT8(채널별, W8A32) + wte INT8(행별)"),
    ("E", "kogpt2-explainer.q8.onnx", "8비트 블록(MatMulNBits, block 32, 블록 INT8 계산) + wte 8비트 블록 공유"),
    ("E2", "kogpt2-explainer.q8l.onnx", "E 와 같되 점수 계산(lm_head)만 FP32 계산"),
    ("E1", "kogpt2-explainer.q8f.onnx", "E 와 같되 전부 FP32 계산"),
    ("F", "kogpt2-explainer.mix.onnx", "혼합: 동적 INT8 + MLP 출력층만 가중치만 INT8"),
]
OUT = ARTIFACTS / "quant"


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    tok, ids = encode_all(GOLDEN_PROMPTS)
    ref = onnx_run(onnx_session(BUILD / CANDS[0][1]), ids)
    wasm = {}
    wb = OUT / "wasm_bench.json"
    if wb.exists():
        wasm = json.loads(wb.read_text())

    rows, results = [], {}
    for key, fn, desc in CANDS:
        p = BUILD / fn
        sess = onnx_session(p)
        got = onnx_run(sess, ids)
        results[key] = got
        st = compare(ref, got)
        n = len(st)
        rows.append(dict(
            key=key, desc=desc, mb=p.stat().st_size / 2**20,
            top10=sum(r["top10_same_order"] for r in st), top5=sum(r["top5_same_order"] for r in st),
            top5set=sum(r["top5_set_same"] for r in st), top5tie=sum(r["top5_order_tie_ok"] for r in st),
            overlap=np.mean([r["top10_overlap"] for r in st]),
            perr=max(r["prob_max_abs_err_top10"] for r in st),
            perr_mean=np.mean([r["prob_max_abs_err_top10"] for r in st]),
            attn_mae=np.mean([r["attn_mae"] for r in st]), attn_max=max(r["attn_max"] for r in st),
            cpu_ms=time_run(sess) * 1000, n=n, per=st,
        ))

    # 프롬프트별 상위 5개 후보 (사람이 읽을 수 있게)
    detail = ["", "## 프롬프트별 상위 5개 후보 (T=1 확률)", ""]
    for i, p in enumerate(GOLDEN_PROMPTS):
        detail.append(f"### {i+1}. `{p}` ({len(ids[i])}토큰)")
        detail.append("")
        detail.append("| 후보 | " + " | ".join(f"{k}" for k, _, _ in CANDS) + " |")
        detail.append("|---|" + "---|" * len(CANDS))
        tops = {}
        for k, _, _ in CANDS:
            pr = softmax(results[k][i]["logits_last"][0])
            t = np.argsort(-pr)[:5]
            tops[k] = [f"{tok.decode([j]).replace(' ', '␣').replace(chr(10), '⏎')} {pr[j]:.3f}" for j in t]
        for r in range(5):
            detail.append(f"| {r+1}위 | " + " | ".join(tops[k][r] for k, _, _ in CANDS) + " |")
        detail.append("")

    attn_figure(tok, ids, results)

    L = ["# QUANT_REPORT — KoGPT2 양자화 후보 비교", "",
         f"- 골든 프롬프트 {len(ids)}개(교재 예문), 기준 = FP32 ONNX(PyTorch 대비 오차 < 1e-4, VERIFY.md)",
         "- 정확도는 Python onnxruntime 1.23.2 CPU 실행 기준(Phase 3 에서 1.20.1 → 1.23.2). 브라우저 WASM 값은 별도 열",
         "- '상위5 순서(동점 허용)': 상위 5개 집합이 같고, 순서가 바뀐 쌍의 FP32 확률 차이가 0.005 미만인 경우 일치로 본다",
         "- CPU 시간: 이 개발 컨테이너, 1스레드, 32토큰 1회 추론 중앙값(참고용)", "",
         "| 후보 | 방식 | 크기(MB) | 상위10 순서 일치 | 상위5 순서 일치 | 상위5 집합 일치 | 상위5 순서(동점 허용) | 상위10 겹침 | 확률 최대오차 | 확률 평균오차 | 어텐션 MAE | 어텐션 최대오차 | CPU ms | WASM ms (Chromium) | WASM 메모리 |",
         "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for r in rows:
        w = wasm.get(r["key"], {})
        L.append(f"| {r['key']} | {r['desc']} | {r['mb']:.1f} | {r['top10']}/{r['n']} | {r['top5']}/{r['n']} | {r['top5set']}/{r['n']} | {r['top5tie']}/{r['n']} | "
                 f"{r['overlap']:.2f} | {r['perr']:.4f} | {r['perr_mean']:.4f} | {r['attn_mae']:.5f} | {r['attn_max']:.3f} | "
                 f"{r['cpu_ms']:.0f} | {w.get('ms', '—')} | {w.get('mem', '—')} |")
    L += ["", "어텐션 비교 그림: `artifacts/quant/attn_compare.png`"]
    if wasm:
        L += ["", "## 브라우저 WASM 측정 (Playwright Chromium, onnxruntime-web 1.20.1, 32토큰)", "",
              "- `x4` = CDP CPU 스로틀 4배(저사양 크롬북 근사). 스로틀은 메인 스레드에만 걸리므로 4스레드 + x4 값은 낙관적이다",
              "- `fold` = 세션 옵션 `session.disable_quant_qdq=1`: 로딩 때 INT8 가중치를 FP32로 한 번 풀어 둔다(빠르지만 메모리 증가)",
              "- 탭 메모리 = 가장 큰 렌더러 프로세스 RSS. 측정 페이지는 모델 ArrayBuffer(약 124MB)를 계속 쥐고 있으므로 실제 앱은 이보다 작다",
              "- 개발 컨테이너 4코어 x86 기준이며 실제 크롬북 실측이 아니다", "",
              "| 후보 | 설정 | 세션 생성 ms | 첫 추론 ms | 추론 ms(중앙값) | 탭 메모리 MB |", "|---|---|---|---|---|---|"]
        for k, v in wasm.items():
            for cfg, r in v.items():
                if not isinstance(r, dict):
                    continue
                if r.get("error"):
                    L.append(f"| {k} | {cfg} | 실행 불가: {r['error'][:80]} | | | |")
                else:
                    L.append(f"| {k} | {cfg} | {r['create_ms']} | {r['first_ms']} | {r['ms']} | {r.get('tab_mb')} |")
    L += detail
    (ARTIFACTS / "QUANT_REPORT.md").write_text("\n".join(L) + "\n", encoding="utf-8")
    (OUT / "rows.json").write_text(json.dumps([{k: v for k, v in r.items() if k != "per"} for r in rows],
                                              ensure_ascii=False, indent=1, default=float))
    print("\n".join(L[:6 + len(rows) + 2]))


def attn_figure(tok, ids, results):
    """셀프어텐션 예문(G3)에서 몇 개 층·헤드를 후보별로 나란히 그린다."""
    i = 2
    heads = [(0, 0), (5, 3), (9, 7), (11, 11)]
    keys = [k for k, _, _ in CANDS]
    fig, axes = plt.subplots(len(heads), len(keys), figsize=(2.2 * len(keys), 2.2 * len(heads)))
    for r, (l, h) in enumerate(heads):
        for c, k in enumerate(keys):
            a = results[k][i][f"attn_{l}"][0, h]
            ax = axes[r, c]
            ax.imshow(a, cmap="Blues", vmin=0, vmax=1)
            ax.set_xticks([]); ax.set_yticks([])
            if r == 0:
                ax.set_title(k, fontsize=9)
            if c == 0:
                ax.set_ylabel(f"L{l} H{h}", fontsize=9)
    fig.suptitle("attention (G3), FP32 vs candidates", fontsize=10)
    fig.tight_layout()
    fig.savefig(OUT / "attn_compare.png", dpi=110)


if __name__ == "__main__":
    main()

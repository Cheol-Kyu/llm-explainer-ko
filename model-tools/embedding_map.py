"""임베딩 지도 좌표 + 코사인 유사도표 → artifacts/data/embedding-map.json, artifacts/quant/embedding_A.png·B.png
실제 계산값만 쓴다(KoGPT2 양자화 모델 D, 실시간 모드와 같은 값).

방법 A: 토큰 임베딩(tok_emb, 위치 임베딩 전) 서브워드 평균 → PCA 2D
방법 B: 마지막 층 은닉값(hidden_last) 평균(단어만 넣었을 때) → PCA 2D
"""
import json

import koreanize_matplotlib  # noqa: F401  (한글 글꼴)
import matplotlib.pyplot as plt
import numpy as np

from common import ARTIFACTS, BUILD, load_tokenizer, save_json
from evalutil import feeds, onnx_session

GROUPS = {
    "동물": ["강아지", "고양이", "호랑이", "돌고래"],
    "긍정": ["행복", "좋다", "기쁘다"],
    "부정": ["슬픔", "나쁘다", "우울"],
    "교재 연계": ["교육", "학교", "데이터", "정보", "수험생", "입시"],
}
PAIRS = [("고3 수험생", "대학 입시 준비"), ("education", "school"), ("데이터", "정보"), ("교육", "학교"),
         ("강아지", "고양이"), ("강아지", "우울"), ("행복", "기쁘다"), ("행복", "슬픔")]
COLORS = {"동물": "#1f77b4", "긍정": "#2ca02c", "부정": "#d62728", "교재 연계": "#9467bd"}


def cos(a, b):
    return float(a @ b / (np.linalg.norm(a) * np.linalg.norm(b)))


def pca2(X):
    Xc = X - X.mean(axis=0)
    U, S, Vt = np.linalg.svd(Xc, full_matrices=False)
    xy = Xc @ Vt[:2].T
    return xy, (S[:2] ** 2 / (S ** 2).sum()).tolist()


def separation(vecs, labels):
    """같은 묶음 평균 코사인 - 다른 묶음 평균 코사인 (클수록 묶음이 잘 드러남)"""
    same, diff = [], []
    for i in range(len(vecs)):
        for j in range(i + 1, len(vecs)):
            (same if labels[i] == labels[j] else diff).append(cos(vecs[i], vecs[j]))
    return float(np.mean(same) - np.mean(diff)), float(np.mean(same)), float(np.mean(diff))


def main():
    tok = load_tokenizer()
    sess = onnx_session(BUILD / "kogpt2-explainer.w8.onnx")
    names = [o.name for o in sess.get_outputs()]

    def enc(text):
        ids = tok.encode(text)
        o = dict(zip(names, sess.run(None, feeds(ids))))
        return ids, o["tok_emb"][0].mean(axis=0), o["hidden_last"][0].mean(axis=0)

    words, labels, A, B, toks = [], [], [], [], []
    for g, ws in GROUPS.items():
        for w in ws:
            ids, a, b = enc(w)
            words.append(w); labels.append(g); A.append(a); B.append(b)
            toks.append(tok.convert_ids_to_tokens(ids))
    A, B = np.array(A), np.array(B)
    out = {"model": "skt/kogpt2-base-v2 (양자화 D)", "words": words, "groups": labels, "tokens": toks, "methods": {}}
    for key, X, title in (("A", A, "토큰 임베딩 평균"), ("B", B, "마지막 층 출력 평균")):
        xy, var = pca2(X)
        sep = separation(list(X), labels)
        out["methods"][key] = {"title": title, "xy": np.round(xy, 4).tolist(), "explainedVariance": var,
                               "separation": {"score": sep[0], "sameGroupCos": sep[1], "otherGroupCos": sep[2]},
                               "cosine": np.round([[cos(x, y) for y in X] for x in X], 4).tolist()}
        fig, ax = plt.subplots(figsize=(6, 5))
        for (x, y), w, g in zip(xy, words, labels):
            ax.scatter(x, y, color=COLORS[g], s=40)
            ax.annotate(w, (x, y), textcoords="offset points", xytext=(4, 4), fontsize=10)
        ax.set_title(f"방법 {key}: {title} → PCA 2차원 (분리 점수 {sep[0]:.3f})")
        for g, c in COLORS.items():
            ax.scatter([], [], color=c, label=g)
        ax.legend(fontsize=8)
        fig.tight_layout()
        fig.savefig(ARTIFACTS / "quant" / f"embedding_{key}.png", dpi=110)
        print(key, title, "분리 점수", round(sep[0], 3), "같은 묶음", round(sep[1], 3), "다른 묶음", round(sep[2], 3), "설명 분산", np.round(var, 3))

    pairs = []
    for a, b in PAIRS:
        _, ea, ha = enc(a)
        _, eb, hb = enc(b)
        pairs.append({"a": a, "b": b, "tokEmbCos": round(cos(ea, eb), 4), "hiddenCos": round(cos(ha, hb), 4)})
        print(f"{a} ↔ {b}: tok_emb {cos(ea, eb):.4f} / hidden {cos(ha, hb):.4f}")
    out["pairs"] = pairs
    out["textbookNote"] = "교재 값 0.5597 은 jhgan/ko-sroberta-multitask(문장 임베딩 전용 모델)의 결과다. KoGPT2 값과 다를 수 있다."
    save_json(ARTIFACTS / "data" / "embedding-map.json", out)


if __name__ == "__main__":
    main()

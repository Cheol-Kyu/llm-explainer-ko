"""사전 계산 결과 + 생성 트리 + 추천 헤드 → artifacts/data/presets/*.json, artifacts/PRESETS_REPORT.md

사용: python precompute_presets.py [후보키=D] [깊이=4] [가지=5]

- 실시간 모드와 같은 양자화 모델(D)로 계산한다 → 사전 계산 값 = 실시간 값.
- 형식(모든 배열은 리틀엔디언 바이너리를 base64 로):
    root: 토큰, tok_emb 앞 64차원(f32), 모든 층·헤드 어텐션(u16 = 값×1000, 소수 3자리),
          0번 층 점수·마스킹 후 점수(f32, 가려진 칸 -inf), 마지막 위치 전체 점수(f32 51,200개),
          마지막 층 은닉값 평균(f32 768, 문장 유사도용)
    tree: 깊이 D, 단계마다 (금칙어를 뺀) 상위 B개로 가지. 노드마다
          새 토큰 임베딩 앞 64차원(f32), 점수 상위 200개(id u16, 점수 f32), 새 토큰 위치의 층별 헤드 평균 어텐션 행(u16), 추천 헤드 행(u16)
          (GPT 는 앞쪽만 보므로 앞 위치 행은 조상 노드의 행과 같다 → 새 행만 저장)
- 추천 헤드: '그것을' → '컴퓨터를' / '소설책을' (어절 단위 합산) 어텐션이 큰 상위 3개 헤드. 결과를 조작하지 않는다.
"""
import base64
import json
import sys
from pathlib import Path

import numpy as np

from common import ARTIFACTS, BUILD, GOLDEN_PROMPTS, MODEL_ID, N_HEAD, N_LAYER, ROOT, load_tokenizer, save_json
from evalutil import feeds, onnx_session, present_to_past

TOPN = 200
OUT = ARTIFACTS / "data" / "presets"
BLOCKED = json.loads((ROOT / "frontend/src/lib/data/blocked-words.default.json").read_text())["words"]

PRESETS = [  # (id, 교재 절, 쪽, 제목, 문장)
    ("tok-1", 2, "145", "단어 수준 토큰화 예문", GOLDEN_PROMPTS[0]),
    ("tok-2", 2, "147", "토큰화 비교 활동 예문", GOLDEN_PROMPTS[1]),
    ("attn-1", 4, "149", "셀프어텐션: 컴퓨터", GOLDEN_PROMPTS[2]),
    ("attn-2", 4, "149", "셀프어텐션 활동: 소설책", GOLDEN_PROMPTS[3]),
    ("gen-1", 5, "150", "달면 삼키고 쓰면", GOLDEN_PROMPTS[4]),
    ("gen-2", 5, "151", "나는 학교에", GOLDEN_PROMPTS[5]),
    ("emb-1", 3, "148", "고3 수험생", GOLDEN_PROMPTS[6]),
    ("misc-1", 0, "", "일반 예문", GOLDEN_PROMPTS[7]),
]
# 추천 헤드 탐색: (프리셋 id, 질의 어절, 대상 어절)
HEAD_SEARCH = {"attn-1": ("그것을", "컴퓨터를"), "attn-2": ("그것을", "소설책을")}


def b64(a: np.ndarray, dtype) -> str:
    return base64.b64encode(np.ascontiguousarray(a, dtype=dtype).astype(np.dtype(dtype).newbyteorder("<")).tobytes()).decode()


def u16(a):  # 어텐션 0~1 → 0~1000
    return b64(np.clip(np.round(a * 1000), 0, 1000), np.uint16)


def word_index(tokens):
    res, idx, pending = [], -1, False
    for i, t in enumerate(tokens):
        if t == "▁":
            res.append(idx + 1)
            pending = True
            continue
        if pending or t.startswith("▁") or i == 0:
            idx += 1
            pending = False
        res.append(max(idx, 0))
    return res


class Blocker:
    """frontend/src/lib/core/blocklist.ts 와 같은 규칙(정적 + 문맥)"""

    def __init__(self, tok):
        vocab = tok.convert_ids_to_tokens(list(range(len(tok))))
        self.texts = [(t or "").replace("▁", " ").lower() for t in vocab]
        self.words = [w.lower() for w in BLOCKED]
        self.static = {i for i, t in enumerate(self.texts) if any(w in t.replace(" ", "") for w in self.words)}

    def blocked(self, context: str):
        tail = context.lower()[-24:]
        rem = [w[k:] for w in self.words for k in range(1, len(w)) if tail.endswith(w[:k])]
        if not rem:
            return self.static
        return self.static | {i for i, t in enumerate(self.texts) if any(t.startswith(r) for r in rem)}


def find_heads(o, words, wi, qword, tword):
    q = [i for i, w in enumerate(wi) if words[w] == qword]
    t = [i for i, w in enumerate(wi) if words[w] == tword]
    rows = []
    for l in range(N_LAYER):
        a = o[f"attn_{l}"][0]  # [H, T, T]
        for h in range(N_HEAD):
            to_target = a[h][np.ix_(q, t)].sum(axis=1).mean()
            # 같은 헤드에서 대상 어절이 (자기 자신 제외) 몇 번째로 많이 받는 어절인지
            per_word = [a[h][np.ix_(q, [i for i, x in enumerate(wi) if x == w])].sum(axis=1).mean()
                        for w in range(len(words))]
            cands = [w for w in range(len(words)) if words[w] != qword]
            rank = sorted(cands, key=lambda w: -per_word[w]).index(words.index(tword)) + 1
            rows.append({"layer": l, "head": h, "toTarget": round(float(to_target), 4), "targetRank": rank,
                         "topWord": words[max(cands, key=lambda w: per_word[w])]})
    rows.sort(key=lambda r: -r["toTarget"])
    return rows


def main(key="D", depth=4, branch=5):
    tag = {"D": "w8", "E": "q8"}[key]
    sess = onnx_session(BUILD / f"kogpt2-explainer.{tag}.onnx")
    names = [o.name for o in sess.get_outputs()]
    tok = load_tokenizer()
    blocker = Blocker(tok)
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((ARTIFACTS / "model").glob("*/manifest.json").__next__().read_text())
    index, report = [], ["# PRESETS_REPORT", "", f"모델 {MODEL_ID} · 양자화 {key} · 깊이 {depth} · 가지 {branch} · 노드별 상위 {TOPN}", ""]

    def run(ids, past=None):
        return dict(zip(names, sess.run(None, feeds(ids, past))))

    for pid, section, page, title, prompt in PRESETS:
        ids = tok.encode(prompt)
        tokens = tok.convert_ids_to_tokens(ids)
        wi = word_index(tokens)
        words = prompt.split()
        T = len(ids)
        o = run(ids)
        rec = []
        heads_info = None
        if pid in HEAD_SEARCH:
            qw, tw = HEAD_SEARCH[pid]
            ranking = find_heads(o, words, wi, qw, tw)
            heads_info = {"query": qw, "target": tw, "top": ranking[:3], "all": ranking}
            rec = [(r["layer"], r["head"]) for r in ranking[:3]]

        attn = np.stack([o[f"attn_{l}"][0] for l in range(N_LAYER)])  # [L, H, T, T]
        root = {
            "tokEmb64": b64(o["tok_emb"][0][:, :64], np.float32),
            "attn": u16(attn),
            "l0Scores": b64(o["l0_scores"][0], np.float32),
            "l0Masked": b64(o["l0_masked"][0], np.float32),
            "scores": b64(o["logits_last"][0], np.float32),
            "hiddenMean": b64(o["hidden_last"][0].mean(axis=0), np.float32),
        }

        # 생성 트리 (너비 우선, 부모의 key/value 로 이어서 계산)
        nodes = []

        def node_record(out, parent, token, d, seq):
            sc = out["logits_last"][0]
            top = np.argsort(-sc)[:TOPN]
            row_avg = np.stack([out[f"attn_{l}"][0, :, -1, :].mean(axis=0) for l in range(N_LAYER)])  # [L, S]
            rec_rows = np.stack([out[f"attn_{l}"][0, h, -1, :] for l, h in rec]) if rec else np.zeros((0, len(seq)))
            return {"p": parent, "t": token, "d": d,
                    "emb64": b64(out["tok_emb"][0][-1, :64], np.float32),  # 새 토큰의 임베딩 앞 64차원
                    "topIds": b64(top, np.uint16), "topScores": b64(sc[top], np.float32),
                    "rowAvg": u16(row_avg), "recRows": u16(rec_rows)}

        nodes.append(node_record(o, -1, -1, 0, ids))
        frontier = [(0, ids, present_to_past(o), o)]
        for d in range(1, depth + 1):
            nxt = []
            for ni, seq, past, out in frontier:
                sc = out["logits_last"][0]
                bl = blocker.blocked(tok.decode(seq))
                kids = [int(i) for i in np.argsort(-sc)[: branch + 20] if int(i) not in bl][:branch]
                nodes[ni]["kids"] = []
                for t in kids:
                    o2 = run([t], past)
                    nodes.append(node_record(o2, ni, t, d, seq + [t]))
                    nodes[ni]["kids"].append(len(nodes) - 1)
                    if d < depth:
                        nxt.append((len(nodes) - 1, seq + [t], present_to_past(o2), o2))
                    else:
                        nodes[-1]["kids"] = []
            frontier = nxt

        data = {
            "id": pid, "section": section, "page": page, "title": title, "prompt": prompt,
            "modelVersion": manifest["modelVersion"], "quantization": key,
            "encoding": {"attn": "u16 permille", "floats": "f32 LE base64", "ids": "u16 LE base64"},
            "tokens": {"ids": ids, "tokens": tokens, "wordIndex": wi, "words": words},
            "root": root,
            "recommendedHeads": [{"layer": l, "head": h} for l, h in rec],
            "headSearch": {k: v for k, v in (heads_info or {}).items() if k != "all"} if heads_info else None,
            "tree": {"depth": depth, "branch": branch, "topN": TOPN, "nodes": nodes},
        }
        path = OUT / f"{pid}.json"
        save_json(path, data)
        size = path.stat().st_size
        import gzip
        gz = len(gzip.compress(path.read_bytes(), 6))
        index.append({"id": pid, "section": section, "page": page, "title": title, "prompt": prompt,
                      "file": f"presets/{pid}.json", "bytes": size, "gzipBytes": gz, "tokens": T,
                      "nodes": len(nodes), "recommendedHeads": data["recommendedHeads"]})
        report.append(f"- `{pid}` {prompt} — 토큰 {T}, 노드 {len(nodes)}, {size/2**20:.2f}MB (gzip {gz/2**20:.2f}MB)")
        if heads_info:
            report += ["", f"### 추천 헤드: `{heads_info['query']}` → `{heads_info['target']}` ({pid})", "",
                       "| 순위 | 층 | 헤드 | 대상 어절로 가는 어텐션 합 | 대상 어절 순위(이 헤드에서) | 이 헤드가 가장 주목한 어절 |",
                       "|---|---|---|---|---|---|"]
            for i, r in enumerate(heads_info["all"][:10]):
                report.append(f"| {i+1} | {r['layer']} | {r['head']} | {r['toTarget']:.3f} | {r['targetRank']} | {r['topWord']} |")
            n1 = sum(1 for r in heads_info["all"] if r["targetRank"] == 1)
            report += ["", f"144개 헤드 중 '{heads_info['target']}'를 (자기 어절 제외) 가장 많이 보는 헤드: {n1}개", ""]
        print(report[-1] if not heads_info else f"{pid} heads {rec}")

    save_json(OUT / "index.json", {"modelVersion": manifest["modelVersion"], "presets": index}, indent=1)
    total = sum(p["bytes"] for p in index)
    report += ["", f"합계 {total/2**20:.2f}MB (gzip {sum(p['gzipBytes'] for p in index)/2**20:.2f}MB)"]
    (ARTIFACTS / "PRESETS_REPORT.md").write_text("\n".join(report) + "\n", encoding="utf-8")
    print("\n".join(report))


if __name__ == "__main__":
    a = sys.argv[1:]
    main(a[0] if a else "D", int(a[1]) if len(a) > 1 else 4, int(a[2]) if len(a) > 2 else 5)

"""규칙 기반 모드용 어절 n-gram 빈도표 → artifacts/data/ngram.json  (LLM 아님: 빈도로 예측하는 규칙 기반 모델)

말뭉치: 한국어 위키백과 덤프 일부(kowiki pages-articles1, CC BY-SA 4.0) + 교재 예문.
사용: python build_ngram.py [최대 문서 수]

출력 형식(작게):
  vocab: 어절 목록(빈도순)
  uni:   상위 어절 [idx, count] (문맥이 없을 때)
  bi:    { "a": [[b, count], ...] }       a 다음 어절 상위 K개
  tri:   { "a,b": [[c, count], ...] }     a b 다음 어절 상위 K개
"""
import bz2
import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict

from common import ARTIFACTS, GOLDEN_PROMPTS, ROOT, TOOLS, save_json

DUMP = TOOLS / ".cache" / "corpus" / "kowiki-p1.xml.bz2"
TOPK = 8
MIN_BI, MIN_TRI = 3, 3
TARGET_BYTES = 3 * 1024 * 1024
BLOCKED = json.loads((ROOT / "frontend/src/lib/data/blocked-words.default.json").read_text())["words"]
TEXTBOOK = GOLDEN_PROMPTS + [
    "나는 학교에 간다", "나는 학교에 공부하러 간다", "나는 학교에 친구를 만난다", "나는 도서관에 간다",
    "용호는 새 컴퓨터를 샀다. 집에 들어와 그것을 켰다",
    "용호는 도서관에서 소설책을 빌린 후, 열람실로 들어와 그것을 완독했다",
    "달면 삼키고 쓰면 뱉는다",
]

HANGUL = re.compile(r"[가-힣]")
EDGE = re.compile(r"^[^\w가-힣]+|[^\w가-힣]+$")


def clean(text: str) -> str:
    text = re.sub(r"<!--.*?-->", " ", text, flags=re.S)
    text = re.sub(r"<ref[^>]*/>", " ", text)
    text = re.sub(r"<ref.*?</ref>", " ", text, flags=re.S)
    for _ in range(3):
        text = re.sub(r"\{\{[^{}]*\}\}", " ", text)
    text = re.sub(r"\{\|.*?\|\}", " ", text, flags=re.S)
    text = re.sub(r"\[\[(?:파일|File|분류|Category|그림|Image):[^\]]*\]\]", " ", text)
    text = re.sub(r"\[\[([^\]|]*\|)?([^\]]*)\]\]", r"\2", text)
    text = re.sub(r"\[https?://\S+\s?([^\]]*)\]", r"\1", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"'{2,}", "", text)
    text = re.sub(r"^[=*#:;!|].*$", " ", text, flags=re.M)
    return text


def sentences(text: str):
    for line in text.split("\n"):
        for s in re.split(r"(?<=[.?!])\s+", line):
            words = [EDGE.sub("", w) for w in s.split()]
            words = [w for w in words if w]
            if len(words) >= 3 and sum(bool(HANGUL.search(w)) for w in words) >= 0.8 * len(words):
                yield words


def pages(limit):
    n = 0
    with bz2.open(DUMP, "rb") as f:
        for _, el in ET.iterparse(f, events=("end",)):
            tag = el.tag.rsplit("}", 1)[-1]
            if tag == "page":
                ns = el.find("{*}ns")
                txt = el.find(".//{*}text")
                if ns is not None and ns.text == "0" and txt is not None and txt.text and not txt.text.startswith("#"):
                    yield txt.text
                    n += 1
                    if n >= limit:
                        return
                el.clear()


def is_blocked(w):
    return any(b in w for b in BLOCKED)


def main(limit=60000):
    uni, bi, tri = Counter(), defaultdict(Counter), defaultdict(Counter)
    n_sent = 0

    def add(words, weight=1):
        nonlocal n_sent
        n_sent += 1
        for i, w in enumerate(words):
            uni[w] += weight
            if i >= 1:
                bi[words[i - 1]][w] += weight
            if i >= 2:
                tri[(words[i - 2], words[i - 1])][w] += weight

    for i, text in enumerate(pages(limit)):
        for ws in sentences(clean(text)):
            add(ws)
        if i % 10000 == 0:
            print("pages", i, "sentences", n_sent, flush=True)
    for s in TEXTBOOK:  # 교재 예문(빈도 1 로 함께 넣는다)
        add([EDGE.sub("", w) for w in s.split() if EDGE.sub("", w)])

    def build(min_bi, min_tri):
        keep_bi = {a: [(b, c) for b, c in cnt.most_common(TOPK) if c >= min_bi and not is_blocked(b)]
                   for a, cnt in bi.items() if not is_blocked(a)}
        keep_bi = {a: v for a, v in keep_bi.items() if v}
        keep_tri = {k: [(c_, n) for c_, n in cnt.most_common(TOPK) if n >= min_tri and not is_blocked(c_)]
                    for k, cnt in tri.items() if not any(is_blocked(x) for x in k)}
        keep_tri = {k: v for k, v in keep_tri.items() if v}
        words = Counter()
        for a, v in keep_bi.items():
            words[a] += 1
            for b, _ in v:
                words[b] += 1
        for (a, b), v in keep_tri.items():
            words[a] += 1; words[b] += 1
            for c_, _ in v:
                words[c_] += 1
        top_uni = [(w, c) for w, c in uni.most_common(200) if not is_blocked(w)][:100]
        for w, _ in top_uni:
            words[w] += 1
        vocab = sorted(words, key=lambda w: -uni[w])
        ix = {w: i for i, w in enumerate(vocab)}
        return {
            "kind": "word-ngram", "llm": False,
            "source": "한국어 위키백과(kowiki-latest-pages-articles1, CC BY-SA 4.0) 일부 + 교재 예문",
            "stats": {"pages": limit, "sentences": n_sent, "minBigram": min_bi, "minTrigram": min_tri, "topK": TOPK},
            "vocab": vocab,
            "uni": [[ix[w], c] for w, c in top_uni],
            "bi": {str(ix[a]): [[ix[b], c] for b, c in v] for a, v in keep_bi.items()},
            "tri": {f"{ix[a]},{ix[b]}": [[ix[c_], n] for c_, n in v] for (a, b), v in keep_tri.items()},
        }

    mb, mt = MIN_BI, MIN_TRI
    while True:
        data = build(mb, mt)
        size = len(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode())
        print(f"min_bi={mb} min_tri={mt}: {size/2**20:.2f}MB, vocab {len(data['vocab'])}, bi {len(data['bi'])}, tri {len(data['tri'])}")
        if size <= TARGET_BYTES:
            break
        mb, mt = mb + 2, mt + 2
    out = ARTIFACTS / "data" / "ngram.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    # 교재 예문 확인
    ix = {w: i for i, w in enumerate(data["vocab"])}
    for ctx in ["학교에", "나는", "쓰면"]:
        v = data["bi"].get(str(ix.get(ctx, -1)), [])
        print(ctx, "→", [(data["vocab"][b], c) for b, c in v[:5]])


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 60000)

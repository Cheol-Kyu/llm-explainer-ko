#!/usr/bin/env bash
# GitHub Pages(정적 공개 체험판) 사이트 만들기: 프런트 빌드(BASE_PATH) + 모델·사전 계산 데이터.
# 사용: scripts/build-pages.sh <출력 폴더> [BASE_PATH=/llm-explainer-ko]
#  - 서버(Spring)가 없으므로 교사 화면·학급 입장·응답 제출은 동작하지 않는다(응답은 브라우저에만).
#  - COOP/COEP 헤더를 보낼 수 없어 WASM 은 1스레드로 돈다.
#  - artifacts/ 가 있어야 한다(README 'artifacts 만들기').
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:?출력 폴더를 주세요}"
BASE="${2:-/llm-explainer-ko}"
VER="$(python3 -c "import json;print(json.load(open('$ROOT/artifacts/model/'+sorted(__import__('os').listdir('$ROOT/artifacts/model'))[-1]+'/manifest.json'))['modelVersion'])")"
(cd "$ROOT/frontend" && BASE_PATH="$BASE" npm run build)
rm -rf "$OUT" && mkdir -p "$OUT/models" "$OUT/data"
cp -r "$ROOT/frontend/build/." "$OUT/"
cp -r "$ROOT/artifacts/model/$VER" "$OUT/models/"
cp -r "$ROOT/artifacts/data/presets" "$ROOT/artifacts/data/ngram.json" "$ROOT/artifacts/data/embedding-map.json" "$ROOT/artifacts/data/golden.json" "$OUT/data/"
cp "$ROOT/LICENSE-MODEL.md" "$ROOT/THIRD_PARTY_NOTICES.md" "$OUT/"
cp "$OUT/index.html" "$OUT/404.html"   # 모르는 주소도 앱으로(SPA)
touch "$OUT/.nojekyll"
# 이 빌드에도 No LLM API 검사
"$ROOT/scripts/check-no-llm-api.sh" >/dev/null
echo "GitHub Pages 사이트: $OUT ($(du -sh "$OUT" | cut -f1)), base=$BASE, model=$VER"

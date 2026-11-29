#!/usr/bin/env bash
# No LLM API 정책 검사 (CLAUDE.md 불변 규칙 1). 금지 패턴이 하나라도 있으면 실패한다.
#   - 외부 LLM/AI API 호스트, SDK 패키지, API 키 설정
# 검사 대상: 저장소의 소스·설정 파일과 frontend/build(있으면). 문서(*.md)와 이 스크립트 자신, 의존성 폴더는 제외.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PATTERNS=(
  'api\.openai\.com' 'openai\.azure\.com' 'api\.anthropic\.com' 'generativelanguage\.googleapis\.com'
  'aiplatform\.googleapis\.com' 'api-inference\.huggingface\.co' 'router\.huggingface\.co'
  'inference\.huggingface' 'clovastudio' 'naver\.com/.*/clova' 'api\.cohere\.' 'api\.mistral\.ai'
  'api\.groq\.com' 'api\.together\.xyz' 'api\.perplexity\.ai'
  '"openai"\s*:' '"@anthropic-ai/' '"anthropic"\s*:' '"@google/generative-ai"' '"@google/genai"'
  '"@huggingface/inference"' '"langchain' '"@langchain/' '"cohere-ai"' '"@mistralai/'
  '^\s*(openai|anthropic|google-generativeai|google-genai|langchain|huggingface_hub\[inference\])\b'
  'OPENAI_API_KEY' 'ANTHROPIC_API_KEY' 'GEMINI_API_KEY' 'GOOGLE_API_KEY' 'HF_TOKEN' 'HUGGINGFACEHUB_API_TOKEN' 'CLOVA_.*KEY'
  'from\s+openai\s+import' 'import\s+openai' 'from\s+anthropic\s+import' 'import\s+anthropic'
  'com\.theokanning\.openai' 'dev\.langchain4j' 'spring-ai-openai' 'spring-ai-anthropic'
)
REGEX="$(IFS='|'; echo "${PATTERNS[*]}")"

TARGETS=(.)
EXCLUDES=(--exclude-dir=node_modules --exclude-dir=.venv --exclude-dir=.git --exclude-dir=reference
  --exclude-dir=.svelte-kit --exclude-dir=.gradle --exclude-dir=.cache --exclude-dir=artifacts
  --exclude='*.md' --exclude='check-no-llm-api.sh' --exclude='*.lock' --exclude='package-lock.json'
  --exclude='*.onnx*' --exclude='*.png' --exclude='tokenizer.json')

# 예외: 같은 줄에 `llm-policy-allow: <이유>` 가 있으면 건너뛴다(검토 가능한 명시적 예외만 허용).
HITS="$(grep -rInE "${EXCLUDES[@]}" "$REGEX" "${TARGETS[@]}" | grep -v 'llm-policy-allow:' || true)"
if [ -n "$HITS" ]; then
  echo "$HITS" | cut -c1-300
  echo "❌ No LLM API 정책 위반: 위 줄을 제거하세요." >&2
  exit 1
fi
ALLOWED="$(grep -rInE "${EXCLUDES[@]}" "$REGEX" "${TARGETS[@]}" | grep -c 'llm-policy-allow:' || true)"
[ "$ALLOWED" != "0" ] && echo "ℹ️  명시적 예외 ${ALLOWED}줄 (llm-policy-allow)"

# 설치된 프런트 의존성 트리에 LLM SDK 가 끼어 있지 않은지(직접·간접)
if [ -f frontend/package-lock.json ]; then
  if grep -nE '"node_modules/(openai|@anthropic-ai/[^"]+|@google/generative-ai|@google/genai|@huggingface/inference|langchain|@langchain/[^"]+|cohere-ai|@mistralai/[^"]+)"' frontend/package-lock.json; then
    echo "❌ 금지된 LLM SDK 가 frontend 의존성에 있습니다." >&2
    exit 1
  fi
fi
echo "✅ No LLM API 검사 통과"

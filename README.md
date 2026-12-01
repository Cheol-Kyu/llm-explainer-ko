# LLM 작동 원리 탐험기 (KoGPT2 Explainer)

고등학교 「정보」 Ⅳ단원 **'최신 AI 기술의 이해 — 1. 대규모 언어 모델(LLM) 작동 원리 이해하기'**(교재 140~151쪽) 수업용 시뮬레이션입니다.
한국어 언어 모델 **KoGPT2**를 학생 컴퓨터의 **브라우저 안에서 직접 계산**해, 토큰화 → 임베딩 → 셀프어텐션 → 다음 토큰 확률 → 선택(자기회귀적 생성) 과정을 실제 값으로 보여 줍니다.
화면 형식은 [transformer-explainer](https://github.com/poloclub/transformer-explainer)(MIT)를 참고해 새로 만들었습니다.

- **외부 AI API를 쓰지 않습니다.** 서버(Java)는 모델을 계산하지 않고, 모든 계산은 학생 브라우저(onnxruntime-web WASM) 또는 빌드 때 미리 계산한 결과로 합니다. CI가 금지 패턴을 검사합니다(`scripts/check-no-llm-api.sh`).
- **세 가지 실행 모드**를 늘 배지로 표시합니다: 실시간(브라우저 KoGPT2) · 사전 계산(교재 예문, 같은 모델로 미리 계산) · 규칙 기반(어절 빈도, LLM 아님). 모델을 받는 동안에도 사전 계산 모드로 바로 수업할 수 있습니다.
- **화면의 모든 수치는 실제 계산값**입니다. 설명용 그림에는 '예시 그림(실제 계산 아님)', 교재 수치에는 '교재 예시' 라벨을 붙입니다.
- 학생 개인정보는 받지 않습니다(학급 코드 + 닉네임).

## 화면
| 경로 | 내용 |
|---|---|
| `/` | 메인 파이프라인(5열 + 연결선 + 자세히 보기 + 심화 보기), 왼쪽 교과서 패널(1~5절, 활동하기·핵심정리), 생성 기록 |
| `/lab/a` ~ `/lab/e` | 실험실 A 토큰화 비교 · B 임베딩 지도와 코사인 유사도 · C '그것을'은 무엇을 가리킬까 · D 빈도로 다음 단어 맞히기 · E 온도와 샘플링 |
| `/teacher` | 교사 화면: 학급 코드 발급(PIN), 응답 모아 보기·CSV, 수업 설정(실행 모드·공개할 절·시드), 금칙어 관리, 로딩 현황 |
| `/prefetch` | 모델 미리 받기(수업 전 각 PC에서 한 번) |
| `/?present=1` | 수업 진행 모드(큰 글씨, 시드 고정, 느린 애니메이션) |
| `/diagnostics` | 기기 점검·골든 자가 시험·속도 측정 |
| `/about` | 정보·라이선스 |
| `/api/docs/ui` | API 문서(springdoc) |

## 공개 체험판 (GitHub Pages)
https://cheol-kyu.github.io/llm-explainer-ko/ — 서버 없이 정적 파일만으로 동작하는 체험판입니다.
- 탐험기·교과서 패널·실험실 A~E·모델 미리 받기는 모두 동작합니다(모델은 브라우저에서 계산).
- **학급 기능(교사 화면, 학급 입장, 응답 제출)은 없습니다.** 활동 응답은 그 브라우저에만 임시로 남습니다. 수업에서 응답을 모으려면 학교 서버(아래)를 쓰세요.
- GitHub Pages 는 COOP/COEP 헤더를 보낼 수 없어 WASM 이 1스레드로 동작합니다.
- 다시 만들기: `scripts/build-pages.sh <출력 폴더>` → 결과를 `gh-pages` 브랜치에 올립니다.

## 빠르게 실행하기 (학교 서버)
준비물: Docker(Compose 포함), 그리고 아래 'artifacts 만들기'로 만든 `artifacts/` 폴더(모델·사전 계산 데이터, 약 150MB).

```bash
cp .env.example .env    # 비밀값을 바꾼다(DB_PASSWORD, MYSQL_ROOT_PASSWORD, APP_TOKEN_SECRET)
```

```bash
docker compose up -d
```

→ `http://<서버 주소>:8080`. **수업에서는 HTTPS 가 필요합니다**(HTTP 이면 브라우저가 모델을 저장할 수 없어 매번 다시 받거나 사전 계산 모드로만 동작). `docs/deploy-https.md` 를 보세요. 학급 30명이 동시에 모델을 받으면 학교망 부담이 크므로 수업 전 `/prefetch` 로 미리 받아 두세요.

## artifacts 만들기 (빌드 타임, 한 번)
모델 파일과 사전 계산 결과는 저장소에 넣지 않습니다(KoGPT2 CC BY-NC-SA 4.0, 약 150MB). Python 은 **빌드 때만** 씁니다.

1. Python 3.11 환경
   ```bash
   cd model-tools
   ```
   ```bash
   uv venv --python 3.11 .venv && uv pip install --python .venv/bin/python -r requirements.txt
   ```
2. 원본 모델 받기(Hugging Face `skt/kogpt2-base-v2`)
   ```bash
   .venv/bin/python -c "from huggingface_hub import snapshot_download; snapshot_download('skt/kogpt2-base-v2', local_dir='.cache/kogpt2-base-v2', allow_patterns=['config.json','pytorch_model.bin','tokenizer.json','*.md'])"
   ```
3. ONNX 변환(+ 토크나이저 설정) → 검증
   ```bash
   .venv/bin/python export_onnx.py
   ```
   ```bash
   .venv/bin/python verify_onnx.py
   ```
4. 양자화(선정 모델 D: 가중치만 INT8) → 청크·manifest → 골든 데이터
   ```bash
   .venv/bin/python quantize.py D
   ```
   ```bash
   .venv/bin/python chunk.py D 1.1.0
   ```
   ```bash
   .venv/bin/python make_golden.py D
   ```
5. 사전 계산(교재 예문 8개 + 생성 트리 + 추천 헤드, 약 25분)과 임베딩 지도
   ```bash
   .venv/bin/python precompute_presets.py D 4 5
   ```
   ```bash
   .venv/bin/python embedding_map.py
   ```
6. 규칙 기반 모드 빈도표(한국어 위키백과 일부, CC BY-SA 4.0)
   ```bash
   curl -o .cache/corpus/kowiki-p1.xml.bz2 https://dumps.wikimedia.org/kowiki/latest/kowiki-latest-pages-articles1.xml-p1p82407.bz2
   ```
   ```bash
   .venv/bin/python build_ngram.py 60000
   ```

결과: `artifacts/model/1.1.0/`(모델 청크 13개·manifest·토크나이저·LICENSE-MODEL.md), `artifacts/data/`(presets, ngram.json, embedding-map.json, golden.json). 양자화 후보 비교는 `model-tools/README.md` 와 `docs/reports/QUANT_REPORT.md`.

## 개발
```bash
cd frontend && npm ci && npm run dev
```
개발 서버는 `/models`, `/data` 를 `../artifacts` 에서, `/ort/<버전>/` 을 `node_modules/onnxruntime-web` 에서 제공합니다(운영과 같은 경로). 서버 API 가 없어도 앱은 동작합니다(교사 화면 제외).

```bash
cd backend && ./gradlew bootRun     # MySQL 필요(DB_URL, DB_USER, DB_PASSWORD)
```

## 시험
| 종류 | 명령 | 내용 |
|---|---|---|
| 단위(Vitest) | `cd frontend && npm test` | 토크나이저 = 골든 100%, 단어 수준 = 교재, 확률·샘플링·금칙어, 모드 결정, 교재 Counter 재현 |
| E2E(Playwright) | `cd frontend && npx playwright test --trace off` | 실제 WASM 추론 골든 비교, 외부 요청 0건, 모드 전환, 온도 100ms, 금칙어, 실험실 A~E, 접근성(axe) |
| E2E + 서버 | `E2E_BASE_URL=http://localhost:8080 npx playwright test --trace off` | 위 + 교사 화면·학생 입장·응답·CSV·설정·금칙어 관리 |
| 성능 | `PERF=1 THROTTLE=4 npx playwright test perf --trace off` | 캐시 로딩·32토큰 추론·탭 메모리 |
| 백엔드 | `cd backend && ./gradlew test` | JUnit 5 + Testcontainers(MySQL 8.4) |
| 정책 | `scripts/check-no-llm-api.sh` | 외부 LLM API·SDK·키 금지 |

E2E 는 `artifacts/` 가 있어야 합니다(CI 는 모델 없이 단위 시험·빌드·백엔드 시험·이미지 빌드만).

## 구조
```
model-tools/   Python 빌드 도구(변환·양자화·검증·사전 계산·빈도표)
artifacts/     빌드 결과(git 제외)
frontend/      SvelteKit(정적) + TypeScript + D3 + GSAP + Tailwind + KaTeX, onnxruntime-web(WASM, Web Worker)
backend/       Spring Boot 3.5 (Java 21) + JPA + Flyway + MySQL 8, 추론 없음
deploy/        (선택) Nginx 앞단 설정
docs/          설계 결정(decisions.md), 교재 매핑, 보고서(reports/), 배포(deploy-https.md), 수용 기준 점검(ACCEPTANCE.md)
```

## 라이선스
- 모델: KoGPT2(SK텔레콤) **CC BY-NC-SA 4.0** — 양자화·출력 추가한 2차적 저작물도 같은 라이선스, **비상업**. `LICENSE-MODEL.md`
- 함께 쓴 코드·데이터: `THIRD_PARTY_NOTICES.md`(transformer-explainer MIT, 한국어 위키백과 CC BY-SA 4.0 등)

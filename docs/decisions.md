# 설계 결정 기록 (ADR)

형식: 번호 · 상태(제안/승인/폐기) · 결정 · 이유. Phase 0 시점에는 모두 **제안** 상태이며 승인 시 갱신한다.

---

## ADR-001 transformer-explainer 분석 결과: 이식할 패턴과 버릴 것

분석 대상: `reference/transformer-explainer` (MIT, commit = clone 시점 HEAD, depth 1)

### 원본 구조 요약
| 파일 | 역할 | 관찰 |
|---|---|---|
| `routes/+page.svelte` (610줄) | 진입점. 토크나이저 로드 → 모델 청크 로드 → 스토어 구독으로 입력/온도 변경 시 재실행 | 모델이 없으면 `fakeRunWithCachedData`로 사전 계산 예문을 그린다. ORT WASM 경로를 **jsDelivr CDN**으로 지정, 토크나이저도 **HF Hub**(`Xenova/gpt2`)에서 원격 로드 |
| `store/index.ts` | Svelte writable/derived 스토어로 모든 상태(입력, 토큰, 모델 출력, 온도, 샘플링, 하이라이트, 확장 블록, 교과서 페이지) 관리 | 스토어 중심 구조는 단순·명확. 단 `modelData`에 거대한 출력을 통째로 넣음 |
| `utils/data.ts` | `runModel`, `getData`(ORT 실행), `getProbabilities`(top-k/top-p), `softmax`, `randomChoice` | 추론이 **메인 스레드**에서 실행. 확률은 **상위 50개만 잘라 재정규화** → 실제 확률과 다름. `Math.random` 기반 비시드 샘플링 |
| `utils/fetchChunks.js` | 청크 URL 배열 → Cache API(버전 이름) 확인 → 없으면 fetch 후 저장 → 병합 | 버전 키·이전 캐시 삭제 패턴은 좋음. **무결성 검사 없음, 진행률·일시정지 없음**, 모든 청크 동시 요청(학교망에 불리), `cache.put` 비동기 미대기 |
| `components/Sankey.svelte` | DOM 요소 선택자(from/to) 쌍으로 SVG 경로 계산, ResizeObserver로 재계산, gradient 채움 | 열 사이를 잇는 "흐름" 표현의 핵심. 선택자 기반이라 레이아웃 변경에 유연 |
| `components/AttentionMatrix.svelte` | 0번 층이 아닌 **선택 층/헤드**의 QKᵀ → 마스킹 → 소프트맥스(+dropout) 행렬을 KaTeX와 함께 표시 | 심화 보기 3단계 행렬의 원형. 우리는 0번 층만 단계값 제공(전송량 절감) |
| `utils/textbookPages.ts` | 페이지 배열 `{id, title, content(HTML), on(), out(), complete()}`. `on`에서 DOM 하이라이트·블록 확장, `out`에서 해제 | 교과서 패널 ↔ 메인 화면 연동 패턴. 그대로 채택 |
| `utils/model/model.py`, `export_to_onnx.py` | nanoGPT 기반 재구현 모델의 forward에서 head별 중간값을 dict로 모아 **층×헤드×5개 출력(=720개)** + 전체 logits 출력, opset 11 | 출력 수가 지나치게 많고 logits가 [1,T,V] 전체. 우리는 HF `GPT2LMHeadModel` wrapper로 필요한 출력만 |
| `utils/model/quantize.py`, `chunk.py` | `quantize_dynamic(QInt8)`, 10MB 분할 | 실제 배포본은 **FP32 627MB(63청크)**. 양자화본 미사용 |
| `constants/examples/ex*.js` | 사전 계산 예문. logits 50,257개 전체 + 모든 출력, **예문 1개당 약 1.6MB JS** | 형식 참고. 우리는 JSON·소수 3자리·상위 200개로 축소 |
| `common/VectorCanvas.svelte`, `Popovers/*` | 벡터 막대·가중치 그림 | **`Math.random()`으로 값을 그림** (VectorCanvas 기본값, QKV/MLP/Logit 팝오버) |

### 이식할 패턴 (코드 복사가 아니라 구조만 재작성)
1. **스토어 중심 상태 관리**: `inputText`, `tokens`, `runMode`, `temperature`, `selection`, `expandedColumn`, `textbookPage` 등. 단 큰 텐서는 스토어에 원본 대신 화면용으로 가공한 결과만 넣는다.
2. **사전 계산 우선 렌더링**: 모델 준비 전 `PresetStore` 결과로 즉시 그리기 → 우리 `ModeController`로 일반화(3모드).
3. **Cache API + 버전 이름 + 이전 캐시 삭제** (`fetchChunks`) → `ModelManager`로 확장(매니페스트, SHA-256, 순차/제한 동시성, 진행률, 일시정지·재개, `storage.persist()`).
4. **Sankey 연결선**: 선택자 쌍 → SVG path, ResizeObserver 재계산. 5개 열에 맞게 단순화.
5. **AttentionMatrix 3단계(점수 → 가리기 → 소프트맥스)**: 심화 보기 전용, 0번 층만.
6. **textbookPages `{id, on, out}` 훅**: 교재 절 단위 페이지로 재구성, `on`에서 해당 열 확장·강조.
7. **GSAP 흐름 애니메이션**(`showFlowAnimation`): 1→5열 순차 강조 + '건너뛰기'.
8. **온도 변경 시 재추론 없이 확률만 재계산**(`adjustTemperature`).

### 버릴 것 / 바꿀 것
| 원본 | 우리 | 이유 |
|---|---|---|
| jsDelivr CDN의 ORT WASM, HF Hub 원격 토크나이저 | 전부 자체 오리진. `env.allowRemoteModels=false`, `ort.env.wasm.wasmPaths='/ort/'` | 불변 규칙 1 (학교망 차단, 외부 요청 0건) |
| 메인 스레드 추론 | Web Worker + Transferable | 저사양 크롬북에서 UI 멈춤 방지 |
| 상위 50개 잘라 재정규화한 확률 | 51,200개 전체 소프트맥스 | 실제 확률 표시(규칙 3) |
| `Math.random` 비시드 샘플링 | 시드 PRNG(예: mulberry32/xoshiro128**) | 수업용 시드 고정 |
| `Math.random()` 벡터·가중치 그림 | 실제 `tok_emb` 앞 64차원, 가중치 팝오버는 제거 | 규칙 3. 가중치 그림은 교재 범위 밖 |
| Q/K/V, LayerNorm, MLP, 잔차, Dropout 팝오버·열 | 기본 화면에서 제거. 심화 보기에 쉬운 말 요약만 | 교재 수준(2-6 용어 원칙) |
| 720개 head별 출력 + 전체 logits [1,T,V] | `logits_last`, `attn_0..11`, `tok_emb`, `hidden_last`, `l0_scores`, `l0_masked` | 전송량·메모리 절감 |
| FP32 627MB 배포 | INT8(또는 4bit) 양자화, 목표 ≤150MB | 학교망·크롬북 |
| 예문당 1.6MB JS 상수 import | 정적 JSON, 지연 로드, 소수 3자리 | 초기 번들 축소 |
| GTM/`dataLayer` 분석 | 없음. 선택적 `/api/telemetry/load` 집계만 | 개인정보·외부 요청 금지 |
| flowbite-svelte 의존 | Tailwind + 자체 소형 컴포넌트(필요 시 재검토) | 의존성 최소화, 접근성 직접 통제 |

## ADR-002 모델 출력과 KV 캐시
- 출력: `logits_last`[1,51200], `attn_0..11`[1,12,T,T], `tok_emb`[1,T,768], `hidden_last`[1,T,768], `l0_scores`, `l0_masked`[1,12,T,T].
- KV 캐시 미사용(최대 48토큰, 매 단계 전체 재계산). 48토큰 기준 어텐션 전체 = 12×12×48×48×4B ≈ 1.3MB/회로 감당 가능.
- `lm_head`/`wte` 가중치 공유를 ONNX에서 중복 저장하지 않도록 확인. `logits_last`는 마지막 위치 은닉값만 `wte`와 곱한다.

## ADR-003 확률·샘플링
- 전체 소프트맥스(51,200개), 온도는 점수/T. 금칙 토큰은 점수 −∞ 처리 후 소프트맥스(화면에서는 ■■로 가림 — 가린 후보를 표에 '자리'로 보일지 여부는 Q-목록 참고).
- 시드 PRNG, 모드 2종(가장 높은 확률만 / 확률에 따라 뽑기). top-k는 심화 보기에만.

## ADR-004 저장소·빌드 환경 메모 (Phase 0 실측)
- 개발 컨테이너: Java 21, Node 22, Python 3.13, Docker 사용 가능. MySQL 클라이언트 없음(Testcontainers/Docker로 대체).
- **huggingface.co가 현재 네트워크 정책에서 차단됨(403)**. Phase 1의 `skt/kogpt2-base-v2` 다운로드 전에 해결 필요. → 질문 목록 Q1.
- Python은 지시서상 3.11 고정. 컨테이너 기본은 3.13 → `uv`/venv로 3.11 설치 예정(PyPI 접근 가능).

## ADR-005 Phase 0 질문 결정 (승인: "제안대로 수행")
| Q | 결정 |
|---|---|
| Q1 | 환경 허용 호스트에 huggingface.co + 파일 CDN(us.aws.cdn.hf.co, cas-bridge.xethub.hf.co, cdn-lfs.hf.co, cdn-lfs.huggingface.co) 추가 |
| Q2 | 원격 저장소 미지정 → 로컬 커밋 유지, 지정 시 푸시 |
| Q3 | PDF 없이 PROMPT.md 2장 요약 기준으로 진행. G8은 '일반 예문(교재 쪽 미확인)'으로 표기 |
| Q4 | (가) 금칙 후보는 순위 자리를 유지하고 ■■로 가림. 샘플링에서만 제외 후 재정규화 |
| Q5 | (가)+(나) 단일 토큰 차단 + 접두어 추적으로 다중 토큰 금칙어 완성 차단 |
| Q6 | 기본 금칙어는 개발자가 최소 초안(욕설·성적·혐오 대표어)을 작성, 교사가 관리 화면에서 보완. 외부 목록 미사용(라이선스 문제 회피) |
| Q7 | 한국어 위키백과 일부(CC BY-SA 4.0) + 교재 예문. dumps.wikimedia.org 허용 |
| Q8 | 교재 원문 띄어쓰기 그대로 유지 |
| Q9 | Playwright Chromium + CPU 스로틀링 근사 측정, 실기기 측정은 교사 측 |

## ADR-006 양자화 모델 선정 (승인: D, 기기 메모리별 fold 전략)
- 근거: `docs/reports/QUANT_REPORT.md`(= artifacts/QUANT_REPORT.md), `attn_compare.png`
- **제안: D — 가중치만 INT8(출력 채널별 대칭) + 임베딩 INT8(행별), 계산은 FP32 (W8A32), 123.9MB, 10MB 청크 13개**
  - 골든 8개 전체에서 상위 5개 집합 일치 8/8, 순서 차이는 모두 확률차 < 0.005인 사실상 동점(8/8). 확률 최대오차 0.008, 어텐션 MAE 0.0006, 그림상 FP32와 구분 불가.
  - A(INT8 동적, 활성값까지 양자화)는 크기는 같지만 확률 최대오차 0.065, 상위5 집합 7/8, 어텐션 일부 헤드 차이 → GPT-2 계열 활성값 이상치 때문으로 보임. 탈락 제안.
  - A2·B는 어텐션 그림이 육안으로 달라져 탈락. C(FP16)는 정확하지만 240MB로 목표 초과.
- 런타임 옵션: `session.disable_quant_qdq=1`(로딩 때 INT8 → FP32 1회 변환)
  - 켜면 추론이 빠름(x4 스로틀 1스레드 924ms) 대신 탭 메모리 약 1.3GB, 세션 생성 약 7.6초(x4).
  - 끄면 메모리 약 0.87GB, 추론 2.2초(x4, 1스레드) / 1.2초(4스레드).
  - 제안: `deviceMemory ≥ 4` 이면 fold, 미만이면 fold 없이 멀티스레드. 멀티스레드 WASM은 crossOriginIsolated 필요 → **Spring 서버가 COOP/COEP 헤더를 보내야 함**(Phase 4).
- ORT 함정 3가지와 우회는 `model-tools/README.md`에 기록.

## ADR-007 문장 유사도 모델(ko-sroberta-multitask) 추가 여부 (승인: 추가하지 않음)
- `jhgan/ko-sroberta-multitask` 모델 카드에 **라이선스 표기가 없음** → 재배포 불가로 판단.
- 제안: 추가하지 않는다. 실험실 B에서 교재 값 0.5597은 '교재 값(다른 모델: 문장 임베딩 전용)'으로 정적 표시하고, KoGPT2 마지막 층 평균 코사인 값을 나란히 보여 준다.

## ADR-008 fold 적용 기준 변경 (Phase 2 실측 — ADR-006 보완, 보고 후 확인 요청)
- 앱(Web Worker) 실측, 설정마다 새 렌더러 프로세스: fold 탭 메모리 **약 1.66GB**, fold 없음 **약 1.22GB** (`docs/reports/PERF.md`).
- 수용 기준(탭 1.5GB 이하)을 지키려고 fold 는 `deviceMemory ≥ 8` 기기에서만 켠다. 그 밖에는 fold 없이 실행(교차 출처 격리면 멀티스레드).
- 그 결과 저사양 기기 32토큰 추론은 1.5초 목표를 넘을 수 있다(Phase 1 메인 스레드 x4 근사 2.2초). 대안은 Phase 2 보고서 참고.

## ADR-009 transformers.js 를 토크나이저 전용으로 쓰는 방법
- `PreTrainedTokenizer` 를 로컬 `tokenizer.json`·`tokenizer_config.json` 객체로 직접 생성. `env.allowRemoteModels=false`, `allowLocalModels=false`. 네트워크 요청 없음(E2E 로 외부 요청 0건 확인).
- transformers.js 가 의존하는 onnxruntime-web(1.22 dev)은 Vite alias 로 우리 1.20.1 한 벌로 통일.
- `onnxruntime-node` 의 설치 스크립트가 CUDA 를 내려받으려 해서 `frontend/.npmrc` 에 `onnxruntime-node-install-cuda=skip`(브라우저 앱에는 쓰이지 않음).
- 번들에 남는 Node 전용 허브 인증 코드(토큰 환경 변수 읽기)는 Vite 플러그인 `strip-hub-auth` 로 빌드 때 제거 → `check-no-llm-api.sh` 가 빌드 결과물까지 검사.
- `check-no-llm-api.sh` 예외는 같은 줄의 `llm-policy-allow: <이유>` 표시로만 허용(현재 1줄: 위 제거 규칙 자체).

## ADR-010 멀티스레드 WASM 과 COOP/COEP
- 개발·미리보기 서버는 `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp` 를 보낸다. Phase 4 Spring 서버도 같은 헤더를 보내야 `crossOriginIsolated` 가 되어 멀티스레드가 켜진다.
- 모델·WASM 정적 파일은 `/models/<버전>/`, `/ort/` 경로로 자체 오리진에서 제공(운영도 같은 경로).

## ADR-011 이어서 계산(KV 캐시) — 승인된 Phase 2 대안 (가)
- 모델 입력에 `past_key_i/past_value_i`([1,12,P,64]), 출력에 `present_*` 추가. P=0(빈 텐서)이면 처음부터 계산. 모델 버전 **1.1.0**.
- 워커가 계산한 앞부분의 key/value 를 LRU(8개)로 보관하고 새 토큰만 계산한 뒤 앞부분 결과와 합친다. GPT 는 앞쪽 토큰만 보므로 결과가 같다.
  - 검증: Python FP32·D 점수 오차 < 1e-5, 브라우저 E2E 점수 오차 1.7e-5·어텐션 2.3e-6.
  - 0번 층 '점수' 행렬의 '앞 토큰 행 × 새 토큰 열'(어차피 가려지는 칸)은 이어서 계산으로 얻을 수 없어 NaN → 심화 보기에서 필요하면 `full=true` 로 처음부터 계산.
- **한계(실측)**: 모델 D 는 실행마다 INT8→FP32 변환(DequantizeLinear)이 시간의 66%를 차지해, fold 없이(4GB 기기) 이어서 계산해도 빨라지는 폭이 작다(약 350~550ms → 300ms). fold 를 쓰는 8GB 기기에서는 효과가 크다.

## ADR-012 저사양 속도 개선 실험(Phase 3) — 결과: D 유지
`docs/reports/QUANT_REPORT.md` E·E1·E2·F 행. ORT 1.23.2(model-tools 업그레이드, onnxruntime-web 측정도 1.23.2).
| 후보 | 아이디어 | 네이티브 CPU | 브라우저 WASM | 정확도 | 판단 |
|---|---|---|---|---|---|
| E | 8비트 MatMulNBits + 블록 INT8 계산, 임베딩 8비트 블록을 GatherBlockQuantized·MatMulNBits 가 공유(139MB) | **55ms (D의 1/7)** | 750ms (D 613ms) | 상위5 집합 7/8(동점 교환 1건) | WASM 에 빠른 INT8 커널이 없어 이득 없음 |
| E1/E2 | E 의 일부/전부 FP32 계산 | 259~435ms | 604~982ms | 8/8 | 이득 없음 |
| F | 동적 INT8 + MLP 출력층만 W8A32 | 193ms | 340ms | 상위5 집합 4/8 | 정확도 미달 |
- 결론: 브라우저에서 정확도(교재 비교에 필요)를 지키며 D 보다 빠른 방법을 찾지 못했다. **D 유지**, 실제 크롬북 실측 후 다시 판단.
- 참고: onnxruntime-web 은 1.20.1 유지(D 측정 1.20.1: 471ms, 1.23.2: 613~746ms).

## ADR-013 사전 계산·생성 트리 형식 (Phase 3)
- 예문 8개 × 트리(깊이 4, 가지 5 → 노드 781개). 노드에는 새 토큰의 임베딩 64차원, 점수 상위 200개, 층별 헤드 평균 어텐션 행, 추천 헤드 행만 저장(GPT 는 앞쪽만 보므로 앞 행은 조상 노드와 같음).
- 크기: 예문당 약 2.2MB(gzip 1.45MB), 합계 17.5MB(gzip 11.7MB). 예문을 고를 때 그 파일만 받는다.
- 트리 가지는 기본 금칙어를 뺀 상위 5개. 사전 계산 모드의 '확률에 따라 뽑기'는 이 5개 안에서만 뽑고 화면에 그 사실을 표시(Phase 5).
- 브라우저 검증: 사전 계산 점수 = 실시간 점수(오차 1.4e-5), 헤드 평균 어텐션 오차 5e-4(소수 3자리 저장).

## ADR-014 임베딩 지도 방법 (승인: A·B 두 버전 모두 제공, 전환 토글 + 차이 설명)
- A(토큰 임베딩 서브워드 평균 → PCA): 분리 점수 0.108. 교재 연계 묶음이 잘 모임. 좋다/나쁘다/기쁘다처럼 **품사가 같은 낱말끼리** 모이고 반의어도 가까움.
- B(마지막 층 출력 평균 → PCA): 분리 점수 0.050. 모든 낱말 쌍 코사인 0.5~0.96(행복↔슬픔 0.946) → 차이가 잘 안 보임.
- 제안: 지도·단어 코사인은 **A**. 실험실 B 의 자유 입력 문장 유사도는 KoGPT2 로는 변별력이 약하다는 점을 화면에 정직하게 쓴다.

## ADR-015 백엔드 인증·식별·요청 제한 (Phase 4)
- 학생 세션: `student_session.token`(무작위 32바이트, base64url 43자) 열을 스키마에 추가. 헤더 `X-Session-Token`. 실명·이메일·전화번호는 받지 않고, 그렇게 보이는 닉네임(이메일·전화번호·주민번호 모양)은 거절.
- 교사: 학급 생성(`POST /api/classes`) 또는 로그인(`POST /api/teacher/login`, 학급 코드 + PIN)으로 받은 **서명 토큰**(학급코드.만료.HMAC-SHA256, 12시간). DB 에 저장하지 않음. 헤더 `X-Teacher-Token`. PIN 은 BCrypt. `APP_TOKEN_SECRET` 이 비면 시작할 때마다 새 키(재시작 시 교사 재로그인).
- 금칙어 관리는 전체 공통 목록이므로 아무 학급의 교사 토큰으로 관리(created_by = 학급 코드).
- 요청 제한(Bucket4j): 토큰마다 분당 60회, 토큰 없는 요청은 **IP 당 분당 600회**(학교는 학급 전체가 공인 IP 하나를 쓸 수 있으므로).
- 정적 경로: `/models/<모델버전>/`, `/ort/<ORT버전>/`(1년 immutable), `/data/`(no-cache + ETag, gzip), 그 밖은 SPA(index.html). 모든 응답에 COOP/COEP/CORP.
- 개발 컨테이너 메모: 프록시 경유 Maven Central 이 간헐적으로 404 를 줘서, 이 세션에서만 재시도 로컬 미러(사용자 Gradle init 스크립트)를 썼다. 저장소 빌드 설정은 표준 `mavenCentral()` 그대로.

## ADR-016 메인 파이프라인 화면 (Phase 5)
- 상태: `Engine`(Svelte 5 runes 클래스) 하나가 입력·모드·장면·설정을 가진다. 세 모드의 결과를 같은 `Scene` 모양으로 맞추고, 없는 값은 null → 화면이 '볼 수 없음' 안내(흉내 내지 않음).
- 화면 토큰은 장면과 함께 바뀐다(입력 직후 계산 전 잠깐 열마다 길이가 어긋나 생긴 오류를 막음).
- 어텐션 열: 기본은 토큰 사이 호(굵기·진하기 = 실제 값), 행을 누르면 그 토큰의 부채꼴 강조, 뒤쪽은 회색·점선 취소선(색 + 모양). 층/헤드/추천 헤드/토큰·어절 토글. 첫 토큰에 큰 값이 몰리는 현상(attention sink)을 숨기지 않고 한 줄로 설명.
- 사전 계산 모드의 생성: 미리 계산한 상위 5개(트리 자식) 안에서만 고르고, 생성 기록 비고에 그 사실을 적는다. 깊이 4 끝에서 "미리 계산된 범위를 다 봤어요" 안내.
- 확률 열: 실시간·루트는 51,200개 전체 소프트맥스, 트리 노드는 '상위 200개 기준 근사' 라벨, 규칙 기반은 '빈도 기반 예측(LLM 아님)' 라벨. 금칙 후보는 자리 유지 + ■■ + 빗금 막대.
- 흐름 애니메이션(GSAP): 1→5열 순서 강조 + 뽑힌 토큰이 입력 끝으로 날아감. '흐름 애니메이션' 체크를 끄면 건너뛴다. `prefers-reduced-motion` 존중.
- 1366×768 에서 5열이 가로 스크롤 없이 보임(E2E 확인). 900px 미만은 세로 1열.

## ADR-017 교과서 패널·실험실 (Phase 6)
- 엔진을 앱 전체 한 개(`lib/app/shared.ts`)로 공유 → 메인 화면·실험실을 오가도 모델을 한 번만 받는다(`ensureInit`).
- 교과서 패널: 교재 절 = 페이지, `on/out` 훅으로 해당 열 펼침·강조(4절은 셀프어텐션 예문 + 추천 헤드 + 어절 단위). 학급 설정 `visibleSections` 로 공개할 절만 보인다. 기본 펼침(300px), 1366 에서 가로 스크롤 없음.
- 활동 응답: 학급에 입장(코드 + 닉네임)했으면 `/api/responses` 로 제출, 아니면 **이 탭 메모리에만** 임시 저장(새로고침하면 사라짐). 세션 토큰은 sessionStorage(이 탭) 에만.
- 실험실 A: o200k_base 는 승인 전이라 계산하지 않고 '교재 값(16토큰)'으로만 표시.
- 실험실 B: 지도 A·B 두 방법 제공(ADR-014 승인), 코사인은 768차원 실제 값, 교재 0.5597 은 '다른 모델' 라벨. 자유 입력 문장은 실시간 모드에서만.
- 실험실 C: 교재 예문 사전 계산(= 실시간 값)으로 동작. 144개 헤드 중 대상 어절을 가장 많이 보는 헤드 수를 실제로 세어 보여 준다(예문 1: 3개, 첫 어절 113개).
- 실험실 E: 사전 계산 모드에서는 「달면 삼키고 쓰면」 루트(51,200개 전체 점수)로 정확히 계산. '뱉는다' = '␣'(2위 3.4%) → '뱉'(81%) 두 단계를 트리 값으로 보여 준다.
- 버그 수정: 예문을 바꾼 직후(사전 계산 파일을 받는 동안) [다음 토큰 생성]을 누르면 이전 예문의 후보가 붙던 경쟁 상태 → 계산 시작 즉시 busy, 장면과 입력이 다르면 생성하지 않음.

## ADR-018 교사 화면·수업 준비 (Phase 7)
- `/teacher`: 학급 코드 발급(이름 + PIN) 또는 로그인 → 탭 4개(학생 응답·수업 설정·금칙어·수업 준비). 교사 토큰은 이 탭(sessionStorage)에만.
- 학급 설정은 학생이 입장할 때(`applyClass`)와 새로고침할 때(`/api/config?classCode=`) 적용: 실행 모드(자동/사전 계산 고정/규칙 기반 고정), 공개할 절(교과서 패널), 시드 고정.
- `/prefetch`: 모델을 받아 Cache API 에 저장하고 실제로 세션을 만들어 '받기 완료'까지 확인. 로딩 결과는 집계로만 서버에 보냄.
- 수업 진행 모드(`/?present=1` 또는 상단 체크): html 글자 크기 20px(모든 rem 이 커짐), 시드 고정, 흐름 애니메이션 2.2배 느리게.
- 접근성 자동 점검(axe-core)을 E2E 에 넣었다.

## ADR-019 GitHub Pages 공개 체험판
- 정적 호스팅이라 Spring 서버가 없다 → 앱은 이미 서버 없이 동작하도록 만들어 둠(내장 금칙어, 응답은 브라우저 메모리, 교사 화면은 '서버 없음' 안내). 학급 입장 버튼은 서버가 없으면 숨기고 '공개 체험판' 표시.
- 프로젝트 페이지는 `/llm-explainer-ko/` 하위 경로 → `BASE_PATH` 로 빌드(`svelte.config.js`), 앱의 모든 절대 경로를 `u()`/`{base}` 로 바꿈(Spring 빌드는 base '' 그대로).
- 경로마다 빈 셸 HTML 을 prerender(`/lab/a/` 등 직접 주소로 열기), `404.html` = index, `.nojekyll`(`_app` 폴더).
- COOP/COEP 헤더 없음 → 1스레드 WASM(device.ts 가 자동 판단). Cache API 는 HTTPS 라 동작.
- 모델(CC BY-NC-SA 4.0)을 공개 배포하므로 모델 폴더와 사이트 루트에 LICENSE-MODEL.md·THIRD_PARTY_NOTICES.md 를 함께 둔다.
- 배포: `scripts/build-pages.sh` 결과를 고아 브랜치 `gh-pages` 에 커밋. (이 세션에서는 Pages 설정 API 가 막혀 있어 Pages 원본 설정은 저장소 Settings 에서 사람이 한 번 지정)
- ORT WebGPU(jsep) 파일은 쓰지 않아 복사에서 뺌(21MB 절약).

# 수용 기준 점검 (PROMPT.md 8장) — Phase 7 기준

판정: ✅ 충족(자동 시험) · 🟡 부분 충족/추정 · ⏳ 실기기 확인 필요

| # | 기준 | 판정 | 근거 |
|---|---|---|---|
| 1 | No-LLM-API 검사 통과, 운영 빌드의 외부 요청 0건 | ✅ | `scripts/check-no-llm-api.sh`(소스 + 빌드 결과물, CI). 모든 Playwright 시나리오가 외부 요청을 막고 기록 → 0건(미리보기 서버·Spring 서버 양쪽) |
| 2 | 브라우저 토크나이저 = 골든 100%, 단어 수준 = 교재 | ✅ | Vitest `core.test.ts`(8개 예문 ID·토큰·어절 번호), Playwright `model-manager.spec.ts`·`labs.spec.ts`(실험실 A '교재 코드와 같은 결과') |
| 3 | WASM 추론 상위 10개 순서 = 골든, 확률 오차 < 1e-3 | ✅ | `golden.spec.ts`: 8/8 순서 일치, 최대 오차 1.5e-6(두 실행 설정). 이어서 계산 = 처음부터 계산(오차 1.7e-5) |
| 4 | 선정 모델 ≤ 150MB, QUANT_REPORT 에 FP32 대비 비교 | ✅ | 모델 D 123.9MB(10MB 청크 13개). `docs/reports/QUANT_REPORT.md`(후보 A·A2·B·C·D·E·E1·E2·F) |
| 5 | 캐시 로딩 ≤10초, 32토큰 추론 ≤1.5초, 탭 ≤1.5GB (4GB 크롬북) | 🟡⏳ | `docs/reports/PERF.md`. 근사(4코어 x86, CPU 스로틀 x4): 캐시 로딩 약 8초 ✅, 탭 1.23GB ✅, **32토큰 추론 약 2.2초 ✗**(fold 없음, 메모리 기준 때문). 8GB 이상 기기는 fold 로 약 0.9초. 실제 크롬북 실측 필요 |
| 6 | 온도 조작 후 100ms 안에 확률 막대 갱신 | ✅ | `main.spec.ts`: 1.5~2.3ms |
| 7 | 모델 차단 시 사전 계산 모드로 교재 예문 흐름(생성 4회), 예문 밖 입력은 규칙 기반 전환·배지·안내 | ✅ | `main.spec.ts`, `modes.spec.ts` |
| 8 | 실험실 D 가 학교에 0.75 / 도서관에 0.25 재현 | ✅ | `labs.spec.ts`(+ 문장 추가 시 0.80/0.20) |
| 9 | 학생 입장 → 예문 → 생성 3회 → 실험실 C 응답 → 교사 화면 확인 | ✅ | `teacher.spec.ts`(교사 학급 발급 → 다른 브라우저의 학생 → 교사 화면 응답·CSV) |
| 10 | 금칙어 후보가 화면·샘플링 양쪽에서 제외(서버 없으면 내장 목록) | ✅ | `main.spec.ts`(내장/서버 목록, greedy 에서도 안 뽑힘), `teacher.spec.ts`(교사가 추가 → 학생 화면 ■■) |
| 11 | `docker compose up` 만으로 실행, artifacts 생성 절차가 README 에 단계별로 | ✅ | `docker-compose.yml`(MySQL healthcheck → 앱), CI 'Docker 이미지 빌드' 통과, 컨테이너 구성으로 E2E 전체 통과. README 'artifacts 만들기' |

## 그 밖의 점검
- 접근성: axe-core(WCAG 2.1 A·AA) 9개 화면 + 펼친 상태(심화·자세히·실험실 C 결과·수업 진행 모드) 위반 0건(`a11y.spec.ts`). 키보드 조작 시험, 초점 표시, 색 + 모양 병행(모드 배지 기호, 어절 번호, 지도 점 모양, 금칙 빗금).
- 1366×768: 메인(교과서 패널 펼침)·실험실 A~E 가로 스크롤 없음(E2E 확인).
- 개인정보: 학급 코드 + 닉네임만, 이메일·전화번호 모양 닉네임 거절, 입력 문장은 서버로 보내지 않음(제출한 활동 응답만), 집계는 날짜·결과·기기 등급별 수치만.
- 라이선스: `LICENSE-MODEL.md`(모델 폴더에도 복사), 앱 하단·`/about`, `THIRD_PARTY_NOTICES.md`.
